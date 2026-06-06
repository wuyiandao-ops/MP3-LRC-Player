const path = require('path');
const fs = require('fs');
const JSZip = require('jszip');
const { v4: uuidv4 } = require('uuid');
const prisma = require('../utils/prisma');
const parserService = require('./parserService');
const preprocessorService = require('./preprocessorService');
const ttsService = require('./ttsService');
const lrcService = require('./lrcService');
const audioService = require('./audioService');

class ConverterService {
  constructor() {
    this.io = null;
  }

  setIo(io) {
    this.io = io;
  }

  async convert(file, options = {}, preGeneratedTaskId = null) {
    const taskId = preGeneratedTaskId || uuidv4();
    const { 
      voice = 'zh-TW-HsiaoChenNeural', 
      rate = '+0%', 
      pitch = '+0Hz' 
    } = options;
    const originalName = path.parse(file.originalname).name;
    const extension = path.extname(file.originalname);

    // 1. 建立資料庫任務紀錄 (如果已經存在則更新為 PROCESSING)
    const existingTask = await prisma.conversionTask.findUnique({ where: { id: taskId } });
    if (!existingTask) {
      await prisma.conversionTask.create({
        data: { id: taskId, fileName: file.originalname, status: 'PROCESSING' }
      });
    } else {
      await prisma.conversionTask.update({
        where: { id: taskId },
        data: { status: 'PROCESSING', progress: 0 }
      });
    }

    const tempDir = path.join('uploads', `temp_${taskId}`);

    try {
      this.updateProgress(taskId, 5, '正在解析檔案...');

      // 建立專屬暫存目錄
      if (!fs.existsSync(tempDir)) {
        fs.mkdirSync(tempDir, { recursive: true });
      }

      // 2. 檔案解析
      const rawText = await parserService.parseFile(file.path, extension);

      // 3. 預處理 (清洗與字典替換)
      this.updateProgress(taskId, 10, '正在預處理文本...');
      const { ttsText, originalText } = await preprocessorService.prepare(rawText);

      // 4. 切分分段 (小段落)
      const ttsChunks = lrcService.segmentText(ttsText);
      const originalChunks = lrcService.segmentText(originalText);
      const totalChunks = ttsChunks.length;

      if (totalChunks === 0) {
        throw new Error("解析出的文本內容為空，無法進行轉換");
      }

      // 將小段落重新組合為大段落的組 (Groups)
      const groups = [];
      let currentGroupText = "";
      let currentGroupOriginalLines = [];
      const TEXT_LIMIT = 2500; // 每個 TTS 合成組最大字數限制

      for (let i = 0; i < totalChunks; i++) {
        const chunk = ttsChunks[i];
        const originalChunk = originalChunks[i] || chunk;
        const isComment = chunk.startsWith('#');

        if (isComment) {
          // 如果當前有正在累積的普通組，先送出
          if (currentGroupText) {
            groups.push({
              type: 'text',
              ttsText: currentGroupText,
              originalLines: currentGroupOriginalLines
            });
            currentGroupText = "";
            currentGroupOriginalLines = [];
          }
          // 說明行單獨自成一組
          groups.push({
            type: 'comment',
            ttsText: chunk,
            originalLines: [originalChunk]
          });
        } else {
          // 普通句子，如果加上此句超過限制，則送出當前組，並開新組
          if ((currentGroupText.length + chunk.length + 1) > TEXT_LIMIT) {
            if (currentGroupText) {
              groups.push({
                type: 'text',
                ttsText: currentGroupText,
                originalLines: currentGroupOriginalLines
              });
            }
            currentGroupText = chunk;
            currentGroupOriginalLines = [originalChunk];
          } else {
            currentGroupText += (currentGroupText ? "\n" : "") + chunk;
            currentGroupOriginalLines.push(originalChunk);
          }
        }
      }

      // 送出最後一組
      if (currentGroupText) {
        groups.push({
          type: 'text',
          ttsText: currentGroupText,
          originalLines: currentGroupOriginalLines
        });
      }

      const totalGroups = groups.length;
      this.updateProgress(taskId, 15, `已將 ${totalChunks} 個句子分組為 ${totalGroups} 個大段落任務，開始合成...`);

      let completedGroups = 0;
      
      // 5. 並行合成
      const groupTasks = groups.map(async (group, i) => {
        const groupAudioPath = path.join(tempDir, `${taskId}_group_${i}.mp3`);
        const groupJsonPath = groupAudioPath.replace(/\.mp3$/, '.json');

        let finalAudioPath = groupAudioPath;
        let wordBoundaries = [];

        // 檢查快取命中 (斷點續傳)
        if (fs.existsSync(groupAudioPath) && fs.statSync(groupAudioPath).size > 0) {
          console.log(`[Cache Hit] 任務 ${taskId} 分組 ${i} 音訊已存在`);
          if (group.type === 'text') {
            if (fs.existsSync(groupJsonPath)) {
              try {
                wordBoundaries = JSON.parse(fs.readFileSync(groupJsonPath, 'utf8'));
                console.log(`[Cache Hit] 成功載入分組 ${i} 的 WordBoundaries`);
              } catch (e) {
                console.error(`[Cache Error] 讀取 WordBoundaries 失敗，重新合成分組 ${i}:`, e);
                const result = await ttsService.synthesizeChunk(group.ttsText, voice, taskId, `group_${i}`, rate, pitch, false, groupAudioPath);
                finalAudioPath = result.audioPath;
                wordBoundaries = result.wordBoundaries;
              }
            } else {
              // 有 mp3 但沒有 json，重新合成以獲取時間軸
              console.log(`[Cache Miss] 缺少 JSON，重新合成分組 ${i}`);
              const result = await ttsService.synthesizeChunk(group.ttsText, voice, taskId, `group_${i}`, rate, pitch, false, groupAudioPath);
              finalAudioPath = result.audioPath;
              wordBoundaries = result.wordBoundaries;
            }
          }
        } else {
          // 快取未命中
          if (group.type === 'comment') {
            // 說明行：產生 400ms 的靜音音訊
            await ttsService.generateSilence(400, groupAudioPath);
          } else {
            // 普通文字：合成大段落
            const result = await ttsService.synthesizeChunk(group.ttsText, voice, taskId, `group_${i}`, rate, pitch, false, groupAudioPath);
            finalAudioPath = result.audioPath;
            wordBoundaries = result.wordBoundaries;
          }
        }

        completedGroups++;
        const currentProgress = 15 + Math.floor((completedGroups / totalGroups) * 70);
        this.updateProgress(taskId, currentProgress, `正在合成語音 (${completedGroups}/${totalGroups})...`);

        return {
          index: i,
          type: group.type,
          audioPath: finalAudioPath,
          wordBoundaries: wordBoundaries,
          originalLines: group.originalLines
        };
      });

      const groupResults = await Promise.all(groupTasks);

      // 6. 排序結果並計算時間軸 (LRC)
      this.updateProgress(taskId, 85, '正在合併音訊與生成歌詞...');
      const sortedResults = groupResults.sort((a, b) => a.index - b.index);

      const audioPaths = [];
      const lrcLines = [];
      let timelineMs = 0;

      for (const item of sortedResults) {
        audioPaths.push(item.audioPath);

        // 獲取組音訊的精確毫秒長度
        const duration = await audioService.getDuration(item.audioPath);

        if (item.type === 'comment') {
          // 說明行：直接寫入對應的靜音行
          const commentText = item.originalLines[0];
          lrcLines.push(`${lrcService.formatTimeMs(timelineMs)}${commentText}`);
        } else {
          // 普通文字組：透過 WordBoundary 產生精確的逐行歌詞
          const originalText = item.originalLines.join('\n');
          const groupLrc = lrcService.generateLRC(originalText, item.wordBoundaries, timelineMs);
          if (groupLrc) {
            lrcLines.push(groupLrc);
          }
        }

        // 時間軸累加
        timelineMs += duration;
      }

      // 輸出最終音檔與歌詞
      const finalMp3Path = path.join('output', `${originalName}_${taskId}.mp3`);
      const finalLrcPath = path.join('output', `${originalName}_${taskId}.lrc`);

      if (!fs.existsSync('output')) {
        fs.mkdirSync('output', { recursive: true });
      }

      // 合併音軌
      await audioService.mergeAudio(audioPaths, finalMp3Path);

      // 寫入帶 BOM 格式的 LRC，確保在 Windows 系統中顯示正常
      const finalLrcContent = `[ti:${originalName}]\n[ar:Edge TTS]\n\n` + lrcLines.join('\n');
      fs.writeFileSync(finalLrcPath, '\ufeff' + finalLrcContent, 'utf8');

      // 7. 打包為 ZIP
      this.updateProgress(taskId, 95, '正在打包檔案...');
      const zip = new JSZip();
      zip.file(`${originalName}.mp3`, fs.readFileSync(finalMp3Path));
      zip.file(`${originalName}.lrc`, fs.readFileSync(finalLrcPath));
      
      const zipPath = path.join('output', `${originalName}_${taskId}.zip`);
      const zipContent = await zip.generateAsync({ type: 'nodebuffer' });
      fs.writeFileSync(zipPath, zipContent);

      // 清除生成的單獨最終 mp3 與 lrc 檔，我們只保留 zip
      if (fs.existsSync(finalMp3Path)) fs.unlinkSync(finalMp3Path);
      if (fs.existsSync(finalLrcPath)) fs.unlinkSync(finalLrcPath);

      // 8. 清理臨時檔案
      // 成功完成，刪除任務專屬的暫存資料夾及其內容
      if (fs.existsSync(tempDir)) {
        try {
          const files = fs.readdirSync(tempDir);
          for (const f of files) {
            fs.unlinkSync(path.join(tempDir, f));
          }
          fs.rmdirSync(tempDir);
          console.log(`[Clean] 任務 ${taskId} 暫存資料夾已成功清理`);
        } catch (e) {
          console.error(`[Clean Error] 清理暫存資料夾失敗: ${tempDir}`, e);
        }
      }

      // 刪除上傳的原始檔案
      if (fs.existsSync(file.path)) {
        try { fs.unlinkSync(file.path); } catch (e) { console.error(`刪除上傳檔失敗: ${file.path}`, e); }
      }

      // 9. 更新任務狀態
      await prisma.conversionTask.update({
        where: { id: taskId },
        data: { status: 'COMPLETED', progress: 100, resultPath: zipPath }
      });

      this.updateProgress(taskId, 100, '轉換完成！');
      return { taskId, zipPath };

    } catch (error) {
      console.error('Conversion Error:', error);
      
      // 發生錯誤或當機時保留 tempDir 內的已合成音訊暫存檔，以供下次「斷點續傳」使用。
      // 只刪除本次上傳的臨時原始檔案。
      if (fs.existsSync(file.path)) {
        try { fs.unlinkSync(file.path); } catch (e) {}
      }

      await prisma.conversionTask.update({
        where: { id: taskId },
        data: { status: 'FAILED', errorMessage: error.message }
      });

      this.updateProgress(taskId, 0, `發生錯誤: ${error.message}`);
      throw error;
    }
  }

  updateProgress(taskId, progress, action) {
    if (this.io) {
      this.io.emit('task_update', { taskId, progress, action });
    }
    console.log(`[Task ${taskId}] ${progress}%: ${action}`);
  }
}

module.exports = new ConverterService();


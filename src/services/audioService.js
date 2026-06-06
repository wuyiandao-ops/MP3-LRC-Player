const ffmpeg = require('fluent-ffmpeg');
const fs = require('fs');
const path = require('path');

// 顯式設定 FFmpeg 路徑
ffmpeg.setFfmpegPath('D:\\\\[Tools]\\ffmpeg\\bin\\ffmpeg.exe');

class AudioService {
  /**
   * 獲取音訊檔案長度 (ms)
   */
  async getDuration(filePath) {
    return new Promise((resolve, reject) => {
      // 確保檔案存在且不為空
      if (!fs.existsSync(filePath) || fs.statSync(filePath).size === 0) {
        return reject(new Error(`檔案不存在或為空: ${filePath}`));
      }

      // 增加重試機制，防止 FFmpeg 在寫入完成前讀取
      let retries = 3;
      const probe = () => {
        ffmpeg.ffprobe(filePath, (err, metadata) => {
          if (err || !metadata || !metadata.format) {
            if (retries > 0) {
              retries--;
              setTimeout(probe, 500); // 等待 500ms 後重試
            } else {
              reject(new Error(`FFprobe 讀取元數據失敗: ${err ? err.message : 'metadata 為空'}`));
            }
          } else {
            resolve(metadata.format.duration * 1000);
          }
        });
      };
      probe();
    });
  }

  /**
   * 合併多個 MP3 檔案
   * 使用 concat 模式
   */
  async mergeAudio(audioPaths, outputPath) {
    if (audioPaths.length === 0) {
      throw new Error('無音訊檔案可合併');
    }
    if (audioPaths.length === 1) {
      fs.copyFileSync(audioPaths[0], outputPath);
      return outputPath;
    }

    // 在目標路徑旁建立臨時的 filelist.txt
    const tempDir = path.dirname(outputPath);
    const fileListPath = path.join(tempDir, `filelist_${Date.now()}_${Math.random().toString(36).substr(2, 5)}.txt`);
    
    // 寫入符合 FFmpeg concat 的格式: file 'absolute_path' (正斜線)
    const fileContent = audioPaths.map(p => `file '${path.resolve(p).replace(/\\/g, '/')}'`).join('\n');
    fs.writeFileSync(fileListPath, fileContent, 'utf8');

    return new Promise((resolve, reject) => {
      ffmpeg()
        .input(fileListPath)
        .inputOptions(['-f concat', '-safe 0'])
        .outputOptions('-c copy')
        .on('start', (cmd) => {
          console.log('FFmpeg Concat 合併開始，命令:', cmd);
        })
        .on('error', (err, stdout, stderr) => {
          console.error('FFmpeg Concat 錯誤:', err.message);
          console.error('FFmpeg stderr:', stderr);
          if (fs.existsSync(fileListPath)) {
            try { fs.unlinkSync(fileListPath); } catch (e) {}
          }
          reject(new Error(`FFmpeg 合併失敗: ${err.message}`));
        })
        .on('end', () => {
          console.log('FFmpeg Concat 合併完成:', outputPath);
          if (fs.existsSync(fileListPath)) {
            try { fs.unlinkSync(fileListPath); } catch (e) {}
          }
          resolve(outputPath);
        })
        .save(outputPath);
    });
  }
}

module.exports = new AudioService();

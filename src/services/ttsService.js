const axios = require('axios');
const path = require('path');
const fs = require('fs');
const pLimit = require('p-limit');

class TTSService {
  constructor() {
    this.limit = pLimit(4); 
    this.apiUrl = 'http://127.0.0.1:8000/synthesize';
  }

  async generateSilence(durationMs, outputPath) {
    return new Promise((resolve, reject) => {
      const { exec } = require('child_process');
      const durationSeconds = durationMs / 1000;
      const ffmpegPath = 'D:\\\\[Tools]\\ffmpeg\\bin\\ffmpeg.exe';
      const cmd = `"${ffmpegPath}" -y -f lavfi -i anullsrc=r=24000:cl=mono -t ${durationSeconds} -c:a libmp3lame "${outputPath}"`;
      
      exec(cmd, (error, stdout, stderr) => {
        if (error) {
          console.error("FFmpeg 生成靜音失敗:", error.message);
          reject(new Error("靜音生成失敗: " + error.message));
        } else {
          resolve({ audioPath: outputPath, wordBoundaries: [], isSilence: true });
        }
      });
    });
  }

  isSpeakable(s) {
    const cleaned = s.replace(/[^\u4e00-\u9fff\u3400-\u4dbf\w0-9]/g, '');
    return cleaned.length >= 1;
  }

  async synthesizeChunk(text, voice, taskId, chunkIndex, rate = '+0%', pitch = '+0Hz', isTitle = false, customAudioPath = null) {
    const uploadDir = path.resolve('uploads');
    const tempAudioFile = customAudioPath ? path.resolve(customAudioPath) : path.join(uploadDir, `${taskId}_${chunkIndex}.mp3`);
    const tempJsonFile = tempAudioFile.replace(/\.mp3$/, '.json');

    return this.limit(async () => {
        const payload = {
            text: text,
            voice: voice,
            output_file: tempAudioFile,
            json_file: tempJsonFile,
            rate: rate,
            pitch: pitch,
            use_ssml: isTitle
        };

        // 發送 HTTP 請求給 Python 服務
        await axios.post(this.apiUrl, payload);

        // 重試讀取機制 (防止磁碟延遲)
        let retries = 5;
        while (retries > 0) {
            if (fs.existsSync(tempJsonFile)) {
                try {
                    const wordBoundaries = JSON.parse(fs.readFileSync(tempJsonFile, 'utf8'));
                    // 任務成功時會由 converterService 整包刪除，這裡保留以支援斷點續傳快取
                    // if (fs.existsSync(tempJsonFile)) fs.unlinkSync(tempJsonFile);
                    return { audioPath: tempAudioFile, wordBoundaries, chunkIndex };
                } catch (e) {
                    // JSON 未寫完
                }
            }
            await new Promise(r => setTimeout(r, 100));
            retries--;
        }
        throw new Error(`讀取 WordBoundary JSON 失敗: ${tempJsonFile}`);
    });
  }
}

module.exports = new TTSService();

const { Telegraf } = require('telegraf');
const axios = require('axios');
const fs = require('fs');
const path = require('path');
const converterService = require('./converterService');

class BotService {
  constructor() {
    this.token = process.env.TELEGRAM_BOT_TOKEN;
    if (this.token && this.token !== 'your_bot_token_here') {
      this.bot = new Telegraf(this.token);
      this.setup();
    } else {
      console.warn('Telegram Bot Token 未設定，跳過 Bot 初始化。');
    }
  }

  setup() {
    this.bot.start((ctx) => ctx.reply('歡迎使用專業 MP3+LRC 轉存工具！請直接傳送 TXT, DOCX 或 EPUB 檔案給我。'));

    this.bot.on('document', async (ctx) => {
      const doc = ctx.message.document;
      const fileId = doc.file_id;
      const fileName = doc.file_name;
      const extension = path.extname(fileName).toLowerCase();

      if (!['.txt', '.docx', '.epub'].includes(extension)) {
        return ctx.reply('抱歉，僅支援 TXT, DOCX 或 EPUB 格式。');
      }

      ctx.reply(`收到檔案：${fileName}，正在開始轉檔...`);

      try {
        // 下載檔案到本地
        const fileUrl = await ctx.telegram.getFileLink(fileId);
        const tempPath = path.join('uploads', `${Date.now()}_${fileName}`);
        
        const response = await axios({
          method: 'get',
          url: fileUrl.href,
          responseType: 'stream'
        });

        const writer = fs.createWriteStream(tempPath);
        response.data.pipe(writer);

        writer.on('finish', async () => {
          try {
            // 調用轉換服務
            const result = await converterService.convert({
              path: tempPath,
              originalname: fileName
            });

            // 傳送結果 ZIP 檔案
            await ctx.replyWithDocument({ source: result.zipPath });
            ctx.reply('轉檔完成！已傳送 ZIP 包。');
            
            // 刪除本地臨時上傳檔
            if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
          } catch (err) {
            ctx.reply(`轉檔過程中發生錯誤：${err.message}`);
          }
        });

      } catch (error) {
        ctx.reply(`下載檔案失敗：${error.message}`);
      }
    });

    this.bot.launch();
    console.log('Telegram Bot 已啟動。');
  }
}

module.exports = new BotService();

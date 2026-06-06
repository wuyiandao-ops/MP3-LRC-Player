const express = require('express');
const router = express.Router();
const multer = require('multer');
const converterService = require('../services/converterService');
const path = require('path');

// 設定上傳存放位置
const upload = multer({ dest: 'uploads/' });

router.post('/', upload.array('files'), async (req, res) => {
  if (!req.files || req.files.length === 0) {
    return res.status(400).json({ error: '請選擇檔案' });
  }

  const { voice, rate, pitch } = req.body;
  const crypto = require('crypto');
  const taskIds = [];

  for (const file of req.files) {
    // 修正 Multer 讀取中文檔名導致的 Latin-1 亂碼問題，轉回 UTF-8
    const decodedName = Buffer.from(file.originalname, 'latin1').toString('utf8');
    file.originalname = decodedName;

    // 基於檔案名稱、檔案大小以及語音設定生成唯一的 MD5 雜湊，作為任務 ID 實現斷點續傳
    const hashInput = `${decodedName}_${file.size}_${voice}_${rate}_${pitch}`;
    const taskId = crypto.createHash('md5').update(hashInput).digest('hex');
    
    taskIds.push({ taskId, fileName: decodedName });

    // 異步開始轉換
    converterService.convert(file, { voice, rate, pitch }, taskId)
      .catch(err => console.error(`[Background conversion error for task ${taskId}]:`, err));
  }

  res.json({ message: '多檔案轉檔已啟動', tasks: taskIds });
});

// 試聽語音 API
router.post('/preview', async (req, res) => {
  const { voice, rate, pitch } = req.body;
  const ttsService = require('../services/ttsService');
  const path = require('path');
  const fs = require('fs');

  // 保險：確保上傳資料夾存在
  if (!fs.existsSync('uploads')) fs.mkdirSync('uploads');

  const previewText = "您好！今天天氣很好！";
  const taskId = 'test'; // 使用固定簡短名稱
  
  try {
    const result = await ttsService.synthesizeChunk(previewText, voice, taskId, 0, rate, pitch);
    
    if (fs.existsSync(result.audioPath)) {
      res.sendFile(path.resolve(result.audioPath), {}, (err) => {
        // 傳送完後延遲刪除
        setTimeout(() => {
          if (fs.existsSync(result.audioPath)) fs.unlinkSync(result.audioPath);
        }, 2000);
      });
    } else {
      throw new Error("找不到生成的試聽檔");
    }
  } catch (error) {
    console.error('[試聽報錯]:', error.message);
    res.status(500).json({ error: '試聽失敗', message: error.message });
  }
});

// 下載結果 API
router.get('/download/:taskId', async (req, res) => {
  const { taskId } = req.params;
  const prisma = require('../utils/prisma');
  
  const task = await prisma.conversionTask.findUnique({ where: { id: taskId } });
  if (!task || !task.resultPath) {
    return res.status(404).json({ error: '找不到檔案' });
  }

  res.download(task.resultPath);
});

// 預覽 LRC 內容 API (用於前端平滑預覽)
router.get('/preview-lrc/:taskId', async (req, res) => {
  const { taskId } = req.params;
  const path = require('path');
  const fs = require('fs');
  const prisma = require('../utils/prisma');

  const task = await prisma.conversionTask.findUnique({ where: { id: taskId } });
  if (!task) return res.status(404).json({ error: '找不到任務' });

  // 從檔名推測 lrc 路徑 (與 converterService 命名規則一致)
  const originalName = path.parse(task.fileName).name;
  const lrcPath = path.join('output', `${originalName}_${taskId}.lrc`);

  if (fs.existsSync(lrcPath)) {
    const content = fs.readFileSync(lrcPath, 'utf8');
    res.json({ content });
  } else {
    res.status(404).json({ error: '找不到歌詞檔' });
  }
});

module.exports = router;

const prisma = require('../utils/prisma');

// 取得所有字典條目
exports.getAllEntries = async (req, res) => {
  try {
    const entries = await prisma.pronunciationDictionary.findMany({
      orderBy: { createdAt: 'desc' }
    });
    res.json(entries);
  } catch (error) {
    res.status(500).json({ error: '無法讀取字典', message: error.message });
  }
};

// 新增字典條目
exports.createEntry = async (req, res) => {
  const { originalWord, phoneticWord, category } = req.body;
  
  if (!originalWord || !phoneticWord) {
    return res.status(400).json({ error: '請提供原始文字與發音文字' });
  }

  try {
    const entry = await prisma.pronunciationDictionary.upsert({
      where: { originalWord },
      update: { phoneticWord, category },
      create: { originalWord, phoneticWord, category }
    });
    res.status(201).json(entry);
  } catch (error) {
    res.status(500).json({ error: '無法建立條目', message: error.message });
  }
};

// 刪除字典條目
exports.deleteEntry = async (req, res) => {
  const { id } = req.params;
  
  try {
    await prisma.pronunciationDictionary.delete({
      where: { id: parseInt(id) }
    });
    res.json({ message: '條目已刪除' });
  } catch (error) {
    res.status(500).json({ error: '無法刪除條目', message: error.message });
  }
};

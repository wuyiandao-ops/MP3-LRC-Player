const prisma = require('../utils/prisma');

class PreprocessorService {
  /**
   * 清洗文本，修復標題斷行，並保留 # 說明行
   */
  cleanText(text) {
    if (!text) return '';
    
    // 移除 /* ... */ 區塊 (跨行)
    let cleaned = text.replace(/\/\*[\s\S]*?\*\//g, '');
    
    // 取得所有行，不再過濾 # 開頭的行
    let lines = cleaned.split(/\r?\n/);
    
    // --- 標題合併邏輯 (基於空行特徵優化版) ---
    const titlePattern = /^[\(（]?[0-9一二三四五六七八九十百]+[\)）]?[、．. ]?$/;
    const mergedLines = [];
    
    for (let i = 0; i < lines.length; i++) {
      let current = lines[i].trim();
      if (!current) continue;

      // 如果是 # 說明行，直接保留
      if (current.startsWith('#')) {
        mergedLines.push(current);
        continue;
      }

      // 判斷是否為標題序號
      const isSequence = titlePattern.test(current);
      
      if (isSequence) {
        let nextContentIdx = i + 1;
        while (nextContentIdx < lines.length && !lines[nextContentIdx].trim()) {
          nextContentIdx++;
        }

        if (nextContentIdx < lines.length) {
          let nextContent = lines[nextContentIdx].trim();
          // 如果下一行剛好也是 # 開頭，就不合併
          if (!nextContent.startsWith('#')) {
            mergedLines.push(current + " " + nextContent);
            i = nextContentIdx;
            continue;
          }
        }
      } 
      
      mergedLines.push(current);
    }
    
    return mergedLines.join('\n');
  }

  /**
   * 套用字典替換，並返回可用於 TTS 的文本
   * 同時返回一個映射表，用於後續 LRC 還原原始文字
   */
  async applyDictionary(text) {
    const dictionary = await prisma.pronunciationDictionary.findMany();
    if (dictionary.length === 0) {
      return { ttsText: text, replacements: [] };
    }

    let ttsText = text;
    const replacements = [];

    // 依照字數長度排序字典，避免短詞先替換影響長詞 (例如 "般若" 與 "般若波羅蜜")
    const sortedDict = [...dictionary].sort((a, b) => b.originalWord.length - a.originalWord.length);

    for (const entry of sortedDict) {
      // 建立正則表達式，全域替換
      const regex = new RegExp(entry.originalWord, 'g');
      
      // 這裡簡單記錄替換關係，進階實作可能需要記錄精確位置偏移
      // 但對於 Edge-TTS 的 WordBoundary 來說，只要我們在生成 LRC 時知道哪些詞被改過即可
      if (ttsText.includes(entry.originalWord)) {
        replacements.push({
          original: entry.originalWord,
          phonetic: entry.phoneticWord
        });
        ttsText = ttsText.replace(regex, entry.phoneticWord);
      }
    }

    return { ttsText, replacements };
  }

  /**
   * 完整的預處理流程
   */
  async prepare(rawText) {
    const cleaned = this.cleanText(rawText);
    let { ttsText, replacements } = await this.applyDictionary(cleaned);
    
    // 語氣優化：將驚嘆號替換為逗號，避免 TTS 在驚嘆號前產生不自然的拉長音 (Elongation) 或過度強調
    ttsText = ttsText.replace(/！/g, '，').replace(/!/g, ',');
    
    return {
      originalText: cleaned, // 清洗後但未替換發音的原始文字 (用於 LRC)
      ttsText,               // 替換發音與標點後的文字 (用於 TTS)
      replacements           // 替換紀錄
    };
  }
}

module.exports = new PreprocessorService();

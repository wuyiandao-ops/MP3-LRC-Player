class LRCService {
  /**
   * 格式化時間 (ms -> [mm:ss.xx])
   */
  formatTimeMs(totalMs) {
    const minutes = Math.floor(totalMs / 60000);
    const seconds = Math.floor((totalMs % 60000) / 1000);
    const ms = Math.floor((totalMs % 1000) / 10);

    return `[${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}.${ms.toString().padStart(2, '0')}]`;
  }

  /**
   * 生成 LRC 內容 (單字級精確對齊版)
   */
  generateLRC(originalText, boundaries, globalOffsetMs = 0) {
    if (!originalText || !boundaries || boundaries.length === 0) {
      return this.segmentText(originalText || "").map(seg => `${this.formatTimeMs(globalOffsetMs)}${seg}`).join('\n');
    }

    const segments = this.segmentText(originalText);
    const lrcLines = [];
    let currentBoundaryIdx = 0;

    for (const seg of segments) {
      // 清理歌詞段落，僅保留比對用的核心文字
      const segClean = seg.replace(/[^\u4e00-\u9fff\u3400-\u4dbf\w]/g, '');
      if (!segClean) {
        // 如果是純標點行，沿用當前時間
        const time = currentBoundaryIdx < boundaries.length ? boundaries[currentBoundaryIdx].start : 0;
        lrcLines.push(`${this.formatTimeMs(time + globalOffsetMs)}${seg}`);
        continue;
      }

      // 尋找此段落起始文字對應的 Boundary
      let matchedIdx = -1;
      for (let i = currentBoundaryIdx; i < boundaries.length; i++) {
        const bText = boundaries[i].text.replace(/[^\u4e00-\u9fff\u3400-\u4dbf\w]/g, '');
        if (segClean.startsWith(bText) || bText.startsWith(segClean)) {
          matchedIdx = i;
          break;
        }
      }

      if (matchedIdx !== -1) {
        // 抓到起始時間
        const startTime = boundaries[matchedIdx].start + globalOffsetMs;
        lrcLines.push(`${this.formatTimeMs(startTime)}${seg}`);

        // 重要：消耗掉該段落涵蓋的所有 Boundary，確保下一個段落從正確位置開始
        let charsToConsume = segClean.length;
        let j = matchedIdx;
        while (j < boundaries.length && charsToConsume > 0) {
          const bText = boundaries[j].text.replace(/[^\u4e00-\u9fff\u3400-\u4dbf\w]/g, '');
          charsToConsume -= bText.length;
          j++;
        }
        currentBoundaryIdx = j;
      } else {
        // 萬一沒對上，補救措施：使用最後一個已知的時間點
        const fallbackTime = currentBoundaryIdx < boundaries.length ? 
          boundaries[currentBoundaryIdx].start + globalOffsetMs : 
          (boundaries.length > 0 ? boundaries[boundaries.length-1].start + globalOffsetMs : globalOffsetMs);
        lrcLines.push(`${this.formatTimeMs(fallbackTime)}${seg}`);
      }
    }

    return lrcLines.join('\n');
  }

  /**
   * 使用者特定斷行邏輯 (標點驅動版)
   */
  segmentText(text) {
    const lines = text.split(/\r?\n/).map(l => l.trim()).filter(l => l);
    const segments = [];
    
    // 標點符號清單 (用於換行觸發，包含句點與逗點類)
    const breakPunctuations = ['。', '？', '！', '；', '：', '.', '?', '!', ';', ':', '，', '、', ','];
    // 說明行與序號偵測
    const seqPattern = /^[\(（]?[0-9一二三四五六七八九十百]+[\)）]?[、．. ]?$/;

    for (let line of lines) {
      // 規則 3：偵測到句首為 # 即為說明行，直接作為一行處理
      if (line.startsWith('#')) {
        segments.push(line);
        continue;
      }

      // 處理包含連續 5 個以上空格的行 (可能是預處理合併的標題)
      if (/[ 　]{5,}/.test(line)) {
        const parts = line.split(/[ 　]{5,}/);
        let buffer = "";
        for (let i = 0; i < parts.length; i++) {
          const part = parts[i];
          if (!part) continue;

          if (buffer === "" && seqPattern.test(part) && i < parts.length - 1) {
            buffer = part + " ";
          } else {
            this.applySemanticRules(buffer + part, segments, breakPunctuations);
            buffer = "";
          }
        }
        if (buffer) segments.push(buffer.trim());
      } else {
        this.applySemanticRules(line, segments, breakPunctuations);
      }
    }
    return segments;
  }

  /**
   * 語意化斷行與長度控制演算法 (累積大於等於25字後，遇到任何標點符號即斷行；超長無標點句絕不斷行)
   */
  applySemanticRules(text, resultList, punctuations) {
    let current = "";
    const getCleanLength = (s) => s.replace(/[^\u4e00-\u9fff\u3400-\u4dbf\w0-9]/g, '').length;

    for (let i = 0; i < text.length; i++) {
      const char = text[i];
      current += char;
      
      const cleanLen = getCleanLength(current);
      
      // 1. 如果累積字數小於 25，不管遇到什麼都不斷行
      if (cleanLen < 25) {
        continue;
      }
      
      // 2. 如果累積字數 >= 25：遇到任何標點符號 (逗點或句點) 即觸發斷行
      if (cleanLen >= 25) {
        if (punctuations.includes(char)) {
          while (i + 1 < text.length && ['」', '』', '）', '】', '>', '"', "'"].includes(text[i + 1])) {
            current += text[i + 1];
            i++;
          }
          resultList.push(current.trim());
          current = "";
        }
        continue;
      }
    }
    
    if (current.trim()) {
      resultList.push(current.trim());
    }
  }

  /**
   * 將全文切分為最大 limit 字的大段落，確保不會在單字或句子中間切斷 (以換行或句號優先)
   */
  segmentBigChunks(text, limit = 2500) {
    if (!text) return [];
    
    // 優先以換行符分割
    const paragraphs = text.split(/\r?\n/);
    const chunks = [];
    let currentChunk = "";

    for (const para of paragraphs) {
      if (!para.trim()) continue;

      if ((currentChunk.length + para.length + 1) > limit) {
        if (currentChunk) {
          chunks.push(currentChunk.trim());
          currentChunk = "";
        }
        
        // 如果單一落長度本身就超過 limit，則需要以標點符號進行精細切割
        if (para.length > limit) {
          let subPara = para;
          while (subPara.length > limit) {
            // 尋找 limit 附近最近的句點、問號、嘆號、分號
            let cutIndex = -1;
            const punctuations = ['。', '？', '！', '；', '?', '!'];
            for (let i = limit; i > 0; i--) {
              if (punctuations.includes(subPara[i])) {
                cutIndex = i + 1; // 包含標點
                break;
              }
            }
            // 若找不到標點，就退而求其次找逗點
            if (cutIndex === -1) {
              const commas = ['，', '、', ','];
              for (let i = limit; i > 0; i--) {
                if (commas.includes(subPara[i])) {
                  cutIndex = i + 1;
                  break;
                }
              }
            }
            // 如果連逗點都沒有，就強制切斷
            if (cutIndex === -1) {
              cutIndex = limit;
            }
            chunks.push(subPara.substring(0, cutIndex).trim());
            subPara = subPara.substring(cutIndex);
          }
          currentChunk = subPara;
        } else {
          currentChunk = para;
        }
      } else {
        currentChunk += (currentChunk ? "\n" : "") + para;
      }
    }

    if (currentChunk.trim()) {
      chunks.push(currentChunk.trim());
    }

    return chunks;
  }

}

module.exports = new LRCService();

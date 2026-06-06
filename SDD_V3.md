# 軟體設計文件 (SDD)：專業多格式轉存 MP3+LRC 智慧工具 (V3.0 實際落地版)

## 1. 系統架構演進
為了解決跨語言調用的效能瓶頸，V3.0 棄用了低效的 `spawn` 子程序喚醒模式，改為**微服務 (Microservices) 架構**：

```ascii
[React Client] <--(WebSocket)--> [Node.js Express Backend]
(Port: 5173)                           (Port: 3000)
                                           | HTTP JSON API
                                           v
[SQLite Database] <------------> [Python FastAPI TTS Server]
(Prisma ORM)                           (Port: 8000)
                                     [edge-tts Engine]
```

## 2. 核心邏輯實現 (大段落與 WordBoundary 雙層對齊)
早期版本嘗試逐句合成，導致 I/O 爆炸；現已全面重構為「**大段落並行合成 + 字級時間戳回填**」架構：

1. **分組演算法 (Grouping)**：將處理好的字串依據 `2500` 字為上限，切分成若干大段落組 (Group)。
2. **非同步合成 (Async TTS)**：Node.js 將這些大段落平行送往 Python API (由 `p-limit` 控制最大併發數為 3 路)。
3. **字級對齊 (WordBoundary)**：Python 端呼叫 Edge-TTS 產出音訊時，同步擷取並回傳字元級別的 `WordBoundary` 時間陣列。
4. **時間累加與 LRC 渲染**：
   - Node.js 在收到分段音訊後，利用 `ffprobe` 取得精確毫秒時長，並作為下一段的時間偏移基準 (Global Offset)。
   - 透過 `lrcService.js` 消耗 `WordBoundary` 陣列，精準將原始文字 (Original Text) 回填至對應的時間戳記中。

## 3. 音訊無損合併 (Concat Demuxer)
面對長達十幾小時的長篇音訊，傳統的字串命令合併會觸發 Windows 的最大字元長度限制。
*   **解法**：實作 `Concat Demuxer`。後端動態生成 `filelist.txt`，並利用 FFmpeg `ffmpeg -f concat -safe 0 -i filelist.txt -c copy` 進行毫秒級別的無損串接。記憶體佔用降至最低。

## 4. 目錄與暫存檔管理 (斷點續傳機制)
*   **任務獨立化**：每次請求會依據 `(檔名+大小+語音參數)` 的 MD5 產生獨一無二的 `taskId`。
*   **暫存隔離**：建立獨立的 `uploads/temp_{taskId}/` 資料夾存放分組 MP3 與 JSON。
*   **快取命中 (Cache Hit)**：若轉檔中途服務崩潰或重新啟動，系統偵測到對應的 `group_N.mp3` 且檔案大小 > 0，將直接讀取 JSON 載入時間軸，大幅節省重算時間。
*   **安全清理**：當任務順利打包成 ZIP 後，系統會自動遞迴刪除該 `taskId` 專屬的暫存資料夾。

## 5. 資料庫與防護設計
*   **資料庫**：SQLite (`prisma/dev.db`)。
    *   `PronunciationDictionary`: `originalWord` / `phoneticWord`。
    *   `ConversionTask`: `taskId` / `status` / `progress` / `resultPath`。
*   **路徑安全 (Path Traversal Protection)**：Python TTS 伺服器強制檢查前端傳入的儲存路徑是否具備專案 `Root` 前綴，阻絕本機任意檔案覆寫漏洞。

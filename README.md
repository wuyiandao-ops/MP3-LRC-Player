# TXT2MP3_LRC：專業多格式轉存 MP3+LRC 智慧工具 (V2.0 Pro)

這是一款專為長篇文獻（佛學、古籍）設計的專業 TTS 工具，支援 TXT、DOCX、EPUB 多格式解析，並實現「聽音正確，閱字無誤」的 LRC 歌詞同步體驗。

# Document to MP3+LRC Converter & Reader

## 📌 專案簡介 / About the Project
本專案是一款強大的文字轉語音（TTS）與電子書閱讀工具，支援將常見的文本格式轉換為帶有歌詞字幕的音訊檔案，並提供流暢的同步朗讀體驗。

This project is a powerful Text-to-Speech (TTS) and e-book reading tool designed to convert standard text formats into audio files with synchronized lyrics/subtitles, providing a seamless read-aloud experience.

---

## ✨ 核心功能 / Key Features

### 🇹🇼 中文
* **多格式轉換**：支援將 **TXT**、**DOCX** 及 **EPUB** 格式的電子書或文件，快速轉換為 **MP3（音訊）+ LRC（同步字幕）** 檔案。
* **動態同步朗讀**：內建類似電子書閱讀器的播放介面，語音與文字精準同步，實現**逐行依次往下**的沉浸式閱讀與聆聽體驗。

### 🇬🇧 English
* **Multi-Format Conversion**: Effortlessly convert **TXT**, **DOCX**, and **EPUB** files into **MP3 (Audio) + LRC (Synchronized Subtitles)** format.
* **Synchronized Read-Aloud**: Features an intuitive, e-book reader-like interface that synchronizes voice and text perfectly, allowing users to follow along **line by line** as the content is read aloud.


## 🚀 執行教學

### 1. 環境準備
請確保您的電腦已安裝：
- [Node.js](https://nodejs.org/) (LTS 版本)
- [Python 3.11+](https://www.python.org/) (需勾選 Add to PATH)
- [FFmpeg](https://www.gyan.dev/ffmpeg/builds/) (需將 bin 資料夾加入系統環境變數)

### 2. 設定後端伺服器 (Root 目錄)
打開 CMD 並執行：
```cmd
# 安裝語音套件
pip install -r requirements.txt

# 安裝後端套件
npm install

# 初始化資料庫
npx prisma migrate dev --name init

# 匯入專業發音字典 (如：般若、南無)
node src/utils/seed_dict.js

# 啟動後端
npm start
```

### 3. 設定前端介面 (client 目錄)
打開另一個 CMD 並執行：
```cmd
cd client
npm install
npm run dev
```

### 4. 開始使用
打開瀏覽器前往：`http://localhost:5173/`

---

## ✨ 核心特色
- **聽閱分離**：語音讀發音（波惹），歌詞顯示原文（般若）。
- **並行加速**：3 路並行合成，轉檔速度提升 200%。
- **語氣優化**：自動偵測「如是我聞」等關鍵字調優語氣。
- **15字斷行**：專為手機閱讀設計的歌詞斷行演算法。
- **專業字典**：內建持久化 SQLite 字典，支援手動校正。

## 📄 技術文件
- [產品需求文件 (PRD_V3 落地版)](PRD_V3.md)
- [技術設計文件 (SDD_V3 落地版)](SDD_V3.md)

const fs = require('fs');
const mammoth = require('mammoth');
const JSZip = require('jszip');
const path = require('path');

class ParserService {
  /**
   * 解析文字檔案 (.txt)
   */
  async parseTxt(filePath) {
    try {
      const data = fs.readFileSync(filePath, 'utf8');
      return data;
    } catch (error) {
      throw new Error(`TXT 解析失敗: ${error.message}`);
    }
  }

  /**
   * 解析 Word 檔案 (.docx)
   */
  async parseDocx(filePath) {
    try {
      const result = await mammoth.extractRawText({ path: filePath });
      return result.value;
    } catch (error) {
      throw new Error(`DOCX 解析失敗: ${error.message}`);
    }
  }

  /**
   * 解析 EPUB 檔案 (.epub)
   */
  async parseEpub(filePath) {
    try {
      const data = fs.readFileSync(filePath);
      const zip = await JSZip.loadAsync(data);
      
      // 1. 找 container.xml
      const containerFile = zip.file("META-INF/container.xml");
      if (!containerFile) throw new Error("無效的 EPUB：找不到 container.xml");
      const containerXml = await containerFile.async("text");
      
      // 2. 找 rootfile (.opf)
      const rootfileMatch = containerXml.match(/full-path="([^"]+)"/);
      if (!rootfileMatch) throw new Error("無效的 EPUB：container.xml 中找不到 rootfile");
      const opfPath = rootfileMatch[1];
      const opfDir = path.dirname(opfPath) === '.' ? '' : path.dirname(opfPath) + '/';
      
      const opfFile = zip.file(opfPath);
      if (!opfFile) throw new Error("無效的 EPUB：找不到 .opf 檔案");
      const opfXml = await opfFile.async("text");
      
      // 3. 解析 manifest 與 spine
      const manifestItemRegex = /<item\s+[^>]*id="([^"]+)"[^>]*href="([^"]+)"[^>]*>/gi;
      const manifest = {};
      let m;
      while ((m = manifestItemRegex.exec(opfXml)) !== null) {
        manifest[m[1]] = m[2];
      }
      
      const spineItemrefRegex = /<itemref\s+[^>]*idref="([^"]+)"/gi;
      const spine = [];
      while ((m = spineItemrefRegex.exec(opfXml)) !== null) {
        spine.push(m[1]);
      }
      
      let fullText = '';
      // 4. 根據 spine 順序讀取 HTML
      for (const idref of spine) {
        const href = manifest[idref];
        if (!href) continue;
        
        const lowerHref = href.toLowerCase();
        // 跳過可能是版權或目錄的關鍵字 (PRD 需求)
        if (lowerHref.includes('copyright') || lowerHref.includes('title') || lowerHref.includes('nav')) continue;
        
        let targetPath = opfDir + href;
        targetPath = decodeURIComponent(targetPath);
        
        const htmlFile = zip.file(targetPath);
        if (htmlFile) {
          const html = await htmlFile.async("text");
          const cleanText = html.replace(/<[^>]*>?/gm, ' ')
                                .replace(/\s+/g, ' ')
                                .trim();
          fullText += cleanText + '\n\n';
        }
      }
      return fullText;
    } catch (error) {
      throw new Error(`EPUB 內容提取失敗: ${error.message}`);
    }
  }

  /**
   * 根據副檔名自動選擇解析器
   */
  async parseFile(filePath, extension) {
    const ext = extension.toLowerCase().replace('.', '');
    switch (ext) {
      case 'txt':
        return await this.parseTxt(filePath);
      case 'docx':
        return await this.parseDocx(filePath);
      case 'epub':
        return await this.parseEpub(filePath);
      default:
        throw new Error(`不支援的檔案格式: ${extension}`);
    }
  }
}

module.exports = new ParserService();

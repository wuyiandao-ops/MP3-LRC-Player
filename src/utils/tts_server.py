from fastapi import FastAPI, Request
import uvicorn
import asyncio
import edge_tts
import json
import os
import uvicorn

app = FastAPI()

async def generate_tts_async(text, voice, output_file, json_file, rate, pitch, use_ssml):
    if use_ssml:
        text = f'<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="zh-TW"><prosody pitch="+5%" rate="-5%">{text}</prosody></speak>'

    communicate = edge_tts.Communicate(text, voice, rate=rate, pitch=pitch)
    words_data = []

    with open(output_file, "wb") as f:
        async for chunk in communicate.stream():
            if chunk["type"] == "audio":
                f.write(chunk["data"])
            elif chunk["type"] in ["WordBoundary", "SentenceBoundary"]:
                words_data.append({
                    "start": chunk["offset"] / 10000,
                    "duration": chunk["duration"] / 10000,
                    "text": chunk["text"],
                    "type": chunk["type"]
                })
        f.flush()
        os.fsync(f.fileno())
    
    with open(json_file, "w", encoding="utf-8") as f:
        json.dump(words_data, f, ensure_ascii=False)
        f.flush()
        os.fsync(f.fileno())

@app.post("/synthesize")
async def synthesize(request: Request):
    data = await request.json()
    try:
        # 基本安全檢查：確保寫入路徑位於專案的 temp 或 uploads 資料夾內，防止本機任意檔案寫入漏洞
        output_file = data["output_file"]
        json_file = data["json_file"]
        
        # 轉換為絕對路徑進行檢查
        project_root = os.path.abspath(os.path.join(os.path.dirname(__file__), '../../'))
        if not (os.path.abspath(output_file).startswith(project_root) and os.path.abspath(json_file).startswith(project_root)):
            raise Exception("Security Error: Target path is outside the project directory.")

        await generate_tts_async(
            data["text"], 
            data["voice"], 
            data["output_file"], 
            data["json_file"], 
            data["rate"], 
            data["pitch"], 
            data["use_ssml"]
        )
        return {"status": "success"}
    except Exception as e:
        return {"status": "error", "message": str(e)}

if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=8000)

import asyncio
import edge_tts
import json
import sys
import os

# 模擬一個簡單的 FIFO 隊列，Node.js 寫入任務清單，Python 讀取並處理
# 為了穩定，我們保持橋接，但將 Bridge 改為「長連接」模式 (基於標準輸入指令)

async def generate_tts(text, voice, output_file, json_file, rate, pitch, use_ssml):
    # 針對標題的 SSML 處理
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
    
    with open(json_file, "w", encoding="utf-8") as f:
        json.dump(words_data, f, ensure_ascii=False)

def main():
    # 強制設定標準輸出與輸入的編碼與錯誤處理方式
    sys.stdin.reconfigure(encoding='utf-8', errors='replace')
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    
    # 使用絕對路徑
    error_log = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../tts_error.log")
    
    print("TTS_READY")
    sys.stdout.flush()
    
    for line in sys.stdin:
        try:
            # 預期 Node 傳入 JSON 指令
            command = json.loads(line.strip())
            if command["action"] == "synthesize":
                asyncio.run(generate_tts(
                    command["text"], 
                    command["voice"], 
                    command["output_file"], 
                    command["json_file"], 
                    command["rate"], 
                    command["pitch"], 
                    command["use_ssml"]
                ))
                print("TTS_DONE")
            elif command["action"] == "exit":
                break
            sys.stdout.flush()
        except Exception as e:
            # 發生錯誤時輸出錯誤訊息到錯誤日誌，並通知 Node.js
            with open(error_log, "a", encoding="utf-8") as f:
                f.write(f"TTS_ERROR: {str(e)}\n")
            print(f"TTS_ERROR: {str(e)}")
            sys.stdout.flush()

if __name__ == "__main__":
    main()

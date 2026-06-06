import sys
import os
import asyncio
import edge_tts
import re
import json
import wave
import subprocess
import mammoth # 引入 mammoth

# 模擬一個簡單的斷行與處理邏輯
def segment_text(text):
    lines = [l.strip() for l in text.splitlines() if l.strip()]
    segments = []
    # 標點符號驅動斷行
    break_punctuations = ['。', '？', '！', '；', '：', '.', '?', '!', ';', ':']
    
    for line in lines:
        if line.startswith('#'):
            segments.append(line)
            continue
            
        current = ""
        for char in line:
            current += char
            if char in break_punctuations:
                segments.append(current.strip())
                current = ""
        if current.strip():
            segments.append(current.strip())
    return segments

async def synthesize_line(text, voice, output_file, rate="+0%", pitch="+0Hz", is_title=False):
    if is_title:
        text = f'<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="zh-TW"><prosody pitch="+5%" rate="-5%">{text}</prosody></speak>'
    
    communicate = edge_tts.Communicate(text, voice, rate=rate, pitch=pitch)
    await communicate.save(output_file)

def get_audio_duration(file_path):
    # 使用 ffmpeg 獲取時長
    cmd = ['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', file_path]
    result = subprocess.run(cmd, capture_output=True, text=True)
    return float(result.stdout.strip()) * 1000

def generate_silence(ms, output_file):
    with wave.open(output_file, 'wb') as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(24000)
        f.writeframes(b'\x00' * int(ms * 48))

async def main():
    if len(sys.argv) < 2:
        print("Error: Missing input file argument")
        return

    input_file = sys.argv[1].strip('"')
    # 使用 splitext 準確取得副檔名
    _, ext = os.path.splitext(input_file.lower())
    
    # 提供預設值以防參數缺失
    output_dir = sys.argv[2].strip('"') if len(sys.argv) > 2 else os.path.join(os.path.dirname(input_file), "output_test")
    voice = sys.argv[3].strip('"') if len(sys.argv) > 3 else "zh-TW-HsiaoChenNeural"
    
    # 處理 DOCX 檔案
    if ext == '.docx':
        with open(input_file, "rb") as docx_file:
            result = mammoth.extract_raw_text(docx_file)
            text = result.value
    else:
        with open(input_file, 'r', encoding='utf-8') as f:
            text = f.read()
        
    segments = segment_text(text)
    
    if not os.path.exists(output_dir):
        os.makedirs(output_dir)
        
    audio_paths = []
    timeline_ms = 0
    lrc_lines = []
    
    for i, seg in enumerate(segments):
        print(f"處理行 {i+1}/{len(segments)}: {seg[:10]}...", flush=True)
        audio_path = os.path.join(output_dir, f"line_{i}.mp3")
        is_title = (len(seg) < 15 and re.match(r'^[\(（]?[0-9一二三四五六七八九十百]+[\)）]?[、．. ]?$', seg))
        
        # 產生靜音或語音
        if seg.startswith('#'):
            generate_silence(100, audio_path)
        else:
            await synthesize_line(seg, voice, audio_path, is_title=is_title)
            
        # 記錄時間戳 (MM:SS.xx)
        minutes = int(timeline_ms // 60000)
        seconds = int((timeline_ms % 60000) // 1000)
        ms = int((timeline_ms % 1000) // 10)
        lrc_lines.append(f"[{minutes:02}:{seconds:02}.{ms:02}]{seg}")
        
        # 更新時間軸
        duration = get_audio_duration(audio_path)
        timeline_ms += duration
        
        # 呼吸停連
        pause_ms = 150
        if seg.endswith(('。', '！', '？', '.')): pause_ms = 600
        elif seg.endswith(('，', '、', '；', '：')): pause_ms = 300
        elif seg.startswith('#'): pause_ms = 800
        
        silence_path = os.path.join(output_dir, f"pause_{i}.mp3")
        generate_silence(pause_ms, silence_path)
        
        audio_paths.append(audio_path)
        audio_paths.append(silence_path)
        timeline_ms += pause_ms
        
    # 合併音訊 (FFmpeg)
    print("正在合併所有音訊片段...", flush=True)
    concat_file = os.path.join(output_dir, "concat.txt")
    with open(concat_file, 'w') as f:
        for p in audio_paths:
            f.write(f"file '{p.replace(os.sep, '/')}'\n")
            
    final_mp3 = os.path.join(output_dir, "final.mp3")
    subprocess.run(['ffmpeg', '-f', 'concat', '-safe', '0', '-i', concat_file, '-c', 'copy', final_mp3])
    
    print("正在產出 LRC...", flush=True)
    with open(os.path.join(output_dir, "final.lrc"), 'w', encoding='utf-8') as f:
        f.write('\ufeff' + "\n".join(lrc_lines))
        
    print("DONE", flush=True)

if __name__ == "__main__":
    asyncio.run(main())

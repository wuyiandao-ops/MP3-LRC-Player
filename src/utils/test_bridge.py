import sys
import json
import os

def main():
    # 強制設定編碼
    sys.stdin.reconfigure(encoding='utf-8', errors='replace')
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    
    print("READY")
    sys.stdout.flush()
    
    for line in sys.stdin:
        try:
            command = json.loads(line.strip())
            if command["action"] == "test":
                # 測試寫入檔案
                target_file = command["file"]
                with open(target_file, "w", encoding="utf-8") as f:
                    f.write("TEST_SUCCESS")
                print("SUCCESS")
            elif command["action"] == "exit":
                break
            sys.stdout.flush()
        except Exception as e:
            print(f"ERROR: {str(e)}")
            sys.stdout.flush()

if __name__ == "__main__":
    main()

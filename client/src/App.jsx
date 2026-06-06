import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import { io } from 'socket.io-client';
import confetti from 'canvas-confetti';

const API_BASE = 'http://localhost:3000';
const socket = io(API_BASE);

function App() {
  const [files, setFiles] = useState([]);
  const [voice, setVoice] = useState('zh-TW-HsiaoChenNeural');
  const [speed, setSpeed] = useState(1.0);
  const [pitch, setPitch] = useState(0);
  const [tasks, setTasks] = useState({});
  const [isProcessing, setIsProcessing] = useState(false);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [rules, setRules] = useState([]);
  const [newRule, setNewRule] = useState({ orig: '', targ: '' });
  const [previewLrc, setPreviewLrc] = useState(null);

  useEffect(() => {
    fetchRules();
    socket.on('task_update', (data) => {
      setTasks(prev => {
        const updated = {
          ...prev,
          [data.taskId]: {
            ...prev[data.taskId],
            progress: data.progress,
            action: data.action,
            status: data.progress === 100 ? 'COMPLETED' : 'PROCESSING'
          }
        };
        const allDone = Object.values(updated).every(t => t.status === 'COMPLETED' || t.status === 'FAILED');
        if (data.progress === 100 && !prev[data.taskId]?.notified) {
           if (allDone) {
             confetti({ particleCount: 150, spread: 70, origin: { y: 0.6 } });
             setIsProcessing(false);
           }
           updated[data.taskId].notified = true;
           // 自動抓取第一個完成的 LRC 進行預覽演示
           fetchLrc(data.taskId);
        }
        return updated;
      });
    });
    return () => socket.off('task_update');
  }, []);

  const fetchLrc = async (taskId) => {
    try {
      // 這裡假設後端有一個 API 可以讀取 LRC 內容進行預覽
      // 或是我們先模擬一段，讓使用者看到「減少晃動」的效果
      const res = await axios.get(`${API_BASE}/api/convert/preview-lrc/${taskId}`);
      setPreviewLrc(res.data.content);
    } catch (e) {
      console.warn("無法取得預覽 LRC");
    }
  };

  const fetchRules = async () => {
    try {
      const res = await axios.get(`${API_BASE}/api/dict`);
      setRules(res.data);
    } catch (e) {
      console.error("無法取得字典", e);
    }
  };

  const addRule = async () => {
    if (!newRule.orig) return;
    try {
      await axios.post(`${API_BASE}/api/dict`, { originalWord: newRule.orig, phoneticWord: newRule.targ });
      setNewRule({ orig: '', targ: '' });
      fetchRules();
    } catch (e) {
      alert("儲存規則失敗");
    }
  };

  const deleteRule = async (id) => {
    try {
      await axios.delete(`${API_BASE}/api/dict/${id}`);
      fetchRules();
    } catch (e) {
      alert("移除規則失敗");
    }
  };

  const handlePreview = async () => {
    setIsPreviewing(true);
    const rateValue = Math.round((speed - 1) * 100);
    const rateStr = rateValue >= 0 ? `+${rateValue}%` : `${rateValue}%`;
    const pitchStr = pitch >= 0 ? `+${pitch}Hz` : `${pitch}Hz`;
    try {
      const response = await axios.post(`${API_BASE}/api/convert/preview`, {
        voice,
        rate: rateStr,
        pitch: pitchStr
      }, { responseType: 'blob' });
      const url = window.URL.createObjectURL(response.data);
      const audio = new Audio(url);
      await audio.play();
      audio.onended = () => {
        setIsPreviewing(false);
        window.URL.revokeObjectURL(url);
      };
    } catch (error) {
      setIsPreviewing(false);
    }
  };

  const handleUpload = async () => {
    if (files.length === 0) return;
    setIsProcessing(true);
    const rateValue = Math.round((speed - 1) * 100);
    const rateStr = rateValue >= 0 ? `+${rateValue}%` : `${rateValue}%`;
    const pitchStr = pitch >= 0 ? `+${pitch}Hz` : `${pitch}Hz`;
    const formData = new FormData();
    for (const f of files) { formData.append('files', f); }
    formData.append('voice', voice);
    formData.append('rate', rateStr);
    formData.append('pitch', pitchStr);
    try {
      const res = await axios.post(`${API_BASE}/api/convert`, formData);
      const newTasks = {};
      res.data.tasks.forEach(t => {
        newTasks[t.taskId] = { fileName: t.fileName, progress: 0, action: '任務已建立', status: 'PENDING' };
      });
      setTasks(prev => ({ ...prev, ...newTasks }));
    } catch (error) {
      alert('上傳失敗');
      setIsProcessing(false);
    }
  };

  return (
    <div className="st-container">
      <div className="st-sidebar">
        <h2>⚙️ 系統設定</h2>
        {/* ... (語音設定保持不變) ... */}
        <label>語音夥伴</label>
        <select className="st-control" value={voice} onChange={(e) => setVoice(e.target.value)}>
          <optgroup label="台灣 (TW)">
            <option value="zh-TW-HsiaoChenNeural">曉臻 (女 - 內定)</option>
            <option value="zh-TW-YunJheNeural">雲哲 (男)</option>
          </optgroup>
          <optgroup label="中國大陸 (CN)">
            <option value="zh-CN-YunjianNeural">雲健 (男 - 內定)</option>
            <option value="zh-CN-YunyangNeural">雲揚 (男)</option>
            <option value="zh-CN-XiaoxiaoNeural">曉曉 (女)</option>
            <option value="zh-CN-YunxiNeural">雲希 (男)</option>
          </optgroup>
        </select>
        <button className="st-button" style={{ background: '#6c757d', fontSize: '0.8rem', padding: '5px', marginTop: '5px' }} onClick={handlePreview} disabled={isPreviewing}>
          {isPreviewing ? '🔊 播放中...' : '▶️ 試聽選中語音'}
        </button>
        <label>說話語速: {speed}x</label>
        <input type="range" className="st-control" min="0.5" max="2.0" step="0.1" value={speed} onChange={(e) => setSpeed(e.target.value)} />
        <label>音調微調: {pitch}</label>
        <input type="range" className="st-control" min="-50" max="50" step="1" value={pitch} onChange={(e) => setPitch(e.target.value)} />
        
        <div style={{ marginTop: '30px', padding: '15px', border: '1px solid #E8E2D6', borderRadius: '8px', background: '#FDF6E3' }}>
          <h3 style={{ fontSize: '1rem', color: '#B58900', margin: '0 0 10px 0' }}>🎧 專業播放器</h3>
          <p style={{ fontSize: '0.85rem', color: '#586E75', lineHeight: '1.5' }}>
            已完成日間舒適閱讀優化，支援零動畫翻頁體驗。
          </p>
          <a 
            href="/player/index.html" 
            target="_blank" 
            rel="noopener noreferrer"
            className="st-button"
            style={{ 
              display: 'block', 
              textAlign: 'center', 
              textDecoration: 'none', 
              background: '#B58900', 
              marginTop: '10px' 
            }}
          >
            🚀 啟動專業播放器
          </a>
        </div>
      </div>

      <div className="st-main">
        <h1>專業文字轉語音工具 (禪意版)</h1>
        <p style={{ textAlign: 'center', fontWeight: 800 }}>優化歌詞切換視覺，減少閱讀疲勞。</p>
        <hr />

        <div className="st-columns">
          <div className="st-col-left">
            <div className="st-subheader">📁 1. 上傳檔案 (支援多選)</div>
            <input type="file" className="st-control" accept=".docx,.txt,.epub" multiple onChange={(e) => setFiles(Array.from(e.target.files))} />
            {files.length > 0 && <p style={{ fontSize: '0.8rem' }}>📊 已選擇 {files.length} 個檔案</p>}
            <button className="st-button" onClick={handleUpload} disabled={files.length === 0 || isProcessing}>🚀 開始批次轉換</button>

            <div style={{ marginTop: '20px' }}>
              {Object.entries(tasks).reverse().map(([id, task]) => (
                <div key={id} style={{ marginBottom: '15px', padding: '10px', border: '1px solid #ddd', borderRadius: '6px' }}>
                  <div style={{ fontWeight: 'bold', fontSize: '0.9rem' }}>📄 {task.fileName}</div>
                  <div style={{ fontSize: '0.8rem', color: '#666' }}>{task.action} ({task.progress}%)</div>
                  <div className="st-progress-bar" style={{ height: '8px', marginTop: '5px' }}>
                    <div className="st-progress-fill" style={{ width: `${task.progress}%` }}></div>
                  </div>
                  {task.status === 'COMPLETED' && (
                    <a href={`${API_BASE}/api/convert/download/${id}`} className="st-button" style={{ marginTop: '10px', display: 'block', textAlign: 'center', textDecoration: 'none', background: '#28a745', fontSize: '0.8rem', padding: '5px 0' }}>📥 下載 ZIP</a>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="st-col-right">
            <div className="st-subheader">📋 2. 手動校正發音</div>
            <div style={{ padding: '10px', border: '1.5px solid #E8E2D6', borderRadius: '6px' }}>
              <label>原本文字</label>
              <input className="st-control" value={newRule.orig} onChange={(e) => setNewRule({...newRule, orig: e.target.value})} />
              <label>取代唸法</label>
              <input className="st-control" value={newRule.targ} onChange={(e) => setNewRule({...newRule, targ: e.target.value})} />
              <button className="st-button" onClick={addRule}>確認儲存規則</button>
            </div>
            <table className="rule-table">
              <thead><tr><th>ID</th><th>字</th><th>唸</th><th>操作</th></tr></thead>
              <tbody>
                {rules.map(r => (
                  <tr key={r.id}><td style={{ width: '40px' }}>{r.id}</td><td>{r.originalWord}</td><td>{r.phoneticWord}</td><td><button style={{ color: 'red', border: 'none', background: 'none', cursor: 'pointer' }} onClick={() => deleteRule(r.id)}>🗑️</button></td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

export default App;

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const SCREENSHOT_DIR = path.join(DATA_DIR, 'screenshots');
const PROMPTS_FILE = path.join(DATA_DIR, 'prompts.json');
const LOGS_FILE = path.join(DATA_DIR, 'logs.json');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');

const MAX_SCREENSHOTS = 5;
const MAX_PROMPT_HISTORY = 5;

function readJSON(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf-8'));
  } catch (e) {
    console.error(`[wan-video-auto] อ่านไฟล์ ${file} ไม่ได้ (${e.message}) — ใช้ค่าว่างแทนชั่วคราว`);
    return fallback;
  }
}

function writeJSON(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf-8');
}

// ---------- Prompts ----------
function getPrompts() {
  return readJSON(PROMPTS_FILE, []);
}

function setPrompts(promptsArray) {
  writeJSON(PROMPTS_FILE, promptsArray);
}

// รับข้อความก้อนเดียวรูปแบบ "1) ... 2) ... 12) ..." แล้วแยกเป็น array เรียงตามเลข
function parsePromptBlock(rawText) {
  if (!rawText || !rawText.trim()) return [];

  // จับคู่แบบ "N)" ตามด้วยเนื้อหาจนกว่าจะเจอ "N+1)" ถัดไป หรือจบข้อความ
  const regex = /(\d+)\)\s*([\s\S]*?)(?=(?:\d+\)\s*)|$)/g;
  const results = [];
  let match;
  while ((match = regex.exec(rawText)) !== null) {
    const index = parseInt(match[1], 10);
    const content = match[2].trim();
    if (content.length > 0) {
      results.push({ index, text: content });
    }
  }
  results.sort((a, b) => a.index - b.index);
  return results.map(r => r.text);
}

// ---------- Config / Accounts ----------
function getConfig() {
  return readJSON(CONFIG_FILE, { accounts: [], timing: {}, selectors: {}, promptHistory: [], chromeWindow: {}, chromeZoom: 100 });
}

function setConfig(newConfig) {
  writeJSON(CONFIG_FILE, newConfig);
}

// ---------- Prompt history ----------
// เก็บข้อความพร้อมต์ดิบ (rawText) ล่าสุด 5 รายการไว้ใน config.promptHistory
// ไม่เก็บซ้ำติดกัน (ถ้าเหมือนกับรายการบนสุดเป๊ะ จะไม่เพิ่มซ้ำ)
function pushPromptHistory(rawText) {
  const config = getConfig();
  config.promptHistory = config.promptHistory || [];

  const trimmed = (rawText || '').trim();
  if (!trimmed) return config.promptHistory;

  if (config.promptHistory[0] !== trimmed) {
    config.promptHistory.unshift(trimmed);
    config.promptHistory = config.promptHistory.slice(0, MAX_PROMPT_HISTORY);
    setConfig(config);
  }

  return config.promptHistory;
}

// ---------- Screenshots ----------
function ensureScreenshotDir() {
  if (!fs.existsSync(SCREENSHOT_DIR)) fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
}

// ลบรูปเก่าถ้าเกิน MAX_SCREENSHOTS รูป (เรียกตอนเริ่มรันโปรแกรม และหลังบันทึกรูปใหม่)
function cleanupScreenshots() {
  ensureScreenshotDir();
  const files = fs.readdirSync(SCREENSHOT_DIR)
    .map(name => ({
      name,
      full: path.join(SCREENSHOT_DIR, name),
      mtime: fs.statSync(path.join(SCREENSHOT_DIR, name)).mtimeMs
    }))
    .sort((a, b) => b.mtime - a.mtime); // ใหม่สุดก่อน

  const toDelete = files.slice(MAX_SCREENSHOTS);
  for (const f of toDelete) {
    fs.unlinkSync(f.full);
  }
}

function saveScreenshotPath(accountLabel) {
  ensureScreenshotDir();
  const safeLabel = String(accountLabel).replace(/[^a-zA-Z0-9ก-๙_-]/g, '_');
  const filename = `error_${safeLabel}_${Date.now()}.png`;
  return path.join(SCREENSHOT_DIR, filename);
}

// ---------- Logs / History ----------
function getLogs() {
  return readJSON(LOGS_FILE, []);
}

function appendLog(entry) {
  const logs = getLogs();
  logs.unshift({
    id: Date.now() + '-' + Math.random().toString(36).slice(2, 8),
    timestamp: new Date().toISOString(),
    ...entry
  });
  writeJSON(LOGS_FILE, logs);
  return logs;
}

function clearLogs() {
  writeJSON(LOGS_FILE, []);
  // ลบไฟล์ screenshot ทั้งหมดในโฟลเดอร์จริงด้วย
  ensureScreenshotDir();
  const files = fs.readdirSync(SCREENSHOT_DIR);
  for (const f of files) {
    fs.unlinkSync(path.join(SCREENSHOT_DIR, f));
  }
}

function deleteLogEntry(id) {
  const logs = getLogs();
  const entry = logs.find(l => l.id === id);
  const remaining = logs.filter(l => l.id !== id);
  writeJSON(LOGS_FILE, remaining);
  // ถ้า entry มี screenshot ที่ผูกอยู่ ให้ลบไฟล์จริงด้วย
  if (entry && entry.screenshotPath && fs.existsSync(entry.screenshotPath)) {
    fs.unlinkSync(entry.screenshotPath);
  }
  return remaining;
}

// ---------- Storage size ----------
function getFolderSizeMB(dirPath) {
  let total = 0;
  function walk(p) {
    const stat = fs.statSync(p);
    if (stat.isDirectory()) {
      for (const child of fs.readdirSync(p)) walk(path.join(p, child));
    } else {
      total += stat.size;
    }
  }
  if (fs.existsSync(dirPath)) walk(dirPath);
  return +(total / (1024 * 1024)).toFixed(2);
}

module.exports = {
  DATA_DIR,
  SCREENSHOT_DIR,
  getPrompts,
  setPrompts,
  parsePromptBlock,
  getConfig,
  setConfig,
  pushPromptHistory,
  cleanupScreenshots,
  saveScreenshotPath,
  ensureScreenshotDir,
  getLogs,
  appendLog,
  clearLogs,
  deleteLogEntry,
  getFolderSizeMB
};

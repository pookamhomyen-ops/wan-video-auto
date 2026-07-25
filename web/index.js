const express = require('express');
const path = require('path');
const fs = require('fs');
const store = require('./store');
const automation = require('./automation');

const app = express();
app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, '..', 'web')));

const PORT = process.env.PORT || 3000;

const DEFAULT_CHROME_WINDOW = { width: 1366, height: 768 };
const DEFAULT_CHROME_ZOOM = 100;

// ---------- สถานะการรัน (แชร์ระหว่าง request) ----------
let sseClients = [];
let controlState = { running: false, paused: false, stopped: false };

function emit(event) {
  const payload = `data: ${JSON.stringify(event)}\n\n`;
  sseClients.forEach(res => res.write(payload));
}

app.get('/api/stream', (req, res) => {
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive'
  });
  res.flushHeaders();
  sseClients.push(res);
  req.on('close', () => {
    sseClients = sseClients.filter(c => c !== res);
  });
});

// ---------- Prompts ----------
app.get('/api/prompts', (req, res) => {
  res.json(store.getPrompts());
});

app.post('/api/prompts', (req, res) => {
  const { rawText } = req.body;
  const parsed = store.parsePromptBlock(rawText || '');
  store.setPrompts(parsed);
  const promptHistory = store.pushPromptHistory(rawText || '');
  res.json({ ok: true, count: parsed.length, prompts: parsed, promptHistory });
});

// ---------- Config (รายชื่อบัญชี, ค่าเวลา, selector, ความละเอียด/zoom) ----------
app.get('/api/config', (req, res) => {
  res.json(store.getConfig());
});

app.post('/api/config', (req, res) => {
  store.setConfig(req.body);
  res.json({ ok: true });
});

// รีเซ็ตเฉพาะค่าความละเอียด/zoom กลับเป็นค่าเริ่มต้น (ไม่แตะรายชื่อบัญชี/พร้อมต์)
app.post('/api/config/reset', (req, res) => {
  const config = store.getConfig();
  config.chromeWindow = { ...DEFAULT_CHROME_WINDOW };
  config.chromeZoom = DEFAULT_CHROME_ZOOM;
  store.setConfig(config);
  res.json({ ok: true, config });
});

// รายชื่อโปรไฟล์ Chrome ทั้งหมดที่เจอในเครื่อง (ใช้แสดงเป็นตัวเลือกตอนเพิ่มบัญชี)
app.get('/api/chrome-profiles', (req, res) => {
  const config = store.getConfig();
  const userDataDir = (config.chromeUserDataDir && config.chromeUserDataDir.trim())
    ? config.chromeUserDataDir.trim()
    : automation.autoDetectUserDataDir();
  if (!userDataDir || !fs.existsSync(userDataDir)) {
    return res.json({ ok: false, profiles: [], error: 'หาโฟลเดอร์โปรไฟล์ Chrome ไม่เจอ' });
  }
  const profiles = automation.listChromeProfileNames(userDataDir);
  res.json({ ok: true, profiles });
});

// ---------- History / Logs ----------
app.get('/api/logs', (req, res) => {
  res.json(store.getLogs());
});

app.delete('/api/logs', (req, res) => {
  store.clearLogs();
  res.json({ ok: true });
});

app.delete('/api/logs/:id', (req, res) => {
  const remaining = store.deleteLogEntry(req.params.id);
  res.json({ ok: true, remaining: remaining.length });
});

app.get('/api/storage-size', (req, res) => {
  const mb = store.getFolderSizeMB(store.DATA_DIR);
  res.json({ mb });
});

// ---------- Screenshot files ----------
app.use('/screenshots', express.static(store.SCREENSHOT_DIR));

// ---------- Run control ----------
app.post('/api/run/start', async (req, res) => {
  if (controlState.running) {
    return res.status(409).json({ ok: false, error: 'มีการรันอยู่แล้ว' });
  }
  controlState = { running: true, paused: false, stopped: false };
  res.json({ ok: true });

  try {
    await automation.runAllAccounts({ emit, controlState });
  } catch (err) {
    emit({ type: 'fatal_error', error: err.message });
  } finally {
    controlState.running = false;
  }
});

app.post('/api/run/pause', (req, res) => {
  controlState.paused = true;
  emit({ type: 'paused' });
  res.json({ ok: true });
});

app.post('/api/run/resume', (req, res) => {
  controlState.paused = false;
  emit({ type: 'resumed' });
  res.json({ ok: true });
});

app.post('/api/run/stop', (req, res) => {
  controlState.stopped = true;
  controlState.paused = false;
  automation.forceKillAllChrome();
  res.json({ ok: true });
});

app.get('/api/run/status', (req, res) => {
  res.json(controlState);
});

app.listen(PORT, () => {
  console.log(`Wan Video Auto กำลังทำงานที่ http://localhost:${PORT}`);
});

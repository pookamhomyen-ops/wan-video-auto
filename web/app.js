const el = id => document.getElementById(id);

const promptInput = el('promptInput');
const promptCountHint = el('promptCountHint');
const btnPromptHistory = el('btnPromptHistory');
const promptHistoryDropdown = el('promptHistoryDropdown');

const accountList = el('accountList');
const accountPicker = el('accountPicker');
const btnResetAccounts = el('btnResetAccounts');
const resetStatusHint = el('resetStatusHint');

const resolutionPreset = el('resolutionPreset');
const customResRow = el('customResRow');
const customWidth = el('customWidth');
const customHeight = el('customHeight');
const zoomPreset = el('zoomPreset');
const customZoomRow = el('customZoomRow');
const customZoom = el('customZoom');
const btnSaveDisplay = el('btnSaveDisplay');
const btnResetSettings = el('btnResetSettings');

const liveConsole = el('liveConsole');
const progressLabel = el('progressLabel');
const progressCount = el('progressCount');
const currentAccountCard = el('currentAccountCard');
const currentAccountName = el('currentAccountName');
const currentStepText = el('currentStepText');
const historyList = el('historyList');
const storageValue = el('storageValue');
const accountRail = el('accountRail');

const btnStart = el('btnStart');
const btnPause = el('btnPause');
const btnResume = el('btnResume');
const btnStop = el('btnStop');

let currentConfig = { accounts: [], promptHistory: [], chromeWindow: {}, chromeZoom: 100 };
let chromeProfiles = [];

function refreshIcons() {
  if (window.lucide) lucide.createIcons();
}

const pageTitle = el('pageTitle');
document.querySelectorAll('.tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    tab.classList.add('active');
    el('view-' + tab.dataset.tab).classList.add('active');
    if (pageTitle) pageTitle.textContent = tab.dataset.title || tab.textContent.trim();
  });
});

function logLine(text, cls) {
  const div = document.createElement('div');
  if (cls) div.className = cls;
  const time = new Date().toLocaleTimeString('th-TH');
  div.textContent = `[${time}] ${text}`;
  liveConsole.appendChild(div);
  liveConsole.scrollTop = liveConsole.scrollHeight;
}

async function saveConfig() {
  await fetch('/api/config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(currentConfig)
  });
}

function renderRail(accounts) {
  accountRail.innerHTML = '';
  accounts.forEach((name, i) => {
    if (i > 0) {
      const conn = document.createElement('div');
      conn.className = 'rail-connector';
      conn.dataset.index = i;
      accountRail.appendChild(conn);
    }
    const node = document.createElement('div');
    node.className = 'rail-node';
    node.dataset.index = i;
    node.innerHTML = `<div class="dot">${i + 1}</div><div class="name">${name}</div>`;
    accountRail.appendChild(node);
  });
}

function setRailState(index, state) {
  const node = accountRail.querySelector(`.rail-node[data-index="${index}"]`);
  if (node) {
    node.classList.remove('active', 'done', 'error');
    if (state) node.classList.add(state);
  }
  if (state === 'done' || state === 'active') {
    const conn = accountRail.querySelector(`.rail-connector[data-index="${index}"]`);
    if (conn && state === 'done') conn.classList.add('done');
  }
}

function resetRail() {
  accountRail.querySelectorAll('.rail-node').forEach(n => n.classList.remove('active', 'done', 'error'));
  accountRail.querySelectorAll('.rail-connector').forEach(c => c.classList.remove('done'));
}

let lastChromeProfilesError = '';

async function loadChromeProfiles() {
  lastChromeProfilesError = '';
  try {
    const res = await fetch('/api/chrome-profiles').then(r => r.json());
    chromeProfiles = res.profiles || [];
    if (!res.ok) {
      lastChromeProfilesError = res.error || 'หาโปรไฟล์ Chrome ไม่เจอ';
      logLine(lastChromeProfilesError, 'line-error');
    }
  } catch (e) {
    chromeProfiles = [];
    lastChromeProfilesError = 'เรียก API หาโปรไฟล์ Chrome ไม่สำเร็จ (เช็คว่าเซิร์ฟเวอร์รันอยู่หรือไม่)';
  }
  renderAccountPicker();
}

function initialsOf(name) {
  const trimmed = (name || '').trim();
  return trimmed ? trimmed[0].toUpperCase() : '?';
}

function renderAccountPicker() {
  const used = new Set(currentConfig.accounts || []);
  accountPicker.innerHTML = '';

  if (!chromeProfiles.length) {
    accountPicker.innerHTML = '<div class="empty-state" style="padding:16px;"><span>ไม่พบโปรไฟล์ Chrome ในเครื่อง</span></div>';
    return;
  }

  chromeProfiles.forEach(name => {
    const isAdded = used.has(name);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'avatar-btn' + (isAdded ? ' added' : '');
    btn.disabled = isAdded;
    btn.title = isAdded ? `${name} (เพิ่มแล้ว)` : `เพิ่มบัญชี ${name}`;
    btn.innerHTML = `
      <span class="avatar-circle">${isAdded ? '✓' : initialsOf(name)}</span>
      <span class="avatar-label">${name}</span>
    `;
    if (!isAdded) {
      btn.addEventListener('click', async () => {
        currentConfig.accounts = currentConfig.accounts || [];
        currentConfig.accounts.push(name);
        renderAccountList();
        renderRail(currentConfig.accounts);
        await saveConfig();
      });
    }
    accountPicker.appendChild(btn);
  });
}

function renderAccountList() {
  const accounts = currentConfig.accounts || [];
  accountList.innerHTML = '';
  if (!accounts.length) {
    accountList.innerHTML = '<div class="empty-state" style="padding:24px;"><span>ยังไม่มีบัญชี</span></div>';
  } else {
    accounts.forEach((name, i) => {
      const row = document.createElement('div');
      row.className = 'account-row';
      row.innerHTML = `
        <span class="account-order">${i + 1}</span>
        <span class="account-name">${name}</span>
        <div class="account-row-actions">
          <button class="icon-btn small" data-act="up" data-i="${i}" ${i === 0 ? 'disabled' : ''} title="เลื่อนขึ้น"><i data-lucide="chevron-up"></i></button>
          <button class="icon-btn small" data-act="down" data-i="${i}" ${i === accounts.length - 1 ? 'disabled' : ''} title="เลื่อนลง"><i data-lucide="chevron-down"></i></button>
          <button class="icon-btn small danger" data-act="del" data-i="${i}" title="ลบ"><i data-lucide="x"></i></button>
        </div>
      `;
      accountList.appendChild(row);
    });
  }
  refreshIcons();
  renderAccountPicker();
}

accountList.addEventListener('click', async (e) => {
  const btn = e.target.closest('button[data-act]');
  if (!btn) return;
  const i = parseInt(btn.dataset.i, 10);
  const accounts = currentConfig.accounts;
  if (btn.dataset.act === 'up' && i > 0) {
    [accounts[i - 1], accounts[i]] = [accounts[i], accounts[i - 1]];
  } else if (btn.dataset.act === 'down' && i < accounts.length - 1) {
    [accounts[i + 1], accounts[i]] = [accounts[i], accounts[i + 1]];
  } else if (btn.dataset.act === 'del') {
    accounts.splice(i, 1);
  }
  renderAccountList();
  renderRail(accounts);
  await saveConfig();
});

function showResetStatus(text, isError) {
  resetStatusHint.textContent = text;
  resetStatusHint.style.display = 'block';
  resetStatusHint.style.color = isError ? 'var(--danger)' : 'var(--success)';
  logLine(text, isError ? 'line-error' : 'line-success');
}

btnResetAccounts.addEventListener('click', async () => {
  btnResetAccounts.disabled = true;
  showResetStatus('กำลังค้นหาโปรไฟล์ Chrome...', false);
  resetStatusHint.style.color = 'var(--muted)';

  await loadChromeProfiles(); // โหลดใหม่ทุกครั้งที่กด กันข้อมูลเก่าค้าง

  if (!chromeProfiles.length) {
    showResetStatus(lastChromeProfilesError || 'ไม่พบโปรไฟล์ Chrome ในเครื่อง', true);
    btnResetAccounts.disabled = false;
    return;
  }

  if (!confirm(`ดึงบัญชี Chrome ทั้งหมด (${chromeProfiles.length} บัญชี) กลับมาแทนที่ลำดับปัจจุบัน?`)) {
    resetStatusHint.style.display = 'none';
    btnResetAccounts.disabled = false;
    return;
  }

  currentConfig.accounts = [...chromeProfiles];
  renderAccountList();
  renderRail(currentConfig.accounts);
  await saveConfig();
  showResetStatus(`รีเซ็ตบัญชีกลับเป็นทั้งหมด ${chromeProfiles.length} บัญชีแล้ว`, false);
  btnResetAccounts.disabled = false;
});

function renderPromptHistory() {
  const items = currentConfig.promptHistory || [];
  if (!items.length) {
    promptHistoryDropdown.innerHTML = '<div class="empty-state" style="padding:20px;"><span>ยังไม่มีพร้อมต์เก่า</span></div>';
    return;
  }
  promptHistoryDropdown.innerHTML = '';
  items.forEach((text, i) => {
    const item = document.createElement('button');
    item.className = 'history-dropdown-item';
    item.type = 'button';
    item.textContent = text.length > 80 ? text.slice(0, 80) + '…' : text;
    item.addEventListener('click', () => {
      promptInput.value = text;
      promptHistoryDropdown.hidden = true;
    });
    promptHistoryDropdown.appendChild(item);
  });
}

btnPromptHistory.addEventListener('click', (e) => {
  e.stopPropagation();
  promptHistoryDropdown.hidden = !promptHistoryDropdown.hidden;
});

document.addEventListener('click', (e) => {
  if (!promptHistoryDropdown.hidden && !promptHistoryDropdown.contains(e.target) && e.target !== btnPromptHistory) {
    promptHistoryDropdown.hidden = true;
  }
});

const RES_PRESETS = ['1366x768', '1920x1080', '1280x720'];
const ZOOM_PRESETS = ['80', '90', '100', '110', '125'];

function loadDisplaySettings() {
  const w = (currentConfig.chromeWindow && currentConfig.chromeWindow.width) || 1366;
  const h = (currentConfig.chromeWindow && currentConfig.chromeWindow.height) || 768;
  const resKey = `${w}x${h}`;
  if (RES_PRESETS.includes(resKey)) {
    resolutionPreset.value = resKey;
    customResRow.hidden = true;
  } else {
    resolutionPreset.value = 'custom';
    customResRow.hidden = false;
    customWidth.value = w;
    customHeight.value = h;
  }

  const zoom = String(currentConfig.chromeZoom || 100);
  if (ZOOM_PRESETS.includes(zoom)) {
    zoomPreset.value = zoom;
    customZoomRow.hidden = true;
  } else {
    zoomPreset.value = 'custom';
    customZoomRow.hidden = false;
    customZoom.value = zoom;
  }
}

resolutionPreset.addEventListener('change', () => {
  customResRow.hidden = resolutionPreset.value !== 'custom';
});
zoomPreset.addEventListener('change', () => {
  customZoomRow.hidden = zoomPreset.value !== 'custom';
});

btnSaveDisplay.addEventListener('click', async () => {
  let width, height;
  if (resolutionPreset.value === 'custom') {
    width = parseInt(customWidth.value, 10) || 1366;
    height = parseInt(customHeight.value, 10) || 768;
  } else {
    [width, height] = resolutionPreset.value.split('x').map(n => parseInt(n, 10));
  }

  let zoom;
  if (zoomPreset.value === 'custom') {
    zoom = parseInt(customZoom.value, 10) || 100;
  } else {
    zoom = parseInt(zoomPreset.value, 10);
  }

  currentConfig.chromeWindow = { width, height };
  currentConfig.chromeZoom = zoom;
  await saveConfig();
  logLine(`บันทึกการแสดงผล: ${width}x${height}, zoom ${zoom}%`, 'line-success');
});

btnResetSettings.addEventListener('click', async () => {
  if (!confirm('รีเซ็ตความละเอียด/zoom เป็นค่าเริ่มต้น (1366x768, 100%) ?')) return;
  const res = await fetch('/api/config/reset', { method: 'POST' }).then(r => r.json());
  currentConfig = res.config || currentConfig;
  loadDisplaySettings();
  renderAccountList();
  renderRail(currentConfig.accounts || []);
  logLine('รีเซ็ตค่าการแสดงผลเรียบร้อย', 'line-muted');
});

async function loadInitial() {
  const [prompts, config] = await Promise.all([
    fetch('/api/prompts').then(r => r.json()),
    fetch('/api/config').then(r => r.json())
  ]);
  promptCountHint.textContent = prompts.length ? `${prompts.length} รายการ` : 'ยังไม่มีพร้อมต์';

  currentConfig = Object.assign({ accounts: [], promptHistory: [], chromeWindow: {}, chromeZoom: 100 }, config);

  renderRail(currentConfig.accounts || []);
  renderPromptHistory();
  loadDisplaySettings();

  await loadChromeProfiles();
  renderAccountList();

  await refreshHistory();
  await refreshStorage();
}

async function refreshStorage() {
  const { mb } = await fetch('/api/storage-size').then(r => r.json());
  storageValue.textContent = `${mb} MB`;
}

el('btnSubmitPrompts').addEventListener('click', async () => {
  const rawText = promptInput.value;
  const res = await fetch('/api/prompts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rawText })
  }).then(r => r.json());
  promptCountHint.textContent = `${res.count} รายการ`;
  if (res.promptHistory) {
    currentConfig.promptHistory = res.promptHistory;
    renderPromptHistory();
  }
});

function setRunningUI(running) {
  btnStart.disabled = running;
  btnPause.disabled = !running;
  btnStop.disabled = !running;
  btnResume.disabled = true;
}

btnStart.addEventListener('click', async () => {
  liveConsole.innerHTML = '';
  resetRail();
  setRunningUI(true);
  progressLabel.textContent = 'กำลังเริ่มทำงาน...';
  await fetch('/api/run/start', { method: 'POST' });
});

btnPause.addEventListener('click', async () => {
  await fetch('/api/run/pause', { method: 'POST' });
  btnPause.disabled = true;
  btnResume.disabled = false;
});

btnResume.addEventListener('click', async () => {
  await fetch('/api/run/resume', { method: 'POST' });
  btnResume.disabled = true;
  btnPause.disabled = false;
});

btnStop.addEventListener('click', async () => {
  await fetch('/api/run/stop', { method: 'POST' });
  setRunningUI(false);
  progressLabel.textContent = 'หยุดการทำงานแล้ว';
  currentAccountCard.hidden = true;
});

async function refreshHistory() {
  const logs = await fetch('/api/logs').then(r => r.json());
  if (!logs.length) {
    historyList.innerHTML = '<div class="empty-state"><i data-lucide="inbox"></i><span>ยังไม่มีประวัติ</span></div>';
    refreshIcons();
    return;
  }
  historyList.innerHTML = '';
  for (const log of logs) {
    const item = document.createElement('div');
    item.className = 'history-item';
    item.innerHTML = `
      <span class="hi-status-dot ${log.status}"></span>
      <div class="hi-main">
        <div class="hi-account">${log.accountLabel}</div>
        <div class="hi-time">${new Date(log.timestamp).toLocaleString('th-TH')}</div>
      </div>
      <button class="hi-delete" data-id="${log.id}"><i data-lucide="x"></i></button>
    `;
    item.querySelector('.hi-delete').addEventListener('click', async (e) => {
      const id = e.currentTarget.getAttribute('data-id');
      await fetch(`/api/logs/${id}`, { method: 'DELETE' });
      await refreshHistory();
      await refreshStorage();
    });
    historyList.appendChild(item);
  }
  refreshIcons();
}

el('btnRefreshHistory').addEventListener('click', () => { refreshHistory(); refreshStorage(); });

el('btnClearHistory').addEventListener('click', async () => {
  if (!confirm('ลบประวัติทั้งหมด?')) return;
  await fetch('/api/logs', { method: 'DELETE' });
  await refreshHistory();
  await refreshStorage();
});

const source = new EventSource('/api/stream');

source.onmessage = (e) => {
  const evt = JSON.parse(e.data);

  switch (evt.type) {
    case 'run_started':
      progressCount.textContent = `0 / ${evt.total}`;
      logLine(`เริ่มทำงานทั้งหมด ${evt.total} บัญชี`, 'line-muted');
      break;

    case 'progress': {
      progressLabel.textContent = `กำลังทำงาน`;
      progressCount.textContent = `${evt.current} / ${evt.total}`;
      currentAccountCard.hidden = false;
      currentAccountName.textContent = evt.accountLabel;
      currentStepText.textContent = 'กำลังเริ่ม...';
      const idx = evt.current - 1;
      if (idx > 0) setRailState(idx - 1, 'done');
      setRailState(idx, 'active');
      logLine(`▶ บัญชี ${evt.accountLabel} (${evt.current}/${evt.total})`, 'line-muted');
      break;
    }

    case 'step':
      currentStepText.textContent = evt.step;
      logLine(`${evt.accountLabel}: ${evt.step}`);
      break;

    case 'retry':
      logLine(`${evt.accountLabel}: retry ครั้งที่ ${evt.attempt}`, 'line-error');
      break;

    case 'error':
      logLine(`${evt.accountLabel}: ผิดพลาด - ${evt.error}`, 'line-error');
      break;

    case 'account_done': {
      logLine(`${evt.status === 'success' ? '✓' : '✗'} บัญชี ${evt.accountLabel} เสร็จสิ้น`,
        evt.status === 'success' ? 'line-success' : 'line-error');
      const idx = (currentConfig.accounts || []).indexOf(evt.accountLabel);
      if (idx !== -1) setRailState(idx, evt.status === 'success' ? 'done' : 'error');
      refreshHistory();
      refreshStorage();
      break;
    }

    case 'paused':
      progressLabel.textContent = 'พักการทำงาน';
      break;

    case 'resumed':
      progressLabel.textContent = 'กำลังทำงานต่อ...';
      break;

    case 'run_stopped':
      progressLabel.textContent = 'หยุดการทำงานแล้ว';
      setRunningUI(false);
      currentAccountCard.hidden = true;
      break;

    case 'run_finished':
      progressLabel.textContent = 'เสร็จสิ้นทั้งหมด';
      setRunningUI(false);
      currentAccountCard.hidden = true;
      logLine('เสร็จสิ้นทุกบัญชี', 'line-success');
      break;

    case 'fatal_error':
      progressLabel.textContent = 'เกิดข้อผิดพลาด';
      setRunningUI(false);
      logLine(`ข้อผิดพลาด: ${evt.error}`, 'line-error');
      break;
  }
};

refreshIcons();
loadInitial();
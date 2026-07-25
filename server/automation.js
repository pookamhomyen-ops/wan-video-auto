const { execSync, spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');
const store = require('./store');
const ahk = require('./ahk-runner');

// พิกัดปุ่มทั้งหมดที่ calibrate ไว้บนจอ 1366x769 (maximize เต็มจอ) zoom 100%
// คลิกตามพิกัดล้วน ไม่ใช้ image recognition แล้ว
// ปรับได้ผ่าน config.coords ถ้าตำแหน่ง UI จริงไม่ตรงกับค่านี้
const DEFAULT_GOOGLE_LOGIN_X = 1044;
const DEFAULT_GOOGLE_LOGIN_Y = 529;
const DEFAULT_CHECKIN_X = 1277;
const DEFAULT_CHECKIN_Y = 218;
const DEFAULT_PROMPT_FIELD_X = 800;
const DEFAULT_PROMPT_FIELD_Y = 675;
const DEFAULT_SUBMIT_X = 1080;
const DEFAULT_SUBMIT_Y = 645;

// ค่าอ้างอิงตอน calibrate พิกัดด้านบน — ใช้คำนวณ scale เทียบกับค่าจริงที่ผู้ใช้ตั้งในหน้า "การแสดงผล"
const CALIBRATED_WIDTH = 1366;
const CALIBRATED_HEIGHT = 769;
const CALIBRATED_ZOOM = 100;

// หา path ของ Chrome จริงในเครื่องอัตโนมัติ
function autoDetectChromePath() {
  const candidates = [];
  if (process.platform === 'win32') {
    const pf = process.env['PROGRAMFILES'] || 'C:\\Program Files';
    const pf86 = process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)';
    const localAppData = process.env['LOCALAPPDATA'] || path.join(os.homedir(), 'AppData', 'Local');
    candidates.push(
      path.join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(localAppData, 'Google', 'Chrome', 'Application', 'chrome.exe')
    );
  }
  return candidates.find(p => fs.existsSync(p)) || null;
}

// หาโฟลเดอร์ "User Data" ของ Chrome จริง (ที่เก็บโปรไฟล์/บัญชี login ทั้งหมด) — ใช้ตรงๆ ไม่ต้องก็อปแล้ว
function autoDetectUserDataDir() {
  const localAppData = process.env['LOCALAPPDATA'] || path.join(os.homedir(), 'AppData', 'Local');
  const dir = path.join(localAppData, 'Google', 'Chrome', 'User Data');
  return fs.existsSync(dir) ? dir : null;
}

// อ่านไฟล์ Local State ของ Chrome เพื่อจับคู่ "ชื่อบัญชีที่แสดง" -> "ชื่อโฟลเดอร์โปรไฟล์จริง"
// (เช่น "ขอเป็นฟน" -> "Default", "ดาม" -> "Profile 1") เพื่อเปิดตรงโปรไฟล์ด้วย --profile-directory
function getProfileFolderMap(userDataDir) {
  const localStatePath = path.join(userDataDir, 'Local State');
  const map = {};
  if (!fs.existsSync(localStatePath)) return map;
  try {
    const data = JSON.parse(fs.readFileSync(localStatePath, 'utf-8'));
    const infoCache = (data.profile && data.profile.info_cache) || {};
    for (const [folderName, info] of Object.entries(infoCache)) {
      if (info && info.name) map[info.name] = folderName;
    }
  } catch (e) {
    // อ่านไม่ได้ก็คืน map ว่าง จะ fallback ไปใช้ accountLabel เป็นชื่อโฟลเดอร์ตรงๆ แทน
  }
  return map;
}

// คืนรายชื่อบัญชี (ชื่อโปรไฟล์ที่แสดงใน Chrome) ทั้งหมดที่เจอในเครื่อง เรียงตามลำดับใน Local State
function listChromeProfileNames(userDataDir) {
  const map = getProfileFolderMap(userDataDir);
  return Object.keys(map);
}

function forceKillAllChrome() {
  try {
    if (process.platform === 'win32') {
      execSync('taskkill /IM chrome.exe /F /T', { stdio: 'ignore' });
    }
  } catch (e) {
    // ไม่มีโปรเซส Chrome ค้างอยู่ก็ไม่เป็นไร ข้ามไป
  }
}

function clearChromeLocks(userDataDir) {
  const lockFiles = ['SingletonLock', 'SingletonCookie', 'SingletonSocket'];
  for (const name of lockFiles) {
    const p = path.join(userDataDir, name);
    try { if (fs.existsSync(p)) fs.unlinkSync(p); } catch (e) {}
  }
}

function randomDelay(min, max) {
  const ms = Math.floor(Math.random() * (max - min + 1)) + min;
  return new Promise(resolve => setTimeout(resolve, ms));
}

// error พิเศษ ใช้ตัดขั้นตอนทันทีเมื่อผู้ใช้กด "หยุด" กลางบัญชีที่กำลังทำอยู่
class StopRequested extends Error {}
function ensureNotStopped(controlState) {
  if (controlState && controlState.stopped) throw new StopRequested('หยุดทำงานตามคำสั่งผู้ใช้');
}

// ถ่ายสกรีนช็อตเต็มจอ บันทึกเป็น JPEG คุณภาพปานกลาง (ไฟล์เล็ก) ผ่าน PowerShell ที่มีอยู่แล้วในเครื่อง
const SCREENSHOT_PS1 = path.join(__dirname, 'screenshot.ps1');
function captureScreenshot(accountLabel) {
  return new Promise((resolve) => {
    const safeLabel = String(accountLabel).replace(/[^a-zA-Z0-9ก-๙_-]/g, '_');
    const fileName = `${Date.now()}_${safeLabel}.jpg`;
    const fullPath = path.join(store.SCREENSHOT_DIR, fileName);
    const proc = spawn('powershell.exe', [
      '-NoProfile', '-ExecutionPolicy', 'Bypass',
      '-File', SCREENSHOT_PS1,
      '-OutputPath', fullPath,
      '-Quality', '55'
    ], { windowsHide: true });

    const timer = setTimeout(() => { proc.kill(); resolve(null); }, 10000);
    proc.on('close', code => {
      clearTimeout(timer);
      if (code === 0 && fs.existsSync(fullPath)) {
        resolve(fileName); // เก็บแค่ชื่อไฟล์ เว็บอ่านผ่าน /screenshots/<fileName>
      } else {
        resolve(null);
      }
    });
    proc.on('error', () => { clearTimeout(timer); resolve(null); });
  });
}

// บอก Chrome ว่าโปรไฟล์นี้ "ปิดปกติ" ก่อนเปิดรอบใหม่ทุกครั้ง กันป็อปอัพ "คืนค่าหน้านี้ไหม"
// (เกิดเพราะเราใช้ taskkill บังคับปิด Chrome คิดว่าตัวเองแครช)
function markProfileExitedCleanly(userDataDir, profileFolderName) {
  const prefsPath = path.join(userDataDir, profileFolderName, 'Preferences');
  try {
    if (!fs.existsSync(prefsPath)) return;
    const raw = fs.readFileSync(prefsPath, 'utf-8');
    const prefs = JSON.parse(raw);
    prefs.profile = prefs.profile || {};
    prefs.profile.exit_type = 'Normal';
    prefs.profile.exited_cleanly = true;
    fs.writeFileSync(prefsPath, JSON.stringify(prefs));
  } catch (e) {
    // อ่าน/เขียนไฟล์ไม่ได้ก็ข้าม แค่ป็อปอัพจะยังโผล่อยู่ ไม่กระทบการทำงานหลัก
  }
}

// แปลง % zoom เป็น "zoom level" ตามสูตรมาตรฐานของ Chrome (แต่ละ step ห่างกันประมาณ 1.2 เท่า)
function percentToZoomLevel(percent) {
  return Math.log((percent || 100) / 100) / Math.log(1.2);
}

// เขียนทับ Preferences ของโปรไฟล์ให้ Chrome เปิดมาด้วย zoom level ตามที่ตั้งไว้ในหน้า "การแสดงผล"
// (ค่า default_zoom_level ของ profile) + ล้างค่า zoom เฉพาะเว็บไซต์เป้าหมายเดิม กันไม่ให้ทับค่า default ใหม่
function setChromeZoomPreference(userDataDir, profileFolderName, zoomPercent, targetUrl) {
  const prefsPath = path.join(userDataDir, profileFolderName, 'Preferences');
  try {
    if (!fs.existsSync(prefsPath)) return;
    const raw = fs.readFileSync(prefsPath, 'utf-8');
    const prefs = JSON.parse(raw);
    const level = percentToZoomLevel(zoomPercent);

    prefs.profile = prefs.profile || {};
    prefs.profile.default_zoom_level = level;

    try {
      const host = new URL(targetUrl).host;
      if (prefs.partition && prefs.partition.per_host_zoom_levels) {
        for (const key of Object.keys(prefs.partition.per_host_zoom_levels)) {
          if (key.includes(host)) delete prefs.partition.per_host_zoom_levels[key];
        }
      }
    } catch (e) {
      // targetUrl พาร์สไม่ได้ก็ข้ามการล้างค่าเฉพาะเว็บไซต์ ไม่กระทบ default_zoom_level หลัก
    }

    fs.writeFileSync(prefsPath, JSON.stringify(prefs));
  } catch (e) {
    // เขียนไม่ได้ก็ข้าม แค่ zoom จะไม่ตรงค่าที่ตั้งไว้ ต้องตั้งเองใน Chrome
  }
}

// คำนวณพิกัดคลิกจริง 1 จุด โดย scale ตามความละเอียดจอ + zoom ที่ผู้ใช้ตั้งไว้
// (config.chromeWindow = {width, height}, config.chromeZoom = เปอร์เซ็นต์)
function scaleXY(x, y, config) {
  const width = (config.chromeWindow && config.chromeWindow.width) || CALIBRATED_WIDTH;
  const height = (config.chromeWindow && config.chromeWindow.height) || CALIBRATED_HEIGHT;
  const zoom = config.chromeZoom || CALIBRATED_ZOOM;

  const scaleX = (width / CALIBRATED_WIDTH) * (zoom / CALIBRATED_ZOOM);
  const scaleY = (height / CALIBRATED_HEIGHT) * (zoom / CALIBRATED_ZOOM);

  return { x: Math.round(x * scaleX), y: Math.round(y * scaleY) };
}

// คำนวณพิกัดคลิกจริงของทุกขั้นตอน โดย scale พิกัดที่ตั้งไว้ (หรือค่าเริ่มต้น) ตามความละเอียดจอ + zoom
function getScaledCoords(config) {
  const coords = config.coords || {};
  const g = scaleXY(coords.googleLoginX || DEFAULT_GOOGLE_LOGIN_X, coords.googleLoginY || DEFAULT_GOOGLE_LOGIN_Y, config);
  const c = scaleXY(coords.checkinX || DEFAULT_CHECKIN_X, coords.checkinY || DEFAULT_CHECKIN_Y, config);
  const p = scaleXY(coords.promptFieldX || DEFAULT_PROMPT_FIELD_X, coords.promptFieldY || DEFAULT_PROMPT_FIELD_Y, config);
  const s = scaleXY(coords.submitX || DEFAULT_SUBMIT_X, coords.submitY || DEFAULT_SUBMIT_Y, config);

  return {
    googleX: g.x, googleY: g.y,
    checkinX: c.x, checkinY: c.y,
    promptX: p.x, promptY: p.y,
    submitX: s.x, submitY: s.y
  };
}

// เปิด Chrome ตรงเข้าโปรไฟล์จริงที่ต้องการ ด้วย --profile-directory (เปิดแบบปกติ ไม่ใช่ automation)
function launchChromeProfile(chromePath, userDataDir, profileFolderName, url, zoomPercent) {
  markProfileExitedCleanly(userDataDir, profileFolderName);
  setChromeZoomPreference(userDataDir, profileFolderName, zoomPercent, url);
  spawn(chromePath, [
    `--user-data-dir=${userDataDir}`,
    `--profile-directory=${profileFolderName}`,
    '--no-first-run',
    '--no-default-browser-check',
    url
  ], { detached: true, stdio: 'ignore' }).unref();
}

// runOneAccount: ทำงาน 1 รอบสำหรับ 1 บัญชี ด้วย AHK คลิกจริงบนจอ (ไม่มี automation flag ใดๆ)
async function runOneAccount({ accountLabel, accountIndex, promptText, config, emit, controlState }) {
  const { timing, chromeExecutablePath, chromeUserDataDir, ahkExecutablePath, profileFolderName } = config;
  let status = 'success';
  let errorMessage = null;
  let screenshotPath = null;

  const targetUrl = config.targetUrl || 'https://create.wan.video/generate';
  const { googleX, googleY, checkinX, checkinY, promptX, promptY, submitX, submitY } = getScaledCoords(config);

  try {
    emit({ type: 'step', accountLabel, step: `เปิด Chrome (บัญชี ${accountLabel})` });
    clearChromeLocks(chromeUserDataDir);
    launchChromeProfile(chromeExecutablePath, chromeUserDataDir, profileFolderName, targetUrl, config.chromeZoom);

    emit({ type: 'step', accountLabel, step: 'รอหน้าต่าง Chrome เปิด' });
    await ahk.maximizeChrome(ahkExecutablePath);
    ensureNotStopped(controlState);
    await randomDelay(timing.stepDelayMinMs || 800, timing.stepDelayMaxMs || 1600);

    // คลิกตำแหน่งปุ่ม Google sign in ตามพิกัดที่ scale แล้ว (ถ้าไม่มีปุ่มอยู่ตรงนั้นจริง คลิกแล้วจะไม่มีผลอะไร ปลอดภัย)
    emit({ type: 'step', accountLabel, step: 'คลิกตำแหน่งปุ่ม Google sign in' });
    await ahk.clickAt(ahkExecutablePath, googleX, googleY);
    ensureNotStopped(controlState);
    await randomDelay(timing.stepDelayMinMs || 800, timing.stepDelayMaxMs || 1600);

    // คลิกตำแหน่งปุ่ม Check in ตามพิกัดที่ scale แล้ว (ถ้าเช็คอินไปแล้ว/ปุ่มไม่อยู่ตรงนั้น คลิกแล้วจะไม่มีผลอะไร)
    emit({ type: 'step', accountLabel, step: 'คลิกปุ่มเก็บโควต้าฟรี' });
    await ahk.clickAt(ahkExecutablePath, checkinX, checkinY);
    ensureNotStopped(controlState);
    await randomDelay(timing.stepDelayMinMs || 800, timing.stepDelayMaxMs || 1600);

    emit({ type: 'step', accountLabel, step: 'วางพร้อมต์ (Ctrl+V)' });
    await ahk.typeAt(ahkExecutablePath, promptX, promptY, promptText);
    ensureNotStopped(controlState);
    await randomDelay(timing.stepDelayMinMs || 800, timing.stepDelayMaxMs || 1600);

    emit({ type: 'step', accountLabel, step: 'กดปุ่มส่ง' });
    await ahk.clickAt(ahkExecutablePath, submitX, submitY);
    ensureNotStopped(controlState);

    emit({ type: 'step', accountLabel, step: `รอ ${(timing.afterSubmitWaitMs || 5000) / 1000} วินาที` });
    // รอแบบแบ่งเป็นช่วงสั้นๆ เพื่อให้ "หยุด" มีผลทันทีแม้อยู่ระหว่างรอ ไม่ต้องรอครบเวลาทั้งหมด
    const totalWaitMs = timing.afterSubmitWaitMs || 5000;
    const waitChunk = 500;
    for (let waited = 0; waited < totalWaitMs; waited += waitChunk) {
      ensureNotStopped(controlState);
      await new Promise(r => setTimeout(r, Math.min(waitChunk, totalWaitMs - waited)));
    }

  } catch (err) {
    if (err instanceof StopRequested) {
      status = 'stopped';
      errorMessage = null;
      emit({ type: 'step', accountLabel, step: 'ตัดจบบัญชีนี้ตามคำสั่งหยุด' });
    } else {
      status = 'error';
      errorMessage = err.message;
      emit({ type: 'error', accountLabel, error: err.message });
      emit({ type: 'step', accountLabel, step: 'ถ่ายสกรีนช็อตไว้ดูย้อนหลัง' });
      screenshotPath = await captureScreenshot(accountLabel);
    }
  } finally {
    forceKillAllChrome();
    clearChromeLocks(chromeUserDataDir);
    await new Promise(r => setTimeout(r, 1000));
  }

  const logEntry = {
    accountLabel,
    accountIndex,
    promptText,
    status,
    errorMessage,
    screenshotPath
  };
  store.appendLog(logEntry);
  if (screenshotPath) store.cleanupScreenshots();
  emit({ type: 'account_done', accountLabel, status });

  return logEntry;
}

// runAllAccounts: วนทำงานทุกบัญชีตามลำดับ พร้อมรองรับ pause/stop
async function runAllAccounts({ emit, controlState }) {
  const prompts = store.getPrompts();
  const config = store.getConfig();
  const accounts = config.accounts || [];

  store.ensureScreenshotDir();
  store.cleanupScreenshots();

  const total = Math.min(prompts.length, accounts.length);
  if (total === 0) {
    const missing = [];
    if (prompts.length === 0) missing.push('พร้อมต์');
    if (accounts.length === 0) missing.push('รายชื่อบัญชี');
    emit({ type: 'fatal_error', error: `ยังไม่มี${missing.join(' และ ')} (พร้อมต์ ${prompts.length} รายการ / บัญชี ${accounts.length} รายการ) กรุณาตั้งค่าก่อนเริ่ม` });
    return;
  }

  const chromePath = (config.chromeExecutablePath && config.chromeExecutablePath.trim())
    ? config.chromeExecutablePath.trim()
    : autoDetectChromePath();
  if (!chromePath || !fs.existsSync(chromePath)) {
    emit({ type: 'fatal_error', error: 'หา Chrome ในเครื่องไม่เจอ กรุณาติดตั้ง Google Chrome ปกติ' });
    return;
  }

  const userDataDir = (config.chromeUserDataDir && config.chromeUserDataDir.trim())
    ? config.chromeUserDataDir.trim()
    : autoDetectUserDataDir();
  if (!userDataDir || !fs.existsSync(userDataDir)) {
    emit({ type: 'fatal_error', error: 'หาโฟลเดอร์ข้อมูลโปรไฟล์ Chrome ไม่เจอ (ที่เก็บบัญชี login ของคุณ)' });
    return;
  }

  const ahkExecutablePath = (config.ahkExecutablePath && config.ahkExecutablePath.trim())
    ? config.ahkExecutablePath.trim()
    : ahk.autoDetectAhkExe();
  if (!ahkExecutablePath || !fs.existsSync(ahkExecutablePath)) {
    const tried = ahk.getAhkCandidatePaths().join(' , ');
    emit({ type: 'fatal_error', error: `หา AutoHotkey v2 ในเครื่องไม่เจอ (ลองหาที่: ${tried}) กรุณาติดตั้ง AutoHotkey v2 ก่อน (autohotkey.com)` });
    return;
  }

  const profileMap = getProfileFolderMap(userDataDir);

  emit({ type: 'run_started', total });
  forceKillAllChrome();
  clearChromeLocks(userDataDir);
  await new Promise(r => setTimeout(r, 1500));

  for (let i = 0; i < total; i++) {
    if (controlState.stopped) {
      emit({ type: 'run_stopped', at: i });
      break;
    }
    while (controlState.paused && !controlState.stopped) {
      await new Promise(r => setTimeout(r, 500));
    }
    if (controlState.stopped) {
      emit({ type: 'run_stopped', at: i });
      break;
    }

    const accountLabel = accounts[i];
    // ถ้าหาชื่อบัญชีนี้ใน Local State ไม่เจอ ให้ fallback ใช้ accountLabel เป็นชื่อโฟลเดอร์ตรงๆ
    // (เผื่อผู้ใช้กรอกชื่อโฟลเดอร์จริง เช่น "Profile 1" มาแทนชื่อที่แสดง)
    const profileFolderName = profileMap[accountLabel] || accountLabel;

    emit({ type: 'progress', current: i + 1, total, accountLabel });

    await runOneAccount({
      accountLabel,
      accountIndex: i,
      promptText: prompts[i],
      config: { ...config, chromeExecutablePath: chromePath, chromeUserDataDir: userDataDir, ahkExecutablePath, profileFolderName },
      emit,
      controlState
    });
  }

  if (!controlState.stopped) {
    emit({ type: 'run_finished' });
  }
}

module.exports = {
  runAllAccounts,
  forceKillAllChrome,
  autoDetectUserDataDir,
  listChromeProfileNames,
  scaleXY
};
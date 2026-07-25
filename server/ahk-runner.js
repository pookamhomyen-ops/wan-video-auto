const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const AHK_SCRIPT = path.join(__dirname, '..', 'ahk', 'actions.ahk');

// หา AutoHotkey v2 ในเครื่องอัตโนมัติ (ตำแหน่งติดตั้งมาตรฐาน)
// ใช้ ProgramW6432 แทน PROGRAMFILES เป็นหลัก เพราะถ้า Node.js เป็น 32-bit
// ตัวแปร PROGRAMFILES/การเข้าถึงโฟลเดอร์ "Program Files" จะโดน Windows redirect
// ไปที่ "Program Files (x86)" อัตโนมัติ (WOW64 redirection) ทำให้หาไฟล์จริงไม่เจอ
function getAhkCandidatePaths() {
  const pfTrue64 = process.env['ProgramW6432'] || process.env['PROGRAMFILES'] || 'C:\\Program Files';
  const pf86 = process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)';
  return [
    path.join(pfTrue64, 'AutoHotkey', 'v2', 'AutoHotkey64.exe'),
    path.join(pfTrue64, 'AutoHotkey', 'v2', 'AutoHotkeyU64.exe'),
    path.join(pfTrue64, 'AutoHotkey', 'v2', 'AutoHotkey32.exe'),
    path.join(pf86, 'AutoHotkey', 'v2', 'AutoHotkey64.exe'),
    'C:\\Program Files\\AutoHotkey\\v2\\AutoHotkey64.exe'
  ];
}

function autoDetectAhkExe() {
  const candidates = getAhkCandidatePaths();
  return candidates.find(p => fs.existsSync(p)) || null;
}

// เรียก actions.ahk ด้วยคำสั่ง+argument ที่กำหนด รอผลลัพธ์กลับทาง stdout
function runAhk(ahkExePath, args, timeoutMs = 20000) {
  return new Promise((resolve, reject) => {
    const proc = spawn(ahkExePath, [AHK_SCRIPT, ...args], { windowsHide: true });
    let out = '';
    let err = '';
    const timer = setTimeout(() => {
      proc.kill();
      reject(new Error(`AHK คำสั่ง "${args[0]}" ไม่ตอบสนองเกิน ${timeoutMs}ms`));
    }, timeoutMs);

    proc.stdout.on('data', d => { out += d.toString(); });
    proc.stderr.on('data', d => { err += d.toString(); });
    proc.on('close', code => {
      clearTimeout(timer);
      resolve({ code, out: out.trim(), err: err.trim() });
    });
    proc.on('error', e => { clearTimeout(timer); reject(e); });
  });
}

// หารูป + คลิกถ้าเจอ -> คืน true/false
async function findClick(ahkExePath, imagePath, timeoutMs) {
  const r = await runAhk(ahkExePath, ['findclick', imagePath, String(timeoutMs)], timeoutMs + 5000);
  if (r.code !== 0 && r.code !== 2) throw new Error(`AHK findclick ผิดพลาด: ${r.err || r.out}`);
  return r.code === 0;
}

// หารูปอย่างเดียว ไม่คลิก -> คืน true/false
async function findOnly(ahkExePath, imagePath, timeoutMs) {
  const r = await runAhk(ahkExePath, ['find', imagePath, String(timeoutMs)], timeoutMs + 5000);
  if (r.code !== 0 && r.code !== 2) throw new Error(`AHK find ผิดพลาด: ${r.err || r.out}`);
  return r.code === 0;
}

// คลิกตามพิกัดตรงๆ
async function clickAt(ahkExePath, x, y) {
  const r = await runAhk(ahkExePath, ['clickxy', String(x), String(y)]);
  if (r.code !== 0) throw new Error(`AHK clickxy ผิดพลาด: ${r.err || r.out}`);
}

// คลิกตามพิกัดแล้วพิมพ์ข้อความ (เขียนข้อความลงไฟล์ชั่วคราวก่อน กันปัญหา escape อักขระพิเศษ/ภาษาไทย)
async function typeAt(ahkExePath, x, y, text) {
  const tmpFile = path.join(os.tmpdir(), `wan-prompt-${Date.now()}.txt`);
  fs.writeFileSync(tmpFile, text, 'utf-8');
  try {
    const r = await runAhk(ahkExePath, ['typeat', String(x), String(y), tmpFile], 30000);
    if (r.code !== 0) throw new Error(`AHK typeat ผิดพลาด: ${r.err || r.out}`);
  } finally {
    try { fs.unlinkSync(tmpFile); } catch (e) {}
  }
}

// รอหน้าต่าง Chrome เปิด แล้ว activate + maximize เต็มจอ
async function maximizeChrome(ahkExePath) {
  const r = await runAhk(ahkExePath, ['maximize', 'ahk_exe chrome.exe'], 20000);
  if (r.code !== 0) throw new Error('รอหน้าต่าง Chrome เปิดไม่สำเร็จ');
}

module.exports = {
  autoDetectAhkExe,
  getAhkCandidatePaths,
  runAhk,
  findClick,
  findOnly,
  clickAt,
  typeAt,
  maximizeChrome
};

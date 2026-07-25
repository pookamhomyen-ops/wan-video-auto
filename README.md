# Wan Video Auto

ระบบสั่งงานอัตโนมัติหลายบัญชี Google ผ่าน Chrome/Playwright — ควบคุมผ่านหน้าเว็บภาษาไทย

## การติดตั้ง (ทำครั้งเดียว)

1. ติดตั้ง Node.js (แนะนำเวอร์ชัน 18 ขึ้นไป): https://nodejs.org
2. เปิด terminal ในโฟลเดอร์ `wan-video-auto` แล้วรัน:
   ```
   npm install
   npx playwright install chromium
   ```
3. เปิดไฟล์ `data/config.json` แล้วตรวจสอบ:
   - `chromeExecutablePath` — ถ้าต้องการใช้ Chrome จริงที่ติดตั้งในเครื่อง ให้ใส่ path เต็มของ chrome.exe เช่น
     `C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe`
   - `targetUrl` — ตั้งไว้แล้วเป็น `https://create.wan.video/generate`
   - `selectors` — ตั้งค่าไว้ให้แล้วตามที่ยืนยัน (Check in / placeholder ช่องพร้อมต์ / ปุ่ม Generate สีม่วง)
   - `selectors.chromeProfileCardByName` — ถ้า Chrome เปิดมาแล้วโชว์หน้าเลือกโปรไฟล์ ระบบจะคลิกเลือกตามชื่อบัญชีให้อัตโนมัติ

## วิธีใช้งาน

1. รันเซิร์ฟเวอร์:
   ```
   npm start
   ```
2. เปิดเบราว์เซอร์ไปที่ `http://localhost:3000`
3. วางพร้อมต์ในช่อง "01 · พร้อมต์" รูปแบบ `1) ... 2) ... 12) ...` แล้วกด "ส่งพร้อมต์"
4. ใส่รายชื่อบัญชี (เรียงลำดับตามที่ปรากฏในหน้าเลือกโปรไฟล์ Chrome) ในช่อง "02 · ลำดับบัญชี" แล้วกด "บันทึกรายชื่อบัญชี"
5. กด "▶ เริ่ม" เพื่อเริ่มระบบอัตโนมัติ — ดูสถานะ real-time, พัก/ทำต่อ/หยุดได้จากปุ่มควบคุม
6. ดูประวัติย้อนหลังและลบประวัติได้ที่ช่อง "04 · ประวัติการทำงาน"

## หมายเหตุสำคัญ

- ระบบจะ **ปิดโปรเซส Chrome ทั้งหมดให้สมบูรณ์** หลังจบทุกบัญชี (รวม background process) ก่อนเริ่มบัญชีถัดไป
- เก็บ screenshot ตอน error สูงสุด **3 รูปล่าสุด** เท่านั้น รูปเก่าจะถูกลบอัตโนมัติ
- ปุ่ม "ลบประวัติทั้งหมด" จะลบทั้งข้อมูล log และไฟล์ screenshot จริงในโฟลเดอร์ `data/screenshots`
- ค่าหน่วงเวลา (delay), จำนวน retry ปรับได้ที่ `data/config.json` → `timing`
- ต้อง **login ค้างไว้ล่วงหน้า** ในทุกโปรไฟล์ Chrome ก่อนใช้งานระบบ (เพื่อให้ session ใช้งานได้)

## โครงสร้างไฟล์

```
wan-video-auto/
├── server/
│   ├── index.js        # Express API + SSE
│   ├── automation.js   # Playwright automation logic
│   └── store.js         # จัดการไฟล์ข้อมูล (prompts, logs, config, screenshot cleanup)
├── web/
│   ├── index.html
│   ├── style.css
│   └── app.js
├── data/
│   ├── prompts.json
│   ├── logs.json
│   ├── config.json
│   └── screenshots/
└── package.json
```
"# wan-video-auto"  
"# wan-video-auto"  

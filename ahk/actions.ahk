; ============================================================
; actions.ahk — Wan Video Auto: ตัวช่วยควบคุมจอจริง (AutoHotkey v2)
; เรียกจาก Node.js ผ่าน command line ทีละคำสั่ง เช่น:
;   AutoHotkey64.exe actions.ahk findclick "C:\...\checkin_button.png" 6000
; ผลลัพธ์: สื่อสารผ่าน exit code เท่านั้น (0=สำเร็จ, 2=ไม่เจอ, 1=คำสั่งผิด)
; หมายเหตุ: ตั้งใจไม่เขียนอะไรออก stdout เพราะ AutoHotkey64.exe เป็นโปรแกรม GUI
; ไม่ใช่ console app เต็มตัว บางเครื่องเขียน stdout แล้ว error "handle is invalid"
; ============================================================
#Requires AutoHotkey v2.0
#SingleInstance Force
SetTitleMatchMode 2
CoordMode "Mouse", "Screen"
CoordMode "Pixel", "Screen"

; ---------- เคลื่อนเมาส์แบบมีขั้นตอนหลายจังหวะ (เลี่ยงการกระโดดตำแหน่งแบบบอท) ----------
HumanMove(x, y) {
    MouseGetPos(&curX, &curY)
    steps := Random(6, 12)
    Loop steps {
        fracX := curX + (x - curX) * (A_Index / steps)
        fracY := curY + (y - curY) * (A_Index / steps)
        MouseMove(Round(fracX), Round(fracY), 2)
        Sleep Random(8, 24)
    }
    MouseMove(x, y, 2)
}

HumanClick(x, y) {
    HumanMove(x, y)
    Sleep Random(60, 160)
    Click()
    Sleep Random(40, 120)
}

; ---------- ค้นหารูปบนจอ คืนพิกัดกึ่งกลางถ้าเจอ ----------
; tolerance *30 = ยอมให้สีเพี้ยนได้เล็กน้อย (กันปัญหา anti-aliasing/สี render ไม่เป๊ะ 100%)
FindImage(imgPath, timeoutMs) {
    endTime := A_TickCount + timeoutMs
    Loop {
        try {
            if ImageSearch(&fx, &fy, 0, 0, A_ScreenWidth, A_ScreenHeight, "*30 " imgPath) {
                return { x: fx, y: fy }
            }
        }
        if (A_TickCount > endTime)
            return false
        Sleep 300
    }
}

cmd := A_Args.Length >= 1 ? A_Args[1] : ""

switch cmd {

    ; ---------- หารูป แล้วคลิกตรงกลางรูปนั้น ----------
    case "findclick":
        imgPath := A_Args[2]
        timeoutMs := A_Args.Length >= 3 ? Integer(A_Args[3]) : 6000
        result := FindImage(imgPath, timeoutMs)
        if (result) {
            HumanClick(result.x, result.y)
            ExitApp 0
        } else {
            ExitApp 2
        }

    ; ---------- หารูปอย่างเดียว ไม่คลิก (เอาไว้เช็คสถานะ) ----------
    case "find":
        imgPath := A_Args[2]
        timeoutMs := A_Args.Length >= 3 ? Integer(A_Args[3]) : 6000
        result := FindImage(imgPath, timeoutMs)
        if (result) {
            ExitApp 0
        } else {
            ExitApp 2
        }

    ; ---------- คลิกตามพิกัดตรงๆ ----------
    case "clickxy":
        x := Integer(A_Args[2])
        y := Integer(A_Args[3])
        HumanClick(x, y)
        ExitApp 0

    ; ---------- คลิกตามพิกัด ล้างข้อความเดิม แล้ว "วาง" ข้อความจากไฟล์ผ่านคลิปบอร์ด (Ctrl+V) ----------
    case "typeat":
        x := Integer(A_Args[2])
        y := Integer(A_Args[3])
        textFile := A_Args[4]
        text := FileRead(textFile, "UTF-8")

        ; สำรองคลิปบอร์ดเดิมไว้ก่อน กันไปทับสิ่งที่ผู้ใช้คัดลอกค้างไว้อยู่
        oldClipboard := A_Clipboard
        A_Clipboard := text
        ; รอคลิปบอร์ดพร้อมจริงๆ ก่อน (กันกรณีข้อความยาว/ยูนิโค้ดเซ็ตไม่ทัน)
        if !ClipWait(2) {
            A_Clipboard := oldClipboard
            ExitApp 2
        }

        HumanClick(x, y)
        Sleep Random(150, 300)
        ; ล้างข้อความเดิมในช่องก่อน (คลุมทั้งหมดแล้วลบ เหมือนคนกด Ctrl+A แล้วกด Delete)
        Send "^a"
        Sleep Random(60, 120)
        Send "{Delete}"
        Sleep Random(100, 200)
        ; วางข้อความด้วย Ctrl+V แทนการพิมพ์ทีละตัว
        Send "^v"
        Sleep Random(200, 400)

        ; คืนค่าคลิปบอร์ดเดิมกลับ ไม่ให้กระทบสิ่งที่ผู้ใช้คัดลอกไว้ก่อนหน้า
        A_Clipboard := oldClipboard
        ExitApp 0

    ; ---------- รอหน้าต่าง Chrome เปิด แล้ว activate + maximize ----------
    case "maximize":
        winTitle := A_Args[2]
        if WinWait(winTitle, , 15) {
            WinActivate(winTitle)
            WinMaximize(winTitle)
            Sleep 400
            ExitApp 0
        }
        ExitApp 2

    default:
        ExitApp 1
}

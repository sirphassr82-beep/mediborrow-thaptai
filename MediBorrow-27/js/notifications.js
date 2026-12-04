// ระบบแจ้งเตือนบนอุปกรณ์ (Browser Notification API + แจ้งเตือนในแอป + Cross-Tab Broadcast)
const NOTIFY_CHANNEL_NAME = 'mediborrow_events';
const STAFF_SEEN_REQS_KEY = 'thaptai_staff_seen_reqs_v13';
const EVENT_PING_KEY = 'thaptai_last_event_v13';

let notifyChannel = null;
let staffPollTimer = null;
let citizenOverdueTimer = null;
let lastStaffStorageSnapshot = '';

try {
    if (typeof BroadcastChannel !== 'undefined') {
        notifyChannel = new BroadcastChannel(NOTIFY_CHANNEL_NAME);
        notifyChannel.onmessage = (event) => {
            if (event && event.data && event.data.type === 'NEW_BORROW_REQUEST') {
                handleIncomingBorrowEvent(event.data);
            }
        };
    }
} catch (_) {
    // ignore BroadcastChannel errors on restricted contexts
}

window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEYS.REQUESTS || event.key === EVENT_PING_KEY) {
        if (currentUser && currentUser.role === 'staff') {
            syncAndCheckStaffAlerts(true);
        } else if (currentUser && currentUser.role === 'citizen') {
            equipments = loadJSONFromStorage(STORAGE_KEYS.EQUIPMENTS, LEGACY_KEYS.EQUIPMENTS, equipments);
            requests = loadJSONFromStorage(STORAGE_KEYS.REQUESTS, LEGACY_KEYS.REQUESTS, requests);
            renderCitizenView();
        }
    }
});

document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && currentUser) {
        if (currentUser.role === 'staff') {
            syncAndCheckStaffAlerts(true);
        } else if (currentUser.role === 'citizen') {
            checkCitizenOverdueNotifications(false);
        }
    }
});

function getNotificationPermissionState() {
    if (typeof window === 'undefined' || !('Notification' in window)) {
        return 'unsupported';
    }
    return Notification.permission;
}

function updateNotificationButtonUI() {
    const btn = document.getElementById('navNotifyBtn');
    const textEl = document.getElementById('navNotifyText');
    const dotEl = document.getElementById('navNotifyDot');
    if (!btn || !textEl || !dotEl) return;

    const perm = getNotificationPermissionState();
    if (perm === 'granted') {
        btn.className = 'bg-emerald-600/90 hover:bg-emerald-500 border border-emerald-300/40 text-white px-2.5 sm:px-3 py-1.5 rounded-lg text-xs sm:text-sm transition flex items-center relative';
        textEl.innerText = 'แจ้งเตือนเปิดอยู่';
        dotEl.className = 'w-2 h-2 rounded-full bg-emerald-200 mr-1.5 hidden sm:inline-block';
    } else if (perm === 'denied') {
        btn.className = 'bg-rose-700/80 hover:bg-rose-600 border border-rose-300/40 text-white px-2.5 sm:px-3 py-1.5 rounded-lg text-xs sm:text-sm transition flex items-center relative';
        textEl.innerText = 'แจ้งเตือนถูกปิด';
        dotEl.className = 'w-2 h-2 rounded-full bg-rose-300 mr-1.5 hidden sm:inline-block';
    } else {
        btn.className = 'bg-amber-500 hover:bg-amber-600 text-white px-2.5 sm:px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold shadow-sm transition flex items-center relative';
        textEl.innerText = 'เปิดแจ้งเตือน';
        dotEl.className = 'w-2 h-2 rounded-full bg-white animate-ping mr-1.5 hidden sm:inline-block';
    }
}

function playNotificationChime() {
    try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const now = ctx.currentTime;

        const osc1 = ctx.createOscillator();
        const gain1 = ctx.createGain();
        osc1.type = 'sine';
        osc1.frequency.setValueAtTime(784, now); // G5
        osc1.frequency.setValueAtTime(1046.5, now + 0.12); // C6
        gain1.gain.setValueAtTime(0.08, now);
        gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

        osc1.connect(gain1);
        gain1.connect(ctx.destination);
        osc1.start(now);
        osc1.stop(now + 0.36);
    } catch (_) {
        // ignore audio autoplay restrictions
    }
}

function showInAppToast(title, body, icon = 'info', onClickCallback = null) {
    if (typeof Swal === 'undefined') return;
    Swal.fire({
        toast: true,
        position: 'top-end',
        icon,
        title,
        text: body,
        showConfirmButton: Boolean(onClickCallback),
        confirmButtonText: 'ดูรายละเอียด',
        confirmButtonColor: '#0d9488',
        timer: 7000,
        timerProgressBar: true
    }).then((res) => {
        if (res.isConfirmed && typeof onClickCallback === 'function') {
            onClickCallback();
        }
    });
}

function sendDeviceNotification(title, body, { tag = '', icon = 'info', onClick = null, playSound = true } = {}) {
    if (playSound) {
        playNotificationChime();
    }

    showInAppToast(title, body, icon, onClick);

    if (getNotificationPermissionState() === 'granted') {
        try {
            const n = new Notification(title, {
                body,
                tag: tag || undefined,
                requireInteraction: false
            });
            n.onclick = () => {
                try {
                    window.focus();
                    if (typeof onClick === 'function') onClick();
                    n.close();
                } catch (_) {
                    // ignore
                }
            };
        } catch (_) {
            // fallback already shown via in-app toast
        }
    }
}

async function requestDeviceNotificationPermission() {
    if (getNotificationPermissionState() === 'unsupported') {
        Swal.fire(
            'เบราว์เซอร์ไม่รองรับ',
            'เบราว์เซอร์หรือโหมดที่เปิดอยู่ยังไม่รองรับการแจ้งเตือนระดับระบบ แต่ระบบยังแสดงแจ้งเตือนในหน้าเว็บให้ตามปกติครับ',
            'info'
        );
        return 'unsupported';
    }

    try {
        const result = await Notification.requestPermission();
        updateNotificationButtonUI();
        if (result === 'granted') {
            sendDeviceNotification(
                'เปิดรับการแจ้งเตือนสำเร็จ! 🔔',
                'ระบบจะแจ้งเตือนไปยังอุปกรณ์นี้เมื่อมีเหตุการณ์สำคัญ',
                { tag: 'mediborrow-perm-ok', icon: 'success' }
            );
        } else if (result === 'denied') {
            Swal.fire(
                'การแจ้งเตือนถูกปิดกั้น',
                'กรุณากดที่ไอคอนรูปกุญแจหรือการตั้งค่าข้างแถบ URL ของเบราว์เซอร์ แล้วเปลี่ยน "การแจ้งเตือน (Notifications)" เป็น "อนุญาต"',
                'warning'
            );
        }
        return result;
    } catch (_) {
        Swal.fire(
            'ไม่สามารถขอสิทธิ์แจ้งเตือนระดับระบบได้',
            'การเปิดไฟล์จากเครื่องโดยตรง (file://) ในบางเบราว์เซอร์อาจจำกัดการแจ้งเตือนระดับระบบ แต่ยังแจ้งเตือนภายในหน้าเว็บพร้อมเสียงเตือนได้ครับ',
            'info'
        );
        return 'error';
    }
}

function openNotificationSettingsModal() {
    const perm = getNotificationPermissionState();
    const isCitizen = currentUser && currentUser.role === 'citizen';
    const permLabel = perm === 'granted'
        ? '<span class="text-emerald-700 font-semibold">เปิดใช้งานแล้ว (อนุญาต)</span>'
        : (perm === 'denied'
            ? '<span class="text-rose-700 font-semibold">ถูกบล็อกในเบราว์เซอร์</span>'
            : (perm === 'unsupported'
                ? '<span class="text-slate-600 font-semibold">ไม่รองรับบนโหมดนี้</span>'
                : '<span class="text-amber-700 font-semibold">ยังไม่ได้กดอนุญาต</span>'));

    const roleDesc = isCitizen
        ? '• <b>สำหรับผู้ป่วย/ผู้ยืม:</b> แจ้งเตือนเมื่อมีอุปกรณ์เกินกำหนดส่งคืน'
        : '• <b>สำหรับเจ้าหน้าที่:</b> แจ้งเตือนทันทีเมื่อมีผู้ป่วยส่งคำขอยืมอุปกรณ์ใหม่';

    Swal.fire({
        title: '🔔 การแจ้งเตือนบนอุปกรณ์',
        html: `
            <div class="text-left text-xs sm:text-sm text-slate-600 space-y-2.5">
                <div class="bg-slate-50 border border-slate-200 rounded-xl p-3">
                    <div>สถานะการแจ้งเตือนเบราว์เซอร์: ${permLabel}</div>
                    <div class="mt-1">${roleDesc}</div>
                </div>
                <p class="text-[11px] text-slate-500">
                    หมายเหตุ: ระบบนี้ทำงานบนเบราว์เซอร์ในเครื่อง จึงแจ้งเตือนได้เมื่อเปิดหน้าเว็บหรือแท็บระบบค้างไว้ (หากต้องการให้เด้งข้ามเครื่องเมื่อปิดเบราว์เซอร์ในอนาคต สามารถเชื่อมต่อเซิร์ฟเวอร์ Web Push หรือ LINE Messaging API เพิ่มเติมได้)
                </p>
            </div>
        `,
        showDenyButton: true,
        showCancelButton: true,
        confirmButtonColor: '#0d9488',
        denyButtonColor: '#2563eb',
        confirmButtonText: perm === 'granted' ? 'ตรวจสอบสิทธิ์อีกครั้ง' : 'เปิดอนุญาตแจ้งเตือน',
        denyButtonText: 'ทดสอบแจ้งเตือน',
        cancelButtonText: 'ปิด'
    }).then((res) => {
        if (res.isConfirmed) {
            requestDeviceNotificationPermission();
        } else if (res.isDenied) {
            triggerTestDeviceNotification();
        }
    });
}

function triggerTestDeviceNotification() {
    if (!currentUser) return;
    if (currentUser.role === 'citizen') {
        const myOverdue = requests.filter(r => r.username === currentUser.username && isRequestOverdue(r));
        if (myOverdue.length > 0) {
            checkCitizenOverdueNotifications(true);
        } else {
            sendDeviceNotification(
                'แจ้งเตือนคืนอุปกรณ์เกินกำหนด (ตัวอย่าง) • รพ.สต. ทับใต้',
                'หากคุณมีอุปกรณ์ที่เกินกำหนดส่งคืน ระบบจะแจ้งเตือนเด้งขึ้นบนอุปกรณ์ของคุณแบบนี้ครับ',
                { tag: 'test-citizen-overdue', icon: 'warning' }
            );
        }
    } else {
        sendDeviceNotification(
            'มีคำขอยืมอุปกรณ์ใหม่! (ตัวอย่าง) • รพ.สต. ทับใต้',
            'นายสมชาย ใจดี ส่งคำขอยืม ถังออกซิเจนพร้อมเกจ์วัด 1.5 คิว (OXY-001)',
            {
                tag: 'test-staff-req',
                icon: 'info',
                onClick: () => switchAdminTab('requests')
            }
        );
    }
}

// ==================== ฝั่งคนไข้: แจ้งเตือนเกินกำหนดคืน ====================
function checkCitizenOverdueNotifications(force = false) {
    if (!currentUser || currentUser.role !== 'citizen') return;
    const myOverdue = requests.filter(r => r.username === currentUser.username && isRequestOverdue(r));
    if (myOverdue.length === 0) return;

    const dailyKey = `thaptai_overdue_notified_${currentUser.username}_${getTodayISO()}`;
    if (!force && localStorage.getItem(dailyKey) === '1') {
        return;
    }

    const first = myOverdue[0];
    const days = getOverdueDays(first.endDate);
    const body = myOverdue.length === 1
        ? `${first.equipName} (${first.equipCode}) เกินกำหนดส่งคืนแล้ว ${days} วัน กรุณาติดต่อส่งคืน รพ.สต. ทับใต้`
        : `คุณมี ${myOverdue.length} รายการเกินกำหนดส่งคืน เช่น ${first.equipName} (เกิน ${days} วัน) กรุณาติดต่อ รพ.สต. ทับใต้`;

    sendDeviceNotification(
        'แจ้งเตือนคืนอุปกรณ์เกินกำหนด • รพ.สต. ทับใต้',
        body,
        {
            tag: `overdue-${currentUser.username}-${getTodayISO()}`,
            icon: 'warning',
            onClick: () => {
                const histEl = document.getElementById('citizenHistoryTable');
                if (histEl) histEl.scrollIntoView({ behavior: 'smooth' });
            }
        }
    );

    try {
        localStorage.setItem(dailyKey, '1');
    } catch (_) {
        // ignore
    }
}

// ==================== ฝั่งเจ้าหน้าที่: แจ้งเตือนเมื่อมีคำขอยืมใหม่ ====================
function getSeenStaffReqIds() {
    try {
        const raw = localStorage.getItem(STAFF_SEEN_REQS_KEY);
        return raw ? JSON.parse(raw) : [];
    } catch (_) {
        return [];
    }
}

function saveSeenStaffReqIds(ids) {
    try {
        localStorage.setItem(STAFF_SEEN_REQS_KEY, JSON.stringify(ids));
    } catch (_) {
        // ignore
    }
}

function buildStaffStorageSnapshot() {
    try {
        return [
            localStorage.getItem(STORAGE_KEYS.EQUIPMENTS) || '',
            localStorage.getItem(STORAGE_KEYS.REQUESTS) || '',
            localStorage.getItem(STORAGE_KEYS.USERS) || ''
        ].join('|');
    } catch (_) {
        return '';
    }
}

function syncAndCheckStaffAlerts(isLiveUpdate = false) {
    if (!currentUser || currentUser.role !== 'staff') return;

    const currentSnapshot = buildStaffStorageSnapshot();
    if (isLiveUpdate) {
        if (currentSnapshot === lastStaffStorageSnapshot) {
            return;
        }
        equipments = loadJSONFromStorage(STORAGE_KEYS.EQUIPMENTS, LEGACY_KEYS.EQUIPMENTS, equipments);
        requests = loadJSONFromStorage(STORAGE_KEYS.REQUESTS, LEGACY_KEYS.REQUESTS, requests);
        users = loadJSONFromStorage(STORAGE_KEYS.USERS, LEGACY_KEYS.USERS, users);
        renderStaffView();
    }
    lastStaffStorageSnapshot = currentSnapshot;

    const pendingReqs = requests.filter(r => r.status === 'pending');
    if (pendingReqs.length === 0) return;

    const seenIds = getSeenStaffReqIds();
    const unseenPending = pendingReqs.filter(r => !seenIds.includes(r.id));

    if (unseenPending.length > 0) {
        const latest = unseenPending[0];
        const body = unseenPending.length === 1
            ? `${latest.fullname} (${latest.username}) ขอยืม ${latest.equipName} (${latest.equipCode})`
            : `มีคำขอยืมใหม่ ${unseenPending.length} รายการ ล่าสุด: ${latest.fullname} ขอยืม ${latest.equipName}`;

        sendDeviceNotification(
            'มีคำขอยืมอุปกรณ์ใหม่! • รพ.สต. ทับใต้',
            body,
            {
                tag: `new-req-${latest.id}`,
                icon: 'info',
                onClick: () => {
                    switchAdminTab('requests');
                    setStaffReqFilter('pending');
                }
            }
        );

        const mergedSeen = Array.from(new Set([...seenIds, ...unseenPending.map(r => r.id)]));
        saveSeenStaffReqIds(mergedSeen);
    }
}

function notifyNewBorrowRequest(newReq) {
    try {
        localStorage.setItem(EVENT_PING_KEY, String(Date.now()));
    } catch (_) {
        // ignore
    }
    if (notifyChannel) {
        try {
            notifyChannel.postMessage({
                type: 'NEW_BORROW_REQUEST',
                reqId: newReq.id,
                fullname: newReq.fullname,
                equipName: newReq.equipName,
                equipCode: newReq.equipCode
            });
        } catch (_) {
            // ignore
        }
    }
}

function handleIncomingBorrowEvent() {
    if (currentUser && currentUser.role === 'staff') {
        syncAndCheckStaffAlerts(true);
    }
}

function startNotificationWatchers() {
    stopNotificationWatchers();
    updateNotificationButtonUI();

    if (!currentUser) return;

    if (currentUser.role === 'citizen') {
        checkCitizenOverdueNotifications(false);
        citizenOverdueTimer = setInterval(() => checkCitizenOverdueNotifications(false), 15 * 60 * 1000);
    } else if (currentUser.role === 'staff') {
        syncAndCheckStaffAlerts(false);
        staffPollTimer = setInterval(() => syncAndCheckStaffAlerts(true), 5000);
    }
}

function stopNotificationWatchers() {
    if (staffPollTimer) {
        clearInterval(staffPollTimer);
        staffPollTimer = null;
    }
    if (citizenOverdueTimer) {
        clearInterval(citizenOverdueTimer);
        citizenOverdueTimer = null;
    }
}

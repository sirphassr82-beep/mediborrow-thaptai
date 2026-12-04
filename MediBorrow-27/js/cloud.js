// ระบบซิงค์ข้อมูลข้ามเครื่องแบบเรียลไทม์ (Firebase Realtime Database REST + EventSource)
// วิธีเปิดใช้งานถาวรสำหรับทุกเครื่อง (รวมถึงเครื่องคุณครู):
// 1. สร้าง Firebase Project ฟรี -> Realtime Database -> เลือกโหมด Test Mode
// 2. คัดลอก URL เช่น https://your-project-default-rtdb.asia-southeast1.firebasedatabase.app
// 3. นำมาวางแทนค่า '' ในตัวแปร DEFAULT_CLOUD_DB_URL ด้านล่าง แล้วอัปโหลดขึ้น GitHub
const DEFAULT_CLOUD_DB_URL = 'https://mediborrow-thaptai-default-rtdb.asia-southeast1.firebasedatabase.app';
const CLOUD_URL_STORAGE_KEY = 'thaptai_cloud_db_url_v1';
const CLOUD_ROOT_PATH = 'mediborrow_v13';

let cloudEventSource = null;
let cloudFallbackTimer = null;
let cloudPushTimer = null;
let isApplyingCloudSnapshot = false;
let lastCloudPushTimestamp = 0;
let cloudStatusState = 'local'; // 'local' | 'connecting' | 'connected' | 'error'

function normalizeCloudDbUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return '';
    let url = rawUrl.trim().replace(/\/+$/, '');
    if (!url) return '';
    if (!/^https?:\/\//i.test(url)) {
        url = 'https://' + url;
    }
    return url;
}

function getCloudDbUrl() {
    const fromDefault = normalizeCloudDbUrl(DEFAULT_CLOUD_DB_URL);
    if (fromDefault) return fromDefault;
    try {
        // รองรับการแชร์ลิงก์พร้อม ?db=https://... เพื่อส่งให้เครื่องอื่นเปิดซิงค์ได้ทันที
        const params = new URLSearchParams(window.location.search);
        const paramDb = normalizeCloudDbUrl(params.get('db') || '');
        if (paramDb && isValidFirebaseDbUrl(paramDb)) {
            localStorage.setItem(CLOUD_URL_STORAGE_KEY, paramDb);
            return paramDb;
        }
        return normalizeCloudDbUrl(localStorage.getItem(CLOUD_URL_STORAGE_KEY) || '');
    } catch (_) {
        return '';
    }
}

function isValidFirebaseDbUrl(url) {
    return /^https:\/\/[a-z0-9-]+\.(firebaseio\.com|firebasedatabase\.app)$/i.test(url);
}

function isCloudSyncEnabled() {
    const url = getCloudDbUrl();
    return Boolean(url && isValidFirebaseDbUrl(url));
}

function updateCloudStatusBadge(state, detail = '') {
    cloudStatusState = state;
    const badges = [
        { btn: document.getElementById('navCloudBtn'), text: document.getElementById('navCloudText') },
        { btn: document.getElementById('loginCloudBtn'), text: document.getElementById('loginCloudText') }
    ];

    badges.forEach(({ btn, text }) => {
        if (!btn || !text) return;
        if (state === 'connected') {
            btn.className = 'bg-emerald-600/90 hover:bg-emerald-500 border border-emerald-300/40 text-white px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5';
            text.innerText = 'ซิงค์ข้ามเครื่อง';
            btn.title = 'เชื่อมต่อฐานข้อมูลคลาวด์สำเร็จ (ซิงค์ข้ามเครื่องแบบเรียลไทม์)';
        } else if (state === 'connecting') {
            btn.className = 'bg-sky-600/90 hover:bg-sky-500 border border-sky-300/40 text-white px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5';
            text.innerText = 'กำลังเชื่อมต่อ...';
            btn.title = 'กำลังเชื่อมต่อฐานข้อมูลคลาวด์';
        } else if (state === 'error') {
            btn.className = 'bg-rose-600/90 hover:bg-rose-500 border border-rose-300/40 text-white px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5';
            text.innerText = 'ซิงค์ขัดข้อง';
            btn.title = detail || 'ไม่สามารถเชื่อมต่อฐานข้อมูลคลาวด์ได้';
        } else {
            btn.className = 'bg-teal-800/80 hover:bg-teal-700 border border-teal-400/40 text-teal-100 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-medium transition flex items-center gap-1.5';
            text.innerText = 'เฉพาะเครื่องนี้';
            btn.title = 'ตอนนี้เก็บข้อมูลเฉพาะในเครื่องนี้ กดเพื่อตั้งค่าซิงค์ข้ามเครื่อง';
        }
    });
}

function applyCloudSnapshot(snapshot, notifyChanges = true) {
    if (!snapshot || typeof snapshot !== 'object') return;

    const prevRequests = Array.isArray(requests) ? requests.slice() : [];

    isApplyingCloudSnapshot = true;
    try {
        let changed = false;

        if (Array.isArray(snapshot.users) && snapshot.users.length > 0) {
            if (JSON.stringify(users) !== JSON.stringify(snapshot.users)) {
                users = snapshot.users;
                changed = true;
                if (currentUser) {
                    const updatedCur = users.find(u => u.username === currentUser.username && u.role === currentUser.role);
                    if (updatedCur) currentUser = updatedCur;
                }
            }
        }

        if (Array.isArray(snapshot.equipments) && snapshot.equipments.length > 0) {
            if (JSON.stringify(equipments) !== JSON.stringify(snapshot.equipments)) {
                equipments = snapshot.equipments;
                changed = true;
            }
        }

        if (Array.isArray(snapshot.requests)) {
            if (JSON.stringify(requests) !== JSON.stringify(snapshot.requests)) {
                requests = snapshot.requests;
                changed = true;
            }
        }

        if (changed) {
            localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(users));
            localStorage.setItem(STORAGE_KEYS.EQUIPMENTS, JSON.stringify(equipments));
            localStorage.setItem(STORAGE_KEYS.REQUESTS, JSON.stringify(requests));
            if (currentUser) {
                localStorage.setItem(STORAGE_KEYS.CURRENT_USER, JSON.stringify(currentUser));
            }

            if (currentUser) {
                if (currentUser.role === 'staff') {
                    renderStaffView();
                    if (notifyChanges && typeof syncAndCheckStaffAlerts === 'function') {
                        syncAndCheckStaffAlerts(false);
                    }
                } else if (currentUser.role === 'citizen') {
                    renderCitizenView();
                    if (notifyChanges) {
                        notifyCitizenStatusChanges(prevRequests, requests);
                    }
                }
            }
        }
    } finally {
        isApplyingCloudSnapshot = false;
    }
}

function notifyCitizenStatusChanges(oldReqs, newReqs) {
    if (!currentUser || currentUser.role !== 'citizen' || typeof sendDeviceNotification !== 'function') return;
    const myNew = newReqs.filter(r => r.username === currentUser.username);
    myNew.forEach(nr => {
        const old = oldReqs.find(or => or.id === nr.id);
        if (!old || old.status === nr.status) return;

        if (nr.status === 'approved') {
            sendDeviceNotification(
                'คำขอยืมได้รับการอนุมัติแล้ว! ✅',
                `เจ้าหน้าที่อนุมัติให้ยืม ${nr.equipName} (${nr.equipCode}) แล้ว`,
                { tag: `citizen-approved-${nr.id}`, icon: 'success' }
            );
        } else if (nr.status === 'rejected') {
            sendDeviceNotification(
                'คำขอยืมไม่ได้รับการอนุมัติ ❌',
                `${nr.equipName}: ${nr.rejectReason || 'กรุณาติดต่อเจ้าหน้าที่ รพ.สต. ทับใต้'}`,
                { tag: `citizen-rejected-${nr.id}`, icon: 'warning' }
            );
        } else if (nr.status === 'returned') {
            sendDeviceNotification(
                'รับคืนอุปกรณ์เรียบร้อยแล้ว 📦',
                `เจ้าหน้าที่บันทึกการคืน ${nr.equipName} (${nr.equipCode}) เรียบร้อย`,
                { tag: `citizen-returned-${nr.id}`, icon: 'success' }
            );
        }
    });
}

async function fetchCloudSnapshot(silent = false) {
    const dbUrl = getCloudDbUrl();
    if (!isValidFirebaseDbUrl(dbUrl)) return null;

    try {
        const res = await fetch(`${dbUrl}/${CLOUD_ROOT_PATH}.json`);
        if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
        }
        const data = await res.json();
        updateCloudStatusBadge('connected');
        if (!data) {
            // ถ้าฐานข้อมูลคลาวด์ยังว่างเปล่า ให้ส่งข้อมูลเริ่มต้นขึ้นไปทันที
            await pushAllDataToCloud();
            return null;
        }
        applyCloudSnapshot(data, !silent);
        return data;
    } catch (err) {
        updateCloudStatusBadge('error', err.message);
        return null;
    }
}

async function pushAllDataToCloud() {
    if (isApplyingCloudSnapshot) return;
    const dbUrl = getCloudDbUrl();
    if (!isValidFirebaseDbUrl(dbUrl)) return;

    lastCloudPushTimestamp = Date.now();
    try {
        const payload = {
            users,
            equipments,
            requests,
            updatedAt: lastCloudPushTimestamp
        };
        const res = await fetch(`${dbUrl}/${CLOUD_ROOT_PATH}.json`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        updateCloudStatusBadge('connected');
    } catch (err) {
        updateCloudStatusBadge('error', err.message);
    }
}

function scheduleCloudPush() {
    if (isApplyingCloudSnapshot || !isCloudSyncEnabled()) return;
    if (cloudPushTimer) clearTimeout(cloudPushTimer);
    cloudPushTimer = setTimeout(() => {
        pushAllDataToCloud();
    }, 150);
}

function stopCloudSync() {
    if (cloudEventSource) {
        try {
            cloudEventSource.close();
        } catch (_) {
            // ignore
        }
        cloudEventSource = null;
    }
    if (cloudFallbackTimer) {
        clearInterval(cloudFallbackTimer);
        cloudFallbackTimer = null;
    }
}

async function startCloudSync() {
    stopCloudSync();
    const dbUrl = getCloudDbUrl();
    if (!isValidFirebaseDbUrl(dbUrl)) {
        updateCloudStatusBadge('local');
        return;
    }

    updateCloudStatusBadge('connecting');
    await fetchCloudSnapshot(true);

    if (typeof EventSource !== 'undefined') {
        try {
            cloudEventSource = new EventSource(`${dbUrl}/${CLOUD_ROOT_PATH}.json`);
            cloudEventSource.addEventListener('put', (event) => {
                try {
                    const msg = JSON.parse(event.data);
                    updateCloudStatusBadge('connected');
                    if (msg.path === '/' && msg.data) {
                        applyCloudSnapshot(msg.data, true);
                    } else if (msg.path === '/requests' && Array.isArray(msg.data)) {
                        applyCloudSnapshot({ requests: msg.data }, true);
                    } else if (msg.path === '/equipments' && Array.isArray(msg.data)) {
                        applyCloudSnapshot({ equipments: msg.data }, true);
                    } else if (msg.path === '/users' && Array.isArray(msg.data)) {
                        applyCloudSnapshot({ users: msg.data }, true);
                    }
                } catch (_) {
                    // ignore malformed SSE event
                }
            });
            cloudEventSource.addEventListener('patch', () => {
                fetchCloudSnapshot(false);
            });
            cloudEventSource.onerror = () => {
                // EventSource จะ reconnect เองอัตโนมัติ แต่ตั้ง timer สำรองไว้ด้วย
                if (cloudStatusState !== 'error') {
                    updateCloudStatusBadge('connecting');
                }
            };
        } catch (_) {
            // fallback polling below handles it
        }
    }

    // ตัวดึงซ้ำสำรองทุก 5 วินาที เผื่อเบราว์เซอร์มือถือพัก SSE
    cloudFallbackTimer = setInterval(() => {
        if (document.visibilityState === 'visible') {
            fetchCloudSnapshot(false);
        }
    }, 5000);
}

function openCloudSyncModal() {
    const currentUrl = getCloudDbUrl();
    const shareUrl = currentUrl
        ? `${window.location.origin}${window.location.pathname}?db=${encodeURIComponent(currentUrl)}`
        : '';

    Swal.fire({
        title: '☁️ ตั้งค่าซิงค์ข้อมูลข้ามเครื่อง (เรียลไทม์)',
        html: `
            <div class="text-left text-xs sm:text-sm text-slate-600 space-y-3">
                <p>เชื่อมต่อฐานข้อมูล <b>Firebase Realtime Database</b> ฟรี เพื่อให้เปิด <b>2 เครื่องพร้อมกัน</b> (เครื่องคนไข้ + เครื่องเจ้าหน้าที่) แล้วข้อมูลและแจ้งเตือนเด้งตรงกันทันที</p>
                <div class="bg-teal-50 border border-teal-200 rounded-xl p-3 text-xs space-y-1 text-teal-900">
                    <div class="font-bold">วิธีรับ URL ฟรีใน 2 นาที:</div>
                    <div>1. เข้า <a href="https://console.firebase.google.com/" target="_blank" class="underline font-semibold text-teal-700">console.firebase.google.com</a> กดสร้างโปรเจกต์</div>
                    <div>2. เมนูซ้ายเลือก <b>Build &gt; Realtime Database &gt; Create Database</b></div>
                    <div>3. เลือกโซน (Singapore) แล้วเลือก <b>Start in test mode</b></div>
                    <div>4. ก๊อปปี้ลิงก์ Database URL (ลงท้ายด้วย <code>.firebasedatabase.app</code>) มาวางด้านล่าง</div>
                </div>
                <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Firebase Realtime Database URL</label>
                    <input id="swalCloudDbInput" type="url" value="${escapeHTML(currentUrl)}" placeholder="https://your-project-default-rtdb.asia-southeast1.firebasedatabase.app" class="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 outline-none focus:ring-2 focus:ring-teal-500 font-mono">
                </div>
                ${shareUrl ? `
                <div class="bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-1.5">
                    <div class="text-[11px] font-semibold text-slate-700">🔗 ลิงก์พร้อมซิงค์สำหรับส่งให้อีกเครื่อง / คุณครู:</div>
                    <input id="swalShareCloudLink" type="text" readonly value="${escapeHTML(shareUrl)}" class="w-full px-2.5 py-1.5 text-[11px] rounded-lg border border-slate-200 bg-white font-mono text-slate-700">
                    <button type="button" onclick="navigator.clipboard.writeText(document.getElementById('swalShareCloudLink').value); this.innerText='✅ ก๊อปปี้ลิงก์แล้ว!';" class="text-xs bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1 rounded-lg font-medium">
                        คัดลอกลิงก์ซิงค์ข้ามเครื่อง
                    </button>
                </div>` : ''}
            </div>
        `,
        showDenyButton: Boolean(currentUrl),
        showCancelButton: true,
        confirmButtonColor: '#0d9488',
        denyButtonColor: '#ef4444',
        confirmButtonText: 'บันทึกและเชื่อมต่อ',
        denyButtonText: 'ปิดการซิงค์',
        cancelButtonText: 'ยกเลิก',
        preConfirm: () => {
            const val = normalizeCloudDbUrl(document.getElementById('swalCloudDbInput').value);
            if (!isValidFirebaseDbUrl(val)) {
                Swal.showValidationMessage('กรุณากรอก URL ของ Firebase Realtime Database ที่ลงท้ายด้วย .firebasedatabase.app หรือ .firebaseio.com');
                return false;
            }
            return val;
        }
    }).then(async (res) => {
        if (res.isConfirmed && res.value) {
            localStorage.setItem(CLOUD_URL_STORAGE_KEY, res.value);
            Swal.fire({ title: 'กำลังเชื่อมต่อฐานข้อมูลคลาวด์...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
            await startCloudSync();
            if (cloudStatusState === 'connected') {
                const shareWithParam = `${window.location.origin}${window.location.pathname}?db=${encodeURIComponent(res.value)}`;
                Swal.fire({
                    title: 'เชื่อมต่อซิงค์ข้ามเครื่องสำเร็จ! ☁️',
                    html: `<p class="text-xs text-slate-600 mb-2">ส่งลิงก์ด้านล่างนี้ให้อีกเครื่องหรือคุณครูเพื่อใช้งานฐานข้อมูลเดียวกันได้ทันที:</p><input type="text" readonly value="${escapeHTML(shareWithParam)}" onclick="this.select()" class="w-full px-2.5 py-1.5 text-[11px] rounded-lg border bg-slate-50 font-mono">`,
                    icon: 'success'
                });
            } else {
                Swal.fire('เชื่อมต่อไม่สำเร็จ', 'กรุณาตรวจสอบว่าเปิด Realtime Database ในโหมด Test Mode (หรือตั้ง Rules ให้อ่าน/เขียนได้) แล้วลองอีกครั้ง', 'error');
            }
        } else if (res.isDenied) {
            localStorage.removeItem(CLOUD_URL_STORAGE_KEY);
            stopCloudSync();
            updateCloudStatusBadge('local');
            Swal.fire('ปิดการซิงค์แล้ว', 'กลับมาเก็บข้อมูลเฉพาะในเครื่องนี้', 'info');
        }
    });
}

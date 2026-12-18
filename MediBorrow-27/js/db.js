// ระบบจัดการฐานข้อมูล LocalStorage + IndexedDB (สำหรับไฟล์รูปภาพขนาดใหญ่)
const STORAGE_KEYS = {
    USERS: 'thaptai_users_v13',
    EQUIPMENTS: 'thaptai_equipments_v13',
    REQUESTS: 'thaptai_requests_v13',
    CURRENT_USER: 'thaptai_currentUser_v13',
    MAINTENANCE_LOGS: 'thaptai_maintenance_logs_v13',
    LINE_LOGS: 'thaptai_line_logs_v13',
    LINE_SETTINGS: 'thaptai_line_settings_v13'
};

const LEGACY_KEYS = {
    USERS: 'thaptai_users_v12',
    EQUIPMENTS: 'thaptai_equipments_v12',
    REQUESTS: 'thaptai_requests_v12',
    CURRENT_USER: 'thaptai_currentUser_v12'
};

const IDB_NAME = 'MediBorrowMediaDB';
const IDB_VERSION = 1;
const IDB_STORE = 'images';

const mediaCache = new Map();
let idbPromise = null;

function openMediaDB() {
    if (typeof indexedDB === 'undefined') {
        return Promise.resolve(null);
    }
    if (!idbPromise) {
        idbPromise = new Promise((resolve) => {
            try {
                const req = indexedDB.open(IDB_NAME, IDB_VERSION);
                req.onupgradeneeded = (event) => {
                    const db = event.target.result;
                    if (!db.objectStoreNames.contains(IDB_STORE)) {
                        db.createObjectStore(IDB_STORE);
                    }
                };
                req.onsuccess = () => resolve(req.result);
                req.onerror = () => resolve(null);
            } catch (_) {
                resolve(null);
            }
        });
    }
    return idbPromise;
}

async function saveMediaToIDB(key, dataUrl) {
    if (!dataUrl || typeof dataUrl !== 'string') return '';
    if (!dataUrl.startsWith('data:image/jpeg') && !dataUrl.startsWith('data:image/png') && !dataUrl.startsWith('data:image/webp')) {
        return dataUrl;
    }
    if (typeof isCloudSyncEnabled === 'function' && isCloudSyncEnabled()) {
        return dataUrl;
    }

    mediaCache.set(`idb:${key}`, dataUrl);
    const db = await openMediaDB();
    if (!db) {
        return dataUrl;
    }

    return new Promise((resolve) => {
        try {
            const tx = db.transaction(IDB_STORE, 'readwrite');
            const store = tx.objectStore(IDB_STORE);
            store.put(dataUrl, key);
            tx.oncomplete = () => resolve(`idb:${key}`);
            tx.onerror = () => resolve(dataUrl);
        } catch (_) {
            resolve(dataUrl);
        }
    });
}

async function getMediaFromIDB(ref) {
    if (!ref || typeof ref !== 'string') return '';
    if (!ref.startsWith('idb:')) return ref;
    if (mediaCache.has(ref)) return mediaCache.get(ref);

    const key = ref.slice(4);
    const db = await openMediaDB();
    if (!db) return '';

    return new Promise((resolve) => {
        try {
            const tx = db.transaction(IDB_STORE, 'readonly');
            const store = tx.objectStore(IDB_STORE);
            const req = store.get(key);
            req.onsuccess = () => {
                const val = req.result || '';
                if (val) mediaCache.set(ref, val);
                resolve(val);
            };
            req.onerror = () => resolve('');
        } catch (_) {
            resolve('');
        }
    });
}

async function resolveDocSourceAsync(docImg) {
    if (!docImg || typeof docImg !== 'string') return SAMPLE_DOC_IMG;
    if (docImg.includes('via.placeholder.com')) return SAMPLE_DOC_IMG;
    if (docImg.startsWith('idb:')) {
        const resolved = await getMediaFromIDB(docImg);
        return resolved || FALLBACK_DOC_IMG;
    }
    return docImg;
}

function resolveMediaSync(ref, fallback = '') {
    if (!ref || typeof ref !== 'string') return fallback;
    if (ref.startsWith('idb:')) {
        return mediaCache.get(ref) || fallback;
    }
    if (ref.includes('via.placeholder.com')) return fallback || SAMPLE_DOC_IMG;
    return ref;
}

function hydrateMediaImages(rootEl = document) {
    const imgs = rootEl.querySelectorAll('img[data-media-ref]');
    imgs.forEach(async (img) => {
        const ref = img.getAttribute('data-media-ref');
        if (!ref || !ref.startsWith('idb:')) return;
        const resolved = await getMediaFromIDB(ref);
        if (resolved) {
            img.src = resolved;
        }
    });
}

function loadJSONFromStorage(key, legacyKey, fallback) {
    try {
        const raw = localStorage.getItem(key);
        if (raw !== null) return JSON.parse(raw);
        if (legacyKey) {
            const legacyRaw = localStorage.getItem(legacyKey);
            if (legacyRaw !== null) {
                const parsed = JSON.parse(legacyRaw);
                localStorage.setItem(key, JSON.stringify(parsed));
                return parsed;
            }
        }
    } catch (_) {
        // ignore parse errors and return fallback
    }
    return JSON.parse(JSON.stringify(fallback));
}

let users = loadJSONFromStorage(STORAGE_KEYS.USERS, LEGACY_KEYS.USERS, defaultUsers);
let equipments = loadJSONFromStorage(STORAGE_KEYS.EQUIPMENTS, LEGACY_KEYS.EQUIPMENTS, defaultEquipments);
let requests = loadJSONFromStorage(STORAGE_KEYS.REQUESTS, LEGACY_KEYS.REQUESTS, defaultRequests);
let currentUser = loadJSONFromStorage(STORAGE_KEYS.CURRENT_USER, LEGACY_KEYS.CURRENT_USER, null);
let maintenanceLogs = loadJSONFromStorage(STORAGE_KEYS.MAINTENANCE_LOGS, '', typeof defaultMaintenanceLogs !== 'undefined' ? defaultMaintenanceLogs : []);
let lineLogs = loadJSONFromStorage(STORAGE_KEYS.LINE_LOGS, '', []);
let lineSettings = loadJSONFromStorage(STORAGE_KEYS.LINE_SETTINGS, '', typeof DEFAULT_LINE_SETTINGS !== 'undefined' ? DEFAULT_LINE_SETTINGS : { enabled: false, webhookUrl: '', oaBasicId: '' });

function syncDefaultStaffRosterOnce() {
    try {
        if (localStorage.getItem('thaptai_staff_roster_v2') === '1') return;

        // ลบบัญชีทดสอบเดิม 'admin' (ถ้าเป็นชื่อเริ่มต้น) เพื่อแสดงรายชื่อเจ้าหน้าที่ชุดใหม่ตามที่กำหนด
        users = users.filter(u => !(u.role === 'staff' && u.username === 'admin' && u.fullname === 'เจ้าหน้าที่อนามัยทับใต้'));

        defaultStaffRoster.forEach(staff => {
            if (!users.some(u => u.username === staff.username && u.role === 'staff')) {
                users.push(JSON.parse(JSON.stringify(staff)));
            }
        });

        if (currentUser && currentUser.role === 'staff' && currentUser.username === 'admin' && currentUser.fullname === 'เจ้าหน้าที่อนามัยทับใต้') {
            currentUser = users.find(u => u.username === 'ศิรภัสสร.55' && u.role === 'staff') || null;
        }

        localStorage.setItem('thaptai_staff_roster_v2', '1');
        saveData();
    } catch (_) {
        // ignore storage errors
    }
}
syncDefaultStaffRosterOnce();

function ensureDemoTestAccounts() {
    if (typeof DEMO_TEST_ACCOUNTS === 'undefined' || !Array.isArray(DEMO_TEST_ACCOUNTS)) return false;
    let added = false;
    DEMO_TEST_ACCOUNTS.forEach(demo => {
        const exists = users.some(u => u.username === demo.username && u.role === demo.role);
        if (!exists) {
            users.push(JSON.parse(JSON.stringify(demo)));
            added = true;
        }
    });
    if (added) {
        try {
            localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(users));
        } catch (_) {
            // ignore storage errors
        }
    }
    return added;
}
ensureDemoTestAccounts();

function saveData() {
    try {
        localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(users));
        localStorage.setItem(STORAGE_KEYS.EQUIPMENTS, JSON.stringify(equipments));
        localStorage.setItem(STORAGE_KEYS.REQUESTS, JSON.stringify(requests));
        localStorage.setItem(STORAGE_KEYS.MAINTENANCE_LOGS, JSON.stringify(maintenanceLogs));
        localStorage.setItem(STORAGE_KEYS.LINE_LOGS, JSON.stringify(lineLogs));
        localStorage.setItem(STORAGE_KEYS.LINE_SETTINGS, JSON.stringify(lineSettings));
        if (currentUser) {
            localStorage.setItem(STORAGE_KEYS.CURRENT_USER, JSON.stringify(currentUser));
        } else {
            localStorage.removeItem(STORAGE_KEYS.CURRENT_USER);
        }
        if (typeof scheduleCloudPush === 'function') {
            scheduleCloudPush();
        }
    } catch (err) {
        Swal.fire(
            'พื้นที่เก็บข้อมูลเต็ม',
            'ไม่สามารถบันทึกข้อมูลลง LocalStorage ได้ กรุณาส่งออกข้อมูลสำรองและล้างข้อมูลเก่า',
            'warning'
        );
    }
}

// ย้ายรูป Base64 ขนาดใหญ่ใน localStorage เดิมเข้าไปเก็บใน IndexedDB อัตโนมัติ
async function migrateInlineImagesToIDB() {
    if (typeof isCloudSyncEnabled === 'function' && isCloudSyncEnabled()) {
        return;
    }
    let changed = false;

    for (const eq of equipments) {
        if (eq.image && eq.image.startsWith('data:image/') && !eq.image.startsWith('data:image/svg+xml')) {
            const ref = await saveMediaToIDB(`equip_${eq.id}`, eq.image);
            if (ref.startsWith('idb:')) {
                eq.image = ref;
                changed = true;
            }
        } else if (eq.image && eq.image.startsWith('idb:')) {
            await getMediaFromIDB(eq.image);
        }
    }

    for (const req of requests) {
        if (req.docImg && req.docImg.startsWith('data:image/') && !req.docImg.startsWith('data:image/svg+xml')) {
            const ref = await saveMediaToIDB(`req_${req.id}`, req.docImg);
            if (ref.startsWith('idb:')) {
                req.docImg = ref;
                changed = true;
            }
        } else if (req.docImg && req.docImg.startsWith('idb:')) {
            await getMediaFromIDB(req.docImg);
        }
    }

    if (changed) {
        saveData();
    }
}

// ฟังก์ชันอรรถประโยชน์สำหรับวันที่ ความปลอดภัย และสถานะอุปกรณ์
function escapeHTML(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function getTodayISO() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function formatThaiShortDate(isoStr) {
    if (!isoStr) return '-';
    const dt = new Date(isoStr);
    if (Number.isNaN(dt.getTime())) return '-';
    const months = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
    return `${dt.getDate()} ${months[dt.getMonth()]} ${dt.getFullYear() + 543}`;
}

function isRequestOverdue(req) {
    if (!req || req.status !== 'approved' || !req.endDate) return false;
    return req.endDate < getTodayISO();
}

function getOverdueDays(endDate) {
    if (!endDate) return 0;
    const today = new Date(getTodayISO() + 'T00:00:00');
    const due = new Date(endDate + 'T00:00:00');
    const diff = Math.floor((today - due) / (1000 * 60 * 60 * 24));
    return diff > 0 ? diff : 0;
}

function hasPendingRequestForEquipment(equipId) {
    return requests.some(r => r.equipId === equipId && r.status === 'pending');
}

function hasApprovedRequestForEquipment(equipId) {
    return requests.some(r => r.equipId === equipId && r.status === 'approved');
}

function isHospitalBedEquipment(eq) {
    if (!eq) return false;
    const cat = eq.category || '';
    const name = eq.name || '';
    return cat.includes('เตียง') || name.includes('เตียง');
}

function isWheelchairEquipment(eq) {
    if (!eq) return false;
    const cat = eq.category || '';
    const name = eq.name || '';
    return cat.includes('วีลแชร์') || cat.includes('รถเข็น') || name.includes('วีลแชร์') || name.includes('รถเข็น');
}

function isWalkerOrCaneEquipment(eq) {
    if (!eq) return false;
    const cat = eq.category || '';
    const name = eq.name || '';
    return cat.includes('ไม้เท้า') || cat.includes('วอล์คเกอร์') || name.includes('ไม้เท้า') || name.includes('วอล์คเกอร์') || name.toLowerCase().includes('walker');
}

function isOxygenEquipment(eq) {
    if (!eq) return false;
    const cat = eq.category || '';
    const name = eq.name || '';
    return cat.includes('ออกซิเจน') || name.includes('ออกซิเจน') || name.toLowerCase().includes('oxygen');
}

function getDefaultCategoryImage(eq) {
    if (isOxygenEquipment(eq)) return OXYGEN_TANK_IMG;
    if (isHospitalBedEquipment(eq)) return HOSPITAL_BED_IMG;
    if (isWheelchairEquipment(eq)) return WHEELCHAIR_IMG;
    if (isWalkerOrCaneEquipment(eq)) return WALKER_IMG;
    return '';
}

function getEquipmentImage(eq) {
    if (!eq) return '';
    if (eq.image) {
        const resolved = resolveMediaSync(eq.image, '');
        if (resolved && !resolved.startsWith('data:image/svg+xml')) {
            return resolved;
        }
    }
    return getDefaultCategoryImage(eq);
}

function getEquipmentMediaRef(eq) {
    if (!eq) return '';
    if (eq.image && eq.image.startsWith('idb:')) return eq.image;
    return '';
}

function getCategoryIcon(category) {
    switch (category) {
        case 'ถังออกซิเจน': return 'fa-lungs text-sky-600';
        case 'วีลแชร์': return 'fa-wheelchair text-indigo-600';
        case 'ไม้เท้า': return 'fa-person-cane text-amber-600';
        case 'เตียงผู้ป่วย': return 'fa-bed-pulse text-rose-600';
        case 'เครื่องดูดเสมหะ': return 'fa-pump-medical text-cyan-600';
        default: return 'fa-kit-medical text-teal-600';
    }
}

function statusLabel(st) {
    if (st === 'pending') return 'รออนุมัติ';
    if (st === 'approved') return 'กำลังยืมอยู่';
    if (st === 'returned') return 'คืนแล้ว';
    if (st === 'rejected') return 'ไม่อนุมัติ';
    if (st === 'cancelled') return 'ยกเลิกแล้ว';
    return st;
}

function equipmentStatusLabel(st) {
    if (st === 'available') return 'พร้อมใช้งาน';
    if (st === 'borrowed') return 'กำลังยืมอยู่';
    if (st === 'maintenance') return 'ชำรุด / ซ่อมบำรุง';
    return st;
}

// สำรองข้อมูลทั้งหมดเป็นไฟล์ JSON (รวมรูปจาก IndexedDB)
async function exportDatabaseJSON() {
    Swal.fire({ title: 'กำลังเตรียมไฟล์สำรองข้อมูล...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

    const mediaDump = {};
    for (const eq of equipments) {
        if (eq.image && eq.image.startsWith('idb:')) {
            mediaDump[eq.image] = await getMediaFromIDB(eq.image);
        }
    }
    for (const req of requests) {
        if (req.docImg && req.docImg.startsWith('idb:')) {
            mediaDump[req.docImg] = await getMediaFromIDB(req.docImg);
        }
    }

    const payload = {
        app: 'MediBorrow-Thaptai',
        version: 'v13',
        exportedAt: new Date().toISOString(),
        users,
        equipments,
        requests,
        maintenanceLogs,
        lineLogs,
        lineSettings,
        media: mediaDump
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mediborrow_backup_${getTodayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);

    Swal.fire('สำรองข้อมูลสำเร็จ!', 'ดาวน์โหลดไฟล์สำรองฐานข้อมูล (.JSON) เรียบร้อยแล้ว', 'success');
}

async function importDatabaseJSON(file) {
    if (!file) return;
    try {
        const text = await file.text();
        const data = JSON.parse(text);
        if (!Array.isArray(data.users) || !Array.isArray(data.equipments) || !Array.isArray(data.requests)) {
            Swal.fire('ไฟล์ไม่ถูกต้อง', 'โครงสร้างไฟล์สำรองข้อมูลไม่ตรงกับระบบ MediBorrow', 'error');
            return;
        }

        const confirmResult = await Swal.fire({
            title: 'ยืนยันการนำเข้าข้อมูล?',
            html: `พบข้อมูลในไฟล์: <b>ผู้ใช้งาน ${data.users.length}</b>, <b>อุปกรณ์ ${data.equipments.length}</b>, <b>คำขอยืม ${data.requests.length}</b><br><span class="text-xs text-red-600">ข้อมูลปัจจุบันในเครื่องจะถูกแทนที่ด้วยไฟล์สำรองนี้</span>`,
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: '#0d9488',
            confirmButtonText: 'นำเข้าและแทนที่ข้อมูล',
            cancelButtonText: 'ยกเลิก'
        });

        if (!confirmResult.isConfirmed) return;

        if (data.media && typeof data.media === 'object') {
            for (const [ref, dataUrl] of Object.entries(data.media)) {
                if (ref.startsWith('idb:') && typeof dataUrl === 'string' && dataUrl) {
                    const key = ref.slice(4);
                    await saveMediaToIDB(key, dataUrl);
                }
            }
        }

        users = data.users;
        equipments = data.equipments;
        requests = data.requests;
        if (Array.isArray(data.maintenanceLogs)) {
            maintenanceLogs = data.maintenanceLogs;
        }
        if (Array.isArray(data.lineLogs)) {
            lineLogs = data.lineLogs;
        }
        if (data.lineSettings && typeof data.lineSettings === 'object') {
            lineSettings = data.lineSettings;
        }
        if (currentUser) {
            const refreshedUser = users.find(u => u.username === currentUser.username && u.role === currentUser.role);
            currentUser = refreshedUser || null;
        }
        saveData();
        initApp();
        Swal.fire('กู้คืนข้อมูลสำเร็จ!', 'นำเข้าฐานข้อมูลจากไฟล์สำรองเรียบร้อยแล้ว', 'success');
    } catch (err) {
        Swal.fire('อ่านไฟล์ไม่สำเร็จ', 'กรุณาตรวจสอบว่าเลือกไฟล์ .json ที่ส่งออกจากระบบ MediBorrow', 'error');
    }
}

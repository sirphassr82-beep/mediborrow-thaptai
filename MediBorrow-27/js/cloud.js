// ระบบซิงค์ข้อมูลข้ามเครื่องแบบเรียลไทม์ผ่าน Official Firebase SDK (Auth + Realtime Database)
const FIREBASE_APP_CONFIG = {
    apiKey: 'AIzaSyA0Z74KStnJXqaO1Smvl-ZMvt8Nu_ucQPg',
    authDomain: 'mediborrow-thaptai.firebaseapp.com',
    databaseURL: 'https://mediborrow-thaptai-default-rtdb.asia-southeast1.firebasedatabase.app',
    projectId: 'mediborrow-thaptai',
    storageBucket: 'mediborrow-thaptai.firebasestorage.app',
    messagingSenderId: '739676860021',
    appId: '1:739676860021:web:a52364627558aa23c1923c'
};

const CLOUD_URL_STORAGE_KEY = 'thaptai_cloud_db_url_v1';
const CLOUD_RECORDS_PATH = 'mediborrow_v13_records';
const CLOUD_LEGACY_PATH = 'mediborrow_v13';

let cloudDbInstance = null;
let cloudDbRef = null;
let cloudValueListener = null;
let cloudPushTimer = null;
let isApplyingCloudSnapshot = false;
let isInitialCloudLoad = true;
let cloudStatusState = 'local'; // 'local' | 'connecting' | 'connected' | 'error'
let lastCloudErrorMessage = '';

let cloudUsersMap = {};
let cloudEquipmentsMap = {};
let cloudRequestsMap = {};
let cloudMaintenanceLogsMap = {};
let cloudLineLogsMap = {};
let cloudLineSettings = null;
let hasCloudBaseline = false;
let hasCloudMaintNode = false;
let hasCloudLineNode = false;

function toSafeFirebaseKey(str) {
    return String(str).replace(/[^a-zA-Z0-9-]/g, (ch) => '_' + ch.charCodeAt(0).toString(16) + '_');
}

function getUserKey(u) {
    return toSafeFirebaseKey(`${u.role || 'citizen'}:${u.username}`);
}

function getEquipKey(eq) {
    return toSafeFirebaseKey(String(eq.id));
}

function getReqKey(req) {
    return toSafeFirebaseKey(String(req.id));
}

function getMaintKey(item) {
    return toSafeFirebaseKey(String(item.id));
}

function getLineLogKey(item) {
    return toSafeFirebaseKey(String(item.id));
}

function normalizeCloudDbUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return '';
    let url = rawUrl.trim().replace(/\/+$/, '');
    if (!url) return '';
    if (!/^https?:\/\//i.test(url)) {
        url = 'https://' + url;
    }
    return url;
}

function isValidFirebaseDbUrl(url) {
    return /^https:\/\/[a-z0-9.-]+\.(firebaseio\.com|firebasedatabase\.app)$/i.test(url);
}

function getCloudDbUrl() {
    const fromConfig = normalizeCloudDbUrl(FIREBASE_APP_CONFIG.databaseURL);
    if (fromConfig && isValidFirebaseDbUrl(fromConfig)) return fromConfig;
    try {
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

function isCloudSyncEnabled() {
    const url = getCloudDbUrl();
    return Boolean(url && isValidFirebaseDbUrl(url) && typeof firebase !== 'undefined');
}

function updateCloudStatusBadge(state, detail = '') {
    cloudStatusState = state;
    lastCloudErrorMessage = state === 'error' ? detail : '';
    const isStaffLoggedIn = Boolean(typeof currentUser !== 'undefined' && currentUser && currentUser.role === 'staff');
    const navDisplay = isStaffLoggedIn ? 'flex' : 'hidden';

    const badges = [
        { btn: document.getElementById('navCloudBtn'), text: document.getElementById('navCloudText'), display: navDisplay },
        { btn: document.getElementById('loginCloudBtn'), text: document.getElementById('loginCloudText'), display: 'flex' }
    ];

    badges.forEach(({ btn, text, display }) => {
        if (!btn || !text) return;
        if (state === 'connected') {
            btn.className = `bg-emerald-600/90 hover:bg-emerald-500 border border-emerald-300/40 text-white px-2.5 py-1.5 rounded-lg text-xs font-semibold transition ${display} items-center gap-1.5 shrink-0`;
            text.innerText = 'ซิงค์ทุกเครื่อง';
            btn.title = 'เชื่อมต่อฐานข้อมูลกลางแล้ว (ซิงค์เรียลไทม์สำหรับเจ้าหน้าที่และประชาชนทุกคน)';
        } else if (state === 'connecting') {
            btn.className = `bg-sky-600/90 hover:bg-sky-500 border border-sky-300/40 text-white px-2.5 py-1.5 rounded-lg text-xs font-semibold transition ${display} items-center gap-1.5 shrink-0`;
            text.innerText = 'กำลังเชื่อมต่อ...';
            btn.title = 'กำลังเชื่อมต่อฐานข้อมูลกลาง';
        } else if (state === 'error') {
            btn.className = `bg-rose-600/90 hover:bg-rose-500 border border-rose-300/40 text-white px-2.5 py-1.5 rounded-lg text-xs font-semibold transition ${display} items-center gap-1.5 shrink-0`;
            text.innerText = 'ซิงค์ขัดข้อง';
            btn.title = detail || 'ไม่สามารถเชื่อมต่อฐานข้อมูลกลางได้';
        } else {
            btn.className = `bg-teal-800/80 hover:bg-teal-700 border border-teal-400/40 text-teal-100 px-2.5 py-1.5 rounded-lg text-xs font-medium transition ${display} items-center gap-1.5 shrink-0`;
            text.innerText = 'เฉพาะเครื่องนี้';
            btn.title = 'ตอนนี้เก็บข้อมูลเฉพาะในเครื่องนี้ กดเพื่อตั้งค่าซิงค์ข้ามเครื่อง';
        }
    });
}

function deepCloneRecord(obj) {
    return obj && typeof obj === 'object' ? JSON.parse(JSON.stringify(obj)) : obj;
}

function arrayToRecordMap(arr, keyFn) {
    const map = {};
    if (!Array.isArray(arr)) return map;
    arr.forEach((item) => {
        if (item && typeof item === 'object') {
            map[keyFn(item)] = deepCloneRecord(item);
        }
    });
    return map;
}

function cloneRecordMap(obj) {
    const map = {};
    if (!obj || typeof obj !== 'object') return map;
    Object.entries(obj).forEach(([k, v]) => {
        if (v && typeof v === 'object') {
            map[k] = deepCloneRecord(v);
        }
    });
    return map;
}

function rebuildArraysFromCloudMaps(notifyChanges = true) {
    const prevRequests = Array.isArray(requests) ? requests.slice() : [];

    const nextUsers = Object.values(cloudUsersMap).map(deepCloneRecord);
    const nextEquipments = Object.values(cloudEquipmentsMap).map(deepCloneRecord).sort((a, b) => Number(a.id) - Number(b.id));
    const nextRequests = Object.values(cloudRequestsMap).map(deepCloneRecord).sort((a, b) => Number(b.id) - Number(a.id));
    const nextMaintLogs = Object.values(cloudMaintenanceLogsMap).map(deepCloneRecord).sort((a, b) => Number(b.id) - Number(a.id));
    const nextLineLogs = Object.values(cloudLineLogsMap).map(deepCloneRecord).sort((a, b) => Number(b.id) - Number(a.id));

    isApplyingCloudSnapshot = true;
    let addedDemo = false;
    try {
        let changed = false;

        if (nextUsers.length > 0 && JSON.stringify(users) !== JSON.stringify(nextUsers)) {
            users = nextUsers;
            changed = true;
            if (currentUser) {
                const updatedCur = users.find(u => u.username === currentUser.username && u.role === currentUser.role);
                if (updatedCur) currentUser = updatedCur;
            }
        }

        if (typeof ensureDemoTestAccounts === 'function' && ensureDemoTestAccounts()) {
            addedDemo = true;
            changed = true;
        }

        if (nextEquipments.length > 0 && JSON.stringify(equipments) !== JSON.stringify(nextEquipments)) {
            equipments = nextEquipments;
            changed = true;
        }

        if (JSON.stringify(requests) !== JSON.stringify(nextRequests)) {
            requests = nextRequests;
            changed = true;
        }

        if ((hasCloudMaintNode || nextMaintLogs.length > 0) && JSON.stringify(maintenanceLogs) !== JSON.stringify(nextMaintLogs)) {
            maintenanceLogs = nextMaintLogs;
            changed = true;
        }

        if ((hasCloudLineNode || nextLineLogs.length > 0) && JSON.stringify(lineLogs) !== JSON.stringify(nextLineLogs)) {
            lineLogs = nextLineLogs;
            changed = true;
        }

        if (cloudLineSettings && JSON.stringify(lineSettings) !== JSON.stringify(cloudLineSettings)) {
            lineSettings = deepCloneRecord(cloudLineSettings);
            changed = true;
        }

        if (changed) {
            localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(users));
            localStorage.setItem(STORAGE_KEYS.EQUIPMENTS, JSON.stringify(equipments));
            localStorage.setItem(STORAGE_KEYS.REQUESTS, JSON.stringify(requests));
            localStorage.setItem(STORAGE_KEYS.MAINTENANCE_LOGS, JSON.stringify(maintenanceLogs));
            localStorage.setItem(STORAGE_KEYS.LINE_LOGS, JSON.stringify(lineLogs));
            localStorage.setItem(STORAGE_KEYS.LINE_SETTINGS, JSON.stringify(lineSettings));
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
    if (addedDemo && hasCloudBaseline) {
        scheduleCloudPush();
    }
    if (changed && typeof refreshScannedQrModalOnCloudSync === 'function') {
        refreshScannedQrModalOnCloudSync();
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

function applyFullCloudRecordRoot(data, notifyChanges = true) {
    if (!data || typeof data !== 'object') return;
    cloudUsersMap = cloneRecordMap(data.users);
    cloudEquipmentsMap = cloneRecordMap(data.equipments);
    cloudRequestsMap = cloneRecordMap(data.requests);
    hasCloudMaintNode = Object.prototype.hasOwnProperty.call(data, 'maintenanceLogs');
    hasCloudLineNode = Object.prototype.hasOwnProperty.call(data, 'lineLogs');
    cloudMaintenanceLogsMap = cloneRecordMap(data.maintenanceLogs);
    cloudLineLogsMap = cloneRecordMap(data.lineLogs);
    cloudLineSettings = (data.settings && data.settings.line && typeof data.settings.line === 'object')
        ? deepCloneRecord(data.settings.line)
        : null;
    hasCloudBaseline = true;
    if (cloudPushTimer) return;
    rebuildArraysFromCloudMaps(notifyChanges);
}

async function seedCloudRecordsInitial(db) {
    let seedUsers = users;
    let seedEquipments = equipments;
    let seedRequests = requests;

    try {
        const legacySnap = await db.ref(CLOUD_LEGACY_PATH).once('value');
        const legacyData = legacySnap.val();
        if (legacyData && typeof legacyData === 'object') {
            if (Array.isArray(legacyData.users) && legacyData.users.length > 0) seedUsers = legacyData.users;
            if (Array.isArray(legacyData.equipments) && legacyData.equipments.length > 0) seedEquipments = legacyData.equipments;
            if (Array.isArray(legacyData.requests)) seedRequests = legacyData.requests;
        }
    } catch (_) {
        // use local defaults
    }

    const payload = {
        users: arrayToRecordMap(seedUsers, getUserKey),
        equipments: arrayToRecordMap(seedEquipments, getEquipKey),
        requests: arrayToRecordMap(seedRequests, getReqKey),
        maintenanceLogs: arrayToRecordMap(maintenanceLogs, getMaintKey),
        lineLogs: arrayToRecordMap(lineLogs, getLineLogKey),
        settings: { line: deepCloneRecord(lineSettings) },
        updatedAt: Date.now()
    };

    await db.ref(CLOUD_RECORDS_PATH).set(payload);
    applyFullCloudRecordRoot(payload, false);
}

function diffCollectionIntoPatch(patchObj, nextMap, prefix, localArr, keyFn, cloudMap) {
    let count = 0;
    const localKeys = new Set();

    localArr.forEach((item) => {
        if (!item || typeof item !== 'object') return;
        const k = keyFn(item);
        localKeys.add(k);
        const prev = cloudMap[k];
        if (!prev || JSON.stringify(prev) !== JSON.stringify(item)) {
            const cloned = deepCloneRecord(item);
            patchObj[`${prefix}/${k}`] = cloned;
            nextMap[k] = deepCloneRecord(cloned);
            count++;
        } else {
            nextMap[k] = deepCloneRecord(prev);
        }
    });

    Object.keys(cloudMap).forEach((k) => {
        if (!localKeys.has(k)) {
            patchObj[`${prefix}/${k}`] = null;
            count++;
        }
    });

    return count;
}

async function pushChangedRecordsToCloud() {
    if (isApplyingCloudSnapshot || !cloudDbInstance) return;

    if (!hasCloudBaseline) {
        try {
            const snap = await cloudDbInstance.ref(CLOUD_RECORDS_PATH).once('value');
            if (snap.exists() && snap.val().users) {
                applyFullCloudRecordRoot(snap.val(), false);
            }
        } catch (_) {
            // ignore
        }
    }

    const patchBody = {};
    const nextUsersMap = {};
    const nextEquipmentsMap = {};
    const nextRequestsMap = {};
    const nextMaintMap = {};
    const nextLineLogsMap = {};
    let totalDiff = 0;
    totalDiff += diffCollectionIntoPatch(patchBody, nextUsersMap, 'users', users, getUserKey, cloudUsersMap);
    totalDiff += diffCollectionIntoPatch(patchBody, nextEquipmentsMap, 'equipments', equipments, getEquipKey, cloudEquipmentsMap);
    totalDiff += diffCollectionIntoPatch(patchBody, nextRequestsMap, 'requests', requests, getReqKey, cloudRequestsMap);
    totalDiff += diffCollectionIntoPatch(patchBody, nextMaintMap, 'maintenanceLogs', maintenanceLogs, getMaintKey, cloudMaintenanceLogsMap);
    totalDiff += diffCollectionIntoPatch(patchBody, nextLineLogsMap, 'lineLogs', lineLogs, getLineLogKey, cloudLineLogsMap);

    const nextLineSettings = deepCloneRecord(lineSettings);
    if (nextLineSettings && JSON.stringify(cloudLineSettings) !== JSON.stringify(nextLineSettings)) {
        patchBody['settings/line'] = nextLineSettings;
        totalDiff++;
    }

    if (totalDiff === 0) return;
    patchBody.updatedAt = Date.now();

    try {
        await cloudDbInstance.ref(CLOUD_RECORDS_PATH).update(patchBody);
        cloudUsersMap = nextUsersMap;
        cloudEquipmentsMap = nextEquipmentsMap;
        cloudRequestsMap = nextRequestsMap;
        cloudMaintenanceLogsMap = nextMaintMap;
        cloudLineLogsMap = nextLineLogsMap;
        cloudLineSettings = nextLineSettings;
        hasCloudMaintNode = true;
        hasCloudLineNode = true;
        updateCloudStatusBadge('connected');
    } catch (err) {
        updateCloudStatusBadge('error', err && err.message ? err.message : 'Write failed');
    }
}

function scheduleCloudPush() {
    if (isApplyingCloudSnapshot || !isCloudSyncEnabled()) return;
    if (cloudPushTimer) clearTimeout(cloudPushTimer);
    cloudPushTimer = setTimeout(() => {
        cloudPushTimer = null;
        pushChangedRecordsToCloud();
    }, 30);
}

function stopCloudSync() {
    if (cloudDbRef && cloudValueListener) {
        try {
            cloudDbRef.off('value', cloudValueListener);
        } catch (_) {
            // ignore
        }
    }
    cloudDbRef = null;
    cloudValueListener = null;
}

async function ensureFirebaseAppAndAuth(dbUrl) {
    if (typeof firebase === 'undefined') {
        throw new Error('ไม่สามารถโหลด Firebase SDK ได้ (กรุณาตรวจสอบอินเทอร์เน็ต)');
    }

    let app;
    if (!firebase.apps || firebase.apps.length === 0) {
        app = firebase.initializeApp({
            ...FIREBASE_APP_CONFIG,
            databaseURL: dbUrl
        });
    } else {
        app = firebase.app();
    }

    const auth = firebase.auth(app);
    if (!auth.currentUser) {
        await auth.signInAnonymously();
    }

    cloudDbInstance = firebase.database(app);
    return cloudDbInstance;
}

async function startCloudSync() {
    stopCloudSync();
    const dbUrl = getCloudDbUrl();
    if (!dbUrl || !isValidFirebaseDbUrl(dbUrl) || typeof firebase === 'undefined') {
        updateCloudStatusBadge('local');
        return;
    }

    updateCloudStatusBadge('connecting');
    isInitialCloudLoad = true;

    try {
        const db = await ensureFirebaseAppAndAuth(dbUrl);
        const initSnap = await db.ref(CLOUD_RECORDS_PATH).once('value');
        const initData = initSnap.val();
        if (!initData || !initData.users) {
            await seedCloudRecordsInitial(db);
        } else {
            applyFullCloudRecordRoot(initData, false);
        }
        updateCloudStatusBadge('connected');
        isInitialCloudLoad = false;

        cloudDbRef = db.ref(CLOUD_RECORDS_PATH);
        cloudValueListener = cloudDbRef.on(
            'value',
            (snap) => {
                updateCloudStatusBadge('connected');
                if (snap.exists()) {
                    applyFullCloudRecordRoot(snap.val(), !isInitialCloudLoad);
                }
            },
            (err) => {
                updateCloudStatusBadge('error', err && err.message ? err.message : 'Permission denied');
            }
        );
    } catch (err) {
        const msg = err && (err.code || err.message) ? `${err.code ? err.code + ': ' : ''}${err.message}` : 'Connection failed';
        updateCloudStatusBadge('error', msg);
    }
}

function openCloudSyncModal() {
    const currentUrl = getCloudDbUrl();
    const shareUrl = window.location.origin + window.location.pathname;
    const statusText = cloudStatusState === 'connected'
        ? '<span class="text-emerald-700 font-semibold">เชื่อมต่อเรียลไทม์สำเร็จแล้ว</span>'
        : (cloudStatusState === 'error'
            ? `<span class="text-rose-700 font-semibold">ขัดข้อง (${escapeHTML(lastCloudErrorMessage || 'ไม่สามารถเชื่อมต่อได้')})</span>`
            : '<span class="text-slate-600 font-semibold">เฉพาะเครื่องนี้ / กำลังเชื่อมต่อ</span>');

    Swal.fire({
        title: '☁️ ซิงค์ข้อมูลทุกเครื่อง (เรียลไทม์)',
        html: `
            <div class="text-left text-xs sm:text-sm text-slate-600 space-y-3">
                <div class="bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs">
                    สถานะปัจจุบัน: ${statusText}
                </div>
                <p>เชื่อมต่อฐานข้อมูลกลาง <b>Firebase Realtime Database</b> เพื่อใช้งานพร้อมกันได้<b>หลายเครื่องไม่จำกัดจำนวน</b> ทั้งเจ้าหน้าที่หลายคนและประชาชนหลายคน ข้อมูลจะซิงค์ตรงกันทันที</p>
                <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Firebase Realtime Database URL</label>
                    <input id="swalCloudDbInput" type="url" value="${escapeHTML(currentUrl)}" placeholder="https://your-project-default-rtdb.asia-southeast1.firebasedatabase.app" class="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 outline-none focus:ring-2 focus:ring-teal-500 font-mono">
                </div>
                <div class="bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-1.5">
                    <div class="text-[11px] font-semibold text-slate-700">🔗 ลิงก์เว็บไซต์สำหรับแชร์ให้เจ้าหน้าที่และประชาชน:</div>
                    <input id="swalShareCloudLink" type="text" readonly value="${escapeHTML(shareUrl)}" class="w-full px-2.5 py-1.5 text-[11px] rounded-lg border border-slate-200 bg-white font-mono text-slate-700">
                    <button type="button" onclick="navigator.clipboard.writeText(document.getElementById('swalShareCloudLink').value); this.innerText='✅ ก๊อปปี้ลิงก์แล้ว!';" class="text-xs bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1 rounded-lg font-medium">
                        คัดลอกลิงก์เว็บไซต์
                    </button>
                </div>
            </div>
        `,
        showDenyButton: Boolean(currentUrl && !FIREBASE_APP_CONFIG.databaseURL),
        showCancelButton: true,
        confirmButtonColor: '#0d9488',
        denyButtonColor: '#ef4444',
        confirmButtonText: 'เชื่อมต่อ / รีซิงค์ทันที',
        denyButtonText: 'ปิดการซิงค์',
        cancelButtonText: 'ปิดหน้าต่าง',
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
            Swal.fire({ title: 'กำลังเชื่อมต่อฐานข้อมูลกลาง...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
            await startCloudSync();
            if (cloudStatusState === 'connected') {
                Swal.fire('เชื่อมต่อซิงค์ทุกเครื่องสำเร็จ! ☁️', 'ตอนนี้ข้อมูลซิงค์แบบเรียลไทม์ทุกเครื่องแล้วครับ', 'success');
            } else {
                Swal.fire('เชื่อมต่อไม่สำเร็จ', `สาเหตุ: ${lastCloudErrorMessage || 'กรุณาตรวจสอบการตั้งค่า Firebase Auth และ Rules'}`, 'error');
            }
        } else if (res.isDenied) {
            localStorage.removeItem(CLOUD_URL_STORAGE_KEY);
            stopCloudSync();
            updateCloudStatusBadge('local');
            Swal.fire('ปิดการซิงค์แล้ว', 'กลับมาเก็บข้อมูลเฉพาะในเครื่องนี้', 'info');
        }
    });
}

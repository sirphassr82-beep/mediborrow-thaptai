// ระบบซิงค์ข้อมูลข้ามเครื่องแบบเรียลไทม์ รองรับผู้ใช้งานหลายคนพร้อมกัน (Firebase RTDB Multi-User Atomic Patch)
const DEFAULT_CLOUD_DB_URL = 'https://mediborrow-thaptai-default-rtdb.asia-southeast1.firebasedatabase.app';
const DEFAULT_FIREBASE_API_KEY = 'AIzaSyA0Z74KStnJXqa01Smvl-ZMvt8Nu_ucQPg';
const CLOUD_URL_STORAGE_KEY = 'thaptai_cloud_db_url_v1';
const CLOUD_API_KEY_STORAGE_KEY = 'thaptai_firebase_api_key_v1';
const CLOUD_AUTH_TOKEN_STORAGE_KEY = 'thaptai_firebase_auth_v1';
const CLOUD_RECORDS_PATH = 'mediborrow_v13_records';
const CLOUD_LEGACY_PATH = 'mediborrow_v13';

let firebaseIdToken = '';
let firebaseTokenExpiresAt = 0;

let cloudEventSource = null;
let cloudFallbackTimer = null;
let cloudPushTimer = null;
let isApplyingCloudSnapshot = false;
let cloudStatusState = 'local'; // 'local' | 'connecting' | 'connected' | 'error'

// แผนที่ข้อมูลล่าสุดที่ซิงค์กับคลาวด์แล้ว (เก็บแบบ key -> json string เพื่อส่งเฉพาะรายการที่เปลี่ยนจริง)
let cloudUsersMap = {};
let cloudEquipmentsMap = {};
let cloudRequestsMap = {};
let hasCloudBaseline = false;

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
    const fromDefault = normalizeCloudDbUrl(DEFAULT_CLOUD_DB_URL);
    if (fromDefault && isValidFirebaseDbUrl(fromDefault)) return fromDefault;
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
    return Boolean(url && isValidFirebaseDbUrl(url));
}

function getFirebaseApiKey() {
    if (DEFAULT_FIREBASE_API_KEY && DEFAULT_FIREBASE_API_KEY.trim()) {
        return DEFAULT_FIREBASE_API_KEY.trim();
    }
    try {
        return (localStorage.getItem(CLOUD_API_KEY_STORAGE_KEY) || '').trim();
    } catch (_) {
        return '';
    }
}

async function ensureFirebaseAuthToken() {
    const apiKey = getFirebaseApiKey();
    if (!apiKey) return '';

    const now = Date.now();
    if (firebaseIdToken && firebaseTokenExpiresAt > now + 60000) {
        return firebaseIdToken;
    }

    try {
        const savedRaw = localStorage.getItem(CLOUD_AUTH_TOKEN_STORAGE_KEY);
        if (savedRaw) {
            const saved = JSON.parse(savedRaw);
            if (saved.idToken && saved.expiresAt > now + 60000) {
                firebaseIdToken = saved.idToken;
                firebaseTokenExpiresAt = saved.expiresAt;
                return firebaseIdToken;
            }
            if (saved.refreshToken) {
                const refRes = await fetch(`https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(apiKey)}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                    body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(saved.refreshToken)}`
                });
                if (refRes.ok) {
                    const refData = await refRes.json();
                    firebaseIdToken = refData.id_token;
                    firebaseTokenExpiresAt = now + (Number(refData.expires_in || 3600) * 1000);
                    localStorage.setItem(CLOUD_AUTH_TOKEN_STORAGE_KEY, JSON.stringify({
                        idToken: firebaseIdToken,
                        refreshToken: refData.refresh_token || saved.refreshToken,
                        expiresAt: firebaseTokenExpiresAt
                    }));
                    return firebaseIdToken;
                }
            }
        }

        // สร้างโทเคนผู้ใช้งานผ่าน Firebase Anonymous Authentication อัตโนมัติ
        const signRes = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${encodeURIComponent(apiKey)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ returnSecureToken: true })
        });
        if (signRes.ok) {
            const signData = await signRes.json();
            firebaseIdToken = signData.idToken;
            firebaseTokenExpiresAt = now + (Number(signData.expiresIn || 3600) * 1000);
            localStorage.setItem(CLOUD_AUTH_TOKEN_STORAGE_KEY, JSON.stringify({
                idToken: firebaseIdToken,
                refreshToken: signData.refreshToken,
                expiresAt: firebaseTokenExpiresAt
            }));
            return firebaseIdToken;
        }
    } catch (_) {
        // ignore auth error and fallback
    }
    return '';
}

async function buildRtdbUrl(dbUrl, path) {
    const token = await ensureFirebaseAuthToken();
    const base = `${dbUrl}/${path}.json`;
    return token ? `${base}?auth=${encodeURIComponent(token)}` : base;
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
            btn.className = 'bg-emerald-600/90 hover:bg-emerald-500 border border-emerald-300/40 text-white px-2.5 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 shrink-0';
            text.innerText = 'ซิงค์ทุกเครื่อง';
            btn.title = 'เชื่อมต่อฐานข้อมูลกลางแล้ว (ซิงค์เรียลไทม์สำหรับเจ้าหน้าที่และประชาชนทุกคน)';
        } else if (state === 'connecting') {
            btn.className = 'bg-sky-600/90 hover:bg-sky-500 border border-sky-300/40 text-white px-2.5 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 shrink-0';
            text.innerText = 'กำลังเชื่อมต่อ...';
            btn.title = 'กำลังเชื่อมต่อฐานข้อมูลกลาง';
        } else if (state === 'error') {
            btn.className = 'bg-rose-600/90 hover:bg-rose-500 border border-rose-300/40 text-white px-2.5 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 shrink-0';
            text.innerText = 'ซิงค์ขัดข้อง';
            btn.title = detail || 'ไม่สามารถเชื่อมต่อฐานข้อมูลกลางได้';
        } else {
            btn.className = 'bg-teal-800/80 hover:bg-teal-700 border border-teal-400/40 text-teal-100 px-2.5 py-1.5 rounded-lg text-xs font-medium transition flex items-center gap-1.5 shrink-0';
            text.innerText = 'เฉพาะเครื่องนี้';
            btn.title = 'ตอนนี้เก็บข้อมูลเฉพาะในเครื่องนี้ กดเพื่อตั้งค่าซิงค์ข้ามเครื่อง';
        }
    });
}

function arrayToRecordMap(arr, keyFn) {
    const map = {};
    if (!Array.isArray(arr)) return map;
    arr.forEach((item) => {
        if (item && typeof item === 'object') {
            map[keyFn(item)] = item;
        }
    });
    return map;
}

function cloneRecordMap(obj) {
    const map = {};
    if (!obj || typeof obj !== 'object') return map;
    Object.entries(obj).forEach(([k, v]) => {
        if (v && typeof v === 'object') {
            map[k] = v;
        }
    });
    return map;
}

function rebuildArraysFromCloudMaps(notifyChanges = true) {
    const prevRequests = Array.isArray(requests) ? requests.slice() : [];

    const nextUsers = Object.values(cloudUsersMap);
    const nextEquipments = Object.values(cloudEquipmentsMap).sort((a, b) => Number(a.id) - Number(b.id));
    const nextRequests = Object.values(cloudRequestsMap).sort((a, b) => Number(b.id) - Number(a.id));

    isApplyingCloudSnapshot = true;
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

        if (nextEquipments.length > 0 && JSON.stringify(equipments) !== JSON.stringify(nextEquipments)) {
            equipments = nextEquipments;
            changed = true;
        }

        if (JSON.stringify(requests) !== JSON.stringify(nextRequests)) {
            requests = nextRequests;
            changed = true;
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

function applyFullCloudRecordRoot(data, notifyChanges = true) {
    if (!data || typeof data !== 'object') return;
    cloudUsersMap = cloneRecordMap(data.users);
    cloudEquipmentsMap = cloneRecordMap(data.equipments);
    cloudRequestsMap = cloneRecordMap(data.requests);
    hasCloudBaseline = true;
    rebuildArraysFromCloudMaps(notifyChanges);
}

function applyStreamDelta(path, data) {
    if (!path) return;
    if (path === '/') {
        if (!data || typeof data !== 'object') return;
        if (data.users && !Object.keys(data).some(k => k.includes('/'))) {
            // อาจเป็นทั้ง root หรือ patch ระดับบน
            if (typeof data.updatedAt === 'number' && !data.users && !data.equipments && !data.requests) return;
        }
        let handledFull = false;
        Object.entries(data).forEach(([k, v]) => {
            if (k === 'users' && v && typeof v === 'object') {
                cloudUsersMap = cloneRecordMap(v);
                handledFull = true;
            } else if (k === 'equipments' && v && typeof v === 'object') {
                cloudEquipmentsMap = cloneRecordMap(v);
                handledFull = true;
            } else if (k === 'requests') {
                cloudRequestsMap = v && typeof v === 'object' ? cloneRecordMap(v) : {};
                handledFull = true;
            } else if (k.startsWith('users/')) {
                const id = k.slice(6);
                if (v === null) delete cloudUsersMap[id];
                else cloudUsersMap[id] = v;
            } else if (k.startsWith('equipments/')) {
                const id = k.slice(11);
                if (v === null) delete cloudEquipmentsMap[id];
                else cloudEquipmentsMap[id] = v;
            } else if (k.startsWith('requests/')) {
                const id = k.slice(9);
                if (v === null) delete cloudRequestsMap[id];
                else cloudRequestsMap[id] = v;
            }
        });
        if (handledFull || Object.keys(data).some(k => k.includes('/'))) {
            hasCloudBaseline = true;
            rebuildArraysFromCloudMaps(true);
        }
        return;
    }

    const parts = path.replace(/^\/+/, '').split('/');
    const collection = parts[0];
    const itemKey = parts[1];

    if (collection === 'users') {
        if (!itemKey) cloudUsersMap = cloneRecordMap(data);
        else if (data === null) delete cloudUsersMap[itemKey];
        else cloudUsersMap[itemKey] = data;
        rebuildArraysFromCloudMaps(true);
    } else if (collection === 'equipments') {
        if (!itemKey) cloudEquipmentsMap = cloneRecordMap(data);
        else if (data === null) delete cloudEquipmentsMap[itemKey];
        else cloudEquipmentsMap[itemKey] = data;
        rebuildArraysFromCloudMaps(true);
    } else if (collection === 'requests') {
        if (!itemKey) cloudRequestsMap = data ? cloneRecordMap(data) : {};
        else if (data === null) delete cloudRequestsMap[itemKey];
        else cloudRequestsMap[itemKey] = data;
        rebuildArraysFromCloudMaps(true);
    }
}

async function seedCloudRecordsInitial(dbUrl) {
    // เช็กว่ามีข้อมูลเก่าใน mediborrow_v13 หรือไม่ ถ้ามีให้นำมาย้ายเข้าโครงสร้างรายระเบียน
    let seedUsers = users;
    let seedEquipments = equipments;
    let seedRequests = requests;

    try {
        const legacyRes = await fetch(await buildRtdbUrl(dbUrl, CLOUD_LEGACY_PATH), { cache: 'no-store' });
        if (legacyRes.ok) {
            const legacyData = await legacyRes.json();
            if (legacyData && typeof legacyData === 'object') {
                if (Array.isArray(legacyData.users) && legacyData.users.length > 0) seedUsers = legacyData.users;
                if (Array.isArray(legacyData.equipments) && legacyData.equipments.length > 0) seedEquipments = legacyData.equipments;
                if (Array.isArray(legacyData.requests)) seedRequests = legacyData.requests;
            }
        }
    } catch (_) {
        // use local defaults
    }

    const uMap = arrayToRecordMap(seedUsers, getUserKey);
    const eMap = arrayToRecordMap(seedEquipments, getEquipKey);
    const rMap = arrayToRecordMap(seedRequests, getReqKey);

    const payload = {
        users: uMap,
        equipments: eMap,
        requests: rMap,
        updatedAt: Date.now()
    };

    const res = await fetch(await buildRtdbUrl(dbUrl, CLOUD_RECORDS_PATH), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    applyFullCloudRecordRoot(payload, false);
}

async function fetchCloudSnapshot(silent = false) {
    const dbUrl = getCloudDbUrl();
    if (!isValidFirebaseDbUrl(dbUrl)) return null;

    try {
        const res = await fetch(await buildRtdbUrl(dbUrl, CLOUD_RECORDS_PATH), { cache: 'no-store' });
        if (res.status === 401) {
            firebaseIdToken = '';
            firebaseTokenExpiresAt = 0;
        }
        if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
        }
        const data = await res.json();
        updateCloudStatusBadge('connected');
        if (!data || !data.users) {
            await seedCloudRecordsInitial(dbUrl);
            return null;
        }
        applyFullCloudRecordRoot(data, !silent);
        return data;
    } catch (err) {
        updateCloudStatusBadge('error', err.message);
        return null;
    }
}

function diffCollectionIntoPatch(patchObj, prefix, localArr, keyFn, cloudMap) {
    let count = 0;
    const localKeys = new Set();

    localArr.forEach((item) => {
        if (!item || typeof item !== 'object') return;
        const k = keyFn(item);
        localKeys.add(k);
        const prev = cloudMap[k];
        if (!prev || JSON.stringify(prev) !== JSON.stringify(item)) {
            patchObj[`${prefix}/${k}`] = item;
            cloudMap[k] = JSON.parse(JSON.stringify(item));
            count++;
        }
    });

    Object.keys(cloudMap).forEach((k) => {
        if (!localKeys.has(k)) {
            patchObj[`${prefix}/${k}`] = null;
            delete cloudMap[k];
            count++;
        }
    });

    return count;
}

async function pushChangedRecordsToCloud() {
    if (isApplyingCloudSnapshot) return;
    const dbUrl = getCloudDbUrl();
    if (!isValidFirebaseDbUrl(dbUrl)) return;

    if (!hasCloudBaseline) {
        await fetchCloudSnapshot(true);
    }

    const patchBody = {};
    let totalDiff = 0;
    totalDiff += diffCollectionIntoPatch(patchBody, 'users', users, getUserKey, cloudUsersMap);
    totalDiff += diffCollectionIntoPatch(patchBody, 'equipments', equipments, getEquipKey, cloudEquipmentsMap);
    totalDiff += diffCollectionIntoPatch(patchBody, 'requests', requests, getReqKey, cloudRequestsMap);

    if (totalDiff === 0) return;
    patchBody.updatedAt = Date.now();

    try {
        const res = await fetch(await buildRtdbUrl(dbUrl, CLOUD_RECORDS_PATH), {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(patchBody)
        });
        if (res.status === 401) {
            firebaseIdToken = '';
            firebaseTokenExpiresAt = 0;
        }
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
        pushChangedRecordsToCloud();
    }, 120);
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
            cloudEventSource = new EventSource(await buildRtdbUrl(dbUrl, CLOUD_RECORDS_PATH));
            cloudEventSource.addEventListener('put', (event) => {
                try {
                    const msg = JSON.parse(event.data);
                    updateCloudStatusBadge('connected');
                    if (msg.path === '/' && msg.data) {
                        applyFullCloudRecordRoot(msg.data, true);
                    } else {
                        applyStreamDelta(msg.path, msg.data);
                    }
                } catch (_) {
                    // ignore malformed SSE event
                }
            });
            cloudEventSource.addEventListener('patch', (event) => {
                try {
                    const msg = JSON.parse(event.data);
                    updateCloudStatusBadge('connected');
                    applyStreamDelta(msg.path, msg.data);
                } catch (_) {
                    fetchCloudSnapshot(false);
                }
            });
            cloudEventSource.onerror = () => {
                if (cloudStatusState !== 'error') {
                    updateCloudStatusBadge('connecting');
                }
            };
        } catch (_) {
            // fallback polling below handles it
        }
    }

    cloudFallbackTimer = setInterval(() => {
        if (document.visibilityState === 'visible') {
            fetchCloudSnapshot(false);
        }
    }, 4000);
}

function openCloudSyncModal() {
    const currentUrl = getCloudDbUrl();
    const shareUrl = window.location.origin + window.location.pathname;

    Swal.fire({
        title: '☁️ ซิงค์ข้อมูลทุกเครื่อง (เรียลไทม์)',
        html: `
            <div class="text-left text-xs sm:text-sm text-slate-600 space-y-3">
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
        showDenyButton: Boolean(currentUrl && !DEFAULT_CLOUD_DB_URL),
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

// ส่วนต่อขยายระบบ MediBorrow:
// 1) รายงานสรุปสถิติประจำเดือน/ปี (พิมพ์ PDF)
// 2) ประวัติการบำรุงรักษาและตรวจเช็กอุปกรณ์ (Maintenance Log)
// 3) สแกน QR Code รับคืนอุปกรณ์ทันที (หน้าเคาน์เตอร์เจ้าหน้าที่)
// 4) ระบบแจ้งเตือนผ่าน LINE (LINE Messaging API Webhook Bridge + ส่งผ่าน LINE ทันที)

const THAI_FULL_MONTHS = [
    'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
    'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'
];

const LINE_APPS_SCRIPT_TEMPLATE = `// วางโค้ดนี้ใน Google Apps Script แล้ว Deploy -> Web App (Who has access: Anyone)
const LINE_CHANNEL_ACCESS_TOKEN = 'ใส่_CHANNEL_ACCESS_TOKEN_ของ_LINE_OA_ที่นี่';
const LINE_TARGET_ID = 'ใส่_USER_ID_หรือ_GROUP_ID_เจ้าหน้าที่_ที่นี่';

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents || '{}');
    const text = (body.title ? body.title + '\\n' : '') + (body.message || 'แจ้งเตือนจากระบบ MediBorrow');
    const target = body.to || LINE_TARGET_ID;
    const res = UrlFetchApp.fetch('https://api.line.me/v2/bot/message/push', {
      method: 'post',
      contentType: 'application/json',
      headers: { Authorization: 'Bearer ' + LINE_CHANNEL_ACCESS_TOKEN },
      payload: JSON.stringify({ to: target, messages: [{ type: 'text', text }] }),
      muteHttpExceptions: true
    });
    return ContentService.createTextOutput(JSON.stringify({ ok: true, status: res.getResponseCode() }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}`;

let periodicSelectorsInitialized = false;

function renderExtensionsUI() {
    initPeriodicReportSelectors();
    renderMaintenanceTable();
    renderPeriodicReportPreview();
    updateLineStatusIndicator();
}

// ==================== 1. บันทึกประวัติการบำรุงรักษาอุปกรณ์ (Maintenance Log) ====================
function getMaintenanceTypeMeta(typeKey) {
    const list = typeof MAINTENANCE_LOG_TYPES !== 'undefined' ? MAINTENANCE_LOG_TYPES : [];
    return list.find(t => t.key === typeKey) || {
        key: typeKey || 'inspection',
        label: 'ตรวจเช็กสภาพ',
        icon: 'fa-clipboard-check',
        badgeClass: 'bg-slate-100 text-slate-700 border-slate-200'
    };
}

function isMaintenanceDueSoon(nextDueDate) {
    if (!nextDueDate) return false;
    const today = new Date(getTodayISO() + 'T00:00:00');
    const due = new Date(nextDueDate + 'T00:00:00');
    const diffDays = Math.floor((due - today) / (1000 * 60 * 60 * 24));
    return diffDays <= 7;
}

function renderMaintenanceTable() {
    const logs = Array.isArray(maintenanceLogs) ? maintenanceLogs : [];
    const todayIso = getTodayISO();

    const passedCount = logs.filter(l => l.resultStatus === 'passed').length;
    const needsRepairCount = logs.filter(l => l.resultStatus === 'needs_repair').length;
    const dueCount = logs.filter(l => l.nextDueDate && l.nextDueDate <= todayIso).length;
    const totalCost = logs.reduce((sum, l) => sum + (Number(l.cost) || 0), 0);

    const totalEl = document.getElementById('maintTotalCount');
    const passedEl = document.getElementById('maintPassedCount');
    const issueEl = document.getElementById('maintIssueCount');
    const costEl = document.getElementById('maintTotalCost');
    const badgeEl = document.getElementById('tabMaintDueBadge');

    if (totalEl) totalEl.innerText = logs.length;
    if (passedEl) passedEl.innerText = passedCount;
    if (issueEl) issueEl.innerText = needsRepairCount + dueCount;
    if (costEl) costEl.innerText = `${totalCost.toLocaleString('th-TH')} ฿`;
    if (badgeEl) {
        const alertCount = needsRepairCount + dueCount;
        badgeEl.innerText = alertCount;
        badgeEl.classList.toggle('hidden', alertCount === 0);
    }

    const tbody = document.getElementById('adminMaintenanceTable');
    if (!tbody) return;

    const searchQ = (document.getElementById('maintSearchInput')?.value || '').trim().toLowerCase();
    const typeFilter = document.getElementById('maintTypeFilter')?.value || 'all';

    const filtered = logs
        .slice()
        .sort((a, b) => (b.date || '').localeCompare(a.date || '') || Number(b.id) - Number(a.id))
        .filter(item => {
            if (typeFilter !== 'all' && item.logType !== typeFilter) return false;
            if (!searchQ) return true;
            const text = `${item.equipCode} ${item.equipName} ${item.detail} ${item.performedBy || ''}`.toLowerCase();
            return text.includes(searchQ);
        });

    tbody.innerHTML = filtered.length === 0
        ? `<tr><td colspan="7" class="p-8 text-center text-slate-400">ยังไม่มีประวัติการบำรุงรักษาตามเงื่อนไขที่เลือก</td></tr>`
        : filtered.map(item => {
            const meta = getMaintenanceTypeMeta(item.logType);
            const isOverdueCheck = item.nextDueDate && item.nextDueDate < todayIso;
            const isSoonCheck = !isOverdueCheck && isMaintenanceDueSoon(item.nextDueDate);

            let dueBadge = '<span class="text-slate-400 text-xs">-</span>';
            if (item.nextDueDate) {
                if (isOverdueCheck) {
                    dueBadge = `<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold status-red"><i class="fa-solid fa-bell"></i> ครบกำหนด (${escapeHTML(item.nextDueDate)})</span>`;
                } else if (isSoonCheck) {
                    dueBadge = `<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold status-yellow">ใกล้ถึง (${escapeHTML(item.nextDueDate)})</span>`;
                } else {
                    dueBadge = `<span class="font-mono text-xs text-slate-700">${escapeHTML(item.nextDueDate)}</span>`;
                }
            }

            const resultBadge = item.resultStatus === 'needs_repair'
                ? '<span class="status-red px-2.5 py-0.5 rounded-full text-xs font-semibold">พบชำรุด / รอซ่อม</span>'
                : '<span class="status-green px-2.5 py-0.5 rounded-full text-xs font-semibold">ผ่าน / พร้อมใช้งาน</span>';

            return `
                <tr class="hover:bg-amber-50/30 transition-colors">
                    <td class="p-4 font-mono text-xs text-slate-700 whitespace-nowrap">${escapeHTML(item.date || '-')}</td>
                    <td class="p-4">
                        <div class="font-semibold text-slate-800">${escapeHTML(item.equipName || '-')}</div>
                        <span class="inline-block mt-0.5 text-[11px] font-mono bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-md text-slate-700">${escapeHTML(item.equipCode || '-')}</span>
                    </td>
                    <td class="p-4">
                        <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${meta.badgeClass}">
                            <i class="fa-solid ${meta.icon}"></i> ${escapeHTML(meta.label)}
                        </span>
                        <div class="text-xs text-slate-600 mt-1.5 max-w-xs">${escapeHTML(item.detail || '-')}</div>
                    </td>
                    <td class="p-4 font-mono text-xs font-semibold text-slate-700 whitespace-nowrap">${(Number(item.cost) || 0).toLocaleString('th-TH')} ฿</td>
                    <td class="p-4">${dueBadge}</td>
                    <td class="p-4 space-y-1">
                        <div>${resultBadge}</div>
                        <div class="text-[11px] text-slate-500">โดย: ${escapeHTML(item.performedBy || 'เจ้าหน้าที่')}</div>
                    </td>
                    <td class="p-4 text-center">
                        <button type="button" onclick="deleteMaintenanceLog(${item.id})" class="text-rose-500 hover:text-rose-700 bg-rose-50 hover:bg-rose-100 p-2 rounded-lg transition" title="ลบประวัตินี้">
                            <i class="fa-solid fa-trash-can"></i>
                        </button>
                    </td>
                </tr>
            `;
        }).join('');
}

function openMaintenanceModal(preselectEquipId = null) {
    const selectEl = document.getElementById('maintEquipId');
    const modal = document.getElementById('maintenanceLogModal');
    if (!selectEl || !modal) return;

    selectEl.innerHTML = equipments.map(eq =>
        `<option value="${eq.id}">[${escapeHTML(eq.code)}] ${escapeHTML(eq.name)} (${escapeHTML(equipmentStatusLabel(eq.status))})</option>`
    ).join('');

    if (preselectEquipId) {
        selectEl.value = String(preselectEquipId);
    }

    const eq = equipments.find(e => e.id === Number(selectEl.value));
    const typeEl = document.getElementById('maintLogType');
    if (typeEl && eq && isOxygenEquipment(eq)) {
        typeEl.value = 'oxygen_refill';
    } else if (typeEl) {
        typeEl.value = 'inspection';
    }

    document.getElementById('maintDate').value = getTodayISO();
    const nextDate = new Date();
    nextDate.setDate(nextDate.getDate() + 30);
    document.getElementById('maintNextDueDate').value = nextDate.toISOString().split('T')[0];
    document.getElementById('maintCost').value = '0';
    document.getElementById('maintResultStatus').value = (eq && eq.status === 'maintenance') ? 'passed' : 'passed';
    document.getElementById('maintDetail').value = '';
    document.getElementById('maintUpdateEquipStatus').checked = true;

    modal.classList.remove('hidden');
    modal.classList.add('flex');
}

function closeMaintenanceModal() {
    const modal = document.getElementById('maintenanceLogModal');
    if (modal) {
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    }
}

function handleSaveMaintenanceLog(e) {
    e.preventDefault();
    const equipId = parseInt(document.getElementById('maintEquipId').value, 10);
    const logType = document.getElementById('maintLogType').value;
    const date = document.getElementById('maintDate').value;
    const nextDueDate = document.getElementById('maintNextDueDate').value;
    const cost = Math.max(0, Number(document.getElementById('maintCost').value) || 0);
    const resultStatus = document.getElementById('maintResultStatus').value;
    const detail = document.getElementById('maintDetail').value.trim();
    const shouldUpdateEquip = document.getElementById('maintUpdateEquipStatus').checked;

    const eq = equipments.find(item => item.id === equipId);
    if (!eq || !detail || !date) {
        Swal.fire('กรอกข้อมูลไม่ครบ', 'กรุณาระบุอุปกรณ์ วันที่ และรายละเอียดการบำรุงรักษา', 'warning');
        return;
    }

    const entry = {
        id: Date.now(),
        equipId: eq.id,
        equipCode: eq.code,
        equipName: eq.name,
        logType,
        date,
        nextDueDate: nextDueDate || '',
        detail,
        cost,
        resultStatus,
        performedBy: currentUser ? currentUser.fullname : 'เจ้าหน้าที่',
        createdAt: new Date().toISOString()
    };

    if (!Array.isArray(maintenanceLogs)) maintenanceLogs = [];
    maintenanceLogs.unshift(entry);

    if (shouldUpdateEquip && eq.status !== 'borrowed') {
        eq.status = resultStatus === 'needs_repair' ? 'maintenance' : 'available';
        eq.note = resultStatus === 'needs_repair' ? `รอซ่อม: ${detail}` : `ตรวจเช็กแล้ว (${date}): ${detail}`;
    }

    saveData();
    closeMaintenanceModal();
    renderStaffView();
    Swal.fire('บันทึกประวัติสำเร็จ!', `บันทึกประวัติ "${eq.code}" เรียบร้อยแล้ว`, 'success');
}

function deleteMaintenanceLog(logId) {
    Swal.fire({
        title: 'ยืนยันการลบประวัติ?',
        text: 'ต้องการลบรายการประวัติการบำรุงรักษานี้หรือไม่',
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#e11d48',
        confirmButtonText: 'ลบรายการ',
        cancelButtonText: 'ยกเลิก'
    }).then((res) => {
        if (!res.isConfirmed) return;
        maintenanceLogs = (maintenanceLogs || []).filter(item => item.id !== logId);
        saveData();
        renderStaffView();
    });
}

function recordAutoMaintenanceOnReturn(req, eq, noteText) {
    if (!req || !eq) return;
    if (!Array.isArray(maintenanceLogs)) maintenanceLogs = [];
    maintenanceLogs.unshift({
        id: Date.now() + 1,
        equipId: eq.id,
        equipCode: eq.code,
        equipName: eq.name,
        logType: 'repair',
        date: getTodayISO(),
        nextDueDate: '',
        detail: noteText || `รับคืนสภาพชำรุดจาก ${req.fullname}`,
        cost: 0,
        resultStatus: 'needs_repair',
        performedBy: currentUser ? currentUser.fullname : 'เจ้าหน้าที่',
        createdAt: new Date().toISOString()
    });
}

// ==================== 2. สแกน QR Code รับคืนอุปกรณ์ทันที (หน้าเคาน์เตอร์เจ้าหน้าที่) ====================
function openStaffCounterQrScanner() {
    if (!currentUser || currentUser.role !== 'staff') {
        Swal.fire('สำหรับเจ้าหน้าที่เท่านั้น', 'กรุณาเข้าสู่ระบบเจ้าหน้าที่ก่อนใช้งานฟังก์ชันนี้', 'warning');
        return;
    }
    openQrCameraScannerModal('staff-counter-return');
}

function quickReturnFromQr(reqId, isDamaged) {
    const req = requests.find(r => r.id === reqId);
    if (!req) return;
    const eq = equipments.find(e => e.id === req.equipId);

    const proceedReturn = (damageDetail) => {
        req.status = 'returned';
        req.returnedAt = getTodayISO();
        req.returnCondition = isDamaged ? 'maintenance' : 'good';

        if (eq) {
            eq.status = isDamaged ? 'maintenance' : 'available';
            eq.note = isDamaged
                ? `ชำรุดหลังรับคืนจาก ${req.fullname} (${getTodayISO()}): ${damageDetail}`
                : `รับคืนสภาพปกติ (${getTodayISO()})`;
        }

        if (isDamaged && eq) {
            recordAutoMaintenanceOnReturn(req, eq, `รับคืนผ่าน QR (พบชำรุด): ${damageDetail}`);
        }

        saveData();
        closeScanEquipModal(true);
        renderStaffView();
        dispatchLineEventNotification('return', req, { isDamaged, damageDetail });

        Swal.fire({
            title: isDamaged ? 'รับคืนแบบส่งซ่อมเรียบร้อย!' : 'สแกน QR รับคืนอุปกรณ์สำเร็จ!',
            html: isDamaged
                ? `รับคืน <b>${escapeHTML(req.equipCode)}</b> แล้วเปลี่ยนสถานะเป็น <b class="text-rose-600">ชำรุด/ซ่อมบำรุง</b> พร้อมบันทึกประวัติซ่อมอัตโนมัติ`
                : `รับคืน <b>${escapeHTML(req.equipCode)}</b> จาก <b>${escapeHTML(req.fullname)}</b> เรียบร้อย อุปกรณ์พร้อมให้ยืมต่อทันที`,
            icon: 'success',
            showDenyButton: true,
            confirmButtonColor: '#0d9488',
            denyButtonColor: '#06C755',
            confirmButtonText: 'ตกลง',
            denyButtonText: '📲 แจ้งยืนยันคืนทาง LINE'
        }).then((res) => {
            if (res.isDenied) {
                sendLineReminderForRequest(req.id, 'returned');
            }
        });
    };

    if (isDamaged) {
        Swal.fire({
            title: 'ระบุอาการชำรุดที่พบ',
            input: 'text',
            inputLabel: `${req.equipCode} (${req.equipName})`,
            inputPlaceholder: 'เช่น ล้อฝืด / วาล์วรั่ว / ยางกันลื่นฉีกขาด...',
            showCancelButton: true,
            confirmButtonColor: '#e11d48',
            confirmButtonText: 'ยืนยันรับคืน & ส่งซ่อม',
            cancelButtonText: 'ยกเลิก',
            inputValidator: (val) => (!val || !val.trim()) ? 'กรุณาระบุอาการชำรุดเบื้องต้น' : null
        }).then((res) => {
            if (res.isConfirmed) {
                proceedReturn(res.value.trim());
            }
        });
    } else {
        proceedReturn('');
    }
}

// ==================== 3. รายงานสรุปสถิติประจำเดือน/รายปี (พิมพ์ PDF) ====================
function initPeriodicReportSelectors() {
    const monthEl = document.getElementById('reportMonthSelect');
    const yearEl = document.getElementById('reportYearSelect');
    if (!monthEl || !yearEl || periodicSelectorsInitialized) return;

    const now = new Date();
    const currentMonth = now.getMonth() + 1;
    const currentYearCE = now.getFullYear();

    monthEl.innerHTML = THAI_FULL_MONTHS.map((name, idx) => {
        const m = idx + 1;
        return `<option value="${m}" ${m === currentMonth ? 'selected' : ''}>${name}</option>`;
    }).join('');

    const yearsSet = new Set([currentYearCE - 1, currentYearCE, currentYearCE + 1]);
    requests.forEach(r => {
        if (r.startDate && /^\d{4}/.test(r.startDate)) yearsSet.add(parseInt(r.startDate.slice(0, 4), 10));
    });
    const sortedYears = Array.from(yearsSet).sort((a, b) => b - a);
    yearEl.innerHTML = sortedYears.map(y =>
        `<option value="${y}" ${y === currentYearCE ? 'selected' : ''}>พ.ศ. ${y + 543}</option>`
    ).join('');

    periodicSelectorsInitialized = true;
    toggleReportMonthSelect();
}

function toggleReportMonthSelect() {
    const typeEl = document.getElementById('reportPeriodType');
    const monthEl = document.getElementById('reportMonthSelect');
    if (!typeEl || !monthEl) return;
    monthEl.classList.toggle('hidden', typeEl.value === 'yearly');
}

function getPeriodicReportData() {
    initPeriodicReportSelectors();
    const periodType = document.getElementById('reportPeriodType')?.value || 'monthly';
    const yearCE = parseInt(document.getElementById('reportYearSelect')?.value || String(new Date().getFullYear()), 10);
    const monthNum = parseInt(document.getElementById('reportMonthSelect')?.value || String(new Date().getMonth() + 1), 10);

    const prefix = periodType === 'yearly'
        ? `${yearCE}-`
        : `${yearCE}-${String(monthNum).padStart(2, '0')}-`;

    const periodLabel = periodType === 'yearly'
        ? `ประจำปีงบประมาณ / ปี พ.ศ. ${yearCE + 543}`
        : `ประจำเดือน ${THAI_FULL_MONTHS[monthNum - 1]} พ.ศ. ${yearCE + 543}`;

    const periodRequests = requests.filter(r => (r.startDate || '').startsWith(prefix));
    const periodMaint = (maintenanceLogs || []).filter(m => (m.date || '').startsWith(prefix));

    const totalReq = periodRequests.length;
    const approvedOrReturned = periodRequests.filter(r => r.status === 'approved' || r.status === 'returned').length;
    const returned = periodRequests.filter(r => r.status === 'returned').length;
    const activeBorrowing = periodRequests.filter(r => r.status === 'approved').length;
    const overdue = periodRequests.filter(r => isRequestOverdue(r)).length;
    const maintCost = periodMaint.reduce((sum, m) => sum + (Number(m.cost) || 0), 0);

    const topEquipMap = new Map();
    periodRequests.forEach(r => {
        const key = `${r.equipCode}|${r.equipName}`;
        topEquipMap.set(key, (topEquipMap.get(key) || 0) + 1);
    });
    const topEquipments = Array.from(topEquipMap.entries())
        .map(([key, count]) => {
            const [code, name] = key.split('|');
            return { code, name, count };
        })
        .sort((a, b) => b.count - a.count)
        .slice(0, 5);

    const subMap = new Map();
    ALLOWED_SUBDISTRICTS.forEach(s => subMap.set(s, 0));
    periodRequests.forEach(r => {
        const addr = r.addressNote || '';
        const found = ALLOWED_SUBDISTRICTS.find(s => addr.includes(s));
        if (found) subMap.set(found, (subMap.get(found) || 0) + 1);
        else subMap.set('อื่นๆ', (subMap.get('อื่นๆ') || 0) + 1);
    });

    return {
        periodType,
        periodLabel,
        yearCE,
        monthNum,
        periodRequests,
        periodMaint,
        totalReq,
        approvedOrReturned,
        returned,
        activeBorrowing,
        overdue,
        maintCount: periodMaint.length,
        maintCost,
        topEquipments,
        subdistrictEntries: Array.from(subMap.entries()).filter(([, c]) => c > 0).sort((a, b) => b[1] - a[1])
    };
}

function renderPeriodicReportPreview() {
    const kpiEl = document.getElementById('periodicKpiPreview');
    const topEl = document.getElementById('analyticsTopEquipments');
    const subEl = document.getElementById('analyticsSubdistrictBars');
    if (!kpiEl || !topEl || !subEl) return;

    const data = getPeriodicReportData();

    kpiEl.innerHTML = `
        <div class="bg-white rounded-2xl p-3.5 border border-slate-200 shadow-sm">
            <div class="text-[11px] text-slate-500">คำขอยืมในงวด</div>
            <div class="text-xl font-bold text-slate-800 mt-0.5 tabular-nums">${data.totalReq}</div>
        </div>
        <div class="bg-emerald-50/90 rounded-2xl p-3.5 border border-emerald-200 shadow-sm">
            <div class="text-[11px] text-emerald-700 font-semibold">อนุมัติ/ส่งมอบแล้ว</div>
            <div class="text-xl font-bold text-emerald-700 mt-0.5 tabular-nums">${data.approvedOrReturned}</div>
        </div>
        <div class="bg-teal-50/90 rounded-2xl p-3.5 border border-teal-200 shadow-sm">
            <div class="text-[11px] text-teal-700 font-semibold">รับคืนสำเร็จ</div>
            <div class="text-xl font-bold text-teal-700 mt-0.5 tabular-nums">${data.returned}</div>
        </div>
        <div class="bg-rose-50/90 rounded-2xl p-3.5 border border-rose-200 shadow-sm">
            <div class="text-[11px] text-rose-700 font-semibold">กำลังยืม / เกินกำหนด</div>
            <div class="text-xl font-bold text-rose-700 mt-0.5 tabular-nums">${data.activeBorrowing} / ${data.overdue}</div>
        </div>
        <div class="bg-amber-50/90 rounded-2xl p-3.5 border border-amber-200 shadow-sm col-span-2 md:col-span-1">
            <div class="text-[11px] text-amber-800 font-semibold">ซ่อมบำรุง (ค่าใช้จ่าย)</div>
            <div class="text-lg font-bold text-amber-700 mt-0.5 tabular-nums">${data.maintCount} ครั้ง (${data.maintCost.toLocaleString('th-TH')}฿)</div>
        </div>
    `;

    topEl.innerHTML = data.topEquipments.length === 0
        ? '<p class="text-slate-400 text-xs py-2">ยังไม่มีรายการยืมในช่วงเวลาที่เลือก</p>'
        : data.topEquipments.map((item, idx) => `
            <div class="flex items-center justify-between gap-2 bg-slate-50 px-3 py-2 rounded-xl border border-slate-100">
                <div class="flex items-center gap-2 min-w-0">
                    <span class="w-5 h-5 rounded-full bg-teal-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0">${idx + 1}</span>
                    <span class="font-mono text-[11px] bg-white border border-slate-200 px-1.5 py-0.5 rounded">${escapeHTML(item.code)}</span>
                    <span class="font-medium text-slate-700 truncate">${escapeHTML(item.name)}</span>
                </div>
                <span class="font-bold text-teal-700 shrink-0">${item.count} ครั้ง</span>
            </div>
        `).join('');

    subEl.innerHTML = data.subdistrictEntries.length === 0
        ? '<p class="text-slate-400 text-xs py-2">ยังไม่มีข้อมูลการยืมตามตำบลในช่วงเวลานี้</p>'
        : data.subdistrictEntries.map(([sub, count]) => {
            const pct = data.totalReq > 0 ? Math.round((count / data.totalReq) * 100) : 0;
            return `
                <div class="space-y-1">
                    <div class="flex justify-between text-xs">
                        <span class="font-semibold text-slate-700">ต.${escapeHTML(sub)}</span>
                        <span class="text-slate-600 font-medium">${count} ราย (${pct}%)</span>
                    </div>
                    <div class="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                        <div class="bg-gradient-to-r from-teal-500 to-emerald-500 h-full rounded-full" style="width:${pct}%"></div>
                    </div>
                </div>
            `;
        }).join('');
}

function openPeriodicReportModal() {
    const modal = document.getElementById('periodicReportModal');
    const area = document.getElementById('periodicReportArea');
    const scrollBody = document.getElementById('periodicReportScrollBody');
    if (!modal || !area) return;

    const data = getPeriodicReportData();
    const todayText = formatThaiShortDate(getTodayISO());
    const staffName = currentUser ? currentUser.fullname : 'เจ้าหน้าที่ รพ.สต. ทับใต้';

    const detailRowsHtml = data.periodRequests.length === 0
        ? '<tr><td colspan="6" class="p-3 text-center text-slate-400">ไม่มีรายการยืมในช่วงเวลาที่เลือก</td></tr>'
        : data.periodRequests.map((r, i) => `
            <tr class="border-b last:border-b-0">
                <td class="p-2 text-center font-mono">${i + 1}</td>
                <td class="p-2">${escapeHTML(r.fullname)}</td>
                <td class="p-2 font-mono">${escapeHTML(r.equipCode)}</td>
                <td class="p-2">${escapeHTML(r.equipName)}</td>
                <td class="p-2 font-mono">${escapeHTML(r.startDate)} ถึง ${escapeHTML(r.endDate)}</td>
                <td class="p-2 font-semibold">${escapeHTML(isRequestOverdue(r) ? 'เกินกำหนดคืน' : statusLabel(r.status))}</td>
            </tr>
        `).join('');

    const maintRowsHtml = data.periodMaint.length === 0
        ? '<tr><td colspan="5" class="p-3 text-center text-slate-400">ไม่มีประวัติซ่อมบำรุงในช่วงเวลาที่เลือก</td></tr>'
        : data.periodMaint.map((m, i) => {
            const meta = getMaintenanceTypeMeta(m.logType);
            return `
                <tr class="border-b last:border-b-0">
                    <td class="p-2 text-center font-mono">${i + 1}</td>
                    <td class="p-2 font-mono">${escapeHTML(m.date)}</td>
                    <td class="p-2 font-mono">${escapeHTML(m.equipCode)}</td>
                    <td class="p-2">${escapeHTML(meta.label)}: ${escapeHTML(m.detail)}</td>
                    <td class="p-2 text-right font-mono">${(Number(m.cost) || 0).toLocaleString('th-TH')} ฿</td>
                </tr>
            `;
        }).join('');

    area.innerHTML = `
        <div class="text-center border-b border-slate-300 pb-4">
            <div class="flex justify-center mb-2">
                <img src="https://upload.wikimedia.org/wikipedia/commons/f/f9/%E0%B8%95%E0%B8%A3%E0%B8%B2%E0%B8%81%E0%B8%A3%E0%B8%B0%E0%B8%97%E0%B8%A3%E0%B8%A7%E0%B8%87%E0%B8%AA%E0%B8%B2%E0%B8%98%E0%B8%B2%E0%B8%A3%E0%B8%93%E0%B8%AA%E0%B8%B8%E0%B8%82%E0%B9%83%E0%B8%AB%E0%B8%A1%E0%B9%88.png" alt="ตรากระทรวงสาธารณสุข" class="w-16 h-16 object-contain" onerror="this.style.display='none';">
            </div>
            <h4 class="text-lg font-bold text-slate-900">รายงานสรุปผลการให้บริการยืม-คืนอุปกรณ์ทางการแพทย์</h4>
            <p class="text-xs text-slate-700 mt-0.5">โรงพยาบาลส่งเสริมสุขภาพตำบลทับใต้ (รพ.สต. ทับใต้) อำเภอหัวหิน จังหวัดประจวบคีรีขันธ์</p>
            <p class="text-sm font-bold text-teal-800 mt-1">${escapeHTML(data.periodLabel)}</p>
            <p class="text-[11px] text-slate-500 mt-0.5">วันที่ออกรายงาน: ${escapeHTML(todayText)}</p>
        </div>

        <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div class="border border-slate-300 rounded-lg p-2.5 text-center">
                <div class="text-slate-500">คลังอุปกรณ์ทั้งหมด</div>
                <div class="text-lg font-bold text-slate-900">${equipments.length} ชิ้น</div>
            </div>
            <div class="border border-slate-300 rounded-lg p-2.5 text-center">
                <div class="text-slate-500">คำขอยืมในงวด</div>
                <div class="text-lg font-bold text-slate-900">${data.totalReq} รายการ</div>
            </div>
            <div class="border border-slate-300 rounded-lg p-2.5 text-center">
                <div class="text-slate-500">อนุมัติ / รับคืนสำเร็จ</div>
                <div class="text-lg font-bold text-emerald-700">${data.approvedOrReturned} / ${data.returned}</div>
            </div>
            <div class="border border-slate-300 rounded-lg p-2.5 text-center">
                <div class="text-slate-500">ตรวจเช็ก/ซ่อมบำรุง</div>
                <div class="text-lg font-bold text-amber-700">${data.maintCount} ครั้ง (${data.maintCost.toLocaleString('th-TH')} ฿)</div>
            </div>
        </div>

        <div>
            <h5 class="font-bold text-slate-800 mb-2">1. รายละเอียดการให้บริการยืม-คืนในงวด</h5>
            <table class="w-full border-collapse border border-slate-300 text-xs">
                <thead>
                    <tr class="bg-slate-100 border-b border-slate-300 text-left">
                        <th class="p-2 text-center w-10">ที่</th>
                        <th class="p-2">ชื่อผู้ยืม</th>
                        <th class="p-2">รหัส</th>
                        <th class="p-2">อุปกรณ์ทางการแพทย์</th>
                        <th class="p-2">กำหนดยืม - คืน</th>
                        <th class="p-2">สถานะ</th>
                    </tr>
                </thead>
                <tbody>${detailRowsHtml}</tbody>
            </table>
        </div>

        <div>
            <h5 class="font-bold text-slate-800 mb-2">2. สรุปการบำรุงรักษาและตรวจเช็กสภาพอุปกรณ์ในงวด</h5>
            <table class="w-full border-collapse border border-slate-300 text-xs">
                <thead>
                    <tr class="bg-slate-100 border-b border-slate-300 text-left">
                        <th class="p-2 text-center w-10">ที่</th>
                        <th class="p-2">วันที่</th>
                        <th class="p-2">รหัส</th>
                        <th class="p-2">ประเภทงานและรายละเอียด</th>
                        <th class="p-2 text-right">ค่าใช้จ่าย</th>
                    </tr>
                </thead>
                <tbody>${maintRowsHtml}</tbody>
            </table>
        </div>

        <div class="grid grid-cols-2 gap-8 pt-6 text-center text-xs">
            <div class="space-y-6">
                <p>ลงชื่อ .................................................. ผู้จัดทำรายงาน</p>
                <p>( ${escapeHTML(staffName)} )</p>
            </div>
            <div class="space-y-6">
                <p>ลงชื่อ .................................................. ผู้อำนวยการ รพ.สต. ทับใต้</p>
                <p>( .................................................. )</p>
            </div>
        </div>
    `;

    modal.classList.remove('hidden');
    modal.classList.add('flex');
    if (scrollBody) scrollBody.scrollTop = 0;
}

function closePeriodicReportModal() {
    const modal = document.getElementById('periodicReportModal');
    if (modal) {
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    }
}

// ==================== 4. แจ้งเตือนผ่าน LINE (LINE Messaging API Bridge + LINE Share) ====================
function getSafeLineSettings() {
    const base = typeof DEFAULT_LINE_SETTINGS !== 'undefined'
        ? DEFAULT_LINE_SETTINGS
        : { enabled: false, webhookUrl: '', oaBasicId: '', notifyOnNewRequest: true, notifyOnApprove: true, notifyOnReturn: true, notifyOnOverdue: true };
    return { ...base, ...(lineSettings && typeof lineSettings === 'object' ? lineSettings : {}) };
}

function updateLineStatusIndicator() {
    const dot = document.getElementById('staffLineStatusDot');
    if (!dot) return;
    const cfg = getSafeLineSettings();
    const webhookReady = Boolean(cfg.enabled && cfg.webhookUrl);
    dot.className = webhookReady
        ? 'w-2 h-2 rounded-full bg-white animate-pulse'
        : 'w-2 h-2 rounded-full bg-white/60';
}

function buildLineNotificationMessage(eventType, req, extra = {}) {
    if (!req) return '';
    const appUrl = window.location.origin.startsWith('http')
        ? `${window.location.origin}${window.location.pathname}`
        : 'https://sirphassr82-beep.github.io/mediborrow-thaptai/MediBorrow-27/';

    if (eventType === 'new_request') {
        return `[MediBorrow รพ.สต. ทับใต้] มีคำขอยืมอุปกรณ์ใหม่\nผู้ยืม: ${req.fullname} (${req.username})\nอุปกรณ์: ${req.equipName} (${req.equipCode})\nกำหนด: ${req.startDate} ถึง ${req.endDate}\nตรวจสอบ/อนุมัติ: ${appUrl}`;
    }
    if (eventType === 'approve') {
        return `[MediBorrow รพ.สต. ทับใต้] อนุมัติการยืมอุปกรณ์แล้ว ✅\nเรียนคุณ ${req.fullname}\nรายการ: ${req.equipName} (${req.equipCode})\nกำหนดส่งคืนวันที่: ${req.endDate}\nติดต่อ รพ.สต. ทับใต้ โทร. 032-510-123`;
    }
    if (eventType === 'return') {
        const condText = extra.isDamaged ? `พบชำรุด (${extra.damageDetail || 'ส่งซ่อมบำรุง'})` : 'สภาพปกติ';
        return `[MediBorrow รพ.สต. ทับใต้] รับคืนอุปกรณ์เรียบร้อย 📦\nผู้ยืม: ${req.fullname}\nอุปกรณ์: ${req.equipName} (${req.equipCode})\nสภาพเมื่อรับคืน: ${condText}`;
    }
    if (eventType === 'overdue') {
        const days = getOverdueDays(req.endDate);
        return `[MediBorrow รพ.สต. ทับใต้] แจ้งเตือนครบกำหนดคืนอุปกรณ์ ⏰\nเรียนคุณ ${req.fullname}\nอุปกรณ์: ${req.equipName} (${req.equipCode})\nกำหนดคืนวันที่ ${req.endDate} (เกินกำหนด ${days} วัน)\nกรุณานำส่งคืนหรือติดต่อ รพ.สต. ทับใต้ โทร. 032-510-123`;
    }
    return `[MediBorrow รพ.สต. ทับใต้] แจ้งเตือนรายการ ${req.equipName} (${req.equipCode}) ของ ${req.fullname}`;
}

function recordLineLog(eventType, title, message, channel) {
    if (!Array.isArray(lineLogs)) lineLogs = [];
    lineLogs.unshift({
        id: Date.now() + Math.floor(Math.random() * 100),
        eventType,
        title,
        message,
        channel,
        createdAt: new Date().toISOString()
    });
    if (lineLogs.length > 40) lineLogs = lineLogs.slice(0, 40);
    saveData();
}

async function dispatchLineEventNotification(eventType, req, extra = {}) {
    const cfg = getSafeLineSettings();
    const triggerEnabled =
        (eventType === 'new_request' && cfg.notifyOnNewRequest) ||
        (eventType === 'approve' && cfg.notifyOnApprove) ||
        (eventType === 'return' && cfg.notifyOnReturn) ||
        (eventType === 'overdue' && cfg.notifyOnOverdue) ||
        eventType === 'test';

    if (!triggerEnabled) return false;

    const titleMap = {
        new_request: 'คำขอยืมอุปกรณ์ใหม่',
        approve: 'อนุมัติคำขอยืมแล้ว',
        return: 'รับคืนอุปกรณ์เรียบร้อย',
        overdue: 'แจ้งเตือนเกินกำหนดคืน',
        test: 'ทดสอบเชื่อมต่อ LINE'
    };
    const title = titleMap[eventType] || 'แจ้งเตือน MediBorrow';
    const message = extra.customMessage || buildLineNotificationMessage(eventType, req, extra);

    if (cfg.enabled && cfg.webhookUrl && /^https:\/\//i.test(cfg.webhookUrl)) {
        try {
            await fetch(cfg.webhookUrl, {
                method: 'POST',
                mode: 'no-cors',
                headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                body: JSON.stringify({
                    event: eventType,
                    title,
                    message,
                    borrowerName: req ? req.fullname : '',
                    borrowerPhone: req ? req.username : '',
                    equipCode: req ? req.equipCode : '',
                    equipName: req ? req.equipName : '',
                    startDate: req ? req.startDate : '',
                    endDate: req ? req.endDate : ''
                })
            });
            recordLineLog(eventType, title, message, 'Webhook อัตโนมัติ');
            renderLineModalLists();
            return true;
        } catch (_) {
            recordLineLog(eventType, title, message, 'Webhook ขัดข้อง');
            return false;
        }
    }
    return false;
}

function openLineShareWithText(message) {
    const cfg = getSafeLineSettings();
    const encoded = encodeURIComponent(message);
    const oaId = (cfg.oaBasicId || '').trim();
    const targetUrl = oaId
        ? `https://line.me/R/oaMessage/${encodeURIComponent(oaId.startsWith('@') ? oaId : '@' + oaId)}/?${encoded}`
        : `https://line.me/R/share?text=${encoded}`;
    window.open(targetUrl, '_blank', 'noopener');
}

function sendLineReminderForRequest(reqId, forcedType = null) {
    const req = requests.find(r => r.id === reqId);
    if (!req) return;

    let type = forcedType;
    if (!type) {
        if (isRequestOverdue(req)) type = 'overdue';
        else if (req.status === 'approved') type = 'approve';
        else if (req.status === 'returned') type = 'return';
        else type = 'new_request';
    }

    const message = buildLineNotificationMessage(type, req);
    recordLineLog(type, `ส่งข้อความถึง ${req.fullname}`, message, 'เปิดแอป LINE');
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(message).catch(() => {});
    }
    openLineShareWithText(message);
    renderLineModalLists();

    Swal.fire({
        toast: true,
        position: 'top-end',
        icon: 'success',
        title: 'เตรียมข้อความแจ้งเตือน LINE และคัดลอกลงคลิปบอร์ดแล้ว',
        timer: 2500,
        showConfirmButton: false
    });
}

function renderLineModalLists() {
    const queueEl = document.getElementById('lineActiveBorrowersList');
    const countEl = document.getElementById('lineActiveQueueCount');
    const logsEl = document.getElementById('lineLogTableBody');

    if (queueEl && countEl) {
        const active = requests.filter(r => r.status === 'approved');
        countEl.innerText = `${active.length} รายการ`;
        queueEl.innerHTML = active.length === 0
            ? '<div class="text-xs text-slate-400 text-center py-4 bg-slate-50 rounded-xl border border-slate-100">ไม่มีรายการกำลังยืมอยู่ขณะนี้</div>'
            : active.map(r => {
                const overdue = isRequestOverdue(r);
                const badge = overdue
                    ? `<span class="status-red px-2 py-0.5 rounded-full text-[10px] font-semibold">เกิน ${getOverdueDays(r.endDate)} วัน</span>`
                    : `<span class="status-yellow px-2 py-0.5 rounded-full text-[10px] font-semibold">คืน ${escapeHTML(r.endDate)}</span>`;
                return `
                    <div class="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs">
                        <div class="min-w-0">
                            <div class="font-semibold text-slate-800 truncate">${escapeHTML(r.fullname)} <span class="font-mono text-slate-500">(${escapeHTML(r.username)})</span></div>
                            <div class="text-[11px] text-slate-600 truncate">${escapeHTML(r.equipCode)} • ${escapeHTML(r.equipName)} ${badge}</div>
                        </div>
                        <button type="button" onclick="sendLineReminderForRequest(${r.id})" class="bg-[#06C755] hover:bg-[#05b34c] text-white px-3 py-1.5 rounded-lg text-[11px] font-semibold shrink-0 flex items-center gap-1 shadow-sm transition">
                            <i class="fa-brands fa-line"></i> ส่ง LINE
                        </button>
                    </div>
                `;
            }).join('');
    }

    if (logsEl) {
        const list = Array.isArray(lineLogs) ? lineLogs : [];
        logsEl.innerHTML = list.length === 0
            ? '<tr><td colspan="4" class="p-4 text-center text-slate-400">ยังไม่มีประวัติการส่งแจ้งเตือน LINE</td></tr>'
            : list.slice(0, 12).map(log => {
                const timeStr = log.createdAt ? new Date(log.createdAt).toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short' }) : '-';
                return `
                    <tr>
                        <td class="p-2.5 font-mono text-[11px] text-slate-500 whitespace-nowrap">${escapeHTML(timeStr)}</td>
                        <td class="p-2.5 font-semibold text-slate-700">${escapeHTML(log.title)}</td>
                        <td class="p-2.5 text-slate-600 max-w-xs truncate" title="${escapeHTML(log.message)}">${escapeHTML(log.message)}</td>
                        <td class="p-2.5"><span class="bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap">${escapeHTML(log.channel)}</span></td>
                    </tr>
                `;
            }).join('');
    }
}

function openLineConfigModal() {
    const modal = document.getElementById('lineConfigModal');
    if (!modal) return;
    const cfg = getSafeLineSettings();

    document.getElementById('lineAutoEnabled').checked = Boolean(cfg.enabled);
    document.getElementById('lineWebhookUrlInput').value = cfg.webhookUrl || '';
    document.getElementById('lineOaIdInput').value = cfg.oaBasicId || '';
    document.getElementById('lineTrigNew').checked = cfg.notifyOnNewRequest !== false;
    document.getElementById('lineTrigApprove').checked = cfg.notifyOnApprove !== false;
    document.getElementById('lineTrigReturn').checked = cfg.notifyOnReturn !== false;
    document.getElementById('lineTrigOverdue').checked = cfg.notifyOnOverdue !== false;

    const preEl = document.getElementById('lineAppsScriptPre');
    if (preEl) preEl.textContent = LINE_APPS_SCRIPT_TEMPLATE;

    renderLineModalLists();
    modal.classList.remove('hidden');
    modal.classList.add('flex');
}

function closeLineConfigModal() {
    const modal = document.getElementById('lineConfigModal');
    if (modal) {
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    }
}

function handleSaveLineSettings(e) {
    e.preventDefault();
    const enabled = document.getElementById('lineAutoEnabled').checked;
    const webhookUrl = document.getElementById('lineWebhookUrlInput').value.trim();
    const oaBasicId = document.getElementById('lineOaIdInput').value.trim();

    if (enabled && (!webhookUrl || !/^https:\/\//i.test(webhookUrl))) {
        Swal.fire('URL ไม่ถูกต้อง', 'กรุณากรอก Webhook URL ที่ขึ้นต้นด้วย https:// ก่อนเปิดใช้งานส่งอัตโนมัติ', 'warning');
        return;
    }

    lineSettings = {
        enabled,
        webhookUrl,
        oaBasicId,
        notifyOnNewRequest: document.getElementById('lineTrigNew').checked,
        notifyOnApprove: document.getElementById('lineTrigApprove').checked,
        notifyOnReturn: document.getElementById('lineTrigReturn').checked,
        notifyOnOverdue: document.getElementById('lineTrigOverdue').checked
    };

    saveData();
    updateLineStatusIndicator();
    Swal.fire('บันทึกการตั้งค่า LINE แล้ว!', enabled ? 'เปิดใช้การส่ง Webhook LINE อัตโนมัติเรียบร้อย' : 'บันทึกค่า LINE OA / Share เรียบร้อยแล้ว', 'success');
}

async function sendTestLineNotification() {
    const webhookUrl = document.getElementById('lineWebhookUrlInput')?.value.trim() || '';
    const testMsg = `[MediBorrow รพ.สต. ทับใต้] ทดสอบระบบแจ้งเตือน LINE สำเร็จ ✅\nวันที่ทดสอบ: ${formatThaiShortDate(getTodayISO())}\nผู้ทดสอบ: ${currentUser ? currentUser.fullname : 'เจ้าหน้าที่'}`;

    if (webhookUrl && /^https:\/\//i.test(webhookUrl)) {
        lineSettings = { ...getSafeLineSettings(), enabled: true, webhookUrl };
        await dispatchLineEventNotification('test', null, { customMessage: testMsg });
        Swal.fire('ส่งคำสั่งทดสอบไปที่ Webhook แล้ว', 'กรุณาตรวจสอบข้อความเข้าในแชท LINE OA ของคุณ', 'success');
    } else {
        recordLineLog('test', 'ทดสอบส่ง LINE Share', testMsg, 'เปิดแอป LINE');
        openLineShareWithText(testMsg);
        renderLineModalLists();
    }
}

function toggleLineAppsScriptGuide() {
    const box = document.getElementById('lineAppsScriptBox');
    if (box) box.classList.toggle('hidden');
}

function copyLineAppsScript() {
    navigator.clipboard.writeText(LINE_APPS_SCRIPT_TEMPLATE).then(() => {
        Swal.fire('คัดลอกโค้ดสำเร็จ!', 'นำไปวางใน script.google.com และใส่ Token ของ LINE OA ได้เลย', 'success');
    }).catch(() => {});
}

function clearLineLogs() {
    lineLogs = [];
    saveData();
    renderLineModalLists();
}

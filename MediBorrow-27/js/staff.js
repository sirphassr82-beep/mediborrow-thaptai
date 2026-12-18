// ระบบจัดการหลังบ้านสำหรับเจ้าหน้าที่อนามัย
let staffReqFilter = 'all';
let staffReqSearch = '';
let staffEquipSearch = '';
let staffEquipStatusFilter = 'all';
let staffBorrowerSearch = '';

let equipModalMode = 'add'; // 'add' | 'edit'
let editingEquipId = null;
let equipModalImageBase64 = '';
let equipModalImageCleared = false;

let adminMap, adminMarker, adminStreetLayer, adminSatLayer;
let allBorrowersMap, allBorrowersLayerGroup, allBorrowersStreetLayer, allBorrowersSatLayer;
let activeMapCategoryFilter = 'all';

function switchAdminTab(tabName) {
    const panels = {
        requests: document.getElementById('adminPanelRequests'),
        equipment: document.getElementById('adminPanelEquipment'),
        maintenance: document.getElementById('adminPanelMaintenance'),
        borrowers: document.getElementById('adminPanelBorrowers'),
        staff: document.getElementById('adminPanelStaff'),
        analytics: document.getElementById('adminPanelAnalytics')
    };
    const navs = {
        requests: document.getElementById('adminNavRequests'),
        equipment: document.getElementById('adminNavEquipment'),
        maintenance: document.getElementById('adminNavMaintenance'),
        borrowers: document.getElementById('adminNavBorrowers'),
        staff: document.getElementById('adminNavStaff'),
        analytics: document.getElementById('adminNavAnalytics')
    };

    Object.keys(panels).forEach(key => {
        if (!panels[key] || !navs[key]) return;
        if (key === tabName) {
            panels[key].classList.remove('hidden');
            navs[key].className = "admin-tab-active py-2.5 px-3 rounded-xl text-xs sm:text-sm font-semibold transition flex items-center justify-center gap-1.5";
        } else {
            panels[key].classList.add('hidden');
            navs[key].className = "admin-tab-inactive py-2.5 px-3 rounded-xl text-xs sm:text-sm font-semibold transition flex items-center justify-center gap-1.5";
        }
    });

    if (tabName === 'analytics') {
        renderAnalyticsPanel();
        if (typeof renderPeriodicReportPreview === 'function') renderPeriodicReportPreview();
    } else if (tabName === 'maintenance' && typeof renderMaintenanceTable === 'function') {
        renderMaintenanceTable();
    }
}

function setStaffReqFilter(filterVal) {
    staffReqFilter = filterVal;
    document.querySelectorAll('#staffReqFilterBar button').forEach(btn => {
        if (btn.dataset.filter === filterVal) {
            btn.className = 'cat-pill-active border px-3 py-1 rounded-full text-xs font-semibold transition';
        } else {
            btn.className = 'cat-pill-inactive border px-3 py-1 rounded-full text-xs font-medium transition';
        }
    });
    renderStaffRequestsTable();
}

function jumpToOverdueRequests() {
    switchAdminTab('requests');
    setStaffReqFilter('overdue');
}

function renderStaffView() {
    const overdueReqs = requests.filter(r => isRequestOverdue(r));
    const pendingCount = requests.filter(r => r.status === 'pending').length;

    document.getElementById('statTotal').innerText = equipments.length;
    document.getElementById('statAvailable').innerText = equipments.filter(e => e.status === 'available').length;
    document.getElementById('statBorrowed').innerText = equipments.filter(e => e.status === 'borrowed').length;
    document.getElementById('statMaintenance').innerText = equipments.filter(e => e.status === 'maintenance').length;
    document.getElementById('statPending').innerText = pendingCount;
    document.getElementById('statOverdue').innerText = overdueReqs.length;

    const tabPendingBadge = document.getElementById('tabPendingBadge');
    if (tabPendingBadge) {
        tabPendingBadge.innerText = pendingCount;
        tabPendingBadge.classList.toggle('hidden', pendingCount === 0);
    }

    const overdueBanner = document.getElementById('staffOverdueBanner');
    if (overdueBanner) {
        if (overdueReqs.length > 0) {
            document.getElementById('staffOverdueCountText').innerText = overdueReqs.length;
            const summaryHtml = overdueReqs.slice(0, 3).map(r =>
                `<span class="inline-flex items-center bg-white/90 text-red-800 px-2.5 py-1 rounded-lg text-xs border border-red-200 mr-1.5 mb-1">
                    <b>${escapeHTML(r.fullname)}</b> (${escapeHTML(r.username)}) • ${escapeHTML(r.equipCode)} • เกิน ${getOverdueDays(r.endDate)} วัน
                </span>`
            ).join('');
            document.getElementById('staffOverdueSummary').innerHTML = summaryHtml + (overdueReqs.length > 3 ? `<span class="text-xs text-red-700 font-medium">และอีก ${overdueReqs.length - 3} รายการ</span>` : '');
            overdueBanner.classList.remove('hidden');
        } else {
            overdueBanner.classList.add('hidden');
        }
    }

    renderStaffRequestsTable();
    renderStaffEquipmentTable();
    renderStaffBorrowersTable();
    renderStaffUsersTable();
    renderAnalyticsPanel();
    if (typeof renderExtensionsUI === 'function') renderExtensionsUI();
}

function renderStaffRequestsTable() {
    const searchInput = document.getElementById('staffReqSearchInput');
    staffReqSearch = (searchInput ? searchInput.value : '').trim().toLowerCase();

    const filteredReqs = requests.filter(r => {
        const overdue = isRequestOverdue(r);
        if (staffReqFilter === 'pending' && r.status !== 'pending') return false;
        if (staffReqFilter === 'approved' && r.status !== 'approved') return false;
        if (staffReqFilter === 'overdue' && !overdue) return false;
        if (staffReqFilter === 'returned' && r.status !== 'returned') return false;
        if (staffReqFilter === 'closed' && r.status !== 'rejected' && r.status !== 'cancelled') return false;

        if (!staffReqSearch) return true;
        const haystack = `${r.fullname} ${r.username} ${r.equipName} ${r.equipCode} ${r.addressNote || ''}`.toLowerCase();
        return haystack.includes(staffReqSearch);
    });

    const reqTbody = document.getElementById('adminRequestsTable');
    reqTbody.innerHTML = filteredReqs.length === 0
        ? `<tr><td colspan="6" class="p-10 text-center text-slate-400">
               <div class="flex flex-col items-center gap-2">
                   <div class="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center text-xl">
                       <i class="fa-regular fa-folder-open"></i>
                   </div>
                   <p class="font-medium text-slate-600">ไม่พบรายการคำขอยืมตามเงื่อนไขที่เลือก</p>
                   ${staffReqFilter !== 'all' ? `<button type="button" onclick="setStaffReqFilter('all')" class="text-xs text-teal-700 bg-teal-50 hover:bg-teal-100 border border-teal-200 px-3 py-1 rounded-full font-semibold transition">แสดงรายการทั้งหมด</button>` : ''}
               </div>
           </td></tr>`
        : filteredReqs.map(r => {
            const overdue = isRequestOverdue(r);
            const overdueDays = overdue ? getOverdueDays(r.endDate) : 0;

            let statusBadge = '';
            let actionButtons = '';

            if (r.status === 'pending') {
                statusBadge = '<span class="px-2.5 py-1 rounded-full text-xs bg-blue-100 text-blue-700 font-semibold">รออนุมัติ</span>';
                actionButtons = `
                    <button onclick="approveRequest(${r.id})" class="bg-green-600 hover:bg-green-700 text-white px-3 py-1.5 rounded-lg text-xs font-medium shadow">
                        <i class="fa-solid fa-check mr-1"></i> อนุมัติให้ยืม
                    </button>
                    <button onclick="rejectRequest(${r.id})" class="bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 px-3 py-1.5 rounded-lg text-xs font-medium">
                        <i class="fa-solid fa-ban mr-1"></i> ไม่อนุมัติ
                    </button>
                `;
            } else if (r.status === 'approved') {
                statusBadge = overdue
                    ? `<span class="px-2.5 py-1 rounded-full text-xs status-red font-semibold inline-flex items-center gap-1"><i class="fa-solid fa-triangle-exclamation"></i> เกินกำหนด ${overdueDays} วัน</span>`
                    : '<span class="px-2.5 py-1 rounded-full text-xs status-yellow font-semibold">กำลังยืมอยู่</span>';
                actionButtons = `
                    <button onclick="returnEquipment(${r.id})" class="bg-teal-600 hover:bg-teal-700 text-white px-3 py-1.5 rounded-lg text-xs font-medium shadow">
                        <i class="fa-solid fa-rotate-left mr-1"></i> รับคืนอุปกรณ์
                    </button>
                `;
            } else if (r.status === 'returned') {
                statusBadge = '<span class="px-2.5 py-1 rounded-full text-xs bg-slate-200 text-slate-700 font-semibold">คืนแล้ว</span>';
                actionButtons = r.returnCondition === 'maintenance'
                    ? '<span class="text-xs text-red-600 font-medium">คืนแบบชำรุด</span>'
                    : '<span class="text-xs text-slate-400">เสร็จสิ้น</span>';
            } else if (r.status === 'rejected') {
                statusBadge = '<span class="px-2.5 py-1 rounded-full text-xs status-red font-semibold">ไม่อนุมัติ</span>';
                actionButtons = '<span class="text-xs text-red-500">ปฏิเสธคำขอแล้ว</span>';
            } else {
                statusBadge = '<span class="px-2.5 py-1 rounded-full text-xs status-gray font-semibold">ผู้ยืมยกเลิก</span>';
                actionButtons = '<span class="text-xs text-slate-400">ยกเลิกแล้ว</span>';
            }

            const noteText = r.symptomNote ? `<div class="text-xs text-teal-700 mt-1">อาการ/หมายเหตุ: ${escapeHTML(r.symptomNote)}</div>` : '';
            const rejectText = r.rejectReason ? `<div class="text-xs text-red-600 mt-1">เหตุผล: ${escapeHTML(r.rejectReason)}</div>` : '';

            return `
                <tr class="hover:bg-teal-50/30 transition-colors ${overdue ? 'bg-red-50/40' : ''}">
                    <td class="p-4">
                        <div class="font-semibold text-slate-800">${escapeHTML(r.fullname)}</div>
                        <div class="text-xs text-slate-500">โทร: ${escapeHTML(r.username)}</div>
                    </td>
                    <td class="p-4">
                        <div class="font-semibold text-slate-800">${escapeHTML(r.equipName)}</div>
                        <span class="inline-block mt-0.5 text-[11px] font-mono bg-slate-100 border border-slate-200/80 text-slate-700 px-2 py-0.5 rounded-md">${escapeHTML(r.equipCode)}</span>
                        ${noteText}
                        ${rejectText}
                    </td>
                    <td class="p-4 text-xs font-mono text-slate-600">${escapeHTML(r.startDate)} <br>ถึง ${escapeHTML(r.endDate)}</td>
                    <td class="p-4">
                        <button onclick="inspectRequest(${r.id})" class="bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 px-3 py-1.5 rounded-xl text-xs font-semibold transition">
                            <i class="fa-solid fa-map-pin mr-1"></i> ดูเอกสาร & พิกัด GPS
                        </button>
                    </td>
                    <td class="p-4">${statusBadge}</td>
                    <td class="p-4 text-center">
                        <div class="flex flex-wrap justify-center gap-1.5">
                            ${actionButtons}
                            <button onclick="openPrintRequestSlip(${r.id})" class="bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 px-3 py-1.5 rounded-xl text-xs font-semibold transition">
                                <i class="fa-solid fa-print mr-1"></i> พิมพ์ใบขอยืม
                            </button>
                            <button onclick="sendLineReminderForRequest(${r.id})" class="bg-[#06C755]/10 hover:bg-[#06C755]/20 text-[#048f3d] border border-[#06C755]/35 px-2.5 py-1.5 rounded-xl text-xs font-semibold transition" title="ส่งข้อความแจ้งเตือนผ่าน LINE">
                                <i class="fa-brands fa-line mr-1"></i> LINE
                            </button>
                        </div>
                    </td>
                </tr>
            `;
        }).join('');
}

function renderStaffEquipmentTable() {
    const searchEl = document.getElementById('staffEquipSearchInput');
    const statusEl = document.getElementById('staffEquipStatusFilter');
    staffEquipSearch = (searchEl ? searchEl.value : '').trim().toLowerCase();
    staffEquipStatusFilter = statusEl ? statusEl.value : 'all';

    const filteredEquip = equipments.filter(eq => {
        if (staffEquipStatusFilter !== 'all' && eq.status !== staffEquipStatusFilter) return false;
        if (!staffEquipSearch) return true;
        return `${eq.code} ${eq.name} ${eq.category} ${eq.note || ''}`.toLowerCase().includes(staffEquipSearch);
    });

    const eqTbody = document.getElementById('adminEquipmentTable');
    eqTbody.innerHTML = filteredEquip.length === 0
        ? `<tr><td colspan="6" class="p-6 text-center text-slate-400">ไม่พบอุปกรณ์ตามเงื่อนไขที่ค้นหา</td></tr>`
        : filteredEquip.map(eq => {
            let statusBadge = '';
            if (eq.status === 'available') {
                statusBadge = '<span class="status-green px-3 py-1 rounded-full text-xs font-semibold">พร้อมใช้งาน (เขียว)</span>';
            } else if (eq.status === 'borrowed') {
                statusBadge = '<span class="status-yellow px-3 py-1 rounded-full text-xs font-semibold">กำลังยืมอยู่ (เหลือง)</span>';
            } else {
                statusBadge = '<span class="status-red px-3 py-1 rounded-full text-xs font-semibold">ชำรุด / ซ่อมบำรุง (แดง)</span>';
            }

            const eqImg = getEquipmentImage(eq);
            const mediaRef = getEquipmentMediaRef(eq);
            const refAttr = mediaRef ? `data-media-ref="${escapeHTML(mediaRef)}"` : '';
            const thumbHtml = eqImg
                ? `<img src="${eqImg}" ${refAttr} alt="${escapeHTML(eq.name)}" class="w-10 h-10 rounded-lg object-contain border border-slate-200 bg-white p-0.5 shrink-0" onerror="this.classList.add('hidden'); this.nextElementSibling.classList.remove('hidden');"><div class="hidden w-10 h-10 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0"><i class="fa-solid ${getCategoryIcon(eq.category)} text-sm"></i></div>`
                : `<div class="w-10 h-10 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0"><i class="fa-solid ${getCategoryIcon(eq.category)} text-sm"></i></div>`;

            return `
                <tr class="hover:bg-teal-50/30 transition-colors">
                    <td class="p-4 font-mono font-semibold text-slate-700">${escapeHTML(eq.code)}</td>
                    <td class="p-4 font-medium text-slate-800">
                        <div class="flex items-center gap-3">
                            ${thumbHtml}
                            <div>
                                <div class="font-semibold">${escapeHTML(eq.name)}</div>
                                ${eq.note ? `<div class="text-xs text-slate-500">${escapeHTML(eq.note)}</div>` : ''}
                            </div>
                        </div>
                    </td>
                    <td class="p-4 text-slate-500">${escapeHTML(eq.category)}</td>
                    <td class="p-4">${statusBadge}</td>
                    <td class="p-4">
                        <select onchange="changeEquipmentStatus(${eq.id}, this.value)" class="text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white focus:ring-2 focus:ring-teal-500 outline-none">
                            <option value="available" ${eq.status === 'available' ? 'selected' : ''}>พร้อมใช้งาน (เขียว)</option>
                            <option value="borrowed" ${eq.status === 'borrowed' ? 'selected' : ''}>กำลังยืม (เหลือง)</option>
                            <option value="maintenance" ${eq.status === 'maintenance' ? 'selected' : ''}>ชำรุด/ซ่อมบำรุง (แดง)</option>
                        </select>
                    </td>
                    <td class="p-4 text-center">
                        <div class="flex justify-center gap-1.5">
                            <button onclick="openEquipmentQRModal(${eq.id})" class="text-indigo-600 hover:text-indigo-800 bg-indigo-50 hover:bg-indigo-100 p-2 rounded-lg transition" title="ดู / พิมพ์ QR Code อุปกรณ์">
                                <i class="fa-solid fa-qrcode"></i>
                            </button>
                            <button onclick="openMaintenanceModal(${eq.id})" class="text-amber-600 hover:text-amber-800 bg-amber-50 hover:bg-amber-100 p-2 rounded-lg transition" title="บันทึกตรวจเช็ก / ซ่อมบำรุง">
                                <i class="fa-solid fa-screwdriver-wrench"></i>
                            </button>
                            <button onclick="openEditEquipmentModal(${eq.id})" class="text-teal-600 hover:text-teal-800 bg-teal-50 hover:bg-teal-100 p-2 rounded-lg transition" title="แก้ไขข้อมูลอุปกรณ์">
                                <i class="fa-solid fa-pen-to-square"></i>
                            </button>
                            <button onclick="deleteEquipment(${eq.id})" class="text-red-500 hover:text-red-700 bg-red-50 hover:bg-red-100 p-2 rounded-lg transition" title="ลบอุปกรณ์">
                                <i class="fa-solid fa-trash-can"></i>
                            </button>
                        </div>
                    </td>
                </tr>
            `;
        }).join('');

    hydrateMediaImages(eqTbody);
}

function renderStaffBorrowersTable() {
    const searchEl = document.getElementById('staffBorrowerSearchInput');
    staffBorrowerSearch = (searchEl ? searchEl.value : '').trim().toLowerCase();

    const citizens = users.filter(u => u.role === 'citizen').filter(c => {
        if (!staffBorrowerSearch) return true;
        return `${c.fullname} ${c.idCard || ''} ${c.username} ${c.address || ''}`.toLowerCase().includes(staffBorrowerSearch);
    });

    const borTbody = document.getElementById('adminBorrowersTable');
    borTbody.innerHTML = citizens.length === 0
        ? `<tr><td colspan="5" class="p-6 text-center text-slate-400">ไม่พบข้อมูลผู้ยืม</td></tr>`
        : citizens.map(c => {
            const userReqs = requests.filter(r => r.username === c.username);
            const latestReq = userReqs[0];
            const activeCount = userReqs.filter(r => r.status === 'approved').length;
            const overdueCount = userReqs.filter(r => isRequestOverdue(r)).length;

            const mapBtn = latestReq
                ? `<button onclick="openBorrowerMap('${escapeHTML(c.username)}', ${Number(latestReq.lat)}, ${Number(latestReq.lng)}, '${encodeURIComponent(latestReq.addressNote || c.address || '')}')" class="bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 px-3 py-1.5 rounded-lg text-xs font-medium transition">
                        <i class="fa-solid fa-map-location-dot mr-1"></i> แผนที่บ้าน
                   </button>`
                : `<button onclick="openBorrowerMap('${escapeHTML(c.username)}', 12.5285, 99.8980, '${encodeURIComponent(c.address || 'ต.ทับใต้ อ.หัวหิน จ.ประจวบคีรีขันธ์')}')" class="bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 px-3 py-1.5 rounded-lg text-xs font-medium transition">
                        <i class="fa-solid fa-map-location-dot mr-1"></i> แผนที่บ้าน
                   </button>`;

            const badgeInfo = overdueCount > 0
                ? `<span class="ml-1.5 text-[11px] status-red px-2 py-0.5 rounded-full font-semibold">เกินกำหนด ${overdueCount}</span>`
                : (activeCount > 0 ? `<span class="ml-1.5 text-[11px] status-yellow px-2 py-0.5 rounded-full font-medium">กำลังยืม ${activeCount}</span>` : '');

            return `
                <tr class="hover:bg-slate-50">
                    <td class="p-4 font-semibold text-slate-800">${escapeHTML(c.fullname)} ${badgeInfo}</td>
                    <td class="p-4 font-mono text-slate-700">${escapeHTML(c.idCard || '-')}</td>
                    <td class="p-4 font-mono text-teal-700">${escapeHTML(c.username)}</td>
                    <td class="p-4 text-slate-600 max-w-xs text-xs">${escapeHTML(c.address || '-')}</td>
                    <td class="p-4 text-center">
                        <div class="flex flex-wrap justify-center gap-1.5">
                            ${mapBtn}
                            <button onclick="openPrintSlip('${escapeHTML(c.username)}')" class="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg text-xs font-medium shadow transition">
                                <i class="fa-solid fa-print mr-1"></i> พิมพ์ใบขอยืม
                            </button>
                            <button onclick="openEditBorrowerModal('${escapeHTML(c.username)}')" class="bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 px-2.5 py-1.5 rounded-lg text-xs font-medium transition" title="แก้ไขข้อมูลผู้ยืม">
                                <i class="fa-solid fa-pen-to-square"></i>
                            </button>
                            <button onclick="deleteUserAccount('${escapeHTML(c.username)}', 'citizen')" class="bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 px-2.5 py-1.5 rounded-lg text-xs font-medium transition" title="ลบผู้ยืม">
                                <i class="fa-solid fa-trash-can"></i>
                            </button>
                        </div>
                    </td>
                </tr>
            `;
        }).join('');
}

function refreshStaffDirectory() {
    users = loadJSONFromStorage(STORAGE_KEYS.USERS, LEGACY_KEYS.USERS, users);
    requests = loadJSONFromStorage(STORAGE_KEYS.REQUESTS, LEGACY_KEYS.REQUESTS, requests);
    renderStaffUsersTable();
    Swal.fire({
        title: 'รีเฟรชข้อมูลบุคลากรแล้ว',
        icon: 'success',
        timer: 900,
        showConfirmButton: false
    });
}

function renderStaffUsersTable() {
    const searchEl = document.getElementById('staffUserSearchInput');
    const query = (searchEl ? searchEl.value : '').trim().toLowerCase();

    const staffList = users.filter(u => u.role === 'staff').filter(s => {
        if (!query) return true;
        const haystack = `${s.fullname || ''} ${s.username || ''} ${s.position || ''} ${s.phone || ''}`.toLowerCase();
        return haystack.includes(query);
    });

    const staffGrid = document.getElementById('adminStaffGrid');
    if (!staffGrid) return;

    if (staffList.length === 0) {
        staffGrid.innerHTML = `
            <div class="col-span-full bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-400">
                <i class="fa-solid fa-user-slash text-3xl mb-2 text-slate-300"></i>
                <p class="font-medium text-slate-600">ไม่พบรายชื่อเจ้าหน้าที่ตามคำค้นหา</p>
            </div>
        `;
        return;
    }

    staffGrid.innerHTML = staffList.map(s => {
        const isMe = currentUser && currentUser.username === s.username;
        const handledCount = requests.filter(r =>
            r.approvedByUsername === s.username || (!r.approvedByUsername && r.approvedBy === s.fullname)
        ).length;
        const positionLabel = s.position || 'เจ้าหน้าที่สาธารณสุข (Staff)';
        const isAdminRole = s.staffRole === 'admin' || positionLabel.includes('ผู้ดูแลระบบ') || positionLabel.toLowerCase().includes('admin');
        const badgeStyle = isAdminRole
            ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
            : 'bg-teal-50 text-teal-700 border border-teal-200';
        const iconBoxStyle = isAdminRole
            ? 'bg-indigo-50 border border-indigo-100 text-indigo-600'
            : 'bg-teal-50 border border-teal-100 text-teal-600';
        const iconClass = isAdminRole ? 'fa-shield-halved' : 'fa-award';
        const registeredDate = formatThaiShortDate(s.createdAt);

        const topBarStyle = isAdminRole
            ? 'from-indigo-500 via-violet-500 to-fuchsia-500'
            : 'from-teal-400 via-emerald-500 to-cyan-500';

        return `
            <div class="bg-white/95 backdrop-blur-sm rounded-3xl border border-white shadow-[0_10px_28px_-12px_rgba(13,148,136,0.16)] hover:shadow-[0_20px_40px_-14px_rgba(13,148,136,0.25)] hover:-translate-y-1 transition-all duration-300 overflow-hidden flex flex-col justify-between">
                <div>
                    <div class="h-1 bg-gradient-to-r ${topBarStyle}"></div>
                    <div class="p-5 pb-0">
                        <div class="flex justify-between items-start gap-3">
                            <div class="min-w-0">
                                <span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${badgeStyle}">
                                    ${escapeHTML(positionLabel)}
                                </span>
                                <h4 class="text-base sm:text-lg font-bold text-slate-800 mt-2 leading-snug">
                                    ${escapeHTML(s.fullname)}
                                </h4>
                                <div class="text-xs text-slate-400 mt-0.5 flex items-center gap-1.5">
                                    <span>@ ${escapeHTML(s.username)}</span>
                                    ${isMe ? '<span class="bg-teal-100 text-teal-700 px-2 py-0.5 rounded-full text-[10px] font-semibold">คุณ</span>' : ''}
                                </div>
                            </div>
                            <div class="w-11 h-11 rounded-2xl ${iconBoxStyle} flex items-center justify-center shrink-0 shadow-xs">
                                <i class="fa-solid ${iconClass} text-base"></i>
                            </div>
                        </div>

                        <div class="mt-4 space-y-2 text-xs text-slate-600">
                            <div class="flex items-center gap-2">
                                <i class="fa-solid fa-briefcase-medical text-teal-600 w-4 text-center"></i>
                                <span class="truncate">${escapeHTML(positionLabel)}</span>
                            </div>
                            <div class="flex items-center gap-2">
                                <i class="fa-regular fa-calendar text-slate-400 w-4 text-center"></i>
                                <span>ลงทะเบียน: ${escapeHTML(registeredDate)}</span>
                            </div>
                        </div>
                    </div>
                </div>

                <div class="p-5 pt-3 mt-4 border-t border-slate-100 space-y-3">
                    <div class="flex items-center justify-between text-xs">
                        <span class="text-slate-500">บันทึกรายการยืม-คืน:</span>
                        <span class="bg-teal-50 text-teal-700 border border-teal-200 px-2.5 py-0.5 rounded-full font-semibold tabular-nums">
                            ${handledCount} รายการ
                        </span>
                    </div>

                    <div class="flex items-center gap-2">
                        <button onclick="openEditStaffModal('${escapeHTML(s.username)}')" class="flex-grow bg-slate-100 hover:bg-slate-200 text-slate-700 py-2 px-3 rounded-xl text-xs font-semibold transition flex items-center justify-center gap-1.5">
                            <i class="fa-solid fa-pen"></i>
                            <span>แก้ไข</span>
                        </button>
                        ${!isMe ? `
                        <button onclick="deleteUserAccount('${escapeHTML(s.username)}', 'staff')" class="bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 py-2 px-3.5 rounded-xl text-xs font-semibold transition flex items-center justify-center gap-1.5 shrink-0">
                            <i class="fa-solid fa-trash-can"></i>
                            <span>ลบ</span>
                        </button>` : ''}
                    </div>
                </div>
            </div>
        `;
    }).join('');
}

// ==================== กราฟและรายงานสรุปสถิติ ====================
function renderAnalyticsPanel() {
    const catContainer = document.getElementById('analyticsCategoryBars');
    const reqContainer = document.getElementById('analyticsRequestSummary');
    if (!catContainer || !reqContainer) return;

    const categoryMap = new Map();
    equipments.forEach(eq => {
        const cat = eq.category || 'อื่นๆ';
        if (!categoryMap.has(cat)) {
            categoryMap.set(cat, { total: 0, available: 0, borrowed: 0, maintenance: 0 });
        }
        const entry = categoryMap.get(cat);
        entry.total++;
        if (eq.status === 'available') entry.available++;
        else if (eq.status === 'borrowed') entry.borrowed++;
        else entry.maintenance++;
    });

    if (categoryMap.size === 0) {
        catContainer.innerHTML = '<p class="text-sm text-slate-400">ยังไม่มีข้อมูลอุปกรณ์</p>';
    } else {
        catContainer.innerHTML = Array.from(categoryMap.entries()).map(([cat, counts]) => {
            const availPct = Math.round((counts.available / counts.total) * 100);
            const borPct = Math.round((counts.borrowed / counts.total) * 100);
            const maintPct = Math.max(0, 100 - availPct - borPct);
            return `
                <div class="space-y-1.5">
                    <div class="flex justify-between text-xs sm:text-sm">
                        <span class="font-semibold text-slate-700">${escapeHTML(cat)}</span>
                        <span class="text-slate-500">ทั้งหมด ${counts.total} (ว่าง ${counts.available} / ยืม ${counts.borrowed} / ซ่อม ${counts.maintenance})</span>
                    </div>
                    <div class="w-full h-3.5 bg-slate-100 rounded-full overflow-hidden flex">
                        <div class="bg-emerald-500 h-full transition-all" style="width: ${availPct}%" title="พร้อมใช้งาน ${counts.available}"></div>
                        <div class="bg-amber-400 h-full transition-all" style="width: ${borPct}%" title="กำลังยืม ${counts.borrowed}"></div>
                        <div class="bg-rose-500 h-full transition-all" style="width: ${maintPct}%" title="ชำรุด/ซ่อมบำรุง ${counts.maintenance}"></div>
                    </div>
                </div>
            `;
        }).join('');
    }

    const totalReqs = requests.length;
    const pendingCnt = requests.filter(r => r.status === 'pending').length;
    const activeNormalCnt = requests.filter(r => r.status === 'approved' && !isRequestOverdue(r)).length;
    const overdueCnt = requests.filter(r => isRequestOverdue(r)).length;
    const returnedCnt = requests.filter(r => r.status === 'returned').length;
    const rejectedCnt = requests.filter(r => r.status === 'rejected' || r.status === 'cancelled').length;

    const rows = [
        { label: 'รออนุมัติ', count: pendingCnt, color: 'bg-blue-500', text: 'text-blue-700' },
        { label: 'กำลังยืม (ปกติ)', count: activeNormalCnt, color: 'bg-amber-400', text: 'text-amber-700' },
        { label: 'เกินกำหนดคืน', count: overdueCnt, color: 'bg-rose-600', text: 'text-rose-700' },
        { label: 'ส่งคืนเรียบร้อยแล้ว', count: returnedCnt, color: 'bg-emerald-500', text: 'text-emerald-700' },
        { label: 'ไม่อนุมัติ / ยกเลิก', count: rejectedCnt, color: 'bg-slate-400', text: 'text-slate-600' }
    ];

    reqContainer.innerHTML = rows.map(item => {
        const pct = totalReqs > 0 ? Math.round((item.count / totalReqs) * 100) : 0;
        return `
            <div class="flex items-center justify-between gap-3">
                <div class="flex items-center gap-2 min-w-[140px]">
                    <span class="w-3 h-3 rounded-full ${item.color} shrink-0"></span>
                    <span class="text-xs sm:text-sm text-slate-700 font-medium">${item.label}</span>
                </div>
                <div class="flex-grow bg-slate-100 h-2.5 rounded-full overflow-hidden">
                    <div class="${item.color} h-full rounded-full" style="width: ${pct}%"></div>
                </div>
                <div class="text-xs sm:text-sm font-bold ${item.text} min-w-[60px] text-right">${item.count} (${pct}%)</div>
            </div>
        `;
    }).join('');
}

// ==================== อนุมัติ / ไม่อนุมัติ / รับคืน ====================
function approveRequest(reqId) {
    const req = requests.find(r => r.id === reqId);
    if (!req) return;

    const eq = equipments.find(e => e.id === req.equipId);
    if (eq && eq.status !== 'available') {
        const activeHolder = requests.find(r => r.equipId === eq.id && r.status === 'approved' && r.id !== req.id);
        if (eq.status === 'maintenance' || activeHolder) {
            const holderDetail = activeHolder ? ` (กำลังถูกยืมโดย ${activeHolder.fullname})` : '';
            Swal.fire('ไม่สามารถอนุมัติได้', `อุปกรณ์ ${eq.code} มีสถานะ "${equipmentStatusLabel(eq.status)}"${holderDetail} อยู่แล้ว`, 'error');
            return;
        }
    }

    req.status = 'approved';
    req.approvedAt = new Date().toISOString();
    req.approvedBy = currentUser ? currentUser.fullname : 'เจ้าหน้าที่';
    req.approvedByUsername = currentUser ? currentUser.username : '';
    if (eq) eq.status = 'borrowed';

    saveData();
    renderStaffView();
    if (typeof dispatchLineEventNotification === 'function') {
        dispatchLineEventNotification('approve', req);
    }
    Swal.fire('อนุมัติสำเร็จ!', 'สถานะอุปกรณ์ถูกเปลี่ยนเป็น "กำลังยืมอยู่ (สีเหลือง)" เรียบร้อยแล้ว', 'success');
}

function rejectRequest(reqId) {
    const req = requests.find(r => r.id === reqId);
    if (!req || req.status !== 'pending') return;

    Swal.fire({
        title: 'ไม่อนุมัติคำขอยืม',
        input: 'text',
        inputLabel: `ระบุเหตุผลที่ไม่อนุมัติให้ ${req.fullname}`,
        inputPlaceholder: 'เช่น เอกสารไม่ชัดเจน / อยู่นอกพื้นที่ให้บริการ / อุปกรณ์ไม่ตรงกับอาการ',
        showCancelButton: true,
        confirmButtonColor: '#ef4444',
        confirmButtonText: 'ยืนยันไม่อนุมัติ',
        cancelButtonText: 'ยกเลิก',
        inputValidator: (value) => {
            if (!value || !value.trim()) {
                return 'กรุณาระบุเหตุผลประกอบการไม่อนุมัติ';
            }
        }
    }).then((result) => {
        if (result.isConfirmed) {
            req.status = 'rejected';
            req.rejectReason = result.value.trim();
            saveData();
            renderStaffView();
            Swal.fire('บันทึกแล้ว', 'ปฏิเสธคำขอยืมเรียบร้อยแล้ว', 'info');
        }
    });
}

function returnEquipment(reqId) {
    const req = requests.find(r => r.id === reqId);
    if (!req) return;

    Swal.fire({
        title: 'ตรวจสอบสภาพอุปกรณ์เมื่อรับคืน',
        text: `${req.equipName} (${req.equipCode}) จาก ${req.fullname}`,
        icon: 'question',
        showDenyButton: true,
        showCancelButton: true,
        confirmButtonColor: '#0d9488',
        denyButtonColor: '#e11d48',
        confirmButtonText: 'สภาพปกติ (พร้อมให้ยืมต่อ)',
        denyButtonText: 'พบชำรุด (ส่งซ่อมบำรุง)',
        cancelButtonText: 'ยกเลิก'
    }).then((result) => {
        if (!result.isConfirmed && !result.isDenied) return;

        const isDamaged = result.isDenied;
        req.status = 'returned';
        req.returnedAt = getTodayISO();
        req.returnCondition = isDamaged ? 'maintenance' : 'good';

        const eq = equipments.find(e => e.id === req.equipId);
        if (eq) {
            eq.status = isDamaged ? 'maintenance' : 'available';
            if (isDamaged) {
                eq.note = `ชำรุดหลังรับคืนจาก ${req.fullname} (${getTodayISO()})`;
                if (typeof recordAutoMaintenanceOnReturn === 'function') {
                    recordAutoMaintenanceOnReturn(req, eq, eq.note);
                }
            }
        }

        saveData();
        renderStaffView();
        if (typeof dispatchLineEventNotification === 'function') {
            dispatchLineEventNotification('return', req, { isDamaged });
        }
        Swal.fire(
            'รับคืนอุปกรณ์เรียบร้อย!',
            isDamaged
                ? 'สถานะอุปกรณ์ถูกเปลี่ยนเป็น "ชำรุด / ซ่อมบำรุง (สีแดง)"'
                : 'สถานะอุปกรณ์กลับเป็น "พร้อมใช้งาน (สีเขียว)" แล้ว',
            'success'
        );
    });
}

// ==================== จัดการอุปกรณ์ (เพิ่ม / แก้ไข / เปลี่ยนสถานะ / ลบ) ====================
function changeEquipmentStatus(equipId, newStatus) {
    const eq = equipments.find(e => e.id === equipId);
    if (!eq) return;
    eq.status = newStatus;
    saveData();
    renderStaffView();
}

function deleteEquipment(equipId) {
    const eq = equipments.find(e => e.id === equipId);
    if (!eq) return;

    const isBorrowed = eq.status === 'borrowed' || hasApprovedRequestForEquipment(equipId);
    Swal.fire({
        title: 'ยืนยันการลบอุปกรณ์?',
        text: isBorrowed
            ? 'คำเตือน: อุปกรณ์นี้กำลังถูกยืมอยู่ คุณแน่ใจหรือไม่ว่าต้องการลบออกจากคลังถาวร?'
            : `ข้อมูลอุปกรณ์ ${eq.code} (${eq.name}) จะถูกลบออกจากคลังถาวร`,
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#ef4444',
        confirmButtonText: 'ลบรายการ',
        cancelButtonText: 'ยกเลิก'
    }).then((result) => {
        if (result.isConfirmed) {
            equipments = equipments.filter(e => e.id !== equipId);
            saveData();
            renderStaffView();
            Swal.fire('ลบสำเร็จ!', 'ลบอุปกรณ์ออกจากระบบแล้ว', 'success');
        }
    });
}

function previewNewEquipmentImage(event) {
    const file = event.target.files[0];
    if (!file) {
        equipModalImageBase64 = '';
        return;
    }
    const reader = new FileReader();
    reader.onload = function (e) {
        const img = new Image();
        img.onload = function () {
            const maxWidth = 800;
            let width = img.width;
            let height = img.height;
            if (width > maxWidth) {
                height = Math.round((height * maxWidth) / width);
                width = maxWidth;
            }
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, width, height);
            equipModalImageBase64 = canvas.toDataURL('image/jpeg', 0.8);
            equipModalImageCleared = false;
            document.getElementById('newEquipImgPreview').src = equipModalImageBase64;
            document.getElementById('newEquipImgPreviewBox').classList.remove('hidden');
        };
        img.onerror = function () {
            equipModalImageBase64 = e.target.result;
            equipModalImageCleared = false;
            document.getElementById('newEquipImgPreview').src = equipModalImageBase64;
            document.getElementById('newEquipImgPreviewBox').classList.remove('hidden');
        };
        img.src = e.target.result;
    };
    reader.readAsDataURL(file);
}

function clearEquipmentModalImage() {
    equipModalImageBase64 = '';
    equipModalImageCleared = true;
    document.getElementById('newEquipImageFile').value = '';
    document.getElementById('newEquipImgPreview').src = '';
    document.getElementById('newEquipImgPreviewBox').classList.add('hidden');
}

function openAddEquipmentModal() {
    equipModalMode = 'add';
    editingEquipId = null;
    equipModalImageBase64 = '';
    equipModalImageCleared = false;

    document.getElementById('equipModalTitle').innerText = 'เพิ่มอุปกรณ์ทางการแพทย์ใหม่';
    document.getElementById('equipForm').reset();
    document.getElementById('newEquipStatus').value = 'available';
    document.getElementById('newEquipImgPreviewBox').classList.add('hidden');

    const modal = document.getElementById('addEquipModal');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
}

async function openEditEquipmentModal(equipId) {
    const eq = equipments.find(e => e.id === equipId);
    if (!eq) return;

    equipModalMode = 'edit';
    editingEquipId = eq.id;
    equipModalImageBase64 = '';
    equipModalImageCleared = false;

    document.getElementById('equipModalTitle').innerText = `แก้ไขข้อมูลอุปกรณ์ (${eq.code})`;
    document.getElementById('newEquipCategory').value = eq.category || 'อื่นๆ';
    document.getElementById('newEquipName').value = eq.name || '';
    document.getElementById('newEquipCode').value = eq.code || '';
    document.getElementById('newEquipStatus').value = eq.status || 'available';
    document.getElementById('newEquipNote').value = eq.note || '';
    document.getElementById('newEquipImageFile').value = '';

    const currentImg = eq.image ? await resolveDocSourceAsync(eq.image) : getEquipmentImage(eq);
    if (currentImg && !currentImg.startsWith('data:image/svg+xml')) {
        document.getElementById('newEquipImgPreview').src = currentImg;
        document.getElementById('newEquipImgPreviewBox').classList.remove('hidden');
    } else {
        document.getElementById('newEquipImgPreviewBox').classList.add('hidden');
    }

    const modal = document.getElementById('addEquipModal');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
}

function closeAddEquipmentModal() {
    document.getElementById('addEquipModal').classList.add('hidden');
    document.getElementById('addEquipModal').classList.remove('flex');
}

async function handleSaveEquipment(e) {
    e.preventDefault();
    const category = document.getElementById('newEquipCategory').value;
    const name = document.getElementById('newEquipName').value.trim();
    const code = document.getElementById('newEquipCode').value.trim();
    const status = document.getElementById('newEquipStatus').value;
    const note = document.getElementById('newEquipNote').value.trim();

    if (!name || !code) {
        Swal.fire('กรอกข้อมูลไม่ครบ', 'กรุณาระบุชื่อและรหัสครุภัณฑ์', 'warning');
        return;
    }

    const duplicateCode = equipments.some(eq => eq.code.toLowerCase() === code.toLowerCase() && eq.id !== editingEquipId);
    if (duplicateCode) {
        Swal.fire('รหัสครุภัณฑ์ซ้ำ', `รหัส ${code} มีอยู่ในคลังแล้ว กรุณาใช้รหัสอื่น`, 'error');
        return;
    }

    const defaultCategoryImg = getDefaultCategoryImage({ category, name });

    if (equipModalMode === 'add') {
        const newId = Date.now();
        let imgRef = defaultCategoryImg;
        if (equipModalImageBase64) {
            imgRef = await saveMediaToIDB(`equip_${newId}`, equipModalImageBase64);
        }

        equipments.push({
            id: newId,
            code,
            name,
            category,
            status,
            note,
            image: imgRef
        });
        saveData();
        closeAddEquipmentModal();
        renderStaffView();
        Swal.fire('เพิ่มอุปกรณ์สำเร็จ!', 'บันทึกข้อมูลอุปกรณ์ใหม่ลงในคลังแล้ว', 'success');
    } else {
        const eq = equipments.find(item => item.id === editingEquipId);
        if (!eq) return;

        eq.category = category;
        eq.name = name;
        eq.code = code;
        eq.status = status;
        eq.note = note;

        if (equipModalImageBase64) {
            eq.image = await saveMediaToIDB(`equip_${eq.id}`, equipModalImageBase64);
        } else if (equipModalImageCleared) {
            eq.image = defaultCategoryImg;
        }

        // ซิงค์ชื่อและรหัสในคำขอยืมที่เกี่ยวข้อง
        requests.forEach(r => {
            if (r.equipId === eq.id) {
                r.equipCode = eq.code;
                r.equipName = eq.name;
            }
        });

        saveData();
        closeAddEquipmentModal();
        renderStaffView();
        Swal.fire('แก้ไขสำเร็จ!', 'อัปเดตข้อมูลอุปกรณ์เรียบร้อยแล้ว', 'success');
    }
}

// ==================== จัดการผู้ยืมและเจ้าหน้าที่ (เพิ่ม / แก้ไข / ลบ) ====================
function openEditBorrowerModal(username) {
    const user = users.find(u => u.username === username && u.role === 'citizen');
    if (!user) return;

    document.getElementById('editBorrowerUsername').value = user.username;
    document.getElementById('editBorrowerFullname').value = user.fullname || '';
    document.getElementById('editBorrowerIdCard').value = user.idCard || '';
    document.getElementById('editBorrowerAddress').value = user.address || '';
    document.getElementById('editBorrowerNewPassword').value = '';

    const modal = document.getElementById('editBorrowerModal');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
}

function closeEditBorrowerModal() {
    document.getElementById('editBorrowerModal').classList.add('hidden');
    document.getElementById('editBorrowerModal').classList.remove('flex');
}

async function handleSaveBorrower(e) {
    e.preventDefault();
    const username = document.getElementById('editBorrowerUsername').value;
    const fullname = document.getElementById('editBorrowerFullname').value.trim();
    const idCard = document.getElementById('editBorrowerIdCard').value.trim();
    const address = document.getElementById('editBorrowerAddress').value.trim();
    const newPwd = document.getElementById('editBorrowerNewPassword').value;

    if (!fullname || !address) {
        Swal.fire('กรอกข้อมูลไม่ครบ', 'กรุณากรอกชื่อและที่อยู่ให้ครบถ้วน', 'warning');
        return;
    }
    if (!/^\d{13}$/.test(idCard)) {
        Swal.fire('เลขบัตรประชาชนไม่ถูกต้อง', 'กรุณากรอกเลขบัตรประชาชน 13 หลัก', 'error');
        return;
    }
    if (newPwd && newPwd.length < 6) {
        Swal.fire('รหัสผ่านสั้นเกินไป', 'หากตั้งรหัสผ่านใหม่ ต้องมีอย่างน้อย 6 ตัวอักษร', 'error');
        return;
    }

    const user = users.find(u => u.username === username && u.role === 'citizen');
    if (!user) return;
    user.fullname = fullname;
    user.idCard = idCard;
    user.address = address;
    if (newPwd) user.password = await hashPassword(newPwd);

    requests.forEach(r => {
        if (r.username === username) r.fullname = fullname;
    });

    saveData();
    closeEditBorrowerModal();
    renderStaffView();
    Swal.fire('บันทึกสำเร็จ!', 'แก้ไขข้อมูลผู้ยืมเรียบร้อยแล้ว', 'success');
}

function deleteUserAccount(username, role) {
    if (role === 'staff' && currentUser && currentUser.username === username) {
        Swal.fire('ไม่สามารถลบได้', 'ไม่สามารถลบบัญชีเจ้าหน้าที่ที่กำลังใช้งานอยู่ได้', 'warning');
        return;
    }

    const activeBorrow = requests.some(r => r.username === username && r.status === 'approved');
    if (activeBorrow) {
        Swal.fire('มีอุปกรณ์ค้างส่งคืน', 'ผู้ใช้งานนี้ยังมีรายการที่กำลังยืมอุปกรณ์อยู่ กรุณารับคืนอุปกรณ์ให้เรียบร้อยก่อนลบบัญชี', 'error');
        return;
    }

    const target = users.find(u => u.username === username && u.role === role);
    if (!target) return;

    Swal.fire({
        title: `ยืนยันการลบ${role === 'staff' ? 'เจ้าหน้าที่' : 'ผู้ยืม'}?`,
        text: `ต้องการลบบัญชี "${target.fullname}" (${target.username}) ออกจากระบบใช่หรือไม่`,
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#ef4444',
        confirmButtonText: 'ยืนยันการลบ',
        cancelButtonText: 'ยกเลิก'
    }).then((result) => {
        if (result.isConfirmed) {
            users = users.filter(u => !(u.username === username && u.role === role));
            saveData();
            renderStaffView();
            Swal.fire('ลบสำเร็จ!', 'ลบบัญชีผู้ใช้งานออกจากระบบแล้ว', 'success');
        }
    });
}

let staffModalMode = 'add';
let editingStaffUsername = '';

function openAddStaffModal() {
    staffModalMode = 'add';
    editingStaffUsername = '';
    document.getElementById('staffModalTitle').innerText = 'เพิ่มรายชื่อเจ้าหน้าที่อนามัย';
    document.getElementById('staffForm').reset();
    document.getElementById('newStaffPosition').value = 'เจ้าหน้าที่สาธารณสุข (Staff)';
    document.getElementById('newStaffUsername').readOnly = false;
    document.getElementById('newStaffUsername').classList.remove('bg-slate-100', 'cursor-not-allowed');
    document.getElementById('newStaffPassword').type = 'password';
    document.getElementById('newStaffPassword').required = true;
    document.getElementById('newStaffPwdHint').innerText = '(กำหนดรหัสผ่านได้ตามต้องการ)';

    const modal = document.getElementById('addStaffModal');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
}

function openEditStaffModal(username) {
    const s = users.find(u => u.username === username && u.role === 'staff');
    if (!s) return;

    staffModalMode = 'edit';
    editingStaffUsername = s.username;
    document.getElementById('staffModalTitle').innerText = `แก้ไขข้อมูลเจ้าหน้าที่ (${s.username})`;
    document.getElementById('newStaffName').value = s.fullname || '';
    document.getElementById('newStaffPosition').value = s.position || '';
    document.getElementById('newStaffUsername').value = s.username;
    document.getElementById('newStaffUsername').readOnly = true;
    document.getElementById('newStaffUsername').classList.add('bg-slate-100', 'cursor-not-allowed');
    document.getElementById('newStaffPhone').value = s.phone || '';
    document.getElementById('newStaffPassword').type = 'password';
    document.getElementById('newStaffPassword').value = '';
    document.getElementById('newStaffPassword').required = false;
    document.getElementById('newStaffPwdHint').innerText = '(เว้นว่างไว้หากไม่ต้องการเปลี่ยนรหัสผ่าน)';

    const modal = document.getElementById('addStaffModal');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
}

function closeAddStaffModal() {
    document.getElementById('addStaffModal').classList.add('hidden');
    document.getElementById('addStaffModal').classList.remove('flex');
}

async function handleSaveStaff(e) {
    e.preventDefault();
    const fullname = document.getElementById('newStaffName').value.trim();
    const position = document.getElementById('newStaffPosition').value.trim();
    const username = document.getElementById('newStaffUsername').value.trim();
    const phone = document.getElementById('newStaffPhone').value.trim();
    const password = document.getElementById('newStaffPassword').value;

    if (!/^\d{9,10}$/.test(phone)) {
        Swal.fire('เบอร์โทรไม่ถูกต้อง', 'กรุณากรอกเบอร์โทรศัพท์ 9-10 หลัก', 'error');
        return;
    }

    const derivedStaffRole = (position.includes('ผู้ดูแลระบบ') || position.toLowerCase().includes('admin')) ? 'admin' : 'staff';

    if (staffModalMode === 'add') {
        if (users.some(u => u.username === username)) {
            Swal.fire('ชื่อผู้ใช้ซ้ำ', 'ชื่อผู้ใช้นี้มีอยู่ในระบบแล้ว', 'error');
            return;
        }
        if (!password) {
            Swal.fire('กรุณากำหนดรหัสผ่าน', 'กรุณากรอกรหัสผ่านสำหรับเข้าสู่ระบบ', 'warning');
            return;
        }
        const hashedStaffPwd = await hashPassword(password);
        users.push({
            username,
            password: hashedStaffPwd,
            fullname,
            position,
            staffRole: derivedStaffRole,
            phone,
            idCard: '0000000000000',
            address: 'รพ.สต. ทับใต้ ต.ทับใต้ อ.หัวหิน จ.ประจวบคีรีขันธ์',
            role: 'staff',
            createdAt: new Date().toISOString()
        });
        saveData();
        closeAddStaffModal();
        renderStaffView();
        Swal.fire('เพิ่มเจ้าหน้าที่สำเร็จ!', `บัญชี "${username}" สามารถใช้รหัสผ่านที่กำหนดเข้าสู่ระบบได้ทันที`, 'success');
    } else {
        const s = users.find(u => u.username === editingStaffUsername && u.role === 'staff');
        if (!s) return;

        s.fullname = fullname;
        s.position = position;
        s.staffRole = derivedStaffRole;
        s.phone = phone;
        const passwordChanged = password !== '';
        if (passwordChanged) {
            s.password = await hashPassword(password);
        }

        if (currentUser && currentUser.username === s.username && currentUser.role === 'staff') {
            currentUser = s;
        }

        saveData();
        closeAddStaffModal();
        initApp();
        Swal.fire(
            'บันทึกสำเร็จ!',
            passwordChanged
                ? `อัปเดตข้อมูลและรหัสผ่านใหม่ของ "${s.username}" เรียบร้อยแล้ว สามารถใช้รหัสผ่านใหม่เข้าสู่ระบบได้ทันที`
                : 'แก้ไขข้อมูลเจ้าหน้าที่เรียบร้อยแล้ว',
            'success'
        );
    }
}

// ==================== ตรวจสอบเอกสาร & พิกัด GPS ====================
async function setInspectDocumentImage(rawImg, isRealUpload) {
    const imgEl = document.getElementById('inspectDocImg');
    const captionEl = document.getElementById('inspectDocCaption');
    const resolved = await resolveDocSourceAsync(rawImg);

    imgEl.onerror = function () {
        this.onerror = null;
        this.src = FALLBACK_DOC_IMG;
        if (captionEl) {
            captionEl.innerText = 'ไม่สามารถแสดงไฟล์รูปต้นฉบับได้ แสดงภาพสำรองแทน';
        }
    };
    imgEl.src = resolved;

    if (captionEl) {
        if (resolved.startsWith('data:image/jpeg') || resolved.startsWith('data:image/png')) {
            captionEl.innerText = 'รูปหลักฐานที่ผู้ยืมแนบมาในระบบ';
        } else {
            captionEl.innerText = isRealUpload ? 'แนบเอกสารแล้ว' : 'ภาพตัวอย่างเริ่มต้น (ยังไม่ได้แนบรูปจริงในรายการนี้)';
        }
    }
}

function setAdminMapLayer(mode) {
    if (!adminMap) return;
    const btnStreet = document.getElementById('adminBtnStreet');
    const btnSat = document.getElementById('adminBtnSatellite');

    if (mode === 'satellite') {
        if (adminMap.hasLayer(adminStreetLayer)) adminMap.removeLayer(adminStreetLayer);
        if (!adminMap.hasLayer(adminSatLayer)) adminMap.addLayer(adminSatLayer);
        btnSat.className = "layer-btn-active border px-2 py-0.5 rounded text-xs font-medium";
        btnStreet.className = "layer-btn-inactive border px-2 py-0.5 rounded text-xs font-medium";
    } else {
        if (adminMap.hasLayer(adminSatLayer)) adminMap.removeLayer(adminSatLayer);
        if (!adminMap.hasLayer(adminStreetLayer)) adminMap.addLayer(adminStreetLayer);
        btnStreet.className = "layer-btn-active border px-2 py-0.5 rounded text-xs font-medium";
        btnSat.className = "layer-btn-inactive border px-2 py-0.5 rounded text-xs font-medium";
    }
}

function showAdminMapModal(lat, lng) {
    const modal = document.getElementById('inspectModal');
    modal.classList.remove('hidden');
    modal.classList.add('flex');

    setTimeout(() => {
        if (!adminMap) {
            adminStreetLayer = createStreetTileLayer();
            adminSatLayer = createSatelliteTileLayer();

            adminMap = L.map('adminMap', {
                center: [lat, lng],
                zoom: 15,
                layers: [adminStreetLayer]
            });
            adminMarker = L.marker([lat, lng]).addTo(adminMap);
        } else {
            adminMap.invalidateSize();
            adminMap.setView([lat, lng], 15);
            adminMarker.setLatLng([lat, lng]);
        }
    }, 200);
}

function openBorrowerMap(username, lat, lng, encodedAddr) {
    const addr = decodeURIComponent(encodedAddr || '');
    const userReqs = requests.filter(r => r.username === username);
    const latestReq = userReqs[0];
    const rawDoc = (latestReq && latestReq.docImg) || SAMPLE_DOC_IMG;

    setInspectDocumentImage(rawDoc, Boolean(latestReq));
    document.getElementById('inspectAddress').innerText = addr;
    document.getElementById('inspectSymptomNote').innerText = (latestReq && latestReq.symptomNote) ? latestReq.symptomNote : '-';
    document.getElementById('inspectCoords').innerText = `${Number(lat).toFixed(6)}, ${Number(lng).toFixed(6)}`;
    document.getElementById('googleMapsLink').href = `https://www.google.com/maps?q=${lat},${lng}`;

    showAdminMapModal(lat, lng);
}

function inspectRequest(reqId) {
    const req = requests.find(r => r.id === reqId);
    if (!req) return;

    setInspectDocumentImage(req.docImg, true);
    document.getElementById('inspectAddress').innerText = req.addressNote;
    document.getElementById('inspectSymptomNote').innerText = req.symptomNote || '-';
    document.getElementById('inspectCoords').innerText = `${Number(req.lat).toFixed(6)}, ${Number(req.lng).toFixed(6)}`;
    document.getElementById('googleMapsLink').href = `https://www.google.com/maps?q=${req.lat},${req.lng}`;

    showAdminMapModal(req.lat, req.lng);
}

function closeInspectModal() {
    document.getElementById('inspectModal').classList.add('hidden');
    document.getElementById('inspectModal').classList.remove('flex');
}

// ==================== พิมพ์ใบขอยืม & ส่งออกข้อมูล ====================
function openPrintRequestSlip(reqId) {
    const req = requests.find(r => r.id === reqId);
    if (!req) return;
    const user = users.find(u => u.username === req.username) || {};

    document.getElementById('printModalTitle').innerHTML = `<i class="fa-solid fa-print mr-2"></i>ใบขอยืมอุปกรณ์ทางการแพทย์`;
    document.getElementById('slipDocHeading').innerText = `ใบขอยืมอุปกรณ์ทางการแพทย์`;
    document.getElementById('slipDocNo').innerText = `REQ-${req.id}`;
    document.getElementById('slipFullname').innerText = req.fullname;
    document.getElementById('slipIdCard').innerText = user.idCard || '-';
    document.getElementById('slipPhone').innerText = req.username;
    document.getElementById('slipAddress').innerText = req.addressNote || user.address || '-';
    document.getElementById('slipSymptomNote').innerText = req.symptomNote || '-';
    document.getElementById('slipCoords').innerText = `${Number(req.lat).toFixed(6)}, ${Number(req.lng).toFixed(6)}`;
    document.getElementById('slipSignBorrower').innerText = req.fullname;

    document.getElementById('slipItemsBody').innerHTML = `
        <tr>
            <td class="p-2.5 font-mono">${escapeHTML(req.equipCode)}</td>
            <td class="p-2.5 font-medium">${escapeHTML(req.equipName)}</td>
            <td class="p-2.5 font-mono">${escapeHTML(req.startDate)}</td>
            <td class="p-2.5 font-mono">${escapeHTML(req.endDate)}</td>
            <td class="p-2.5 font-semibold">${escapeHTML(statusLabel(req.status))}</td>
        </tr>
    `;

    showPrintSlipModal();
}

function openPrintSlip(username) {
    const user = users.find(u => u.username === username && u.role === 'citizen');
    if (!user) return;

    const userReqs = requests.filter(r => r.username === username);
    const latestReq = userReqs[0];

    document.getElementById('printModalTitle').innerHTML = `<i class="fa-solid fa-print mr-2"></i>ใบขอยืมอุปกรณ์ทางการแพทย์ (รายบุคคล)`;
    document.getElementById('slipDocHeading').innerText = `ใบขอยืมอุปกรณ์ทางการแพทย์`;
    document.getElementById('slipDocNo').innerText = latestReq ? `REQ-${latestReq.id}` : `REQ-${Date.now()}`;
    document.getElementById('slipFullname').innerText = user.fullname;
    document.getElementById('slipIdCard').innerText = user.idCard || '-';
    document.getElementById('slipPhone').innerText = user.username;
    document.getElementById('slipAddress').innerText = latestReq ? latestReq.addressNote : (user.address || '-');

    const notes = userReqs
        .filter(r => r.symptomNote)
        .map(r => `${r.equipCode}: ${r.symptomNote}`);
    document.getElementById('slipSymptomNote').innerText = notes.length > 0 ? notes.join(' | ') : '-';
    document.getElementById('slipCoords').innerText = latestReq ? `${Number(latestReq.lat).toFixed(6)}, ${Number(latestReq.lng).toFixed(6)}` : '12.528500, 99.898000';
    document.getElementById('slipSignBorrower').innerText = user.fullname;

    const itemsBody = document.getElementById('slipItemsBody');
    if (userReqs.length > 0) {
        itemsBody.innerHTML = userReqs.map(r => `
            <tr class="border-b last:border-b-0">
                <td class="p-2.5 font-mono">${escapeHTML(r.equipCode)}</td>
                <td class="p-2.5 font-medium">${escapeHTML(r.equipName)}</td>
                <td class="p-2.5 font-mono">${escapeHTML(r.startDate)}</td>
                <td class="p-2.5 font-mono">${escapeHTML(r.endDate)}</td>
                <td class="p-2.5 font-semibold">${escapeHTML(statusLabel(r.status))}</td>
            </tr>
        `).join('');
    } else {
        itemsBody.innerHTML = `
            <tr>
                <td class="p-2.5 font-mono">-</td>
                <td class="p-2.5 font-medium">ยังไม่มีรายการยืมอุปกรณ์</td>
                <td class="p-2.5 font-mono">-</td>
                <td class="p-2.5 font-mono">-</td>
                <td class="p-2.5 font-semibold">-</td>
            </tr>
        `;
    }

    showPrintSlipModal();
}

function showPrintSlipModal() {
    const modal = document.getElementById('printSlipModal');
    const scrollBody = document.getElementById('printSlipScrollBody');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    if (scrollBody) scrollBody.scrollTop = 0;
}

function closePrintSlipModal() {
    document.getElementById('printSlipModal').classList.add('hidden');
    document.getElementById('printSlipModal').classList.remove('flex');
}

function openSheetPreviewModal() {
    const tbody = document.getElementById('spreadsheetBody');
    tbody.innerHTML = requests.length === 0
        ? `<tr><td colspan="11" class="p-6 text-center text-slate-400">ยังไม่มีข้อมูลคำขอยืม</td></tr>`
        : requests.map(r => `
            <tr class="hover:bg-emerald-50/40">
                <td class="p-2 border border-slate-200 font-mono">${escapeHTML(r.id)}</td>
                <td class="p-2 border border-slate-200">${escapeHTML(r.fullname)}</td>
                <td class="p-2 border border-slate-200 font-mono">${escapeHTML(r.username)}</td>
                <td class="p-2 border border-slate-200 font-mono">${escapeHTML(r.equipCode)}</td>
                <td class="p-2 border border-slate-200">${escapeHTML(r.equipName)}</td>
                <td class="p-2 border border-slate-200 font-mono">${escapeHTML(r.startDate)}</td>
                <td class="p-2 border border-slate-200 font-mono">${escapeHTML(r.endDate)}</td>
                <td class="p-2 border border-slate-200 font-semibold">${escapeHTML(isRequestOverdue(r) ? 'เกินกำหนดคืน' : statusLabel(r.status))}</td>
                <td class="p-2 border border-slate-200">${escapeHTML(r.symptomNote || '-')}</td>
                <td class="p-2 border border-slate-200">${escapeHTML(r.addressNote)}</td>
                <td class="p-2 border border-slate-200 font-mono">${Number(r.lat).toFixed(6)}, ${Number(r.lng).toFixed(6)}</td>
            </tr>
        `).join('');

    const modal = document.getElementById('sheetPreviewModal');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
}

function closeSheetPreviewModal() {
    document.getElementById('sheetPreviewModal').classList.add('hidden');
    document.getElementById('sheetPreviewModal').classList.remove('flex');
}

function exportAllToCSV() {
    const headers = [
        'รหัสคำขอ',
        'ชื่อ-นามสกุล ผู้ยืม',
        'เบอร์โทร',
        'รหัสอุปกรณ์',
        'ชื่ออุปกรณ์',
        'วันที่ยืม',
        'วันที่คืน',
        'สถานะ',
        'อาการป่วย/หมายเหตุ',
        'ที่อยู่',
        'ละติจูด',
        'ลองจิจูด'
    ];

    const rows = requests.map(r => [
        r.id,
        r.fullname,
        r.username,
        r.equipCode,
        r.equipName,
        r.startDate,
        r.endDate,
        isRequestOverdue(r) ? 'เกินกำหนดคืน' : statusLabel(r.status),
        r.symptomNote || '-',
        r.addressNote,
        Number(r.lat).toFixed(6),
        Number(r.lng).toFixed(6)
    ]);

    const csvContent = '\uFEFF' + [headers, ...rows]
        .map(row => row.map(cell => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
        .join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mediborrow_thaptai_${getTodayISO()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
}

function copySheetToClipboard() {
    const headers = [
        'รหัสคำขอ', 'ชื่อ-นามสกุล ผู้ยืม', 'เบอร์โทร', 'รหัสอุปกรณ์',
        'ชื่ออุปกรณ์', 'วันที่ยืม', 'วันที่คืน', 'สถานะ', 'อาการป่วย/หมายเหตุ', 'ที่อยู่', 'พิกัด GPS'
    ];
    const lines = [
        headers.join('\t'),
        ...requests.map(r => [
            r.id, r.fullname, r.username, r.equipCode,
            r.equipName, r.startDate, r.endDate, isRequestOverdue(r) ? 'เกินกำหนดคืน' : statusLabel(r.status),
            r.symptomNote || '-', r.addressNote, `${Number(r.lat).toFixed(6)}, ${Number(r.lng).toFixed(6)}`
        ].join('\t'))
    ];

    navigator.clipboard.writeText(lines.join('\n')).then(() => {
        Swal.fire('ก๊อปปี้สำเร็จ!', 'นำข้อมูลไปกด Ctrl+V วางลงใน Google Sheets หรือ Excel ได้ทันที', 'success');
    }).catch(() => {
        Swal.fire('ก๊อปปี้ไม่สำเร็จ', 'สามารถคลุมดำตารางด้านล่างแล้วกด Ctrl+C ได้โดยตรง', 'info');
    });
}

// ==================== แผนที่ตำแหน่งบ้านผู้ยืมอุปกรณ์ทั้งหมด ====================
function getEquipmentMapStyle(req) {
    const eq = equipments.find(e => e.id === req.equipId) || { category: '', name: req.equipName || '' };
    if (isHospitalBedEquipment(eq)) {
        return { key: 'bed', color: '#ef4444', label: 'เตียงผู้ป่วย', badgeStyle: 'background:#fef2f2;color:#b91c1c;border:1px solid #fecaca;' };
    }
    if (isWalkerOrCaneEquipment(eq)) {
        return { key: 'walker', color: '#9333ea', label: 'ไม้เท้า / วอล์คเกอร์', badgeStyle: 'background:#faf5ff;color:#7e22ce;border:1px solid #e9d5ff;' };
    }
    if (isOxygenEquipment(eq)) {
        return { key: 'oxygen', color: '#ec4899', label: 'ถังออกซิเจน', badgeStyle: 'background:#fdf2f8;color:#be185d;border:1px solid #fbcfe8;' };
    }
    if (isWheelchairEquipment(eq)) {
        return { key: 'wheelchair', color: '#0ea5e9', label: 'วีลแชร์ / รถเข็น', badgeStyle: 'background:#f0f9ff;color:#0369a1;border:1px solid #bae6fd;' };
    }
    return { key: 'other', color: '#14b8a6', label: eq.category || 'อุปกรณ์อื่นๆ', badgeStyle: 'background:#f0fdfa;color:#0f766e;border:1px solid #99f6e4;' };
}

function setAllBorrowersMapLayer(mode) {
    if (!allBorrowersMap) return;
    const btnStreet = document.getElementById('allMapBtnStreet');
    const btnSat = document.getElementById('allMapBtnSatellite');

    if (mode === 'satellite') {
        if (allBorrowersMap.hasLayer(allBorrowersStreetLayer)) allBorrowersMap.removeLayer(allBorrowersStreetLayer);
        if (!allBorrowersMap.hasLayer(allBorrowersSatLayer)) allBorrowersMap.addLayer(allBorrowersSatLayer);
        btnSat.className = "layer-btn-active border px-2.5 py-1 rounded-lg text-xs font-semibold transition";
        btnStreet.className = "layer-btn-inactive border px-2.5 py-1 rounded-lg text-xs font-semibold transition";
    } else {
        if (allBorrowersMap.hasLayer(allBorrowersSatLayer)) allBorrowersMap.removeLayer(allBorrowersSatLayer);
        if (!allBorrowersMap.hasLayer(allBorrowersStreetLayer)) allBorrowersMap.addLayer(allBorrowersStreetLayer);
        btnStreet.className = "layer-btn-active border px-2.5 py-1 rounded-lg text-xs font-semibold transition";
        btnSat.className = "layer-btn-inactive border px-2.5 py-1 rounded-lg text-xs font-semibold transition";
    }
}

function filterAllBorrowersMap(catKey) {
    activeMapCategoryFilter = catKey;
    document.querySelectorAll('#allBorrowersMapFilterBar button').forEach(btn => {
        const isActive = btn.dataset.cat === catKey;
        const base = btn.dataset.cat === 'all'
            ? 'border px-3 py-1 rounded-full text-xs transition'
            : 'border px-3 py-1 rounded-full text-xs transition inline-flex items-center gap-1.5';
        btn.className = `${isActive ? 'cat-pill-active font-semibold' : 'cat-pill-inactive font-medium'} ${base}`;
    });
    renderAllBorrowersMapMarkers();
}

function renderAllBorrowersMapMarkers() {
    if (!allBorrowersMap || !allBorrowersLayerGroup) return;
    allBorrowersLayerGroup.clearLayers();

    const activeReqs = requests.filter(r =>
        r.status === 'approved' &&
        Number.isFinite(Number(r.lat)) &&
        Number.isFinite(Number(r.lng))
    );

    const counts = { all: activeReqs.length, bed: 0, walker: 0, oxygen: 0, wheelchair: 0, other: 0 };
    const enriched = activeReqs.map(r => {
        const style = getEquipmentMapStyle(r);
        counts[style.key] = (counts[style.key] || 0) + 1;
        return { req: r, style };
    });

    document.getElementById('mapCountAll').innerText = counts.all;
    document.getElementById('mapCountBed').innerText = counts.bed;
    document.getElementById('mapCountWalker').innerText = counts.walker;
    document.getElementById('mapCountOxygen').innerText = counts.oxygen;
    document.getElementById('mapCountWheelchair').innerText = counts.wheelchair;
    document.getElementById('mapCountOther').innerText = counts.other;

    const visibleItems = activeMapCategoryFilter === 'all'
        ? enriched
        : enriched.filter(item => item.style.key === activeMapCategoryFilter);

    document.getElementById('allBorrowersMapCount').innerText = `${visibleItems.length} จุด`;

    if (visibleItems.length === 0) {
        allBorrowersMap.setView([12.5285, 99.8980], 13);
        return;
    }

    const seenCoords = new Map();
    const bounds = [];

    visibleItems.forEach(({ req, style }) => {
        const baseLat = Number(req.lat);
        const baseLng = Number(req.lng);
        const coordKey = `${baseLat.toFixed(5)},${baseLng.toFixed(5)}`;
        const dupIndex = seenCoords.get(coordKey) || 0;
        seenCoords.set(coordKey, dupIndex + 1);

        // เยื้องหมุดเล็กน้อยกรณีบ้านเดียวกันยืมหลายชิ้น เพื่อไม่ให้จุดทับกันสนิท
        let plotLat = baseLat;
        let plotLng = baseLng;
        if (dupIndex > 0) {
            const angle = (dupIndex * 2 * Math.PI) / 6;
            const offset = 0.00018;
            plotLat += Math.sin(angle) * offset;
            plotLng += Math.cos(angle) * offset;
        }

        const overdue = isRequestOverdue(req);
        const overdueDays = overdue ? getOverdueDays(req.endDate) : 0;

        const dotIcon = L.divIcon({
            className: '',
            html: `<div class="custom-map-dot ${overdue ? 'custom-map-dot-overdue' : ''}" style="width:22px;height:22px;background-color:${style.color};"></div>`,
            iconSize: [22, 22],
            iconAnchor: [11, 11],
            popupAnchor: [0, -12]
        });

        const overdueHtml = overdue
            ? `<div style="margin-top:4px;padding:3px 8px;border-radius:999px;background:#fef2f2;color:#b91c1c;border:1px solid #fecaca;font-size:11px;font-weight:600;display:inline-block;">เกินกำหนดคืน ${overdueDays} วัน</div>`
            : '';

        const directionsUrl = `https://www.google.com/maps/dir/?api=1&destination=${baseLat},${baseLng}`;
        const popupHtml = `
            <div style="font-family:'Prompt',sans-serif;min-width:230px;max-width:280px;line-height:1.45;">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:6px;">
                    <span style="padding:2px 8px;border-radius:999px;font-size:11px;font-weight:600;${style.badgeStyle}">${escapeHTML(style.label)}</span>
                    <span style="font-family:monospace;font-size:11px;color:#64748b;background:#f1f5f9;padding:2px 6px;border-radius:6px;">${escapeHTML(req.equipCode)}</span>
                </div>
                <div style="font-weight:700;font-size:13px;color:#0f172a;margin-bottom:4px;">${escapeHTML(req.equipName)}</div>
                <div style="font-size:12px;color:#334155;margin-bottom:2px;"><b>ผู้ยืม:</b> ${escapeHTML(req.fullname)}</div>
                <div style="font-size:12px;color:#0f766e;margin-bottom:2px;"><b>โทร:</b> <a href="tel:${escapeHTML(req.username)}" style="color:#0f766e;text-decoration:underline;">${escapeHTML(req.username)}</a></div>
                <div style="font-size:11px;color:#475569;margin-bottom:4px;"><b>กำหนดยืม-คืน:</b> ${escapeHTML(req.startDate)} ถึง ${escapeHTML(req.endDate)}</div>
                ${overdueHtml}
                <div style="font-size:11px;color:#475569;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:6px 8px;margin-top:6px;">
                    <div><b>ที่อยู่:</b> ${escapeHTML(req.addressNote || '-')}</div>
                    ${req.symptomNote ? `<div style="margin-top:2px;color:#0f766e;"><b>อาการ/หมายเหตุ:</b> ${escapeHTML(req.symptomNote)}</div>` : ''}
                </div>
                <div style="display:flex;gap:6px;margin-top:8px;">
                    <a href="${directionsUrl}" target="_blank" rel="noopener" style="flex:1;text-align:center;background:#2563eb;color:#ffffff;padding:7px 10px;border-radius:8px;font-size:12px;font-weight:600;text-decoration:none;">
                        ขอเส้นทางไปบ้าน
                    </a>
                    <button type="button" onclick="inspectRequest(${req.id})" style="background:#f1f5f9;color:#334155;border:1px solid #cbd5e1;padding:7px 10px;border-radius:8px;font-size:12px;font-weight:600;cursor:pointer;">
                        ดูหลักฐาน
                    </button>
                </div>
            </div>
        `;

        const m = L.marker([plotLat, plotLng], { icon: dotIcon });
        m.bindPopup(popupHtml);
        m.addTo(allBorrowersLayerGroup);
        bounds.push([plotLat, plotLng]);
    });

    if (bounds.length === 1) {
        allBorrowersMap.setView(bounds[0], 15);
    } else if (bounds.length > 1) {
        allBorrowersMap.fitBounds(bounds, { padding: [45, 45], maxZoom: 15 });
    }
}

function openAllBorrowersMapModal() {
    activeMapCategoryFilter = 'all';
    const modal = document.getElementById('allBorrowersMapModal');
    modal.classList.remove('hidden');
    modal.classList.add('flex');

    setTimeout(() => {
        if (!allBorrowersMap) {
            allBorrowersStreetLayer = createStreetTileLayer();
            allBorrowersSatLayer = createSatelliteTileLayer();

            allBorrowersMap = L.map('allBorrowersMap', {
                center: [12.5285, 99.8980],
                zoom: 13,
                layers: [allBorrowersStreetLayer]
            });
            allBorrowersLayerGroup = L.layerGroup().addTo(allBorrowersMap);
        } else {
            allBorrowersMap.invalidateSize();
        }
        filterAllBorrowersMap('all');
    }, 200);
}

function closeAllBorrowersMapModal() {
    document.getElementById('allBorrowersMapModal').classList.add('hidden');
    document.getElementById('allBorrowersMapModal').classList.remove('flex');
}

// ==================== ทำรายการยืมอุปกรณ์แทนประชาชน (ฝั่งเจ้าหน้าที่) ====================
let sbMap = null;
let sbMarker = null;
let sbStreetLayer = null;
let sbSatLayer = null;
let sbSelectedLat = 12.528500;
let sbSelectedLng = 99.898000;
let sbUploadedDocBase64 = '';

function updateStaffBorrowCoords(lat, lng) {
    sbSelectedLat = lat;
    sbSelectedLng = lng;
    const latEl = document.getElementById('sbLatDisplay');
    const lngEl = document.getElementById('sbLngDisplay');
    if (latEl) latEl.innerText = lat.toFixed(6);
    if (lngEl) lngEl.innerText = lng.toFixed(6);
}

function setStaffBorrowMapLayer(mode) {
    if (!sbMap) return;
    const btnStreet = document.getElementById('sbBtnStreet');
    const btnSat = document.getElementById('sbBtnSat');
    if (!btnStreet || !btnSat) return;

    if (mode === 'satellite') {
        if (sbMap.hasLayer(sbStreetLayer)) sbMap.removeLayer(sbStreetLayer);
        if (!sbMap.hasLayer(sbSatLayer)) sbMap.addLayer(sbSatLayer);
        btnSat.className = 'layer-btn-active border px-2.5 py-1 rounded-lg text-xs font-semibold transition';
        btnStreet.className = 'layer-btn-inactive border px-2.5 py-1 rounded-lg text-xs font-semibold transition';
    } else {
        if (sbMap.hasLayer(sbSatLayer)) sbMap.removeLayer(sbSatLayer);
        if (!sbMap.hasLayer(sbStreetLayer)) sbMap.addLayer(sbStreetLayer);
        btnStreet.className = 'layer-btn-active border px-2.5 py-1 rounded-lg text-xs font-semibold transition';
        btnSat.className = 'layer-btn-inactive border px-2.5 py-1 rounded-lg text-xs font-semibold transition';
    }
}

function searchStaffBorrowLocation() {
    const input = document.getElementById('sbMapSearchInput');
    const query = input ? input.value.trim() : '';
    if (!query) {
        Swal.fire('กรอกคำค้นหา', 'กรุณาพิมพ์ชื่อสถานที่ หมู่บ้าน หรือตำบลใน อ.หัวหิน', 'info');
        return;
    }

    const searchText = query.includes('หัวหิน') ? query : `${query} หัวหิน ประจวบคีรีขันธ์ ประเทศไทย`;
    Swal.fire({ title: 'กำลังค้นหาตำแหน่งใน อ.หัวหิน...', didOpen: () => Swal.showLoading() });

    fetch(`https://nominatim.openstreetmap.org/search?format=json&countrycodes=th&limit=1&q=${encodeURIComponent(searchText)}`)
        .then(res => res.json())
        .then(data => {
            Swal.close();
            if (data && data.length > 0 && sbMap && sbMarker) {
                const lat = parseFloat(data[0].lat);
                const lng = parseFloat(data[0].lon);
                sbMap.setView([lat, lng], 16);
                sbMarker.setLatLng([lat, lng]);
                updateStaffBorrowCoords(lat, lng);
            } else {
                Swal.fire('ไม่พบสถานที่', 'สามารถคลิกหรือลากหมุดบนแผนที่เพื่อเลือกตำแหน่งบ้านได้โดยตรง', 'warning');
            }
        })
        .catch(() => {
            Swal.close();
            Swal.fire('ค้นหาไม่สำเร็จ', 'สามารถคลิกหรือลากหมุดบนแผนที่เพื่อเลือกตำแหน่งบ้านได้โดยตรง', 'info');
        });
}

function getStaffBorrowGPS() {
    if (!navigator.geolocation) {
        Swal.fire('ไม่รองรับ', 'เบราว์เซอร์ของคุณไม่รองรับการดึงพิกัด GPS', 'warning');
        return;
    }
    Swal.fire({ title: 'กำลังค้นหาตำแหน่ง GPS...', didOpen: () => Swal.showLoading() });
    navigator.geolocation.getCurrentPosition(
        (pos) => {
            Swal.close();
            if (sbMap && sbMarker) {
                const lat = pos.coords.latitude;
                const lng = pos.coords.longitude;
                sbMap.setView([lat, lng], 16);
                sbMarker.setLatLng([lat, lng]);
                updateStaffBorrowCoords(lat, lng);
            }
        },
        () => {
            Swal.close();
            Swal.fire('ไม่สามารถดึงพิกัดได้', 'กรุณาอนุญาตการเข้าถึงตำแหน่ง หรือคลิกลากหมุดบนแผนที่ด้วยตนเอง', 'info');
        }
    );
}

function previewStaffBorrowDoc(event) {
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function (e) {
        const img = new Image();
        img.onload = function () {
            const maxWidth = 760;
            let width = img.width;
            let height = img.height;
            if (width > maxWidth) {
                height = Math.round((height * maxWidth) / width);
                width = maxWidth;
            }
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            canvas.getContext('2d').drawImage(img, 0, 0, width, height);
            sbUploadedDocBase64 = canvas.toDataURL('image/jpeg', 0.68);
            document.getElementById('sbDocPreviewImg').src = sbUploadedDocBase64;
            document.getElementById('sbDocPreviewBox').classList.remove('hidden');
        };
        img.onerror = function () {
            sbUploadedDocBase64 = e.target.result;
            document.getElementById('sbDocPreviewImg').src = sbUploadedDocBase64;
            document.getElementById('sbDocPreviewBox').classList.remove('hidden');
        };
        img.src = e.target.result;
    };
    reader.readAsDataURL(file);
}

function clearStaffBorrowDoc() {
    sbUploadedDocBase64 = '';
    const fileEl = document.getElementById('sbDocFile');
    if (fileEl) fileEl.value = '';
    const box = document.getElementById('sbDocPreviewBox');
    if (box) box.classList.add('hidden');
}

function syncStaffBorrowEndDateMin() {
    const startInput = document.getElementById('sbStartDate');
    const endInput = document.getElementById('sbEndDate');
    if (!startInput || !endInput) return;
    const startVal = startInput.value || getTodayISO();
    endInput.min = startVal;
    if (endInput.value && endInput.value < startVal) {
        endInput.value = startVal;
    }
}

function onSelectExistingBorrowerForStaff() {
    const selectEl = document.getElementById('sbExistingBorrowerSelect');
    if (!selectEl) return;
    const username = selectEl.value;
    if (!username) {
        document.getElementById('sbFullname').value = '';
        document.getElementById('sbIdCard').value = '';
        document.getElementById('sbPhone').value = '';
        document.getElementById('sbAddress').value = '';
        document.getElementById('sbSubdistrict').value = 'ทับใต้';
        return;
    }

    const citizen = users.find(u => u.username === username && u.role === 'citizen');
    if (!citizen) return;
    document.getElementById('sbFullname').value = citizen.fullname || '';
    document.getElementById('sbIdCard').value = citizen.idCard || '';
    document.getElementById('sbPhone').value = citizen.username || '';
    document.getElementById('sbAddress').value = citizen.address || '';

    const subMatch = (citizen.address || '').match(/ต\.([^\s]+)/);
    document.getElementById('sbSubdistrict').value = subMatch && ALLOWED_SUBDISTRICTS.includes(subMatch[1]) ? subMatch[1] : 'ทับใต้';

    const lastReq = requests.find(r => r.username === citizen.username && Number.isFinite(Number(r.lat)) && Number.isFinite(Number(r.lng)));
    if (lastReq && sbMap && sbMarker) {
        const lat = Number(lastReq.lat);
        const lng = Number(lastReq.lng);
        sbMap.setView([lat, lng], 15);
        sbMarker.setLatLng([lat, lng]);
        updateStaffBorrowCoords(lat, lng);
    }
}

function openStaffBorrowModal(preselectEquipId = null) {
    const availableEquips = equipments.filter(eq => eq.status === 'available' && !hasPendingRequestForEquipment(eq.id));
    if (availableEquips.length === 0) {
        Swal.fire('ไม่มีอุปกรณ์ว่างในคลัง', 'ขณะนี้ไม่มีอุปกรณ์ที่สถานะพร้อมใช้งานสำหรับการยืม', 'warning');
        return;
    }

    const form = document.getElementById('staffBorrowForm');
    if (form) form.reset();
    sbUploadedDocBase64 = '';
    const docBox = document.getElementById('sbDocPreviewBox');
    if (docBox) docBox.classList.add('hidden');

    const borrowerSelect = document.getElementById('sbExistingBorrowerSelect');
    if (borrowerSelect) {
        const citizens = users.filter(u => u.role === 'citizen');
        borrowerSelect.innerHTML = `<option value="">-- กรอกข้อมูลผู้ยืมใหม่ (ลงทะเบียนให้อัตโนมัติ) --</option>` +
            citizens.map(c => `<option value="${escapeHTML(c.username)}">${escapeHTML(c.fullname)} (${escapeHTML(c.username)})</option>`).join('');
    }

    const equipSelect = document.getElementById('sbEquipId');
    if (equipSelect) {
        equipSelect.innerHTML = availableEquips.map(eq =>
            `<option value="${eq.id}">[${escapeHTML(eq.code)}] ${escapeHTML(eq.name)} (${escapeHTML(eq.category)})</option>`
        ).join('');
        if (preselectEquipId && availableEquips.some(e => e.id === preselectEquipId)) {
            equipSelect.value = String(preselectEquipId);
        }
    }

    document.getElementById('sbSubdistrict').value = 'ทับใต้';
    document.getElementById('sbApproveImmediately').checked = true;

    const today = getTodayISO();
    const startEl = document.getElementById('sbStartDate');
    const endEl = document.getElementById('sbEndDate');
    startEl.min = '';
    startEl.value = today;

    const defaultEnd = new Date();
    defaultEnd.setDate(defaultEnd.getDate() + 14);
    const ey = defaultEnd.getFullYear();
    const em = String(defaultEnd.getMonth() + 1).padStart(2, '0');
    const ed = String(defaultEnd.getDate()).padStart(2, '0');
    endEl.min = today;
    endEl.value = `${ey}-${em}-${ed}`;

    sbSelectedLat = 12.528500;
    sbSelectedLng = 99.898000;
    updateStaffBorrowCoords(sbSelectedLat, sbSelectedLng);

    const modal = document.getElementById('staffBorrowModal');
    modal.classList.remove('hidden');
    modal.classList.add('flex');

    setTimeout(() => {
        if (!sbMap) {
            sbStreetLayer = createStreetTileLayer();
            sbSatLayer = createSatelliteTileLayer();

            sbMap = L.map('staffBorrowMap', {
                center: [sbSelectedLat, sbSelectedLng],
                zoom: 14,
                layers: [sbStreetLayer]
            });

            sbMarker = L.marker([sbSelectedLat, sbSelectedLng], { draggable: true }).addTo(sbMap);

            sbMarker.on('dragend', () => {
                const pos = sbMarker.getLatLng();
                updateStaffBorrowCoords(pos.lat, pos.lng);
            });

            sbMap.on('click', (ev) => {
                sbMarker.setLatLng(ev.latlng);
                updateStaffBorrowCoords(ev.latlng.lat, ev.latlng.lng);
            });
        } else {
            sbMap.invalidateSize();
            sbMap.setView([sbSelectedLat, sbSelectedLng], 14);
            sbMarker.setLatLng([sbSelectedLat, sbSelectedLng]);
        }
    }, 200);
}

function closeStaffBorrowModal() {
    const modal = document.getElementById('staffBorrowModal');
    if (modal) {
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    }
}

async function handleStaffBorrowSubmit(e) {
    e.preventDefault();
    const fullname = document.getElementById('sbFullname').value.trim();
    const idCard = document.getElementById('sbIdCard').value.trim();
    const phone = document.getElementById('sbPhone').value.trim();
    const rawSubdistrict = document.getElementById('sbSubdistrict').value.trim();
    const subdistrict = rawSubdistrict.replace(/^(ตำบล|ต\.)\s*/g, '');
    const rawAddress = document.getElementById('sbAddress').value.trim();
    const equipId = parseInt(document.getElementById('sbEquipId').value, 10);
    const startDate = document.getElementById('sbStartDate').value;
    const endDate = document.getElementById('sbEndDate').value;
    const symptomNote = document.getElementById('sbSymptomNote').value.trim();
    const approveNow = document.getElementById('sbApproveImmediately').checked;

    if (!fullname || !rawAddress) {
        Swal.fire('กรอกข้อมูลไม่ครบ', 'กรุณากรอกชื่อ-นามสกุล และที่อยู่ผู้ยืมให้ครบถ้วน', 'warning');
        return;
    }

    if (!/^\d{13}$/.test(idCard)) {
        Swal.fire('เลขบัตรประชาชนไม่ถูกต้อง', `กรุณากรอกเลขประจำตัวประชาชนเป็นตัวเลข 13 หลัก (ขณะนี้กรอก ${idCard.length} หลัก)`, 'error');
        return;
    }

    if (!/^\d{9,10}$/.test(phone)) {
        Swal.fire('เบอร์โทรศัพท์ไม่ถูกต้อง', 'กรุณากรอกเบอร์โทรศัพท์ติดต่อเป็นตัวเลข 9-10 หลัก', 'error');
        return;
    }

    if (!ALLOWED_SUBDISTRICTS.includes(subdistrict)) {
        Swal.fire('ตำบลไม่อยู่ในเขตบริการ', `กรุณาเลือกตำบลใน อ.หัวหิน: ${ALLOWED_SUBDISTRICTS.join(', ')}`, 'error');
        return;
    }

    const eq = equipments.find(item => item.id === equipId);
    if (!eq || eq.status !== 'available' || hasPendingRequestForEquipment(eq.id)) {
        Swal.fire('ไม่สามารถทำรายการได้', 'อุปกรณ์ที่เลือกถูกยืมอยู่ ชำรุด หรือมีคำขอรออนุมัติแล้ว', 'error');
        return;
    }

    if (!startDate || !endDate || endDate < startDate) {
        Swal.fire('วันที่ไม่ถูกต้อง', 'วันที่กำหนดส่งคืนต้องไม่น้อยกว่าวันที่ยืม', 'error');
        return;
    }

    const docInput = document.getElementById('sbDocFile');
    if (!sbUploadedDocBase64 || !docInput || !docInput.files || docInput.files.length === 0) {
        Swal.fire('กรุณาแนบเอกสาร', 'กรุณาแนบรูปถ่ายบัตรประชาชน หรือ ใบรับรองแพทย์ ก่อนทำรายการยืมอุปกรณ์', 'warning');
        return;
    }

    const conflictStaff = users.find(u => u.username === phone && u.role === 'staff');
    if (conflictStaff) {
        Swal.fire('เบอร์โทรซ้ำกับบัญชีเจ้าหน้าที่', 'กรุณาใช้เบอร์โทรศัพท์ของผู้ยืมหรือญาติผู้ดูแล', 'error');
        return;
    }

    const fullAddress = rawAddress.includes('อ.หัวหิน')
        ? rawAddress
        : `${rawAddress} ต.${subdistrict} อ.หัวหิน จ.ประจวบคีรีขันธ์`;

    let citizen = users.find(u => u.username === phone && u.role === 'citizen');
    if (!citizen) {
        const defaultPwd = await hashPassword('123456');
        citizen = {
            username: phone,
            password: defaultPwd,
            fullname,
            idCard,
            address: fullAddress,
            role: 'citizen'
        };
        users.push(citizen);
    } else {
        citizen.fullname = fullname;
        citizen.idCard = idCard;
        citizen.address = fullAddress;
    }

    const reqId = Date.now();
    let docRef = SAMPLE_DOC_IMG;
    if (sbUploadedDocBase64) {
        docRef = await saveMediaToIDB(`req_${reqId}`, sbUploadedDocBase64);
    }

    const newReq = {
        id: reqId,
        username: phone,
        fullname,
        equipId: eq.id,
        equipCode: eq.code,
        equipName: eq.name,
        startDate,
        endDate,
        symptomNote,
        lat: sbSelectedLat,
        lng: sbSelectedLng,
        addressNote: fullAddress,
        docImg: docRef,
        status: approveNow ? 'approved' : 'pending',
        createdByStaff: currentUser ? currentUser.fullname : 'เจ้าหน้าที่',
        createdAt: new Date().toISOString()
    };

    if (approveNow) {
        newReq.approvedAt = new Date().toISOString();
        newReq.approvedBy = currentUser ? currentUser.fullname : 'เจ้าหน้าที่';
        newReq.approvedByUsername = currentUser ? currentUser.username : '';
        eq.status = 'borrowed';
    }

    requests.unshift(newReq);
    saveData();
    if (typeof dispatchLineEventNotification === 'function') {
        dispatchLineEventNotification(approveNow ? 'approve' : 'new_request', newReq);
    }
    closeStaffBorrowModal();
    renderStaffView();

    Swal.fire({
        title: approveNow ? 'บันทึกและส่งมอบอุปกรณ์สำเร็จ!' : 'บันทึกคำขอยืมแทนประชาชนแล้ว!',
        html: `บันทึกรายการยืม <b>${escapeHTML(eq.name)} (${escapeHTML(eq.code)})</b> ให้ <b>${escapeHTML(fullname)}</b> เรียบร้อยแล้ว`,
        icon: 'success',
        showDenyButton: true,
        confirmButtonColor: '#0d9488',
        denyButtonColor: '#2563eb',
        confirmButtonText: 'ตกลง',
        denyButtonText: '🖨️ พิมพ์ใบขอยืมทันที'
    }).then((res) => {
        if (res.isDenied) {
            openPrintRequestSlip(reqId);
        }
    });
}

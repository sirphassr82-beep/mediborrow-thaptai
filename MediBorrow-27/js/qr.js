// ระบบคิวอาร์โค้ดประจำอุปกรณ์ (พิมพ์สติกเกอร์ติดอุปกรณ์ + สแกนเพื่อตรวจสอบและทำรายการยืมทันที)
let pendingScannedEquipParam = '';
let pendingBorrowEquipId = null;
let activeScannedEquipId = null;

try {
    pendingScannedEquipParam = (new URLSearchParams(window.location.search).get('equip') || '').trim();
} catch (_) {
    pendingScannedEquipParam = '';
}

function clearScannedEquipQueryParam() {
    pendingScannedEquipParam = '';
    try {
        const url = new URL(window.location.href);
        if (url.searchParams.has('equip')) {
            url.searchParams.delete('equip');
            const nextUrl = url.pathname + (url.searchParams.toString() ? '?' + url.searchParams.toString() : '') + url.hash;
            window.history.replaceState({}, '', nextUrl);
        }
    } catch (_) {
        // ignore history errors on restricted origins
    }
}

function getEquipmentScanUrl(eq) {
    let base = 'https://sirphassr82-beep.github.io/mediborrow-thaptai/MediBorrow-27/mediborrow.html';
    try {
        if (window.location.protocol === 'http:' || window.location.protocol === 'https:') {
            base = window.location.origin + window.location.pathname;
        }
    } catch (_) {
        // fallback to canonical deployed URL
    }
    const identifier = eq && (eq.code || eq.id) ? String(eq.code || eq.id) : '';
    return `${base}?equip=${encodeURIComponent(identifier)}`;
}

function findEquipmentByScanParam(param) {
    if (!param) return null;
    const raw = String(param).trim();
    if (!raw) return null;
    const lower = raw.toLowerCase();
    return equipments.find(eq => String(eq.code || '').trim().toLowerCase() === lower)
        || equipments.find(eq => String(eq.id) === raw)
        || null;
}

function createQrMarkup(text, sizeClass = 'w-36 h-36') {
    if (typeof qrcode === 'function') {
        try {
            const qr = qrcode(0, 'M');
            qr.addData(text);
            qr.make();
            if (typeof qr.createSvgTag === 'function') {
                const rawSvg = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
                const responsiveSvg = rawSvg.replace('<svg ', `<svg class="w-full h-full block" `);
                return `<div class="${sizeClass} mx-auto bg-white p-1.5 rounded-xl border border-slate-200">${responsiveSvg}</div>`;
            }
            if (typeof qr.createDataURL === 'function') {
                const dataUrl = qr.createDataURL(5, 2);
                return `<div class="${sizeClass} mx-auto bg-white p-1.5 rounded-xl border border-slate-200"><img src="${dataUrl}" alt="QR Code" class="w-full h-full object-contain"></div>`;
            }
        } catch (_) {
            // fallback below if QR generation fails
        }
    }
    return `<div class="${sizeClass} mx-auto bg-slate-100 rounded-xl border border-slate-200 flex items-center justify-center text-xs text-slate-500 p-2 text-center">ไม่พบไลบรารี QR Code</div>`;
}

function buildQrStickerCardHtml(eq, isBatch = false) {
    const scanUrl = getEquipmentScanUrl(eq);
    const safeCode = escapeHTML(eq.code || String(eq.id));
    const safeName = escapeHTML(eq.name || '-');
    const safeCat = escapeHTML(eq.category || 'อุปกรณ์ทางการแพทย์');
    const qrSizeClass = isBatch ? 'w-32 h-32' : 'w-44 h-44';
    const qrMarkup = createQrMarkup(scanUrl, qrSizeClass);
    const cardPadding = isBatch ? 'p-4' : 'p-6 max-w-sm mx-auto';
    const batchBreakStyle = isBatch ? ' break-inside: avoid; page-break-inside: avoid;' : '';

    return `
        <div class="qr-sticker-card bg-white border-2 border-dashed border-teal-500 rounded-2xl ${cardPadding} text-center space-y-2.5 shadow-sm" style="${batchBreakStyle}">
            <div class="flex items-center justify-between gap-2 pb-2 border-b border-slate-200">
                <div class="flex items-center gap-1.5 text-teal-800 font-bold text-xs">
                    <i class="fa-solid fa-heart-pulse text-teal-600"></i>
                    <span>MediBorrow</span>
                </div>
                <span class="text-[10px] font-semibold bg-teal-50 text-teal-800 border border-teal-200 px-2 py-0.5 rounded-full">รพ.สต. ทับใต้</span>
            </div>

            ${qrMarkup}

            <div class="space-y-1">
                <div class="inline-block font-mono font-bold text-base sm:text-lg tracking-wider bg-slate-900 text-white px-3 py-0.5 rounded-lg">
                    ${safeCode}
                </div>
                <div class="font-bold text-slate-800 text-sm leading-snug line-clamp-2">${safeName}</div>
                <div class="text-[11px] text-teal-700 font-medium">${safeCat}</div>
            </div>

            <div class="pt-2 border-t border-slate-100 text-[10px] text-slate-500 flex items-center justify-center gap-1">
                <i class="fa-solid fa-qrcode text-teal-600"></i>
                <span>สแกน QR เพื่อเช็กข้อมูล / ยื่นคำขอยืมอุปกรณ์</span>
            </div>
        </div>
    `;
}

function openEquipmentQRModal(equipId) {
    const eq = equipments.find(e => e.id === equipId);
    if (!eq) return;

    const modal = document.getElementById('qrStickerModal');
    const titleEl = document.getElementById('qrModalTitle');
    const bodyEl = document.getElementById('qrStickerBody');
    const singleToolsEl = document.getElementById('qrSingleActionBar');
    if (!modal || !titleEl || !bodyEl) return;

    const scanUrl = getEquipmentScanUrl(eq);
    titleEl.innerHTML = `<i class="fa-solid fa-qrcode mr-2 text-teal-600"></i>คิวอาร์โค้ดติดอุปกรณ์ (${escapeHTML(eq.code)})`;

    bodyEl.innerHTML = `
        <div class="space-y-4">
            ${buildQrStickerCardHtml(eq, false)}
            <div class="no-print max-w-sm mx-auto bg-slate-50 border border-slate-200 rounded-2xl p-3 space-y-2 text-xs">
                <div class="font-semibold text-slate-700 flex items-center gap-1.5">
                    <i class="fa-solid fa-link text-teal-600"></i>
                    <span>ลิงก์ปลายทางเมื่อสแกน QR:</span>
                </div>
                <input id="qrScanUrlInput" type="text" readonly value="${escapeHTML(scanUrl)}" class="w-full px-2.5 py-1.5 text-[11px] rounded-lg border border-slate-200 bg-white font-mono text-slate-600">
            </div>
        </div>
    `;

    if (singleToolsEl) {
        singleToolsEl.innerHTML = `
            <button type="button" onclick="copyQrScanUrl()" class="bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 px-3 py-2 rounded-xl text-xs font-semibold transition flex items-center gap-1.5">
                <i class="fa-solid fa-copy"></i>
                <span>คัดลอกลิงก์</span>
            </button>
            <button type="button" onclick="previewScanFromQrModal(${eq.id})" class="bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 px-3 py-2 rounded-xl text-xs font-semibold transition flex items-center gap-1.5">
                <i class="fa-solid fa-mobile-screen-button"></i>
                <span>จำลองสแกน QR</span>
            </button>
        `;
        singleToolsEl.classList.remove('hidden');
    }

    modal.classList.remove('hidden');
    modal.classList.add('flex');
}

function openAllEquipmentQRsModal() {
    const modal = document.getElementById('qrStickerModal');
    const titleEl = document.getElementById('qrModalTitle');
    const bodyEl = document.getElementById('qrStickerBody');
    const singleToolsEl = document.getElementById('qrSingleActionBar');
    if (!modal || !titleEl || !bodyEl) return;

    titleEl.innerHTML = `<i class="fa-solid fa-qrcode mr-2 text-teal-600"></i>สติกเกอร์ QR Code อุปกรณ์ทั้งหมด (${equipments.length} ชิ้น)`;
    if (singleToolsEl) {
        singleToolsEl.innerHTML = '';
        singleToolsEl.classList.add('hidden');
    }

    if (equipments.length === 0) {
        bodyEl.innerHTML = '<p class="text-center text-slate-500 py-8">ยังไม่มีรายการอุปกรณ์ในคลัง</p>';
    } else {
        bodyEl.innerHTML = `
            <p class="no-print text-xs text-slate-500 mb-3 text-center">กดปุ่ม "สั่งพิมพ์สติกเกอร์" เพื่อพิมพ์บนกระดาษ A4 หรือสติกเกอร์ แล้วตัดติดที่อุปกรณ์แต่ละชิ้นได้ทันที</p>
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 print:grid-cols-2 print:gap-3">
                ${equipments.map(eq => buildQrStickerCardHtml(eq, true)).join('')}
            </div>
        `;
    }

    modal.classList.remove('hidden');
    modal.classList.add('flex');
}

function closeQrStickerModal() {
    const modal = document.getElementById('qrStickerModal');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
}

function copyQrScanUrl() {
    const input = document.getElementById('qrScanUrlInput');
    if (!input) return;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(input.value).then(() => {
            Swal.fire({ title: 'คัดลอกลิงก์แล้ว!', icon: 'success', timer: 1100, showConfirmButton: false });
        }).catch(() => {
            input.select();
            document.execCommand('copy');
        });
    } else {
        input.select();
        document.execCommand('copy');
    }
}

function previewScanFromQrModal(equipId) {
    closeQrStickerModal();
    openScannedEquipmentModal(equipId);
}

function updateAuthScanBanner() {
    const banner = document.getElementById('authScanBanner');
    const textEl = document.getElementById('authScanBannerText');
    if (!banner || !textEl) return;

    if (!pendingBorrowEquipId) {
        banner.classList.add('hidden');
        return;
    }

    const eq = equipments.find(e => e.id === pendingBorrowEquipId);
    if (!eq) {
        banner.classList.add('hidden');
        return;
    }

    textEl.innerHTML = `สแกนพบอุปกรณ์: <b>${escapeHTML(eq.name)}</b> (<span class="font-mono">${escapeHTML(eq.code)}</span>) — เข้าสู่ระบบหรือสมัครสมาชิกเพื่อทำรายการยืมต่อทันที`;
    banner.classList.remove('hidden');
}

function clearPendingBorrowSelection() {
    pendingBorrowEquipId = null;
    updateAuthScanBanner();
}

function openScannedEquipmentModal(equipOrParam) {
    const eq = (equipOrParam && typeof equipOrParam === 'object')
        ? equipOrParam
        : findEquipmentByScanParam(equipOrParam);
    const modal = document.getElementById('scanEquipModal');
    const bodyEl = document.getElementById('scanEquipBody');
    if (!modal || !bodyEl) return;

    if (!eq) {
        bodyEl.innerHTML = `
            <div class="text-center py-6 space-y-3">
                <div class="w-14 h-14 mx-auto rounded-2xl bg-rose-50 text-rose-500 flex items-center justify-center text-2xl">
                    <i class="fa-solid fa-triangle-exclamation"></i>
                </div>
                <h4 class="font-bold text-slate-800">ไม่พบข้อมูลอุปกรณ์จากคิวอาร์โค้ดนี้</h4>
                <p class="text-xs text-slate-500">รหัสที่สแกน: <span class="font-mono">${escapeHTML(String(equipOrParam || '-'))}</span></p>
                <button type="button" onclick="closeScanEquipModal(true)" class="px-5 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 text-sm font-semibold">ปิดหน้าต่าง</button>
            </div>
        `;
        modal.classList.remove('hidden');
        modal.classList.add('flex');
        return;
    }

    activeScannedEquipId = eq.id;
    const isStaff = Boolean(currentUser && currentUser.role === 'staff');
    const isCitizen = Boolean(currentUser && currentUser.role === 'citizen');

    const pendingReq = requests.find(r => r.equipId === eq.id && r.status === 'pending');
    const activeReq = requests.find(r => r.equipId === eq.id && r.status === 'approved');
    const isAvailable = eq.status === 'available' && !pendingReq && !activeReq;
    const isMaintenance = eq.status === 'maintenance';
    const isOverdue = activeReq ? isRequestOverdue(activeReq) : false;

    let statusPill = '<span class="status-yellow px-3 py-1 rounded-full text-xs font-semibold inline-flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-amber-500"></span>กำลังยืมใช้งานอยู่</span>';
    if (isMaintenance) {
        statusPill = '<span class="status-red px-3 py-1 rounded-full text-xs font-semibold inline-flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-rose-600"></span>ชำรุด / ซ่อมบำรุง</span>';
    } else if (pendingReq) {
        statusPill = '<span class="bg-blue-50 text-blue-700 border border-blue-200 px-3 py-1 rounded-full text-xs font-semibold inline-flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-blue-600"></span>มีคำขอรออนุมัติ</span>';
    } else if (isAvailable) {
        statusPill = '<span class="status-green px-3 py-1 rounded-full text-xs font-semibold inline-flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>พร้อมใช้งาน (ว่างให้ยืม)</span>';
    }

    const eqImg = getEquipmentImage(eq);
    const mediaRef = getEquipmentMediaRef(eq);
    const refAttr = mediaRef ? `data-media-ref="${escapeHTML(mediaRef)}"` : '';
    const imgHtml = eqImg
        ? `<div class="w-full h-44 rounded-2xl bg-gradient-to-b from-slate-50 via-white to-teal-50/40 border border-slate-200/80 flex items-center justify-center p-3 overflow-hidden">
               <img src="${eqImg}" ${refAttr} alt="${escapeHTML(eq.name)}" class="max-h-full max-w-full object-contain drop-shadow-sm" onerror="this.classList.add('hidden'); this.nextElementSibling.classList.remove('hidden');">
               <div class="hidden w-full h-full flex items-center justify-center"><i class="fa-solid ${getCategoryIcon(eq.category)} text-4xl"></i></div>
           </div>`
        : `<div class="w-full h-44 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-center justify-center">
               <i class="fa-solid ${getCategoryIcon(eq.category)} text-4xl"></i>
           </div>`;

    let actionAreaHtml = '';

    if (isStaff) {
        let staffDetails = '';
        if (activeReq) {
            staffDetails = `
                <div class="bg-amber-50/80 border border-amber-200 rounded-2xl p-3.5 text-xs space-y-1.5">
                    <div class="font-bold text-amber-900 flex items-center justify-between">
                        <span><i class="fa-solid fa-user-injured mr-1.5"></i>ผู้ยืมปัจจุบัน: ${escapeHTML(activeReq.fullname)}</span>
                        ${isOverdue ? `<span class="status-red px-2 py-0.5 rounded-full text-[11px]">เกินกำหนด ${getOverdueDays(activeReq.endDate)} วัน</span>` : ''}
                    </div>
                    <div class="text-amber-800">เบอร์โทร: <b class="font-mono">${escapeHTML(activeReq.username)}</b> • กำหนดยืม-คืน: <b class="font-mono">${escapeHTML(activeReq.startDate)} ถึง ${escapeHTML(activeReq.endDate)}</b></div>
                    <div class="text-slate-600">ที่อยู่: ${escapeHTML(activeReq.addressNote || '-')}</div>
                    <div class="flex flex-wrap gap-2 pt-2">
                        <button type="button" onclick="quickReturnFromQr(${activeReq.id}, false)" class="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-xl font-semibold transition shadow-sm">
                            <i class="fa-solid fa-circle-check mr-1"></i> รับคืนสภาพปกติ
                        </button>
                        <button type="button" onclick="quickReturnFromQr(${activeReq.id}, true)" class="bg-rose-600 hover:bg-rose-700 text-white px-3 py-1.5 rounded-xl font-semibold transition shadow-sm">
                            <i class="fa-solid fa-screwdriver-wrench mr-1"></i> รับคืนพบชำรุด
                        </button>
                        <button type="button" onclick="sendLineReminderForRequest(${activeReq.id})" class="bg-[#06C755] hover:bg-[#05b34c] text-white px-3 py-1.5 rounded-xl font-semibold transition">
                            <i class="fa-brands fa-line mr-1"></i> แจ้ง LINE
                        </button>
                        <button type="button" onclick="inspectRequest(${activeReq.id})" class="bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-xl font-semibold transition">
                            <i class="fa-solid fa-map-pin mr-1"></i> ดูเอกสาร & GPS
                        </button>
                        <button type="button" onclick="openPrintRequestSlip(${activeReq.id})" class="bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 px-3 py-1.5 rounded-xl font-semibold transition">
                            <i class="fa-solid fa-print mr-1"></i> พิมพ์ใบขอยืม
                        </button>
                    </div>
                </div>
            `;
        } else if (pendingReq) {
            staffDetails = `
                <div class="bg-blue-50/80 border border-blue-200 rounded-2xl p-3.5 text-xs space-y-1.5">
                    <div class="font-bold text-blue-900"><i class="fa-solid fa-hourglass-half mr-1.5"></i>คำขอรออนุมัติจาก: ${escapeHTML(pendingReq.fullname)}</div>
                    <div class="text-blue-800">เบอร์โทร: <b class="font-mono">${escapeHTML(pendingReq.username)}</b> • ขอใช้: <b class="font-mono">${escapeHTML(pendingReq.startDate)} ถึง ${escapeHTML(pendingReq.endDate)}</b></div>
                    <div class="flex flex-wrap gap-2 pt-2">
                        <button type="button" onclick="closeScanEquipModal(true); approveRequest(${pendingReq.id});" class="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-xl font-semibold transition">
                            <i class="fa-solid fa-check mr-1"></i> อนุมัติให้ยืม
                        </button>
                        <button type="button" onclick="inspectRequest(${pendingReq.id})" class="bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-xl font-semibold transition">
                            <i class="fa-solid fa-map-pin mr-1"></i> ดูเอกสาร & GPS
                        </button>
                        <button type="button" onclick="closeScanEquipModal(true); rejectRequest(${pendingReq.id});" class="bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 px-3 py-1.5 rounded-xl font-semibold transition">
                            <i class="fa-solid fa-ban mr-1"></i> ไม่อนุมัติ
                        </button>
                    </div>
                </div>
            `;
        } else if (isMaintenance) {
            staffDetails = `
                <div class="bg-rose-50 border border-rose-200 rounded-2xl p-3.5 text-xs text-rose-800 space-y-2">
                    <div class="font-bold"><i class="fa-solid fa-screwdriver-wrench mr-1.5 text-rose-600"></i>อุปกรณ์อยู่ในสถานะชำรุด / ซ่อมบำรุง</div>
                    <button type="button" onclick="closeScanEquipModal(true); openMaintenanceModal(${eq.id});" class="bg-amber-500 hover:bg-amber-600 text-white px-3 py-1.5 rounded-xl font-semibold transition">
                        <i class="fa-solid fa-clipboard-check mr-1"></i> บันทึกซ่อมเสร็จ / อัปเดตสภาพพร้อมใช้
                    </button>
                </div>
            `;
        } else if (isAvailable) {
            staffDetails = `
                <div class="bg-emerald-50 border border-emerald-200 rounded-2xl p-3.5 text-xs text-emerald-800 font-medium">
                    <i class="fa-solid fa-circle-check mr-1.5 text-emerald-600"></i>อุปกรณ์พร้อมใช้งาน สามารถเปิดให้ผู้ป่วยสแกน QR เพื่อยื่นคำขอยืมได้ทันที
                </div>
            `;
        }

        actionAreaHtml = `
            ${staffDetails}
            <div class="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-100">
                ${isAvailable ? `<button type="button" onclick="closeScanEquipModal(true); openStaffBorrowModal(${eq.id});" class="bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-700 hover:to-emerald-700 text-white px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold shadow-sm transition">
                    <i class="fa-solid fa-hand-holding-medical mr-1"></i> ทำรายการยืมให้ประชาชน
                </button>` : ''}
                <button type="button" onclick="closeScanEquipModal(true); openMaintenanceModal(${eq.id});" class="bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition">
                    <i class="fa-solid fa-screwdriver-wrench mr-1"></i> ซ่อมบำรุง
                </button>
                <button type="button" onclick="closeScanEquipModal(true); switchAdminTab('equipment'); openEditEquipmentModal(${eq.id});" class="bg-teal-50 hover:bg-teal-100 text-teal-700 border border-teal-200 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition">
                    <i class="fa-solid fa-pen-to-square mr-1"></i> แก้ไข / เปลี่ยนสถานะ
                </button>
                <button type="button" onclick="closeScanEquipModal(true)" class="bg-slate-200 hover:bg-slate-300 text-slate-800 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition">ปิด</button>
            </div>
        `;
    } else if (isCitizen) {
        if (isAvailable) {
            actionAreaHtml = `
                <div class="bg-emerald-50 border border-emerald-200 rounded-2xl p-3 text-xs text-emerald-800">
                    <i class="fa-solid fa-circle-check text-emerald-600 mr-1.5"></i>อุปกรณ์ชิ้นนี้ <b>พร้อมใช้งาน</b> คุณสามารถกรอกวันที่ แนบเอกสาร และปักหมุดบ้านเพื่อขอยืมได้ทันที
                </div>
                <div class="flex flex-col sm:flex-row gap-2.5 pt-1">
                    <button type="button" onclick="startBorrowFromScannedEquipment(${eq.id})" class="flex-grow bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-700 hover:to-emerald-700 text-white py-3 px-5 rounded-xl text-sm font-semibold shadow-lg shadow-teal-600/20 transition flex items-center justify-center gap-2">
                        <i class="fa-solid fa-hand-holding-heart"></i>
                        <span>ยื่นคำขอยืมอุปกรณ์นี้ทันที</span>
                    </button>
                    <button type="button" onclick="closeScanEquipModal(true)" class="px-5 py-3 rounded-xl border border-slate-300 text-slate-600 hover:bg-slate-50 text-sm font-semibold">ปิด</button>
                </div>
            `;
        } else {
            const msg = isMaintenance
                ? 'อุปกรณ์ชิ้นนี้อยู่ระหว่างซ่อมบำรุง (งดให้บริการชั่วคราว)'
                : (pendingReq
                    ? 'อุปกรณ์ชิ้นนี้มีคำขอรออนุมัติจากเจ้าหน้าที่อยู่แล้ว'
                    : `อุปกรณ์ชิ้นนี้กำลังถูกยืมใช้งานอยู่${activeReq && activeReq.endDate ? ` (กำหนดส่งคืน ${escapeHTML(activeReq.endDate)})` : ''}`);
            actionAreaHtml = `
                <div class="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 text-xs sm:text-sm text-amber-900">
                    <i class="fa-solid fa-circle-info text-amber-600 mr-1.5"></i>${msg}
                </div>
                <div class="flex justify-end">
                    <button type="button" onclick="closeScanEquipModal(true)" class="px-5 py-2.5 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 text-sm font-semibold">ตกลง</button>
                </div>
            `;
        }
    } else {
        const guestStatusNotice = isAvailable
            ? `<div class="bg-emerald-50 border border-emerald-200 rounded-2xl p-3 text-xs text-emerald-800">
                   <i class="fa-solid fa-circle-check text-emerald-600 mr-1.5"></i>อุปกรณ์พร้อมให้ยืม! กดปุ่มด้านล่างเพื่อเข้าสู่ระบบ (หรือสมัครสมาชิก) แล้วระบบจะเปิดหน้าฟอร์มยืมอุปกรณ์นี้ให้ทันที
               </div>
               <button type="button" onclick="continueBorrowAfterLogin(${eq.id})" class="w-full bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-700 hover:to-emerald-700 text-white py-3 px-5 rounded-xl text-sm font-semibold shadow-lg shadow-teal-600/20 transition flex items-center justify-center gap-2">
                   <i class="fa-solid fa-right-to-bracket"></i>
                   <span>เข้าสู่ระบบ / สมัครสมาชิก เพื่อยืมอุปกรณ์นี้</span>
               </button>`
            : `<div class="bg-amber-50 border border-amber-200 rounded-2xl p-3 text-xs text-amber-900">
                   <i class="fa-solid fa-circle-info text-amber-600 mr-1.5"></i>${isMaintenance ? 'อุปกรณ์นี้อยู่ระหว่างซ่อมบำรุง (งดให้บริการชั่วคราว)' : (pendingReq ? 'อุปกรณ์นี้มีคำขอรออนุมัติอยู่แล้ว' : `อุปกรณ์นี้กำลังถูกยืมใช้งานอยู่${activeReq && activeReq.endDate ? ` (กำหนดส่งคืน ${escapeHTML(activeReq.endDate)})` : ''}`)}
               </div>`;

        actionAreaHtml = `
            ${guestStatusNotice}
            <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
                <button type="button" onclick="continueStaffInspectAfterLogin('${escapeHTML(eq.code || String(eq.id))}')" class="text-teal-700 hover:text-teal-900 font-semibold hover:underline">
                    🧑‍⚕️ เจ้าหน้าที่? กดเข้าสู่ระบบเพื่อตรวจสอบ / รับคืน
                </button>
                <button type="button" onclick="closeScanEquipModal(true)" class="px-4 py-2 rounded-xl border border-slate-300 text-slate-600 hover:bg-slate-50 font-semibold">ปิดหน้าต่าง</button>
            </div>
        `;
    }

    bodyEl.innerHTML = `
        <div class="space-y-4">
            ${imgHtml}
            <div class="flex flex-wrap items-center justify-between gap-2">
                <span class="font-mono font-bold text-xs bg-slate-100 text-slate-800 border border-slate-200 px-3 py-1 rounded-lg">${escapeHTML(eq.code)}</span>
                ${statusPill}
            </div>
            <div>
                <span class="inline-block text-[11px] font-semibold text-teal-700 bg-teal-50 border border-teal-100 px-2.5 py-0.5 rounded-md">${escapeHTML(eq.category)}</span>
                <h4 class="text-lg sm:text-xl font-bold text-slate-800 mt-1">${escapeHTML(eq.name)}</h4>
                ${eq.note ? `<p class="text-xs text-slate-600 mt-1.5 bg-slate-50 border border-slate-200/80 rounded-xl p-2.5"><i class="fa-solid fa-circle-info text-teal-600 mr-1.5"></i>${escapeHTML(eq.note)}</p>` : ''}
            </div>
            ${actionAreaHtml}
        </div>
    `;

    hydrateMediaImages(bodyEl);
    modal.classList.remove('hidden');
    modal.classList.add('flex');
}

function closeScanEquipModal(clearParam = true) {
    activeScannedEquipId = null;
    const modal = document.getElementById('scanEquipModal');
    if (modal) {
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    }
    if (clearParam) {
        clearScannedEquipQueryParam();
    }
}

function startBorrowFromScannedEquipment(equipId) {
    closeScanEquipModal(true);
    pendingBorrowEquipId = null;
    updateAuthScanBanner();
    openBorrowModal(equipId);
}

function continueBorrowAfterLogin(equipId) {
    pendingBorrowEquipId = equipId;
    closeScanEquipModal(true);
    switchAuthTab('login');
    updateAuthScanBanner();
    const userInput = document.getElementById('loginUsername');
    if (userInput) userInput.focus();
}

function continueStaffInspectAfterLogin(equipCode) {
    pendingScannedEquipParam = equipCode;
    pendingBorrowEquipId = null;
    updateAuthScanBanner();
    closeScanEquipModal(false);
    openStaffLoginModal();
}

function handlePendingQrActionsAfterInit() {
    updateAuthScanBanner();

    if (currentUser && currentUser.role === 'citizen' && pendingBorrowEquipId) {
        const targetId = pendingBorrowEquipId;
        pendingBorrowEquipId = null;
        clearScannedEquipQueryParam();
        updateAuthScanBanner();
        const eq = equipments.find(e => e.id === targetId);
        if (eq && eq.status === 'available' && !hasPendingRequestForEquipment(eq.id)) {
            openBorrowModal(eq.id);
        } else if (eq) {
            openScannedEquipmentModal(eq);
        }
        return;
    }

    if (pendingScannedEquipParam) {
        const eq = findEquipmentByScanParam(pendingScannedEquipParam);
        if (eq) {
            openScannedEquipmentModal(eq);
        }
    }
}

function refreshScannedQrModalOnCloudSync() {
    updateAuthScanBanner();
    const scanModal = document.getElementById('scanEquipModal');
    const isScanOpen = scanModal && !scanModal.classList.contains('hidden');

    if (isScanOpen && activeScannedEquipId) {
        const refreshed = equipments.find(e => e.id === activeScannedEquipId);
        if (refreshed) {
            openScannedEquipmentModal(refreshed);
        }
        return;
    }

    if (pendingScannedEquipParam && !pendingBorrowEquipId) {
        const eq = findEquipmentByScanParam(pendingScannedEquipParam);
        if (eq) {
            openScannedEquipmentModal(eq);
        }
    }
}

// ==================== สแกนคิวอาร์โค้ดผ่านกล้อง / รูปภาพ / รหัสอุปกรณ์ ====================
let qrCameraScanner = null;
let isQrCameraRunning = false;
let qrCameraSelectionMode = 'view'; // 'view' | 'staff-borrow-select'

function extractEquipCodeFromScanText(decodedText) {
    const raw = String(decodedText || '').trim();
    if (!raw) return '';
    try {
        if (/^https?:\/\//i.test(raw) || raw.includes('?equip=')) {
            const urlObj = new URL(raw, window.location.origin);
            const param = (urlObj.searchParams.get('equip') || '').trim();
            if (param) return param;
        }
    } catch (_) {
        const match = raw.match(/[?&]equip=([^&#]+)/i);
        if (match && match[1]) {
            try {
                return decodeURIComponent(match[1]).trim();
            } catch (__) {
                return match[1].trim();
            }
        }
    }
    return raw;
}

async function stopQrCameraScanner() {
    if (qrCameraScanner && isQrCameraRunning) {
        try {
            await qrCameraScanner.stop();
        } catch (_) {
            // ignore stop errors if stream already closed
        }
    }
    isQrCameraRunning = false;
    if (qrCameraScanner) {
        try {
            qrCameraScanner.clear();
        } catch (_) {
            // ignore clear errors
        }
        qrCameraScanner = null;
    }
}

function closeQrCameraScannerModal() {
    stopQrCameraScanner();
    qrCameraSelectionMode = 'view';
    const modal = document.getElementById('qrCameraModal');
    if (modal) {
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    }
}

function applyScannedCodeResult(code) {
    const mode = qrCameraSelectionMode;
    closeQrCameraScannerModal();

    if (mode === 'staff-borrow-select') {
        const eq = findEquipmentByScanParam(code);
        if (!eq) {
            Swal.fire('ไม่พบอุปกรณ์', `ไม่พบข้อมูลอุปกรณ์สำหรับรหัส "${code}"`, 'warning');
            return;
        }
        if (eq.status !== 'available' || hasPendingRequestForEquipment(eq.id)) {
            Swal.fire('ไม่สามารถเลือกอุปกรณ์นี้ได้', `อุปกรณ์ ${eq.code} (${eq.name}) มีสถานะ "${equipmentStatusLabel(eq.status)}" หรือมีคำขอรออนุมัติอยู่แล้ว`, 'error');
            return;
        }
        const selectEl = document.getElementById('sbEquipId');
        if (selectEl) {
            selectEl.value = String(eq.id);
        }
        Swal.fire({
            toast: true,
            position: 'top-end',
            icon: 'success',
            title: `เลือก [${eq.code}] ${eq.name} แล้ว`,
            timer: 2000,
            showConfirmButton: false
        });
        return;
    }

    openScannedEquipmentModal(code);
}

function handleDecodedQrText(decodedText) {
    const code = extractEquipCodeFromScanText(decodedText);
    if (!code) return;
    applyScannedCodeResult(code);
}

function openQrScannerForStaffBorrow() {
    openQrCameraScannerModal('staff-borrow-select');
}

async function openQrCameraScannerModal(mode = 'view') {
    qrCameraSelectionMode = (mode === 'staff-borrow-select' || mode === 'staff-counter-return') ? mode : 'view';
    const modal = document.getElementById('qrCameraModal');
    const statusEl = document.getElementById('qrCameraStatus');
    const readerEl = document.getElementById('qrCameraReader');
    const manualInput = document.getElementById('manualQrCodeInput');
    const fileInput = document.getElementById('qrImageUploadInput');
    if (!modal || !readerEl) return;

    await stopQrCameraScanner();
    readerEl.innerHTML = '';
    if (manualInput) manualInput.value = '';
    if (fileInput) fileInput.value = '';
    if (statusEl) {
        statusEl.className = 'text-xs text-teal-800 bg-teal-50 border border-teal-200 rounded-xl px-3 py-2';
        statusEl.innerHTML = qrCameraSelectionMode === 'staff-counter-return'
            ? '<i class="fa-solid fa-qrcode mr-1.5"></i>สแกน QR Code บนอุปกรณ์เพื่อ <b>รับคืนอุปกรณ์ทันที</b> หรือตรวจสอบสถานะอุปกรณ์'
            : '<i class="fa-solid fa-camera mr-1.5"></i>กำลังเปิดกล้องเพื่อสแกน QR Code... กรุณาส่องไปที่สติกเกอร์บนอุปกรณ์';
    }

    modal.classList.remove('hidden');
    modal.classList.add('flex');

    if (typeof Html5Qrcode === 'undefined') {
        if (statusEl) {
            statusEl.className = 'text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2';
            statusEl.innerHTML = '<i class="fa-solid fa-triangle-exclamation mr-1.5"></i>ไม่สามารถโหลดโมดูลกล้องสแกนได้ กรุณาพิมพ์รหัสอุปกรณ์ด้านล่างแทน';
        }
        return;
    }

    try {
        qrCameraScanner = new Html5Qrcode('qrCameraReader');
        await qrCameraScanner.start(
            { facingMode: 'environment' },
            { fps: 10, qrbox: { width: 220, height: 220 } },
            (decodedText) => {
                handleDecodedQrText(decodedText);
            },
            () => {
                // ignore frame decode misses while scanning
            }
        );
        isQrCameraRunning = true;
    } catch (_) {
        isQrCameraRunning = false;
        if (statusEl) {
            statusEl.className = 'text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2';
            statusEl.innerHTML = '<i class="fa-solid fa-camera-slash mr-1.5"></i>ไม่สามารถเปิดกล้องได้ (อาจยังไม่อนุญาตกล้องหรือเครื่องไม่มีกล้อง) — สามารถอัปโหลดรูป QR Code หรือพิมพ์รหัสอุปกรณ์ด้านล่างแทนได้ครับ';
        }
    }
}

async function handleQrImageUpload(event) {
    const file = event && event.target && event.target.files ? event.target.files[0] : null;
    if (!file) return;

    const statusEl = document.getElementById('qrCameraStatus');
    if (typeof Html5Qrcode === 'undefined') {
        Swal.fire('ไม่พร้อมใช้งาน', 'ไม่สามารถโหลดตัวอ่าน QR Code จากรูปภาพได้ กรุณาพิมพ์รหัสอุปกรณ์แทน', 'warning');
        return;
    }

    try {
        await stopQrCameraScanner();
        const fileScanner = new Html5Qrcode('qrCameraReader');
        const decoded = await fileScanner.scanFile(file, false);
        try { fileScanner.clear(); } catch (_) { /* ignore */ }
        handleDecodedQrText(decoded);
    } catch (_) {
        if (statusEl) {
            statusEl.className = 'text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2';
            statusEl.innerHTML = '<i class="fa-solid fa-circle-xmark mr-1.5"></i>ไม่พบ QR Code ในรูปภาพที่เลือก กรุณาลองรูปอื่นที่คมชัดขึ้น หรือพิมพ์รหัสอุปกรณ์ด้านล่าง';
        }
    } finally {
        if (event && event.target) event.target.value = '';
    }
}

function handleManualQrCodeSubmit(e) {
    if (e) e.preventDefault();
    const input = document.getElementById('manualQrCodeInput');
    const code = input ? extractEquipCodeFromScanText(input.value) : '';
    if (!code) {
        Swal.fire('กรุณากรอกรหัสอุปกรณ์', 'เช่น BED-001, WHC-001, OXY-001', 'warning');
        return;
    }
    applyScannedCodeResult(code);
}

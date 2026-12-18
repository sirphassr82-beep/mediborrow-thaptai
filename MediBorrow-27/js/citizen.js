// ระบบฝั่งประชาชน / ผู้ยืม
let activeCategoryFilter = 'ทั้งหมด';
let activeSearchQuery = '';

let map, marker, streetLayer, satLayer;
let selectedLat = 12.528500;
let selectedLng = 99.898000;
let uploadedDocBase64 = '';

function createStreetTileLayer() {
    return L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', {
        attribution: 'Tiles © Esri (เส้นทางถนน)',
        maxZoom: 19
    });
}

function createSatelliteTileLayer() {
    return L.layerGroup([
        L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
            attribution: 'Tiles © Esri (ภาพถ่ายดาวเทียม)',
            maxZoom: 19
        }),
        L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', {
            maxZoom: 19
        })
    ]);
}

function matchesCategoryFilter(eq, filterCat) {
    if (filterCat === 'ทั้งหมด') return true;
    const cat = eq.category || '';
    const name = eq.name || '';
    if (filterCat === 'เตียง') return isHospitalBedEquipment(eq);
    if (filterCat === 'รถเข็น') return isWheelchairEquipment(eq);
    if (filterCat === 'ถังออกซิเจน') return cat.includes('ออกซิเจน') || name.includes('ออกซิเจน');
    if (filterCat === 'ไม้เท้า') return isWalkerOrCaneEquipment(eq);
    if (filterCat === 'อื่นๆ') return !isHospitalBedEquipment(eq) && !isWheelchairEquipment(eq) && !cat.includes('ออกซิเจน') && !isWalkerOrCaneEquipment(eq);
    return cat === filterCat;
}

function selectCategoryFilter(cat) {
    activeCategoryFilter = cat;
    document.querySelectorAll('#categoryFilterBar button').forEach(btn => {
        if (btn.dataset.cat === cat) {
            btn.className = 'cat-pill-active border px-4 py-1.5 rounded-full text-xs sm:text-sm font-semibold transition';
        } else {
            btn.className = 'cat-pill-inactive border px-4 py-1.5 rounded-full text-xs sm:text-sm font-medium transition';
        }
    });
    applyEquipmentFilters();
}

function applyEquipmentFilters() {
    const inputEl = document.getElementById('citizenSearchInput');
    const clearBtn = document.getElementById('clearSearchBtn');
    const onlyAvailEl = document.getElementById('onlyAvailableCheckbox');

    activeSearchQuery = (inputEl ? inputEl.value : '').trim().toLowerCase();
    const onlyAvailable = onlyAvailEl ? onlyAvailEl.checked : false;

    if (clearBtn) {
        clearBtn.classList.toggle('hidden', !activeSearchQuery);
    }

    const availableTotal = equipments.filter(e => e.status === 'available' && !hasPendingRequestForEquipment(e.id)).length;
    const countBadge = document.getElementById('availableCountBadge');
    if (countBadge) {
        countBadge.innerText = `พร้อมยืม ${availableTotal} รายการ`;
    }

    const filtered = equipments.filter(eq => {
        const isPendingHold = hasPendingRequestForEquipment(eq.id);
        const canBorrow = eq.status === 'available' && !isPendingHold;
        if (onlyAvailable && !canBorrow) return false;
        if (!matchesCategoryFilter(eq, activeCategoryFilter)) return false;
        if (!activeSearchQuery) return true;
        const haystack = `${eq.name} ${eq.code} ${eq.category}`.toLowerCase();
        return haystack.includes(activeSearchQuery);
    });

    const resultText = document.getElementById('filteredResultText');
    if (resultText) {
        const catLabel = activeCategoryFilter === 'ทั้งหมด' ? 'ทุกหมวดหมู่' : `หมวดหมู่ "${activeCategoryFilter}"`;
        const availLabel = onlyAvailable ? ' • เฉพาะพร้อมให้ยืม' : '';
        const searchLabel = activeSearchQuery ? ` • คำค้นหา "${activeSearchQuery}"` : '';
        resultText.innerText = `แสดง ${filtered.length} จาก ${equipments.length} รายการ (${catLabel}${availLabel}${searchLabel})`;
    }

    const grid = document.getElementById('citizenEquipmentGrid');
    if (filtered.length === 0) {
        grid.innerHTML = `
            <div class="col-span-full bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
                <i class="fa-solid fa-magnifying-glass text-3xl text-slate-300"></i>
                <p class="font-semibold text-slate-700">ไม่พบอุปกรณ์ที่ตรงกับเงื่อนไขการค้นหา</p>
                <p class="text-xs text-slate-500">ลองเปลี่ยนคำค้นหา ล้างช่องค้นหา หรือเลือกหมวดหมู่ "ทั้งหมด"</p>
            </div>
        `;
        return;
    }

    grid.innerHTML = filtered.map(eq => {
        const isPendingHold = hasPendingRequestForEquipment(eq.id);
        const isAvailable = eq.status === 'available' && !isPendingHold;
        const isMaintenance = eq.status === 'maintenance';

        let badgeClass = 'status-yellow';
        let badgeText = 'กำลังยืมอยู่';
        let dotColor = 'bg-amber-500';
        let borderClass = 'border-amber-200/80 hover:border-amber-300';
        let topStrip = 'from-amber-400 via-orange-400 to-yellow-400';
        let actionBtn = `
            <button disabled class="w-full bg-slate-100 text-slate-400 font-medium py-2.5 rounded-xl text-sm cursor-not-allowed">
                ถูกยืมใช้งานอยู่
            </button>
        `;

        if (isMaintenance) {
            badgeClass = 'status-red';
            badgeText = 'ชำรุด / ซ่อมบำรุง';
            dotColor = 'bg-rose-600';
            borderClass = 'border-rose-200/80 hover:border-rose-300';
            topStrip = 'from-rose-400 via-pink-500 to-red-500';
            actionBtn = `
                <button disabled class="w-full bg-rose-50 text-rose-400 border border-rose-100 font-medium py-2.5 rounded-xl text-sm cursor-not-allowed">
                    <i class="fa-solid fa-wrench mr-1"></i> งดให้บริการชั่วคราว
                </button>
            `;
        } else if (isPendingHold) {
            badgeClass = 'bg-gradient-to-r from-sky-50 to-blue-50 text-blue-700 border border-blue-200';
            badgeText = 'มีคำขอรออนุมัติ';
            dotColor = 'bg-blue-600';
            borderClass = 'border-blue-200/80 hover:border-blue-300';
            topStrip = 'from-sky-400 via-blue-500 to-indigo-500';
            actionBtn = `
                <button disabled class="w-full bg-blue-50 text-blue-500 border border-blue-100 font-medium py-2.5 rounded-xl text-sm cursor-not-allowed">
                    <i class="fa-solid fa-hourglass-half mr-1"></i> รอเจ้าหน้าที่ตรวจสอบคำขอ
                </button>
            `;
        } else if (isAvailable) {
            badgeClass = 'status-green';
            badgeText = 'พร้อมใช้งาน (ยืมได้)';
            dotColor = 'bg-emerald-500 animate-pulse';
            borderClass = 'border-teal-200/80 hover:border-teal-300';
            topStrip = 'from-teal-400 via-emerald-400 to-cyan-400';
            actionBtn = `
                <button onclick="openBorrowModal(${eq.id})" class="btn-shimmer w-full bg-gradient-to-r from-teal-500 via-emerald-500 to-cyan-600 hover:from-teal-600 hover:via-emerald-600 hover:to-cyan-700 text-white font-semibold py-2.5 rounded-xl text-sm transition duration-200 shadow-lg shadow-teal-500/25 hover:shadow-xl hover:shadow-teal-500/30 flex items-center justify-center gap-1.5">
                    <i class="fa-solid fa-hand-holding-heart"></i> <span>ยื่นคำขอยืมอุปกรณ์นี้</span>
                </button>
            `;
        }

        const eqImg = getEquipmentImage(eq);
        const mediaRef = getEquipmentMediaRef(eq);
        const refAttr = mediaRef ? `data-media-ref="${escapeHTML(mediaRef)}"` : '';
        const safeName = escapeHTML(eq.name);
        const safeCode = escapeHTML(eq.code);
        const safeCat = escapeHTML(eq.category);
        const safeNote = eq.note ? `<p class="text-[11px] text-slate-500 mt-1.5 line-clamp-2 leading-relaxed"><i class="fa-solid fa-circle-info mr-1 text-teal-600"></i>${escapeHTML(eq.note)}</p>` : '';

        const mediaHtml = eqImg
            ? `<div class="w-full h-40 rounded-2xl bg-gradient-to-br from-teal-50/75 via-white to-cyan-50/70 flex items-center justify-center mb-3.5 border border-teal-100/70 overflow-hidden p-3 group relative">
                   <div class="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(20,184,166,0.08),transparent_68%)] pointer-events-none"></div>
                   <img src="${eqImg}" ${refAttr} alt="${safeName}" class="relative z-10 max-h-full max-w-full object-contain group-hover:scale-105 transition duration-300 drop-shadow-sm" onerror="this.classList.add('hidden'); this.nextElementSibling.classList.remove('hidden');">
                   <div class="hidden w-full h-full rounded-xl bg-slate-50 flex items-center justify-center"><i class="fa-solid ${getCategoryIcon(eq.category)} text-4xl"></i></div>
               </div>`
            : `<div class="w-full h-40 rounded-2xl bg-gradient-to-br from-teal-50/70 to-cyan-50/60 flex items-center justify-center mb-3.5 border border-teal-100/70">
                   <i class="fa-solid ${getCategoryIcon(eq.category)} text-4xl"></i>
               </div>`;

        return `
            <div class="bg-white/95 backdrop-blur-sm rounded-3xl shadow-[0_10px_28px_-12px_rgba(13,148,136,0.16)] border ${borderClass} overflow-hidden flex flex-col justify-between hover:shadow-[0_20px_40px_-14px_rgba(13,148,136,0.26)] hover:-translate-y-1.5 transition-all duration-300">
                <div>
                    <div class="h-1.5 bg-gradient-to-r ${topStrip}"></div>
                    <div class="p-5 pb-0">
                        <div class="flex justify-between items-center mb-3 gap-2">
                            <span class="text-[11px] font-mono font-semibold bg-slate-100/90 text-slate-700 border border-slate-200/80 px-2.5 py-1 rounded-lg">${safeCode}</span>
                            <span class="text-[11px] font-semibold px-2.5 py-1 rounded-full flex items-center ${badgeClass}">
                                <span class="w-2 h-2 rounded-full ${dotColor} mr-1.5 shrink-0"></span>${badgeText}
                            </span>
                        </div>
                        ${mediaHtml}
                        <span class="inline-block text-[11px] text-teal-700 bg-gradient-to-r from-teal-50 to-emerald-50 border border-teal-100 px-2.5 py-0.5 rounded-full font-semibold">${safeCat}</span>
                        <h3 class="font-bold text-slate-800 text-base mt-1.5 leading-snug">${safeName}</h3>
                        ${safeNote}
                    </div>
                </div>
                <div class="p-5 pt-4 mt-4 border-t border-slate-100/90">
                    ${actionBtn}
                </div>
            </div>
        `;
    }).join('');

    hydrateMediaImages(grid);
}

function clearCitizenSearch() {
    const inputEl = document.getElementById('citizenSearchInput');
    if (inputEl) {
        inputEl.value = '';
        inputEl.focus();
    }
    applyEquipmentFilters();
}

function refreshCitizenEquipment() {
    equipments = loadJSONFromStorage(STORAGE_KEYS.EQUIPMENTS, LEGACY_KEYS.EQUIPMENTS, equipments);
    requests = loadJSONFromStorage(STORAGE_KEYS.REQUESTS, LEGACY_KEYS.REQUESTS, requests);
    renderCitizenView();
    Swal.fire({
        title: 'อัปเดตข้อมูลล่าสุดแล้ว',
        icon: 'success',
        timer: 1000,
        showConfirmButton: false
    });
}

function renderCitizenView() {
    applyEquipmentFilters();

    const myReqs = requests.filter(r => r.username === currentUser.username);
    const myOverdueReqs = myReqs.filter(r => isRequestOverdue(r));

    const overdueBanner = document.getElementById('citizenOverdueBanner');
    if (overdueBanner) {
        if (myOverdueReqs.length > 0) {
            const listHtml = myOverdueReqs.map(r =>
                `<li><b>${escapeHTML(r.equipName)}</b> (${escapeHTML(r.equipCode)}) — ครบกำหนด ${escapeHTML(r.endDate)} (เกินมาแล้ว <b>${getOverdueDays(r.endDate)} วัน</b>)</li>`
            ).join('');
            document.getElementById('citizenOverdueList').innerHTML = listHtml;
            overdueBanner.classList.remove('hidden');
        } else {
            overdueBanner.classList.add('hidden');
        }
    }

    const tbody = document.getElementById('citizenHistoryTable');
    tbody.innerHTML = myReqs.length === 0
        ? `<tr><td colspan="6" class="p-6 text-center text-slate-400">ยังไม่มีประวัติการยืมอุปกรณ์</td></tr>`
        : myReqs.map(r => {
            const overdue = isRequestOverdue(r);
            const overdueDays = overdue ? getOverdueDays(r.endDate) : 0;

            let statusBadge = '';
            if (r.status === 'pending') {
                statusBadge = '<span class="px-2.5 py-1 rounded-full text-xs bg-blue-100 text-blue-700 font-medium">รออนุมัติจากเจ้าหน้าที่</span>';
            } else if (r.status === 'approved' && overdue) {
                statusBadge = `<span class="px-2.5 py-1 rounded-full text-xs status-red font-semibold inline-flex items-center gap-1"><i class="fa-solid fa-triangle-exclamation"></i> เกินกำหนดคืน ${overdueDays} วัน</span>`;
            } else if (r.status === 'approved') {
                statusBadge = '<span class="px-2.5 py-1 rounded-full text-xs status-yellow font-medium">อนุมัติแล้ว (กำลังยืม)</span>';
            } else if (r.status === 'returned') {
                statusBadge = '<span class="px-2.5 py-1 rounded-full text-xs bg-slate-200 text-slate-700 font-medium">ส่งคืนเรียบร้อย</span>';
            } else if (r.status === 'rejected') {
                statusBadge = '<span class="px-2.5 py-1 rounded-full text-xs status-red font-medium">ไม่อนุมัติ</span>';
            } else if (r.status === 'cancelled') {
                statusBadge = '<span class="px-2.5 py-1 rounded-full text-xs status-gray font-medium">ยกเลิกคำขอแล้ว</span>';
            }

            const noteLine = r.symptomNote ? `<br><span class="text-teal-700">หมายเหตุ: ${escapeHTML(r.symptomNote)}</span>` : '';
            const rejectLine = r.rejectReason ? `<br><span class="text-red-600 font-medium">เหตุผลที่ไม่อนุมัติ: ${escapeHTML(r.rejectReason)}</span>` : '';

            const cancelBtn = r.status === 'pending'
                ? `<button onclick="cancelMyRequest(${r.id})" class="bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 px-3 py-1.5 rounded-lg text-xs font-medium transition">
                       <i class="fa-solid fa-xmark mr-1"></i> ยกเลิกคำขอ
                   </button>`
                : '';

            return `
                <tr class="hover:bg-teal-50/35 transition-colors ${overdue ? 'bg-red-50/40' : ''}">
                    <td class="p-4 font-semibold text-slate-800">${escapeHTML(r.equipName)} <span class="text-xs font-mono bg-slate-100 text-slate-600 px-2 py-0.5 rounded-md ml-1">${escapeHTML(r.equipCode)}</span></td>
                    <td class="p-4 text-xs font-mono text-slate-600">${escapeHTML(r.startDate)} <br>ถึง ${escapeHTML(r.endDate)}</td>
                    <td class="p-4 text-xs text-slate-600">${escapeHTML(r.addressNote)}<br><span class="font-mono text-teal-600">(${Number(r.lat).toFixed(4)}, ${Number(r.lng).toFixed(4)})</span>${noteLine}${rejectLine}</td>
                    <td class="p-4"><button type="button" class="text-xs font-medium text-teal-700 bg-teal-50 hover:bg-teal-100 border border-teal-200/80 px-2.5 py-1 rounded-lg transition" onclick="viewDocOnly(${r.id})"><i class="fa-regular fa-image mr-1"></i>ดูรูปเอกสาร</button></td>
                    <td class="p-4">${statusBadge}</td>
                    <td class="p-4 text-center">
                        <div class="flex flex-wrap justify-center gap-1.5">
                            <button onclick="openPrintRequestSlip(${r.id})" class="bg-teal-50 hover:bg-teal-100 text-teal-700 border border-teal-200 px-3 py-1.5 rounded-xl text-xs font-semibold transition">
                                <i class="fa-solid fa-print mr-1"></i> พิมพ์ใบขอยืม
                            </button>
                            ${cancelBtn}
                        </div>
                    </td>
                </tr>
            `;
        }).join('');
}

function cancelMyRequest(reqId) {
    const req = requests.find(r => r.id === reqId && r.username === currentUser.username);
    if (!req || req.status !== 'pending') return;

    Swal.fire({
        title: 'ยืนยันยกเลิกคำขอยืม?',
        text: `คุณต้องการยกเลิกคำขอยืม "${req.equipName}" ใช่หรือไม่`,
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#ef4444',
        confirmButtonText: 'ยืนยันยกเลิกคำขอ',
        cancelButtonText: 'กลับ'
    }).then((result) => {
        if (result.isConfirmed) {
            req.status = 'cancelled';
            saveData();
            renderCitizenView();
            Swal.fire('ยกเลิกคำขอแล้ว', 'คุณสามารถยื่นคำขออุปกรณ์อื่นได้ทันที', 'success');
        }
    });
}

// --- แผนที่ฝั่งประชาชน ---
function setMapLayer(mode) {
    if (!map) return;
    const btnStreet = document.getElementById('btnStreetView');
    const btnSat = document.getElementById('btnSatelliteView');

    if (mode === 'satellite') {
        if (map.hasLayer(streetLayer)) map.removeLayer(streetLayer);
        if (!map.hasLayer(satLayer)) map.addLayer(satLayer);
        btnSat.className = "layer-btn-active border px-3 py-1 rounded-lg text-xs font-semibold transition";
        btnStreet.className = "layer-btn-inactive border px-3 py-1 rounded-lg text-xs font-semibold transition";
    } else {
        if (map.hasLayer(satLayer)) map.removeLayer(satLayer);
        if (!map.hasLayer(streetLayer)) map.addLayer(streetLayer);
        btnStreet.className = "layer-btn-active border px-3 py-1 rounded-lg text-xs font-semibold transition";
        btnSat.className = "layer-btn-inactive border px-3 py-1 rounded-lg text-xs font-semibold transition";
    }
}

function searchLocationInHuaHin() {
    const query = document.getElementById('mapSearchInput').value.trim();
    if (!query) {
        Swal.fire('กรอกคำค้นหา', 'กรุณาพิมพ์ชื่อสถานที่ หมู่บ้าน ถนน หรือตำบลใน อ.หัวหิน', 'info');
        return;
    }

    const searchText = query.includes('หัวหิน') ? query : `${query} หัวหิน ประจวบคีรีขันธ์ ประเทศไทย`;
    Swal.fire({ title: 'กำลังค้นหาตำแหน่งใน อ.หัวหิน...', didOpen: () => Swal.showLoading() });

    fetch(`https://nominatim.openstreetmap.org/search?format=json&countrycodes=th&limit=1&q=${encodeURIComponent(searchText)}`)
        .then(res => res.json())
        .then(data => {
            Swal.close();
            if (data && data.length > 0) {
                const lat = parseFloat(data[0].lat);
                const lng = parseFloat(data[0].lon);
                map.setView([lat, lng], 16);
                marker.setLatLng([lat, lng]);
                updateCoordsDisplay(lat, lng);
                Swal.fire({
                    title: 'พบตำแหน่งแล้ว!',
                    text: data[0].display_name,
                    icon: 'success',
                    timer: 1800,
                    showConfirmButton: false
                });
            } else {
                Swal.fire('ไม่พบสถานที่', 'ลองระบุชื่อหมู่บ้าน ตำบล หรือจุดสังเกตใน อ.หัวหิน แล้วคลิก/ลากหมุดบนแผนที่ได้เลย', 'warning');
            }
        })
        .catch(() => {
            Swal.close();
            Swal.fire('ค้นหาไม่สำเร็จ', 'คุณสามารถคลิกหรือลากหมุดบนแผนที่เพื่อเลือกตำแหน่งบ้านได้โดยตรง', 'info');
        });
}

function syncBorrowEndDateMin() {
    const startInput = document.getElementById('borrowStartDate');
    const endInput = document.getElementById('borrowEndDate');
    if (!startInput || !endInput) return;
    const startVal = startInput.value || getTodayISO();
    endInput.min = startVal;
    if (endInput.value && endInput.value < startVal) {
        endInput.value = startVal;
    }
}

function openBorrowModal(equipId) {
    const eq = equipments.find(e => e.id === equipId);
    if (!eq) return;

    if (eq.status !== 'available' || hasPendingRequestForEquipment(eq.id)) {
        Swal.fire('ไม่สามารถยืมได้ในขณะนี้', 'อุปกรณ์นี้ถูกยืมอยู่ ชำรุด หรือมีผู้ส่งคำขอรออนุมัติแล้ว', 'warning');
        return;
    }

    document.getElementById('borrowForm').reset();
    uploadedDocBase64 = '';
    document.getElementById('borrowEquipId').value = eq.id;
    document.getElementById('borrowEquipName').innerText = eq.name;
    document.getElementById('borrowEquipCode').innerText = eq.code;
    document.getElementById('docPreviewContainer').classList.add('hidden');

    const thumbBox = document.getElementById('borrowEquipThumb');
    const eqImg = getEquipmentImage(eq);
    const mediaRef = getEquipmentMediaRef(eq);
    if (thumbBox) {
        thumbBox.innerHTML = (eqImg || mediaRef)
            ? `<img src="${eqImg || SAMPLE_DOC_IMG}" ${mediaRef ? `data-media-ref="${escapeHTML(mediaRef)}"` : ''} alt="${escapeHTML(eq.name)}" class="max-h-full max-w-full object-contain p-1">`
            : `<i class="fa-solid ${getCategoryIcon(eq.category)} text-xl"></i>`;
        hydrateMediaImages(thumbBox);
    }

    if (currentUser && currentUser.address) {
        document.getElementById('borrowAddressNote').value = currentUser.address;
    }

    const today = getTodayISO();
    const startEl = document.getElementById('borrowStartDate');
    const endEl = document.getElementById('borrowEndDate');
    startEl.min = today;
    startEl.value = today;

    // ค่าเริ่มต้นกำหนดคืน 14 วันถัดไป
    const defaultEnd = new Date();
    defaultEnd.setDate(defaultEnd.getDate() + 14);
    const ey = defaultEnd.getFullYear();
    const em = String(defaultEnd.getMonth() + 1).padStart(2, '0');
    const ed = String(defaultEnd.getDate()).padStart(2, '0');
    endEl.min = today;
    endEl.value = `${ey}-${em}-${ed}`;

    const modal = document.getElementById('borrowModal');
    modal.classList.remove('hidden');
    modal.classList.add('flex');

    setTimeout(() => {
        if (!map) {
            streetLayer = createStreetTileLayer();
            satLayer = createSatelliteTileLayer();

            map = L.map('map', {
                center: [selectedLat, selectedLng],
                zoom: 14,
                layers: [streetLayer]
            });

            marker = L.marker([selectedLat, selectedLng], { draggable: true }).addTo(map);

            marker.on('dragend', function () {
                const pos = marker.getLatLng();
                updateCoordsDisplay(pos.lat, pos.lng);
            });

            map.on('click', function (e) {
                marker.setLatLng(e.latlng);
                updateCoordsDisplay(e.latlng.lat, e.latlng.lng);
            });
        } else {
            map.invalidateSize();
            map.setView([selectedLat, selectedLng], 14);
            marker.setLatLng([selectedLat, selectedLng]);
        }
    }, 200);
}

function updateCoordsDisplay(lat, lng) {
    selectedLat = lat;
    selectedLng = lng;
    document.getElementById('latDisplay').innerText = lat.toFixed(6);
    document.getElementById('lngDisplay').innerText = lng.toFixed(6);
}

function getCurrentGPS() {
    if (!navigator.geolocation) {
        Swal.fire('ไม่รองรับ', 'เบราว์เซอร์ของคุณไม่รองรับการดึงพิกัด GPS', 'warning');
        return;
    }
    Swal.fire({ title: 'กำลังค้นหาตำแหน่ง GPS...', didOpen: () => Swal.showLoading() });
    navigator.geolocation.getCurrentPosition(
        (pos) => {
            Swal.close();
            const lat = pos.coords.latitude;
            const lng = pos.coords.longitude;
            map.setView([lat, lng], 16);
            marker.setLatLng([lat, lng]);
            updateCoordsDisplay(lat, lng);
            Swal.fire('สำเร็จ!', 'ปักหมุดตำแหน่งปัจจุบันของคุณเรียบร้อยแล้ว', 'success');
        },
        () => {
            Swal.close();
            Swal.fire('ไม่สามารถดึงพิกัดได้', 'กรุณากดอนุญาตการเข้าถึงตำแหน่ง ค้นหาชื่อสถานที่ หรือคลิกลากหมุดบนแผนที่ด้วยตนเอง', 'info');
        }
    );
}

function previewDocument(event) {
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
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, width, height);
            uploadedDocBase64 = canvas.toDataURL('image/jpeg', 0.68);
            document.getElementById('docPreviewImg').src = uploadedDocBase64;
            document.getElementById('docPreviewContainer').classList.remove('hidden');
        };
        img.onerror = function () {
            uploadedDocBase64 = e.target.result;
            document.getElementById('docPreviewImg').src = uploadedDocBase64;
            document.getElementById('docPreviewContainer').classList.remove('hidden');
        };
        img.src = e.target.result;
    };
    reader.readAsDataURL(file);
}

function closeBorrowModal() {
    document.getElementById('borrowModal').classList.add('hidden');
    document.getElementById('borrowModal').classList.remove('flex');
}

async function submitBorrowRequest(e) {
    e.preventDefault();
    const equipId = parseInt(document.getElementById('borrowEquipId').value, 10);
    const eq = equipments.find(item => item.id === equipId);
    if (!eq) return;

    if (eq.status !== 'available' || hasPendingRequestForEquipment(eq.id)) {
        Swal.fire('ไม่สามารถส่งคำขอได้', 'อุปกรณ์นี้มีคำขอรออนุมัติหรือถูกยืมไปแล้ว', 'error');
        closeBorrowModal();
        renderCitizenView();
        return;
    }

    const startDate = document.getElementById('borrowStartDate').value;
    const endDate = document.getElementById('borrowEndDate').value;
    const symptomNote = document.getElementById('borrowSymptomNote').value.trim();
    const addressNote = document.getElementById('borrowAddressNote').value.trim();

    if (!startDate || !endDate) {
        Swal.fire('กรอกวันที่ไม่ครบ', 'กรุณาระบุวันที่ยืมและวันที่กำหนดคืน', 'warning');
        return;
    }

    if (endDate < startDate) {
        Swal.fire('วันที่ไม่ถูกต้อง', 'วันที่กำหนดส่งคืนต้องไม่น้อยกว่าวันที่ต้องการยืม', 'error');
        return;
    }

    const docInput = document.getElementById('borrowDocFile');
    if (!uploadedDocBase64 || !docInput || !docInput.files || docInput.files.length === 0) {
        Swal.fire('กรุณาแนบเอกสาร', 'กรุณาแนบรูปถ่ายบัตรประชาชน หรือ ใบรับรองแพทย์ ก่อนส่งคำขอยืมอุปกรณ์', 'warning');
        return;
    }

    const reqId = Date.now();
    let docRef = SAMPLE_DOC_IMG;
    if (uploadedDocBase64) {
        docRef = await saveMediaToIDB(`req_${reqId}`, uploadedDocBase64);
    }

    const newReq = {
        id: reqId,
        username: currentUser.username,
        fullname: currentUser.fullname,
        equipId: eq.id,
        equipCode: eq.code,
        equipName: eq.name,
        startDate,
        endDate,
        symptomNote,
        lat: selectedLat,
        lng: selectedLng,
        addressNote,
        docImg: docRef,
        status: 'pending',
        createdAt: new Date().toISOString()
    };

    requests.unshift(newReq);
    saveData();
    if (typeof notifyNewBorrowRequest === 'function') {
        notifyNewBorrowRequest(newReq);
    }
    if (typeof dispatchLineEventNotification === 'function') {
        dispatchLineEventNotification('new_request', newReq);
    }
    closeBorrowModal();
    renderCitizenView();

    Swal.fire('ส่งคำขอยืมสำเร็จ!', 'เจ้าหน้าที่ รพ.สต. ทับใต้ จะตรวจสอบเอกสารและพิกัดบ้านของคุณเพื่ออนุมัติการยืม', 'success');
}

async function viewDocOnly(reqId) {
    const req = requests.find(r => r.id === reqId);
    const imgSrc = await resolveDocSourceAsync(req ? req.docImg : SAMPLE_DOC_IMG);
    Swal.fire({
        title: 'เอกสารหลักฐานที่แนบไว้',
        imageUrl: imgSrc,
        imageAlt: 'เอกสารแนบ',
        confirmButtonText: 'ปิด'
    });
}

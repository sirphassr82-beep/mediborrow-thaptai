// ระบบเข้าสู่ระบบ สมัครสมาชิก และจัดการข้อมูลส่วนตัว / รหัสผ่าน
function switchAuthTab(tab) {
    const loginForm = document.getElementById('loginForm');
    const registerForm = document.getElementById('registerForm');
    const tabLogin = document.getElementById('tabLogin');
    const tabRegister = document.getElementById('tabRegister');

    if (tab === 'login') {
        loginForm.classList.remove('hidden');
        registerForm.classList.add('hidden');
        tabLogin.className = "w-1/2 py-3.5 text-center font-semibold text-teal-700 border-b-2 border-teal-600 bg-gradient-to-b from-teal-50/80 to-white transition";
        tabRegister.className = "w-1/2 py-3.5 text-center font-semibold text-slate-500 hover:text-teal-600 hover:bg-slate-50/70 transition";
    } else {
        loginForm.classList.add('hidden');
        registerForm.classList.remove('hidden');
        tabRegister.className = "w-1/2 py-3.5 text-center font-semibold text-teal-700 border-b-2 border-teal-600 bg-gradient-to-b from-teal-50/80 to-white transition";
        tabLogin.className = "w-1/2 py-3.5 text-center font-semibold text-slate-500 hover:text-teal-600 hover:bg-slate-50/70 transition";
    }
}

function togglePasswordVisibility(inputId, btnEl) {
    const input = document.getElementById(inputId);
    if (!input) return;
    if (input.type === 'password') {
        input.type = 'text';
        if (btnEl) btnEl.innerText = '🙈';
    } else {
        input.type = 'password';
        if (btnEl) btnEl.innerText = '👁️';
    }
}

function openStaffLoginModal() {
    const modal = document.getElementById('staffLoginModal');
    if (!modal) return;
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    const userInput = document.getElementById('staffLoginUsername');
    if (userInput) {
        setTimeout(() => userInput.focus(), 50);
    }
}

function closeStaffLoginModal() {
    const modal = document.getElementById('staffLoginModal');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
}

function autoSelectLoginRole() {
    // Citizen login form and Staff login modal now have dedicated entry points.
}

function quickFill(role) {
    if (role === 'citizen') {
        switchAuthTab('login');
        document.getElementById('loginUsername').value = '032510123';
        document.getElementById('loginPassword').value = '123';
    } else {
        openStaffLoginModal();
        document.getElementById('staffLoginUsername').value = 'รพสต. ทับใต้';
        document.getElementById('staffLoginPassword').value = '123';
    }
}

async function hashPassword(plainText) {
    if (!plainText) return '';
    if (String(plainText).startsWith('sha256:')) return plainText;
    try {
        if (window.crypto && window.crypto.subtle && typeof TextEncoder !== 'undefined') {
            const data = new TextEncoder().encode('mediborrow_thaptai:' + plainText);
            const buf = await window.crypto.subtle.digest('SHA-256', data);
            const hex = Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
            return `sha256:${hex}`;
        }
    } catch (_) {
        // fallback if SubtleCrypto unavailable
    }
    return plainText;
}

async function verifyPassword(inputPlain, storedPassword) {
    if (!storedPassword) return false;
    if (String(storedPassword).startsWith('sha256:')) {
        const hashed = await hashPassword(inputPlain);
        return hashed === storedPassword;
    }
    return inputPlain === storedPassword;
}

async function handleRegister(e) {
    e.preventDefault();
    const fullname = document.getElementById('regFullname').value.trim();
    const idCard = document.getElementById('regIdCard').value.trim();
    const phone = document.getElementById('regPhone').value.trim();
    const houseNo = document.getElementById('regHouseNo').value.trim();
    const village = document.getElementById('regVillage').value.trim();
    const rawSubdistrict = document.getElementById('regSubdistrict').value.trim();
    const subdistrict = rawSubdistrict.replace(/^(ตำบล|ต\.)\s*/g, '');
    const password = document.getElementById('regPassword').value;

    if (!fullname) {
        Swal.fire('กรอกข้อมูลไม่ครบ', 'กรุณากรอกชื่อ - นามสกุล ผู้ป่วย หรือ ญาติผู้ดูแล', 'warning');
        return;
    }

    if (!/^\d{13}$/.test(idCard)) {
        Swal.fire(
            'เลขประจำตัวประชาชนไม่ถูกต้อง',
            `กรุณากรอกเลขประจำตัวประชาชนเป็นตัวเลขให้ครบ 13 หลักเท่านั้น (ขณะนี้กรอกมา ${idCard.length} หลัก)`,
            'error'
        );
        return;
    }

    if (!/^\d{10}$/.test(phone)) {
        Swal.fire(
            'เบอร์โทรศัพท์ไม่ถูกต้อง',
            `กรุณากรอกเบอร์โทรศัพท์ติดต่อเป็นตัวเลขให้ครบ 10 หลักเท่านั้น (ขณะนี้กรอกมา ${phone.length} หลัก)`,
            'error'
        );
        return;
    }

    if (!houseNo || !village) {
        Swal.fire('กรอกที่อยู่ไม่ครบ', 'กรุณากรอกบ้านเลขที่ และ หมู่บ้าน / หมู่ที่ ให้ครบถ้วน', 'warning');
        return;
    }

    if (!ALLOWED_SUBDISTRICTS.includes(subdistrict)) {
        Swal.fire(
            'ไม่ได้อยู่ในอำเภอหัวหิน',
            `ตำบล "${rawSubdistrict || '-'}" ไม่ได้อยู่ในเขตอำเภอหัวหิน จังหวัดประจวบคีรีขันธ์\n\nกรุณาเลือกหรือกรอกเฉพาะ: หัวหิน, ห้วยสัตว์ใหญ่, หนองแก, ทับใต้, หินเหล็กไฟ, หนองพลับ หรือ บึงนคร เท่านั้น`,
            'error'
        );
        return;
    }

    if (password.length < 6) {
        Swal.fire(
            'รหัสผ่านสั้นเกินไป',
            `กรุณากำหนดรหัสผ่านอย่างน้อย 6 ตัวอักษร (ขณะนี้กรอกมา ${password.length} ตัวอักษร)`,
            'error'
        );
        return;
    }

    if (users.some(u => u.username === phone)) {
        Swal.fire('ไม่สามารถสมัครได้', 'เบอร์โทรศัพท์นี้ถูกลงทะเบียนในระบบแล้ว กรุณาเข้าสู่ระบบ', 'error');
        return;
    }

    const hashedPassword = await hashPassword(password);
    const fullAddress = `บ้านเลขที่ ${houseNo} ${village} ต.${subdistrict} อ.หัวหิน จ.ประจวบคีรีขันธ์`;

    const newUser = {
        username: phone,
        password: hashedPassword,
        fullname,
        idCard,
        address: fullAddress,
        role: 'citizen'
    };
    users.push(newUser);
    saveData();

    Swal.fire({
        title: 'สมัครสมาชิกสำเร็จ!',
        html: `ยินดีต้อนรับคุณ <b>${escapeHTML(fullname)}</b><br><span class="text-xs text-slate-500">${escapeHTML(fullAddress)}</span>`,
        icon: 'success'
    });

    document.getElementById('registerForm').reset();
    switchAuthTab('login');
    document.getElementById('loginUsername').value = phone;
    document.getElementById('loginPassword').value = password;
}

async function authenticateAndLogin(role, username, password) {
    let candidates = users.filter(u => u.username === username && u.role === role);
    if (candidates.length === 0) {
        if (role === 'citizen' && username.replace(/[-\s]/g, '') === '032510123') {
            candidates = users.filter(u => u.username === '032510123' && u.role === 'citizen');
        } else if (role === 'staff' && (username === 'รพ.สต. ทับใต้' || username === 'รพสต.ทับใต้' || username === 'รพ.สต.ทับใต้')) {
            candidates = users.filter(u => u.username === 'รพสต. ทับใต้' && u.role === 'staff');
        }
    }
    let foundUser = null;
    for (const candidate of candidates) {
        if (await verifyPassword(password, candidate.password)) {
            foundUser = candidate;
            break;
        }
    }

    if (!foundUser) {
        Swal.fire('เข้าสู่ระบบไม่สำเร็จ', 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง', 'error');
        return false;
    }

    // อัปเกรดรหัสผ่านเก่าที่เป็นข้อความธรรมดาให้เป็นแฮช SHA-256 อัตโนมัติ
    if (!String(foundUser.password || '').startsWith('sha256:')) {
        const upgraded = await hashPassword(password);
        if (upgraded.startsWith('sha256:')) {
            foundUser.password = upgraded;
        }
    }

    currentUser = foundUser;
    saveData();
    closeStaffLoginModal();
    initApp();
    return true;
}

async function handleLogin(e) {
    e.preventDefault();
    const username = document.getElementById('loginUsername').value.trim();
    const password = document.getElementById('loginPassword').value;
    await authenticateAndLogin('citizen', username, password);
}

async function handleStaffLogin(e) {
    e.preventDefault();
    const username = document.getElementById('staffLoginUsername').value.trim();
    const password = document.getElementById('staffLoginPassword').value;
    await authenticateAndLogin('staff', username, password);
}

function logout() {
    currentUser = null;
    saveData();
    initApp();
}

// ==================== แก้ไขโปรไฟล์และเปลี่ยนรหัสผ่าน ====================
function openProfileModal() {
    if (!currentUser) return;
    document.getElementById('profileFullname').value = currentUser.fullname || '';
    document.getElementById('profileUsername').value = currentUser.username || '';
    document.getElementById('profileIdCard').value = currentUser.idCard || '';
    document.getElementById('profileAddress').value = currentUser.address || '';
    document.getElementById('profilePosition').value = currentUser.position || '';
    document.getElementById('profilePhone').value = currentUser.phone || currentUser.username || '';

    const isStaff = currentUser.role === 'staff';
    document.getElementById('profileStaffFields').classList.toggle('hidden', !isStaff);
    document.getElementById('profileCitizenFields').classList.toggle('hidden', isStaff);

    document.getElementById('profileCurrentPassword').value = '';
    document.getElementById('profileNewPassword').value = '';
    document.getElementById('profileConfirmPassword').value = '';

    const modal = document.getElementById('profileModal');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
}

function closeProfileModal() {
    document.getElementById('profileModal').classList.add('hidden');
    document.getElementById('profileModal').classList.remove('flex');
}

async function handleSaveProfile(e) {
    e.preventDefault();
    if (!currentUser) return;

    const fullname = document.getElementById('profileFullname').value.trim();
    const idCard = document.getElementById('profileIdCard').value.trim();
    const address = document.getElementById('profileAddress').value.trim();
    const position = document.getElementById('profilePosition').value.trim();
    const phone = document.getElementById('profilePhone').value.trim();

    const curPwd = document.getElementById('profileCurrentPassword').value;
    const newPwd = document.getElementById('profileNewPassword').value;
    const confirmPwd = document.getElementById('profileConfirmPassword').value;

    if (!fullname) {
        Swal.fire('กรอกข้อมูลไม่ครบ', 'กรุณากรอกชื่อ - นามสกุล', 'warning');
        return;
    }

    if (currentUser.role === 'citizen') {
        if (!/^\d{13}$/.test(idCard)) {
            Swal.fire('เลขบัตรประชาชนไม่ถูกต้อง', 'กรุณากรอกเลขบัตรประชาชน 13 หลัก', 'error');
            return;
        }
        if (!address) {
            Swal.fire('กรอกข้อมูลไม่ครบ', 'กรุณากรอกที่อยู่ปัจจุบัน', 'warning');
            return;
        }
    } else {
        if (phone && !/^\d{9,10}$/.test(phone)) {
            Swal.fire('เบอร์โทรไม่ถูกต้อง', 'กรุณากรอกเบอร์โทรศัพท์ 9-10 หลัก', 'error');
            return;
        }
    }

    if (newPwd || confirmPwd || curPwd) {
        const curOk = await verifyPassword(curPwd, currentUser.password);
        if (!curOk) {
            Swal.fire('รหัสผ่านเดิมไม่ถูกต้อง', 'กรุณากรอกรหัสผ่านเดิมให้ถูกต้องก่อนเปลี่ยนรหัสผ่าน', 'error');
            return;
        }
        if (newPwd.length < 6) {
            Swal.fire('รหัสผ่านใหม่สั้นเกินไป', 'รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร', 'error');
            return;
        }
        if (newPwd !== confirmPwd) {
            Swal.fire('รหัสผ่านไม่ตรงกัน', 'กรุณายืนยันรหัสผ่านใหม่ให้ตรงกัน', 'error');
            return;
        }
    }

    const userIndex = users.findIndex(u => u.username === currentUser.username && u.role === currentUser.role);
    if (userIndex === -1) return;

    users[userIndex].fullname = fullname;
    if (currentUser.role === 'citizen') {
        users[userIndex].idCard = idCard;
        users[userIndex].address = address;
    } else {
        users[userIndex].position = position || 'เจ้าหน้าที่อนามัยทับใต้';
        users[userIndex].phone = phone;
    }
    if (newPwd) {
        users[userIndex].password = await hashPassword(newPwd);
    }

    // อัปเดตชื่อในคำขอยืมเดิมด้วยเพื่อให้สอดคล้องกัน
    requests.forEach(r => {
        if (r.username === currentUser.username) {
            r.fullname = fullname;
        }
    });

    currentUser = users[userIndex];
    saveData();
    closeProfileModal();
    initApp();
    Swal.fire('บันทึกสำเร็จ!', 'อัปเดตข้อมูลส่วนตัวเรียบร้อยแล้ว', 'success');
}

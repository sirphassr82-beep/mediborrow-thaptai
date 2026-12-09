// ตัวควบคุมหลักของแอปพลิเคชัน MediBorrow
function initApp() {
    const authSec = document.getElementById('authSection');
    const citizenSec = document.getElementById('citizenDashboard');
    const staffSec = document.getElementById('staffDashboard');
    const navUser = document.getElementById('navUserSection');
    const navCloudBtn = document.getElementById('navCloudBtn');
    const navStaffLoginBtn = document.getElementById('navStaffLoginBtn');
    const navCenterBadgeText = document.getElementById('navCenterBadgeText');

    if (!currentUser) {
        if (typeof stopNotificationWatchers === 'function') stopNotificationWatchers();
        authSec.classList.remove('hidden');
        citizenSec.classList.add('hidden');
        staffSec.classList.add('hidden');
        navUser.classList.add('hidden');
        navUser.classList.remove('flex');
        if (navCloudBtn) {
            navCloudBtn.classList.add('hidden');
            navCloudBtn.classList.remove('flex');
        }
        if (navStaffLoginBtn) {
            navStaffLoginBtn.classList.remove('hidden');
            navStaffLoginBtn.classList.add('flex');
        }
        navCenterBadgeText.innerText = 'ระบบยืม-คืนอุปกรณ์ทางการแพทย์ • รพ.สต. ทับใต้';
        if (typeof handlePendingQrActionsAfterInit === 'function') {
            handlePendingQrActionsAfterInit();
        }
        return;
    }

    authSec.classList.add('hidden');
    navUser.classList.remove('hidden');
    navUser.classList.add('flex');
    if (navStaffLoginBtn) {
        navStaffLoginBtn.classList.add('hidden');
        navStaffLoginBtn.classList.remove('flex');
    }
    if (navCloudBtn) {
        if (currentUser.role === 'staff') {
            navCloudBtn.classList.remove('hidden');
            navCloudBtn.classList.add('flex');
        } else {
            navCloudBtn.classList.add('hidden');
            navCloudBtn.classList.remove('flex');
        }
    }

    const displayName = (currentUser.fullname || '').replace(/^(นางสาว|นาง|นาย|คุณ)\s*/, '');
    document.getElementById('userGreeting').innerText = displayName || currentUser.username;
    document.getElementById('userRoleBadge').innerText = currentUser.role === 'citizen' ? 'ผู้ยืม' : 'เจ้าหน้าที่';

    if (currentUser.role === 'citizen') {
        navCenterBadgeText.innerText = 'หน้าบริการตรวจสอบอุปกรณ์สำหรับประชาชน • รพ.สต. ทับใต้';
        citizenSec.classList.remove('hidden');
        staffSec.classList.add('hidden');

        document.getElementById('citizenWelcomeName').innerText = `คุณ${displayName || currentUser.fullname}`;
        document.getElementById('citizenRefCode').innerText = currentUser.idCard || '-';
        const subdistrictMatch = (currentUser.address || '').match(/ต\.([^\s]+)/);
        const subdistrictText = subdistrictMatch ? `ตำบล${subdistrictMatch[1]} อ.หัวหิน` : 'ตำบลทับใต้ อ.หัวหิน';
        document.getElementById('citizenWelcomeSub').innerText = `เบอร์โทร: ${currentUser.username} • ${subdistrictText}`;

        renderCitizenView();
    } else {
        navCenterBadgeText.innerText = 'ระบบจัดการหลังบ้านสำหรับเจ้าหน้าที่ • รพ.สต. ทับใต้';
        staffSec.classList.remove('hidden');
        citizenSec.classList.add('hidden');
        switchAdminTab('requests');
        renderStaffView();
    }

    if (typeof startNotificationWatchers === 'function') {
        startNotificationWatchers();
    }
    if (typeof handlePendingQrActionsAfterInit === 'function') {
        handlePendingQrActionsAfterInit();
    }
}

document.addEventListener('DOMContentLoaded', async () => {
    await migrateInlineImagesToIDB();
    initApp();
    if (typeof startCloudSync === 'function') {
        startCloudSync();
    }
});

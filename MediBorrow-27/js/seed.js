// ข้อมูลเริ่มต้นและค่าคงที่สำหรับ MediBorrow (รพ.สต. ทับใต้)
const ALLOWED_SUBDISTRICTS = [
    'หัวหิน',
    'ห้วยสัตว์ใหญ่',
    'หนองแก',
    'ทับใต้',
    'หินเหล็กไฟ',
    'หนองพลับ',
    'บึงนคร'
];

const EQUIPMENT_CATEGORIES = [
    'ถังออกซิเจน',
    'วีลแชร์',
    'ไม้เท้า',
    'เตียงผู้ป่วย',
    'เครื่องดูดเสมหะ',
    'อื่นๆ'
];

const OXYGEN_TANK_IMG = 'https://xn--42cgb6dh6aufff8f2ac5dc7fd9m1a2kg1hc.com/wp-content/uploads/2022/05/46080129-1-800x800.jpg';
const HOSPITAL_BED_IMG = 'https://cx.lnwfile.com/_/cx/_raw/kp/51/2v.jpg';
const WHEELCHAIR_IMG = 'https://www.elifegear.com/wp-content/uploads/2019/07/D7K_1810.jpg';
const WALKER_IMG = 'https://supachokclinic.com/wp-content/uploads/2022/09/walker.jpg';

function createSampleDocImage(labelText = 'ตัวอย่างบัตรประชาชน / ใบรับรองแพทย์') {
    const safeLabel = String(labelText).replace(/[<>&"]/g, '');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="250" viewBox="0 0 400 250">
        <rect width="400" height="250" rx="12" fill="#f1f5f9" stroke="#cbd5e1" stroke-width="2"/>
        <rect x="24" y="24" width="352" height="202" rx="8" fill="#ffffff" stroke="#94a3b8" stroke-dasharray="6 4"/>
        <text x="200" y="112" text-anchor="middle" font-family="Prompt, sans-serif" font-size="16" font-weight="600" fill="#0f766e">เอกสารแนบ (หลักฐานประกอบการยืม)</text>
        <text x="200" y="140" text-anchor="middle" font-family="Prompt, sans-serif" font-size="12" fill="#64748b">${safeLabel}</text>
    </svg>`;
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

const SAMPLE_DOC_IMG = createSampleDocImage();
const FALLBACK_DOC_IMG = createSampleDocImage('ไม่สามารถโหลดรูปภาพได้ (แสดงภาพสำรอง)');

const defaultStaffRoster = [
    {
        username: 'เตชินี.11',
        password: '123',
        fullname: 'นางสาวเตชินี บุษภา',
        position: 'เจ้าหน้าที่สาธารณสุข (Staff)',
        staffRole: 'staff',
        phone: '032510123',
        idCard: '0000000000000',
        address: 'รพ.สต. ทับใต้ ต.ทับใต้ อ.หัวหิน จ.ประจวบคีรีขันธ์',
        role: 'staff',
        createdAt: '2026-09-07T09:00:00'
    },
    {
        username: 'อารีซา.10',
        password: '123',
        fullname: 'นางสาวอารีซา ยูโซ๊ะ',
        position: 'เจ้าหน้าที่สาธารณสุข (Staff)',
        staffRole: 'staff',
        phone: '032510123',
        idCard: '0000000000000',
        address: 'รพ.สต. ทับใต้ ต.ทับใต้ อ.หัวหิน จ.ประจวบคีรีขันธ์',
        role: 'staff',
        createdAt: '2026-09-07T09:00:00'
    },
    {
        username: 'สุดารัตน์.99',
        password: '123',
        fullname: 'นางสาวสุดารัตน์ วันทองสุข',
        position: 'เจ้าหน้าที่สาธารณสุข (Staff)',
        staffRole: 'staff',
        phone: '032510123',
        idCard: '0000000000000',
        address: 'รพ.สต. ทับใต้ ต.ทับใต้ อ.หัวหิน จ.ประจวบคีรีขันธ์',
        role: 'staff',
        createdAt: '2026-09-07T09:00:00'
    },
    {
        username: 'ลักษิกา.88',
        password: '123',
        fullname: 'นางสาวลักษิกา ไชยสิทธิ์',
        position: 'เจ้าหน้าที่สาธารณสุข (Staff)',
        staffRole: 'staff',
        phone: '032510123',
        idCard: '0000000000000',
        address: 'รพ.สต. ทับใต้ ต.ทับใต้ อ.หัวหิน จ.ประจวบคีรีขันธ์',
        role: 'staff',
        createdAt: '2026-09-07T09:00:00'
    },
    {
        username: 'กมลลักษณ์.77',
        password: '123',
        fullname: 'นางสาวกมลลักษณ์ เกดแก้ว',
        position: 'เจ้าหน้าที่สาธารณสุข (Staff)',
        staffRole: 'staff',
        phone: '032510123',
        idCard: '0000000000000',
        address: 'รพ.สต. ทับใต้ ต.ทับใต้ อ.หัวหิน จ.ประจวบคีรีขันธ์',
        role: 'staff',
        createdAt: '2026-09-07T09:00:00'
    },
    {
        username: 'พิมพ์เดือน.66',
        password: '123',
        fullname: 'นางพิมพ์เดือน เซลลาร์ส',
        position: 'เจ้าหน้าที่สาธารณสุข (Staff)',
        staffRole: 'staff',
        phone: '032510123',
        idCard: '0000000000000',
        address: 'รพ.สต. ทับใต้ ต.ทับใต้ อ.หัวหิน จ.ประจวบคีรีขันธ์',
        role: 'staff',
        createdAt: '2026-09-07T09:00:00'
    },
    {
        username: 'ภัทราพร.11',
        password: '123',
        fullname: 'นางสาวภัทราพร ศรีคำมูล',
        position: 'เจ้าหน้าที่สาธารณสุข (Staff)',
        staffRole: 'staff',
        phone: '032510123',
        idCard: '0000000000000',
        address: 'รพ.สต. ทับใต้ ต.ทับใต้ อ.หัวหิน จ.ประจวบคีรีขันธ์',
        role: 'staff',
        createdAt: '2026-09-07T09:00:00'
    },
    {
        username: 'ศิรภัสสร.55',
        password: '123',
        fullname: 'นางสาวศิรภัสสร สายสร้อยเพชร (ผู้ดูแลระบบ)',
        position: 'ผู้ดูแลระบบ (Admin)',
        staffRole: 'admin',
        phone: '032510123',
        idCard: '0000000000000',
        address: 'รพ.สต. ทับใต้ ต.ทับใต้ อ.หัวหิน จ.ประจวบคีรีขันธ์',
        role: 'staff',
        createdAt: '2026-09-06T09:00:00'
    },
    {
        username: 'มานิตย์.44',
        password: '123',
        fullname: 'นายมานิตย์ สีงาม',
        position: 'ผู้ดูแลระบบ (Admin)',
        staffRole: 'admin',
        phone: '032510123',
        idCard: '0000000000000',
        address: 'รพ.สต. ทับใต้ ต.ทับใต้ อ.หัวหิน จ.ประจวบคีรีขันธ์',
        role: 'staff',
        createdAt: '2026-09-06T09:00:00'
    },
    {
        username: 'จินตนา.33',
        password: '123',
        fullname: 'นางสาวจินตนา เชื้อนิล',
        position: 'เจ้าหน้าที่สาธารณสุข (Staff)',
        staffRole: 'staff',
        phone: '032510123',
        idCard: '0000000000000',
        address: 'รพ.สต. ทับใต้ ต.ทับใต้ อ.หัวหิน จ.ประจวบคีรีขันธ์',
        role: 'staff',
        createdAt: '2026-09-06T09:00:00'
    },
    {
        username: 'รฐา.22',
        password: '123',
        fullname: 'นางสาวรฐา วิเชียรเกื้อ',
        position: 'เจ้าหน้าที่สาธารณสุข (Staff)',
        staffRole: 'staff',
        phone: '032510123',
        idCard: '0000000000000',
        address: 'รพ.สต. ทับใต้ ต.ทับใต้ อ.หัวหิน จ.ประจวบคีรีขันธ์',
        role: 'staff',
        createdAt: '2026-09-06T09:00:00'
    }
];

const DEMO_TEST_ACCOUNTS = [
    {
        username: '032510123',
        password: '123',
        fullname: 'ผู้ยืมทดสอบ (รพ.สต. ทับใต้)',
        idCard: '1770100000123',
        address: 'รพ.สต. ทับใต้ ต.ทับใต้ อ.หัวหิน จ.ประจวบคีรีขันธ์',
        role: 'citizen'
    },
    {
        username: 'รพสต. ทับใต้',
        password: '123',
        fullname: 'เจ้าหน้าที่ทดสอบ (รพ.สต. ทับใต้)',
        position: 'เจ้าหน้าที่สาธารณสุข (Staff)',
        staffRole: 'staff',
        phone: '032510123',
        idCard: '0000000000000',
        address: 'รพ.สต. ทับใต้ ต.ทับใต้ อ.หัวหิน จ.ประจวบคีรีขันธ์',
        role: 'staff',
        createdAt: '2026-09-07T09:00:00'
    }
];

const defaultUsers = [
    ...DEMO_TEST_ACCOUNTS,
    {
        username: '0812345678',
        password: '123',
        fullname: 'นายสมชาย ใจดี',
        idCard: '1770100123456',
        address: 'บ้านเลขที่ 45/2 หมู่ 3 ต.ทับใต้ อ.หัวหิน จ.ประจวบคีรีขันธ์',
        role: 'citizen'
    },
    {
        username: '0898765432',
        password: '123',
        fullname: 'นางสมหญิง รักสุขภาพ',
        idCard: '1770100654321',
        address: 'บ้านเลขที่ 88 หมู่ 4 ต.ทับใต้ อ.หัวหิน จ.ประจวบคีรีขันธ์',
        role: 'citizen'
    },
    ...defaultStaffRoster
];

const defaultEquipments = [
    { id: 1, code: 'OXY-001', name: 'ถังออกซิเจนพร้อมเกจ์วัด 1.5 คิว', category: 'ถังออกซิเจน', status: 'available', note: 'พร้อมใช้งาน ตรวจสอบวาล์วแล้ว', image: OXYGEN_TANK_IMG },
    { id: 2, code: 'OXY-002', name: 'ถังออกซิเจนพร้อมเกจ์วัด 1.5 คิว', category: 'ถังออกซิเจน', status: 'borrowed', note: '', image: OXYGEN_TANK_IMG },
    { id: 3, code: 'WHC-001', name: 'วีลแชร์พับได้ ล้อใหญ่ (มาตรฐาน)', category: 'วีลแชร์', status: 'available', note: 'เบรกมือปกติ ยางเต็ม', image: WHEELCHAIR_IMG },
    { id: 4, code: 'WHC-002', name: 'วีลแชร์ปรับเอนนอนได้', category: 'วีลแชร์', status: 'borrowed', note: '', image: WHEELCHAIR_IMG },
    { id: 5, code: 'CNE-001', name: 'ไม้เท้า 3 ขา อลูมิเนียมปรับระดับ', category: 'ไม้เท้า', status: 'available', note: '', image: WALKER_IMG },
    { id: 6, code: 'CNE-002', name: 'วอล์คเกอร์ 4 ขา ช่วยพยุงเดิน', category: 'ไม้เท้า', status: 'maintenance', note: 'รอเปลี่ยนจุกยางกันลื่นขาหน้า', image: WALKER_IMG },
    { id: 7, code: 'BED-001', name: 'เตียงผู้ป่วย 2 ไกร์ มือหมุน พร้อมเบาะ', category: 'เตียงผู้ป่วย', status: 'available', note: '', image: HOSPITAL_BED_IMG },
    { id: 8, code: 'BED-002', name: 'เตียงผู้ป่วย 3 ไกร์ ราวกั้นปีกนก', category: 'เตียงผู้ป่วย', status: 'available', note: '', image: HOSPITAL_BED_IMG }
];

const defaultRequests = [
    {
        id: 101,
        username: '0812345678',
        fullname: 'นายสมชาย ใจดี',
        equipId: 2,
        equipCode: 'OXY-002',
        equipName: 'ถังออกซิเจนพร้อมเกจ์วัด 1.5 คิว',
        startDate: '2026-11-20',
        endDate: '2026-12-20',
        symptomNote: 'ผู้ป่วยมีภาวะเหนื่อยง่าย พักฟื้นที่บ้าน',
        lat: 12.5285,
        lng: 99.8980,
        addressNote: 'บ้านเลขที่ 45/2 หมู่ 3 ต.ทับใต้ อ.หัวหิน จ.ประจวบคีรีขันธ์',
        docImg: SAMPLE_DOC_IMG,
        status: 'approved',
        createdAt: '2026-11-20T09:30:00'
    },
    {
        id: 102,
        username: '0898765432',
        fullname: 'นางสมหญิง รักสุขภาพ',
        equipId: 4,
        equipCode: 'WHC-002',
        equipName: 'วีลแชร์ปรับเอนนอนได้',
        startDate: '2026-11-05',
        endDate: '2026-11-25',
        symptomNote: 'ผู้ป่วยหลังผ่าตัดข้อเข่า เคลื่อนไหวไม่สะดวก',
        lat: 12.5321,
        lng: 99.9034,
        addressNote: 'บ้านเลขที่ 88 หมู่ 4 ต.ทับใต้ อ.หัวหิน จ.ประจวบคีรีขันธ์',
        docImg: SAMPLE_DOC_IMG,
        status: 'approved',
        createdAt: '2026-11-05T10:15:00'
    }
];

const MAINTENANCE_LOG_TYPES = [
    { key: 'inspection', label: 'ตรวจเช็กสภาพตามรอบ', icon: 'fa-clipboard-check', badgeClass: 'bg-sky-100 text-sky-800 border-sky-200' },
    { key: 'oxygen_refill', label: 'เติมออกซิเจน / ตรวจเกจ์วัด', icon: 'fa-gauge-high', badgeClass: 'bg-cyan-100 text-cyan-800 border-cyan-200' },
    { key: 'repair', label: 'ซ่อมบำรุง / เปลี่ยนอะไหล่', icon: 'fa-screwdriver-wrench', badgeClass: 'bg-amber-100 text-amber-800 border-amber-200' },
    { key: 'sanitize', label: 'ทำความสะอาด / ฆ่าเชื้อ', icon: 'fa-spray-can-sparkles', badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200' }
];

const defaultMaintenanceLogs = [
    {
        id: 5001,
        equipId: 1,
        equipCode: 'OXY-001',
        equipName: 'ถังออกซิเจนพร้อมเกจ์วัด 1.5 คิว',
        logType: 'oxygen_refill',
        date: '2026-12-01',
        nextDueDate: '2027-01-15',
        detail: 'ตรวจสอบแรงดันเกจ์วัดและทดสอบการรั่วซึมของวาล์ว เรียบร้อยพร้อมจ่ายให้ผู้ป่วย',
        cost: 350,
        resultStatus: 'passed',
        performedBy: 'นางสาวเตชินี บุษภา',
        createdAt: '2026-12-01T10:00:00'
    },
    {
        id: 5002,
        equipId: 6,
        equipCode: 'CNE-002',
        equipName: 'วอล์คเกอร์ 4 ขา ช่วยพยุงเดิน',
        logType: 'repair',
        date: '2026-12-10',
        nextDueDate: '2026-12-25',
        detail: 'พบจุกยางกันลื่นขาหน้าสึกหรอ อยู่ระหว่างรอเบิกอะไหล่เปลี่ยน',
        cost: 120,
        resultStatus: 'needs_repair',
        performedBy: 'นางสาวศิรภัสสร สายสร้อยเพชร',
        createdAt: '2026-12-10T14:20:00'
    }
];

const DEFAULT_LINE_SETTINGS = {
    enabled: false,
    webhookUrl: '',
    oaBasicId: '',
    notifyOnNewRequest: true,
    notifyOnApprove: true,
    notifyOnReturn: true,
    notifyOnOverdue: true
};

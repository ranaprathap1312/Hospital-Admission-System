export const ALL_MAIN_DASHBOARDS = [
  // 1. PATIENT MANAGEMENT
  'Admission',
  'Patient Search',
  'OP Registration',
  'Discharge',
  'Ward Change',
  'Patient Summary',
  // 2. ADMINISTRATION
  'Higher Official',
  'Billing Entry',
  'B1 (Assistant-1)',
  'CMCHIS (Assistant-4)',
  // 3. BILLING & ACCOUNTS
  'Accounts',
  'Salary-CMCHIS',
  'Petty Cash (Due Sheet)',
  // 4. RECORDS & COMMUNICATION
  'Letters',
  'Record Room',
  // 5. HOSPITAL DIET MODULE
  'Hospital Diet',
  'Diet Short Supply',
  'Ward Diet Book',
  'E-Tender',
  // Additional / Central
  'Paid Bills (Old)',
  'New Register',
  'Departments Hub',
];

const ROUTE_DASHBOARD_MAP = [
  { match: (p) => p.startsWith('/admin') || p === '/login' || p === '/register', dashboard: 'Admission', section: '1. Patient Management' },
  { match: (p) => p.startsWith('/patient-search'), dashboard: 'Patient Search', section: '1. Patient Management' },
  { match: (p) => p.startsWith('/op-registration') || p === '/ghop' || p === '/www.ghop', dashboard: 'OP Registration', section: '1. Patient Management' },
  { match: (p, s) => (p.startsWith('/discharge-module') || p.startsWith('/discharge-login') || p === '/discharge') && s.includes('WARD_CHANGE'), dashboard: 'Ward Change', section: '1. Patient Management' },
  { match: (p) => p.startsWith('/discharge'), dashboard: 'Discharge', section: '1. Patient Management' },
  { match: (p) => p.startsWith('/patient-summary') || p.startsWith('/discharge-summary-entry'), dashboard: 'Patient Summary', section: '1. Patient Management' },

  { match: (p) => p.startsWith('/official'), dashboard: 'Higher Official', section: '2. Administration' },
  { match: (p) => p.startsWith('/bill-dashboard') || p.startsWith('/unified-bill-dashboard') || p.startsWith('/bill-login') || p.startsWith('/bill-entry') || p.startsWith('/bill-register'), dashboard: 'Billing Entry', section: '2. Administration' },
  { match: (p) => p.startsWith('/assistant') || p.startsWith('/bill-section'), dashboard: 'B1 (Assistant-1)', section: '2. Administration' },
  { match: (p) => p.startsWith('/stock'), dashboard: 'CMCHIS (Assistant-4)', section: '2. Administration' },

  { match: (p) => p.startsWith('/accounts') || p.startsWith('/tally-dashboard') || p.startsWith('/cash-balance-tally') || p.startsWith('/plan-map'), dashboard: 'Accounts', section: '3. Billing & Accounts' },
  { match: (p) => p.startsWith('/cmchis-salary'), dashboard: 'Salary-CMCHIS', section: '3. Billing & Accounts' },
  { match: (p) => p.startsWith('/petty-cash') || p.startsWith('/manager'), dashboard: 'Petty Cash (Due Sheet)', section: '3. Billing & Accounts' },

  { match: (p) => p.startsWith('/letters'), dashboard: 'Letters', section: '4. Records & Communication' },
  { match: (p) => p.startsWith('/record-room'), dashboard: 'Record Room', section: '4. Records & Communication' },
  { match: (p) => p.startsWith('/register-input'), dashboard: 'New Register', section: '4. Records & Communication' },

  { match: (p) => p.startsWith('/diet-short-supply') || p.startsWith('/supplier-delivery'), dashboard: 'Diet Short Supply', section: '5. Hospital Diet Module' },
  { match: (p) => p.startsWith('/diet-items-received') || p.startsWith('/diet-login') || p.startsWith('/diet-register') || p === '/diet' || p.startsWith('/diet-dashboard'), dashboard: 'Hospital Diet', section: '5. Hospital Diet Module' },
  { match: (p) => p.startsWith('/ward-diet'), dashboard: 'Ward Diet Book', section: '5. Hospital Diet Module' },
  { match: (p) => p.startsWith('/e-tender') || p.startsWith('/etender') || p.startsWith('/tender') || p.startsWith('/company-management'), dashboard: 'E-Tender', section: '5. Hospital Diet Module' },

  { match: (p) => p.startsWith('/paid-bill'), dashboard: 'Paid Bills (Old)', section: 'Additional Modules' },
  { match: (p) => p.startsWith('/departments'), dashboard: 'Departments Hub', section: 'Home / Departments' },
];

const USER_STORAGE_KEYS = [
  'recordRoomUser',
  'accountsUser',
  'lettersUser',
  'dischargeUser',
  'patientSummaryUser',
  'dietUser',
  'pettyCashUser',
  'paidBillUser',
  'tenderUser',
  'cmchisSalaryUser',
  'billSectionUser',
  'stockUser',
  'user',
];

function detectLoggedInUser() {
  for (const key of USER_STORAGE_KEYS) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        const name = parsed.fullName || parsed.name || parsed.username || parsed.staffName || parsed.email;
        const role = parsed.role || parsed.designation || '';
        if (name) {
          return {
            userName: role ? `${name} (${role})` : String(name),
            rawRole: String(role || ''),
          };
        }
      }
    } catch {
      // Ignore malformed storage entries
    }
  }
  return { userName: 'Guest / Staff', rawRole: '' };
}

function detectSubDashboardFromDom(pathname) {
  if (typeof document === 'undefined') return '';
  const activeSelectors = [
    '.nav-item.active',
    '.sidebar-btn.active',
    '.tab-btn.active',
    'button.active',
    '[aria-selected="true"]',
  ];
  for (const sel of activeSelectors) {
    const el = document.querySelector(sel);
    const txt = el?.innerText?.replace(/\s+/g, ' ').trim();
    if (txt && txt.length >= 2 && txt.length <= 80) {
      return txt;
    }
  }
  const heading = document.querySelector('main h1, main h2, .section-header h2, .page-title');
  const hTxt = heading?.innerText?.replace(/\s+/g, ' ').trim();
  if (hTxt && hTxt.length >= 2 && hTxt.length <= 90) {
    return hTxt;
  }
  return pathname;
}

export function captureTicketContext(pathname, search = '') {
  const cleanPath = String(pathname || '/').toLowerCase();
  const cleanSearch = String(search || '').toUpperCase();
  const matched = ROUTE_DASHBOARD_MAP.find((r) => r.match(cleanPath, cleanSearch));

  const dashboardName = matched ? matched.dashboard : 'Home / Landing';
  const departmentSection = matched ? matched.section : 'General Portal';
  const { userName } = detectLoggedInUser();
  const subDashboardName = detectSubDashboardFromDom(pathname);
  const pageUrl = `${pathname || '/'}${search || ''}`;

  return {
    dashboardName,
    subDashboardName,
    userName,
    departmentSection,
    pageUrl,
    moduleReference: `${dashboardName} :: ${pathname || '/'}`,
    capturedAt: new Date().toLocaleString('en-IN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    }),
  };
}

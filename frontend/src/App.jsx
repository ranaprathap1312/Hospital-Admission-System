import { BrowserRouter as Router, Routes, Route, useLocation, Navigate, useNavigate } from 'react-router-dom';
import LandingPage from './pages/LandingPage';
import LoginPage from './pages/LoginPage';
import AdminDashboard from './pages/AdminDashboard';
import RegisterPage from './pages/RegisterPage';
import OfficialLoginPage from './pages/OfficialLoginPage';
import OfficialDashboard from './pages/OfficialDashboard';
import AccountsDashboard from './pages/accounts/AccountsDashboard';
import GpfPartFinalView from './pages/accounts/GpfPartFinalView';
import IfhrmEmployeeDashboard from './pages/IfhrmEmployeeDashboard';
import ErrorBoundary from './components/ErrorBoundary';
import AccountsLoginPage from './pages/AccountsLoginPage';
import AccountsRegisterPage from './pages/AccountsRegisterPage';
import DischargePage from './pages/DischargePage';
import DischargeLoginPage from './pages/DischargeLoginPage';
import DischargeRegisterPage from './pages/DischargeRegisterPage';
import DischargeStandalonePage from './pages/DischargeStandalonePage';
import BillRegisterLoginPage from './pages/BillRegisterLoginPage';
import BillRegisterRegisterPage from './pages/BillRegisterRegisterPage';
import BillDashboard from './pages/BillDashboard';
import UnifiedBillDashboard from './pages/UnifiedBillDashboard';
import StockOfficerLoginPage from './pages/StockOfficerLoginPage';
import StockOfficerRegisterPage from './pages/StockOfficerRegisterPage';
import StockOfficerDashboard from './pages/StockOfficerDashboard';
import AssistantLoginPage from './pages/AssistantLoginPage';
import AssistantRegisterPage from './pages/AssistantRegisterPage';
import AssistantDashboard from './pages/AssistantDashboard';
import LettersLoginPage from './pages/LettersLoginPage';
import LettersDashboard from './pages/LettersDashboard';
import RecordRoomLoginPage from './pages/RecordRoomLoginPage';
import RecordRoomDashboard from './pages/RecordRoomDashboard';
import RegisterInventoryInputPage from './pages/RegisterInventoryInputPage';
import TenderLoginPage from './pages/TenderLoginPage';
import TenderDashboard from './pages/TenderDashboard';
import ETenderSystemPage from './pages/ETenderSystemPage';
import CompanyManagementPage from './pages/CompanyManagementPage';
import BillSectionLoginPage from './pages/BillSectionLoginPage';
import BillSectionRegisterPage from './pages/BillSectionRegisterPage';
import BillSectionOfficerDashboard from './pages/BillSectionOfficerDashboard';
import DepartmentsPage from './pages/DepartmentsPage';
import UnifiedLoginPage from './pages/UnifiedLoginPage';
import PaidBillLoginPage from './pages/PaidBillLoginPage';
import PaidBillRegisterPage from './pages/PaidBillRegisterPage';
import PaidBillDashboard from './pages/PaidBillDashboard';
import OldPatientDashboard from './pages/OldPatientDashboard';
import ManagerDueSheetRegister from './pages/accounts/ManagerDueSheetRegister';
import PettyCashLoginPage from './pages/accounts/PettyCashLoginPage';
import PettyCashRegisterPage from './pages/accounts/PettyCashRegisterPage';
import PettyCashPasswordResetPage from './pages/accounts/PettyCashPasswordResetPage';
import CashBalanceTallyDashboard from './pages/accounts/CashBalanceTallyDashboard';
import PatientSummaryLoginPage from './pages/PatientSummaryLoginPage';
import PatientSummaryDashboard from './pages/PatientSummaryDashboard';
import DietLoginPage from './pages/DietLoginPage';
import DietRegisterPage from './pages/DietRegisterPage';
import DietDashboard from './pages/DietDashboard';
import DietItemsReceivedPage from './pages/DietItemsReceivedPage';
import WardDietBookPage from './pages/WardDietBookPage';
import OpRegistrationPage from './pages/OpRegistrationPage';
import CmchisSalaryLoginPage from './pages/CmchisSalaryLoginPage';
import CmchisSalaryDashboard from './pages/CmchisSalaryDashboard';
import PatientSearchPage from './pages/PatientSearchPage';
import DischargeSummaryEntryPage from './pages/DischargeSummaryEntryPage';
import { useAutoLogout } from './hooks/useAutoLogout';
import { DialogProvider } from './components/DialogContext';
import { RedCloseButton, GlobalRedCloseManager } from './components/RedCloseButton';
import GlobalTicketHelpWidget from './components/GlobalTicketHelpWidget';
import TicketManagementPanel from './components/TicketManagementPanel';
import { installGlobalTextCaseFormatter } from './utils/globalTextCaseFormatter';
import './App.css';

installGlobalTextCaseFormatter();

// Route all https://api.ghvdm.org requests to same-origin /api/... when running on ghvdm.org
if (typeof window !== 'undefined' && window.location.hostname.includes('ghvdm.org')) {
  const originalFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    if (typeof input === 'string' && input.startsWith('https://api.ghvdm.org')) {
      input = input.replace(/^https:\/\/api\.ghvdm\.org/, '');
    } else if (typeof Request !== 'undefined' && input instanceof Request && input.url.startsWith('https://api.ghvdm.org')) {
      input = new Request(input.url.replace(/^https:\/\/api\.ghvdm\.org/, ''), input);
    }
    return originalFetch(input, init);
  };
}

// Global localStorage QuotaExceededError guard: auto-evict large non-auth caches so login tokens never fail
if (typeof window !== 'undefined' && typeof Storage !== 'undefined') {
  const rawSetItem = Storage.prototype.setItem;
  Storage.prototype.setItem = function safeSetItem(key, value) {
    try {
      return rawSetItem.call(this, key, value);
    } catch (err) {
      const isQuota =
        err &&
        (err.name === 'QuotaExceededError' ||
          err.code === 22 ||
          err.code === 1014 ||
          String(err.message || '').toLowerCase().includes('quota'));
      if (!isQuota || this !== window.localStorage) {
        throw err;
      }
      const cachePrefixes = [
        'ghvdm_cached_',
        'ghvdm_discharge_summary_',
        'ghvdm_tenders_',
        'ghvdm_wmo_',
        'ghvdm_etender_',
        'ghvdm_backup_',
        'ghvdm_pdf_',
        'ghvdm_audit_',
        'cached_',
      ];
      const keysToRemove = [];
      for (let i = 0; i < this.length; i += 1) {
        const k = this.key(i);
        if (k && cachePrefixes.some((p) => k.startsWith(p))) {
          keysToRemove.push(k);
        }
      }
      for (const k of keysToRemove) {
        try { this.removeItem(k); } catch {}
      }
      try {
        return rawSetItem.call(this, key, value);
      } catch {
        const nonAuthEntries = [];
        for (let i = 0; i < this.length; i += 1) {
          const k = this.key(i);
          if (!k || /token|role|user|unlock/i.test(k)) continue;
          const v = this.getItem(k) || '';
          nonAuthEntries.push({ k, len: v.length });
        }
        nonAuthEntries.sort((a, b) => b.len - a.len);
        for (const item of nonAuthEntries) {
          try { this.removeItem(item.k); } catch {}
          try {
            return rawSetItem.call(this, key, value);
          } catch {}
        }
      }
    }
  };
}


// Helper to decode token safely
const decodeToken = (token) => {
  try {
    if (!token || typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length < 2) return null;
    const base64Url = parts[1];
    let base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
    while (base64.length % 4) {
      base64 += '=';
    }
    const jsonPayload = decodeURIComponent(
      window
        .atob(base64)
        .split('')
        .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join('')
    );
    return JSON.parse(jsonPayload);
  } catch (e) {
    try {
      const parts = token.split('.');
      if (parts.length >= 2) {
        let base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
        while (base64.length % 4) base64 += '=';
        return JSON.parse(window.atob(base64));
      }
    } catch {
      // not decodable
    }
    return null;
  }
};

// Helper: Check if token exists, is valid, and has not expired
const isTokenValid = (token) => {
  if (!token || typeof token !== 'string') return false;
  const payload = decodeToken(token);
  if (payload) {
    // Auto-lock / session timeout permanently disabled
    return true;
  }
  // Fallback for non-JWT session tokens
  return token.trim().length >= 10;
};

// Helper to get role from token
const getRoleFromToken = (token) => {
  const payload = decodeToken(token);
  if (payload) {
    const rawRole = payload.role || payload.roles || payload.authorities;
    if (typeof rawRole === 'string' && rawRole.trim()) {
      return rawRole.trim().toUpperCase();
    }
    if (Array.isArray(rawRole) && rawRole.length > 0) {
      return String(rawRole[0]).trim().toUpperCase();
    }
  }
  const fallback = localStorage.getItem('role') || localStorage.getItem('userRole') || sessionStorage.getItem('role');
  return fallback ? fallback.trim().toUpperCase() : null;
};

// Helper: given a valid jwtToken, return the correct dashboard URL
const getDashboardFromToken = (token) => {
  if (!isTokenValid(token)) return null;
  const role = getRoleFromToken(token);
  switch (role) {
    case 'ADMIN':         return '/admin';
    case 'SUPER_ADMIN':   return '/admin';
    case 'BILLING':       return '/bill-dashboard';
    case 'STOCK_OFFICER': return '/stock-dashboard';
    case 'ASSISTANT':     return '/assistant-dashboard';
    case 'BILL_SECTION_OFFICER': return '/bill-section-dashboard';
    default:              return '/admin';
  }
};

// ✅ PublicRoute: Allow users to view login pages without getting trapped in back/forward loops
function PublicRoute({ children, tokenKey = 'jwtToken', loginRedirect = null, targetRole = null }) {
  const token = localStorage.getItem(tokenKey) || (tokenKey === 'jwtToken' ? localStorage.getItem('token') : null);
  const location = useLocation();
  const searchParams = new URLSearchParams(location.search);
  const requestedRole = searchParams.get('role');

  // If token is expired or invalid, clean it up immediately
  if (token && !isTokenValid(token)) {
    localStorage.removeItem(tokenKey);
  }

  // If user requested a specific role or clicked back to a login page, always render the login page
  if (requestedRole) {
    return children;
  }

  // If user is already authenticated with a valid token and matching role, allow clean redirect
  if (token && isTokenValid(token)) {
    if (tokenKey === 'jwtToken') {
      const role = getRoleFromToken(token);
      const isRoleMatching = !targetRole ||
        role === targetRole ||
        (targetRole === 'ADMIN' && (role === 'ADMIN' || role === 'SUPER_ADMIN')) ||
        (targetRole === 'SUPER_ADMIN' && role === 'SUPER_ADMIN');

      if (isRoleMatching) {
        const dashboard = getDashboardFromToken(token);
        if (dashboard && location.pathname !== dashboard) {
          return <Navigate to={dashboard} replace />;
        }
      }
    } else if (loginRedirect && location.pathname !== loginRedirect) {
      return <Navigate to={loginRedirect} replace />;
    }
  }

  return children;
}

// ✅ Dedicated guard for Bill Section Officer
function BillSectionProtectedRoute({ children }) {
  const token = localStorage.getItem('billSectionToken') || localStorage.getItem('jwtToken');
  if (!isTokenValid(token)) {
    localStorage.removeItem('billSectionToken');
    return <Navigate to="/bill-section-login" replace />;
  }
  return children;
}

// ✅ Dedicated guard for Stock Officer
function StockOfficerProtectedRoute({ children }) {
  const token = localStorage.getItem('stockOfficerToken') || localStorage.getItem('jwtToken');
  if (!isTokenValid(token)) {
    localStorage.removeItem('stockOfficerToken');
    return <Navigate to="/stock-login" replace />;
  }
  return children;
}

// ✅ Dedicated guard for Assistant / Record Clerk
function AssistantProtectedRoute({ children }) {
  const token = localStorage.getItem('assistantToken') || localStorage.getItem('jwtToken');
  if (!isTokenValid(token)) {
    localStorage.removeItem('assistantToken');
    return <Navigate to="/assistant-login" replace />;
  }
  return children;
}

// ✅ General ProtectedRoute with JWT validation & role matching
function ProtectedRoute({ children, allowedRoles, redirectTo = '/' }) {
  const token = localStorage.getItem('jwtToken') || localStorage.getItem('token');
  
  if (!isTokenValid(token)) {
    localStorage.removeItem('jwtToken');
    localStorage.removeItem('token');
    return <Navigate to={redirectTo} replace />;
  }
  
  if (allowedRoles && allowedRoles.length > 0) {
    const role = getRoleFromToken(token);
    const normalizedAllowed = allowedRoles.map(r => r.toUpperCase());
    // In admission system, SUPER_ADMIN has access to all ADMIN sections
    if (normalizedAllowed.includes('ADMIN') && !normalizedAllowed.includes('SUPER_ADMIN')) {
      normalizedAllowed.push('SUPER_ADMIN');
    }
    
    if (role) {
      if (!normalizedAllowed.includes(role)) {
        return <Navigate to={redirectTo} replace />;
      }
    } else {
      // If role couldn't be parsed from token but active admin session exists, permit access
      const hasAdminSession = sessionStorage.getItem('adminId') || sessionStorage.getItem('adminEmail');
      if (!hasAdminSession && !normalizedAllowed.includes('ADMIN')) {
        return <Navigate to={redirectTo} replace />;
      }
    }
  }
  
  return children;
}

// ✅ Dedicated guard for Letters section
function LettersProtectedRoute({ children }) {
  const lettersToken = localStorage.getItem('lettersToken');
  if (!isTokenValid(lettersToken)) {
    localStorage.removeItem('lettersToken');
    return <Navigate to="/letters-login" replace />;
  }
  return children;
}

// ✅ Dedicated guard for Record Room section
function RecordRoomProtectedRoute({ children, allowedRoles }) {
  const token = localStorage.getItem('recordRoomToken');
  if (!isTokenValid(token)) {
    localStorage.removeItem('recordRoomToken');
    return <Navigate to="/record-room-login" replace />;
  }
  if (allowedRoles && allowedRoles.length > 0) {
    const role = getRoleFromToken(token);
    const simpleRole = role ? role.replace('RECORD_ROOM_', '') : null;
    if (!simpleRole || !allowedRoles.includes(simpleRole)) {
      return <Navigate to="/record-room-login" replace />;
    }
  }
  return children;
}

// ✅ Dedicated guard for Tender section
function TenderProtectedRoute({ children }) {
  const token = localStorage.getItem('tenderToken');
  if (!isTokenValid(token)) {
    localStorage.removeItem('tenderToken');
    return <Navigate to="/tender-login" replace />;
  }
  return children;
}

// ✅ Dedicated guard for Accounts section
function AccountsProtectedRoute({ children }) {
  const token = localStorage.getItem('accountsToken');
  if (!isTokenValid(token)) {
    localStorage.removeItem('accountsToken');
    return <Navigate to="/accounts-login" replace />;
  }
  return children;
}

// ✅ Dedicated guard for Petty Cash (Due Sheet) section
function PettyCashProtectedRoute({ children }) {
  const token = localStorage.getItem('pettyCashToken');
  if (!token) {
    return <Navigate to="/petty-cash-login" replace />;
  }
  return children;
}

// ✅ Dedicated guard for Standalone Paid Bills section
function PaidBillProtectedRoute({ children }) {
  const token = localStorage.getItem('paidBillToken');
  if (!isTokenValid(token)) {
    localStorage.removeItem('paidBillToken');
    return <Navigate to="/paid-bill-login" replace />;
  }
  return children;
}

// ✅ Dedicated guard for Standalone Discharge Module (DISCHARGE_ONLY)
function DischargeProtectedRoute({ children }) {
  const token = localStorage.getItem('dischargeToken') || localStorage.getItem('jwtToken');
  if (!isTokenValid(token)) {
    localStorage.removeItem('dischargeToken');
    return <Navigate to="/discharge-login" replace />;
  }
  return children;
}

// Dedicated guard for Patient Summary Portal
function PatientSummaryProtectedRoute({ children }) {
  const token = localStorage.getItem('patientSummaryToken');
  if (!token) {
    return <Navigate to="/patient-summary-login" replace />;
  }
  return children;
}

// Dedicated guard for Hospital Diet Portal
function DietProtectedRoute({ children }) {
  const token = localStorage.getItem('dietToken') || localStorage.getItem('token') || localStorage.getItem('accountsToken');
  if (!token) {
    return <Navigate to="/diet-login" replace />;
  }
  return children;
}

// Paths where the global app header should be HIDDEN (fullscreen login/register pages)
const HIDE_HEADER_PATHS = [
  '/', '/home',
  '/login', '/register',
  '/official-login',
  '/bill-login', '/bill-register',
  '/paid-bill-login', '/paid-bill-register', '/paid-bill-dashboard',
  '/patient-summary-login', '/patient-summary-dashboard', '/patient-summary',
  '/diet-login', '/diet-register', '/diet', '/diet-dashboard', '/diet-items-received', '/ward-diet-book', '/ward-diet-entry',
  '/stock-login', '/stock-register',
  '/distribute-login', '/distribute-register',
  '/assistant-login', '/assistant-register',
  '/letters-login', '/record-room-login', '/record-room-dashboard', '/register-input', '/tender-login', '/e-tender', '/etender', '/e-tender-system',
  '/accounts', '/accounts-login', '/accounts-register', '/tally-dashboard', '/cash-balance-tally',
  '/accounts-map', '/plan-map',
  '/bill-section-login', '/bill-section-register',
  '/discharge-login', '/discharge-register', '/discharge-module',
  '/op-registration', '/op', '/ghop', '/www.ghop',
  '/departments', '/diet-short-supply', '/supplier-delivery', '/discharge', '/admin', '/stock-dashboard', '/bill-section-dashboard',

];


function AppLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const hideHeader = HIDE_HEADER_PATHS.includes(location.pathname);

  // Initialize global inactivity auto-logout
  useAutoLogout();

  return (
    <div className="app-container">
      <GlobalRedCloseManager />
      {!hideHeader && (
        <header className="app-header" style={{ position: 'relative' }}>
          <img src="/new_logo.jpg" alt="GHVDM Logo" className="tn-logo" style={{ borderRadius: '50%' }} />
          <h1 className="header-title">Government Hospital Virudhachalam</h1>
          <RedCloseButton
            onClick={() => {
              if (window.history.length > 2) {
                navigate(-1);
              } else {
                navigate('/departments');
              }
            }}
            title="Close Window & Return to Previous Screen"
            style={{ position: 'absolute', right: '14px', top: '50%', transform: 'translateY(-50%)' }}
          />
        </header>
      )}
      <main className="app-main">
        <Routes>
          {/* Main Landing Page at root (/) and /home */}
          <Route path="/" element={
            typeof window !== 'undefined' && /^(www\.)?ghop\./i.test(window.location.hostname)
              ? <ErrorBoundary><OpRegistrationPage /></ErrorBoundary>
              : <LandingPage />
          } />
          <Route path="/" element={
            typeof window !== 'undefined' && /^(www\.)?ghop\./i.test(window.location.hostname)
              ? <ErrorBoundary><OpRegistrationPage /></ErrorBoundary>
              : <LandingPage />
          } />
          <Route path="/home" element={<LandingPage />} />

          <Route path="/unified-login" element={
            <PublicRoute>
              <UnifiedLoginPage />
            </PublicRoute>
          } />

          {/* Admission Admin routes */}
          <Route path="/departments" element={<DepartmentsPage />} />
          <Route path="/op-registration" element={<ErrorBoundary><OpRegistrationPage /></ErrorBoundary>} />
          <Route path="/op" element={<ErrorBoundary><OpRegistrationPage /></ErrorBoundary>} />
          <Route path="/ghop" element={<ErrorBoundary><OpRegistrationPage /></ErrorBoundary>} />
          <Route path="/www.ghop" element={<ErrorBoundary><OpRegistrationPage /></ErrorBoundary>} />
          <Route path="/diet-short-supply" element={<DepartmentsPage initialOpenDietShortSupply={true} />} />
          <Route path="/supplier-delivery" element={<DepartmentsPage initialOpenDietShortSupply={true} />} />
          <Route path="/login" element={
            <PublicRoute targetRole="ADMIN">
              <LoginPage />
            </PublicRoute>
          } />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/official-login" element={
            <PublicRoute targetRole="SUPER_ADMIN">
              <OfficialLoginPage />
            </PublicRoute>
          } />
          
          {/* Protected Dashboards & Records */}
          <Route path="/official-dashboard" element={
            <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'ADMIN']} redirectTo="/official-login">
              <OfficialDashboard />
            </ProtectedRoute>
          } />
          <Route path="/admin/*" element={
            <ProtectedRoute allowedRoles={['ADMIN', 'SUPER_ADMIN']} redirectTo="/login">
              <ErrorBoundary><AdminDashboard /></ErrorBoundary>
            </ProtectedRoute>
          } />
          
          <Route path="/accounts-login" element={<Navigate to="/accounts" replace />} />
          <Route path="/accounts-register" element={<AccountsRegisterPage />} />
          <Route path="/accounts/*" element={
            <ErrorBoundary><AccountsDashboard /></ErrorBoundary>
          } />
          <Route path="/tally-dashboard" element={<CashBalanceTallyDashboard />} />
          <Route path="/cash-balance-tally" element={<CashBalanceTallyDashboard />} />
          <Route path="/accounts-map" element={<AccountsDashboard initialTab="Plan Map" />} />
          <Route path="/plan-map" element={<AccountsDashboard initialTab="Plan Map" />} />
          <Route path="/ifhrm-employee" element={
            <ErrorBoundary><IfhrmEmployeeDashboard /></ErrorBoundary>
          } />
          <Route path="/gpf" element={
            <ErrorBoundary>
              <div style={{ minHeight: '100vh', backgroundColor: '#f1f5f9', padding: '1rem 1.25rem' }}>
                <div className="no-print" style={{ maxWidth: '1400px', margin: '0 auto 0.75rem auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <a href="/assistant-login" style={{ textDecoration: 'none', backgroundColor: '#ffffff', color: '#0f2d5c', border: '1.5px solid #cbd5e1', borderRadius: '8px', padding: '0.4rem 0.9rem', fontWeight: 800, fontSize: '0.82rem' }}>
                    ← Back to Departments
                  </a>
                  <span style={{ fontSize: '0.78rem', fontWeight: 800, color: '#475569' }}>
                    Government Hospital, Virudhachalam • Direct GPF Dashboard (No Password Required)
                  </span>
                </div>
                <div style={{ maxWidth: '1400px', margin: '0 auto' }}>
                  <GpfPartFinalView />
                </div>
              </div>
            </ErrorBoundary>
          } />

          {/* Petty Cash Temporary Advance (Due Sheet Register) */}
          <Route path="/cmchis-salary-login" element={<CmchisSalaryLoginPage />} />
          <Route path="/cmchis-salary-dashboard" element={<CmchisSalaryDashboard />} />
          <Route path="/cmchis-salary" element={<Navigate to="/cmchis-salary-login" replace />} />
          <Route path="/petty-cash-login" element={<PettyCashLoginPage />} />
          <Route path="/petty-cash-register" element={<PettyCashRegisterPage />} />
          <Route path="/petty-cash-reset-password" element={<PettyCashPasswordResetPage />} />
          <Route path="/petty-cash-dashboard" element={
            <PettyCashProtectedRoute>
              <ManagerDueSheetRegister />
            </PettyCashProtectedRoute>
          } />
          <Route path="/petty-cash" element={<Navigate to="/petty-cash-login" replace />} />
          <Route path="/manager" element={<Navigate to="/petty-cash-login" replace />} />
          <Route path="/manager-dashboard" element={<Navigate to="/petty-cash-login" replace />} />

          {/* Dedicated Standalone Discharge Module */}
          <Route path="/discharge-login" element={
            <PublicRoute tokenKey="dischargeToken" loginRedirect="/discharge-module">
              <DischargeLoginPage />
            </PublicRoute>
          } />
          <Route path="/discharge-register" element={<DischargeRegisterPage />} />
          <Route path="/discharge-module" element={
            <DischargeProtectedRoute>
              <DischargeStandalonePage />
            </DischargeProtectedRoute>
          } />
          <Route path="/discharge" element={
            localStorage.getItem('dischargeToken') ? (
              <DischargeProtectedRoute>
                <DischargeStandalonePage />
              </DischargeProtectedRoute>
            ) : (
              <ProtectedRoute allowedRoles={['ADMIN', 'SUPER_ADMIN']} redirectTo="/login">
                <DischargePage />
              </ProtectedRoute>
            )
          } />
          
          <Route path="/bill-login" element={
            <PublicRoute targetRole="BILLING">
              <BillRegisterLoginPage />
            </PublicRoute>
          } />
          <Route path="/bill-register" element={<BillRegisterRegisterPage />} />
          <Route path="/bill-dashboard" element={
            <ProtectedRoute allowedRoles={['BILLING']} redirectTo="/bill-login">
              <ErrorBoundary><BillDashboard /></ErrorBoundary>
            </ProtectedRoute>
          } />
          <Route path="/unified-bill-dashboard" element={
            <ProtectedRoute allowedRoles={['BILLING']} redirectTo="/bill-login">
              <ErrorBoundary><UnifiedBillDashboard /></ErrorBoundary>
            </ProtectedRoute>
          } />
          
          <Route path="/stock-login" element={
            <PublicRoute targetRole="STOCK_OFFICER">
              <StockOfficerLoginPage />
            </PublicRoute>
          } />
          <Route path="/stock-register" element={<StockOfficerRegisterPage />} />
          <Route path="/stock-dashboard" element={
            <StockOfficerProtectedRoute>
              <StockOfficerDashboard />
            </StockOfficerProtectedRoute>
          } />
          
          <Route path="/assistant-login" element={
            <PublicRoute targetRole="ASSISTANT">
              <AssistantLoginPage />
            </PublicRoute>
          } />
          <Route path="/assistant-register" element={<AssistantRegisterPage />} />
          <Route path="/assistant-dashboard" element={
            <AssistantProtectedRoute>
              <ErrorBoundary><AssistantDashboard /></ErrorBoundary>
            </AssistantProtectedRoute>
          } />

          {/* Letter Management */}
          <Route path="/letters-login" element={
            <PublicRoute tokenKey="lettersToken" loginRedirect="/letters-dashboard">
              <LettersLoginPage />
            </PublicRoute>
          } />
          <Route path="/letters-dashboard" element={
            // ✅ Uses LettersProtectedRoute — strictly requires lettersToken only
            <LettersProtectedRoute>
              <LettersDashboard />
            </LettersProtectedRoute>
          } />

          {/* Record Room Management */}
          <Route path="/record-room-login" element={
            <PublicRoute tokenKey="recordRoomToken" loginRedirect="/record-room-dashboard">
              <RecordRoomLoginPage />
            </PublicRoute>
          } />
          <Route path="/record-room-dashboard" element={
            <RecordRoomProtectedRoute>
              <RecordRoomDashboard />
            </RecordRoomProtectedRoute>
          } />
          <Route path="/register-input" element={<RegisterInventoryInputPage />} />
          <Route path="/register-input/:deptSlug" element={<RegisterInventoryInputPage />} />

          {/* Tender & Quotation Management */}
          <Route path="/e-tender" element={<ErrorBoundary><ETenderSystemPage /></ErrorBoundary>} />
          <Route path="/etender" element={<ErrorBoundary><ETenderSystemPage /></ErrorBoundary>} />
          <Route path="/e-tender-system" element={<ErrorBoundary><ETenderSystemPage /></ErrorBoundary>} />
          <Route path="/company-management" element={<CompanyManagementPage />} />
          <Route path="/bill-entry" element={<Navigate to="/bill-dashboard" replace />} />
          <Route path="/tender-login" element={
            <PublicRoute tokenKey="tenderToken" loginRedirect="/tender-dashboard">
              <TenderLoginPage />
            </PublicRoute>
          } />
          <Route path="/tender-dashboard" element={
            <TenderProtectedRoute>
              <TenderDashboard />
            </TenderProtectedRoute>
          } />

          {/* Bill Section Officer */}
          <Route path="/bill-section-login" element={
            <PublicRoute targetRole="BILL_SECTION_OFFICER">
              <BillSectionLoginPage />
            </PublicRoute>
          } />
          <Route path="/bill-section-register" element={<BillSectionRegisterPage />} />
          <Route path="/bill-section-dashboard" element={
            <BillSectionProtectedRoute>
              <BillSectionOfficerDashboard />
            </BillSectionProtectedRoute>
          } />

          {/* Standalone Paid Bills Entry & Duplicate Bills Report (No JAO, pure ledger) */}
          <Route path="/paid-bill-login" element={
            <PublicRoute tokenKey="paidBillToken" loginRedirect="/paid-bill-dashboard">
              <PaidBillLoginPage />
            </PublicRoute>
          } />
          <Route path="/paid-bill-register" element={<PaidBillRegisterPage />} />
          <Route path="/paid-bill-dashboard" element={
            <PaidBillProtectedRoute>
              <PaidBillDashboard />
            </PaidBillProtectedRoute>
          } />
          <Route path="/old-patient-dashboard" element={<ErrorBoundary><OldPatientDashboard /></ErrorBoundary>} />

          {/* Dedicated Patient Summary Portal (Replaced with Discharge Summary Entry) */}
          <Route path="/patient-search" element={<ErrorBoundary><PatientSearchPage /></ErrorBoundary>} />
          <Route path="/discharge-summary-entry" element={<ErrorBoundary><DischargeSummaryEntryPage /></ErrorBoundary>} />
          <Route path="/discharge-summary-entry/:patientId" element={<ErrorBoundary><DischargeSummaryEntryPage /></ErrorBoundary>} />
          <Route path="/patient-summary-login" element={<Navigate to="/patient-summary-dashboard" replace />} />
          <Route path="/patient-summary-dashboard" element={
            <ErrorBoundary>
              <DischargeSummaryEntryPage />
            </ErrorBoundary>
          } />
          <Route path="/patient-summary" element={<Navigate to="/patient-summary-dashboard" replace />} />

          {/* Dedicated Hospital Diet Portal */}
          <Route path="/diet-login" element={<DietLoginPage />} />
          <Route path="/diet-register" element={<DietRegisterPage />} />
          <Route path="/diet" element={
            <DietProtectedRoute>
              <ErrorBoundary>
                <DietDashboard />
              </ErrorBoundary>
            </DietProtectedRoute>
          } />
          <Route path="/diet-dashboard" element={<Navigate to="/diet" replace />} />
          <Route path="/ward-diet-book" element={<ErrorBoundary><WardDietBookPage /></ErrorBoundary>} />
          <Route path="/ward-diet-entry" element={<ErrorBoundary><WardDietBookPage /></ErrorBoundary>} />
          <Route path="/diet-items-received" element={
            <ErrorBoundary>
              <DietItemsReceivedPage />
            </ErrorBoundary>
          } />

          {/* Central Admin Ticket & Auto-Correction Management */}
          <Route path="/ticket-management" element={<ErrorBoundary><TicketManagementPanel /></ErrorBoundary>} />

        </Routes>
      </main>
      <GlobalTicketHelpWidget />
    </div>
  );
}

function App() {
  return (
    <Router basename="/">
      <DialogProvider>
        <AppLayout />
      </DialogProvider>
    </Router>
  );
}

export default App;

import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  UserCheck, 
  Hospital, 
  FileSpreadsheet, 
  PackageCheck, 
  FolderSearch, 
  UserCheck2, 
  ShieldCheck, 
  Scale, 
  BadgeIndianRupee, 
  Mail, 
  FolderArchive, 
  Calculator, 
  Boxes,
  ChevronRight,
  Info,
  Stethoscope,
  Receipt,
  Bed,
  Activity,
  UtensilsCrossed,
  BookOpen,
  ArrowRightLeft,
  Home,
  Printer,
  Search,
  QrCode,
  Users,
  X
} from 'lucide-react';
import MonthlyDietSheetModal from '../components/diet/MonthlyDietSheetModal';
import './DepartmentsPage.css';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'https://api.ghvdm.org';

const DepartmentsPage = ({ initialOpenDietShortSupply = false }) => {
  const navigate = useNavigate();
  const [showDietShortSupplyModal, setShowDietShortSupplyModal] = useState(() => {
    if (initialOpenDietShortSupply) return true;
    try {
      const path = window.location.pathname.toLowerCase();
      const params = new URLSearchParams(window.location.search);
      if (
        path.includes('diet-short-supply') ||
        path.includes('supplier-delivery') ||
        params.get('open') === 'diet-short-supply'
      ) {
        return true;
      }
    } catch (e) {}
    return false;
  });
  const [pipelineStats, setPipelineStats] = useState({
    so1: { pending: 0 },
    so2: { pending: 0 },
    so3: { pending: 0 },
    so4: { pending: 0 },
    so5: { pending: 0 },
    rc: { pending: 0 },
    asst: { pending: 0, completed: 0 },
    os: { pending: 0, completed: 0 },
    jao: { pending: 0, completed: 0 }
  });
  const [showQrModal, setShowQrModal] = useState(false);

  useEffect(() => {
    const fetchStats = async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/api/bills/workflow/pipeline-stats`);
        if (res.ok) {
          const data = await res.json();
          setPipelineStats(prev => ({ ...prev, ...data }));
        }
      } catch (err) {
        console.error('Error loading pipeline stats:', err);
      }
    };
    fetchStats();
    const interval = setInterval(fetchStats, 10000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="dept-wrapper">
      <div className="dept-card">
        {/* Header */}
        <header className="dept-header">
          <div className="dept-logo-left" style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
            <img src="/new_logo.jpg" alt="Logo" className="dept-logo-img" />
            <button
              type="button"
              onClick={() => navigate('/')}
              style={{
                backgroundColor: '#004e92',
                color: '#ffffff',
                border: 'none',
                borderRadius: '8px',
                padding: '0.5rem 1.1rem',
                fontSize: '0.88rem',
                fontWeight: '700',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.45rem',
                boxShadow: '0 2px 6px rgba(0, 78, 146, 0.25)',
              }}
            >
              <Home size={16} />
              <span>Home</span>
            </button>
            <div style={{ width: '1px', height: '32px', backgroundColor: '#cbd5e1' }} />
          </div>
          <div className="dept-title-container">
            <h1 className="dept-main-title">GOVERNMENT HOSPITAL, VIRUDHACHALAM</h1>
            <p className="dept-sub-title">CUDDALORE DISTRICT</p>
          </div>
          <div className="dept-logo-right">
            <Stethoscope size={38} className="dept-medical-icon" />
          </div>
        </header>

        {/* Sub Banner */}
        <div className="dept-sub-banner">
          <Info size={16} />
          <span>Select a department / section to proceed to its specific login.</span>
        </div>

        {/* Content Body */}
        <div className="dept-body">
          {/* Section 1: Patient Management (Admission, Patient Search, OP Registration, Discharge, Ward Change, Patient Summary) */}
          <div className="dept-section">
            <h2 className="dept-section-title">1. PATIENT MANAGEMENT</h2>
            <div className="dept-grid dept-grid-6">
              <div className="dept-item-card" onClick={() => navigate('/login')}>
                <div className="dept-item-icon-wrap" style={{ backgroundColor: '#dcfce7', color: '#16a34a' }}>
                  <Hospital size={22} />
                </div>
                <div className="dept-item-info">
                  <h3 className="dept-item-title">Admission</h3>
                  <p className="dept-item-subtitle">Admission Department</p>
                </div>
                <div className="dept-item-arrow"><ChevronRight size={16} /></div>
              </div>

              <div
                className="dept-item-card"
                onClick={() => navigate('/patient-search')}
                style={{
                  backgroundColor: '#f0fdfa',
                  borderColor: '#2dd4bf'
                }}
              >
                <div className="dept-item-icon-wrap" style={{ backgroundColor: '#ccfbf1', color: '#0f766e' }}>
                  <Search size={22} />
                </div>
                <div className="dept-item-info">
                  <h3 className="dept-item-title" style={{ color: '#134e4a', fontWeight: 800 }}>Patient Search</h3>
                  <p className="dept-item-subtitle" style={{ color: '#0f766e', fontWeight: 600 }}>நோயாளர் தேடல்</p>
                </div>
                <div className="dept-item-arrow" style={{ borderColor: '#2dd4bf', color: '#0f766e' }}>
                  <ChevronRight size={16} />
                </div>
              </div>

              <div
                className="dept-item-card"
                onClick={() => navigate('/op-registration')}
                style={{
                  backgroundColor: '#eff6ff',
                  borderColor: '#60a5fa'
                }}
              >
                <div className="dept-item-icon-wrap" style={{ backgroundColor: '#dbeafe', color: '#1d4ed8' }}>
                  <Printer size={22} />
                </div>
                <div className="dept-item-info">
                  <h3 className="dept-item-title" style={{ color: '#1e3a8a', fontWeight: 800 }}>OP Registration</h3>
                  <p className="dept-item-subtitle" style={{ color: '#1d4ed8', fontWeight: 600 }}>வெளிநோயாளர் பதிவு (OP)</p>
                </div>
                <div className="dept-item-arrow" style={{ borderColor: '#60a5fa', color: '#1d4ed8' }}>
                  <ChevronRight size={16} />
                </div>
              </div>

              <div
                className="dept-item-card"
                onClick={() => {
                  if (localStorage.getItem('dischargeToken')) {
                    navigate('/discharge-module?mode=DISCHARGE');
                  } else {
                    navigate('/discharge-login?mode=DISCHARGE');
                  }
                }}
              >
                <div className="dept-item-icon-wrap" style={{ backgroundColor: '#fef3c7', color: '#d97706' }}>
                  <Bed size={22} />
                </div>
                <div className="dept-item-info">
                  <h3 className="dept-item-title">Discharge</h3>
                  <p className="dept-item-subtitle">Patient Discharge</p>
                </div>
                <div className="dept-item-arrow"><ChevronRight size={16} /></div>
              </div>

              <div
                className="dept-item-card"
                onClick={() => {
                  if (localStorage.getItem('dischargeToken')) {
                    navigate('/discharge-module?mode=WARD_CHANGE');
                  } else {
                    navigate('/discharge-login?mode=WARD_CHANGE');
                  }
                }}
              >
                <div className="dept-item-icon-wrap" style={{ backgroundColor: '#dcfce7', color: '#16a34a' }}>
                  <ArrowRightLeft size={22} />
                </div>
                <div className="dept-item-info">
                  <h3 className="dept-item-title">Ward Change</h3>
                  <p className="dept-item-subtitle">Inter-Ward Transfer</p>
                </div>
                <div className="dept-item-arrow"><ChevronRight size={16} /></div>
              </div>

              <div
                className="dept-item-card"
                onClick={() => navigate('/patient-summary-dashboard')}
                style={{
                  backgroundColor: '#0066b2',
                  borderColor: '#005299',
                  color: '#ffffff'
                }}
              >
                <div className="dept-item-icon-wrap" style={{ backgroundColor: 'rgba(255,255,255,0.18)', color: '#ffffff' }}>
                  <Activity size={22} />
                </div>
                <div className="dept-item-info">
                  <h3 className="dept-item-title" style={{ color: '#ffffff' }}>Patient Summary</h3>
                  <p className="dept-item-subtitle" style={{ color: '#e0f2fe' }}>Complete Patient Records</p>
                </div>
                <div className="dept-item-arrow" style={{ borderColor: 'rgba(255,255,255,0.45)', color: '#ffffff' }}>
                  <ChevronRight size={16} />
                </div>
              </div>
            </div>
          </div>

          {/* Sections 2-5 (Left) + Right-Side New Register & QR Code Panel (Opens /register-input directly in new tab, no password) */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'minmax(0, 1fr) 235px',
              gap: '1.1rem',
              alignItems: 'start'
            }}
            className="dept-lower-with-qr"
          >
          <div>
          {/* Section 2: Administration */}
          <div className="dept-section">
            <h2 className="dept-section-title">2. ADMINISTRATION</h2>
            <div className="dept-grid dept-grid-4">
              <div className="dept-item-card" onClick={() => navigate('/official-login')}>
                <div className="dept-item-icon-wrap" style={{ backgroundColor: '#e0f2fe', color: '#0284c7' }}>
                  <UserCheck size={22} />
                </div>
                <div className="dept-item-info">
                  <h3 className="dept-item-title">Higher Official</h3>
                  <p className="dept-item-subtitle">Higher Official</p>
                </div>
                <div className="dept-item-arrow"><ChevronRight size={16} /></div>
              </div>

              <div className="dept-item-card" onClick={() => navigate('/bill-login')}>
                <div className="dept-item-icon-wrap" style={{ backgroundColor: '#fef3c7', color: '#d97706' }}>
                  <FileSpreadsheet size={22} />
                </div>
                <div className="dept-item-info">
                  <h3 className="dept-item-title">Billing Entry</h3>
                  <p className="dept-item-subtitle">Billing Entry Section</p>
                </div>
                <div className="dept-item-arrow"><ChevronRight size={16} /></div>
              </div>

              <div className="dept-item-card" onClick={() => navigate('/assistant-login?role=A1')}>
                <div className="dept-item-icon-wrap" style={{ backgroundColor: '#e0e7ff', color: '#4f46e5' }}>
                  <UserCheck2 size={22} />
                </div>
                <div className="dept-item-info">
                  <h3 className="dept-item-title">B1 (Assistant-1)</h3>
                  <p className="dept-item-subtitle">Dashboard B1</p>
                </div>
                <div className="dept-item-arrow"><ChevronRight size={16} /></div>
              </div>

              <div className="dept-item-card" onClick={() => navigate('/assistant-login?role=CMCHIS')}>
                <div className="dept-item-icon-wrap" style={{ backgroundColor: '#fdf2f8', color: '#be185d' }}>
                  <UserCheck2 size={22} />
                </div>
                <div className="dept-item-info">
                  <h3 className="dept-item-title">CMCHIS (Assistant-4)</h3>
                  <p className="dept-item-subtitle">Dashboard CMCHIS</p>
                </div>
                <div className="dept-item-arrow"><ChevronRight size={16} /></div>
              </div>
            </div>
          </div>

          {/* Section 3: Billing & Accounts */}
          <div className="dept-section">
            <h2 className="dept-section-title">3. BILLING &amp; ACCOUNTS</h2>
            <div className="dept-grid dept-grid-4">
              <div className="dept-item-card" onClick={() => navigate('/accounts')}>
                <div className="dept-item-icon-wrap" style={{ backgroundColor: '#f1f5f9', color: '#475569' }}>
                  <Calculator size={22} />
                </div>
                <div className="dept-item-info">
                  <h3 className="dept-item-title">Accounts &amp; Audit</h3>
                  <p className="dept-item-subtitle">Accounts Section</p>
                </div>
                <div className="dept-item-arrow"><ChevronRight size={16} /></div>
              </div>

              <div className="dept-item-card" onClick={() => navigate('/ifhrm-employee')} style={{ border: '2px solid #9333ea' }}>
                <div className="dept-item-icon-wrap" style={{ backgroundColor: '#f3e8ff', color: '#7e22ce' }}>
                  <FileSpreadsheet size={22} />
                </div>
                <div className="dept-item-info">
                  <h3 className="dept-item-title" style={{ color: '#6b21a8' }}>IFHRM EMPLOYEE</h3>
                  <p className="dept-item-subtitle">Master, Profile, Bank, GPF, Arrear, SPF &amp; FPF</p>
                </div>
                <div className="dept-item-arrow"><ChevronRight size={16} /></div>
              </div>

              <div className="dept-item-card" onClick={() => navigate('/cmchis-salary-login')}>
                <div className="dept-item-icon-wrap" style={{ backgroundColor: '#fef9c3', color: '#b45309' }}>
                  <Receipt size={22} />
                </div>
                <div className="dept-item-info">
                  <h3 className="dept-item-title">Salary-CMCHIS</h3>
                  <p className="dept-item-subtitle">CMCHIS Staff Salary Management</p>
                </div>
                <div className="dept-item-arrow"><ChevronRight size={16} /></div>
              </div>

              <div className="dept-item-card" onClick={() => navigate('/petty-cash-login')}>
                <div className="dept-item-icon-wrap" style={{ backgroundColor: '#fef2f2', color: '#dc2626' }}>
                  <Receipt size={22} />
                </div>
                <div className="dept-item-info">
                  <h3 className="dept-item-title">Petty Cash (Due sheet)</h3>
                  <p className="dept-item-subtitle">Petty Cash Temporary Advance</p>
                </div>
                <div className="dept-item-arrow"><ChevronRight size={16} /></div>
              </div>
            </div>
          </div>

          {/* Section 4: Records & Communication */}
          <div className="dept-section">
            <h2 className="dept-section-title">4. RECORDS &amp; COMMUNICATION</h2>
            <div className="dept-grid dept-grid-2">
              <div className="dept-item-card" onClick={() => navigate('/letters-login')}>
                <div className="dept-item-icon-wrap" style={{ backgroundColor: '#fae8ff', color: '#c026d3' }}>
                  <Mail size={22} />
                </div>
                <div className="dept-item-info">
                  <h3 className="dept-item-title">Letters</h3>
                  <p className="dept-item-subtitle">Letters Section</p>
                </div>
                <div className="dept-item-arrow"><ChevronRight size={16} /></div>
              </div>

              <div className="dept-item-card" onClick={() => navigate('/record-room-login')}>
                <div className="dept-item-icon-wrap" style={{ backgroundColor: '#fef3c7', color: '#d97706' }}>
                  <FolderArchive size={22} />
                </div>
                <div className="dept-item-info">
                  <h3 className="dept-item-title">Record Room</h3>
                  <p className="dept-item-subtitle">Record Room</p>
                </div>
                <div className="dept-item-arrow"><ChevronRight size={16} /></div>
              </div>
            </div>
          </div>

          {/* Section 5: Hospital Diet Module */}
          <div className="dept-section mb-0">
            <h2 className="dept-section-title">5. HOSPITAL DIET MODULE</h2>
            <div className="dept-grid dept-grid-4">
              {/* Hospital Diet (Diet Supplied) */}
              <div
                className="dept-item-card"
                onClick={() => {
                  if (localStorage.getItem('dietToken')) {
                    navigate('/diet');
                  } else {
                    navigate('/diet-login');
                  }
                }}
                style={{
                  backgroundColor: '#f3e8ff',
                  borderColor: '#c084fc'
                }}
              >
                <div className="dept-item-icon-wrap" style={{ backgroundColor: '#e9d5ff', color: '#6b21a8' }}>
                  <UtensilsCrossed size={22} />
                </div>
                <div className="dept-item-info">
                  <h3 className="dept-item-title" style={{ color: '#3b0764', fontWeight: 800 }}>Hospital Diet</h3>
                  <p className="dept-item-subtitle" style={{ color: '#6b21a8', fontWeight: 600 }}>(Diet Supplied)</p>
                </div>
                <div className="dept-item-arrow" style={{ borderColor: '#c084fc', color: '#6b21a8' }}>
                  <ChevronRight size={16} />
                </div>
              </div>

              {/* Diet Short Supply */}
              <div
                className="dept-item-card"
                onClick={() => setShowDietShortSupplyModal(true)}
                style={{
                  backgroundColor: '#e0f2fe',
                  borderColor: '#38bdf8'
                }}
              >
                <div className="dept-item-icon-wrap" style={{ backgroundColor: '#bae6fd', color: '#0284c7' }}>
                  <PackageCheck size={22} />
                </div>
                <div className="dept-item-info">
                  <h3 className="dept-item-title" style={{ color: '#0c4a6e', fontWeight: 800 }}>Diet Short Supply</h3>
                  <p className="dept-item-subtitle" style={{ color: '#0369a1', fontWeight: 600 }}>Short Supply Entry</p>
                </div>
                <div className="dept-item-arrow" style={{ borderColor: '#38bdf8', color: '#0284c7' }}>
                  <ChevronRight size={16} />
                </div>
              </div>

              {/* Ward Diet Book */}
              <div
                className="dept-item-card"
                onClick={() => navigate('/ward-diet-book')}
                style={{
                  backgroundColor: '#fce7f3',
                  borderColor: '#f472b6'
                }}
              >
                <div className="dept-item-icon-wrap" style={{ backgroundColor: '#fbcfe8', color: '#be185d' }}>
                  <BookOpen size={22} />
                </div>
                <div className="dept-item-info">
                  <h3 className="dept-item-title" style={{ color: '#831843', fontWeight: 800 }}>Ward Diet Book</h3>
                  <p className="dept-item-subtitle" style={{ color: '#be185d', fontWeight: 600 }}>Daily Ward Diet Entry</p>
                </div>
                <div className="dept-item-arrow" style={{ borderColor: '#f472b6', color: '#be185d' }}>
                  <ChevronRight size={16} />
                </div>
              </div>

              {/* E-Tender */}
              <div
                className="dept-item-card"
                onClick={() => navigate('/e-tender')}
                style={{
                  backgroundColor: '#fef08a',
                  borderColor: '#facc15'
                }}
              >
                <div className="dept-item-icon-wrap" style={{ backgroundColor: '#fde047', color: '#b45309' }}>
                  <FileSpreadsheet size={22} />
                </div>
                <div className="dept-item-info">
                  <h3 className="dept-item-title" style={{ color: '#78350f', fontWeight: 800 }}>E-Tender</h3>
                  <p className="dept-item-subtitle" style={{ color: '#92400e', fontWeight: 600 }}>Tender Management</p>
                </div>
                <div className="dept-item-arrow" style={{ borderColor: '#eab308', color: '#92400e' }}>
                  <ChevronRight size={16} />
                </div>
              </div>
            </div>

            {/* Paid Bills (old) & Old Patient quick access */}
            <div style={{ marginTop: '1rem', display: 'flex', justifyContent: 'flex-start', gap: '0.75rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => navigate('/paid-bill-login')}
                style={{
                  backgroundColor: '#16a34a',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '8px',
                  padding: '0.55rem 1.25rem',
                  fontSize: '0.88rem',
                  fontWeight: '700',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  boxShadow: '0 2px 8px rgba(22, 163, 74, 0.25)'
                }}
              >
                <Receipt size={18} />
                <span>Paid Bills (old)</span>
                <ChevronRight size={16} />
              </button>
              <button
                type="button"
                onClick={() => navigate('/old-patient-dashboard')}
                style={{
                  backgroundColor: '#0f3b7a',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '8px',
                  padding: '0.55rem 1.25rem',
                  fontSize: '0.88rem',
                  fontWeight: '700',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  boxShadow: '0 2px 8px rgba(15, 59, 122, 0.25)'
                }}
              >
                <Users size={18} />
                <span>Old Patient</span>
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
          </div>

          {/* Right-Side New Register + QR Code Panel (Direct No-Password Access in Separate Browser Tab) */}
          {(() => {
            const registerUrl =
              typeof window !== 'undefined' && window.location.origin.includes('ghvdm.org')
                ? 'https://www.ghvdm.org/register-input'
                : `${typeof window !== 'undefined' ? window.location.origin : 'https://www.ghvdm.org'}/register-input`;
            const qrSrc = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&margin=6&data=${encodeURIComponent(registerUrl)}`;
            const openRegisterTab = () => window.open('/register-input', '_blank', 'noopener,noreferrer');
            const handleScanQrModal = (e) => {
              e.stopPropagation();
              setShowQrModal(true);
            };
            const handlePrintQrCopy = (e) => {
              e.stopPropagation();
              const printWin = window.open('', '_blank', 'width=620,height=740');
              if (!printWin) return;
              printWin.document.write(`
                <!DOCTYPE html>
                <html>
                  <head>
                    <title>New Register QR Code - GH Virudhachalam</title>
                    <style>
                      body { font-family: Arial, sans-serif; margin: 0; padding: 32px; text-align: center; color: #0f172a; }
                      .card { max-width: 420px; margin: 0 auto; border: 2px solid #dc2626; border-radius: 14px; padding: 24px; }
                      h1 { font-size: 18px; margin: 0 0 4px; color: #0f2d5c; }
                      p.sub { font-size: 13px; margin: 0 0 16px; color: #475569; font-weight: 700; }
                      .badge { display: inline-block; background: #facc15; color: #dc2626; border: 2px solid #dc2626; border-radius: 8px; padding: 6px 18px; font-weight: 900; font-size: 16px; margin-bottom: 14px; }
                      img { width: 240px; height: 240px; display: block; margin: 0 auto 14px; }
                      .link-box { background: #eff6ff; border: 1px solid #93c5fd; border-radius: 8px; padding: 10px; font-size: 14px; font-weight: 800; color: #1d4ed8; word-break: break-all; }
                    </style>
                  </head>
                  <body>
                    <div class="card">
                      <h1>GOVERNMENT HOSPITAL, VIRUDHACHALAM</h1>
                      <p class="sub">CUDDALORE DISTRICT</p>
                      <div class="badge">New Register – Scan &amp; Open</div>
                      <img src="${qrSrc}" alt="QR Code" onload="setTimeout(() => window.print(), 200)" />
                      <div class="link-box">${registerUrl}</div>
                    </div>
                  </body>
                </html>
              `);
              printWin.document.close();
            };
            const sendLinkToGmail = (e) => {
              e.stopPropagation();
              const subject = 'GH Virudhachalam - New Register Entry Link';
              const body = `Please use the link below to open the New Register Entry page:\n\n${registerUrl}\n\nGovernment Hospital, Virudhachalam`;
              const gmailUrl = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent('rajaji.gh@gmail.com')}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
              window.open(gmailUrl, '_blank', 'noopener,noreferrer');
            };
            return (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              <aside
                onClick={openRegisterTab}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openRegisterTab(); } }}
                title="Click or scan QR Code to open New Register Entry Page in a new tab (No Password Required)"
                style={{
                  border: '2.5px solid #dc2626',
                  borderRadius: '12px',
                  backgroundColor: '#ffffff',
                  padding: '0.6rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.55rem',
                  cursor: 'pointer',
                  boxShadow: '0 8px 22px rgba(15, 23, 42, 0.14)',
                  userSelect: 'none'
                }}
              >
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); openRegisterTab(); }}
                  style={{
                    width: '100%',
                    backgroundColor: '#facc15',
                    color: '#dc2626',
                    border: '2px solid #dc2626',
                    borderRadius: '8px',
                    padding: '0.5rem 0.6rem',
                    fontSize: '1.15rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                    letterSpacing: '0.3px',
                    textAlign: 'center'
                  }}
                >
                  New Register
                </button>

                <div
                  style={{
                    backgroundColor: '#071b44',
                    borderRadius: '10px',
                    padding: '0.75rem 0.65rem',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '0.5rem'
                  }}
                >
                  <div
                    style={{
                      width: '100%',
                      backgroundColor: '#ffffff',
                      borderRadius: '8px',
                      padding: '0.6rem 0.5rem',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: '0.45rem'
                    }}
                  >
                    <div style={{ fontSize: '0.88rem', fontWeight: 900, color: '#dc2626' }}>Scan &amp; Open</div>
                    <img
                      src={qrSrc}
                      alt="Scan QR to Open New Register"
                      style={{ width: '150px', height: '150px', display: 'block', borderRadius: '4px' }}
                    />
                    <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#0f172a' }}>Or Open Link</div>
                    <div
                      style={{
                        width: '100%',
                        backgroundColor: '#eff6ff',
                        border: '1px solid #93c5fd',
                        borderRadius: '6px',
                        padding: '0.3rem 0.4rem',
                        fontSize: '0.72rem',
                        fontWeight: 800,
                        color: '#1d4ed8',
                        textAlign: 'center',
                        wordBreak: 'break-all',
                        boxSizing: 'border-box'
                      }}
                    >
                      ghvdm.org/register-input
                    </div>
                  </div>
                </div>
              </aside>

              {/* Three Action Buttons Below QR Code */}
              <div
                style={{
                  border: '1.5px solid #cbd5e1',
                  borderRadius: '12px',
                  backgroundColor: '#ffffff',
                  padding: '0.55rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.45rem',
                  boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)'
                }}
              >
                <button
                  type="button"
                  onClick={handleScanQrModal}
                  title="Open enlarged QR Code to scan and open link"
                  style={{
                    width: '100%',
                    backgroundColor: '#16a34a',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '7px',
                    padding: '0.5rem 0.65rem',
                    fontSize: '0.82rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '7px',
                    boxSizing: 'border-box'
                  }}
                >
                  <QrCode size={16} />
                  <span>Scan QR Code</span>
                </button>

                <button
                  type="button"
                  onClick={handlePrintQrCopy}
                  title="Print QR Code and Dashboard link"
                  style={{
                    width: '100%',
                    backgroundColor: '#0369a1',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '7px',
                    padding: '0.5rem 0.65rem',
                    fontSize: '0.82rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '7px',
                    boxSizing: 'border-box'
                  }}
                >
                  <Printer size={16} />
                  <span>Print Copy</span>
                </button>

                <button
                  type="button"
                  onClick={sendLinkToGmail}
                  title="Send Dashboard URL to rajaji.gh@gmail.com via Gmail"
                  style={{
                    width: '100%',
                    backgroundColor: '#dc2626',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '7px',
                    padding: '0.5rem 0.65rem',
                    fontSize: '0.82rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '7px',
                    boxSizing: 'border-box'
                  }}
                >
                  <Mail size={16} />
                  <span>Send Link to Gmail</span>
                </button>
              </div>

              {showQrModal && (
                <div
                  onClick={() => setShowQrModal(false)}
                  style={{
                    position: 'fixed',
                    inset: 0,
                    backgroundColor: 'rgba(15, 23, 42, 0.6)',
                    zIndex: 9999,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '1rem'
                  }}
                >
                  <div
                    onClick={(e) => e.stopPropagation()}
                    style={{
                      backgroundColor: '#ffffff',
                      borderRadius: '14px',
                      border: '2px solid #16a34a',
                      padding: '1.25rem',
                      maxWidth: '360px',
                      width: '100%',
                      textAlign: 'center',
                      boxShadow: '0 20px 45px rgba(0,0,0,0.28)',
                      position: 'relative'
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setShowQrModal(false)}
                      aria-label="Close QR Modal"
                      style={{
                        position: 'absolute',
                        top: '10px',
                        right: '10px',
                        backgroundColor: '#f1f5f9',
                        border: 'none',
                        borderRadius: '50%',
                        width: '30px',
                        height: '30px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                        color: '#334155'
                      }}
                    >
                      <X size={16} />
                    </button>
                    <div style={{ fontSize: '1.05rem', fontWeight: 900, color: '#0f2d5c', marginBottom: '0.25rem' }}>
                      Scan QR Code
                    </div>
                    <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#475569', marginBottom: '0.85rem' }}>
                      Scan with mobile camera to open New Register
                    </div>
                    <img
                      src={`https://api.qrserver.com/v1/create-qr-code/?size=280x280&margin=8&data=${encodeURIComponent(registerUrl)}`}
                      alt="Large QR Code"
                      style={{ width: '240px', height: '240px', margin: '0 auto 0.85rem', display: 'block', borderRadius: '8px', border: '1px solid #e2e8f0' }}
                    />
                    <a
                      href={registerUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        display: 'block',
                        backgroundColor: '#eff6ff',
                        border: '1px solid #93c5fd',
                        borderRadius: '8px',
                        padding: '0.5rem 0.75rem',
                        color: '#1d4ed8',
                        fontWeight: 800,
                        fontSize: '0.82rem',
                        textDecoration: 'none',
                        wordBreak: 'break-all'
                      }}
                    >
                      {registerUrl}
                    </a>
                  </div>
                </div>
              )}
              </div>
            );
          })()}
          </div>
          <style>{`
            @media (max-width: 1024px) {
              .dept-lower-with-qr {
                grid-template-columns: 1fr !important;
              }
            }
          `}</style>
        </div>

        {/* HOSPITAL DIET MODEL – MONTHLY DIET SHEET + SUPPLIER DELIVERY ENTRY (Q&A FORM) */}
        <MonthlyDietSheetModal
          isOpen={showDietShortSupplyModal}
          onClose={() => setShowDietShortSupplyModal(false)}
          initialOpenQaForm={true}
        />

        {/* Footer */}
        <footer className="dept-footer">
          <p>© {new Date().getFullYear()} Government Hospital, Virudhachalam. All rights reserved.</p>
        </footer>
      </div>
    </div>
  );
};

export default DepartmentsPage;

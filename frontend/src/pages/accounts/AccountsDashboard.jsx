import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  LogOut, 
  ArrowLeft, 
  ChevronDown,
  ChevronRight,
  FolderOpen,
  Edit3,
  BookOpen,
  FileText,
  Book,
  Landmark,
  ClipboardList,
  BarChart2,
  FileDigit,
  CalendarDays,
  CalendarRange,
  CornerDownRight,
  CircleDot,
  LayoutDashboard,
  Layers,
  Database
} from 'lucide-react';
import LedgerView from './LedgerView';
import AbstractView from './AbstractView';
import DueSheetView from './DueSheetView';
import CashBookMasterFilter from './CashBookMasterFilter';
import LedgerEntry from './LedgerEntry';
import BankReconciliation from './BankReconciliation';
import DayClosingView from './DayClosingView';
import CashBalanceTallyDashboard from './CashBalanceTallyDashboard';
import BankStatementLetterView from './BankStatementLetterView';
import MonthlyAbstractDailyView from './MonthlyAbstractDailyView';
import ListBoxReportView from './ListBoxReportView';
import DbBackupView from './DbBackupView';
import GpfPartFinalView from './GpfPartFinalView';
import './AccountsDashboard.css';

const ACCOUNTS_MANAGEMENT_TABS = [
  "UDPR",
  "PA GEN",
  "Blood Bank",
  "Training Fee",
  "Hospital Service",
  "Sale of X-Ray Films + ECG",
  "Other Receipts",
  "Subsidiary Cash Book",
  "HMF Bank",
  "PCPNDT Act Bank",
  "DNB",
  "PWS",
  "Due Sheet",
  "Cash Deposit (To Bank)"
];

const AccountsDashboard = ({ initialTab = 'Cash Book' }) => {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      const urlTab = sp.get('tab');
      if (urlTab && urlTab !== 'Tally Dashboard' && urlTab !== 'Tally & Cash Balance') return urlTab;
      const savedTab = sessionStorage.getItem('ghvdm_active_accounts_tab');
      if (savedTab && savedTab !== 'Tally Dashboard' && savedTab !== 'Tally & Cash Balance') return savedTab;
    } catch (e) {}
    return initialTab || 'Cash Book';
  });
  const [isAccountsOpen, setIsAccountsOpen] = useState(true);
  const [isReportsOpen, setIsReportsOpen] = useState(true);

  useEffect(() => {
    try {
      if (activeTab) {
        sessionStorage.setItem('ghvdm_active_accounts_tab', activeTab);
      }
    } catch (e) {}
  }, [activeTab]);

  const handleLogout = () => {
    localStorage.removeItem('accountsToken');
    localStorage.removeItem('accountsName');
    navigate('/departments');
  };

  const renderMainContent = () => {
    switch (activeTab) {
      case 'Ledger Entry':
        return <LedgerEntry />;
      case 'UDPR':
      case 'PA GEN':
      case 'Blood Bank':
      case 'Training Fee':
      case 'Hospital Service':
      case 'Sale of X-Ray Films + ECG':
      case 'Other Receipts':
      case 'Subsidiary Cash Book':
      case 'HMF Bank':
      case 'PCPNDT Act Bank':
      case 'DNB':
      case 'PWS':
      case 'Due Sheet':
      case 'Cash Deposit':
      case 'Cash Deposit (To Bank)':
      case 'General Bank':
        return <CashBookMasterFilter initialLedger={activeTab} key={activeTab} />;
      case 'Daily Abstract':
      case 'Month Closing':
      case 'Year Closing':
        return <AbstractView reportType={activeTab} />;
      case '01 TO 30 DAYS':
        return <MonthlyAbstractDailyView />;
      case 'Cash Book':
        return <CashBookMasterFilter />;
      case 'Tally Dashboard':
      case 'Cash Management':
        return <CashBalanceTallyDashboard onBackHome={() => setActiveTab('Cash Book')} />;
      case 'Bank Reconciliation':
        return <BankReconciliation />;
      case 'Petty Cash':
        return <DueSheetView />;
      case 'Ledger Register':
        return <div className="placeholder-view"><h2>Ledger Register</h2><p>View all ledger entries and filter by date.</p></div>;
      case 'Day Closing':
        return <DayClosingView />;
      case 'Bank Statement Letter':
        return <BankStatementLetterView />;
      case 'List Box Report':
        return <ListBoxReportView />;
      case 'Database Backup':
      case 'DB Backup':
        return <DbBackupView />;
      case 'GPF':
        return <GpfPartFinalView />;
      default:
        if (ACCOUNTS_MANAGEMENT_TABS.includes(activeTab)) {
          return <CashBookMasterFilter initialLedger={activeTab} key={activeTab} />;
        }
        return <div>Select an option from the sidebar</div>;
    }
  };

  return (
    <div className="accounts-dashboard-container">
      <aside className="accounts-sidebar">
        <div className="sidebar-header">
          <h2>Accounts Dashboard</h2>
          <button className="back-btn" onClick={() => navigate('/')}>
            <ArrowLeft size={16} /> Home
          </button>
        </div>
        
        <nav className="accounts-nav" style={{ overflowY: 'auto', flex: 1, paddingBottom: '2rem' }}>
          <div className="nav-section">HOME</div>
          <a 
            href="#" 
            className={`nav-item ${activeTab === 'Cash Book' ? 'active' : ''}`} 
            onClick={(e) => { e.preventDefault(); setActiveTab('Cash Book'); }}
          >
            <Book size={20} /> Cash Book (Home)
          </a>

          <a 
            href="#" 
            className={`nav-item ${activeTab === 'GPF' ? 'active' : ''}`} 
            onClick={(e) => { e.preventDefault(); setActiveTab('GPF'); }}
            style={{ backgroundColor: activeTab === 'GPF' ? '#1d4ed8' : '#eff6ff', color: activeTab === 'GPF' ? '#ffffff' : '#1e3a8a', fontWeight: 800, margin: '4px 8px', borderRadius: '8px' }}
          >
            <FileDigit size={20} /> GPF (Part Final &amp; Loan)
          </a>

          <div className="nav-section">TRANSACTIONS</div>
          
          {/* Accounts Management Group */}
          <div className="nav-item-group">
            <a 
              href="#" 
              className={`nav-item ${ACCOUNTS_MANAGEMENT_TABS.includes(activeTab) ? 'active' : ''}`} 
              onClick={(e) => { e.preventDefault(); setIsAccountsOpen(!isAccountsOpen); }}
              style={{ justifyContent: 'space-between' }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <FolderOpen size={20} /> Accounts Management
              </span>
              {isAccountsOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
            </a>
            {isAccountsOpen && (
              <div className="nav-sub-menu">
                {ACCOUNTS_MANAGEMENT_TABS.map(tab => (
                  <a 
                    key={tab} 
                    href="#" 
                    className={`nav-item ${activeTab === tab ? 'active' : ''}`} 
                    style={{ padding: '0.5rem 1.5rem', fontSize: '0.85rem' }} 
                    onClick={(e) => { e.preventDefault(); setActiveTab(tab); }}
                  >
                    <CornerDownRight size={14} style={{ marginRight: '4px', opacity: 0.7 }} /> 
                    <CircleDot size={12} style={{ marginRight: '6px', opacity: 0.5 }} />
                    {tab}
                  </a>
                ))}
              </div>
            )}
          </div>

          <a href="#" className={`nav-item ${activeTab === 'Daily Abstract' ? 'active' : ''}`} onClick={(e) => { e.preventDefault(); setActiveTab('Daily Abstract'); }}>
            <FileText size={20} /> Daily Abstract
          </a>

          <a href="#" className={`nav-item ${activeTab === '01 TO 30 DAYS' ? 'active' : ''}`} onClick={(e) => { e.preventDefault(); setActiveTab('01 TO 30 DAYS'); }}>
            <CalendarRange size={20} /> 01 TO 30 DAYS
          </a>

          <a href="#" className={`nav-item ${activeTab === 'General Bank' ? 'active' : ''}`} onClick={(e) => { e.preventDefault(); setActiveTab('General Bank'); }}>
            <Landmark size={20} /> General Bank
          </a>

          <a href="#" className={`nav-item ${activeTab === 'Bank Reconciliation' ? 'active' : ''}`} onClick={(e) => { e.preventDefault(); setActiveTab('Bank Reconciliation'); }}>
            <LayoutDashboard size={20} /> Bank Reconciliation
          </a>

          <a href="#" className={`nav-item ${['Due Sheet', 'Petty Cash'].includes(activeTab) ? 'active' : ''}`} onClick={(e) => { e.preventDefault(); setActiveTab('Petty Cash'); }}>
            <ClipboardList size={20} /> Petty Cash (Due sheet)
          </a>

          {/* Reports Group */}
          <div className="nav-item-group" style={{ marginTop: '0.5rem' }}>
            <a 
              href="#" 
              className={`nav-item ${['Day Closing', 'Month Closing', 'Year Closing', 'Bank Statement Letter', 'List Box Report', 'Database Backup'].includes(activeTab) ? 'active' : ''}`} 
              onClick={(e) => { e.preventDefault(); setIsReportsOpen(!isReportsOpen); }}
              style={{ justifyContent: 'space-between' }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <BarChart2 size={20} /> Reports
              </span>
              {isReportsOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
            </a>
            {isReportsOpen && (
              <div className="nav-sub-menu">
                <a 
                  href="#" 
                  className={`nav-item ${activeTab === 'Day Closing' ? 'active' : ''}`} 
                  style={{ padding: '0.5rem', fontSize: '0.85rem' }} 
                  onClick={(e) => { e.preventDefault(); setActiveTab('Day Closing'); }}
                >
                  <FileDigit size={16} /> Day Closing
                </a>
                <a 
                  href="#" 
                  className={`nav-item ${activeTab === 'Month Closing' ? 'active' : ''}`} 
                  style={{ padding: '0.5rem', fontSize: '0.85rem' }} 
                  onClick={(e) => { e.preventDefault(); setActiveTab('Month Closing'); }}
                >
                  <CalendarDays size={16} /> Month Closing
                </a>
                <a 
                  href="#" 
                  className={`nav-item ${activeTab === 'Year Closing' ? 'active' : ''}`} 
                  style={{ padding: '0.5rem', fontSize: '0.85rem' }} 
                  onClick={(e) => { e.preventDefault(); setActiveTab('Year Closing'); }}
                >
                  <CalendarRange size={16} /> Year Closing
                </a>
                <a 
                  href="#" 
                  className={`nav-item ${activeTab === 'Bank Statement Letter' ? 'active' : ''}`} 
                  style={{ padding: '0.5rem', fontSize: '0.85rem' }} 
                  onClick={(e) => { e.preventDefault(); setActiveTab('Bank Statement Letter'); }}
                >
                  <FileText size={16} /> Bank Statement Letter
                </a>
                <a 
                  href="#" 
                  className={`nav-item ${activeTab === 'List Box Report' ? 'active' : ''}`} 
                  style={{ 
                    padding: '0.55rem 0.75rem', 
                    fontSize: '0.85rem',
                    fontWeight: activeTab === 'List Box Report' ? '800' : '600',
                    backgroundColor: activeTab === 'List Box Report' ? '#10b981' : 'transparent',
                    color: activeTab === 'List Box Report' ? '#ffffff' : 'inherit',
                    borderRadius: '6px'
                  }} 
                  onClick={(e) => { e.preventDefault(); setActiveTab('List Box Report'); }}
                >
                  <ClipboardList size={16} /> List Box Report
                </a>
                <a 
                  href="#" 
                  className={`nav-item ${activeTab === 'Database Backup' ? 'active' : ''}`} 
                  style={{ 
                    padding: '0.55rem 0.75rem', 
                    fontSize: '0.85rem',
                    fontWeight: activeTab === 'Database Backup' ? '800' : '600',
                    backgroundColor: activeTab === 'Database Backup' ? '#0284c7' : 'transparent',
                    color: activeTab === 'Database Backup' ? '#ffffff' : 'inherit',
                    borderRadius: '6px'
                  }} 
                  onClick={(e) => { e.preventDefault(); setActiveTab('Database Backup'); }}
                >
                  <Database size={16} /> Database Backup (db_backup)
                </a>
              </div>
            )}
          </div>

        </nav>
        
        <div className="sidebar-footer">
          <button className="logout-btn" onClick={handleLogout}>
            <LogOut size={20} /> Logout
          </button>
        </div>
      </aside>

      <main className="accounts-main-content">
        {renderMainContent()}
      </main>
    </div>
  );
};

export default AccountsDashboard;


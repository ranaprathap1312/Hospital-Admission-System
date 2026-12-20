import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import * as XLSX from 'xlsx';
import {
  Users,
  UserCheck,
  Landmark,
  FileSpreadsheet,
  Calculator,
  Receipt,
  FileText,
  ChevronRight,
  ArrowLeft,
  Plus,
  Trash2,
  Printer,
  Download,
  Search,
  Eye
} from 'lucide-react';
import GpfPartFinalView from './accounts/GpfPartFinalView';
import IdaArrearClaimView from '../components/ifhrm/IdaArrearClaimView';
import EmployeeMasterBulkUpload from '../components/ifhrm/EmployeeMasterBulkUpload';

const EMP_STORAGE_KEY = 'ghvdm_ifhrm_employees_v1';

const DEFAULT_EMPLOYEES = [
  {
    id: 1,
    employeeNo: '123456',
    name: 'Tmt. R. Tamilchelvi',
    designation: 'Staff Nurse',
    department: 'Health & Family Welfare',
    payScale: '₹ 9,300 – 34,800 + G.P. 4,450',
    basicPay: '17850',
    gpfNo: 'GPF/MED/123456',
    bankAccountNo: '30981234567',
    bankName: 'State Bank of India',
    branch: 'Virudhachalam',
    ifsc: 'SBIN0000953',
    dob: '1982-05-14',
    doj: '2010-06-01',
    dor: '2042-05-31',
    phone: '9876543210'
  }
];

const IFHRM_MODULES = [
  { key: 'MASTER', slNo: 1, title: 'Employee Master', subtitle: 'Add, Edit & Manage Employee Master Records', icon: Users, bg: '#eff6ff', color: '#1d4ed8', border: '#93c5fd' },
  { key: 'PROFILE', slNo: 2, title: 'Employee Profile', subtitle: 'Service Details, Pay Level & Printable Profile', icon: UserCheck, bg: '#f0fdf4', color: '#15803d', border: '#86efac' },
  { key: 'BANK', slNo: 3, title: 'Employee Bank Account Number', subtitle: 'Bank Account, IFSC & Branch Schedule', icon: Landmark, bg: '#fefce8', color: '#b45309', border: '#fde047' },
  { key: 'GPF', slNo: 4, title: 'Employee GPF', subtitle: 'Part Final / Temporary Advance (Auto Fill PDF)', icon: FileSpreadsheet, bg: '#f3e8ff', color: '#7e22ce', border: '#9333ea' },
  { key: 'ARREAR', slNo: 5, title: 'Employee Salary Arrear Bills', subtitle: 'IDA Arrear Claim (Jan 2015 – Dec 2026) & Excel', icon: Calculator, bg: '#fef2f2', color: '#dc2626', border: '#fca5a5' },
  { key: 'SPF', slNo: 6, title: 'Employee SPF Bill', subtitle: 'Special Provident Fund Bill & Sanction Order', icon: Receipt, bg: '#ecfeff', color: '#0e7490', border: '#67e8f9' },
  { key: 'FPF', slNo: 7, title: 'Employee FPF Bill Proceeding', subtitle: 'Final Payment Proceeding & Official Order', icon: FileText, bg: '#f5f3ff', color: '#5b21b6', border: '#c4b5fd' }
];

export default function IfhrmEmployeeDashboard() {
  const navigate = useNavigate();
  const [activeModule, setActiveModule] = useState(null); // null = 7-button dashboard

  const [employees, setEmployees] = useState(() => {
    try {
      const raw = localStorage.getItem(EMP_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_EMPLOYEES;
    } catch {
      return DEFAULT_EMPLOYEES;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(EMP_STORAGE_KEY, JSON.stringify(employees));
    } catch {}
  }, [employees]);

  const [empSearch, setEmpSearch] = useState('');
  const [masterEntryMode, setMasterEntryMode] = useState('BULK'); // 'BULK' | 'SINGLE' | 'LIST'
  const [singleAddError, setSingleAddError] = useState('');
  const [viewDetailEmp, setViewDetailEmp] = useState(null);
  const masterTableScrollRef = useRef(null);
  const [masterScrollPos, setMasterScrollPos] = useState(0);
  const [masterMaxScroll, setMasterMaxScroll] = useState(100);

  useEffect(() => {
    if (masterEntryMode !== 'LIST') return;
    const updateBounds = () => {
      const el = masterTableScrollRef.current;
      if (!el) return;
      const max = Math.max(0, el.scrollWidth - el.clientWidth);
      setMasterMaxScroll(max);
      setMasterScrollPos(el.scrollLeft);
    };
    const timer = setTimeout(updateBounds, 50);
    window.addEventListener('resize', updateBounds);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', updateBounds);
    };
  }, [masterEntryMode, employees.length, empSearch]);

  const handleScrollMasterTable = (delta) => {
    const el = masterTableScrollRef.current;
    if (!el) return;
    el.scrollBy({ left: delta, behavior: 'smooth' });
  };
  const [newEmp, setNewEmp] = useState({
    employeeNo: '',
    name: '',
    designation: 'Staff Nurse',
    department: 'Government Hospital, Virudhachalam',
    payScale: '₹ 9,300 – 34,800 + G.P. 4,450',
    basicPay: '',
    gpfNo: '',
    bankAccountNo: '',
    bankName: 'State Bank of India',
    branch: 'Virudhachalam',
    ifsc: '',
    dob: '',
    doj: '',
    dor: '',
    phone: ''
  });

  const [selectedEmpId, setSelectedEmpId] = useState(() => employees[0]?.id || 1);
  const selectedEmp = employees.find((e) => String(e.id) === String(selectedEmpId)) || employees[0] || DEFAULT_EMPLOYEES[0];

  // SPF Bill state
  const [spfForm, setSpfForm] = useState({
    billNo: 'SPF/GHVDM/2026/001',
    billDate: new Date().toISOString().slice(0, 10),
    subscriptionAmount: 18000,
    govtContribution: 10000,
    interestAmount: 4250
  });

  // FPF Proceeding state
  const [fpfForm, setFpfForm] = useState({
    procNo: 'Roc.No.1045/A1/2026',
    procDate: new Date().toISOString().slice(0, 10),
    retirementType: 'Superannuation',
    sanctionedAmount: 485000,
    remarks: 'Sanctioned towards Final Payment of Provident Fund / Family Benefit Fund.'
  });

  const handleAddEmployee = (e) => {
    e.preventDefault();
    const empNo = newEmp.employeeNo.trim();
    const empName = newEmp.name.trim();
    if (!empNo || !empName) {
      setSingleAddError('Employee Number and Employee Name are mandatory.');
      return;
    }
    const exists = employees.some((emp) => String(emp.employeeNo || '').trim() === empNo);
    if (exists) {
      setSingleAddError(`Duplicate Employee Number (${empNo}) – Already exists in Employee Master. Existing records cannot be overwritten.`);
      return;
    }
    setSingleAddError('');
    const item = { ...newEmp, employeeNo: empNo, name: empName, id: Date.now() };
    setEmployees((prev) => [...prev, item]);
    setSelectedEmpId(item.id);
    setNewEmp({
      employeeNo: '',
      name: '',
      designation: 'Staff Nurse',
      department: 'Government Hospital, Virudhachalam',
      payScale: '₹ 9,300 – 34,800 + G.P. 4,450',
      basicPay: '',
      gpfNo: '',
      bankAccountNo: '',
      bankName: 'State Bank of India',
      branch: 'Virudhachalam',
      ifsc: '',
      dob: '',
      doj: '',
      dor: '',
      phone: ''
    });
  };

  const handleExportBankExcel = () => {
    const rows = employees.map((e, i) => ({
      'Sl. No.': i + 1,
      'Employee No.': e.employeeNo,
      'Employee Name': e.name,
      'Designation': e.designation,
      'Department': e.department,
      'Bank Account Number': e.bankAccountNo,
      'Bank Name': e.bankName,
      'Branch': e.branch,
      'IFSC Code': e.ifsc
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Employee_Bank_Details');
    XLSX.writeFile(wb, 'IFHRM_Employee_Bank_Accounts.xlsx');
  };

  const activeMeta = IFHRM_MODULES.find((m) => m.key === activeModule);

  return (
    <div style={{ minHeight: '100vh', backgroundColor: '#f1f5f9', padding: '1rem 1.25rem' }}>
      <div style={{ maxWidth: '1440px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
        {/* Top Navigation Bar */}
        <div
          className="no-print"
          style={{
            background: 'linear-gradient(90deg, #0f294a 0%, #1e3a8a 100%)',
            color: '#ffffff',
            borderRadius: '12px',
            padding: '0.75rem 1.15rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.65rem',
            boxShadow: '0 6px 18px rgba(15, 23, 42, 0.14)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => navigate('/assistant-login')}
              style={{
                backgroundColor: '#ffffff',
                color: '#0f2d5c',
                border: 'none',
                borderRadius: '8px',
                padding: '0.45rem 0.9rem',
                fontWeight: 900,
                fontSize: '0.82rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px'
              }}
            >
              <ArrowLeft size={15} /> Back to Main Dashboard
            </button>

            {activeModule && (
              <button
                type="button"
                onClick={() => setActiveModule(null)}
                style={{
                  backgroundColor: '#9333ea',
                  color: '#ffffff',
                  border: '1.5px solid #d8b4fe',
                  borderRadius: '8px',
                  padding: '0.45rem 0.9rem',
                  fontWeight: 900,
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px'
                }}
              >
                <ArrowLeft size={15} /> Back to IFHRM Employee
              </button>
            )}

            <div>
              <div style={{ fontWeight: 900, fontSize: '1.05rem' }}>
                IFHRM EMPLOYEE {activeMeta ? `— ${activeMeta.title}` : 'DASHBOARD'}
              </div>
              <div style={{ fontSize: '0.74rem', color: '#cbd5e1', fontWeight: 700 }}>
                Government Hospital, Virudhachalam • Integrated Employee Services &amp; Bills
              </div>
            </div>
          </div>
        </div>

        {/* 7-Button Employee Dashboard Home */}
        {!activeModule && (
          <div style={{ backgroundColor: '#ffffff', borderRadius: '14px', border: '1.5px solid #cbd5e1', padding: '1.35rem', boxShadow: '0 6px 20px rgba(15, 23, 42, 0.08)' }}>
            <div style={{ fontWeight: 900, fontSize: '1rem', color: '#1e3a8a', marginBottom: '1rem', borderBottom: '2px solid #e2e8f0', paddingBottom: '0.5rem' }}>
              Select an IFHRM Employee Module (7 Modules)
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(310px, 1fr))', gap: '1rem' }}>
              {IFHRM_MODULES.map((mod) => {
                const Icon = mod.icon;
                return (
                  <div
                    key={mod.key}
                    onClick={() => setActiveModule(mod.key)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.9rem',
                      padding: '1rem 1.1rem',
                      borderRadius: '12px',
                      border: `2px solid ${mod.border}`,
                      backgroundColor: '#ffffff',
                      cursor: 'pointer',
                      boxShadow: '0 3px 10px rgba(15, 23, 42, 0.06)',
                      transition: 'transform 0.12s ease'
                    }}
                  >
                    <div style={{
                      width: '46px',
                      height: '46px',
                      borderRadius: '11px',
                      backgroundColor: mod.bg,
                      color: mod.color,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0
                    }}>
                      <Icon size={23} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: '0.72rem', fontWeight: 900, color: mod.color }}>MODULE {mod.slNo}</div>
                      <div style={{ fontSize: '0.96rem', fontWeight: 900, color: '#0f172a' }}>{mod.title}</div>
                      <div style={{ fontSize: '0.76rem', color: '#475569', fontWeight: 600 }}>{mod.subtitle}</div>
                    </div>
                    <ChevronRight size={18} color="#64748b" />
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 1. EMPLOYEE MASTER */}
        {activeModule === 'MASTER' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => setMasterEntryMode('BULK')}
                style={{
                  padding: '0.5rem 1.1rem',
                  borderRadius: '8px',
                  border: masterEntryMode === 'BULK' ? 'none' : '1.5px solid #93c5fd',
                  backgroundColor: masterEntryMode === 'BULK' ? '#1d4ed8' : '#ffffff',
                  color: masterEntryMode === 'BULK' ? '#ffffff' : '#1e3a8a',
                  fontWeight: 900,
                  fontSize: '0.84rem',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
              >
                <FileSpreadsheet size={16} /> Bulk Upload (Excel)
              </button>
              <button
                type="button"
                onClick={() => setMasterEntryMode('SINGLE')}
                style={{
                  padding: '0.5rem 1.1rem',
                  borderRadius: '8px',
                  border: masterEntryMode === 'SINGLE' ? 'none' : '1.5px solid #93c5fd',
                  backgroundColor: masterEntryMode === 'SINGLE' ? '#1d4ed8' : '#ffffff',
                  color: masterEntryMode === 'SINGLE' ? '#ffffff' : '#1e3a8a',
                  fontWeight: 900,
                  fontSize: '0.84rem',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
              >
                <Plus size={16} /> Add Single Employee
              </button>
              <button
                type="button"
                onClick={() => setMasterEntryMode('LIST')}
                style={{
                  padding: '0.5rem 1.1rem',
                  borderRadius: '8px',
                  border: masterEntryMode === 'LIST' ? 'none' : '1.5px solid #93c5fd',
                  backgroundColor: masterEntryMode === 'LIST' ? '#1d4ed8' : '#ffffff',
                  color: masterEntryMode === 'LIST' ? '#ffffff' : '#1e3a8a',
                  fontWeight: 900,
                  fontSize: '0.84rem',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
              >
                <Users size={16} /> Employee Master List ({employees.length})
              </button>
            </div>

            {masterEntryMode === 'BULK' && (
              <EmployeeMasterBulkUpload
                existingEmployees={employees}
                onSaveEmployees={(newRecords) => {
                  setEmployees((prev) => {
                    const existingSet = new Set(prev.map((emp) => String(emp.employeeNo || '').trim()));
                    const uniqueNew = newRecords.filter((rec) => !existingSet.has(String(rec.employeeNo || '').trim()));
                    return [...prev, ...uniqueNew];
                  });
                }}
              />
            )}

            {masterEntryMode === 'SINGLE' && (
              <form onSubmit={handleAddEmployee} style={{ backgroundColor: '#ffffff', borderRadius: '12px', border: '1.5px solid #93c5fd', padding: '1rem' }}>
                <div style={{ fontWeight: 900, color: '#1e3a8a', marginBottom: '0.75rem' }}>Add Employee to Master</div>
                {singleAddError && (
                  <div style={{ marginBottom: '0.75rem', padding: '0.55rem 0.8rem', borderRadius: '8px', backgroundColor: '#fef2f2', border: '1px solid #fca5a5', color: '#b91c1c', fontWeight: 800, fontSize: '0.82rem' }}>
                    {singleAddError}
                  </div>
                )}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '0.65rem', fontSize: '0.8rem' }}>
                  {[
                    ['Employee No. *', 'employeeNo', 'text'],
                    ['Employee Name *', 'name', 'text'],
                    ['Designation', 'designation', 'text'],
                    ['Department', 'department', 'text'],
                    ['Pay Scale', 'payScale', 'text'],
                    ['Basic Pay (₹)', 'basicPay', 'number'],
                    ['GPF / CPS No.', 'gpfNo', 'text'],
                    ['Bank Account No.', 'bankAccountNo', 'text'],
                    ['Bank Name', 'bankName', 'text'],
                    ['Branch', 'branch', 'text'],
                    ['IFSC Code', 'ifsc', 'text'],
                    ['Phone', 'phone', 'text']
                  ].map(([lbl, key, type]) => (
                    <div key={key}>
                      <label style={{ display: 'block', fontWeight: 800, marginBottom: '3px', color: '#334155' }}>{lbl}</label>
                      <input
                        type={type}
                        value={newEmp[key]}
                        onChange={(e) => setNewEmp((p) => ({ ...p, [key]: e.target.value }))}
                        style={{ width: '100%', padding: '0.4rem 0.55rem', border: '1px solid #cbd5e1', borderRadius: '6px', fontWeight: 700 }}
                      />
                    </div>
                  ))}
                </div>
                <button type="submit" style={{ marginTop: '0.8rem', backgroundColor: '#1d4ed8', color: '#ffffff', border: 'none', borderRadius: '8px', padding: '0.5rem 1.2rem', fontWeight: 900, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                  <Plus size={16} /> Add Employee
                </button>
              </form>
            )}

            {masterEntryMode === 'LIST' && (
              <div style={{ backgroundColor: '#ffffff', borderRadius: '12px', border: '1.5px solid #93c5fd', padding: '1rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <div style={{ fontWeight: 900, fontSize: '1rem', color: '#0f172a' }}>Employee Master List ({employees.length})</div>
                  <div style={{ position: 'relative', width: '260px' }}>
                    <Search size={14} style={{ position: 'absolute', left: '8px', top: '50%', transform: 'translateY(-50%)', color: '#64748b' }} />
                    <input value={empSearch} onChange={(e) => setEmpSearch(e.target.value)} placeholder="Search Employee..." style={{ width: '100%', padding: '0.35rem 0.5rem 0.35rem 1.75rem', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '0.8rem' }} />
                  </div>
                </div>
                {/* Horizontal Scroll Left / Slider / Scroll Right Bar */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.75rem',
                    marginBottom: '0.75rem',
                    padding: '0.45rem 0.65rem',
                    backgroundColor: '#f8fafc',
                    border: '1px solid #cbd5e1',
                    borderRadius: '10px'
                  }}
                >
                  <button
                    type="button"
                    onClick={() => handleScrollMasterTable(-420)}
                    style={{
                      backgroundColor: '#1d4ed8',
                      color: '#ffffff',
                      border: 'none',
                      borderRadius: '9999px',
                      padding: '0.4rem 0.95rem',
                      fontWeight: 900,
                      fontSize: '0.8rem',
                      cursor: 'pointer',
                      whiteSpace: 'nowrap'
                    }}
                  >
                    ◀ Scroll Left
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={masterMaxScroll || 1}
                    value={Math.min(masterScrollPos, masterMaxScroll || 1)}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setMasterScrollPos(val);
                      if (masterTableScrollRef.current) {
                        masterTableScrollRef.current.scrollLeft = val;
                      }
                    }}
                    style={{ flex: 1, cursor: 'pointer', accentColor: '#1d4ed8' }}
                    aria-label="Scroll Employee Master Table Horizontally"
                  />
                  <button
                    type="button"
                    onClick={() => handleScrollMasterTable(420)}
                    style={{
                      backgroundColor: '#1d4ed8',
                      color: '#ffffff',
                      border: 'none',
                      borderRadius: '9999px',
                      padding: '0.4rem 0.95rem',
                      fontWeight: 900,
                      fontSize: '0.8rem',
                      cursor: 'pointer',
                      whiteSpace: 'nowrap'
                    }}
                  >
                    Scroll Right ▶
                  </button>
                </div>

                <div
                  ref={masterTableScrollRef}
                  onScroll={(e) => {
                    const el = e.currentTarget;
                    setMasterScrollPos(el.scrollLeft);
                    const max = Math.max(0, el.scrollWidth - el.clientWidth);
                    if (max !== masterMaxScroll) setMasterMaxScroll(max);
                  }}
                  style={{ overflowX: 'auto' }}
                >
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem', whiteSpace: 'nowrap' }}>
                    <thead>
                      <tr style={{ backgroundColor: '#ffffff', color: '#1d4ed8' }}>
                        {[
                          'Sl.No',
                          'District',
                          'Treasury',
                          'Hod Code',
                          'Hod Name',
                          'DDO Code',
                          'DDO Name',
                          'Office',
                          'Emp Number',
                          'Emp Name',
                          'Gender',
                          'DOJ',
                          'DOB',
                          'DOR',
                          'Employee category',
                          'PF Type',
                          'GBM ID',
                          'PF Number',
                          'Assignment Status',
                          'Phone Number',
                          'Email ID',
                          'Post Type',
                          'Post Name',
                          'Pay Group',
                          'Pay Scale',
                          'Basic Pay',
                          'Bank Account Number',
                          'IFSC',
                          'Bank Name',
                          'Bank Branch Name',
                          'Bank Category',
                          'Action'
                        ].map((col) => (
                          <th
                            key={col}
                            style={{
                              padding: '8px 6px',
                              border: '1px solid #0f172a',
                              backgroundColor: col === 'Emp Number' ? '#ffff00' : '#ffffff',
                              color: '#1d4ed8',
                              fontWeight: 800,
                              height: '130px',
                              verticalAlign: 'bottom',
                              textAlign: 'center'
                            }}
                          >
                            <div
                              style={{
                                writingMode: 'vertical-rl',
                                transform: 'rotate(180deg)',
                                margin: '0 auto',
                                whiteSpace: 'nowrap'
                              }}
                            >
                              {col}
                            </div>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {employees
                        .filter((e) =>
                          !empSearch.trim() ||
                          `${e.employeeNo} ${e.name} ${e.postName || e.designation || ''} ${e.office || e.department || ''} ${e.pfNumber || e.gpfNo || ''} ${e.bankAccountNo || ''}`
                            .toLowerCase()
                            .includes(empSearch.toLowerCase())
                        )
                        .map((emp, idx) => (
                          <tr key={emp.id} style={{ borderBottom: '1px solid #cbd5e1', backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                            <td style={{ padding: '6px 8px', textAlign: 'center', fontWeight: 800, border: '1px solid #cbd5e1' }}>{idx + 1}</td>
                            <td style={{ padding: '6px 8px', textAlign: 'center', border: '1px solid #cbd5e1' }}>{emp.district || '—'}</td>
                            <td style={{ padding: '6px 8px', textAlign: 'center', border: '1px solid #cbd5e1' }}>{emp.treasury || '—'}</td>
                            <td style={{ padding: '6px 8px', textAlign: 'center', border: '1px solid #cbd5e1' }}>{emp.hodCode || '—'}</td>
                            <td style={{ padding: '6px 8px', textAlign: 'left', border: '1px solid #cbd5e1' }}>{emp.hodName || '—'}</td>
                            <td style={{ padding: '6px 8px', textAlign: 'center', border: '1px solid #cbd5e1' }}>{emp.ddoCode || '—'}</td>
                            <td style={{ padding: '6px 8px', textAlign: 'left', border: '1px solid #cbd5e1' }}>{emp.ddoName || '—'}</td>
                            <td style={{ padding: '6px 8px', textAlign: 'left', border: '1px solid #cbd5e1' }}>{emp.office || emp.department || '—'}</td>
                            <td style={{ padding: '6px 8px', textAlign: 'center', fontWeight: 900, color: '#0f172a', backgroundColor: '#ffff00', border: '1px solid #cbd5e1' }}>{emp.employeeNo}</td>
                            <td style={{ padding: '6px 8px', textAlign: 'left', fontWeight: 800, border: '1px solid #cbd5e1' }}>{emp.name}</td>
                            <td style={{ padding: '6px 8px', textAlign: 'center', border: '1px solid #cbd5e1' }}>{emp.gender || '—'}</td>
                            <td style={{ padding: '6px 8px', textAlign: 'center', border: '1px solid #cbd5e1' }}>{emp.doj || '—'}</td>
                            <td style={{ padding: '6px 8px', textAlign: 'center', border: '1px solid #cbd5e1' }}>{emp.dob || '—'}</td>
                            <td style={{ padding: '6px 8px', textAlign: 'center', border: '1px solid #cbd5e1' }}>{emp.dor || '—'}</td>
                            <td style={{ padding: '6px 8px', textAlign: 'center', border: '1px solid #cbd5e1' }}>{emp.employeeCategory || '—'}</td>
                            <td style={{ padding: '6px 8px', textAlign: 'center', border: '1px solid #cbd5e1' }}>{emp.pfType || '—'}</td>
                            <td style={{ padding: '6px 8px', textAlign: 'center', border: '1px solid #cbd5e1' }}>{emp.gbmId || '—'}</td>
                            <td style={{ padding: '6px 8px', textAlign: 'center', border: '1px solid #cbd5e1' }}>{emp.pfNumber || emp.gpfNo || '—'}</td>
                            <td style={{ padding: '6px 8px', textAlign: 'center', border: '1px solid #cbd5e1' }}>{emp.assignmentStatus || '—'}</td>
                            <td style={{ padding: '6px 8px', textAlign: 'center', border: '1px solid #cbd5e1' }}>{emp.phone || '—'}</td>
                            <td style={{ padding: '6px 8px', textAlign: 'left', border: '1px solid #cbd5e1' }}>{emp.emailId || '—'}</td>
                            <td style={{ padding: '6px 8px', textAlign: 'center', border: '1px solid #cbd5e1' }}>{emp.postType || '—'}</td>
                            <td style={{ padding: '6px 8px', textAlign: 'left', border: '1px solid #cbd5e1' }}>{emp.postName || emp.designation || '—'}</td>
                            <td style={{ padding: '6px 8px', textAlign: 'center', border: '1px solid #cbd5e1' }}>{emp.payGroup || '—'}</td>
                            <td style={{ padding: '6px 8px', textAlign: 'center', border: '1px solid #cbd5e1' }}>{emp.payScale || '—'}</td>
                            <td style={{ padding: '6px 8px', textAlign: 'right', border: '1px solid #cbd5e1' }}>{emp.basicPay || '—'}</td>
                            <td style={{ padding: '6px 8px', textAlign: 'center', fontFamily: 'monospace', border: '1px solid #cbd5e1' }}>{emp.bankAccountNo || '—'}</td>
                            <td style={{ padding: '6px 8px', textAlign: 'center', fontFamily: 'monospace', border: '1px solid #cbd5e1' }}>{emp.ifsc || '—'}</td>
                            <td style={{ padding: '6px 8px', textAlign: 'left', border: '1px solid #cbd5e1' }}>{emp.bankName || '—'}</td>
                            <td style={{ padding: '6px 8px', textAlign: 'left', border: '1px solid #cbd5e1' }}>{emp.branch || '—'}</td>
                            <td style={{ padding: '6px 8px', textAlign: 'center', border: '1px solid #cbd5e1' }}>{emp.bankCategory || '—'}</td>
                            <td style={{ padding: '6px 8px', textAlign: 'center', border: '1px solid #cbd5e1' }}>
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                <button
                                  type="button"
                                  onClick={() => setViewDetailEmp(emp)}
                                  style={{
                                    backgroundColor: '#eff6ff',
                                    color: '#1d4ed8',
                                    border: '1px solid #93c5fd',
                                    borderRadius: '6px',
                                    padding: '3px 8px',
                                    fontWeight: 800,
                                    fontSize: '0.74rem',
                                    cursor: 'pointer',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '4px'
                                  }}
                                >
                                  <Eye size={13} /> View Details
                                </button>
                                <button type="button" onClick={() => setEmployees((p) => p.filter((x) => x.id !== emp.id))} style={{ background: 'none', border: 'none', color: '#dc2626', cursor: 'pointer' }} title="Delete">
                                  <Trash2 size={15} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* 2. EMPLOYEE PROFILE */}
        {activeModule === 'PROFILE' && (
          <div style={{ backgroundColor: '#ffffff', borderRadius: '12px', border: '1.5px solid #86efac', padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
              <select value={selectedEmpId} onChange={(e) => setSelectedEmpId(e.target.value)} style={{ padding: '0.45rem 0.75rem', borderRadius: '8px', border: '1.5px solid #15803d', fontWeight: 800 }}>
                {employees.map((e) => <option key={e.id} value={e.id}>{e.employeeNo} — {e.name}</option>)}
              </select>
              <button type="button" onClick={() => window.print()} style={{ backgroundColor: '#15803d', color: '#ffffff', border: 'none', borderRadius: '8px', padding: '0.45rem 1rem', fontWeight: 900, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                <Printer size={15} /> Print Profile
              </button>
            </div>
            <div style={{ border: '2px solid #0f294a', borderRadius: '10px', padding: '1.25rem' }}>
              <h3 style={{ margin: '0 0 1rem', color: '#0f294a', borderBottom: '2px solid #cbd5e1', paddingBottom: '0.4rem' }}>
                EMPLOYEE SERVICE PROFILE — {selectedEmp.name}
              </h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '0.75rem', fontSize: '0.88rem' }}>
                {[
                  ['Employee Number', selectedEmp.employeeNo],
                  ['Employee Name', selectedEmp.name],
                  ['Designation', selectedEmp.designation],
                  ['Department / Office', selectedEmp.department],
                  ['Pay Scale', selectedEmp.payScale],
                  ['Basic Pay', selectedEmp.basicPay ? `₹ ${selectedEmp.basicPay}` : '—'],
                  ['GPF / CPS Number', selectedEmp.gpfNo || '—'],
                  ['Date of Birth', selectedEmp.dob || '—'],
                  ['Date of Joining', selectedEmp.doj || '—'],
                  ['Date of Retirement', selectedEmp.dor || '—'],
                  ['Mobile Number', selectedEmp.phone || '—'],
                  ['Bank & Account', `${selectedEmp.bankName || ''} (${selectedEmp.bankAccountNo || '—'})`]
                ].map(([k, v]) => (
                  <div key={k} style={{ padding: '0.45rem 0.65rem', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '6px' }}>
                    <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#64748b' }}>{k}</div>
                    <div style={{ fontWeight: 900, color: '#0f172a' }}>{v}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 3. EMPLOYEE BANK ACCOUNT NUMBER */}
        {activeModule === 'BANK' && (
          <div style={{ backgroundColor: '#ffffff', borderRadius: '12px', border: '1.5px solid #fde047', padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div style={{ fontWeight: 900, fontSize: '1rem', color: '#92400e' }}>Employee Bank Account Directory</div>
              <button type="button" onClick={handleExportBankExcel} style={{ backgroundColor: '#15803d', color: '#ffffff', border: 'none', borderRadius: '8px', padding: '0.45rem 0.95rem', fontWeight: 900, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                <Download size={15} /> Export Bank Schedule Excel
              </button>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                <thead>
                  <tr style={{ backgroundColor: '#0f294a', color: '#ffffff', textAlign: 'left' }}>
                    <th style={{ padding: '7px 8px' }}>Sl.</th>
                    <th style={{ padding: '7px 8px' }}>Employee No</th>
                    <th style={{ padding: '7px 8px' }}>Employee Name</th>
                    <th style={{ padding: '7px 8px' }}>Bank Account Number</th>
                    <th style={{ padding: '7px 8px' }}>Bank Name</th>
                    <th style={{ padding: '7px 8px' }}>Branch</th>
                    <th style={{ padding: '7px 8px' }}>IFSC Code</th>
                  </tr>
                </thead>
                <tbody>
                  {employees.map((e, i) => (
                    <tr key={e.id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                      <td style={{ padding: '6px 8px', fontWeight: 800 }}>{i + 1}</td>
                      <td style={{ padding: '6px 8px', fontWeight: 900, color: '#1d4ed8' }}>{e.employeeNo}</td>
                      <td style={{ padding: '6px 8px', fontWeight: 800 }}>{e.name}</td>
                      <td style={{ padding: '6px 8px', fontWeight: 900, fontFamily: 'monospace' }}>{e.bankAccountNo || '—'}</td>
                      <td style={{ padding: '6px 8px' }}>{e.bankName || '—'}</td>
                      <td style={{ padding: '6px 8px' }}>{e.branch || '—'}</td>
                      <td style={{ padding: '6px 8px', fontWeight: 800, fontFamily: 'monospace' }}>{e.ifsc || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 4. EMPLOYEE GPF (Existing GPF Module Preserved Intact) */}
        {activeModule === 'GPF' && <GpfPartFinalView />}

        {/* 5. EMPLOYEE SALARY ARREAR BILLS (IDA ARREAR CLAIM) */}
        {activeModule === 'ARREAR' && <IdaArrearClaimView employees={employees} />}

        {/* 6. EMPLOYEE SPF BILL */}
        {activeModule === 'SPF' && (
          <div style={{ backgroundColor: '#ffffff', borderRadius: '12px', border: '1.5px solid #67e8f9', padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div className="no-print" style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: '0.65rem', fontSize: '0.8rem' }}>
              <div>
                <label style={{ fontWeight: 800 }}>Employee</label>
                <select value={selectedEmpId} onChange={(e) => setSelectedEmpId(e.target.value)} style={{ width: '100%', padding: '0.4rem', borderRadius: '6px', border: '1px solid #cbd5e1', fontWeight: 700 }}>
                  {employees.map((e) => <option key={e.id} value={e.id}>{e.employeeNo} - {e.name}</option>)}
                </select>
              </div>
              <div>
                <label style={{ fontWeight: 800 }}>SPF Bill No.</label>
                <input value={spfForm.billNo} onChange={(e) => setSpfForm((p) => ({ ...p, billNo: e.target.value }))} style={{ width: '100%', padding: '0.4rem', borderRadius: '6px', border: '1px solid #cbd5e1', fontWeight: 700 }} />
              </div>
              <div>
                <label style={{ fontWeight: 800 }}>Subscription (₹)</label>
                <input type="number" value={spfForm.subscriptionAmount} onChange={(e) => setSpfForm((p) => ({ ...p, subscriptionAmount: e.target.value }))} style={{ width: '100%', padding: '0.4rem', borderRadius: '6px', border: '1px solid #cbd5e1', fontWeight: 700 }} />
              </div>
              <div>
                <label style={{ fontWeight: 800 }}>Govt Contribution (₹)</label>
                <input type="number" value={spfForm.govtContribution} onChange={(e) => setSpfForm((p) => ({ ...p, govtContribution: e.target.value }))} style={{ width: '100%', padding: '0.4rem', borderRadius: '6px', border: '1px solid #cbd5e1', fontWeight: 700 }} />
              </div>
              <div>
                <label style={{ fontWeight: 800 }}>Interest (₹)</label>
                <input type="number" value={spfForm.interestAmount} onChange={(e) => setSpfForm((p) => ({ ...p, interestAmount: e.target.value }))} style={{ width: '100%', padding: '0.4rem', borderRadius: '6px', border: '1px solid #cbd5e1', fontWeight: 700 }} />
              </div>
            </div>
            <div style={{ border: '2px solid #0f294a', borderRadius: '10px', padding: '1.25rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                <h3 style={{ margin: 0, color: '#0f294a' }}>SPECIAL PROVIDENT FUND (SPF) BILL — {spfForm.billNo}</h3>
                <button type="button" className="no-print" onClick={() => window.print()} style={{ backgroundColor: '#0e7490', color: '#ffffff', border: 'none', borderRadius: '7px', padding: '0.42rem 0.9rem', fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                  <Printer size={15} /> Print SPF Bill
                </button>
              </div>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.86rem' }}>
                <tbody>
                  <tr><td style={{ padding: '6px', border: '1px solid #cbd5e1', fontWeight: 800 }}>Employee Name &amp; No.</td><td style={{ padding: '6px', border: '1px solid #cbd5e1' }}>{selectedEmp.name} ({selectedEmp.employeeNo}) — {selectedEmp.designation}</td></tr>
                  <tr><td style={{ padding: '6px', border: '1px solid #cbd5e1', fontWeight: 800 }}>Subscription Amount</td><td style={{ padding: '6px', border: '1px solid #cbd5e1' }}>₹ {Number(spfForm.subscriptionAmount || 0).toLocaleString('en-IN')}</td></tr>
                  <tr><td style={{ padding: '6px', border: '1px solid #cbd5e1', fontWeight: 800 }}>Government Contribution</td><td style={{ padding: '6px', border: '1px solid #cbd5e1' }}>₹ {Number(spfForm.govtContribution || 0).toLocaleString('en-IN')}</td></tr>
                  <tr><td style={{ padding: '6px', border: '1px solid #cbd5e1', fontWeight: 800 }}>Accrued Interest</td><td style={{ padding: '6px', border: '1px solid #cbd5e1' }}>₹ {Number(spfForm.interestAmount || 0).toLocaleString('en-IN')}</td></tr>
                  <tr style={{ backgroundColor: '#ecfeff', fontWeight: 900 }}>
                    <td style={{ padding: '8px', border: '1px solid #cbd5e1' }}>TOTAL SPF BILL AMOUNT</td>
                    <td style={{ padding: '8px', border: '1px solid #cbd5e1', color: '#0e7490', fontSize: '1rem' }}>
                      ₹ {(Number(spfForm.subscriptionAmount || 0) + Number(spfForm.govtContribution || 0) + Number(spfForm.interestAmount || 0)).toLocaleString('en-IN')}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 7. EMPLOYEE FPF BILL PROCEEDING */}
        {activeModule === 'FPF' && (
          <div style={{ backgroundColor: '#ffffff', borderRadius: '12px', border: '1.5px solid #c4b5fd', padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div className="no-print" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '0.65rem', fontSize: '0.8rem' }}>
              <div>
                <label style={{ fontWeight: 800 }}>Employee</label>
                <select value={selectedEmpId} onChange={(e) => setSelectedEmpId(e.target.value)} style={{ width: '100%', padding: '0.4rem', borderRadius: '6px', border: '1px solid #cbd5e1', fontWeight: 700 }}>
                  {employees.map((e) => <option key={e.id} value={e.id}>{e.employeeNo} - {e.name}</option>)}
                </select>
              </div>
              <div>
                <label style={{ fontWeight: 800 }}>Proceeding No.</label>
                <input value={fpfForm.procNo} onChange={(e) => setFpfForm((p) => ({ ...p, procNo: e.target.value }))} style={{ width: '100%', padding: '0.4rem', borderRadius: '6px', border: '1px solid #cbd5e1', fontWeight: 700 }} />
              </div>
              <div>
                <label style={{ fontWeight: 800 }}>Proceeding Date</label>
                <input type="date" value={fpfForm.procDate} onChange={(e) => setFpfForm((p) => ({ ...p, procDate: e.target.value }))} style={{ width: '100%', padding: '0.4rem', borderRadius: '6px', border: '1px solid #cbd5e1', fontWeight: 700 }} />
              </div>
              <div>
                <label style={{ fontWeight: 800 }}>Sanctioned Amount (₹)</label>
                <input type="number" value={fpfForm.sanctionedAmount} onChange={(e) => setFpfForm((p) => ({ ...p, sanctionedAmount: e.target.value }))} style={{ width: '100%', padding: '0.4rem', borderRadius: '6px', border: '1px solid #cbd5e1', fontWeight: 800 }} />
              </div>
            </div>

            <div style={{ border: '2px solid #0f294a', borderRadius: '10px', padding: '1.5rem', lineHeight: 1.65 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                <div style={{ fontWeight: 900, fontSize: '1rem', color: '#0f294a' }}>PROCEEDINGS OF THE CHIEF CIVIL SURGEON &amp; MEDICAL OFFICER, GOVT. HOSPITAL, VIRUDHACHALAM</div>
                <button type="button" className="no-print" onClick={() => window.print()} style={{ backgroundColor: '#5b21b6', color: '#ffffff', border: 'none', borderRadius: '7px', padding: '0.42rem 0.9rem', fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                  <Printer size={15} /> Print Proceeding
                </button>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, marginBottom: '1rem' }}>
                <span>{fpfForm.procNo}</span>
                <span>Dated: {fpfForm.procDate}</span>
              </div>
              <p style={{ margin: '0 0 0.75rem', fontWeight: 700 }}>
                Sub: IFHRM – Employee FPF Bill Proceeding – Sanction of Final Payment of Provident Fund ({fpfForm.retirementType}) to <strong>{selectedEmp.name}</strong> ({selectedEmp.designation}, Emp No: {selectedEmp.employeeNo}) – Orders Issued.
              </p>
              <p style={{ margin: '0 0 1rem' }}>
                Sanction is hereby accorded for the payment of <strong>₹ {Number(fpfForm.sanctionedAmount || 0).toLocaleString('en-IN')}/-</strong> towards Final Payment (FPF) in respect of <strong>{selectedEmp.name}</strong>, {selectedEmp.designation}, {selectedEmp.department} (GPF/CPS No: {selectedEmp.gpfNo || '—'}, Bank A/c: {selectedEmp.bankAccountNo || '—'}, IFSC: {selectedEmp.ifsc || '—'}). {fpfForm.remarks}
              </p>
              <div style={{ textAlign: 'right', fontWeight: 900, marginTop: '2rem' }}>
                Chief Civil Surgeon &amp; Medical Officer<br />Government Hospital, Virudhachalam
              </div>
            </div>
          </div>
        )}

        {/* Employee Full Details Modal (View Details button) */}
        {viewDetailEmp && (
          <div
            style={{
              position: 'fixed',
              inset: 0,
              backgroundColor: 'rgba(15, 23, 42, 0.55)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '1rem',
              zIndex: 1100
            }}
          >
            <div style={{ backgroundColor: '#ffffff', borderRadius: '14px', maxWidth: '900px', width: '100%', maxHeight: '88vh', display: 'flex', flexDirection: 'column', overflow: 'hidden', border: '2px solid #93c5fd' }}>
              <div style={{ background: 'linear-gradient(90deg, #0f294a 0%, #1e3a8a 100%)', color: '#ffffff', padding: '0.85rem 1.15rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontWeight: 900, fontSize: '1rem' }}>Employee Master Details — {viewDetailEmp.name}</div>
                  <div style={{ fontSize: '0.78rem', color: '#fde047', fontWeight: 800 }}>Emp Number: {viewDetailEmp.employeeNo}</div>
                </div>
                <button type="button" onClick={() => setViewDetailEmp(null)} style={{ background: 'none', border: 'none', color: '#ffffff', fontSize: '1.15rem', fontWeight: 900, cursor: 'pointer' }}>
                  ✕
                </button>
              </div>
              <div style={{ padding: '1rem', overflowY: 'auto', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '0.65rem', fontSize: '0.82rem' }}>
                {[
                  ['Emp Number', viewDetailEmp.employeeNo, true],
                  ['Emp Name', viewDetailEmp.name],
                  ['District', viewDetailEmp.district],
                  ['Treasury', viewDetailEmp.treasury],
                  ['Hod Code', viewDetailEmp.hodCode],
                  ['Hod Name', viewDetailEmp.hodName],
                  ['DDO Code', viewDetailEmp.ddoCode],
                  ['DDO Name', viewDetailEmp.ddoName],
                  ['Office', viewDetailEmp.office || viewDetailEmp.department],
                  ['Gender', viewDetailEmp.gender],
                  ['DOJ', viewDetailEmp.doj],
                  ['DOB', viewDetailEmp.dob],
                  ['DOR', viewDetailEmp.dor],
                  ['Employee category', viewDetailEmp.employeeCategory],
                  ['PF Type', viewDetailEmp.pfType],
                  ['GBM ID', viewDetailEmp.gbmId],
                  ['PF Number', viewDetailEmp.pfNumber || viewDetailEmp.gpfNo],
                  ['Assignment Status', viewDetailEmp.assignmentStatus],
                  ['Phone Number', viewDetailEmp.phone],
                  ['Email ID', viewDetailEmp.emailId],
                  ['Post Type', viewDetailEmp.postType],
                  ['Post Name', viewDetailEmp.postName || viewDetailEmp.designation],
                  ['Pay Group', viewDetailEmp.payGroup],
                  ['Pay Scale', viewDetailEmp.payScale],
                  ['Basic Pay', viewDetailEmp.basicPay],
                  ['Bank Account Number', viewDetailEmp.bankAccountNo],
                  ['IFSC', viewDetailEmp.ifsc],
                  ['Bank Name', viewDetailEmp.bankName],
                  ['Bank Branch Name', viewDetailEmp.branch],
                  ['Bank Category', viewDetailEmp.bankCategory]
                ].map(([label, val, highlight]) => (
                  <div
                    key={label}
                    style={{
                      padding: '0.5rem 0.65rem',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      backgroundColor: highlight ? '#fef08a' : '#f8fafc'
                    }}
                  >
                    <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#475569' }}>{label}</div>
                    <div style={{ fontWeight: 900, color: '#0f172a', wordBreak: 'break-word' }}>{val || '—'}</div>
                  </div>
                ))}
              </div>
              <div style={{ padding: '0.75rem 1.15rem', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end', backgroundColor: '#f8fafc' }}>
                <button type="button" onClick={() => setViewDetailEmp(null)} style={{ padding: '0.45rem 1.1rem', borderRadius: '8px', border: 'none', backgroundColor: '#1e3a8a', color: '#ffffff', fontWeight: 800, cursor: 'pointer' }}>
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

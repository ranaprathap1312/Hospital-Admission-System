import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  FilePlus2, Search, BarChart3, Database, Save, RotateCcw, CheckCircle,
  AlertTriangle, Check, ChevronDown, ChevronLeft, ChevronRight, Printer,
  FileSpreadsheet, FileText, Download, ArrowLeft, Info
} from 'lucide-react';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import tnLogo from '../../asserts/tn_logo.jpg';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'https://api.ghvdm.org';

const DEFAULT_DEPARTMENTS = [
  'Administration', 'Accounts', 'Stores', 'Pharmacy', 'Laboratory', 'Blood Bank',
  'X-Ray / Radiology', 'ECG', 'Casualty / Emergency', 'OPD', 'Medical Records',
  'M1 Ward', 'M2 Ward', 'F1 Ward', 'F2 Ward', 'Labour Ward', 'PS1 Ward', 'PS2 Ward',
  'Children Ward', 'Eye Ward', 'HD Unit', 'Maternity Ward', 'Operation Theatre', 'Diet Section'
];

const DEFAULT_DESIGNATIONS = [
  'Chief Civil Surgeon', 'Medical Officer', 'Office Superintendent', 'Nursing Superintendent',
  'Staff Nurse', 'Nursing Officer', 'Junior Assistant', 'Senior Assistant', 'Account Assistant',
  'Pharmacist', 'Lab Technician', 'Radiographer', 'Store Keeper', 'Record Clerk',
  'Data Entry Operator', 'Dialysis Technician', 'Multi Purpose Worker', 'Ward Attender'
];

const DEFAULT_REGISTERS = [
  'Attendance Register', 'Inward Register', 'Outward Register', 'Cash Book Register',
  'Stock Register', 'Medicine Stock Register', 'Laboratory Register', 'Admission Register',
  'Discharge Register', 'Ward Register', 'Treatment Register', 'Patient Care Register',
  'Nursing Duty Register', 'Delivery Register', 'Labour Register', 'MLC Register',
  'Death Register', 'Birth Register', 'Dialysis Register', 'Diet Register', 'Issue Register'
];

const SIZE_OPTIONS = ['A4 Size Book', 'A3 Size Book', 'Legal Size Book', 'Foolscap'];
const RETENTION_OPTIONS = ['1 Year', '2 Years', '3 Years', '5 Years', '10 Years', 'Permanent'];
const RECORD_TYPES = ['In Use', 'Completed', 'Closed'];

const formatDateDMY = (val) => {
  if (!val) return '—';
  const s = String(val).trim();
  if (!s || s === '—' || s === '-') return '—';
  const iso = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (iso) return `${iso[3].padStart(2, '0')}-${iso[2].padStart(2, '0')}-${iso[1]}`;
  const dmy = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (dmy) return `${dmy[1].padStart(2, '0')}-${dmy[2].padStart(2, '0')}-${dmy[3]}`;
  return s;
};

// Reusable Searchable Dropdown with mandatory "Other" option at bottom
const SearchableSelectWithOther = ({
  label,
  required = true,
  options,
  value,
  otherValue,
  onSelectChange,
  onOtherChange,
  bgColor = '#ffffff',
  borderColor = '#94a3b8',
  placeholder = 'Select',
  includeOther = true
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapRef = useRef(null);
  const searchInputRef = useRef(null);

  useEffect(() => {
    const onDocClick = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  useEffect(() => {
    if (open) {
      setTimeout(() => searchInputRef.current?.focus(), 30);
    } else {
      setQuery('');
    }
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((opt) => opt.toLowerCase().includes(q));
  }, [options, query]);

  const displayLabel = value === '__OTHER__'
    ? (otherValue ? `Other: ${otherValue}` : 'Other')
    : (value || placeholder);

  return (
    <div ref={wrapRef} style={{ position: 'relative' }}>
      <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 800, color: '#0f172a', marginBottom: '4px' }}>
        {label} {required && <span style={{ color: '#dc2626' }}>*</span>}
      </label>

      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        style={{
          width: '100%',
          padding: '0.52rem 0.65rem',
          borderRadius: '7px',
          border: `1.5px solid ${borderColor}`,
          backgroundColor: bgColor,
          color: value ? '#0f172a' : '#334155',
          fontSize: '0.88rem',
          fontWeight: 800,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '6px',
          cursor: 'pointer',
          textAlign: 'left',
          boxSizing: 'border-box'
        }}
      >
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{displayLabel}</span>
        <ChevronDown size={16} style={{ flexShrink: 0, color: '#334155' }} />
      </button>

      {open && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: 0,
            right: 0,
            zIndex: 500,
            backgroundColor: '#ffffff',
            border: '2px solid #2563eb',
            borderRadius: '8px',
            boxShadow: '0 12px 28px rgba(15,23,42,0.22)',
            overflow: 'hidden'
          }}
        >
          <div style={{ padding: '0.45rem', borderBottom: '1px solid #e2e8f0', backgroundColor: '#f8fafc' }}>
            <input
              ref={searchInputRef}
              type="text"
              placeholder={`Search ${label}...`}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              style={{
                width: '100%',
                padding: '0.4rem 0.55rem',
                borderRadius: '6px',
                border: '1.5px solid #93c5fd',
                fontSize: '0.82rem',
                fontWeight: 700,
                outline: 'none',
                boxSizing: 'border-box'
              }}
            />
          </div>

          <div style={{ maxHeight: '210px', overflowY: 'auto' }}>
            {!required && (
              <div
                onClick={() => { onSelectChange(''); setOpen(false); }}
                style={{
                  padding: '0.48rem 0.7rem',
                  fontSize: '0.84rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  color: '#475569',
                  borderBottom: '1px solid #f1f5f9'
                }}
              >
                All / Select
              </div>
            )}
            {filtered.length === 0 ? (
              <div style={{ padding: '0.6rem 0.7rem', fontSize: '0.82rem', color: '#64748b', fontStyle: 'italic' }}>
                No matches found{includeOther ? ' — select Other below' : ''}
              </div>
            ) : (
              filtered.map((opt) => (
                <div
                  key={opt}
                  onClick={() => {
                    onSelectChange(opt);
                    setOpen(false);
                  }}
                  style={{
                    padding: '0.48rem 0.7rem',
                    fontSize: '0.84rem',
                    fontWeight: value === opt ? 900 : 700,
                    backgroundColor: value === opt ? '#dbeafe' : '#ffffff',
                    color: '#0f172a',
                    cursor: 'pointer',
                    borderBottom: '1px solid #f1f5f9'
                  }}
                  onMouseEnter={(e) => { if (value !== opt) e.currentTarget.style.backgroundColor = '#f1f5f9'; }}
                  onMouseLeave={(e) => { if (value !== opt) e.currentTarget.style.backgroundColor = '#ffffff'; }}
                >
                  {opt}
                </div>
              ))
            )}
          </div>

          {includeOther && (
            <div
              onClick={() => {
                onSelectChange('__OTHER__');
                setOpen(false);
              }}
              style={{
                padding: '0.52rem 0.7rem',
                fontSize: '0.86rem',
                fontWeight: 900,
                backgroundColor: value === '__OTHER__' ? '#1d4ed8' : '#eff6ff',
                color: value === '__OTHER__' ? '#ffffff' : '#1d4ed8',
                cursor: 'pointer',
                borderTop: '1.5px solid #bfdbfe'
              }}
            >
              + Other (Type New)
            </div>
          )}
        </div>
      )}

      {includeOther && value === '__OTHER__' && (
        <input
          type="text"
          autoFocus
          placeholder={`Type new ${label}...`}
          value={otherValue}
          onChange={(e) => onOtherChange(e.target.value)}
          style={{
            marginTop: '6px',
            width: '100%',
            padding: '0.48rem 0.65rem',
            borderRadius: '7px',
            border: '2px solid #2563eb',
            backgroundColor: '#ffffff',
            fontSize: '0.86rem',
            fontWeight: 800,
            color: '#0f172a',
            boxSizing: 'border-box',
            outline: 'none'
          }}
        />
      )}
    </div>
  );
};

const EMPTY_SEARCH = {
  department: '',
  employeeName: '',
  designation: '',
  registerName: '',
  fromDate: '',
  toDate: '',
  registerNo: ''
};

const RegisterInventoryInputPage = () => {
  const [activeTab, setActiveTab] = useState('INPUT'); // 'INPUT' | 'SEARCH' | 'REPORTS' | 'BACKUP'
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Form State (New Register Entry)
  const [department, setDepartment] = useState('');
  const [departmentOther, setDepartmentOther] = useState('');
  const [employeeName, setEmployeeName] = useState('');
  const [employeeOther, setEmployeeOther] = useState('');
  const [designation, setDesignation] = useState('');
  const [designationOther, setDesignationOther] = useState('');
  const [registerName, setRegisterName] = useState('');
  const [registerOther, setRegisterOther] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [totalPages, setTotalPages] = useState('');
  const [bookSize, setBookSize] = useState('');
  const [recordType, setRecordType] = useState('In Use');
  const [retentionPeriod, setRetentionPeriod] = useState('');

  // Saved Success Modal & Error Alert Modal
  const [savedModal, setSavedModal] = useState({ open: false, registerNo: '', refNo: '' });
  const [errorModal, setErrorModal] = useState({ open: false, title: 'Unable to Save Record!', message: 'Please check the entered details and try again.' });

  // Search / View Tab State
  const [searchFilter, setSearchFilter] = useState(EMPTY_SEARCH);
  const [appliedSearch, setAppliedSearch] = useState(EMPTY_SEARCH);
  const [selectedViewRecord, setSelectedViewRecord] = useState(null);

  const searchTableScrollRef = useRef(null);
  const reportTableScrollRef = useRef(null);
  const backupTableScrollRef = useRef(null);
  const okBtnRef = useRef(null);

  const showError = (msg, title = 'Unable to Save Record!') => {
    const cleanMsg = (msg && !/SQL|PreparedStatement|jdbc|Exception/i.test(msg))
      ? msg
      : 'Please check the entered details and try again.';
    setErrorModal({ open: true, title, message: cleanMsg });
  };

  const fetchRecords = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/record-room-inventory`);
      if (res.ok) {
        const data = await res.json();
        if (data && Array.isArray(data.records)) {
          setRecords(data.records);
        }
      }
    } catch {
      showError('Unable to connect to database.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRecords();
  }, []);

  useEffect(() => {
    if (savedModal.open) {
      setTimeout(() => okBtnRef.current?.focus(), 60);
    }
  }, [savedModal.open]);

  // Dynamic Searchable Dropdown Options (DB records + standard defaults)
  const dropdownOptions = useMemo(() => {
    const depts = new Set(DEFAULT_DEPARTMENTS);
    const emps = new Set();
    const desigs = new Set(DEFAULT_DESIGNATIONS);
    const regs = new Set(DEFAULT_REGISTERS);
    records.forEach((r) => {
      if (r.departmentOrWard) depts.add(String(r.departmentOrWard).trim());
      if (r.department) depts.add(String(r.department).trim());
      if (r.employeeName) emps.add(String(r.employeeName).trim());
      if (r.submittedBy) emps.add(String(r.submittedBy).trim());
      if (r.designation) desigs.add(String(r.designation).trim());
      if (r.registerName) regs.add(String(r.registerName).trim());
    });
    return {
      departments: Array.from(depts).filter(Boolean).sort(),
      employees: Array.from(emps).filter(Boolean).sort(),
      designations: Array.from(desigs).filter(Boolean).sort(),
      registers: Array.from(regs).filter(Boolean).sort()
    };
  }, [records]);

  // Next Preview Reference Number & Register Number
  const nextNumbers = useMemo(() => {
    const year = new Date().getFullYear();
    const maxId = records.reduce((mx, r) => Math.max(mx, Number(r.id) || 0), 0);
    const nextSeq = Math.max(maxId, records.length) + 1;
    return {
      refNo: `INV/${year}/${String(nextSeq).padStart(4, '0')}`,
      registerNo: `REG-${String(nextSeq).padStart(6, '0')}`
    };
  }, [records]);

  const handleRevertForm = () => {
    setDepartment('');
    setDepartmentOther('');
    setEmployeeName('');
    setEmployeeOther('');
    setDesignation('');
    setDesignationOther('');
    setRegisterName('');
    setRegisterOther('');
    setFromDate('');
    setToDate('');
    setTotalPages('');
    setBookSize('');
    setRecordType('In Use');
    setRetentionPeriod('');
  };

  const handleSaveNewRegister = async (e) => {
    if (e && e.preventDefault) e.preventDefault();

    const finalDept = department === '__OTHER__' ? departmentOther.trim() : department.trim();
    const finalEmp = employeeName === '__OTHER__' ? employeeOther.trim() : employeeName.trim();
    const finalDesig = designation === '__OTHER__' ? designationOther.trim() : designation.trim();
    const finalReg = registerName === '__OTHER__' ? registerOther.trim() : registerName.trim();

    if (!finalDept) { showError('Please select or enter Department / Ward.'); return; }
    if (!finalEmp) { showError('Please select or enter Employee Name.'); return; }
    if (!finalDesig) { showError('Please select or enter Designation.'); return; }
    if (!finalReg) { showError('Please select or enter Register Name.'); return; }
    if (!fromDate) { showError('Please select From Date.'); return; }
    if (!toDate) { showError('Please select To Date.'); return; }
    if (!totalPages || Number(totalPages) <= 0) { showError('Please enter Total Pages.'); return; }
    if (!bookSize) { showError('Please select Size.'); return; }
    if (!retentionPeriod) { showError('Please select Retention Period (Years).'); return; }

    setSaving(true);
    try {
      const payload = {
        refNo: nextNumbers.refNo,
        autoNo: nextNumbers.registerNo,
        recordType,
        departmentOrWard: finalDept,
        department: finalDept,
        employeeName: finalEmp,
        submittedBy: finalEmp,
        designation: finalDesig,
        registerName: finalReg,
        periodFrom: fromDate,
        periodTo: toDate,
        totalPages: Number(totalPages),
        bookSize,
        retentionPeriod,
        receivedDate: new Date().toISOString().split('T')[0],
        maintainedAllowedDate: new Date().toISOString().split('T')[0],
        source: 'REGISTER_INVENTORY_PORTAL'
      };

      const res = await fetch(`${API_BASE_URL}/api/record-room-inventory`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        showError(errData.error || 'Failed to save register record to database.');
        return;
      }

      const data = await res.json();
      const saved = data.record || payload;
      setRecords((prev) => [...prev, saved]);
      setSavedModal({
        open: true,
        registerNo: saved.autoNo || nextNumbers.registerNo,
        refNo: saved.refNo || nextNumbers.refNo
      });
    } catch {
      showError('Connection error while saving to database.');
    } finally {
      setSaving(false);
    }
  };

  const handleSavedOk = () => {
    setSavedModal({ open: false, registerNo: '', refNo: '' });
    handleRevertForm();
  };

  // Filtered records for Search / View tab
  const filteredSearchRecords = useMemo(() => {
    return records.filter((r) => {
      if (appliedSearch.department && (r.departmentOrWard || r.department) !== appliedSearch.department) return false;
      if (appliedSearch.employeeName && (r.employeeName || r.submittedBy) !== appliedSearch.employeeName) return false;
      if (appliedSearch.designation && r.designation !== appliedSearch.designation) return false;
      if (appliedSearch.registerName && r.registerName !== appliedSearch.registerName) return false;
      if (appliedSearch.registerNo.trim()) {
        const q = appliedSearch.registerNo.trim().toLowerCase();
        const hay = `${r.autoNo || ''} ${r.refNo || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (appliedSearch.fromDate) {
        const fDmy = formatDateDMY(appliedSearch.fromDate);
        if (formatDateDMY(r.periodFrom) !== fDmy && r.periodFrom !== appliedSearch.fromDate) return false;
      }
      if (appliedSearch.toDate) {
        const tDmy = formatDateDMY(appliedSearch.toDate);
        if (formatDateDMY(r.periodTo) !== tDmy && r.periodTo !== appliedSearch.toDate) return false;
      }
      return true;
    });
  }, [records, appliedSearch]);

  const scrollTable = (ref, delta) => {
    if (ref.current) {
      ref.current.scrollBy({ left: delta, behavior: 'smooth' });
    }
  };

  // Export Helpers (17 Columns)
  const buildExportRows = (list) => list.map((r, i) => ({
    'Sl. No.': i + 1,
    'Ref. No.': r.refNo || '—',
    'Register Number': r.autoNo || r.refNo || '—',
    'Record Type': r.recordType || 'In Use',
    'Department / Ward': r.departmentOrWard || r.department || '—',
    'Employee Name': r.employeeName || r.submittedBy || '—',
    'Designation': r.designation || '—',
    'Register Name': r.registerName || '—',
    'From Date': formatDateDMY(r.periodFrom),
    'To Date': formatDateDMY(r.periodTo),
    'Total Pages': Number(r.totalPages) || 0,
    'Size': r.bookSize || 'A4 Size Book',
    'Retention Period (Years)': r.retentionPeriod || '5 Years',
    'Box No.': r.boxNo || '—',
    'Rack No.': r.rackNo || '—',
    'Shelf No.': r.shelfNo || '—',
    'Entry / Received Date': formatDateDMY(r.receivedDate || r.createdAt)
  }));

  const handleExportExcel = (list) => {
    if (!list.length) { showError('No records available to export.'); return; }
    const ws = XLSX.utils.json_to_sheet(buildExportRows(list));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Register_Inventory');
    XLSX.writeFile(wb, `GHVDM_Register_Inventory_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const handleExportPDF = (list) => {
    if (!list.length) { showError('No records available to export.'); return; }
    const doc = new jsPDF('l', 'mm', 'a4');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text('GOVERNMENT HOSPITAL, VIRUDHACHALAM', 148.5, 12, { align: 'center' });
    doc.setFontSize(10);
    doc.text('Record Room - Register Inventory Report (17 Columns)', 148.5, 18, { align: 'center' });
    const rows = buildExportRows(list);
    const headers = Object.keys(rows[0]);
    const body = rows.map((row) => headers.map((h) => String(row[h])));
    autoTable(doc, {
      startY: 22,
      head: [headers],
      body,
      styles: { fontSize: 6.5, cellPadding: 1.5 },
      headStyles: { fillColor: [30, 58, 138], textColor: 255, fontStyle: 'bold' }
    });
    doc.save(`GHVDM_Register_Inventory_${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  const handlePrintTable = (list) => {
    if (!list.length) { showError('No records available to print.'); return; }
    const rows = buildExportRows(list);
    const headers = Object.keys(rows[0]);
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8" /><title>Register Inventory Report</title>
      <style>
        @page { size: A4 landscape; margin: 10mm; }
        body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; }
        h2, h4 { text-align: center; margin: 2px 0; }
        table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 10px; }
        th, td { border: 1px solid #334155; padding: 4px 5px; text-align: left; }
        th { background: #1e3a8a; color: #ffffff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        thead { display: table-header-group; }
      </style></head><body>
      <h2>GOVERNMENT HOSPITAL, VIRUDHACHALAM</h2>
      <h4>Record Room – Register Inventory Report</h4>
      <table><thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
      <tbody>${rows.map((r) => `<tr>${headers.map((h) => `<td>${r[h]}</td>`).join('')}</tr>`).join('')}</tbody></table>
      <script>window.onload = function(){ setTimeout(function(){ window.print(); }, 200); };</script>
      </body></html>`;
    const win = window.open('', '_blank', 'width=1100,height=750');
    if (win) { win.document.open(); win.document.write(html); win.document.close(); }
  };

  const handleDownloadJsonBackup = () => {
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), total: records.length, records }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `GHVDM_Register_Inventory_Backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadSqlBackup = () => {
    window.open(`${API_BASE_URL}/api/record-room-inventory?format=sql`, '_blank');
  };

  const fieldStyle = {
    width: '100%',
    padding: '0.52rem 0.65rem',
    borderRadius: '7px',
    border: '1.5px solid #94a3b8',
    fontSize: '0.88rem',
    fontWeight: 700,
    color: '#0f172a',
    backgroundColor: '#ffffff',
    boxSizing: 'border-box',
    outline: 'none'
  };

  const render17ColTable = (list, scrollRef, clickable = false) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
      {/* Horizontal Left / Right Navigation & Export Bar */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', backgroundColor: '#f1f5f9', padding: '0.5rem 0.75rem', borderRadius: '8px', border: '1px solid #cbd5e1' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
          <button type="button" onClick={() => scrollTable(scrollRef, -340)} style={{ backgroundColor: '#ffffff', color: '#1e3a8a', border: '1.5px solid #93c5fd', borderRadius: '6px', padding: '0.35rem 0.7rem', fontWeight: 800, fontSize: '0.8rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
            <ChevronLeft size={15} /> Scroll Left
          </button>
          <button type="button" onClick={() => scrollTable(scrollRef, 340)} style={{ backgroundColor: '#ffffff', color: '#1e3a8a', border: '1.5px solid #93c5fd', borderRadius: '6px', padding: '0.35rem 0.7rem', fontWeight: 800, fontSize: '0.8rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
            Scroll Right <ChevronRight size={15} />
          </button>
          <span style={{ fontSize: '0.8rem', fontWeight: 800, color: '#334155', marginLeft: '0.35rem' }}>
            Showing {list.length} Records (17 Columns)
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
          <button type="button" onClick={() => handleExportExcel(list)} style={{ backgroundColor: '#15803d', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '0.38rem 0.85rem', fontWeight: 800, fontSize: '0.8rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <FileSpreadsheet size={14} /> Excel Download
          </button>
          <button type="button" onClick={() => handleExportPDF(list)} style={{ backgroundColor: '#dc2626', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '0.38rem 0.85rem', fontWeight: 800, fontSize: '0.8rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <FileText size={14} /> PDF Download
          </button>
          <button type="button" onClick={() => handlePrintTable(list)} style={{ backgroundColor: '#1d4ed8', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '0.38rem 0.85rem', fontWeight: 800, fontSize: '0.8rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <Printer size={14} /> Print
          </button>
        </div>
      </div>

      <div ref={scrollRef} style={{ overflowX: 'auto', maxHeight: '520px', overflowY: 'auto', border: '1.5px solid #93c5fd', borderRadius: '8px' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem', minWidth: '1750px' }}>
          <thead style={{ position: 'sticky', top: 0, zIndex: 4 }}>
            <tr style={{ backgroundColor: '#1e3a8a', color: '#ffffff' }}>
              {[
                'Sl. No.', 'Ref. No.', 'Register Number', 'Record Type', 'Department / Ward',
                'Employee Name', 'Designation', 'Register Name', 'From Date', 'To Date',
                'Total Pages', 'Size', 'Retention Period', 'Box No.', 'Rack No.', 'Shelf No.', 'Entry Date'
              ].map((h) => (
                <th key={h} style={{ padding: '0.62rem 0.55rem', border: '1px solid #3b82f6', whiteSpace: 'nowrap', textAlign: 'left', fontWeight: 800 }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {list.length === 0 ? (
              <tr>
                <td colSpan={17} style={{ padding: '2rem', textAlign: 'center', color: '#64748b', fontWeight: 700 }}>
                  No Data Available
                </td>
              </tr>
            ) : (
              list.map((row, idx) => (
                <tr
                  key={row.id || idx}
                  style={{ backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafc', borderBottom: '1px solid #cbd5e1' }}
                >
                  <td style={{ padding: '0.52rem 0.55rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 800 }}>{idx + 1}</td>
                  <td style={{ padding: '0.52rem 0.55rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap', fontWeight: 700 }}>{row.refNo || '—'}</td>
                  <td style={{ padding: '0.52rem 0.55rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap' }}>
                    {clickable ? (
                      <button
                        type="button"
                        onClick={() => setSelectedViewRecord(row)}
                        style={{ background: 'none', border: 'none', color: '#1d4ed8', fontWeight: 900, textDecoration: 'underline', cursor: 'pointer', padding: 0, fontSize: '0.84rem' }}
                      >
                        {row.autoNo || row.refNo || '—'}
                      </button>
                    ) : (
                      <span style={{ color: '#1d4ed8', fontWeight: 900 }}>{row.autoNo || row.refNo || '—'}</span>
                    )}
                  </td>
                  <td style={{ padding: '0.52rem 0.55rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap', fontWeight: 700 }}>{row.recordType || 'In Use'}</td>
                  <td style={{ padding: '0.52rem 0.55rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap', fontWeight: 700 }}>{row.departmentOrWard || row.department || '—'}</td>
                  <td style={{ padding: '0.52rem 0.55rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap', fontWeight: 700 }}>{row.employeeName || row.submittedBy || '—'}</td>
                  <td style={{ padding: '0.52rem 0.55rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap' }}>{row.designation || '—'}</td>
                  <td style={{ padding: '0.52rem 0.55rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap', fontWeight: 800 }}>{row.registerName || '—'}</td>
                  <td style={{ padding: '0.52rem 0.55rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap', textAlign: 'center' }}>{formatDateDMY(row.periodFrom)}</td>
                  <td style={{ padding: '0.52rem 0.55rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap', textAlign: 'center' }}>{formatDateDMY(row.periodTo)}</td>
                  <td style={{ padding: '0.52rem 0.55rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 800 }}>{Number(row.totalPages) || 0}</td>
                  <td style={{ padding: '0.52rem 0.55rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap' }}>{row.bookSize || 'A4 Size Book'}</td>
                  <td style={{ padding: '0.52rem 0.55rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap', fontWeight: 700 }}>{row.retentionPeriod || '5 Years'}</td>
                  <td style={{ padding: '0.52rem 0.55rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap', textAlign: 'center', fontWeight: 800 }}>{row.boxNo || '—'}</td>
                  <td style={{ padding: '0.52rem 0.55rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap', textAlign: 'center', fontWeight: 800 }}>{row.rackNo || '—'}</td>
                  <td style={{ padding: '0.52rem 0.55rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap', textAlign: 'center', fontWeight: 800 }}>{row.shelfNo || '—'}</td>
                  <td style={{ padding: '0.52rem 0.55rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap', textAlign: 'center' }}>{formatDateDMY(row.receivedDate || row.createdAt)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );

  return (
    <div style={{ width: '100%', minHeight: '100vh', backgroundColor: '#e2e8f0', display: 'flex', flexDirection: 'column', fontFamily: "'Segoe UI', Roboto, Arial, sans-serif", color: '#0f172a' }}>
      {/* Error Banner */}
      {errorMsg && (
        <div style={{ position: 'fixed', top: '16px', right: '20px', zIndex: 99999, backgroundColor: '#dc2626', color: '#ffffff', padding: '0.75rem 1.25rem', borderRadius: '8px', fontWeight: 800, fontSize: '0.9rem', boxShadow: '0 10px 25px rgba(0,0,0,0.3)', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <AlertTriangle size={18} />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* TOP HEADER BAR */}
      <header style={{ background: 'linear-gradient(90deg, #071b44 0%, #0f3b7a 60%, #1d4ed8 100%)', color: '#ffffff', padding: '0.55rem 1.25rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem', boxShadow: '0 4px 12px rgba(0,0,0,0.22)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <img src={tnLogo} alt="TN Emblem" style={{ width: '46px', height: '46px', borderRadius: '50%', border: '2px solid #facc15', backgroundColor: '#ffffff', padding: '2px' }} />
          <div>
            <div style={{ fontWeight: 900, fontSize: '1.18rem', lineHeight: 1.15 }}>Government Hospital, Virudhachalam</div>
            <div style={{ fontSize: '0.86rem', color: '#facc15', fontWeight: 800 }}>Record Room – Register Inventory</div>
          </div>
        </div>

        <div style={{ backgroundColor: '#facc15', color: '#071b44', border: '2px solid #eab308', borderRadius: '10px', padding: '0.45rem 1.25rem', fontWeight: 900, fontSize: '0.95rem', boxShadow: '0 2px 8px rgba(0,0,0,0.2)' }}>
          Register Inventory – Input Form (New Entry)
        </div>
      </header>

      {/* BODY: LEFT SIDEBAR + MAIN STAGE */}
      <div style={{ flex: 1, display: 'flex', minHeight: 'calc(100vh - 66px)' }}>
        {/* LEFT SIDEBAR */}
        <aside style={{ width: '210px', flexShrink: 0, backgroundColor: '#061a44', color: '#ffffff', padding: '0.85rem 0.6rem', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
          {[
            { id: 'INPUT', label: 'Register Inventory Input', icon: FilePlus2 },
            { id: 'SEARCH', label: 'Register Inventory Search / View', icon: Search },
            { id: 'REPORTS', label: 'Reports', icon: BarChart3 },
            { id: 'BACKUP', label: 'DB File (Backup)', icon: Database }
          ].map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => { setActiveTab(item.id); setSelectedViewRecord(null); }}
                style={{
                  width: '100%',
                  textAlign: 'left',
                  padding: '0.7rem 0.75rem',
                  borderRadius: '8px',
                  border: active ? '1.5px solid #60a5fa' : '1px solid transparent',
                  background: active ? 'linear-gradient(90deg, #1d4ed8 0%, #2563eb 100%)' : 'rgba(255,255,255,0.06)',
                  color: '#ffffff',
                  fontWeight: active ? 900 : 700,
                  fontSize: '0.84rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.6rem',
                  lineHeight: 1.25
                }}
              >
                <Icon size={18} style={{ flexShrink: 0 }} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </aside>

        {/* MAIN CONTENT AREA */}
        <main style={{ flex: 1, padding: '1rem 1.2rem', overflowX: 'hidden', display: 'flex', flexDirection: 'column', gap: '1rem' }}>

          {/* TAB 1: REGISTER INVENTORY – INPUT FORM (NEW ENTRY) */}
          {activeTab === 'INPUT' && (
            <form onSubmit={handleSaveNewRegister} style={{ backgroundColor: '#ffffff', borderRadius: '12px', border: '2px solid #93c5fd', boxShadow: '0 6px 20px rgba(15,23,42,0.1)', overflow: 'visible' }}>
              {/* Title Strip */}
              <div style={{ background: 'linear-gradient(90deg, #dbeafe 0%, #bfdbfe 100%)', borderBottom: '2px solid #93c5fd', padding: '0.65rem 1rem', borderRadius: '10px 10px 0 0', display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <span style={{ backgroundColor: '#1e3a8a', color: '#ffffff', width: '30px', height: '30px', borderRadius: '7px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                  <FilePlus2 size={17} />
                </span>
                <span style={{ fontWeight: 900, fontSize: '1.05rem', color: '#0f172a' }}>
                  Register Inventory – Input Form <span style={{ color: '#dc2626' }}>(New Entry)</span>
                </span>
              </div>

              <div style={{ padding: '1rem 1.15rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                {/* Purple Subheader */}
                <div style={{ background: 'linear-gradient(90deg, #ede9fe 0%, #e0e7ff 100%)', border: '1.5px solid #c4b5fd', borderRadius: '8px', padding: '0.5rem 0.85rem', display: 'flex', alignItems: 'center', gap: '0.55rem', fontWeight: 900, fontSize: '0.92rem', color: '#1e1b4b' }}>
                  <Search size={16} color="#4338ca" />
                  <span>Register Details – Enter Register Information</span>
                </div>

                {/* ROW 1: 4 Color-Coded Searchable Dropdowns with Mandatory "Other" */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '0.85rem' }}>
                  <SearchableSelectWithOther
                    label="Department / Ward"
                    options={dropdownOptions.departments}
                    value={department}
                    otherValue={departmentOther}
                    onSelectChange={setDepartment}
                    onOtherChange={setDepartmentOther}
                    bgColor="#fef9c3"
                    borderColor="#eab308"
                  />
                  <SearchableSelectWithOther
                    label="Employee Name"
                    options={dropdownOptions.employees}
                    value={employeeName}
                    otherValue={employeeOther}
                    onSelectChange={setEmployeeName}
                    onOtherChange={setEmployeeOther}
                    bgColor="#dcfce7"
                    borderColor="#22c55e"
                  />
                  <SearchableSelectWithOther
                    label="Designation"
                    options={dropdownOptions.designations}
                    value={designation}
                    otherValue={designationOther}
                    onSelectChange={setDesignation}
                    onOtherChange={setDesignationOther}
                    bgColor="#dbeafe"
                    borderColor="#3b82f6"
                  />
                  <SearchableSelectWithOther
                    label="Register Name"
                    options={dropdownOptions.registers}
                    value={registerName}
                    otherValue={registerOther}
                    onSelectChange={setRegisterName}
                    onOtherChange={setRegisterOther}
                    bgColor="#fce7f3"
                    borderColor="#ec4899"
                  />
                </div>

                {/* ROW 2: Reference No, From Date, To Date, Total Pages, Size, Auto Register Number */}
                <div style={{ display: 'grid', gridTemplateColumns: '1.15fr 1fr 1fr 0.85fr 1fr 1.1fr', gap: '0.8rem', alignItems: 'end' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#1e293b', marginBottom: '4px' }}>
                      Reference Number <span style={{ fontWeight: 600, color: '#475569' }}>(Auto – Display Only)</span>
                    </label>
                    <input
                      disabled
                      value={nextNumbers.refNo}
                      style={{ ...fieldStyle, backgroundColor: '#e2e8f0', color: '#0f172a', fontWeight: 900, cursor: 'not-allowed' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#1e293b', marginBottom: '4px' }}>
                      From Date <span style={{ color: '#dc2626' }}>*</span>
                    </label>
                    <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} style={fieldStyle} />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#1e293b', marginBottom: '4px' }}>
                      To Date <span style={{ color: '#dc2626' }}>*</span>
                    </label>
                    <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} style={fieldStyle} />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#1e293b', marginBottom: '4px' }}>
                      Total Pages <span style={{ color: '#dc2626' }}>*</span>
                    </label>
                    <input
                      type="text"
                      placeholder="Enter"
                      value={totalPages}
                      onChange={(e) => setTotalPages(e.target.value.replace(/\D/g, ''))}
                      style={{ ...fieldStyle, backgroundColor: '#ecfeff', borderColor: '#06b6d4', textAlign: 'center', fontWeight: 900 }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#1e293b', marginBottom: '4px' }}>
                      Size <span style={{ color: '#dc2626' }}>*</span>
                    </label>
                    <select value={bookSize} onChange={(e) => setBookSize(e.target.value)} style={fieldStyle}>
                      <option value="">Select</option>
                      {SIZE_OPTIONS.map((sz) => <option key={sz} value={sz}>{sz}</option>)}
                    </select>
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#1e293b', marginBottom: '4px' }}>
                      Register Number <span style={{ fontWeight: 600, color: '#6d28d9' }}>(Auto – Generate)</span>
                    </label>
                    <input
                      disabled
                      value={nextNumbers.registerNo}
                      style={{ ...fieldStyle, backgroundColor: '#f3e8ff', borderColor: '#a855f7', color: '#4c1d95', fontWeight: 900, textAlign: 'center', cursor: 'not-allowed' }}
                    />
                  </div>
                </div>

                {/* ROW 3: Record Type (Radio) + Retention Period (Years) */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.2rem', alignItems: 'center', border: '1.5px solid #cbd5e1', borderRadius: '10px', padding: '0.85rem 1rem', backgroundColor: '#f8fafc' }}>
                  <div>
                    <div style={{ fontSize: '0.84rem', fontWeight: 900, color: '#0f172a', marginBottom: '8px' }}>
                      Record Type <span style={{ color: '#dc2626' }}>*</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '1.5rem', flexWrap: 'wrap' }}>
                      {RECORD_TYPES.map((rt) => (
                        <label key={rt} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontWeight: 800, fontSize: '0.9rem', color: '#0f172a' }}>
                          <input
                            type="radio"
                            name="recordType"
                            value={rt}
                            checked={recordType === rt}
                            onChange={() => setRecordType(rt)}
                            style={{ width: '17px', height: '17px', accentColor: '#1d4ed8', cursor: 'pointer' }}
                          />
                          <span>{rt}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.9rem', borderLeft: '1.5px solid #cbd5e1', paddingLeft: '1rem' }}>
                    <label style={{ fontSize: '0.86rem', fontWeight: 900, color: '#0f172a', whiteSpace: 'nowrap' }}>
                      Retention Period (Years) <span style={{ color: '#dc2626' }}>*</span>
                    </label>
                    <select
                      value={retentionPeriod}
                      onChange={(e) => setRetentionPeriod(e.target.value)}
                      style={{ ...fieldStyle, flex: 1, borderColor: '#3b82f6' }}
                    >
                      <option value="">Select</option>
                      {RETENTION_OPTIONS.map((opt) => <option key={opt} value={opt}>{opt}</option>)}
                    </select>
                  </div>
                </div>

                {/* Mandatory Notice */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <div style={{ backgroundColor: '#fef9c3', border: '1.5px solid #facc15', borderRadius: '8px', padding: '0.35rem 1.2rem', fontSize: '0.82rem', fontWeight: 800, color: '#854d0e', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <Info size={15} color="#2563eb" />
                    <span>Fields marked with <strong style={{ color: '#dc2626' }}>*</strong> are mandatory.</span>
                  </div>
                </div>

                {/* Action Buttons: Save | Revert */}
                <div style={{ display: 'flex', justifyContent: 'center', gap: '1rem', paddingTop: '0.3rem' }}>
                  <button
                    type="submit"
                    disabled={saving}
                    style={{ minWidth: '175px', backgroundColor: '#15803d', color: '#ffffff', border: 'none', borderRadius: '9px', padding: '0.7rem 2rem', fontWeight: 900, fontSize: '0.98rem', cursor: saving ? 'wait' : 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '8px', boxShadow: '0 4px 12px rgba(21,128,61,0.3)' }}
                  >
                    <Save size={18} /> {saving ? 'Saving...' : 'Save'}
                  </button>
                  <button
                    type="button"
                    onClick={handleRevertForm}
                    style={{ minWidth: '175px', backgroundColor: '#ffffff', color: '#1e40af', border: '2px solid #93c5fd', borderRadius: '9px', padding: '0.68rem 2rem', fontWeight: 900, fontSize: '0.98rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
                  >
                    <RotateCcw size={17} /> Revert
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* TAB 2: REGISTER INVENTORY SEARCH / VIEW */}
          {activeTab === 'SEARCH' && (
            selectedViewRecord ? (
              /* VIEW-ONLY DETAIL SCREEN WHEN REGISTER NUMBER IS CLICKED */
              <div style={{ backgroundColor: '#ffffff', borderRadius: '12px', border: '2px solid #93c5fd', boxShadow: '0 6px 20px rgba(15,23,42,0.1)', overflow: 'hidden' }}>
                <div style={{ background: 'linear-gradient(90deg, #1d4ed8 0%, #2563eb 100%)', color: '#ffffff', padding: '0.75rem 1.15rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontWeight: 900, fontSize: '1.02rem' }}>
                    Register Details (View Only) — {selectedViewRecord.autoNo || selectedViewRecord.refNo}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedViewRecord(null)}
                    style={{ backgroundColor: '#ffffff', color: '#1e3a8a', border: 'none', borderRadius: '7px', padding: '0.4rem 0.9rem', fontWeight: 900, fontSize: '0.84rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                  >
                    <ArrowLeft size={15} /> Back to Search Results
                  </button>
                </div>

                <div style={{ padding: '1.25rem', display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '0.9rem' }}>
                  {[
                    ['Register Number', selectedViewRecord.autoNo || selectedViewRecord.refNo || '—'],
                    ['Reference Number', selectedViewRecord.refNo || '—'],
                    ['Record Type', selectedViewRecord.recordType || 'In Use'],
                    ['Department / Ward', selectedViewRecord.departmentOrWard || selectedViewRecord.department || '—'],
                    ['Employee Name', selectedViewRecord.employeeName || selectedViewRecord.submittedBy || '—'],
                    ['Designation', selectedViewRecord.designation || '—'],
                    ['Register Name', selectedViewRecord.registerName || '—'],
                    ['From Date', formatDateDMY(selectedViewRecord.periodFrom)],
                    ['To Date', formatDateDMY(selectedViewRecord.periodTo)],
                    ['Total Pages', String(Number(selectedViewRecord.totalPages) || 0)],
                    ['Size', selectedViewRecord.bookSize || 'A4 Size Book'],
                    ['Retention Period', selectedViewRecord.retentionPeriod || '5 Years'],
                    ['Box Number', selectedViewRecord.boxNo || '—'],
                    ['Rack Number', selectedViewRecord.rackNo || '—'],
                    ['Shelf Number', selectedViewRecord.shelfNo || '—'],
                    ['Entry / Received Date', formatDateDMY(selectedViewRecord.receivedDate || selectedViewRecord.createdAt)]
                  ].map(([lbl, val]) => (
                    <div key={lbl}>
                      <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#475569', marginBottom: '4px' }}>{lbl}</div>
                      <input disabled value={val} style={{ ...fieldStyle, backgroundColor: '#e2e8f0', cursor: 'not-allowed' }} />
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
                {/* Search Filter Card */}
                <form
                  onSubmit={(e) => { e.preventDefault(); setAppliedSearch({ ...searchFilter }); }}
                  style={{ backgroundColor: '#ffffff', borderRadius: '12px', border: '2px solid #93c5fd', padding: '1rem 1.1rem', boxShadow: '0 4px 12px rgba(15,23,42,0.08)', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}
                >
                  <div style={{ fontWeight: 900, fontSize: '1rem', color: '#1e3a8a', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Search size={17} /> Register Inventory – Search / View
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '0.75rem' }}>
                    <SearchableSelectWithOther
                      label="Department / Ward"
                      required={false}
                      includeOther={false}
                      options={dropdownOptions.departments}
                      value={searchFilter.department}
                      onSelectChange={(v) => setSearchFilter((p) => ({ ...p, department: v }))}
                      bgColor="#fef9c3"
                      borderColor="#eab308"
                    />
                    <SearchableSelectWithOther
                      label="Employee Name"
                      required={false}
                      includeOther={false}
                      options={dropdownOptions.employees}
                      value={searchFilter.employeeName}
                      onSelectChange={(v) => setSearchFilter((p) => ({ ...p, employeeName: v }))}
                      bgColor="#dcfce7"
                      borderColor="#22c55e"
                    />
                    <SearchableSelectWithOther
                      label="Designation"
                      required={false}
                      includeOther={false}
                      options={dropdownOptions.designations}
                      value={searchFilter.designation}
                      onSelectChange={(v) => setSearchFilter((p) => ({ ...p, designation: v }))}
                      bgColor="#dbeafe"
                      borderColor="#3b82f6"
                    />
                    <SearchableSelectWithOther
                      label="Register Name"
                      required={false}
                      includeOther={false}
                      options={dropdownOptions.registers}
                      value={searchFilter.registerName}
                      onSelectChange={(v) => setSearchFilter((p) => ({ ...p, registerName: v }))}
                      bgColor="#fce7f3"
                      borderColor="#ec4899"
                    />
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1.2fr auto', gap: '0.75rem', alignItems: 'end' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#1e293b', marginBottom: '4px' }}>From Date</label>
                      <input type="date" value={searchFilter.fromDate} onChange={(e) => setSearchFilter((p) => ({ ...p, fromDate: e.target.value }))} style={fieldStyle} />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#1e293b', marginBottom: '4px' }}>To Date</label>
                      <input type="date" value={searchFilter.toDate} onChange={(e) => setSearchFilter((p) => ({ ...p, toDate: e.target.value }))} style={fieldStyle} />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#1e293b', marginBottom: '4px' }}>Register Number</label>
                      <input type="text" placeholder="Enter Register Number" value={searchFilter.registerNo} onChange={(e) => setSearchFilter((p) => ({ ...p, registerNo: e.target.value }))} style={fieldStyle} />
                    </div>
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                      <button type="submit" style={{ backgroundColor: '#15803d', color: '#ffffff', border: 'none', borderRadius: '8px', padding: '0.55rem 1.35rem', fontWeight: 900, fontSize: '0.88rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                        <Search size={15} /> Search
                      </button>
                      <button type="button" onClick={() => { setSearchFilter(EMPTY_SEARCH); setAppliedSearch(EMPTY_SEARCH); }} style={{ backgroundColor: '#ffffff', color: '#1e40af', border: '2px solid #93c5fd', borderRadius: '8px', padding: '0.52rem 1.1rem', fontWeight: 900, fontSize: '0.88rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                        <RotateCcw size={15} /> Clear
                      </button>
                    </div>
                  </div>
                </form>

                {/* Results Table (View Only + Click Register Number to View Full Details) */}
                <div style={{ backgroundColor: '#ffffff', borderRadius: '12px', border: '2px solid #93c5fd', padding: '0.9rem', boxShadow: '0 4px 12px rgba(15,23,42,0.08)' }}>
                  {render17ColTable(filteredSearchRecords, searchTableScrollRef, true)}
                </div>
              </div>
            )
          )}

          {/* TAB 3: REPORTS */}
          {activeTab === 'REPORTS' && (
            <div style={{ backgroundColor: '#ffffff', borderRadius: '12px', border: '2px solid #93c5fd', padding: '1rem', boxShadow: '0 4px 12px rgba(15,23,42,0.08)', display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
              <div style={{ fontWeight: 900, fontSize: '1.05rem', color: '#1e3a8a', display: 'flex', alignItems: 'center', gap: '7px' }}>
                <BarChart3 size={18} /> Register Inventory – Complete Reports (17 Columns)
              </div>
              {render17ColTable(records, reportTableScrollRef, false)}
            </div>
          )}

          {/* TAB 4: DB FILE (BACKUP) */}
          {activeTab === 'BACKUP' && (
            <div style={{ backgroundColor: '#ffffff', borderRadius: '12px', border: '2px solid #93c5fd', padding: '1rem', boxShadow: '0 4px 12px rgba(15,23,42,0.08)', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
                <div style={{ fontWeight: 900, fontSize: '1.05rem', color: '#1e3a8a', display: 'flex', alignItems: 'center', gap: '7px' }}>
                  <Database size={18} /> Database Records &amp; Backup (PostgreSQL — {records.length} Records)
                </div>
                <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap' }}>
                  <button type="button" onClick={handleDownloadSqlBackup} style={{ backgroundColor: '#0f172a', color: '#ffffff', border: 'none', borderRadius: '7px', padding: '0.48rem 1rem', fontWeight: 800, fontSize: '0.82rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <Download size={15} /> SQL Backup
                  </button>
                  <button type="button" onClick={handleDownloadJsonBackup} style={{ backgroundColor: '#4338ca', color: '#ffffff', border: 'none', borderRadius: '7px', padding: '0.48rem 1rem', fontWeight: 800, fontSize: '0.82rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <Download size={15} /> JSON Backup
                  </button>
                </div>
              </div>
              {loading ? (
                <div style={{ padding: '2rem', textAlign: 'center', fontWeight: 700, color: '#475569' }}>Loading database records...</div>
              ) : (
                render17ColTable(records, backupTableScrollRef, false)
              )}
            </div>
          )}
        </main>
      </div>

      {/* SUCCESS ALERT DIALOG (Green Header Tab + Checkmark + Register Number + OK) */}
      {savedModal.open && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.58)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <div style={{ backgroundColor: '#ffffff', borderRadius: '18px', border: '3px solid #16a34a', boxShadow: '0 24px 60px rgba(0,0,0,0.35)', maxWidth: '420px', width: '100%', overflow: 'hidden', position: 'relative' }}>
            {/* Top Green Curved Tab Header + Close X */}
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', position: 'relative', paddingTop: '0' }}>
              <div style={{ background: 'linear-gradient(180deg, #22c55e 0%, #15803d 100%)', color: '#ffffff', padding: '0.5rem 2.4rem', borderRadius: '0 0 24px 24px', fontWeight: 900, fontSize: '1.08rem', display: 'inline-flex', alignItems: 'center', gap: '8px', boxShadow: '0 4px 10px rgba(21,128,61,0.3)' }}>
                <CheckCircle size={20} /> Success
              </div>
              <button
                type="button"
                onClick={handleSavedOk}
                aria-label="Close"
                style={{ position: 'absolute', top: '10px', right: '10px', width: '28px', height: '28px', borderRadius: '6px', border: 'none', backgroundColor: '#dc2626', color: '#ffffff', fontWeight: 900, fontSize: '0.95rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
              >
                ×
              </button>
            </div>

            <div style={{ padding: '1.35rem 1.5rem 1.6rem', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.85rem' }}>
              <div style={{ width: '68px', height: '68px', borderRadius: '50%', background: 'linear-gradient(180deg, #4ade80 0%, #16a34a 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 6px 16px rgba(22,163,74,0.35)' }}>
                <Check size={40} color="#ffffff" strokeWidth={3.5} />
              </div>
              <div style={{ fontSize: '1.35rem', fontWeight: 900, color: '#14532d' }}>Record Saved Successfully!</div>
              <div style={{ width: '100%', backgroundColor: '#dcfce7', borderRadius: '8px', padding: '0.5rem 0.9rem', fontSize: '0.92rem', fontWeight: 800, color: '#14532d' }}>
                The Register details have been saved.
              </div>
              {savedModal.registerNo && (
                <div style={{ width: '100%', backgroundColor: '#fef9c3', border: '1.5px solid #eab308', borderRadius: '8px', padding: '0.45rem 0.9rem', fontSize: '0.95rem', fontWeight: 900, color: '#0f172a' }}>
                  Register Number : <span style={{ color: '#1d4ed8' }}>{savedModal.registerNo}</span>
                </div>
              )}
              <button
                ref={okBtnRef}
                type="button"
                onClick={handleSavedOk}
                style={{ marginTop: '0.25rem', background: 'linear-gradient(180deg, #22c55e 0%, #15803d 100%)', color: '#ffffff', border: 'none', borderRadius: '9px', padding: '0.62rem 2.8rem', fontWeight: 900, fontSize: '1rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px', boxShadow: '0 4px 12px rgba(21,128,61,0.35)' }}
              >
                <Check size={18} /> OK
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ERROR ALERT DIALOG (Red Header Tab + Warning Triangle + Friendly Message + OK) */}
      {errorModal.open && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.58)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <div style={{ backgroundColor: '#ffffff', borderRadius: '18px', border: '3px solid #dc2626', boxShadow: '0 24px 60px rgba(0,0,0,0.35)', maxWidth: '420px', width: '100%', overflow: 'hidden', position: 'relative' }}>
            {/* Top Red Curved Tab Header + Close X */}
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', position: 'relative', paddingTop: '0' }}>
              <div style={{ background: 'linear-gradient(180deg, #ef4444 0%, #b91c1c 100%)', color: '#ffffff', padding: '0.5rem 2.4rem', borderRadius: '0 0 24px 24px', fontWeight: 900, fontSize: '1.08rem', display: 'inline-flex', alignItems: 'center', gap: '8px', boxShadow: '0 4px 10px rgba(185,28,28,0.3)' }}>
                <AlertTriangle size={20} /> Error
              </div>
              <button
                type="button"
                onClick={() => setErrorModal((p) => ({ ...p, open: false }))}
                aria-label="Close"
                style={{ position: 'absolute', top: '10px', right: '10px', width: '28px', height: '28px', borderRadius: '6px', border: 'none', backgroundColor: '#dc2626', color: '#ffffff', fontWeight: 900, fontSize: '0.95rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
              >
                ×
              </button>
            </div>

            <div style={{ padding: '1.35rem 1.5rem 1.6rem', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.85rem' }}>
              <AlertTriangle size={64} color="#dc2626" fill="#fecaca" />
              <div style={{ fontSize: '1.35rem', fontWeight: 900, color: '#991b1b' }}>{errorModal.title}</div>
              <div style={{ width: '100%', backgroundColor: '#fee2e2', border: '1px solid #fca5a5', borderRadius: '8px', padding: '0.55rem 0.9rem', fontSize: '0.92rem', fontWeight: 800, color: '#7f1d1d' }}>
                {errorModal.message}
              </div>
              <button
                type="button"
                autoFocus
                onClick={() => setErrorModal((p) => ({ ...p, open: false }))}
                style={{ marginTop: '0.25rem', background: 'linear-gradient(180deg, #ef4444 0%, #b91c1c 100%)', color: '#ffffff', border: 'none', borderRadius: '9px', padding: '0.62rem 2.8rem', fontWeight: 900, fontSize: '1rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px', boxShadow: '0 4px 12px rgba(185,28,28,0.35)' }}
              >
                <Check size={18} /> OK
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default RegisterInventoryInputPage;

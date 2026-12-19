import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  FilePlus2, Search, BarChart3, Database, Save, RotateCcw, CheckCircle,
  AlertTriangle, Check, ChevronDown, ChevronLeft, ChevronRight, Printer,
  FileSpreadsheet, FileText, Download, ArrowLeft, Info, X
} from 'lucide-react';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import tnLogo from '../../asserts/tn_logo.jpg';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'https://api.ghvdm.org';

const DEFAULT_DEPARTMENTS = [
  'Administration', 'Office', 'Stores', 'Pharmacy', 'Laboratory', 'Blood Bank',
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
const RECORD_TYPES = ['In Use', 'Completed'];

const parseDMYDash = (val) => {
  const s = String(val || '').trim();
  const m = s.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (!m) return null;
  const dd = Number(m[1]);
  const mm = Number(m[2]);
  const yyyy = Number(m[3]);
  const dt = new Date(Date.UTC(yyyy, mm - 1, dd));
  if (dt.getUTCFullYear() !== yyyy || dt.getUTCMonth() !== mm - 1 || dt.getUTCDate() !== dd) return null;
  return dt;
};

const addOneDayDMYDash = (dmy) => {
  const dt = parseDMYDash(dmy);
  if (!dt) return '';
  const nxt = new Date(dt.getTime() + 86400000);
  return `${String(nxt.getUTCDate()).padStart(2, '0')}-${String(nxt.getUTCMonth() + 1).padStart(2, '0')}-${nxt.getUTCFullYear()}`;
};

const isoToDMYDash = (iso) => {
  const m = String(iso || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : '';
};

const dmyDashToIso = (dmy) => {
  const dt = parseDMYDash(dmy);
  if (!dt) return '';
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
};

const DateDMYInput = ({ value, onChange, invalid = false, autoFilled = false, placeholder = 'DD-MM-YYYY' }) => {
  const pickerRef = useRef(null);
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '3px', position: 'relative' }}>
      {autoFilled && (
        <span title="Auto-filled from previous Volume To Date + 1 Day" style={{ color: '#ea580c', fontWeight: 900, fontSize: '0.88rem', lineHeight: 1 }}>
          ↻
        </span>
      )}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          backgroundColor: autoFilled ? '#dcfce7' : '#ffffff',
          border: `1.5px solid ${invalid ? '#ef4444' : autoFilled ? '#22c55e' : '#94a3b8'}`,
          borderRadius: '6px',
          padding: '0.2rem 0.35rem',
          width: '142px',
          boxSizing: 'border-box',
        }}
      >
        <input
          type="text"
          maxLength={10}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          style={{
            border: 'none',
            outline: 'none',
            backgroundColor: 'transparent',
            width: '100%',
            fontSize: '0.77rem',
            fontWeight: 800,
            color: '#0f172a',
          }}
        />
        <input
          ref={pickerRef}
          type="date"
          value={dmyDashToIso(value)}
          onChange={(e) => {
            const dmy = isoToDMYDash(e.target.value);
            if (dmy) onChange(dmy);
          }}
          style={{ position: 'absolute', opacity: 0, pointerEvents: 'none', width: '1px', height: '1px' }}
        />
        <button
          type="button"
          onClick={() => {
            if (pickerRef.current?.showPicker) {
              pickerRef.current.showPicker();
            } else {
              pickerRef.current?.focus();
              pickerRef.current?.click();
            }
          }}
          title="Pick Date (DD-MM-YYYY)"
          style={{ background: 'none', border: 'none', padding: '1px', cursor: 'pointer', color: '#1d4ed8', fontSize: '0.8rem', lineHeight: 1 }}
        >
          📅
        </button>
      </div>
    </div>
  );
};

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
  const [manualRefNo, setManualRefNo] = useState('');
  const [numVolumes, setNumVolumes] = useState('1');
  const [recordType, setRecordType] = useState('In Use');
  const [retentionPeriod, setRetentionPeriod] = useState('5 Years');
  const [volumeRows, setVolumeRows] = useState([
    { fromDate: '', toDate: '', totalPages: '200', bookSize: 'A4 Size Book', recordType: 'In Use', retentionPeriod: '5 Years' }
  ]);
  const [volumePage, setVolumePage] = useState(1);

  // Saved Success Modal & Error Alert Modal
  const [savedModal, setSavedModal] = useState({ open: false, registerNo: '', registerRange: '', refNo: '', count: 0 });
  const [errorModal, setErrorModal] = useState({ open: false, title: 'Unable to Save Record!', message: 'Please check the entered details and try again.' });

  // Search / View Tab State
  const [searchFilter, setSearchFilter] = useState(EMPTY_SEARCH);
  const [appliedSearch, setAppliedSearch] = useState(EMPTY_SEARCH);
  const [selectedViewRecord, setSelectedViewRecord] = useState(null);

  // TAB 1 Top Search & Maintain Existing Register State (Handover / Edit / Completed)
  const [topSearchBy, setTopSearchBy] = useState('REG_NO'); // 'REG_NO' | 'REG_NAME' | 'EMP_NAME'
  const [topSearchQuery, setTopSearchQuery] = useState('');
  const [maintainedRecord, setMaintainedRecord] = useState(null);
  const [handoverModal, setHandoverModal] = useState({
    open: false,
    toEmployee: '',
    toDesignation: '',
    handoverDate: '',
    remarks: '',
  });
  const [editCompletedModal, setEditCompletedModal] = useState({
    open: false,
    recordType: 'Completed',
    toDate: '',
    completedDate: '',
    remarks: '',
  });
  const [updatingExisting, setUpdatingExisting] = useState(false);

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
      let res = null;
      for (const ep of [
        `/api/tenders-sql?route=record-room-inventory`,
        `${API_BASE_URL}/api/tenders-sql?route=record-room-inventory`,
      ]) {
        try {
          res = await fetch(ep);
          if (res.ok) break;
        } catch {}
      }
      if (res && res.ok) {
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
    if (activeTab === 'SEARCH' || activeTab === 'REPORTS' || activeTab === 'BACKUP') {
      fetchRecords();
    }
  }, [activeTab]);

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
    const maxReg = records.reduce((mx, r) => {
      const m = String(r.autoNo || '').match(/^REG-(\d+)$/i);
      return m ? Math.max(mx, parseInt(m[1], 10) || 0) : mx;
    }, 0);
    const baseSeq = Math.max(maxReg, records.length);
    const nextSeq = baseSeq + 1;
    return {
      baseSeq,
      refNo: `INV/${year}/${String(nextSeq).padStart(4, '0')}`,
      registerNo: `REG-${String(nextSeq).padStart(6, '0')}`
    };
  }, [records]);

  const syncVolumeRowsCount = (rawVal, defaultRt = recordType, defaultRet = retentionPeriod) => {
    const clean = String(rawVal || '').replace(/\D/g, '');
    setNumVolumes(clean);
    const targetCount = Math.max(1, parseInt(clean, 10) || 1);
    setVolumeRows((prev) => {
      if (prev.length === targetCount) return prev;
      if (prev.length > targetCount) return prev.slice(0, targetCount);
      const next = [...prev];
      while (next.length < targetCount) {
        next.push({
          fromDate: '',
          toDate: '',
          totalPages: '200',
          bookSize: 'A4 Size Book',
          recordType: defaultRt || 'In Use',
          retentionPeriod: defaultRet || '5 Years',
        });
      }
      return next;
    });
    setVolumePage((p) => Math.min(p, Math.max(1, Math.ceil(targetCount / 10))));
  };

  const handleRevertForm = () => {
    setDepartment('');
    setDepartmentOther('');
    setEmployeeName('');
    setEmployeeOther('');
    setDesignation('');
    setDesignationOther('');
    setRegisterName('');
    setRegisterOther('');
    setManualRefNo('');
    setNumVolumes('1');
    setRecordType('In Use');
    setRetentionPeriod('5 Years');
    setVolumeRows([
      { fromDate: '', toDate: '', totalPages: '200', bookSize: 'A4 Size Book', recordType: 'In Use', retentionPeriod: '5 Years' }
    ]);
    setVolumePage(1);
  };

  const handleSaveNewRegister = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (saving) return;

    const finalDept = department === '__OTHER__' ? departmentOther.trim() : department.trim();
    const finalEmp = employeeName === '__OTHER__' ? employeeOther.trim() : employeeName.trim();
    const finalDesig = designation === '__OTHER__' ? designationOther.trim() : designation.trim();
    const finalReg = registerName === '__OTHER__' ? registerOther.trim() : registerName.trim();

    if (!finalDept) { showError('Please select or enter Department / Ward.'); return; }
    if (!finalEmp) { showError('Please select or enter Employee Name.'); return; }
    if (!finalDesig) { showError('Please select or enter Designation.'); return; }
    if (!finalReg) { showError('Please select or enter Register Name.'); return; }
    const volCount = parseInt(numVolumes, 10);
    if (!volCount || volCount < 1) { showError('Please enter valid No. of Volumes (at least 1).'); return; }

    const existingRegPeriods = records
      .filter((r) => String(r.registerName || '').trim().toLowerCase() === finalReg.toLowerCase())
      .map((r) => ({
        from: parseDMYDash(formatDateDMY(r.periodFrom)),
        to: parseDMYDash(formatDateDMY(r.periodTo)),
      }))
      .filter((p) => p.from);

    for (let i = 0; i < volumeRows.length; i++) {
      const row = volumeRows[i];
      const volLabel = `Vol - ${String(i + 1).padStart(2, '0')}`;
      const fStr = String(row.fromDate || '').trim();
      const tStr = String(row.toDate || '').trim();
      const needToDate = row.recordType === 'Completed' || i < volumeRows.length - 1;
      if (!fStr || (needToDate && !tStr)) {
        showError('From Date and To Date Are Required!', `${volLabel}: Missing Date`);
        return;
      }
      const fDt = parseDMYDash(fStr);
      if (!fDt) {
        showError('Please Enter Date in DD-MM-YYYY Format!', `${volLabel}: Invalid Date Format`);
        return;
      }
      let tDt = null;
      if (tStr) {
        tDt = parseDMYDash(tStr);
        if (!tDt) {
          showError('Please Enter Date in DD-MM-YYYY Format!', `${volLabel}: Invalid Date Format`);
          return;
        }
        if (tDt.getTime() < fDt.getTime()) {
          showError('Date Overlap Not Allowed Between Volumes!', `${volLabel}: Invalid Period`);
          return;
        }
      }
      if (i > 0) {
        const prevRow = volumeRows[i - 1];
        const prevToDt = parseDMYDash(String(prevRow.toDate || '').trim());
        if (!prevToDt) {
          showError('From Date and To Date Are Required!', `Vol - ${String(i).padStart(2, '0')}: Missing Date`);
          return;
        }
        if (fDt.getTime() <= prevToDt.getTime()) {
          showError('Date Overlap Not Allowed Between Volumes!', `${volLabel}: Date Overlap`);
          return;
        }
        if (fStr !== addOneDayDMYDash(String(prevRow.toDate || '').trim())) {
          showError('From Date Must Be the Next Day of Previous Volume To Date!', `${volLabel}: Continuity Error`);
          return;
        }
      }
      for (const ep of existingRegPeriods) {
        const epEnd = ep.to || ep.from;
        const vEnd = tDt || fDt;
        if (fDt.getTime() <= epEnd.getTime() && vEnd.getTime() >= ep.from.getTime()) {
          showError('This Register Name and Period Already Exists!', `${volLabel}: Duplicate Period`);
          return;
        }
      }
      if (!row.totalPages || Number(row.totalPages) <= 0) { showError(`${volLabel}: Please enter Total Pages.`); return; }
      if (!row.bookSize) { showError(`${volLabel}: Please select Size.`); return; }
      if (!row.retentionPeriod) { showError(`${volLabel}: Please select Retention Period.`); return; }
    }

    setSaving(true);
    try {
      const payload = {
        refNo: manualRefNo.trim(),
        departmentOrWard: finalDept,
        department: finalDept,
        employeeName: finalEmp,
        submittedBy: finalEmp,
        designation: finalDesig,
        registerName: finalReg,
        recordType,
        retentionPeriod,
        receivedDate: new Date().toISOString().split('T')[0],
        source: 'REGISTER_INVENTORY_PORTAL',
        volumes: volumeRows.map((v) => ({
          fromDate: v.fromDate,
          toDate: v.toDate || '',
          totalPages: Number(v.totalPages),
          bookSize: v.bookSize,
          recordType: v.recordType,
          retentionPeriod: v.retentionPeriod,
        })),
      };

      let res = null;
      let lastErr = null;
      for (const ep of [
        `${API_BASE_URL}/api/tenders-sql?route=record-room-inventory`,
        `/api/tenders-sql?route=record-room-inventory`,
      ]) {
        try {
          res = await fetch(ep, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
          if (res.ok) break;
        } catch (err) {
          lastErr = err;
        }
      }

      if (!res) {
        throw lastErr || new Error('Connection error while saving to database.');
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        showError(data?.error || 'Failed to save register record(s) to database.');
        return;
      }

      const savedList = Array.isArray(data.records) && data.records.length > 0
        ? data.records
        : (data.record ? [data.record] : []);
      setRecords((prev) => [...prev, ...savedList]);
      const firstReg = savedList[0]?.autoNo || nextNumbers.registerNo;
      const lastReg = savedList[savedList.length - 1]?.autoNo || firstReg;
      setSavedModal({
        open: true,
        registerNo: firstReg,
        registerRange: savedList.length > 1 ? `${firstReg} to ${lastReg}` : firstReg,
        refNo: savedList[0]?.refNo || manualRefNo.trim() || nextNumbers.refNo,
        count: savedList.length,
      });
    } catch (err) {
      showError(err?.message || 'Connection error while saving to database.');
    } finally {
      setSaving(false);
    }
  };

  const handleSavedOk = () => {
    setSavedModal({ open: false, registerNo: '', registerRange: '', refNo: '', count: 0 });
    handleRevertForm();
  };

  const isRemovedFromInventory = (r) =>
    Boolean(r?.inventoryReceived) || String(r?.inventoryStatus || '').toUpperCase() === 'REMOVED';

  const getDaysSinceCompleted = (r) => {
    if (!r || isRemovedFromInventory(r)) return null;
    if (String(r.recordType || '').trim().toLowerCase() !== 'completed') return null;
    const refDateStr = String(r.completedDate || r.periodTo || '').trim();
    const dt = parseDMYDash(refDateStr) || (() => {
      const m = refDateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      return m ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))) : null;
    })();
    if (!dt) return null;
    return Math.max(0, Math.floor((Date.now() - dt.getTime()) / 86400000));
  };

  const isOverdue30Days = (r) => {
    const days = getDaysSinceCompleted(r);
    return days !== null && days > 30;
  };

  const getStatusLabel = (r) => {
    if (isRemovedFromInventory(r)) return 'Received in Record Room';
    if (isOverdue30Days(r)) return 'Completed (Overdue > 30 Days)';
    if (String(r?.recordType || '').trim().toLowerCase() === 'completed') return 'Completed (Pending Record Room)';
    return 'In Use';
  };

  const putInventoryUpdate = async (payload) => {
    let res = null;
    for (const ep of [
      `/api/tenders-sql?route=record-room-inventory`,
      `${API_BASE_URL}/api/tenders-sql?route=record-room-inventory`,
    ]) {
      try {
        res = await fetch(ep, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (res.ok || res.status === 400 || res.status === 409) break;
      } catch {}
    }
    const data = res ? await res.json().catch(() => ({})) : {};
    if (!res || !res.ok || !data?.success) {
      throw new Error(data?.error || 'Failed to update register.');
    }
    return data.record;
  };

  const handleTopSearch = (e) => {
    if (e && e.preventDefault) e.preventDefault();
    const q = topSearchQuery.trim().toLowerCase();
    if (!q) {
      setMaintainedRecord(null);
      return;
    }
    const match = activeInventoryRecords.find((r) => {
      if (topSearchBy === 'REG_NO') {
        return `${r.autoNo || ''} ${r.refNo || ''}`.toLowerCase().includes(q);
      }
      if (topSearchBy === 'REG_NAME') {
        return String(r.registerName || '').toLowerCase().includes(q);
      }
      return String(r.employeeName || r.submittedBy || '').toLowerCase().includes(q);
    });
    if (!match) {
      showError('No matching Active or Completed (Pending for Record Room) register found.', 'Register Not Found');
      return;
    }
    setMaintainedRecord(match);
  };

  const handleSaveHandover = async (e) => {
    e.preventDefault();
    if (!maintainedRecord || updatingExisting) return;
    if (!handoverModal.toEmployee.trim() || !handoverModal.handoverDate.trim()) {
      showError('To Employee and Handover Date are required.', 'Validation Error');
      return;
    }
    setUpdatingExisting(true);
    try {
      const prevHistory = Array.isArray(maintainedRecord.handoverHistory) ? maintainedRecord.handoverHistory : [];
      const newEntry = {
        slNo: prevHistory.length + 1,
        fromEmployee: maintainedRecord.employeeName || maintainedRecord.submittedBy || '',
        fromDesignation: maintainedRecord.designation || '',
        toEmployee: handoverModal.toEmployee.trim(),
        toDesignation: handoverModal.toDesignation.trim(),
        handoverDate: handoverModal.handoverDate.trim(),
        remarks: handoverModal.remarks.trim() || 'Handover / Transfer',
      };
      const nextHistory = [...prevHistory, newEntry];
      await putInventoryUpdate({
        id: maintainedRecord.id,
        autoNo: maintainedRecord.autoNo,
        employeeName: newEntry.toEmployee,
        designation: newEntry.toDesignation,
        handoverHistory: nextHistory,
      });
      const updatedRec = {
        ...maintainedRecord,
        employeeName: newEntry.toEmployee,
        submittedBy: newEntry.toEmployee,
        designation: newEntry.toDesignation,
        handoverHistory: nextHistory,
      };
      setMaintainedRecord(updatedRec);
      setRecords((prev) => prev.map((r) => (r.id === updatedRec.id ? updatedRec : r)));
      setHandoverModal({ open: false, toEmployee: '', toDesignation: '', handoverDate: '', remarks: '' });
      setSavedModal({
        open: true,
        registerNo: updatedRec.autoNo,
        registerRange: `${updatedRec.autoNo} (Handover Saved)`,
        refNo: updatedRec.refNo,
        count: 1,
      });
    } catch (err) {
      showError(err.message || 'Handover failed.');
    } finally {
      setUpdatingExisting(false);
    }
  };

  const handleSaveCompletedEdit = async (e) => {
    e.preventDefault();
    if (!maintainedRecord || updatingExisting) return;
    if (editCompletedModal.recordType === 'Completed' && (!editCompletedModal.toDate.trim() || !editCompletedModal.completedDate.trim())) {
      showError('To Date and Completed Date are required for Completed registers.', 'Validation Error');
      return;
    }
    setUpdatingExisting(true);
    try {
      await putInventoryUpdate({
        id: maintainedRecord.id,
        autoNo: maintainedRecord.autoNo,
        recordType: editCompletedModal.recordType,
        periodTo: editCompletedModal.toDate.trim(),
        completedDate: editCompletedModal.completedDate.trim(),
        remarks: editCompletedModal.remarks.trim(),
      });
      const updatedRec = {
        ...maintainedRecord,
        recordType: editCompletedModal.recordType,
        periodTo: editCompletedModal.toDate.trim(),
        completedDate: editCompletedModal.completedDate.trim(),
        remarks: editCompletedModal.remarks.trim(),
      };
      setMaintainedRecord(updatedRec);
      setRecords((prev) => prev.map((r) => (r.id === updatedRec.id ? updatedRec : r)));
      setEditCompletedModal({ open: false, recordType: 'Completed', toDate: '', completedDate: '', remarks: '' });
      setSavedModal({
        open: true,
        registerNo: updatedRec.autoNo,
        registerRange: `${updatedRec.autoNo} (${updatedRec.recordType} Updated)`,
        refNo: updatedRec.refNo,
        count: 1,
      });
    } catch (err) {
      showError(err.message || 'Failed to update Completed details.');
    } finally {
      setUpdatingExisting(false);
    }
  };

  const activeInventoryRecords = useMemo(
    () => records,
    [records]
  );

  // Filtered records for Search / View tab (shows all records including Received in Record Room)
  const filteredSearchRecords = useMemo(() => {
    return activeInventoryRecords.filter((r) => {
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
  }, [activeInventoryRecords, appliedSearch]);

  const scrollTable = (ref, delta) => {
    if (ref.current) {
      ref.current.scrollBy({ left: delta, behavior: 'smooth' });
    }
  };

  // Export Helpers (with Status, Completed Date & Overdue Days)
  const buildExportRows = (list) => list.map((r, i) => {
    const days = getDaysSinceCompleted(r);
    return {
      'Sl. No.': i + 1,
      'Ref. No.': r.refNo || '—',
      'Register Number': r.autoNo || r.refNo || '—',
      'Record Type': r.recordType || 'In Use',
      'Department / Ward': r.departmentOrWard || r.department || '—',
      'Current Employee': r.employeeName || r.submittedBy || '—',
      'Designation': r.designation || '—',
      'Register Name': r.registerName || '—',
      'From Date': formatDateDMY(r.periodFrom),
      'To Date': formatDateDMY(r.periodTo),
      'Completed Date': formatDateDMY(r.completedDate),
      'Total Pages': Number(r.totalPages) || 0,
      'Size': r.bookSize || 'A4 Size Book',
      'Retention Period (Years)': r.retentionPeriod || '5 Years',
      'Status': getStatusLabel(r),
      'Days Since Completed': days !== null ? `${days} Days` : '—',
    };
  });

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
    doc.text('Record Room - Register Inventory Report (Active, Completed Pending & Overdue >30 Days)', 148.5, 18, { align: 'center' });
    const rows = buildExportRows(list);
    const headers = Object.keys(rows[0]);
    const body = rows.map((row) => headers.map((h) => String(row[h])));
    autoTable(doc, {
      startY: 22,
      head: [headers],
      body,
      styles: { fontSize: 6.5, cellPadding: 1.5 },
      headStyles: { fillColor: [30, 58, 138], textColor: 255, fontStyle: 'bold' },
      didParseCell: (data) => {
        if (data.section === 'body') {
          const srcRow = list[data.row.index];
          if (isOverdue30Days(srcRow)) {
            data.cell.styles.fillColor = [254, 240, 138];
            data.cell.styles.textColor = [220, 38, 38];
            data.cell.styles.fontStyle = 'bold';
          }
        }
      },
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
        tr.overdue-row td { background: #fef08a !important; color: #dc2626 !important; font-weight: 700 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        thead { display: table-header-group; }
      </style></head><body>
      <h2>GOVERNMENT HOSPITAL, VIRUDHACHALAM</h2>
      <h4>Record Room – Register Inventory Report</h4>
      <table><thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
      <tbody>${rows.map((r, idx) => `<tr class="${isOverdue30Days(list[idx]) ? 'overdue-row' : ''}">${headers.map((h) => `<td>${r[h]}</td>`).join('')}</tr>`).join('')}</tbody></table>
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
    window.open(`/api/tenders-sql?route=record-room-inventory&format=sql`, '_blank');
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

  const render17ColTable = (list, scrollRef, clickable = false, hideRecordRoomCols = false) => (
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
                'Total Pages', 'Size', 'Retention Period',
                ...(hideRecordRoomCols
                  ? ['Completed Date', 'Status', 'Days Since Completed', 'Action']
                  : ['Completed Date', 'Status', 'Days Since Completed', 'Box No.', 'Rack No.', 'Shelf No.', 'Entry Date', 'Action']),
              ].map((h) => (
                <th key={h} style={{ padding: '0.62rem 0.55rem', border: '1px solid #3b82f6', whiteSpace: 'nowrap', textAlign: 'left', fontWeight: 800 }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {list.length === 0 ? (
              <tr>
                <td colSpan={hideRecordRoomCols ? 17 : 21} style={{ padding: '2rem', textAlign: 'center', color: '#64748b', fontWeight: 700 }}>
                  No Data Available
                </td>
              </tr>
            ) : (
              list.map((row, idx) => {
                const overdue = isOverdue30Days(row);
                const days = getDaysSinceCompleted(row);
                const isComp = String(row.recordType || '').trim().toLowerCase() === 'completed';
                const statusTxt = getStatusLabel(row);
                return (
                <tr
                  key={row.id || idx}
                  style={{
                    backgroundColor: overdue ? '#fef08a' : idx % 2 === 0 ? '#ffffff' : '#f8fafc',
                    color: overdue ? '#dc2626' : '#0f172a',
                    borderBottom: '1px solid #cbd5e1',
                  }}
                >
                  <td style={{ padding: '0.52rem 0.55rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 800 }}>{idx + 1}</td>
                  <td style={{ padding: '0.52rem 0.55rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap', fontWeight: 700 }}>{row.refNo || '—'}</td>
                  <td style={{ padding: '0.52rem 0.55rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap' }}>
                    {clickable ? (
                      <button
                        type="button"
                        onClick={() => setSelectedViewRecord(row)}
                        style={{ background: 'none', border: 'none', color: overdue ? '#dc2626' : '#1d4ed8', fontWeight: 900, textDecoration: 'underline', cursor: 'pointer', padding: 0, fontSize: '0.84rem' }}
                      >
                        {row.autoNo || row.refNo || '—'}
                      </button>
                    ) : (
                      <span style={{ color: overdue ? '#dc2626' : '#1d4ed8', fontWeight: 900 }}>{row.autoNo || row.refNo || '—'}</span>
                    )}
                  </td>
                  <td style={{ padding: '0.52rem 0.55rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap', fontWeight: 700 }}>
                    {row.recordType || 'In Use'}
                  </td>
                  <td style={{ padding: '0.52rem 0.55rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap', fontWeight: 700 }}>{row.departmentOrWard || row.department || '—'}</td>
                  <td style={{ padding: '0.52rem 0.55rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap', fontWeight: 700 }}>{row.employeeName || row.submittedBy || '—'}</td>
                  <td style={{ padding: '0.52rem 0.55rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap' }}>{row.designation || '—'}</td>
                  <td style={{ padding: '0.52rem 0.55rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap', fontWeight: 800 }}>{row.registerName || '—'}</td>
                  <td style={{ padding: '0.52rem 0.55rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap', textAlign: 'center' }}>{formatDateDMY(row.periodFrom)}</td>
                  <td style={{ padding: '0.52rem 0.55rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap', textAlign: 'center' }}>{formatDateDMY(row.periodTo)}</td>
                  <td style={{ padding: '0.52rem 0.55rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 800 }}>{Number(row.totalPages) || 0}</td>
                  <td style={{ padding: '0.52rem 0.55rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap' }}>{row.bookSize || 'A4 Size Book'}</td>
                  <td style={{ padding: '0.52rem 0.55rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap', fontWeight: 700 }}>{row.retentionPeriod || '5 Years'}</td>
                  <td style={{ padding: '0.52rem 0.55rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap', textAlign: 'center', fontWeight: 700 }}>{formatDateDMY(row.completedDate)}</td>
                  <td style={{ padding: '0.52rem 0.55rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap', textAlign: 'center' }}>
                    <span style={{
                      display: 'inline-block',
                      padding: '2px 8px',
                      borderRadius: '999px',
                      fontSize: '0.72rem',
                      fontWeight: 800,
                      backgroundColor: overdue ? '#fee2e2' : isComp ? '#dbeafe' : '#dcfce7',
                      color: overdue ? '#dc2626' : isComp ? '#1e40af' : '#15803d',
                      border: `1px solid ${overdue ? '#f87171' : isComp ? '#93c5fd' : '#86efac'}`,
                    }}>
                      {statusTxt}
                    </span>
                  </td>
                  <td style={{ padding: '0.52rem 0.55rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap', textAlign: 'center', fontWeight: 800 }}>
                    {days !== null ? `${days} Days` : '—'}
                  </td>
                  {!hideRecordRoomCols && (
                    <>
                      <td style={{ padding: '0.52rem 0.55rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap', textAlign: 'center', fontWeight: 800 }}>{row.boxNo || '—'}</td>
                      <td style={{ padding: '0.52rem 0.55rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap', textAlign: 'center', fontWeight: 800 }}>{row.rackNo || '—'}</td>
                      <td style={{ padding: '0.52rem 0.55rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap', textAlign: 'center', fontWeight: 800 }}>{row.shelfNo || '—'}</td>
                      <td style={{ padding: '0.52rem 0.55rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap', textAlign: 'center' }}>{formatDateDMY(row.receivedDate || row.createdAt)}</td>
                    </>
                  )}
                  <td style={{ padding: '0.45rem 0.55rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap' }}>
                    <div style={{ display: 'inline-flex', gap: '4px' }}>
                      {!isComp && !isRemovedFromInventory(row) && (
                        <button
                          type="button"
                          onClick={() => {
                            setMaintainedRecord(row);
                            setHandoverModal({ open: true, toEmployee: '', toDesignation: '', handoverDate: formatDateDMY(new Date().toISOString().slice(0, 10)), remarks: '' });
                          }}
                          style={{ backgroundColor: '#2563eb', color: '#ffffff', border: 'none', borderRadius: '5px', padding: '3px 7px', fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer' }}
                        >
                          Handover
                        </button>
                      )}
                      {!isRemovedFromInventory(row) && (
                        <button
                          type="button"
                          onClick={() => {
                            setMaintainedRecord(row);
                            setEditCompletedModal({
                              open: true,
                              recordType: row.recordType || 'Completed',
                              toDate: formatDateDMY(row.periodTo) === '—' ? '' : formatDateDMY(row.periodTo),
                              completedDate: formatDateDMY(row.completedDate) === '—' ? formatDateDMY(new Date().toISOString().slice(0, 10)) : formatDateDMY(row.completedDate),
                              remarks: row.remarks || '',
                            });
                          }}
                          style={{ backgroundColor: '#ffffff', color: '#1d4ed8', border: '1.5px solid #dc2626', borderRadius: '5px', padding: '2px 7px', fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer' }}
                        >
                          Edit
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => { setSelectedViewRecord(row); setActiveTab('SEARCH'); }}
                        style={{ backgroundColor: '#f1f5f9', color: '#0f172a', border: '1px solid #cbd5e1', borderRadius: '5px', padding: '3px 7px', fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer' }}
                      >
                        View
                      </button>
                    </div>
                  </td>
                </tr>
                );
              })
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

              {/* TOP SEARCH REGISTER BAR (Active & Completed Pending Record Room Only) */}
              <div style={{ padding: '0.7rem 1.15rem', backgroundColor: '#f8fafc', borderBottom: '1.5px solid #cbd5e1', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.65rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap', flex: 1 }}>
                  <span style={{ fontWeight: 900, fontSize: '0.88rem', color: '#1e3a8a', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                    <Search size={15} /> Search Register
                  </span>
                  {[
                    { id: 'REG_NO', label: 'Register Number' },
                    { id: 'REG_NAME', label: 'Register Name' },
                    { id: 'EMP_NAME', label: 'Employee Name' },
                  ].map((opt) => (
                    <label key={opt.id} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer' }}>
                      <input type="radio" name="topSearchBy" checked={topSearchBy === opt.id} onChange={() => setTopSearchBy(opt.id)} />
                      <span>{opt.label}</span>
                    </label>
                  ))}
                  <input
                    type="text"
                    value={topSearchQuery}
                    onChange={(e) => setTopSearchQuery(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleTopSearch(); } }}
                    placeholder="Enter Register Number / Register Name / Employee Name"
                    style={{ ...fieldStyle, maxWidth: '280px', padding: '0.4rem 0.65rem', fontSize: '0.82rem' }}
                  />
                  <button
                    type="button"
                    onClick={handleTopSearch}
                    style={{ backgroundColor: '#1d4ed8', color: '#ffffff', border: 'none', borderRadius: '7px', padding: '0.42rem 0.95rem', fontWeight: 800, fontSize: '0.82rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                  >
                    <Search size={14} /> Search
                  </button>
                  <button
                    type="button"
                    onClick={() => { setTopSearchQuery(''); setMaintainedRecord(null); }}
                    style={{ backgroundColor: '#ffffff', color: '#334155', border: '1.5px solid #cbd5e1', borderRadius: '7px', padding: '0.4rem 0.8rem', fontWeight: 800, fontSize: '0.82rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                  >
                    <RotateCcw size={13} /> Reset
                  </button>
                </div>
                <div style={{ backgroundColor: '#fdf2f8', border: '1px solid #fbcfe8', color: '#9d174d', padding: '0.35rem 0.75rem', borderRadius: '8px', fontSize: '0.74rem', fontWeight: 800 }}>
                  Note : Showing all Registers (In Use, Completed Pending, and Received in Record Room).
                </div>
              </div>

              {/* MAINTAIN EXISTING REGISTER VIEW (HANDOVER / COMPLETED & EDIT / 30-DAY WARNING) */}
              {maintainedRecord && (
                <div style={{ margin: '0.85rem 1.15rem 0', padding: '0.9rem', backgroundColor: isOverdue30Days(maintainedRecord) ? '#fef08a' : '#f8fafc', color: isOverdue30Days(maintainedRecord) ? '#dc2626' : '#0f172a', border: `2px solid ${isOverdue30Days(maintainedRecord) ? '#dc2626' : '#6366f1'}`, borderRadius: '10px', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <div style={{ fontWeight: 900, fontSize: '0.92rem' }}>
                      Maintain Register: <span style={{ fontFamily: 'monospace' }}>{maintainedRecord.autoNo}</span> — {maintainedRecord.registerName} ({maintainedRecord.departmentOrWard})
                    </div>
                    <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        onClick={() => setHandoverModal({ open: true, toEmployee: '', toDesignation: '', handoverDate: formatDateDMY(new Date().toISOString().slice(0, 10)), remarks: '' })}
                        style={{ backgroundColor: '#2563eb', color: '#ffffff', border: 'none', borderRadius: '7px', padding: '0.4rem 0.85rem', fontWeight: 800, fontSize: '0.8rem', cursor: 'pointer' }}
                      >
                        ⇄ Handover / Transfer
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditCompletedModal({
                          open: true,
                          recordType: maintainedRecord.recordType || 'Completed',
                          toDate: formatDateDMY(maintainedRecord.periodTo) === '—' ? '' : formatDateDMY(maintainedRecord.periodTo),
                          completedDate: formatDateDMY(maintainedRecord.completedDate) === '—' ? formatDateDMY(new Date().toISOString().slice(0, 10)) : formatDateDMY(maintainedRecord.completedDate),
                          remarks: maintainedRecord.remarks || '',
                        })}
                        style={{ backgroundColor: '#ffffff', color: '#1d4ed8', border: '2px solid #dc2626', borderRadius: '7px', padding: '0.38rem 0.85rem', fontWeight: 800, fontSize: '0.8rem', cursor: 'pointer' }}
                      >
                        ✎ Edit / Complete
                      </button>
                    </div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: '0.55rem', fontSize: '0.8rem', fontWeight: 700 }}>
                    <div><strong>From Date:</strong> {formatDateDMY(maintainedRecord.periodFrom)}</div>
                    <div><strong>To Date:</strong> {formatDateDMY(maintainedRecord.periodTo)}</div>
                    <div><strong>Current Employee:</strong> {maintainedRecord.employeeName}</div>
                    <div><strong>Status:</strong> {maintainedRecord.recordType === 'Completed' ? 'Completed (Pending for Record Room)' : 'Active (In Use)'}</div>
                    <div><strong>Completed Date:</strong> {formatDateDMY(maintainedRecord.completedDate)}</div>
                  </div>
                  {Array.isArray(maintainedRecord.handoverHistory) && maintainedRecord.handoverHistory.length > 0 && (
                    <div style={{ backgroundColor: '#ffffff', borderRadius: '8px', border: '1px solid #cbd5e1', overflow: 'hidden' }}>
                      <div style={{ backgroundColor: '#ede9fe', padding: '4px 10px', fontWeight: 900, fontSize: '0.78rem', color: '#4c1d95' }}>
                        Register Handover / Transfer History ({maintainedRecord.autoNo})
                      </div>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.76rem' }}>
                        <thead>
                          <tr style={{ backgroundColor: '#4338ca', color: '#ffffff' }}>
                            <th style={{ padding: '4px 6px', textAlign: 'left' }}>Sl.No.</th>
                            <th style={{ padding: '4px 6px', textAlign: 'left' }}>From Employee</th>
                            <th style={{ padding: '4px 6px', textAlign: 'left' }}>To Employee</th>
                            <th style={{ padding: '4px 6px', textAlign: 'left' }}>Handover Date</th>
                            <th style={{ padding: '4px 6px', textAlign: 'left' }}>Remarks</th>
                          </tr>
                        </thead>
                        <tbody>
                          {maintainedRecord.handoverHistory.map((h, i) => (
                            <tr key={i} style={{ borderBottom: '1px solid #e2e8f0', color: '#0f172a' }}>
                              <td style={{ padding: '4px 6px' }}>{h.slNo || i + 1}</td>
                              <td style={{ padding: '4px 6px' }}>{h.fromEmployee}</td>
                              <td style={{ padding: '4px 6px', fontWeight: 800 }}>{h.toEmployee}</td>
                              <td style={{ padding: '4px 6px' }}>{h.handoverDate}</td>
                              <td style={{ padding: '4px 6px' }}>{h.remarks}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  <div style={{ backgroundColor: '#fef9c3', border: '1px solid #eab308', borderRadius: '6px', padding: '5px 10px', fontSize: '0.76rem', fontWeight: 800, color: '#991b1b' }}>
                    ⚠️ Completed registers must be submitted to Record Room within 30 days. | If not received within 30 days, the record will be highlighted in Yellow with Red Text.
                  </div>
                </div>
              )}

              <div style={{ padding: '1rem 1.15rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                {/* 1. Register Details – Select Basic Information (Dropdown Only) */}
                <div style={{ background: 'linear-gradient(90deg, #ede9fe 0%, #e0e7ff 100%)', border: '1.5px solid #c4b5fd', borderRadius: '8px', padding: '0.5rem 0.85rem', display: 'flex', alignItems: 'center', gap: '0.55rem', fontWeight: 900, fontSize: '0.92rem', color: '#1e1b4b' }}>
                  <span style={{ width: '22px', height: '22px', borderRadius: '50%', backgroundColor: '#1d4ed8', color: '#ffffff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.78rem', fontWeight: 900 }}>1</span>
                  <span>Register Details – Select Basic Information (Dropdown Only)</span>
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

                {/* 2. Entry Details */}
                <div style={{ background: 'linear-gradient(90deg, #ede9fe 0%, #e0e7ff 100%)', border: '1.5px solid #c4b5fd', borderRadius: '8px', padding: '0.5rem 0.85rem', display: 'flex', alignItems: 'center', gap: '0.55rem', fontWeight: 900, fontSize: '0.92rem', color: '#1e1b4b' }}>
                  <span style={{ width: '22px', height: '22px', borderRadius: '50%', backgroundColor: '#1d4ed8', color: '#ffffff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.78rem', fontWeight: 900 }}>2</span>
                  <span>Entry Details</span>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.55fr', gap: '0.9rem', alignItems: 'center' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 800, color: '#1e293b', marginBottom: '4px' }}>
                      Reference Number (Manual)
                    </label>
                    <input
                      type="text"
                      placeholder={nextNumbers.refNo}
                      value={manualRefNo}
                      onChange={(e) => setManualRefNo(e.target.value)}
                      style={{ ...fieldStyle, fontWeight: 800 }}
                    />
                  </div>
                  <div style={{ border: '2px solid #ef4444', borderRadius: '10px', padding: '0.5rem 0.8rem', backgroundColor: '#fff5f5', display: 'flex', alignItems: 'center', gap: '0.85rem', flexWrap: 'wrap' }}>
                    <div style={{ flex: '1 1 130px' }}>
                      <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 900, color: '#0f172a', marginBottom: '3px' }}>
                        No. of Volumes <span style={{ color: '#dc2626' }}>*</span>
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        placeholder="Enter"
                        value={numVolumes}
                        onChange={(e) => syncVolumeRowsCount(e.target.value)}
                        style={{ ...fieldStyle, fontWeight: 900, fontSize: '1.05rem', border: '2px solid #3b82f6', backgroundColor: '#ffffff' }}
                      />
                    </div>
                    <div style={{ flex: '1 1 170px', backgroundColor: '#eff6ff', border: '1.5px solid #93c5fd', borderRadius: '8px', padding: '0.42rem 0.7rem', display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.8rem', fontWeight: 800, color: '#1e3a8a' }}>
                      <Info size={16} color="#2563eb" style={{ flexShrink: 0 }} />
                      <div>
                        <div>Enter number of volumes</div>
                        <div style={{ color: '#dc2626', fontWeight: 900 }}>(No Limit)</div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* ROW 3: Record Type (Radio) + To Date Rules + Retention Period (Years) */}
                <div style={{ display: 'grid', gridTemplateColumns: '1.1fr 1.25fr 0.9fr', gap: '0.85rem', alignItems: 'center', border: '1.5px solid #cbd5e1', borderRadius: '10px', padding: '0.75rem 0.95rem', backgroundColor: '#f8fafc' }}>
                  <div>
                    <div style={{ fontSize: '0.82rem', fontWeight: 900, color: '#0f172a', marginBottom: '6px' }}>
                      Record Type <span style={{ color: '#dc2626' }}>*</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                      {RECORD_TYPES.map((rt) => (
                        <label key={rt} style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', cursor: 'pointer', fontWeight: 800, fontSize: '0.86rem', color: '#0f172a' }}>
                          <input
                            type="radio"
                            name="recordType"
                            value={rt}
                            checked={recordType === rt}
                            onChange={() => {
                              setRecordType(rt);
                              setVolumeRows((prev) => prev.map((r) => ({ ...r, recordType: rt })));
                            }}
                            style={{ width: '16px', height: '16px', accentColor: '#1d4ed8', cursor: 'pointer' }}
                          />
                          <span>{rt}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  <div style={{ backgroundColor: '#fffbeb', border: '1.5px solid #fde68a', borderRadius: '8px', padding: '0.45rem 0.75rem', fontSize: '0.76rem', fontWeight: 800, color: '#0f172a', lineHeight: 1.45 }}>
                    <div style={{ fontWeight: 900, color: '#1e3a8a', marginBottom: '2px' }}>ⓘ To Date – Applicable Rules</div>
                    <div>• <strong>In Use</strong> – To Date <span style={{ color: '#15803d', fontWeight: 900 }}>Optional (Last Volume)</span></div>
                    <div>• <strong>Completed</strong> – To Date <span style={{ color: '#dc2626', fontWeight: 900 }}>Mandatory</span></div>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 900, color: '#0f172a', marginBottom: '4px' }}>
                      Retention Period (Years) <span style={{ color: '#dc2626' }}>*</span>
                    </label>
                    <select
                      value={retentionPeriod}
                      onChange={(e) => {
                        const val = e.target.value;
                        setRetentionPeriod(val);
                        setVolumeRows((prev) => prev.map((r) => ({ ...r, retentionPeriod: val })));
                      }}
                      style={{ ...fieldStyle, borderColor: '#3b82f6' }}
                    >
                      <option value="">Select</option>
                      {RETENTION_OPTIONS.map((opt) => <option key={opt} value={opt}>{opt}</option>)}
                    </select>
                  </div>
                </div>

                {/* 3. Volume-wise Register Entry Table */}
                {(() => {
                  const VOL_PAGE_SIZE = 10;
                  const totalVolPages = Math.max(1, Math.ceil(volumeRows.length / VOL_PAGE_SIZE));
                  const safeVolPage = Math.min(volumePage, totalVolPages);
                  const startIdx = (safeVolPage - 1) * VOL_PAGE_SIZE;
                  const pagedVols = volumeRows.slice(startIdx, startIdx + VOL_PAGE_SIZE);
                  return (
                    <div style={{ border: '1.5px solid #c4b5fd', borderRadius: '10px', overflow: 'hidden', backgroundColor: '#ffffff' }}>
                      <div style={{ background: 'linear-gradient(90deg, #ede9fe 0%, #e0e7ff 100%)', borderBottom: '1.5px solid #c4b5fd', padding: '0.5rem 0.85rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', fontWeight: 900, fontSize: '0.92rem', color: '#1e1b4b' }}>
                          <span style={{ width: '22px', height: '22px', borderRadius: '50%', backgroundColor: '#1d4ed8', color: '#ffffff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.78rem', fontWeight: 900 }}>3</span>
                          <span>Volume-wise Register Entry (Total Volumes : {volumeRows.length})</span>
                        </div>
                        <span style={{ fontSize: '0.76rem', fontWeight: 800, color: '#4c1d95', backgroundColor: '#f3e8ff', padding: '0.2rem 0.65rem', borderRadius: '999px', border: '1px solid #d8b4fe' }}>
                          Sequential Series: REG-{String(nextNumbers.baseSeq + 1).padStart(6, '0')} … REG-{String(nextNumbers.baseSeq + volumeRows.length).padStart(6, '0')}
                        </span>
                      </div>

                      <div style={{ overflowX: 'auto', maxHeight: '460px', overflowY: 'auto' }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem', minWidth: '1080px' }}>
                          <thead style={{ position: 'sticky', top: 0, zIndex: 4 }}>
                            <tr style={{ backgroundColor: '#4338ca', color: '#ffffff', textAlign: 'center' }}>
                              <th style={{ padding: '0.52rem 0.45rem', border: '1px solid #6366f1', whiteSpace: 'nowrap' }}>Sl.No.</th>
                              <th style={{ padding: '0.52rem 0.45rem', border: '1px solid #6366f1', whiteSpace: 'nowrap' }}>Volume No.</th>
                              <th style={{ padding: '0.52rem 0.55rem', border: '1px solid #6366f1', whiteSpace: 'nowrap', backgroundColor: '#5b21b6' }}>Register Number<br /><span style={{ fontSize: '0.67rem', fontWeight: 700 }}>(Auto – Sequential)</span></th>
                              <th style={{ padding: '0.52rem 0.45rem', border: '1px solid #6366f1', whiteSpace: 'nowrap' }}>From Date <span style={{ color: '#fca5a5' }}>*</span><br /><span style={{ fontSize: '0.67rem', fontWeight: 700 }}>(DD-MM-YYYY)</span></th>
                              <th style={{ padding: '0.52rem 0.45rem', border: '1px solid #6366f1', whiteSpace: 'nowrap' }}>To Date<br /><span style={{ fontSize: '0.67rem', fontWeight: 700 }}>(DD-MM-YYYY)</span></th>
                              <th style={{ padding: '0.52rem 0.45rem', border: '1px solid #6366f1', whiteSpace: 'nowrap' }}>Total Pages <span style={{ color: '#fca5a5' }}>*</span></th>
                              <th style={{ padding: '0.52rem 0.45rem', border: '1px solid #6366f1', whiteSpace: 'nowrap' }}>Size <span style={{ color: '#fca5a5' }}>*</span></th>
                              <th style={{ padding: '0.52rem 0.45rem', border: '1px solid #6366f1', whiteSpace: 'nowrap' }}>Record Type <span style={{ color: '#fca5a5' }}>*</span></th>
                              <th style={{ padding: '0.52rem 0.45rem', border: '1px solid #6366f1', whiteSpace: 'nowrap' }}>Retention<br />(Years) <span style={{ color: '#fca5a5' }}>*</span></th>
                              <th style={{ padding: '0.52rem 0.45rem', border: '1px solid #6366f1', whiteSpace: 'nowrap' }}>Status</th>
                            </tr>
                          </thead>
                          <tbody>
                            {pagedVols.map((vRow, pIdx) => {
                              const absIdx = startIdx + pIdx;
                              const seqRegNo = `REG-${String(nextNumbers.baseSeq + absIdx + 1).padStart(6, '0')}`;
                              const toDateRequired = vRow.recordType === 'Completed' || absIdx < volumeRows.length - 1;
                              const isFromValid = Boolean(parseDMYDash(vRow.fromDate));
                              const isToValid = !vRow.toDate ? !toDateRequired : Boolean(parseDMYDash(vRow.toDate));
                              const isReady = Boolean(
                                isFromValid &&
                                isToValid &&
                                Number(vRow.totalPages) > 0 &&
                                vRow.bookSize &&
                                vRow.retentionPeriod
                              );
                              const updateVolField = (field, val) => {
                                setVolumeRows((prev) => {
                                  const next = prev.map((item, idx2) => {
                                    if (idx2 !== absIdx) return item;
                                    if (field === 'fromDate') return { ...item, fromDate: val, autoFilledFrom: false };
                                    return { ...item, [field]: val };
                                  });
                                  if (field === 'toDate' && absIdx + 1 < next.length) {
                                    const nextDay = addOneDayDMYDash(val);
                                    if (nextDay) {
                                      next[absIdx + 1] = {
                                        ...next[absIdx + 1],
                                        fromDate: nextDay,
                                        autoFilledFrom: true,
                                      };
                                    }
                                  }
                                  return next;
                                });
                              };
                              return (
                                <tr key={absIdx} style={{ backgroundColor: pIdx % 2 === 0 ? '#ffffff' : '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                                  <td style={{ padding: '0.4rem 0.45rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 800 }}>{absIdx + 1}</td>
                                  <td style={{ padding: '0.4rem 0.5rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 900, whiteSpace: 'nowrap', color: '#0f172a' }}>
                                    Vol – {String(absIdx + 1).padStart(2, '0')}
                                  </td>
                                  <td style={{ padding: '0.4rem 0.55rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 900, color: '#4c1d95', backgroundColor: '#f3e8ff', whiteSpace: 'nowrap' }}>
                                    {seqRegNo}
                                  </td>
                                  <td style={{ padding: '0.35rem 0.4rem', border: '1px solid #e2e8f0' }}>
                                    <DateDMYInput
                                      value={vRow.fromDate}
                                      autoFilled={Boolean(vRow.autoFilledFrom)}
                                      invalid={Boolean(vRow.fromDate) && !parseDMYDash(vRow.fromDate)}
                                      onChange={(val) => updateVolField('fromDate', val)}
                                    />
                                  </td>
                                  <td style={{ padding: '0.35rem 0.4rem', border: '1px solid #e2e8f0' }}>
                                    <DateDMYInput
                                      value={vRow.toDate}
                                      invalid={(toDateRequired && !vRow.toDate) || (Boolean(vRow.toDate) && !parseDMYDash(vRow.toDate))}
                                      onChange={(val) => updateVolField('toDate', val)}
                                    />
                                  </td>
                                  <td style={{ padding: '0.35rem 0.4rem', border: '1px solid #e2e8f0' }}>
                                    <input
                                      type="text"
                                      value={vRow.totalPages}
                                      onChange={(e) => updateVolField('totalPages', e.target.value.replace(/\D/g, ''))}
                                      style={{ ...fieldStyle, padding: '0.28rem 0.4rem', fontSize: '0.78rem', textAlign: 'center', fontWeight: 800, width: '68px' }}
                                    />
                                  </td>
                                  <td style={{ padding: '0.35rem 0.4rem', border: '1px solid #e2e8f0' }}>
                                    <select
                                      value={vRow.bookSize}
                                      onChange={(e) => updateVolField('bookSize', e.target.value)}
                                      style={{ ...fieldStyle, padding: '0.28rem 0.35rem', fontSize: '0.76rem', minWidth: '105px' }}
                                    >
                                      {SIZE_OPTIONS.map((sz) => <option key={sz} value={sz}>{sz}</option>)}
                                    </select>
                                  </td>
                                  <td style={{ padding: '0.35rem 0.45rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap' }}>
                                    <div style={{ display: 'inline-flex', gap: '0.45rem', alignItems: 'center' }}>
                                      {RECORD_TYPES.map((rt) => (
                                        <label key={rt} style={{ display: 'inline-flex', alignItems: 'center', gap: '2px', cursor: 'pointer', fontSize: '0.73rem', fontWeight: 700 }}>
                                          <input
                                            type="radio"
                                            name={`vol_rt_${absIdx}`}
                                            checked={vRow.recordType === rt}
                                            onChange={() => updateVolField('recordType', rt)}
                                          />
                                          <span>{rt}</span>
                                        </label>
                                      ))}
                                    </div>
                                  </td>
                                  <td style={{ padding: '0.35rem 0.4rem', border: '1px solid #e2e8f0' }}>
                                    <select
                                      value={vRow.retentionPeriod}
                                      onChange={(e) => updateVolField('retentionPeriod', e.target.value)}
                                      style={{ ...fieldStyle, padding: '0.28rem 0.35rem', fontSize: '0.76rem', minWidth: '82px' }}
                                    >
                                      {RETENTION_OPTIONS.map((opt) => <option key={opt} value={opt}>{opt}</option>)}
                                    </select>
                                  </td>
                                  <td style={{ padding: '0.35rem 0.45rem', border: '1px solid #e2e8f0', textAlign: 'center', whiteSpace: 'nowrap' }}>
                                    <span style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '3px',
                                      padding: '2px 8px',
                                      borderRadius: '999px',
                                      fontWeight: 900,
                                      fontSize: '0.72rem',
                                      backgroundColor: isReady ? '#dcfce7' : '#fef3c7',
                                      color: isReady ? '#15803d' : '#b45309',
                                      border: `1px solid ${isReady ? '#86efac' : '#fcd34d'}`,
                                    }}>
                                      {isReady ? '✓ Ready' : 'Pending'}
                                    </span>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      {/* Volume Table Pagination */}
                      <div style={{ padding: '0.55rem 0.85rem', borderTop: '1px solid #e2e8f0', backgroundColor: '#f8fafc', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', fontSize: '0.78rem', fontWeight: 700, color: '#334155' }}>
                        <span>
                          Showing {startIdx + 1} – {Math.min(startIdx + VOL_PAGE_SIZE, volumeRows.length)} of {volumeRows.length} Volumes
                        </span>
                        {totalVolPages > 1 && (
                          <div style={{ display: 'flex', gap: '0.25rem', alignItems: 'center' }}>
                            <button type="button" disabled={safeVolPage === 1} onClick={() => setVolumePage(1)} style={{ padding: '0.22rem 0.5rem', borderRadius: '4px', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', cursor: safeVolPage === 1 ? 'not-allowed' : 'pointer', fontWeight: 800 }}>«</button>
                            <button type="button" disabled={safeVolPage === 1} onClick={() => setVolumePage((p) => Math.max(1, p - 1))} style={{ padding: '0.22rem 0.5rem', borderRadius: '4px', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', cursor: safeVolPage === 1 ? 'not-allowed' : 'pointer', fontWeight: 800 }}>‹</button>
                            {Array.from({ length: totalVolPages }, (_, i) => i + 1).slice(Math.max(0, safeVolPage - 3), safeVolPage + 2).map((p) => (
                              <button
                                key={p}
                                type="button"
                                onClick={() => setVolumePage(p)}
                                style={{
                                  padding: '0.22rem 0.6rem',
                                  borderRadius: '4px',
                                  border: '1px solid #cbd5e1',
                                  backgroundColor: safeVolPage === p ? '#1e3a8a' : '#ffffff',
                                  color: safeVolPage === p ? '#ffffff' : '#0f172a',
                                  cursor: 'pointer',
                                  fontWeight: 900,
                                }}
                              >
                                {p}
                              </button>
                            ))}
                            <button type="button" disabled={safeVolPage === totalVolPages} onClick={() => setVolumePage((p) => Math.min(totalVolPages, p + 1))} style={{ padding: '0.22rem 0.5rem', borderRadius: '4px', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', cursor: safeVolPage === totalVolPages ? 'not-allowed' : 'pointer', fontWeight: 800 }}>›</button>
                            <button type="button" disabled={safeVolPage === totalVolPages} onClick={() => setVolumePage(totalVolPages)} style={{ padding: '0.22rem 0.5rem', borderRadius: '4px', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', cursor: safeVolPage === totalVolPages ? 'not-allowed' : 'pointer', fontWeight: 800 }}>»</button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {/* Action Buttons: Save | Reset | Cancel */}
                <div style={{ display: 'flex', justifyContent: 'center', gap: '1rem', paddingTop: '0.3rem', flexWrap: 'wrap' }}>
                  <button
                    type="submit"
                    disabled={saving}
                    style={{ minWidth: '165px', backgroundColor: '#15803d', color: '#ffffff', border: 'none', borderRadius: '9px', padding: '0.7rem 2rem', fontWeight: 900, fontSize: '0.98rem', cursor: saving ? 'wait' : 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '8px', boxShadow: '0 4px 12px rgba(21,128,61,0.3)' }}
                  >
                    <Save size={18} /> {saving ? 'Saving...' : 'Save'}
                  </button>
                  <button
                    type="button"
                    onClick={handleRevertForm}
                    style={{ minWidth: '150px', backgroundColor: '#ffffff', color: '#1e40af', border: '2px solid #93c5fd', borderRadius: '9px', padding: '0.68rem 1.8rem', fontWeight: 900, fontSize: '0.98rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
                  >
                    <RotateCcw size={17} /> Reset
                  </button>
                  <button
                    type="button"
                    onClick={handleRevertForm}
                    style={{ minWidth: '150px', backgroundColor: '#ffffff', color: '#dc2626', border: '2px solid #fca5a5', borderRadius: '9px', padding: '0.68rem 1.8rem', fontWeight: 900, fontSize: '0.98rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
                  >
                    <X size={17} /> Cancel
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
                    ['Completed Date', formatDateDMY(selectedViewRecord.completedDate)],
                    ['Remarks', selectedViewRecord.remarks || '—']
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

                {/* Summary Status Strip (In Use / Completed Pending / Overdue > 30 Days) */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '0.65rem' }}>
                  <div style={{ backgroundColor: '#f0fdf4', border: '1.5px solid #86efac', borderRadius: '9px', padding: '0.55rem 0.85rem' }}>
                    <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#166534' }}>In Use (Active)</div>
                    <div style={{ fontSize: '1.25rem', fontWeight: 900, color: '#15803d' }}>
                      {activeInventoryRecords.filter((r) => !isRemovedFromInventory(r) && String(r.recordType || '').toLowerCase() !== 'completed').length}
                    </div>
                  </div>
                  <div style={{ backgroundColor: '#eff6ff', border: '1.5px solid #93c5fd', borderRadius: '9px', padding: '0.55rem 0.85rem' }}>
                    <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#1e40af' }}>Completed (Pending Record Room)</div>
                    <div style={{ fontSize: '1.25rem', fontWeight: 900, color: '#1d4ed8' }}>
                      {activeInventoryRecords.filter((r) => !isRemovedFromInventory(r) && String(r.recordType || '').toLowerCase() === 'completed' && !isOverdue30Days(r)).length}
                    </div>
                  </div>
                  <div style={{ backgroundColor: '#fef08a', border: '1.5px solid #eab308', borderRadius: '9px', padding: '0.55rem 0.85rem' }}>
                    <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#991b1b' }}>⚠️ Overdue (&gt; 30 Days)</div>
                    <div style={{ fontSize: '1.25rem', fontWeight: 900, color: '#dc2626' }}>
                      {activeInventoryRecords.filter((r) => isOverdue30Days(r)).length}
                    </div>
                  </div>
                  <div style={{ backgroundColor: '#f5f3ff', border: '1.5px solid #c4b5fd', borderRadius: '9px', padding: '0.5rem 0.75rem', fontSize: '0.72rem', fontWeight: 700, color: '#4c1d95' }}>
                    • Completed registers must be submitted to Record Room within 30 days.<br />
                    • Overdue (&gt; 30 days) highlighted in <strong>Yellow with Red Text</strong>.
                  </div>
                </div>

                {/* Results Table (View Only + Click Register Number to View Full Details) */}
                <div style={{ backgroundColor: '#ffffff', borderRadius: '12px', border: '2px solid #93c5fd', padding: '0.9rem', boxShadow: '0 4px 12px rgba(15,23,42,0.08)' }}>
                  {render17ColTable(filteredSearchRecords, searchTableScrollRef, true, true)}
                </div>
              </div>
            )
          )}

          {/* TAB 3: REPORTS */}
          {activeTab === 'REPORTS' && (
            <div style={{ backgroundColor: '#ffffff', borderRadius: '12px', border: '2px solid #93c5fd', padding: '1rem', boxShadow: '0 4px 12px rgba(15,23,42,0.08)', display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
              <div style={{ fontWeight: 900, fontSize: '1.05rem', color: '#1e3a8a', display: 'flex', alignItems: 'center', gap: '7px' }}>
                <BarChart3 size={18} /> Register Inventory – Complete Reports
              </div>
              {render17ColTable(activeInventoryRecords, reportTableScrollRef, false, true)}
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
                {savedModal.count > 1
                  ? `All ${savedModal.count} volume registers have been saved with sequential Register Numbers.`
                  : 'The Register details have been saved.'}
              </div>
              {(savedModal.registerRange || savedModal.registerNo) && (
                <div style={{ width: '100%', backgroundColor: '#fef9c3', border: '1.5px solid #eab308', borderRadius: '8px', padding: '0.45rem 0.9rem', fontSize: '0.95rem', fontWeight: 900, color: '#0f172a' }}>
                  Register Number{savedModal.count > 1 ? 's' : ''} : <span style={{ color: '#1d4ed8' }}>{savedModal.registerRange || savedModal.registerNo}</span>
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
      {/* HANDOVER / TRANSFER MODAL */}
      {handoverModal.open && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.58)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <form onSubmit={handleSaveHandover} style={{ backgroundColor: '#ffffff', borderRadius: '14px', border: '2px solid #2563eb', maxWidth: '460px', width: '100%', padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.8rem', boxShadow: '0 20px 50px rgba(0,0,0,0.35)' }}>
            <div style={{ fontWeight: 900, fontSize: '1.05rem', color: '#1e3a8a' }}>
              Handover / Transfer Register ({maintainedRecord?.autoNo})
            </div>
            <div>
              <label style={{ fontSize: '0.78rem', fontWeight: 800 }}>To Employee *</label>
              <input type="text" required value={handoverModal.toEmployee} onChange={(e) => setHandoverModal((p) => ({ ...p, toEmployee: e.target.value }))} placeholder="Enter New Employee Name" style={fieldStyle} />
            </div>
            <div>
              <label style={{ fontSize: '0.78rem', fontWeight: 800 }}>To Designation</label>
              <input type="text" value={handoverModal.toDesignation} onChange={(e) => setHandoverModal((p) => ({ ...p, toDesignation: e.target.value }))} placeholder="Enter Designation" style={fieldStyle} />
            </div>
            <div>
              <label style={{ fontSize: '0.78rem', fontWeight: 800 }}>Handover Date (DD-MM-YYYY) *</label>
              <DateDMYInput value={handoverModal.handoverDate} onChange={(val) => setHandoverModal((p) => ({ ...p, handoverDate: val }))} />
            </div>
            <div>
              <label style={{ fontSize: '0.78rem', fontWeight: 800 }}>Remarks</label>
              <input type="text" value={handoverModal.remarks} onChange={(e) => setHandoverModal((p) => ({ ...p, remarks: e.target.value }))} placeholder="e.g. Transfer (Relieved)" style={fieldStyle} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
              <button type="button" onClick={() => setHandoverModal((p) => ({ ...p, open: false }))} style={{ padding: '0.5rem 1rem', borderRadius: '7px', border: '1px solid #cbd5e1', backgroundColor: '#f1f5f9', fontWeight: 800, cursor: 'pointer' }}>Cancel</button>
              <button type="submit" disabled={updatingExisting} style={{ padding: '0.5rem 1.2rem', borderRadius: '7px', border: 'none', backgroundColor: '#15803d', color: '#ffffff', fontWeight: 800, cursor: 'pointer' }}>
                {updatingExisting ? 'Saving...' : 'Save Handover'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* EDIT / COMPLETED REGISTER MODAL */}
      {editCompletedModal.open && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.58)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <form onSubmit={handleSaveCompletedEdit} style={{ backgroundColor: '#ffffff', borderRadius: '14px', border: '2px solid #dc2626', maxWidth: '460px', width: '100%', padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.8rem', boxShadow: '0 20px 50px rgba(0,0,0,0.35)' }}>
            <div style={{ fontWeight: 900, fontSize: '1.05rem', color: '#1e3a8a' }}>
              Edit / Complete Register ({maintainedRecord?.autoNo})
            </div>
            <div>
              <label style={{ fontSize: '0.78rem', fontWeight: 800 }}>Status *</label>
              <select value={editCompletedModal.recordType} onChange={(e) => setEditCompletedModal((p) => ({ ...p, recordType: e.target.value }))} style={fieldStyle}>
                <option value="In Use">In Use (Active)</option>
                <option value="Completed">Completed (Pending for Record Room)</option>
              </select>
            </div>
            <div>
              <label style={{ fontSize: '0.78rem', fontWeight: 800 }}>To Date (DD-MM-YYYY) *</label>
              <DateDMYInput value={editCompletedModal.toDate} onChange={(val) => setEditCompletedModal((p) => ({ ...p, toDate: val }))} />
            </div>
            <div>
              <label style={{ fontSize: '0.78rem', fontWeight: 800 }}>Completed Date (DD-MM-YYYY) *</label>
              <DateDMYInput value={editCompletedModal.completedDate} onChange={(val) => setEditCompletedModal((p) => ({ ...p, completedDate: val }))} />
            </div>
            <div>
              <label style={{ fontSize: '0.78rem', fontWeight: 800 }}>Remarks</label>
              <input type="text" value={editCompletedModal.remarks} onChange={(e) => setEditCompletedModal((p) => ({ ...p, remarks: e.target.value }))} placeholder="Enter Remarks" style={fieldStyle} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
              <button type="button" onClick={() => setEditCompletedModal((p) => ({ ...p, open: false }))} style={{ padding: '0.5rem 1rem', borderRadius: '7px', border: '1px solid #cbd5e1', backgroundColor: '#f1f5f9', fontWeight: 800, cursor: 'pointer' }}>Cancel</button>
              <button type="submit" disabled={updatingExisting} style={{ padding: '0.5rem 1.2rem', borderRadius: '7px', border: 'none', backgroundColor: '#15803d', color: '#ffffff', fontWeight: 800, cursor: 'pointer' }}>
                {updatingExisting ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default RegisterInventoryInputPage;

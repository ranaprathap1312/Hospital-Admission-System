import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useSearchParams, useParams } from 'react-router-dom';
import {
  FileEdit, BarChart3, Database, BookOpen, User, Briefcase,
  Building2, BedDouble, Save, RotateCcw, CheckCircle, AlertTriangle,
  Copy, QrCode, FileDown, FileSpreadsheet, Search, ExternalLink, RefreshCw,
  Smartphone, Monitor, Lock, Unlock, Calendar, Keyboard, Plus, Eye, X
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import tnLogo from '../../asserts/tn_logo.jpg';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'https://api.ghvdm.org';

const DEPARTMENTS_LIST = [
  'M1 Ward',
  'M2 Ward',
  'F1 Ward',
  'F2 Ward',
  'Labour Ward',
  'PS Ward',
  'Children Ward',
  'Eye Ward',
  'HD Unit',
  'Maternity Ward',
  'Administration',
  'Accounts',
  'Accounts / Billing',
  'Stores',
  'Stores / Central Store',
  'CMCHIS',
  'Laboratory',
  'Pharmacy',
  'Nursing',
  'Medical Records (MRD)',
  'Casualty / Emergency',
  'Operation Theatre (OT)',
  'Radiology / X-Ray',
  'Blood Bank',
  'OPD / IPD',
  'Dental',
  'Ophthalmology',
  'Physiotherapy',
  'Sanitation / Housekeeping',
  'Dietary / Kitchen'
];

const WARDS_LIST = [
  'M1 Ward',
  'M2 Ward',
  'F1 Ward',
  'F2 Ward',
  'Labour Ward',
  'PS Ward',
  'Children Ward',
  'Eye Ward',
  'HD Unit',
  'Maternity Ward',
  'Male Medical Ward - 1',
  'Male Medical Ward - 2',
  'Female Medical Ward - 1',
  'Female Medical Ward - 2',
  'Male Surgical Ward',
  'Female Surgical Ward',
  'Maternity / Labour Ward',
  'Post-Natal Ward',
  'Paediatric Ward',
  'SNCU / NICU',
  'ICU / Emergency Ward',
  'Orthopaedic Ward',
  'Isolation / Fever Ward',
  'Dialysis Unit',
  'De-addiction Ward'
];

const DESIGNATIONS_LIST = [
  'Medical Officer',
  'Chief Pharmacist',
  'Pharmacist',
  'Nursing Superintendent',
  'Nursing Officer',
  'Staff Nurse',
  'Test Staff Nurse',
  'Office Superintendent',
  'Junior Administrative Officer (JAO)',
  'Store Keeper',
  'Accountant',
  'Assistant',
  'Junior Assistant',
  'Lab Technician',
  'Radiographer',
  'Record Clerk',
  'Hospital Worker',
  'Other'
];

const LOCAL_MIRROR_KEY = 'ghvdm_rr_register_receiving_entries_v1';

const formatDateDMY = (val) => {
  if (!val) return '—';
  const s = String(val).trim();
  if (!s || s === '—' || s === '-') return '—';
  const iso = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (iso) return `${iso[3].padStart(2, '0')}/${iso[2].padStart(2, '0')}/${iso[1]}`;
  const dmy = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (dmy) return `${dmy[1].padStart(2, '0')}/${dmy[2].padStart(2, '0')}/${dmy[3]}`;
  return s;
};

const trunc10 = (val) => {
  const s = String(val || '').trim();
  if (!s) return '—';
  return s.length > 10 ? `${s.slice(0, 10)}...` : s;
};

const autoFormatDateInput = (raw) => {
  const digits = String(raw || '').replace(/[^0-9]/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}-${digits.slice(2)}`;
  return `${digits.slice(0, 2)}-${digits.slice(2, 4)}-${digits.slice(4)}`;
};

const isoToDMY = (iso) => {
  const m = String(iso || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : '';
};

const dmyToIso = (dmy) => {
  const m = String(dmy || '').trim().match(/^(\d{2})-(\d{2})-(\d{4})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : '';
};

const addOneDayDMY = (dmyStr) => {
  const m = String(dmyStr || '').trim().match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (!m) return '';
  const dt = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  if (isNaN(dt.getTime())) return '';
  dt.setDate(dt.getDate() + 1);
  const dd = String(dt.getDate()).padStart(2, '0');
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const yyyy = dt.getFullYear();
  return `${dd}-${mm}-${yyyy}`;
};

const RegisterInventoryInputPage = () => {
  const [searchParams] = useSearchParams();
  const { deptSlug } = useParams();

  // Only 3 Tabs: INPUT | REPORTS | DB_FILE
  const [activeTab, setActiveTab] = useState('INPUT');

  // Device Entry Mode: 'MOBILE' | 'COMPUTER' (default auto-detects screen width)
  const [entryDeviceMode, setEntryDeviceMode] = useState(() =>
    typeof window !== 'undefined' && window.innerWidth < 820 ? 'MOBILE' : 'COMPUTER'
  );
  const [oneTimeLocked, setOneTimeLocked] = useState(false);

  // Pre-fill from Department / Ward Link or QR Code URL params
  const urlTypeParam = (searchParams.get('type') || '').toUpperCase();
  const urlDeptParam = searchParams.get('dept') || (deptSlug ? decodeURIComponent(deptSlug).replace(/-/g, ' ') : '');

  const [recordType, setRecordType] = useState(urlTypeParam === 'WARD' ? 'WARD' : 'DEPARTMENT');
  const [employeeName, setEmployeeName] = useState('');
  const [designation, setDesignation] = useState('');
  const [departmentOrWard, setDepartmentOrWard] = useState(urlDeptParam || '');
  const [registerName, setRegisterName] = useState('');
  const [referenceNo, setReferenceNo] = useState('');
  const [periodFrom, setPeriodFrom] = useState('');
  const [periodTo, setPeriodTo] = useState('');
  const [bookSize, setBookSize] = useState('A4 Size Book');
  const [totalPages, setTotalPages] = useState('');
  const [inlineSearch, setInlineSearch] = useState('');
  const [computerRows, setComputerRows] = useState([
    { id: 'row_1', fromDate: '', toDate: '', totalPages: '200', bookSize: 'A4 Size Book' }
  ]);
  const [centerSuccessModal, setCenterSuccessModal] = useState(null);
  const [viewingRecordDetail, setViewingRecordDetail] = useState(null);

  const rowFromRefs = useRef({});
  const rowToRefs = useRef({});
  const rowFromPickerRefs = useRef({});
  const rowToPickerRefs = useRef({});

  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState({ type: '', text: '' });
  const [copiedKey, setCopiedKey] = useState('');

  // Report Filters
  const [reportTypeFilter, setReportTypeFilter] = useState('ALL');
  const [reportDeptFilter, setReportDeptFilter] = useState('ALL');
  const [reportSearch, setReportSearch] = useState('');

  // QR / Department Link Generator state
  const [qrLinkType, setQrLinkType] = useState('DEPARTMENT');
  const [qrSelectedDept, setQrSelectedDept] = useState('');

  const showToast = (type, text) => {
    setToast({ type, text });
    setTimeout(() => setToast({ type: '', text: '' }), 4200);
  };

  const fetchMasterRecords = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/record-room-inventory`);
      if (res.ok) {
        const data = await res.json();
        if (data && Array.isArray(data.records)) {
          setRecords(data.records);
          localStorage.setItem(LOCAL_MIRROR_KEY, JSON.stringify(data.records));
          return;
        }
      }
    } catch {
      // Fallback to local mirror if offline
    } finally {
      setLoading(false);
    }
    try {
      const local = JSON.parse(localStorage.getItem(LOCAL_MIRROR_KEY) || '[]');
      if (Array.isArray(local)) setRecords(local);
    } catch {}
  };

  useEffect(() => {
    fetchMasterRecords();
  }, []);

  // Sync URL params if changed
  useEffect(() => {
    if (urlTypeParam === 'WARD') setRecordType('WARD');
    else if (urlTypeParam === 'DEPARTMENT') setRecordType('DEPARTMENT');
    if (urlDeptParam) setDepartmentOrWard(urlDeptParam);
  }, [urlTypeParam, urlDeptParam]);

  const currentDropdownOptions = recordType === 'WARD' ? WARDS_LIST : DEPARTMENTS_LIST;

  const baseOrigin = typeof window !== 'undefined' && window.location.origin.includes('ghvdm.org')
    ? 'https://www.ghvdm.org'
    : (typeof window !== 'undefined' ? window.location.origin : 'https://www.ghvdm.org');

  const activeQrUrl = useMemo(() => {
    if (qrSelectedDept) {
      return `${baseOrigin}/register-input?type=${qrLinkType}&dept=${encodeURIComponent(qrSelectedDept)}`;
    }
    return `${baseOrigin}/register-input`;
  }, [baseOrigin, qrLinkType, qrSelectedDept]);

  const qrImageSrc = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&margin=6&data=${encodeURIComponent(activeQrUrl)}`;

  const handleCopyLink = (text, key) => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 2000);
  };

  const handleClear = () => {
    if (!oneTimeLocked) {
      setEmployeeName('');
      setDesignation('');
      if (!urlDeptParam) setDepartmentOrWard('');
    }
    setRegisterName('');
    setReferenceNo('');
    setPeriodFrom('');
    setPeriodTo('');
    setComputerRows([{ id: `row_${Date.now()}`, fromDate: '', toDate: '', totalPages: '200', bookSize: 'A4 Size Book' }]);
    setTotalPages('');
  };

  const updateComputerRow = (idx, field, value) => {
    setComputerRows((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, [field]: value } : row))
    );
  };

  const handleAddComputerRow = () => {
    const lastRow = computerRows[computerRows.length - 1];
    const nextFrom = lastRow ? addOneDayDMY(lastRow.toDate) : '';
    const newId = `row_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const newRow = {
      id: newId,
      fromDate: nextFrom || '',
      toDate: '',
      totalPages: lastRow?.totalPages || '200',
      bookSize: lastRow?.bookSize || 'A4 Size Book'
    };
    setComputerRows((prev) => [...prev, newRow]);
    setTimeout(() => {
      if (nextFrom) rowToRefs.current[newId]?.focus();
      else rowFromRefs.current[newId]?.focus();
    }, 30);
  };

  // Enter on Field 7 (To Date) of a row -> auto-adds next row with From Date = To Date + 1 Day, copies Total Pages & Size from above row, and focuses next To Date!
  const handleComputerRowToDateEnter = (idx) => {
    const row = computerRows[idx];
    if (!row) return;
    const f = String(row.fromDate || '').trim();
    const t = String(row.toDate || '').trim();
    const dmyRegex = /^\d{2}-\d{2}-\d{4}$/;
    if (!dmyRegex.test(f)) {
      showToast('error', `Row ${idx + 1}: From Date-ஐ DD-MM-YYYY வடிவில் உள்ளிடவும்.`);
      rowFromRefs.current[row.id]?.focus();
      return;
    }
    if (!dmyRegex.test(t)) {
      showToast('error', `Row ${idx + 1}: To Date-ஐ DD-MM-YYYY வடிவில் உள்ளிடவும்.`);
      rowToRefs.current[row.id]?.focus();
      return;
    }
    const nextFrom = addOneDayDMY(t);
    if (idx < computerRows.length - 1) {
      const nextRow = computerRows[idx + 1];
      if (!nextRow.fromDate && nextFrom) {
        updateComputerRow(idx + 1, 'fromDate', nextFrom);
      }
      setTimeout(() => {
        if (nextFrom || nextRow.fromDate) rowToRefs.current[nextRow.id]?.focus();
        else rowFromRefs.current[nextRow.id]?.focus();
      }, 20);
      return;
    }

    const newId = `row_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const newRow = {
      id: newId,
      fromDate: nextFrom || '',
      toDate: '',
      totalPages: row.totalPages || '200',
      bookSize: row.bookSize || 'A4 Size Book'
    };
    setComputerRows((prev) => [...prev, newRow]);
    setTimeout(() => {
      if (nextFrom) rowToRefs.current[newId]?.focus();
      else rowFromRefs.current[newId]?.focus();
    }, 30);
  };

  const handleSave = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!employeeName.trim()) {
      showToast('error', 'பணியாளர் பெயர் (Employee Name) உள்ளிடவும்.');
      return;
    }
    if (!designation.trim()) {
      showToast('error', 'பதவி (Designation) தேர்ந்தெடுக்கவும்.');
      return;
    }
    if (!departmentOrWard.trim()) {
      showToast('error', 'பிரிவு / வார்டு (Department / Ward) தேர்ந்தெடுக்கவும்.');
      return;
    }
    if (!registerName.trim()) {
      showToast('error', 'பதிவேட்டின் பெயர் (Register Name) உள்ளிடவும்.');
      return;
    }

    const dmyRegex = /^\d{2}-\d{2}-\d{4}$/;
    let entriesToSave = [];

    if (entryDeviceMode === 'COMPUTER') {
      const validRows = computerRows.filter(
        (r) => String(r.fromDate || '').trim() || String(r.toDate || '').trim()
      );
      if (validRows.length === 0) {
        showToast('error', 'குறைந்தபட்சம் ஒரு From Date & To Date (DD-MM-YYYY) வரிசையாவது உள்ளிடவும்.');
        return;
      }
      for (let i = 0; i < validRows.length; i++) {
        const r = validRows[i];
        const tp = parseInt(String(r.totalPages || '').trim(), 10);
        if (!/^\d+$/.test(String(r.totalPages || '').trim()) || isNaN(tp) || tp < 1) {
          showToast('error', `Row ${i + 1}: Total Pages குறைந்தபட்சம் 1 முழு எண்ணாக உள்ளிடவும்.`);
          return;
        }
        if (String(r.fromDate || '').trim() && !dmyRegex.test(String(r.fromDate).trim())) {
          showToast('error', `Row ${i + 1}: From Date DD-MM-YYYY வடிவில் இருக்க வேண்டும்.`);
          return;
        }
        if (String(r.toDate || '').trim() && !dmyRegex.test(String(r.toDate).trim())) {
          showToast('error', `Row ${i + 1}: To Date DD-MM-YYYY வடிவில் இருக்க வேண்டும்.`);
          return;
        }
        entriesToSave.push({
          fromDate: String(r.fromDate || '').trim(),
          toDate: String(r.toDate || '').trim(),
          totalPages: tp,
          bookSize: r.bookSize || 'A4 Size Book'
        });
      }
    } else {
      const parsedPages = parseInt(String(totalPages || '').trim(), 10);
      if (!/^\d+$/.test(String(totalPages || '').trim()) || isNaN(parsedPages) || parsedPages < 1) {
        showToast('error', 'பதிவேட்டின் மொத்த பக்கங்கள் (Total Pages) குறைந்தபட்சம் 1 முழு எண்ணாக உள்ளிடவும்.');
        return;
      }
      entriesToSave.push({ fromDate: '', toDate: '', totalPages: parsedPages, bookSize: 'A4 Size Book' });
    }

    setSaving(true);
    try {
      const newlySaved = [];
      for (let i = 0; i < entriesToSave.length; i++) {
        const pair = entriesToSave[i];
        const customRef = referenceNo.trim()
          ? (entriesToSave.length > 1 ? `${referenceNo.trim()}-${i + 1}` : referenceNo.trim())
          : '';
        const autoSeqNo = `REG-${String(records.length + i + 1).padStart(6, '0')}`;
        const payload = {
          refNo: customRef,
          recordType,
          employeeName: employeeName.trim(),
          submittedBy: employeeName.trim(),
          designation: designation.trim(),
          departmentOrWard: departmentOrWard.trim(),
          department: departmentOrWard.trim(),
          registerName: registerName.trim(),
          totalPages: pair.totalPages,
          bookSize: pair.bookSize || 'A4 Size Book',
          autoNo: autoSeqNo,
          lockStatus: 'Unlocked',
          periodFrom: pair.fromDate || '',
          periodTo: pair.toDate || '',
          receivedDate: new Date().toISOString().slice(0, 10),
          retentionPeriod: '5 Years',
          source: entryDeviceMode === 'COMPUTER' ? 'REGISTER_INPUT_COMPUTER' : 'REGISTER_INPUT'
        };

        const res = await fetch(`${API_BASE_URL}/api/record-room-inventory`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          showToast('error', errData.error || 'Master Database-ல் சேமிப்பதில் பிழை ஏற்பட்டது. மீண்டும் முயற்சிக்கவும்.');
          return;
        }
        const data = await res.json();
        const savedRec = data.record || {
          id: Date.now() + i,
          refNo: customRef || `RR/${new Date().getFullYear()}/${String(records.length + i + 1).padStart(4, '0')}`,
          ...payload
        };
        newlySaved.push(savedRec);
      }

      const updated = [...records, ...newlySaved];
      setRecords(updated);
      localStorage.setItem(LOCAL_MIRROR_KEY, JSON.stringify(updated));

      // Show single centered Success Message Box
      setCenterSuccessModal({
        count: newlySaved.length,
        registerName: registerName.trim(),
        employeeName: employeeName.trim(),
        totalPages: entriesToSave.reduce((sum, x) => sum + (Number(x.totalPages) || 0), 0),
        refs: newlySaved.map((x) => x.refNo).filter(Boolean)
      });

      if (entryDeviceMode === 'COMPUTER') {
        const lastSaved = entriesToSave[entriesToSave.length - 1];
        const nextFromAfterSave = addOneDayDMY(lastSaved?.toDate || '');
        setComputerRows([
          {
            id: `row_${Date.now()}`,
            fromDate: nextFromAfterSave || '',
            toDate: '',
            totalPages: String(lastSaved?.totalPages || '200'),
            bookSize: lastSaved?.bookSize || 'A4 Size Book'
          }
        ]);
        setReferenceNo('');
        if (!oneTimeLocked) {
          setRegisterName('');
        }
      } else {
        handleClear();
      }
    } catch {
      showToast('error', 'இணைய இணைப்பைச் சரிபார்த்து மீண்டும் முயற்சிக்கவும்.');
    } finally {
      setSaving(false);
    }
  };

  // Inline List / Report Filter (Below Input Form)
  const filteredInlineRecords = useMemo(() => {
    const q = inlineSearch.trim().toLowerCase();
    if (!q) return records;
    return records.filter((r) => {
      const hay = `${r.refNo} ${r.employeeName || r.submittedBy} ${r.designation} ${r.departmentOrWard || r.department} ${r.registerName} ${r.totalPages || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [records, inlineSearch]);

  // Filtered Reports
  const filteredReports = useMemo(() => {
    return records.filter((r) => {
      if (reportTypeFilter !== 'ALL' && (r.recordType || 'DEPARTMENT') !== reportTypeFilter) return false;
      if (reportDeptFilter !== 'ALL' && (r.departmentOrWard || r.department) !== reportDeptFilter) return false;
      if (reportSearch.trim()) {
        const q = reportSearch.trim().toLowerCase();
        const hay = `${r.refNo} ${r.employeeName || r.submittedBy} ${r.designation} ${r.departmentOrWard || r.department} ${r.registerName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [records, reportTypeFilter, reportDeptFilter, reportSearch]);

  const distinctSavedDepts = useMemo(() => {
    return Array.from(new Set(records.map((r) => r.departmentOrWard || r.department).filter(Boolean))).sort();
  }, [records]);

  // Exports — Exact 17-Column Order (Sl. No. through Received Date)
  const buildFull17ExportRows = (list) =>
    list.map((r, i) => ({
      'Sl. No.': i + 1,
      'Ref. No.': r.refNo || '',
      'Type': r.recordType === 'WARD' ? 'Ward-wise' : 'Department-wise',
      'Department / Ward': r.departmentOrWard || r.department || '',
      'Register Name': r.registerName || '',
      'From Date': formatDateDMY(r.periodFrom),
      'To Date': formatDateDMY(r.periodTo),
      'Total Pages': Number(r.totalPages) || 0,
      'Size': r.bookSize || 'A4 Size Book',
      'Register Maintained Allowed (Auto) No.': r.autoNo || `REG-${String(i + 1).padStart(6, '0')}`,
      'Employee Name': r.employeeName || r.submittedBy || '',
      'Designation': r.designation || '',
      'Register Maintained Allowed Date': formatDateDMY(r.maintainedAllowedDate || r.receivedDate || r.createdAt),
      'Rack No.': r.rackNo || '',
      'Shelf No.': r.shelfNo || '',
      'Retention Period (Years)': r.retentionPeriod || '5 Years',
      'Received Date': formatDateDMY(r.receivedDate || r.createdAt)
    }));

  const handleDownloadExcel = (sourceList = null) => {
    const list = Array.isArray(sourceList) ? sourceList : filteredReports;
    if (list.length === 0) {
      showToast('error', 'பதிவிறக்கம் செய்ய எந்தப் பதிவும் இல்லை.');
      return;
    }
    const rows = buildFull17ExportRows(list);
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Register_Inventory');
    XLSX.writeFile(wb, `GHVDM_Register_Inventory_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const handleDownloadPDF = (sourceList = null) => {
    const list = Array.isArray(sourceList) ? sourceList : filteredReports;
    if (list.length === 0) {
      showToast('error', 'பதிவிறக்கம் செய்ய எந்தப் பதிவும் இல்லை.');
      return;
    }
    const doc = new jsPDF('l', 'mm', 'a4');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text('GOVERNMENT HOSPITAL, VIRUDHACHALAM', 148.5, 12, { align: 'center' });
    doc.setFontSize(11);
    doc.text('Register Inventory - Master Database Report (17-Column Format)', 148.5, 18, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(`Generated Date: ${formatDateDMY(new Date().toISOString().slice(0, 10))} | Total Entries: ${list.length}`, 148.5, 23, { align: 'center' });

    const rows = buildFull17ExportRows(list);
    autoTable(doc, {
      startY: 26,
      showHead: 'everyPage',
      head: [[
        'Sl. No.', 'Ref. No.', 'Type', 'Department / Ward', 'Register Name',
        'From Date', 'To Date', 'Total Pages', 'Size', 'Register Maintained Allowed (Auto) No.',
        'Employee Name', 'Designation', 'Register Maintained Allowed Date',
        'Rack No.', 'Shelf No.', 'Retention Period (Years)', 'Received Date'
      ]],
      body: rows.map((r) => [
        r['Sl. No.'], r['Ref. No.'], r['Type'], r['Department / Ward'], r['Register Name'],
        r['From Date'], r['To Date'], r['Total Pages'], r['Size'], r['Register Maintained Allowed (Auto) No.'],
        r['Employee Name'], r['Designation'], r['Register Maintained Allowed Date'],
        r['Rack No.'], r['Shelf No.'], r['Retention Period (Years)'], r['Received Date']
      ]),
      styles: { fontSize: 5.8, cellPadding: 1.2, textColor: [0, 0, 0] },
      headStyles: { fillColor: [11, 28, 54], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 5.8 }
    });
    doc.save(`GHVDM_Register_Inventory_${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  const handleDownloadSqlBackup = () => {
    window.open(`${API_BASE_URL}/api/record-room-inventory?format=sql`, '_blank');
  };

  const handleDownloadJsonBackup = () => {
    const normalized17 = records.map((r, i) => ({
      id: r.id,
      slNo: i + 1,
      refNo: r.refNo || '',
      recordType: r.recordType || 'DEPARTMENT',
      departmentOrWard: r.departmentOrWard || r.department || '',
      department: r.departmentOrWard || r.department || '',
      registerName: r.registerName || '',
      periodFrom: r.periodFrom || '',
      periodTo: r.periodTo || '',
      totalPages: Number(r.totalPages) || 0,
      bookSize: r.bookSize || 'A4 Size Book',
      autoNo: r.autoNo || `REG-${String(i + 1).padStart(6, '0')}`,
      employeeName: r.employeeName || r.submittedBy || '',
      submittedBy: r.submittedBy || r.employeeName || '',
      designation: r.designation || '',
      maintainedAllowedDate: r.maintainedAllowedDate || r.receivedDate || r.createdAt || '',
      rackNo: r.rackNo || '',
      shelfNo: r.shelfNo || '',
      retentionPeriod: r.retentionPeriod || '5 Years',
      receivedDate: r.receivedDate || '',
      lockStatus: r.lockStatus || 'Unlocked'
    }));
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), total: normalized17.length, records: normalized17, entries: normalized17 }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `GHVDM_Record_Room_Master_DB_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const inputStyle = {
    width: '100%',
    padding: '0.62rem 0.85rem',
    borderRadius: '0.5rem',
    border: '1.5px solid #cbd5e1',
    fontSize: '0.95rem',
    fontWeight: 600,
    color: '#0f172a',
    backgroundColor: '#ffffff',
    boxSizing: 'border-box',
    outline: 'none'
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', backgroundColor: '#f1f5f9', fontFamily: "'Segoe UI', Roboto, Arial, sans-serif" }}>
      {/* TOP HEADER BAR (Matches Screenshot) */}
      <header
        style={{
          background: 'linear-gradient(90deg, #071b44 0%, #0d2b6b 100%)',
          color: '#ffffff',
          padding: '0.7rem 1.35rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '1rem',
          borderBottom: '3px solid #facc15'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.9rem' }}>
          <img
            src={tnLogo}
            alt="TN Govt Emblem"
            style={{ width: '50px', height: '50px', borderRadius: '50%', objectFit: 'cover', border: '2px solid #facc15', backgroundColor: '#ffffff' }}
          />
          <div>
            <h1 style={{ margin: 0, fontSize: '1.45rem', fontWeight: 900, letterSpacing: '0.01em' }}>
              Government Hospital, Virudhachalam
            </h1>
            <div style={{ fontSize: '0.98rem', fontWeight: 700, color: '#e2e8f0' }}>
              அரசு மருத்துவமனை, விருத்தாசலம்
            </div>
          </div>
        </div>

        <div style={{ textAlign: 'center' }}>
          <div style={{ backgroundColor: '#facc15', color: '#0b1c36', fontWeight: 900, fontSize: '1.15rem', padding: '0.32rem 1.25rem', borderRadius: '0.6rem', boxShadow: '0 3px 10px rgba(0,0,0,0.25)' }}>
            Register Inventory – Input
          </div>
          <div style={{ fontSize: '0.86rem', fontWeight: 700, color: '#fef08a', marginTop: '0.2rem' }}>
            பதிவேட்டு விவரப் பதிவு (உள்ளீடு)
          </div>
        </div>
      </header>

      {/* BODY: LEFT SIDEBAR (ONLY 3 ITEMS + QR CARD) + MAIN CONTENT */}
      <div style={{ flex: 1, display: 'flex', flexWrap: 'wrap' }}>
        <aside
          style={{
            width: '245px',
            minWidth: '245px',
            backgroundColor: '#071b44',
            color: '#ffffff',
            padding: '1.1rem 0.85rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.65rem',
            boxSizing: 'border-box'
          }}
        >
          {/* ONLY 3 MENU ITEMS */}
          <button
            type="button"
            onClick={() => setActiveTab('INPUT')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.7rem',
              width: '100%',
              textAlign: 'left',
              padding: '0.8rem 0.9rem',
              borderRadius: '0.65rem',
              border: 'none',
              cursor: 'pointer',
              background: activeTab === 'INPUT' ? 'linear-gradient(90deg, #0284c7 0%, #2563eb 100%)' : 'rgba(255,255,255,0.05)',
              color: '#ffffff',
              fontWeight: 800,
              boxShadow: activeTab === 'INPUT' ? '0 4px 12px rgba(2,132,199,0.4)' : 'none'
            }}
          >
            <FileEdit size={22} style={{ minWidth: '22px' }} />
            <div>
              <div style={{ fontSize: '0.92rem', lineHeight: 1.2 }}>Register Inventory Input</div>
              <div style={{ fontSize: '0.75rem', opacity: 0.9 }}>பதிவேடு விவரப் பதிவு</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => { setActiveTab('REPORTS'); fetchMasterRecords(); }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.7rem',
              width: '100%',
              textAlign: 'left',
              padding: '0.8rem 0.9rem',
              borderRadius: '0.65rem',
              border: 'none',
              cursor: 'pointer',
              background: activeTab === 'REPORTS' ? 'linear-gradient(90deg, #0284c7 0%, #2563eb 100%)' : 'rgba(255,255,255,0.05)',
              color: '#ffffff',
              fontWeight: 800
            }}
          >
            <BarChart3 size={22} style={{ minWidth: '22px' }} />
            <div>
              <div style={{ fontSize: '0.92rem', lineHeight: 1.2 }}>Reports</div>
              <div style={{ fontSize: '0.75rem', opacity: 0.9 }}>அறிக்கைகள் ({records.length})</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('DB_FILE')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.7rem',
              width: '100%',
              textAlign: 'left',
              padding: '0.8rem 0.9rem',
              borderRadius: '0.65rem',
              border: 'none',
              cursor: 'pointer',
              background: activeTab === 'DB_FILE' ? 'linear-gradient(90deg, #0284c7 0%, #2563eb 100%)' : 'rgba(255,255,255,0.05)',
              color: '#ffffff',
              fontWeight: 800
            }}
          >
            <Database size={22} style={{ minWidth: '22px' }} />
            <div>
              <div style={{ fontSize: '0.92rem', lineHeight: 1.2 }}>DB File (Backup)</div>
              <div style={{ fontSize: '0.75rem', opacity: 0.9 }}>தரவுத்தள கோப்பு</div>
            </div>
          </button>

          {/* SCAN & OPEN QR CODE CARD */}
          <div
            style={{
              marginTop: 'auto',
              backgroundColor: '#ffffff',
              borderRadius: '0.85rem',
              padding: '0.9rem 0.75rem',
              textAlign: 'center',
              color: '#0f172a',
              boxShadow: '0 6px 18px rgba(0,0,0,0.25)'
            }}
          >
            <div style={{ fontSize: '1rem', fontWeight: 900, color: '#b91c1c', marginBottom: '0.45rem' }}>
              Scan &amp; Open
            </div>
            <img
              src={qrImageSrc}
              alt="Scan QR Code to open Register Inventory Input"
              style={{ width: '148px', height: '148px', borderRadius: '0.4rem', border: '1px solid #e2e8f0' }}
            />
            <div style={{ fontSize: '0.8rem', fontWeight: 800, color: '#1e293b', marginTop: '0.45rem' }}>
              Or Open Link
            </div>
            <button
              type="button"
              onClick={() => handleCopyLink(activeQrUrl, 'sidebar')}
              style={{
                marginTop: '0.3rem',
                width: '100%',
                padding: '0.35rem 0.5rem',
                borderRadius: '0.4rem',
                border: '1px solid #bfdbfe',
                backgroundColor: '#eff6ff',
                color: '#1d4ed8',
                fontWeight: 800,
                fontSize: '0.76rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.3rem',
                wordBreak: 'break-all'
              }}
              title="Click to copy link"
            >
              <Copy size={12} />
              <span>{copiedKey === 'sidebar' ? 'Copied!' : (qrSelectedDept ? `.../${qrSelectedDept}` : 'ghvdm.org/register-input')}</span>
            </button>
          </div>
        </aside>

        {/* RIGHT MAIN CONTENT */}
        <main style={{ flex: 1, padding: '1.15rem 1.35rem', minWidth: '300px', boxSizing: 'border-box' }}>
          {toast.text && (
            <div
              style={{
                marginBottom: '0.9rem',
                padding: '0.7rem 1rem',
                borderRadius: '0.55rem',
                fontWeight: 800,
                fontSize: '0.9rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                backgroundColor: toast.type === 'success' ? '#dcfce7' : '#fee2e2',
                color: toast.type === 'success' ? '#14532d' : '#991b1b',
                border: `1.5px solid ${toast.type === 'success' ? '#22c55e' : '#ef4444'}`
              }}
            >
              {toast.type === 'success' ? <CheckCircle size={18} /> : <AlertTriangle size={18} />}
              <span>{toast.text}</span>
            </div>
          )}

          {/* TAB 1: REGISTER INVENTORY – INPUT FORM */}
          {activeTab === 'INPUT' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
              <section
                style={{
                  backgroundColor: '#ffffff',
                  borderRadius: '0.95rem',
                  border: '2px solid #93c5fd',
                  overflow: 'hidden',
                  boxShadow: '0 8px 24px rgba(15, 23, 42, 0.08)'
                }}
              >
                <div style={{ padding: '0.85rem 1.2rem', borderBottom: '1.5px solid #e2e8f0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem', background: 'linear-gradient(90deg, #f8fafc 0%, #eff6ff 100%)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                    <div style={{ width: '44px', height: '44px', borderRadius: '0.65rem', backgroundColor: '#1e3a8a', color: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <BookOpen size={23} />
                    </div>
                    <div>
                      <h2 style={{ margin: 0, fontSize: '1.22rem', fontWeight: 900, color: '#071b44' }}>
                        {entryDeviceMode === 'COMPUTER'
                          ? 'Register Inventory – Input Form (Computer Use)'
                          : 'Register Inventory – Input Form (Mobile Use)'}
                      </h2>
                      <div style={{ fontSize: '0.88rem', fontWeight: 800, color: '#1e3a8a' }}>
                        பதிவேட்டு விவரப் பதிவு படிவம்
                      </div>
                    </div>
                  </div>

                  {/* Mobile Use / Computer Use Mode Switcher */}
                  <div style={{ display: 'inline-flex', backgroundColor: '#e2e8f0', padding: '0.22rem', borderRadius: '0.6rem', gap: '0.25rem', border: '1px solid #cbd5e1' }}>
                    <button
                      type="button"
                      onClick={() => setEntryDeviceMode('MOBILE')}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.38rem',
                        padding: '0.42rem 0.85rem',
                        borderRadius: '0.45rem',
                        border: 'none',
                        cursor: 'pointer',
                        fontWeight: 800,
                        fontSize: '0.84rem',
                        backgroundColor: entryDeviceMode === 'MOBILE' ? '#1d4ed8' : 'transparent',
                        color: entryDeviceMode === 'MOBILE' ? '#ffffff' : '#334155',
                        boxShadow: entryDeviceMode === 'MOBILE' ? '0 2px 6px rgba(29, 78, 216, 0.3)' : 'none'
                      }}
                    >
                      <Smartphone size={16} /> Mobile Use
                    </button>
                    <button
                      type="button"
                      onClick={() => setEntryDeviceMode('COMPUTER')}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.38rem',
                        padding: '0.42rem 0.85rem',
                        borderRadius: '0.45rem',
                        border: 'none',
                        cursor: 'pointer',
                        fontWeight: 800,
                        fontSize: '0.84rem',
                        backgroundColor: entryDeviceMode === 'COMPUTER' ? '#0f294a' : 'transparent',
                        color: entryDeviceMode === 'COMPUTER' ? '#ffffff' : '#334155',
                        boxShadow: entryDeviceMode === 'COMPUTER' ? '0 2px 6px rgba(15, 41, 74, 0.3)' : 'none'
                      }}
                    >
                      <Monitor size={16} /> Computer Use
                    </button>
                  </div>
                </div>

                {entryDeviceMode === 'COMPUTER' ? (
                  <div style={{ padding: '1rem 1.15rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                    {/* Row 1: Record Type (List Box) | Department / Ward | Employee Name | Designation */}
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(4, minmax(160px, 1fr))',
                        gap: '0.7rem',
                        alignItems: 'end',
                        backgroundColor: '#f8fafc',
                        border: '1.5px solid #cbd5e1',
                        borderRadius: '0.7rem',
                        padding: '0.65rem 0.8rem'
                      }}
                    >
                      <div>
                        <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 800, color: '#071b44', marginBottom: '0.25rem' }}>
                          Record Type / பதிவு வகை <span style={{ color: '#dc2626' }}>*</span>
                        </label>
                        <select
                          value={recordType}
                          onChange={(e) => { setRecordType(e.target.value); setDepartmentOrWard(''); }}
                          style={{ ...inputStyle, padding: '0.44rem 0.6rem', fontSize: '0.84rem' }}
                        >
                          <option value="DEPARTMENT">Department-wise (பிரிவு வாரியாக)</option>
                          <option value="WARD">Ward-wise (வார்டு வாரியாக)</option>
                        </select>
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 800, color: '#071b44', marginBottom: '0.25rem' }}>
                          Department / Ward <span style={{ color: '#dc2626' }}>*</span>
                        </label>
                        <select
                          value={departmentOrWard}
                          onChange={(e) => setDepartmentOrWard(e.target.value)}
                          style={{ ...inputStyle, padding: '0.44rem 0.6rem', fontSize: '0.84rem' }}
                        >
                          <option value="">Select {recordType === 'WARD' ? 'Ward' : 'Department'}...</option>
                          {currentDropdownOptions.map((opt) => (
                            <option key={opt} value={opt}>{opt}</option>
                          ))}
                          {departmentOrWard && !currentDropdownOptions.includes(departmentOrWard) && (
                            <option value={departmentOrWard}>{departmentOrWard}</option>
                          )}
                        </select>
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 800, color: '#071b44', marginBottom: '0.25rem' }}>
                          Employee Name <span style={{ color: '#dc2626' }}>*</span>
                        </label>
                        <input
                          type="text"
                          value={employeeName}
                          onChange={(e) => setEmployeeName(e.target.value)}
                          placeholder="Employee Name"
                          style={{ ...inputStyle, padding: '0.44rem 0.65rem', fontSize: '0.84rem' }}
                        />
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 800, color: '#071b44', marginBottom: '0.25rem' }}>
                          Designation <span style={{ color: '#dc2626' }}>*</span>
                        </label>
                        <select
                          value={designation}
                          onChange={(e) => setDesignation(e.target.value)}
                          style={{ ...inputStyle, padding: '0.44rem 0.6rem', fontSize: '0.84rem' }}
                        >
                          <option value="">Select Designation...</option>
                          {DESIGNATIONS_LIST.map((d) => (
                            <option key={d} value={d}>{d}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Row 2: Register Name | Reference Number (Disabled — Display Only) */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(240px, 1.5fr) minmax(200px, 1fr)', gap: '0.75rem', alignItems: 'end' }}>
                      <div>
                        <label style={{ display: 'block', fontWeight: 800, fontSize: '0.82rem', color: '#071b44', marginBottom: '0.25rem' }}>
                          Register Name / பதிவேட்டின் பெயர் <span style={{ color: '#dc2626' }}>*</span>
                        </label>
                        <input
                          type="text"
                          value={registerName}
                          onChange={(e) => setRegisterName(e.target.value)}
                          placeholder="Enter Register Name..."
                          style={{ ...inputStyle, padding: '0.48rem 0.7rem', fontSize: '0.88rem' }}
                        />
                      </div>

                      <div>
                        <label style={{ display: 'block', fontWeight: 800, fontSize: '0.82rem', color: '#071b44', marginBottom: '0.25rem' }}>
                          Reference Number / குறிப்பு எண் (Auto — Display Only)
                        </label>
                        <input
                          type="text"
                          disabled
                          readOnly
                          value={`RR/${new Date().getFullYear()}/${String(records.length + 1).padStart(4, '0')}`}
                          style={{ ...inputStyle, padding: '0.48rem 0.7rem', fontSize: '0.88rem', backgroundColor: '#f1f5f9', color: '#475569', cursor: 'not-allowed', fontWeight: 800 }}
                        />
                      </div>
                    </div>

                    {/* Multi-Row Continuous Table: From Date (6) | To Date (7) | Total Pages (auto-copy + editable) | Size | Auto No */}
                    <div style={{ border: '1.5px solid #93c5fd', borderRadius: '0.65rem', overflow: 'hidden' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
                        <thead>
                          <tr style={{ backgroundColor: '#153263', color: '#ffffff' }}>
                            <th style={{ padding: '0.5rem 0.45rem', textAlign: 'center', width: '48px', borderRight: '1px solid rgba(255,255,255,0.2)' }}>#</th>
                            <th style={{ padding: '0.5rem 0.6rem', textAlign: 'left', borderRight: '1px solid rgba(255,255,255,0.2)' }}>
                              <span style={{ backgroundColor: '#2563eb', color: '#ffffff', padding: '0.08rem 0.42rem', borderRadius: '999px', fontSize: '0.72rem', marginRight: '0.35rem' }}>6</span>
                              From Date (dd-mm-yyyy) *
                            </th>
                            <th style={{ padding: '0.5rem 0.6rem', textAlign: 'left', borderRight: '1px solid rgba(255,255,255,0.2)' }}>
                              <span style={{ backgroundColor: '#7c3aed', color: '#ffffff', padding: '0.08rem 0.42rem', borderRadius: '999px', fontSize: '0.72rem', marginRight: '0.35rem' }}>7</span>
                              To Date (dd-mm-yyyy) *
                            </th>
                            <th style={{ padding: '0.5rem 0.6rem', textAlign: 'center', width: '155px', borderRight: '1px solid rgba(255,255,255,0.2)' }}>Total Pages *</th>
                            <th style={{ padding: '0.5rem 0.6rem', textAlign: 'center', width: '175px', borderRight: '1px solid rgba(255,255,255,0.2)' }}>Size</th>
                            <th style={{ padding: '0.5rem 0.6rem', textAlign: 'center', width: '130px' }}>Auto No</th>
                          </tr>
                        </thead>
                        <tbody>
                          {computerRows.map((row, idx) => {
                            const rowAutoNo = `REG-${String(records.length + idx + 1).padStart(6, '0')}`;
                            return (
                              <tr key={row.id} style={{ backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                                <td style={{ padding: '0.4rem', textAlign: 'center', fontWeight: 800, color: '#475569' }}>
                                  {idx + 1}
                                  {computerRows.length > 1 && (
                                    <button
                                      type="button"
                                      onClick={() => setComputerRows((prev) => prev.filter((_, i) => i !== idx))}
                                      style={{ display: 'block', margin: '0.15rem auto 0', border: 'none', background: 'transparent', color: '#dc2626', fontWeight: 900, fontSize: '0.72rem', cursor: 'pointer' }}
                                      title="Remove Row"
                                    >
                                      ✕
                                    </button>
                                  )}
                                </td>
                                <td style={{ padding: '0.4rem 0.5rem' }}>
                                  <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                                    <input
                                      ref={(el) => { rowFromRefs.current[row.id] = el; }}
                                      type="text"
                                      inputMode="numeric"
                                      value={row.fromDate}
                                      onChange={(e) => updateComputerRow(idx, 'fromDate', autoFormatDateInput(e.target.value))}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          e.preventDefault();
                                          rowToRefs.current[row.id]?.focus();
                                          rowToRefs.current[row.id]?.select();
                                        }
                                      }}
                                      placeholder="dd-mm-yyyy"
                                      style={{ ...inputStyle, padding: '0.4rem 2.2rem 0.4rem 0.6rem', backgroundColor: '#fefce8', borderColor: '#2563eb', fontWeight: 900, fontSize: '0.9rem' }}
                                    />
                                    <input
                                      ref={(el) => { rowFromPickerRefs.current[row.id] = el; }}
                                      type="date"
                                      value={dmyToIso(row.fromDate)}
                                      onChange={(e) => {
                                        const dmy = isoToDMY(e.target.value);
                                        if (dmy) {
                                          updateComputerRow(idx, 'fromDate', dmy);
                                          setTimeout(() => rowToRefs.current[row.id]?.focus(), 20);
                                        }
                                      }}
                                      style={{ position: 'absolute', opacity: 0, width: 0, height: 0, pointerEvents: 'none' }}
                                      tabIndex={-1}
                                    />
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const el = rowFromPickerRefs.current[row.id];
                                        if (el?.showPicker) el.showPicker();
                                        else el?.click();
                                      }}
                                      title="Pick From Date (dd-mm-yyyy)"
                                      style={{ position: 'absolute', right: '0.35rem', background: '#dbeafe', border: '1px solid #93c5fd', borderRadius: '0.32rem', padding: '0.2rem 0.28rem', color: '#1d4ed8', cursor: 'pointer', display: 'inline-flex', alignItems: 'center' }}
                                    >
                                      <Calendar size={14} />
                                    </button>
                                  </div>
                                </td>
                                <td style={{ padding: '0.4rem 0.5rem' }}>
                                  <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                                    <input
                                      ref={(el) => { rowToRefs.current[row.id] = el; }}
                                      type="text"
                                      inputMode="numeric"
                                      value={row.toDate}
                                      onChange={(e) => updateComputerRow(idx, 'toDate', autoFormatDateInput(e.target.value))}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          e.preventDefault();
                                          handleComputerRowToDateEnter(idx);
                                        }
                                      }}
                                      placeholder="dd-mm-yyyy (Enter → Next Row)"
                                      style={{ ...inputStyle, padding: '0.4rem 2.2rem 0.4rem 0.6rem', backgroundColor: '#fefce8', borderColor: '#7c3aed', fontWeight: 900, fontSize: '0.9rem' }}
                                    />
                                    <input
                                      ref={(el) => { rowToPickerRefs.current[row.id] = el; }}
                                      type="date"
                                      value={dmyToIso(row.toDate)}
                                      onChange={(e) => {
                                        const dmy = isoToDMY(e.target.value);
                                        if (dmy) {
                                          updateComputerRow(idx, 'toDate', dmy);
                                          setTimeout(() => rowToRefs.current[row.id]?.focus(), 20);
                                        }
                                      }}
                                      style={{ position: 'absolute', opacity: 0, width: 0, height: 0, pointerEvents: 'none' }}
                                      tabIndex={-1}
                                    />
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const el = rowToPickerRefs.current[row.id];
                                        if (el?.showPicker) el.showPicker();
                                        else el?.click();
                                      }}
                                      title="Pick To Date (dd-mm-yyyy)"
                                      style={{ position: 'absolute', right: '0.35rem', background: '#ede9fe', border: '1px solid #c4b5fd', borderRadius: '0.32rem', padding: '0.2rem 0.28rem', color: '#7c3aed', cursor: 'pointer', display: 'inline-flex', alignItems: 'center' }}
                                    >
                                      <Calendar size={14} />
                                    </button>
                                  </div>
                                </td>
                                <td style={{ padding: '0.4rem 0.5rem', backgroundColor: '#eff6ff' }}>
                                  <input
                                    type="number"
                                    min="1"
                                    step="1"
                                    inputMode="numeric"
                                    value={row.totalPages}
                                    onChange={(e) => updateComputerRow(idx, 'totalPages', String(e.target.value || '').replace(/[^0-9]/g, ''))}
                                    onKeyDown={(e) => {
                                      if (['.', ',', '-', '+', 'e', 'E'].includes(e.key)) e.preventDefault();
                                    }}
                                    placeholder="Pages"
                                    style={{ ...inputStyle, padding: '0.4rem 0.55rem', textAlign: 'center', fontWeight: 900, fontSize: '0.9rem', backgroundColor: '#ffffff', borderColor: '#93c5fd' }}
                                  />
                                </td>
                                <td style={{ padding: '0.4rem 0.5rem' }}>
                                  <select
                                    value={row.bookSize}
                                    onChange={(e) => updateComputerRow(idx, 'bookSize', e.target.value)}
                                    style={{ ...inputStyle, padding: '0.4rem 0.45rem', fontSize: '0.82rem' }}
                                  >
                                    <option value="A4 Size Book">A4 Size Book</option>
                                    <option value="A3 Size Book">A3 Size Book</option>
                                    <option value="B6 Size Book (A4/2)">B6 Size Book (A4/2)</option>
                                    <option value="Foolscap / Legal">Foolscap / Legal</option>
                                  </select>
                                </td>
                                <td style={{ padding: '0.4rem 0.5rem', textAlign: 'center' }}>
                                  <span style={{ display: 'inline-block', padding: '0.28rem 0.55rem', borderRadius: '0.38rem', backgroundColor: '#ede9fe', border: '1px solid #c4b5fd', color: '#3730a3', fontWeight: 900, fontSize: '0.8rem', fontFamily: 'monospace', whiteSpace: 'nowrap' }}>
                                    {rowAutoNo}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Add Row Button + Single Final Save Button (Mouse Click Only) */}
                    <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', paddingTop: '0.25rem' }}>
                      <button
                        type="button"
                        onClick={handleAddComputerRow}
                        style={{
                          padding: '0.68rem 1.45rem',
                          borderRadius: '0.6rem',
                          border: '2px solid #2563eb',
                          backgroundColor: '#eff6ff',
                          color: '#1d4ed8',
                          fontWeight: 900,
                          fontSize: '0.96rem',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '0.45rem',
                          cursor: 'pointer'
                        }}
                      >
                        <Plus size={19} /> Add Row
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={handleSave}
                        style={{
                          minWidth: '230px',
                          padding: '0.72rem 2rem',
                          borderRadius: '0.65rem',
                          border: 'none',
                          background: 'linear-gradient(180deg, #16a34a 0%, #15803d 100%)',
                          color: '#ffffff',
                          fontWeight: 900,
                          fontSize: '1.05rem',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '0.6rem',
                          cursor: saving ? 'not-allowed' : 'pointer',
                          boxShadow: '0 4px 14px rgba(21, 128, 61, 0.4)'
                        }}
                      >
                        <Save size={21} /> {saving ? 'சேமிக்கிறது...' : 'Save / பதிவு செய்'}
                      </button>
                    </div>
                  </div>
                ) : (
                <form onSubmit={handleSave} style={{ padding: '1.25rem' }}>
                  {/* Record Type Selector (Department-wise | Ward-wise) */}
                  <div
                    style={{
                      backgroundColor: '#f5f3ff',
                      border: '1.5px solid #ddd6fe',
                      borderRadius: '0.8rem',
                      padding: '0.8rem 1rem',
                      marginBottom: '1.15rem',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '1rem',
                      flexWrap: 'wrap'
                    }}
                  >
                    <div style={{ fontWeight: 900, color: '#071b44', fontSize: '0.95rem', minWidth: '130px' }}>
                      Record Type /<br />பதிவு வகை <span style={{ color: '#dc2626' }}>*</span>
                    </div>

                    <button
                      type="button"
                      onClick={() => { setRecordType('DEPARTMENT'); setDepartmentOrWard(''); }}
                      style={{
                        flex: 1,
                        minWidth: '200px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.75rem',
                        padding: '0.65rem 1rem',
                        borderRadius: '0.7rem',
                        border: recordType === 'DEPARTMENT' ? '2px solid #7c3aed' : '1.5px solid #cbd5e1',
                        backgroundColor: recordType === 'DEPARTMENT' ? '#ede9fe' : '#ffffff',
                        cursor: 'pointer',
                        textAlign: 'left'
                      }}
                    >
                      <span style={{ width: '20px', height: '20px', borderRadius: '50%', border: `2px solid ${recordType === 'DEPARTMENT' ? '#2563eb' : '#64748b'}`, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                        {recordType === 'DEPARTMENT' && <span style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: '#2563eb' }} />}
                      </span>
                      <Building2 size={24} style={{ color: '#6d28d9' }} />
                      <div>
                        <div style={{ fontWeight: 900, fontSize: '0.96rem', color: '#0f172a' }}>Department-wise</div>
                        <div style={{ fontWeight: 700, fontSize: '0.82rem', color: '#4c1d95' }}>பிரிவு வாரியாக</div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => { setRecordType('WARD'); setDepartmentOrWard(''); }}
                      style={{
                        flex: 1,
                        minWidth: '200px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.75rem',
                        padding: '0.65rem 1rem',
                        borderRadius: '0.7rem',
                        border: recordType === 'WARD' ? '2px solid #16a34a' : '1.5px solid #cbd5e1',
                        backgroundColor: recordType === 'WARD' ? '#dcfce7' : '#ffffff',
                        cursor: 'pointer',
                        textAlign: 'left'
                      }}
                    >
                      <span style={{ width: '20px', height: '20px', borderRadius: '50%', border: `2px solid ${recordType === 'WARD' ? '#16a34a' : '#64748b'}`, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                        {recordType === 'WARD' && <span style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: '#16a34a' }} />}
                      </span>
                      <BedDouble size={24} style={{ color: '#15803d' }} />
                      <div>
                        <div style={{ fontWeight: 900, fontSize: '0.96rem', color: '#0f172a' }}>Ward-wise</div>
                        <div style={{ fontWeight: 700, fontSize: '0.82rem', color: '#14532d' }}>வார்டு வாரியாக</div>
                      </div>
                    </button>
                  </div>

                  {/* Row 1: Employee Name & Designation */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1rem', marginBottom: '1rem' }}>
                    <div>
                      <label style={{ display: 'block', fontWeight: 800, fontSize: '0.9rem', color: '#071b44', marginBottom: '0.35rem' }}>
                        Employee Name / பணியாளர் பெயர் <span style={{ color: '#dc2626' }}>*</span>
                      </label>
                      <div style={{ position: 'relative' }}>
                        <User size={18} style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: '#1d4ed8' }} />
                        <input
                          type="text"
                          value={employeeName}
                          onChange={(e) => setEmployeeName(e.target.value)}
                          placeholder="Enter Employee Name..."
                          style={{ ...inputStyle, paddingLeft: '2.4rem' }}
                          required
                        />
                      </div>
                    </div>

                    <div>
                      <label style={{ display: 'block', fontWeight: 800, fontSize: '0.9rem', color: '#071b44', marginBottom: '0.35rem' }}>
                        Designation / பதவி <span style={{ color: '#dc2626' }}>*</span>
                      </label>
                      <div style={{ position: 'relative' }}>
                        <Briefcase size={18} style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: '#1d4ed8' }} />
                        <select
                          value={designation}
                          onChange={(e) => setDesignation(e.target.value)}
                          style={{ ...inputStyle, paddingLeft: '2.4rem' }}
                          required
                        >
                          <option value="">Select Designation...</option>
                          {DESIGNATIONS_LIST.map((d) => (
                            <option key={d} value={d}>{d}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>

                  {/* Row 2: Department / Ward */}
                  <div style={{ marginBottom: '1rem' }}>
                    <label style={{ display: 'block', fontWeight: 800, fontSize: '0.9rem', color: '#071b44', marginBottom: '0.35rem' }}>
                      Department / Ward / பிரிவு / வார்டு <span style={{ color: '#dc2626' }}>*</span>
                    </label>
                    <div style={{ position: 'relative' }}>
                      <Building2 size={18} style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: '#1d4ed8' }} />
                      <select
                        value={departmentOrWard}
                        onChange={(e) => setDepartmentOrWard(e.target.value)}
                        style={{ ...inputStyle, paddingLeft: '2.4rem' }}
                        required
                      >
                        <option value="">Select {recordType === 'WARD' ? 'Ward' : 'Department'}...</option>
                        {currentDropdownOptions.map((opt) => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                        {departmentOrWard && !currentDropdownOptions.includes(departmentOrWard) && (
                          <option value={departmentOrWard}>{departmentOrWard}</option>
                        )}
                      </select>
                    </div>
                  </div>

                  {/* Row 3: Register Name & Total Pages (Mandatory Whole Number >= 1) */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1rem', marginBottom: '1.2rem', alignItems: 'start' }}>
                    <div>
                      <label style={{ display: 'block', fontWeight: 800, fontSize: '0.9rem', color: '#071b44', marginBottom: '0.35rem' }}>
                        Register Name / பதிவேட்டின் பெயர் <span style={{ color: '#dc2626' }}>*</span>
                      </label>
                      <div style={{ position: 'relative' }}>
                        <BookOpen size={18} style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: '#1d4ed8' }} />
                        <input
                          type="text"
                          value={registerName}
                          onChange={(e) => setRegisterName(e.target.value)}
                          placeholder="Enter Register Name..."
                          style={{ ...inputStyle, paddingLeft: '2.4rem' }}
                          required
                        />
                      </div>
                    </div>

                    <div>
                      <label style={{ display: 'block', fontWeight: 800, fontSize: '0.9rem', color: '#071b44', marginBottom: '0.35rem' }}>
                        Total Pages / பதிவேட்டின் மொத்த பக்கங்கள் <span style={{ color: '#dc2626' }}>*</span>
                      </label>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                        <div style={{ position: 'relative', flex: '1 1 140px' }}>
                          <BookOpen size={18} style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: '#1d4ed8' }} />
                          <input
                            type="number"
                            min="1"
                            step="1"
                            inputMode="numeric"
                            value={totalPages}
                            onChange={(e) => {
                              const digitsOnly = String(e.target.value || '').replace(/[^0-9]/g, '');
                              setTotalPages(digitsOnly);
                            }}
                            onKeyDown={(e) => {
                              if (['.', ',', '-', '+', 'e', 'E'].includes(e.key)) e.preventDefault();
                            }}
                            placeholder="e.g. 500"
                            style={{ ...inputStyle, paddingLeft: '2.4rem', fontWeight: 900 }}
                            required
                          />
                        </div>
                        <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#1e3a8a', backgroundColor: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '0.45rem', padding: '0.35rem 0.6rem', lineHeight: 1.35 }}>
                          <div>• முழு எண் மட்டும் (Whole Number Only)</div>
                          <div>• குறைந்தபட்சம் 1 பக்கம் (Minimum 1 Page)</div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Save / Clear Buttons */}
                  <div style={{ display: 'flex', justifyContent: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                    <button
                      type="submit"
                      disabled={saving}
                      style={{
                        minWidth: '200px',
                        padding: '0.7rem 1.8rem',
                        borderRadius: '0.6rem',
                        border: 'none',
                        background: 'linear-gradient(180deg, #16a34a 0%, #15803d 100%)',
                        color: '#ffffff',
                        fontWeight: 900,
                        fontSize: '1rem',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '0.5rem',
                        cursor: saving ? 'not-allowed' : 'pointer',
                        boxShadow: '0 4px 12px rgba(21, 128, 61, 0.35)'
                      }}
                    >
                      <Save size={18} /> {saving ? 'சேமிக்கிறது...' : 'Save / சேமிக்க'}
                    </button>

                    <button
                      type="button"
                      onClick={handleClear}
                      style={{
                        minWidth: '200px',
                        padding: '0.7rem 1.8rem',
                        borderRadius: '0.6rem',
                        border: '2px solid #ef4444',
                        backgroundColor: '#ffffff',
                        color: '#dc2626',
                        fontWeight: 900,
                        fontSize: '1rem',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '0.5rem',
                        cursor: 'pointer'
                      }}
                    >
                      <RotateCcw size={18} /> Clear / நீக்க
                    </button>
                  </div>
                </form>
                )}
              </section>

              {/* REGISTER INVENTORY – LIST / REPORT (BELOW INPUT FORM) */}
              <section
                style={{
                  backgroundColor: '#ffffff',
                  borderRadius: '0.95rem',
                  border: '2px solid #93c5fd',
                  overflow: 'hidden',
                  boxShadow: '0 6px 20px rgba(15, 23, 42, 0.06)'
                }}
              >
                <div style={{ padding: '0.8rem 1.15rem', borderBottom: '1.5px solid #e2e8f0', backgroundColor: '#f8fafc', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.65rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                    <div style={{ width: '34px', height: '34px', borderRadius: '0.5rem', backgroundColor: '#1e3a8a', color: '#ffffff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                      <BarChart3 size={18} />
                    </div>
                    <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 900, color: '#071b44' }}>
                      Register Inventory – List / Report / பதிவேடு பட்டியல் ({filteredInlineRecords.length})
                    </h3>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', flex: '1 1 320px', justifyContent: 'flex-end' }}>
                    <div style={{ position: 'relative', flex: '1 1 220px', maxWidth: '340px' }}>
                      <Search size={15} style={{ position: 'absolute', left: '0.7rem', top: '50%', transform: 'translateY(-50%)', color: '#64748b' }} />
                      <input
                        type="text"
                        value={inlineSearch}
                        onChange={(e) => setInlineSearch(e.target.value)}
                        placeholder="Search by Employee / Register / Department..."
                        style={{ ...inputStyle, padding: '0.42rem 0.7rem 0.42rem 2.1rem', fontSize: '0.84rem' }}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDownloadExcel(filteredInlineRecords)}
                      style={{ padding: '0.45rem 0.9rem', borderRadius: '0.45rem', border: 'none', backgroundColor: '#15803d', color: '#ffffff', fontWeight: 800, fontSize: '0.82rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.35rem', whiteSpace: 'nowrap' }}
                    >
                      <FileSpreadsheet size={15} /> Excel Download
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadPDF(filteredInlineRecords)}
                      style={{ padding: '0.45rem 0.9rem', borderRadius: '0.45rem', border: 'none', backgroundColor: '#dc2626', color: '#ffffff', fontWeight: 800, fontSize: '0.82rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.35rem', whiteSpace: 'nowrap' }}
                    >
                      <FileDown size={15} /> PDF Download
                    </button>
                  </div>
                </div>

                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.86rem' }}>
                    <thead>
                      <tr style={{ backgroundColor: '#153263', color: '#ffffff' }}>
                        <th style={{ padding: '0.6rem 0.5rem', border: '1px solid #cbd5e1', textAlign: 'center', width: '64px' }}>S.No</th>
                        <th style={{ padding: '0.6rem 0.75rem', border: '1px solid #cbd5e1', textAlign: 'left' }}>Employee Name</th>
                        <th style={{ padding: '0.6rem 0.75rem', border: '1px solid #cbd5e1', textAlign: 'left' }}>Designation</th>
                        <th style={{ padding: '0.6rem 0.75rem', border: '1px solid #cbd5e1', textAlign: 'left' }}>Department / Ward</th>
                        <th style={{ padding: '0.6rem 0.75rem', border: '1px solid #cbd5e1', textAlign: 'left' }}>Register Name</th>
                        <th style={{ padding: '0.6rem 0.75rem', border: '1px solid #cbd5e1', textAlign: 'center', width: '130px' }}>Total Pages</th>
                      </tr>
                    </thead>
                    <tbody>
                      {loading ? (
                        <tr><td colSpan={6} style={{ padding: '1.4rem', textAlign: 'center', fontWeight: 700, color: '#475569' }}>Loading Master Database...</td></tr>
                      ) : filteredInlineRecords.length === 0 ? (
                        <tr><td colSpan={6} style={{ padding: '1.4rem', textAlign: 'center', fontWeight: 700, color: '#64748b' }}>பதிவுகள் எதுவும் இல்லை.</td></tr>
                      ) : (
                        filteredInlineRecords.map((r, i) => (
                          <tr key={r.id || i} style={{ backgroundColor: i % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                            <td style={{ padding: '0.52rem 0.5rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 800, color: '#0f172a' }}>{i + 1}</td>
                            <td style={{ padding: '0.52rem 0.75rem', border: '1px solid #e2e8f0', fontWeight: 700, color: '#0f172a' }}>{r.employeeName || r.submittedBy || '—'}</td>
                            <td style={{ padding: '0.52rem 0.75rem', border: '1px solid #e2e8f0', fontWeight: 600, color: '#1e293b' }}>{r.designation || '—'}</td>
                            <td style={{ padding: '0.52rem 0.75rem', border: '1px solid #e2e8f0', fontWeight: 700, color: '#1e3a8a' }}>{r.departmentOrWard || r.department || '—'}</td>
                            <td style={{ padding: '0.52rem 0.75rem', border: '1px solid #e2e8f0', fontWeight: 700, color: '#0f172a' }}>{r.registerName || '—'}</td>
                            <td style={{ padding: '0.52rem 0.75rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 900, color: '#0f172a' }}>{Number(r.totalPages) || 0}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* DEPARTMENT / WARD UNIQUE LINK & QR CODE GENERATOR */}
              <section style={{ backgroundColor: '#ffffff', borderRadius: '0.9rem', border: '1.5px solid #cbd5e1', padding: '1rem 1.25rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 900, color: '#071b44', fontSize: '0.96rem', marginBottom: '0.65rem' }}>
                  <QrCode size={18} style={{ color: '#1d4ed8' }} />
                  <span>Department / Ward தனிப்பட்ட Link &amp; QR Code (ஒவ்வொரு பிரிவுக்கும் தனி Link)</span>
                </div>
                <div style={{ display: 'flex', gap: '0.7rem', flexWrap: 'wrap', alignItems: 'center' }}>
                  <select
                    value={qrLinkType}
                    onChange={(e) => { setQrLinkType(e.target.value); setQrSelectedDept(''); }}
                    style={{ ...inputStyle, width: '175px', padding: '0.48rem 0.65rem', fontSize: '0.86rem' }}
                  >
                    <option value="DEPARTMENT">Department-wise</option>
                    <option value="WARD">Ward-wise</option>
                  </select>
                  <select
                    value={qrSelectedDept}
                    onChange={(e) => setQrSelectedDept(e.target.value)}
                    style={{ ...inputStyle, width: '250px', padding: '0.48rem 0.65rem', fontSize: '0.86rem' }}
                  >
                    <option value="">All (General Link)</option>
                    {(qrLinkType === 'WARD' ? WARDS_LIST : DEPARTMENTS_LIST).map((item) => (
                      <option key={item} value={item}>{item}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => handleCopyLink(activeQrUrl, 'deptLink')}
                    style={{ padding: '0.5rem 1rem', borderRadius: '0.45rem', border: 'none', backgroundColor: '#1d4ed8', color: '#ffffff', fontWeight: 800, fontSize: '0.85rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                  >
                    <Copy size={14} /> {copiedKey === 'deptLink' ? 'Link Copied!' : 'Copy Department Link'}
                  </button>
                  <a
                    href={activeQrUrl}
                    target="_blank"
                    rel="noreferrer"
                    style={{ padding: '0.5rem 0.9rem', borderRadius: '0.45rem', border: '1.5px solid #cbd5e1', backgroundColor: '#f8fafc', color: '#0f172a', fontWeight: 800, fontSize: '0.84rem', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                  >
                    <ExternalLink size={14} /> Open Link
                  </a>
                </div>
              </section>
            </div>
          )}

          {/* TAB 2: REPORTS (அறிக்கைகள்) */}
          {activeTab === 'REPORTS' && (
            <section style={{ backgroundColor: '#ffffff', borderRadius: '0.95rem', border: '2px solid #93c5fd', padding: '1.2rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1rem' }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 900, color: '#071b44' }}>
                    Reports (அறிக்கைகள்) — Master Database ({filteredReports.length})
                  </h2>
                  <div style={{ fontSize: '0.84rem', color: '#475569', fontWeight: 600 }}>
                    அனைத்து Department மற்றும் Ward பதிவேட்டு விவரங்கள்
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap' }}>
                  <button type="button" onClick={fetchMasterRecords} style={{ padding: '0.48rem 0.9rem', borderRadius: '0.45rem', border: '1.5px solid #cbd5e1', backgroundColor: '#f8fafc', fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                    <RefreshCw size={14} /> Refresh
                  </button>
                  <button type="button" onClick={() => handleDownloadPDF(filteredReports)} style={{ padding: '0.48rem 1rem', borderRadius: '0.45rem', border: 'none', backgroundColor: '#dc2626', color: '#ffffff', fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                    <FileDown size={15} /> PDF
                  </button>
                  <button type="button" onClick={() => handleDownloadExcel(filteredReports)} style={{ padding: '0.48rem 1rem', borderRadius: '0.45rem', border: 'none', backgroundColor: '#15803d', color: '#ffffff', fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                    <FileSpreadsheet size={15} /> Excel
                  </button>
                </div>
              </div>

              {/* Filter Row */}
              <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap', marginBottom: '0.9rem' }}>
                <select value={reportTypeFilter} onChange={(e) => setReportTypeFilter(e.target.value)} style={{ ...inputStyle, width: '180px', padding: '0.45rem 0.65rem', fontSize: '0.85rem' }}>
                  <option value="ALL">All Types</option>
                  <option value="DEPARTMENT">Department-wise</option>
                  <option value="WARD">Ward-wise</option>
                </select>
                <select value={reportDeptFilter} onChange={(e) => setReportDeptFilter(e.target.value)} style={{ ...inputStyle, width: '220px', padding: '0.45rem 0.65rem', fontSize: '0.85rem' }}>
                  <option value="ALL">All Departments / Wards</option>
                  {distinctSavedDepts.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
                <div style={{ position: 'relative', flex: 1, minWidth: '220px' }}>
                  <Search size={15} style={{ position: 'absolute', left: '0.7rem', top: '50%', transform: 'translateY(-50%)', color: '#64748b' }} />
                  <input
                    type="text"
                    value={reportSearch}
                    onChange={(e) => setReportSearch(e.target.value)}
                    placeholder="Search Employee / Register / Department / Ref No..."
                    style={{ ...inputStyle, padding: '0.45rem 0.7rem 0.45rem 2.1rem', fontSize: '0.85rem' }}
                  />
                </div>
              </div>

              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem', tableLayout: 'fixed' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#071b44', color: '#ffffff' }}>
                      <th style={{ padding: '0.55rem 0.4rem', border: '1px solid #cbd5e1', width: '58px', textAlign: 'center' }}>Sl. No.</th>
                      <th style={{ padding: '0.55rem 0.5rem', border: '1px solid #cbd5e1', textAlign: 'left' }}>Department / Ward</th>
                      <th style={{ padding: '0.55rem 0.5rem', border: '1px solid #cbd5e1', textAlign: 'left' }}>Employee Name</th>
                      <th style={{ padding: '0.55rem 0.5rem', border: '1px solid #cbd5e1', textAlign: 'left' }}>Designation</th>
                      <th style={{ padding: '0.55rem 0.5rem', border: '1px solid #cbd5e1', textAlign: 'left' }}>Register Name</th>
                      <th style={{ padding: '0.55rem 0.45rem', border: '1px solid #cbd5e1', width: '105px', textAlign: 'center' }}>From Date</th>
                      <th style={{ padding: '0.55rem 0.45rem', border: '1px solid #cbd5e1', width: '105px', textAlign: 'center' }}>To Date</th>
                      <th style={{ padding: '0.55rem 0.45rem', border: '1px solid #cbd5e1', width: '84px', textAlign: 'center' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      <tr><td colSpan={8} style={{ padding: '1.5rem', textAlign: 'center', fontWeight: 700, color: '#475569' }}>Loading Master Database...</td></tr>
                    ) : filteredReports.length === 0 ? (
                      <tr><td colSpan={8} style={{ padding: '1.5rem', textAlign: 'center', fontWeight: 700, color: '#64748b' }}>பதிவுகள் எதுவும் இல்லை.</td></tr>
                    ) : (
                      filteredReports.map((r, i) => (
                        <tr key={r.id || i} style={{ backgroundColor: i % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                          <td style={{ padding: '0.5rem 0.4rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 800 }}>{i + 1}</td>
                          <td style={{ padding: '0.5rem', border: '1px solid #e2e8f0', fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={r.departmentOrWard || r.department}>
                            {trunc10(r.departmentOrWard || r.department)}
                          </td>
                          <td style={{ padding: '0.5rem', border: '1px solid #e2e8f0', fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={r.employeeName || r.submittedBy}>
                            {trunc10(r.employeeName || r.submittedBy)}
                          </td>
                          <td style={{ padding: '0.5rem', border: '1px solid #e2e8f0', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={r.designation}>
                            {trunc10(r.designation)}
                          </td>
                          <td style={{ padding: '0.5rem', border: '1px solid #e2e8f0', fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={r.registerName}>
                            {trunc10(r.registerName)}
                          </td>
                          <td style={{ padding: '0.5rem 0.4rem', border: '1px solid #e2e8f0', textAlign: 'center', whiteSpace: 'nowrap', fontWeight: 700, color: '#1e3a8a' }}>
                            {formatDateDMY(r.periodFrom)}
                          </td>
                          <td style={{ padding: '0.5rem 0.4rem', border: '1px solid #e2e8f0', textAlign: 'center', whiteSpace: 'nowrap', fontWeight: 700, color: '#1e3a8a' }}>
                            {formatDateDMY(r.periodTo)}
                          </td>
                          <td style={{ padding: '0.4rem', border: '1px solid #e2e8f0', textAlign: 'center', whiteSpace: 'nowrap' }}>
                            <button
                              type="button"
                              onClick={() => setViewingRecordDetail({ ...r, displaySlNo: i + 1, displayAutoNo: r.autoNo || `REG-${String(i + 1).padStart(6, '0')}` })}
                              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', padding: '0.3rem 0.6rem', borderRadius: '0.38rem', border: '1px solid #93c5fd', backgroundColor: '#eff6ff', color: '#1d4ed8', fontWeight: 800, fontSize: '0.76rem', cursor: 'pointer' }}
                            >
                              <Eye size={13} /> View
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* TAB 3: DB FILE (BACKUP / DOWNLOAD) */}
          {activeTab === 'DB_FILE' && (
            <section style={{ backgroundColor: '#ffffff', borderRadius: '0.95rem', border: '2px solid #93c5fd', padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
                <div>
                  <h2 style={{ margin: '0 0 0.25rem', fontSize: '1.2rem', fontWeight: 900, color: '#071b44' }}>
                    DB File (Database Backup / Download) — {records.length} Records
                  </h2>
                  <p style={{ margin: 0, fontSize: '0.84rem', color: '#475569', fontWeight: 600 }}>
                    Record Room Master Database-ல் உள்ள அனைத்து <strong>{records.length}</strong> பதிவேட்டு விவரங்களையும் 17-Column வரிசையில் SQL, JSON, Excel, PDF வடிவில் பதிவிறக்கம் செய்யவும்.
                  </p>
                </div>
                <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={handleDownloadSqlBackup}
                    style={{ padding: '0.52rem 1rem', borderRadius: '0.48rem', border: 'none', backgroundColor: '#1d4ed8', color: '#ffffff', fontWeight: 800, fontSize: '0.82rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.38rem' }}
                  >
                    <Database size={15} /> SQL (.sql)
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadJsonBackup}
                    style={{ padding: '0.52rem 1rem', borderRadius: '0.48rem', border: 'none', backgroundColor: '#0284c7', color: '#ffffff', fontWeight: 800, fontSize: '0.82rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.38rem' }}
                  >
                    <FileDown size={15} /> JSON (.json)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadExcel(records)}
                    style={{ padding: '0.52rem 1rem', borderRadius: '0.48rem', border: 'none', backgroundColor: '#15803d', color: '#ffffff', fontWeight: 800, fontSize: '0.82rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.38rem' }}
                  >
                    <FileSpreadsheet size={15} /> Excel (.xlsx)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadPDF(records)}
                    style={{ padding: '0.52rem 1rem', borderRadius: '0.48rem', border: 'none', backgroundColor: '#dc2626', color: '#ffffff', fontWeight: 800, fontSize: '0.82rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.38rem' }}
                  >
                    <FileDown size={15} /> PDF (.pdf)
                  </button>
                </div>
              </div>

              {/* Complete 17-Column + View Action Table (Horizontal Scroll + Sticky Header + No Truncation) */}
              <div style={{ overflowX: 'auto', maxHeight: '70vh', overflowY: 'auto', border: '1px solid #cbd5e1', borderRadius: '0.5rem' }}>
                <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0, fontSize: '0.82rem', minWidth: '1850px' }}>
                  <thead style={{ position: 'sticky', top: 0, zIndex: 15 }}>
                    <tr style={{ backgroundColor: '#071b44', color: '#ffffff' }}>
                      <th style={{ padding: '0.55rem 0.5rem', border: '1px solid #334155', textAlign: 'center', whiteSpace: 'nowrap' }}>Sl. No.</th>
                      <th style={{ padding: '0.55rem 0.6rem', border: '1px solid #334155', textAlign: 'center', whiteSpace: 'nowrap' }}>Ref. No.</th>
                      <th style={{ padding: '0.55rem 0.6rem', border: '1px solid #334155', textAlign: 'center', whiteSpace: 'nowrap' }}>Type</th>
                      <th style={{ padding: '0.55rem 0.65rem', border: '1px solid #334155', textAlign: 'left', whiteSpace: 'nowrap' }}>Department / Ward</th>
                      <th style={{ padding: '0.55rem 0.65rem', border: '1px solid #334155', textAlign: 'left', whiteSpace: 'nowrap' }}>Register Name</th>
                      <th style={{ padding: '0.55rem 0.55rem', border: '1px solid #334155', textAlign: 'center', whiteSpace: 'nowrap' }}>From Date</th>
                      <th style={{ padding: '0.55rem 0.55rem', border: '1px solid #334155', textAlign: 'center', whiteSpace: 'nowrap' }}>To Date</th>
                      <th style={{ padding: '0.55rem 0.55rem', border: '1px solid #334155', textAlign: 'center', whiteSpace: 'nowrap' }}>Total Pages</th>
                      <th style={{ padding: '0.55rem 0.6rem', border: '1px solid #334155', textAlign: 'center', whiteSpace: 'nowrap' }}>Size</th>
                      <th style={{ padding: '0.55rem 0.65rem', border: '1px solid #334155', textAlign: 'center', whiteSpace: 'nowrap' }}>Register Maintained Allowed (Auto) No.</th>
                      <th style={{ padding: '0.55rem 0.65rem', border: '1px solid #334155', textAlign: 'left', whiteSpace: 'nowrap' }}>Employee Name</th>
                      <th style={{ padding: '0.55rem 0.65rem', border: '1px solid #334155', textAlign: 'left', whiteSpace: 'nowrap' }}>Designation</th>
                      <th style={{ padding: '0.55rem 0.6rem', border: '1px solid #334155', textAlign: 'center', whiteSpace: 'nowrap' }}>Register Maintained Allowed Date</th>
                      <th style={{ padding: '0.55rem 0.55rem', border: '1px solid #334155', textAlign: 'center', whiteSpace: 'nowrap' }}>Rack No.</th>
                      <th style={{ padding: '0.55rem 0.55rem', border: '1px solid #334155', textAlign: 'center', whiteSpace: 'nowrap' }}>Shelf No.</th>
                      <th style={{ padding: '0.55rem 0.6rem', border: '1px solid #334155', textAlign: 'center', whiteSpace: 'nowrap' }}>Retention Period (Years)</th>
                      <th style={{ padding: '0.55rem 0.6rem', border: '1px solid #334155', textAlign: 'center', whiteSpace: 'nowrap' }}>Received Date</th>
                      <th style={{ padding: '0.55rem 0.55rem', border: '1px solid #334155', textAlign: 'center', whiteSpace: 'nowrap' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      <tr><td colSpan={18} style={{ padding: '1.5rem', textAlign: 'center', fontWeight: 700, color: '#475569' }}>Loading Master Database...</td></tr>
                    ) : records.length === 0 ? (
                      <tr><td colSpan={18} style={{ padding: '1.5rem', textAlign: 'center', fontWeight: 700, color: '#64748b' }}>பதிவுகள் எதுவும் இல்லை.</td></tr>
                    ) : (
                      records.map((r, i) => {
                        const autoNoDisplay = r.autoNo || `REG-${String(i + 1).padStart(6, '0')}`;
                        return (
                          <tr key={r.id || i} style={{ backgroundColor: i % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                            <td style={{ padding: '0.48rem 0.5rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 800 }}>{i + 1}</td>
                            <td style={{ padding: '0.48rem 0.6rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 800, color: '#1d4ed8', whiteSpace: 'nowrap' }}>{r.refNo || '—'}</td>
                            <td style={{ padding: '0.48rem 0.6rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 700, whiteSpace: 'nowrap' }}>{r.recordType === 'WARD' ? 'Ward-wise' : 'Department-wise'}</td>
                            <td style={{ padding: '0.48rem 0.65rem', border: '1px solid #e2e8f0', fontWeight: 700, whiteSpace: 'nowrap' }}>{r.departmentOrWard || r.department || '—'}</td>
                            <td style={{ padding: '0.48rem 0.65rem', border: '1px solid #e2e8f0', fontWeight: 700, whiteSpace: 'nowrap' }}>{r.registerName || '—'}</td>
                            <td style={{ padding: '0.48rem 0.55rem', border: '1px solid #e2e8f0', textAlign: 'center', whiteSpace: 'nowrap', fontWeight: 700, color: '#1e3a8a' }}>{formatDateDMY(r.periodFrom)}</td>
                            <td style={{ padding: '0.48rem 0.55rem', border: '1px solid #e2e8f0', textAlign: 'center', whiteSpace: 'nowrap', fontWeight: 700, color: '#1e3a8a' }}>{formatDateDMY(r.periodTo)}</td>
                            <td style={{ padding: '0.48rem 0.55rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 800 }}>{Number(r.totalPages) || 0}</td>
                            <td style={{ padding: '0.48rem 0.6rem', border: '1px solid #e2e8f0', textAlign: 'center', whiteSpace: 'nowrap', fontWeight: 600 }}>{r.bookSize || 'A4 Size Book'}</td>
                            <td style={{ padding: '0.48rem 0.65rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 800, fontFamily: 'monospace', color: '#0f2d5c', whiteSpace: 'nowrap' }}>{autoNoDisplay}</td>
                            <td style={{ padding: '0.48rem 0.65rem', border: '1px solid #e2e8f0', fontWeight: 700, whiteSpace: 'nowrap' }}>{r.employeeName || r.submittedBy || '—'}</td>
                            <td style={{ padding: '0.48rem 0.65rem', border: '1px solid #e2e8f0', fontWeight: 600, whiteSpace: 'nowrap' }}>{r.designation || '—'}</td>
                            <td style={{ padding: '0.48rem 0.6rem', border: '1px solid #e2e8f0', textAlign: 'center', whiteSpace: 'nowrap', fontWeight: 700 }}>{formatDateDMY(r.maintainedAllowedDate || r.receivedDate || r.createdAt)}</td>
                            <td style={{ padding: '0.48rem 0.55rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 800, whiteSpace: 'nowrap', color: r.rackNo ? '#0f172a' : '#94a3b8' }}>{r.rackNo || '—'}</td>
                            <td style={{ padding: '0.48rem 0.55rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 800, whiteSpace: 'nowrap', color: r.shelfNo ? '#0f172a' : '#94a3b8' }}>{r.shelfNo || '—'}</td>
                            <td style={{ padding: '0.48rem 0.6rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 700, whiteSpace: 'nowrap' }}>{r.retentionPeriod || '5 Years'}</td>
                            <td style={{ padding: '0.48rem 0.6rem', border: '1px solid #e2e8f0', textAlign: 'center', whiteSpace: 'nowrap', fontWeight: 700 }}>{formatDateDMY(r.receivedDate || r.createdAt)}</td>
                            <td style={{ padding: '0.4rem 0.55rem', border: '1px solid #e2e8f0', textAlign: 'center', whiteSpace: 'nowrap' }}>
                              <button
                                type="button"
                                onClick={() => setViewingRecordDetail({ ...r, displaySlNo: i + 1, displayAutoNo: autoNoDisplay })}
                                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', padding: '0.3rem 0.6rem', borderRadius: '0.38rem', border: '1px solid #93c5fd', backgroundColor: '#eff6ff', color: '#1d4ed8', fontWeight: 800, fontSize: '0.76rem', cursor: 'pointer' }}
                              >
                                <Eye size={13} /> View
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </main>
      </div>

      {/* Full Record Details Popup Modal (Triggered by View Button in Reports & DB File) */}
      {viewingRecordDetail && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setViewingRecordDetail(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 100012,
            backgroundColor: 'rgba(15, 23, 42, 0.58)',
            backdropFilter: 'blur(3px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem'
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ width: '100%', maxWidth: '580px', backgroundColor: '#ffffff', borderRadius: '0.9rem', border: '2px solid #1e3a8a', overflow: 'hidden', boxShadow: '0 24px 55px rgba(15, 23, 42, 0.35)' }}
          >
            <div style={{ background: 'linear-gradient(135deg, #071b44 0%, #1d4ed8 100%)', color: '#ffffff', padding: '0.8rem 1.15rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 900, fontSize: '1.02rem' }}>
                <Eye size={19} />
                <span>Register Full Details — #{viewingRecordDetail.displaySlNo}</span>
              </div>
              <button
                type="button"
                onClick={() => setViewingRecordDetail(null)}
                style={{ background: 'rgba(255,255,255,0.18)', border: 'none', color: '#ffffff', borderRadius: '0.35rem', padding: '0.25rem 0.45rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center' }}
              >
                <X size={18} />
              </button>
            </div>
            <div style={{ padding: '1rem 1.2rem', maxHeight: '72vh', overflowY: 'auto', display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '0.55rem', fontSize: '0.82rem' }}>
              {[
                ['1. Sl. No.', String(viewingRecordDetail.displaySlNo || '—')],
                ['2. Ref. No.', viewingRecordDetail.refNo || '—'],
                ['3. Type', viewingRecordDetail.recordType === 'WARD' ? 'Ward-wise' : 'Department-wise'],
                ['4. Department / Ward', viewingRecordDetail.departmentOrWard || viewingRecordDetail.department || '—'],
                ['5. Register Name', viewingRecordDetail.registerName || '—'],
                ['6. From Date', formatDateDMY(viewingRecordDetail.periodFrom)],
                ['7. To Date', formatDateDMY(viewingRecordDetail.periodTo)],
                ['8. Total Pages', String(Number(viewingRecordDetail.totalPages) || 0)],
                ['9. Size', viewingRecordDetail.bookSize || 'A4 Size Book'],
                ['10. Register Maintained Allowed (Auto) No.', viewingRecordDetail.displayAutoNo || viewingRecordDetail.autoNo || '—'],
                ['11. Employee Name', viewingRecordDetail.employeeName || viewingRecordDetail.submittedBy || '—'],
                ['12. Designation', viewingRecordDetail.designation || '—'],
                ['13. Register Maintained Allowed Date', formatDateDMY(viewingRecordDetail.maintainedAllowedDate || viewingRecordDetail.receivedDate || viewingRecordDetail.createdAt)],
                ['14. Rack No.', viewingRecordDetail.rackNo || '—'],
                ['15. Shelf No.', viewingRecordDetail.shelfNo || '—'],
                ['16. Retention Period (Years)', viewingRecordDetail.retentionPeriod || '5 Years'],
                ['17. Received Date', formatDateDMY(viewingRecordDetail.receivedDate || viewingRecordDetail.createdAt)],
              ].map(([label, val]) => (
                <div
                  key={label}
                  style={{
                    gridColumn: label === '5. Register Name' ? '1 / -1' : undefined,
                    backgroundColor: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    borderRadius: '0.45rem',
                    padding: '0.48rem 0.7rem'
                  }}
                >
                  <div style={{ fontSize: '0.68rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>{label}</div>
                  <div style={{ fontWeight: 800, color: '#0f172a', marginTop: '0.15rem', wordBreak: 'break-word' }}>{val}</div>
                </div>
              ))}
            </div>
            <div style={{ padding: '0.7rem 1.2rem', borderTop: '1px solid #e2e8f0', backgroundColor: '#f8fafc', display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={() => setViewingRecordDetail(null)}
                style={{ padding: '0.45rem 1.35rem', borderRadius: '0.45rem', border: 'none', backgroundColor: '#1e3a8a', color: '#ffffff', fontWeight: 800, cursor: 'pointer' }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Centered Final Save Success Message Modal */}
      {centerSuccessModal && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 100010,
            backgroundColor: 'rgba(15, 23, 42, 0.58)',
            backdropFilter: 'blur(3px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem'
          }}
        >
          <div style={{ width: '100%', maxWidth: '460px', backgroundColor: '#ffffff', borderRadius: '0.9rem', border: '2.5px solid #16a34a', padding: '1.5rem', textAlign: 'center', boxShadow: '0 24px 55px rgba(15, 23, 42, 0.35)' }}>
            <div style={{ width: '58px', height: '58px', borderRadius: '50%', backgroundColor: '#dcfce7', color: '#16a34a', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', marginBottom: '0.75rem' }}>
              <CheckCircle size={36} />
            </div>
            <h3 style={{ margin: '0 0 0.35rem', fontSize: '1.2rem', fontWeight: 900, color: '#14532d' }}>
              Saved Successfully!
            </h3>
            <div style={{ fontSize: '0.94rem', fontWeight: 800, color: '#166534', marginBottom: '0.75rem' }}>
              வெற்றிகரமாக Master Database-ல் சேமிக்கப்பட்டது!
            </div>
            <div style={{ backgroundColor: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '0.55rem', padding: '0.7rem 0.9rem', marginBottom: '1.1rem', fontSize: '0.84rem', color: '#0f172a', textAlign: 'left', lineHeight: 1.55 }}>
              <div><strong>Saved Entries:</strong> {centerSuccessModal.count}</div>
              <div><strong>Employee:</strong> {centerSuccessModal.employeeName}</div>
              <div><strong>Register Name:</strong> {centerSuccessModal.registerName}</div>
              <div><strong>Total Pages:</strong> {centerSuccessModal.totalPages}</div>
              {centerSuccessModal.refs?.length > 0 && (
                <div><strong>Ref No.:</strong> {centerSuccessModal.refs.join(', ')}</div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setCenterSuccessModal(null)}
              style={{ padding: '0.55rem 2.2rem', borderRadius: '0.5rem', border: 'none', backgroundColor: '#16a34a', color: '#ffffff', fontWeight: 900, fontSize: '0.95rem', cursor: 'pointer', boxShadow: '0 3px 10px rgba(22, 163, 74, 0.35)' }}
            >
              OK
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default RegisterInventoryInputPage;

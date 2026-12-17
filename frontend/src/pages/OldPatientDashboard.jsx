import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import * as XLSX from 'xlsx';
import {
  LayoutDashboard,
  Upload,
  FileSpreadsheet,
  ClipboardList,
  Search,
  FolderOpen,
  BarChart3,
  Settings,
  Home,
  CheckCircle2,
  XCircle,
  Database,
  FileText,
  Download,
  Printer,
  Eye,
  X,
} from 'lucide-react';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'https://api.ghvdm.org';

const extractFromRawJson = (rawJson, preferredKeys = [], fallback = '') => {
  if (!rawJson) return fallback;
  try {
    const obj = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;
    if (!obj || typeof obj !== 'object') return fallback;
    const entries = Object.entries(obj);
    for (const k of preferredKeys) {
      const target = k.toLowerCase().replace(/[^a-z0-9]/g, '');
      const exact = entries.find(([ek, ev]) => ek.toLowerCase().replace(/[^a-z0-9]/g, '') === target && String(ev ?? '').trim() !== '');
      if (exact) return String(exact[1]).trim();
    }
    for (const k of preferredKeys) {
      const target = k.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (target === 'name') continue;
      const partial = entries.find(([ek, ev]) => ek.toLowerCase().replace(/[^a-z0-9]/g, '').includes(target) && String(ev ?? '').trim() !== '');
      if (partial) return String(partial[1]).trim();
    }
  } catch {
    // ignore
  }
  return fallback;
};

const resolvePatientName = (r) => {
  const fromRaw = extractFromRawJson(r?.rawRowJson, ['PatientN', 'Patient', 'patient_name', 'patientName', 'Patient Name', "Patient's Name", 'Pt Name', 'Name of Patient', 'Name']);
  if (fromRaw) return fromRaw;
  if (r?.patientName && r.patientName !== r?.wardName) return r.patientName;
  return r?.patientName || '—';
};

const MONTH_MAP = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

const formatDisplayDateDDMMYYYY = (val) => {
  if (val === null || val === undefined) return '—';
  const s = String(val).trim();
  if (!s || /^#+$/.test(s)) return '—';
  // Excel serial number (e.g. 46139)
  if (/^\d{4,6}(\.\d+)?$/.test(s)) {
    const num = Math.floor(Number(s));
    if (num > 20000 && num < 80000) {
      const utcDays = num - 25569;
      const d = new Date(utcDays * 86400 * 1000);
      if (!Number.isNaN(d.getTime())) {
        const dd = String(d.getUTCDate()).padStart(2, '0');
        const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
        const yyyy = d.getUTCFullYear();
        return `${dd}/${mm}/${yyyy}`;
      }
    }
  }
  // 27-Apr-26 or 27-Apr-2026
  const dMonY = /^(\d{1,2})[-/\s]([A-Za-z]{3,})[-/\s](\d{2,4})$/.exec(s);
  if (dMonY) {
    const dd = dMonY[1].padStart(2, '0');
    const mon = MONTH_MAP[dMonY[2].slice(0, 3).toLowerCase()];
    const yyyy = dMonY[3].length === 2 ? `20${dMonY[3]}` : dMonY[3];
    if (mon) return `${dd}/${String(mon).padStart(2, '0')}/${yyyy}`;
  }
  // DD-MM-YYYY or DD/MM/YYYY
  const dmy = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/.exec(s);
  if (dmy) {
    const dd = dmy[1].padStart(2, '0');
    const mm = dmy[2].padStart(2, '0');
    const yyyy = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    return `${dd}/${mm}/${yyyy}`;
  }
  // YYYY-MM-DD
  const ymd = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s);
  if (ymd) {
    return `${ymd[3].padStart(2, '0')}/${ymd[2].padStart(2, '0')}/${ymd[1]}`;
  }
  return s;
};

const classifyIpYear = (ipVal, r) => {
  if (r?.ipYear && /^\d{4}$/.test(String(r.ipYear).trim())) return String(r.ipYear).trim();
  const digits = String(ipVal || '').replace(/\D/g, '');
  if (digits) {
    const n = Number(digits);
    if (!Number.isNaN(n) && n > 0) {
      return n > 20000 ? '2025' : '2026';
    }
  }
  return extractYearFromDate(resolveAdmissionDate(r)) || extractYearFromDate(resolveDischargeDate(r));
};

const extractYearFromDate = (val) => {
  const formatted = formatDisplayDateDDMMYYYY(val);
  const m = /(\d{4})$/.exec(formatted);
  return m ? m[1] : '';
};

const cleanDisplayValue = (val) => {
  if (val === null || val === undefined) return '—';
  const s = String(val).trim();
  if (!s || /^#+$/.test(s)) return '—';
  // Convert scientific notation like 9.16E+09 to plain digits
  if (/^\d+(\.\d+)?[eE]\+?\d+$/.test(s)) {
    const n = Number(s);
    if (!Number.isNaN(n) && Number.isFinite(n)) return n.toFixed(0);
  }
  return s;
};

const resolveField = (r, directVal, keys) => {
  const raw = extractFromRawJson(r?.rawRowJson, keys);
  const chosen = (directVal && !/^#+$/.test(String(directVal).trim())) ? directVal : raw;
  return cleanDisplayValue(chosen);
};

const resolveAdmissionDate = (r) => {
  const raw = r?.admissionDate || extractFromRawJson(r?.rawRowJson, ['AdmnDt', 'admission_date', 'admissionDate', 'Admission Date', 'Date of Admission', 'DOA', 'Admitted Date']);
  return formatDisplayDateDDMMYYYY(raw);
};

const resolveDischargeDate = (r) => {
  const direct = r?.dischargeDate || extractFromRawJson(r?.rawRowJson, ['Discharge Date', 'discharge_date', 'dischargeDate', 'Date of Discharge', 'DOD', 'Discharged Date']);
  if (direct && String(direct).trim() && !/^\d{1,2}$/.test(String(direct).trim())) {
    return formatDisplayDateDDMMYYYY(direct);
  }
  const dd = extractFromRawJson(r?.rawRowJson, ['DD', 'DISCHARGE_1']) || (/^\d{1,2}$/.test(String(r?.dischargeDate || '').trim()) ? r.dischargeDate : '');
  const mm = extractFromRawJson(r?.rawRowJson, ['MM', '__EMPTY']);
  const yyyy = extractFromRawJson(r?.rawRowJson, ['YYYY', '__EMPTY_1']);
  if (dd && mm && yyyy && /^\d{1,2}$/.test(String(dd).trim()) && /^\d{1,2}$/.test(String(mm).trim()) && /^\d{4}$/.test(String(yyyy).trim())) {
    return `${String(dd).trim().padStart(2, '0')}/${String(mm).trim().padStart(2, '0')}/${String(yyyy).trim()}`;
  }
  if (direct && String(direct).trim()) return formatDisplayDateDDMMYYYY(direct);
  return '—';
};

const resolveCaseSheetReceivedDate = (r) => {
  const raw = r?.caseSheetStatus || extractFromRawJson(r?.rawRowJson, ['Case Sheet Received Date', 'Reced On', 'CASE SHEET', 'case_sheet_status']);
  return formatDisplayDateDDMMYYYY(raw);
};

const resolveSingleStatusAndNumbers = (r) => {
  const statusRaw = resolveField(r, r?.medicoLegalStatus, ['MLC/NMLC', 'NMLC', 'medico_legal_status']);
  const disType = resolveField(r, r?.dischargeStatus, ['Discharge Type', 'DISCHARGE', 'discharge_status']);
  const deathRaw = resolveField(r, r?.deathStatus, ['Death Number', 'Death', 'death_status']);
  const mlcRaw = resolveField(r, r?.medicoLegalNumber, ['MLC Number', 'MLC_1', 'MLC', 'medico_legal_number']);
  const nonMlcRaw = resolveField(r, null, ['NON-MLC Number', 'NON MLC', 'NON MLC_1']);

  const toPositiveNum = (v) => {
    const n = Number(String(v || '').replace(/[^\d.-]/g, ''));
    return !Number.isNaN(n) && n > 0 ? String(Math.round(n)) : '—';
  };

  const upperStatus = String(statusRaw || '').toUpperCase();
  const upperDisType = String(disType || '').toUpperCase();

  let finalStatus = '—';
  if (upperDisType.includes('DEATH') || upperStatus.includes('DEATH')) {
    finalStatus = 'DEATH';
  } else if (upperStatus.includes('NON') || upperStatus.includes('NMLC')) {
    finalStatus = 'NON-MLC';
  } else if (upperStatus.includes('MLC')) {
    finalStatus = 'MLC';
  }

  return {
    finalStatus,
    deathNumber: finalStatus === 'DEATH' ? toPositiveNum(deathRaw) : '—',
    mlcNumber: finalStatus === 'MLC' ? toPositiveNum(mlcRaw) : '—',
    nonMlcNumber: finalStatus === 'NON-MLC' ? toPositiveNum(nonMlcRaw) : '—',
  };
};

const resolveDiagnosis = (r) =>
  cleanDisplayValue(r?.diagnosis || extractFromRawJson(r?.rawRowJson, ['Discharge Diagnosis', 'diagnosis', 'Diagnosis', 'Clinical Diagnosis', 'Provisional Diagnosis']));

const resolveMlcBadge = (statusStr) => {
  const s = String(statusStr || '').trim();
  if (!s || s === '—') return <span style={{ color: '#64748b' }}>—</span>;
  const upper = s.toUpperCase();
  if (upper === 'DEATH' || upper.includes('DEATH')) {
    return (
      <span style={{
        padding: '2px 9px',
        borderRadius: '999px',
        fontSize: '0.73rem',
        fontWeight: 900,
        backgroundColor: '#7f1d1d',
        color: '#ffffff',
        whiteSpace: 'nowrap',
      }}>
        DEATH
      </span>
    );
  }
  const isNonMlc = upper.includes('NON') || upper.includes('NMLC');
  return (
    <span style={{
      padding: '2px 9px',
      borderRadius: '999px',
      fontSize: '0.73rem',
      fontWeight: 800,
      backgroundColor: isNonMlc ? '#dcfce7' : '#fee2e2',
      color: isNonMlc ? '#15803d' : '#b91c1c',
      border: `1px solid ${isNonMlc ? '#86efac' : '#fca5a5'}`,
      whiteSpace: 'nowrap',
    }}>
      {isNonMlc ? 'NON-MLC' : 'MLC'}
    </span>
  );
};

const OldPatientDashboard = () => {
  const navigate = useNavigate();
  const fileInputRef = useRef(null);

  const [activeNav, setActiveNav] = useState('upload'); // 'dashboard' | 'upload' | 'master' | 'discharge' | 'search' | 'all' | 'reports' | 'settings'
  const [summary, setSummary] = useState({ totalCount: 0, masterCount: 0, dischargeCount: 0 });

  // Bulk Excel Upload state (supports up to 30,000 rows in one time)
  const [uploadType, setUploadType] = useState('MASTER'); // 'MASTER' | 'DISCHARGE'
  const [dischargeAutoAddYear, setDischargeAutoAddYear] = useState(false); // Default OFF for Discharge Records
  const uploadCancelledRef = useRef(false);
  const [selectedFileName, setSelectedFileName] = useState('');
  const [parsedRows, setParsedRows] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState({
    percent: 0,
    total: 0,
    processed: 0,
    saved: 0,
    failed: 0,
    status: 'IDLE', // 'IDLE' | 'UPLOADING' | 'SUCCESS' | 'PARTIAL'
  });
  const [uploadError, setUploadError] = useState('');
  const [uploadStats, setUploadStats] = useState({ total: 0, count2025: 0, count2026: 0, duplicates: 0 });
  const [deletingDischarge, setDeletingDischarge] = useState(false);
  const [deleteConfirmModal, setDeleteConfirmModal] = useState(null);

  // Records listing & search state
  const [records, setRecords] = useState([]);
  const [loadingRecords, setLoadingRecords] = useState(false);
  const [searchYear, setSearchYear] = useState('');
  const [searchIpNo, setSearchIpNo] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [totalElements, setTotalElements] = useState(0);
  const [viewRecord, setViewRecord] = useState(null);
  const [selectedRecord, setSelectedRecord] = useState(null);

  const fetchSummary = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/old-inpatients/summary`);
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          setSummary({
            totalCount: data.totalCount || 0,
            masterCount: data.masterCount || 0,
            dischargeCount: data.dischargeCount || 0,
          });
        }
      }
    } catch {
      // ignore
    }
  }, []);

  const fetchRecords = useCallback(async (typeFilter = 'ALL', yr = '', ipNo = '', q = '', pageNum = 0) => {
    setLoadingRecords(true);
    try {
      const params = new URLSearchParams({
        recordType: typeFilter,
        year: yr,
        ipNumber: ipNo,
        search: q,
        page: String(pageNum),
        size: '50',
      });
      const res = await fetch(`${API_BASE_URL}/api/old-inpatients?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          setRecords(data.records || []);
          setTotalPages(data.totalPages || 0);
          setTotalElements(data.totalElements || 0);
        }
      }
    } catch {
      setRecords([]);
    } finally {
      setLoadingRecords(false);
    }
  }, []);

  useEffect(() => {
    fetchSummary();
  }, [fetchSummary]);

  useEffect(() => {
    if (activeNav === 'master') {
      fetchRecords('MASTER', searchYear, searchIpNo, searchQuery, page);
    } else if (activeNav === 'discharge') {
      fetchRecords('DISCHARGE', searchYear, searchIpNo, searchQuery, page);
    } else if (activeNav === 'all' || activeNav === 'search' || activeNav === 'reports') {
      fetchRecords('ALL', searchYear, searchIpNo, searchQuery, page);
    }
  }, [activeNav, searchYear, searchIpNo, searchQuery, page, fetchRecords]);

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError('');
    setSelectedFileName(file.name);
    setUploadProgress({ percent: 0, total: 0, processed: 0, saved: 0, failed: 0, status: 'IDLE' });

    try {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: 'array', cellDates: false });
      const firstSheetName = wb.SheetNames[0];
      const sheet = wb.Sheets[firstSheetName];
      const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: true });
      const row0 = Array.isArray(matrix[0]) ? matrix[0].map((c) => String(c ?? '').trim()) : [];
      const row1 = Array.isArray(matrix[1]) ? matrix[1].map((c) => String(c ?? '').trim()) : [];
      const isTwoRowDischargeHeader =
        row1.some((c) => /^dd$/i.test(c)) &&
        row1.some((c) => /^mm$/i.test(c)) &&
        row1.some((c) => /^yyyy$/i.test(c));

      let rows = [];
      if (isTwoRowDischargeHeader) {
        const ddIdx = row1.findIndex((c) => /^dd$/i.test(c));
        const mmIdx = row1.findIndex((c) => /^mm$/i.test(c));
        const yyyyIdx = row1.findIndex((c) => /^yyyy$/i.test(c));
        const recedIdx = row1.findIndex((c) => /reced/i.test(c));
        const typeIdx = row1.findIndex((c) => /^type$/i.test(c));
        const nmlcIdx = row1.findIndex((c) => /^nmlc$/i.test(c));

        rows = matrix.slice(2).filter((r) => {
          if (!Array.isArray(r)) return false;
          const ip = String(r[0] ?? '').trim();
          const pt = String(r[1] ?? '').trim();
          return ip !== '' || pt !== '';
        }).map((r) => {
          const dd = String(r[ddIdx] ?? '').trim().padStart(2, '0');
          const mm = String(r[mmIdx] ?? '').trim().padStart(2, '0');
          const yyyy = String(r[yyyyIdx] ?? '').trim();
          const joinedDisDate = dd && mm && yyyy ? `${dd}/${mm}/${yyyy}` : '';
          const recedVal = recedIdx >= 0 ? formatDisplayDateDDMMYYYY(r[recedIdx]) : '';
          return {
            'IP NO': String(r[0] ?? '').trim(),
            'Patient Name': String(r[1] ?? '').trim(),
            'WARD NAME': String(r[2] ?? '').trim(),
            'Discharge Type': String(r[typeIdx >= 0 ? typeIdx : 3] ?? '').trim(),
            'MLC/NMLC': String(r[nmlcIdx >= 0 ? nmlcIdx : 4] ?? '').trim(),
            'DD': String(r[ddIdx] ?? '').trim(),
            'MM': String(r[mmIdx] ?? '').trim(),
            'YYYY': yyyy,
            'Discharge Date': joinedDisDate,
            'Case Sheet Received Date': recedVal === '—' ? '' : recedVal,
            'Death Number': String(r[9] ?? '').trim(),
            'MLC Number': String(r[10] ?? '').trim(),
            'NON-MLC Number': String(r[11] ?? '').trim(),
          };
        });
      } else {
        const rawRows = XLSX.utils.sheet_to_json(sheet, { defval: '', raw: true });
        rows = rawRows.filter((row) => {
          if (!row || typeof row !== 'object') return false;
          return Object.entries(row).some(([k, v]) => {
            const val = String(v ?? '').trim();
            return val !== '' && val !== '0' && val.toLowerCase() !== 'select' && !k.startsWith('__EMPTY');
          });
        }).map((row) => {
          const cleaned = {};
          Object.entries(row).forEach(([k, v]) => {
            if (typeof v === 'number') {
              const lk = k.toLowerCase();
              if ((lk.includes('dt') || lk.includes('date')) && v > 20000 && v < 80000) {
                cleaned[k] = formatDisplayDateDDMMYYYY(v);
              } else if ((lk.includes('tm') || lk.includes('time')) && v >= 0 && v < 1) {
                const totalMins = Math.round(v * 24 * 60);
                const hh = String(Math.floor(totalMins / 60) % 24).padStart(2, '0');
                const mm = String(totalMins % 60).padStart(2, '0');
                cleaned[k] = `${hh}:${mm}`;
              } else if (Math.abs(v) >= 1e7) {
                cleaned[k] = v.toFixed(0);
              } else {
                cleaned[k] = String(v);
              }
            } else {
              cleaned[k] = String(v ?? '').trim();
            }
          });
          return cleaned;
        });
      }
      const cappedRows = rows.slice(0, 30000);
      let c2025 = 0;
      let c2026 = 0;
      let dupCount = 0;
      const seenKeys = new Set();
      cappedRows.forEach((row) => {
        const ipRaw = String(row['IP NO'] || row['ipNumber'] || row['IP Number'] || '').trim();
        const digits = ipRaw.replace(/\D/g, '');
        let yr = '';
        if (digits) {
          const n = Number(digits);
          if (n > 20000) {
            yr = '2025';
            c2025 += 1;
          } else if (n > 0) {
            yr = '2026';
            c2026 += 1;
          }
        }
        if (ipRaw) {
          const key = `${yr}-${ipRaw}`;
          if (seenKeys.has(key)) dupCount += 1;
          else seenKeys.add(key);
        }
      });
      setUploadStats({ total: cappedRows.length, count2025: c2025, count2026: c2026, duplicates: dupCount });
      setParsedRows(cappedRows);
      setUploadProgress({
        percent: 0,
        total: cappedRows.length,
        processed: 0,
        saved: 0,
        failed: 0,
        status: 'IDLE',
      });
      if (rows.length > 30000) {
        setUploadError(`File contained ${rows.length.toLocaleString()} rows; capped to 30,000 rows for this upload.`);
      }
    } catch {
      setUploadError('Unable to read Excel file. Please select a valid .xlsx, .xls, or .csv file.');
      setParsedRows([]);
    }
  };

  const handleStartBulkUpload = async () => {
    if (parsedRows.length === 0 || uploading) return;
    uploadCancelledRef.current = false;
    setUploading(true);
    setUploadError('');

    const total = parsedRows.length;
    const chunkSize = 1000;
    let processed = 0;
    let saved = 0;
    let failed = 0;

    setUploadProgress({ percent: 0, total, processed: 0, saved: 0, failed: 0, status: 'UPLOADING' });

    for (let i = 0; i < total; i += chunkSize) {
      if (uploadCancelledRef.current) {
        setUploadProgress((prev) => ({ ...prev, status: 'CANCELLED' }));
        setUploadError(`Upload cancelled by user (${saved.toLocaleString()} rows saved before cancel).`);
        break;
      }
      const chunk = parsedRows.slice(i, i + chunkSize);
      try {
        const res = await fetch(`${API_BASE_URL}/api/old-inpatients/bulk-upload`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recordType: uploadType,
            autoAddYear: uploadType === 'DISCHARGE' ? dischargeAutoAddYear : true,
            fileName: selectedFileName,
            rows: chunk,
          }),
        });
        const data = await res.json().catch(() => null);
        if (res.ok && data?.success) {
          saved += Number(data.savedCount || chunk.length);
        } else {
          failed += chunk.length;
        }
      } catch {
        failed += chunk.length;
      }
      processed += chunk.length;
      const percent = Math.min(100, Math.round((processed / total) * 100));
      setUploadProgress({
        percent,
        total,
        processed,
        saved,
        failed,
        status: processed >= total ? (failed === 0 ? 'SUCCESS' : 'PARTIAL') : 'UPLOADING',
      });
    }

    setUploading(false);
    fetchSummary();
  };

  const handleDeleteAllDischargeRecords = async () => {
    if (deletingDischarge) return;
    if (!window.confirm('Are you sure you want to permanently delete all Discharge Records from PostgreSQL? Master Records and other modules will NOT be affected.')) {
      return;
    }
    setDeletingDischarge(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/old-inpatients/discharge-records`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setDeleteConfirmModal(data);
        setPage(0);
        fetchSummary();
        fetchRecords('DISCHARGE', searchYear, searchIpNo, searchQuery, 0);
      } else {
        alert(data.message || 'Failed to delete Discharge Records.');
      }
    } catch {
      alert('Network error while deleting Discharge Records.');
    } finally {
      setDeletingDischarge(false);
    }
  };

  const handleExportExcel = () => {
    const ws = XLSX.utils.json_to_sheet(
      records.map((r, i) => ({
        'Sl.No': page * 50 + i + 1,
        'Record Type': r.recordType || '',
        'IP Number': r.ipNumber || '',
        'Patient Name': r.patientName || '',
        Age: r.age || '',
        Gender: r.gender || '',
        'Mobile No': r.mobileNumber || '',
        'Ward Name': r.wardName || '',
        'Admission Date': r.admissionDate || '',
        'Discharge Date': r.dischargeDate || '',
        Diagnosis: r.diagnosis || '',
        Address: r.address || '',
        'Source File': r.sourceFileName || '',
      }))
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Old_Inpatient_Records');
    XLSX.writeFile(wb, `Old_Inpatient_Records_Page_${page + 1}.xlsx`);
  };

  const navItems = [
    { key: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard size={17} /> },
    { key: 'upload', label: 'Upload Excel', icon: <Upload size={17} /> },
    { key: 'master', label: 'Master Records', icon: <FileSpreadsheet size={17} /> },
    { key: 'discharge', label: 'Discharge Records', icon: <ClipboardList size={17} /> },
    { key: 'search', label: 'Patient Search', icon: <Search size={17} /> },
    { key: 'all', label: 'Old Inpatient Record', icon: <FolderOpen size={17} /> },
    { key: 'reports', label: 'Reports', icon: <BarChart3 size={17} /> },
    { key: 'settings', label: 'Settings', icon: <Settings size={17} /> },
  ];

  const renderRecordsTable = () => {
    const isDischargeTab = activeNav === 'discharge';
    const isSearchTab = activeNav === 'search';
    const combinedRefPreview = searchYear.trim() && searchIpNo.trim()
      ? `${searchYear.trim()}-${searchIpNo.trim()}`
      : '';

    return (
    <div style={{ backgroundColor: '#ffffff', borderRadius: '0.75rem', border: '1px solid #cbd5e1', padding: '1rem', boxShadow: '0 2px 8px rgba(0,0,0,0.05)' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', marginBottom: '0.9rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', flex: '1 1 560px' }}>
          {['2025', '2026', ''].map((yrOpt) => {
            const activeYr = searchYear === yrOpt;
            return (
              <button
                key={yrOpt || 'ALL'}
                type="button"
                onClick={() => {
                  setSearchYear(yrOpt);
                  setPage(0);
                }}
                style={{
                  padding: '0.48rem 0.85rem',
                  borderRadius: '0.45rem',
                  border: '1.5px solid #0f172a',
                  backgroundColor: activeYr ? '#0f172a' : '#f8fafc',
                  color: activeYr ? '#ffffff' : '#0f172a',
                  fontSize: '0.82rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                {yrOpt || 'All Years'}
              </button>
            );
          })}
          <input
            type="text"
            value={searchIpNo}
            onChange={(e) => {
              setSearchIpNo(e.target.value);
              setPage(0);
            }}
            placeholder="IP Number (e.g. 2006)"
            style={{ width: '150px', padding: '0.5rem 0.7rem', borderRadius: '0.5rem', border: '1.5px solid #1d4ed8', fontSize: '0.86rem', fontWeight: 800, color: '#0f172a' }}
          />
          {combinedRefPreview && (
            <span style={{ backgroundColor: '#dbeafe', color: '#1e3a8a', border: '1px solid #93c5fd', borderRadius: '0.4rem', padding: '0.35rem 0.65rem', fontSize: '0.8rem', fontWeight: 900 }}>
              {combinedRefPreview}
            </span>
          )}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flex: '1 1 200px' }}>
            <Search size={18} color="#1d4ed8" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(0);
              }}
              placeholder="Search by IP No / Patient Name / Village..."
              style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: '0.5rem', border: '1.5px solid #93c5fd', fontSize: '0.86rem', fontWeight: 600 }}
            />
          </div>
          <button
            type="button"
            onClick={() => {
              setSearchYear('');
              setSearchIpNo('');
              setSearchQuery('');
              setSelectedRecord(null);
              setPage(0);
            }}
            style={{ backgroundColor: '#16a34a', color: '#ffffff', border: 'none', borderRadius: '0.45rem', padding: '0.48rem 0.85rem', fontSize: '0.8rem', fontWeight: 800, cursor: 'pointer' }}
          >
            Clear
          </button>
          {selectedRecord && (
            <button
              type="button"
              onClick={() => setViewRecord(selectedRecord)}
              style={{ backgroundColor: '#0f3b7a', color: '#ffffff', border: 'none', borderRadius: '0.45rem', padding: '0.48rem 0.85rem', fontSize: '0.8rem', fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
            >
              <Eye size={14} /> Details
            </button>
          )}
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <span style={{ fontSize: '0.82rem', fontWeight: 700, color: '#334155' }}>
            Total Records: {totalElements.toLocaleString()}
          </span>
          <button
            type="button"
            onClick={handleExportExcel}
            style={{ backgroundColor: '#15803d', color: '#ffffff', border: 'none', borderRadius: '0.45rem', padding: '0.45rem 0.85rem', fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
          >
            <Download size={14} /> Export Excel
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            style={{ backgroundColor: '#0f3b7a', color: '#ffffff', border: 'none', borderRadius: '0.45rem', padding: '0.45rem 0.85rem', fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
          >
            <Printer size={14} /> Print
          </button>
        </div>
      </div>

      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.81rem' }}>
          <thead>
            {isDischargeTab ? (
              <tr style={{ backgroundColor: '#0b2f5c', color: '#ffffff' }}>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'center' }}>Sl.No</th>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'left' }}>IP Number</th>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'left' }}>Patient Name</th>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'left' }}>Ward Name</th>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'left' }}>Discharge Type</th>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'left' }}>Case Sheet Type</th>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'center' }}>MLC / NON-MLC Status</th>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'left' }}>Discharge Date</th>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'left' }}>Case Sheet Received Date</th>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'center' }}>Death Number</th>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'center' }}>MLC Number</th>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'center' }}>NON-MLC Number</th>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'center' }}>View</th>
              </tr>
            ) : isSearchTab ? (
              <tr style={{ backgroundColor: '#0b2f5c', color: '#ffffff' }}>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'center' }}>Sl.No</th>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'left' }}>IP Number</th>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'left' }}>Patient Name</th>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'left' }}>Admission Date</th>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'left' }}>Discharge Date</th>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'left' }}>Village Name</th>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'center' }}>MLC / NON-MLC / DEATH</th>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'center' }}>Death No</th>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'center' }}>MLC No</th>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'center' }}>NON-MLC No</th>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'center' }}>AR No</th>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'center' }}>Discharge Type</th>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'center' }}>Details</th>
              </tr>
            ) : (
              <tr style={{ backgroundColor: '#0b2f5c', color: '#ffffff' }}>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'center' }}>Sl.No</th>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'left' }}>IP Number</th>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'left' }}>Patient Name</th>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'center' }}>Age / Gender</th>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'left' }}>Ward Name</th>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'left' }}>Admission Date</th>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'left' }}>Discharge Date</th>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'center' }}>MLC / NON-MLC</th>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'left' }}>Diagnosis</th>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'center' }}>View</th>
              </tr>
            )}
          </thead>
          <tbody>
            {loadingRecords ? (
              <tr>
                <td colSpan={isDischargeTab ? 13 : 10} style={{ padding: '1.5rem', textAlign: 'center', color: '#64748b', fontWeight: 700 }}>
                  Loading Old Inpatient Records...
                </td>
              </tr>
            ) : records.length === 0 ? (
              <tr>
                <td colSpan={isDischargeTab ? 13 : 10} style={{ padding: '1.5rem', textAlign: 'center', color: '#64748b', fontWeight: 700 }}>
                  No records found. Upload an Excel file from the &quot;Upload Excel&quot; section.
                </td>
              </tr>
            ) : isSearchTab ? (
              <tr style={{ backgroundColor: '#0b2f5c', color: '#ffffff' }}>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'center' }}>Sl.No</th>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'left' }}>IP Number</th>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'left' }}>Patient Name</th>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'left' }}>Admission Date</th>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'left' }}>Discharge Date</th>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'left' }}>Village Name</th>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'center' }}>MLC / NON-MLC / DEATH</th>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'center' }}>Death No</th>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'center' }}>MLC No</th>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'center' }}>NON-MLC No</th>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'center' }}>AR No</th>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'center' }}>Discharge Type</th>
                <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'center' }}>Details</th>
              </tr>
            ) : (
              records.map((r, i) => {
                const admDate = resolveAdmissionDate(r);
                const disDate = resolveDischargeDate(r);
                const ipVal = resolveField(r, r.ipNumber, ['IP NO', 'inpatient_number', 'ipNumber']);
                const isDischargeRow = isDischargeTab || String(r.recordType || '').toUpperCase() === 'DISCHARGE';
                const recYear = isDischargeRow ? '' : classifyIpYear(ipVal, r);
                const ipWithYear = isDischargeRow
                  ? ipVal
                  : (recYear && ipVal !== '—' && !ipVal.includes(recYear) ? `${recYear} - ${ipVal}` : ipVal);
                const statusInfo = resolveSingleStatusAndNumbers(r);
                const disType = resolveField(r, r.dischargeStatus, ['Discharge Type', 'DISCHARGE', 'discharge_status']);
                const caseSheetType = resolveField(r, r.caseType, ['Case Sheet Type', 'CASE SHEET', 'case_sheet_status']);
                const recedDate = resolveCaseSheetReceivedDate(r);
                const village = resolveField(r, r.villageName, ['Village', 'village_name']);
                const arRaw = resolveField(r, r.accidentRegisterNumber, ['ARno', 'AR No', 'accident_register_number']);
                const arDisplay = arRaw === '0' ? '—' : arRaw;
                const isSelected = selectedRecord && selectedRecord.id === r.id;
                const rowBg = isSelected ? '#fef08a' : (i % 2 === 0 ? '#ffffff' : '#f8fafc');

                return isDischargeTab ? (
                  <tr key={r.id || i} style={{ backgroundColor: i % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                    <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', textAlign: 'center', fontWeight: 700 }}>{page * 50 + i + 1}</td>
                    <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', fontWeight: 900, color: '#0f3b7a', whiteSpace: 'nowrap' }}>{ipWithYear}</td>
                    <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', fontWeight: 800, color: '#0f172a' }}>{resolvePatientName(r)}</td>
                    <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', fontWeight: 700 }}>{resolveField(r, r.wardName, ['WARD NAME', 'ward_name', 'wardName'])}</td>
                    <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', fontWeight: 700 }}>{disType}</td>
                    <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', fontWeight: 700 }}>{caseSheetType}</td>
                    <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', textAlign: 'center' }}>{resolveMlcBadge(statusInfo.finalStatus)}</td>
                    <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', fontWeight: 800, color: '#1d4ed8', whiteSpace: 'nowrap' }}>{disDate}</td>
                    <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', fontWeight: 800, color: '#15803d', whiteSpace: 'nowrap' }}>{recedDate}</td>
                    <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', textAlign: 'center', fontWeight: 900, color: '#7f1d1d' }}>{statusInfo.deathNumber}</td>
                    <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', textAlign: 'center', fontWeight: 900, color: '#b91c1c' }}>{statusInfo.mlcNumber}</td>
                    <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', textAlign: 'center', fontWeight: 900, color: '#15803d' }}>{statusInfo.nonMlcNumber}</td>
                    <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', textAlign: 'center' }}>
                      <button
                        type="button"
                        onClick={() => setViewRecord(r)}
                        style={{ backgroundColor: '#1d4ed8', color: '#ffffff', border: 'none', borderRadius: '0.35rem', padding: '0.28rem 0.6rem', fontSize: '0.74rem', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                      >
                        <Eye size={13} /> Details
                      </button>
                    </td>
                  </tr>
                ) : isSearchTab ? (
                  <tr
                    key={r.id || i}
                    onClick={() => setSelectedRecord(r)}
                    style={{ backgroundColor: rowBg, cursor: 'pointer' }}
                  >
                    <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', textAlign: 'center', fontWeight: 700 }}>{page * 50 + i + 1}</td>
                    <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', fontWeight: 900, color: '#0f3b7a', whiteSpace: 'nowrap' }}>{ipWithYear}</td>
                    <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', fontWeight: 800, color: '#0f172a' }}>{resolvePatientName(r)}</td>
                    <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', fontWeight: 700, whiteSpace: 'nowrap' }}>{admDate}</td>
                    <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', fontWeight: 700, whiteSpace: 'nowrap' }}>{disDate}</td>
                    <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', fontWeight: 700 }}>{village}</td>
                    <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', textAlign: 'center' }}>{resolveMlcBadge(statusInfo.finalStatus)}</td>
                    <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', textAlign: 'center', fontWeight: 900, color: '#7f1d1d' }}>{statusInfo.deathNumber}</td>
                    <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', textAlign: 'center', fontWeight: 900, color: '#b91c1c' }}>{statusInfo.mlcNumber}</td>
                    <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', textAlign: 'center', fontWeight: 900, color: '#15803d' }}>{statusInfo.nonMlcNumber}</td>
                    <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', textAlign: 'center', fontWeight: 700 }}>{arDisplay}</td>
                    <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', textAlign: 'center', fontWeight: 700 }}>{disType}</td>
                    <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', textAlign: 'center' }}>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedRecord(r);
                          setViewRecord(r);
                        }}
                        style={{ backgroundColor: '#1d4ed8', color: '#ffffff', border: 'none', borderRadius: '0.35rem', padding: '0.28rem 0.6rem', fontSize: '0.74rem', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                      >
                        <Eye size={13} /> Details
                      </button>
                    </td>
                  </tr>
                ) : (
                  <tr key={r.id || i} style={{ backgroundColor: i % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                    <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', textAlign: 'center', fontWeight: 700 }}>{page * 50 + i + 1}</td>
                    <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', fontWeight: 900, color: '#0f3b7a', whiteSpace: 'nowrap' }}>{ipWithYear}</td>
                    <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', fontWeight: 800, color: '#0f172a' }}>{resolvePatientName(r)}</td>
                    <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', textAlign: 'center', whiteSpace: 'nowrap' }}>{[cleanDisplayValue(r.age), cleanDisplayValue(r.gender)].filter((v) => v !== '—').join(' / ') || '—'}</td>
                    <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', fontWeight: 700 }}>{resolveField(r, r.wardName, ['WARD NAME', 'ward_name', 'wardName'])}</td>
                    <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', fontWeight: 700, color: '#1d4ed8', whiteSpace: 'nowrap' }}>{admDate}</td>
                    <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', fontWeight: 700, color: '#15803d', whiteSpace: 'nowrap' }}>{disDate}</td>
                    <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', textAlign: 'center' }}>{resolveMlcBadge(statusInfo.finalStatus)}</td>
                    <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1' }}>{resolveDiagnosis(r)}</td>
                    <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', textAlign: 'center' }}>
                      <button
                        type="button"
                        onClick={() => setViewRecord(r)}
                        style={{ backgroundColor: '#1d4ed8', color: '#ffffff', border: 'none', borderRadius: '0.35rem', padding: '0.28rem 0.6rem', fontSize: '0.74rem', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                      >
                        <Eye size={13} /> Details
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.85rem' }}>
          <button
            type="button"
            disabled={page <= 0}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            style={{ padding: '0.4rem 0.85rem', borderRadius: '0.4rem', border: '1px solid #cbd5e1', backgroundColor: '#f8fafc', fontWeight: 700, cursor: page <= 0 ? 'not-allowed' : 'pointer' }}
          >
            Previous
          </button>
          <span style={{ fontSize: '0.82rem', fontWeight: 700 }}>
            Page {page + 1} of {totalPages}
          </span>
          <button
            type="button"
            disabled={page + 1 >= totalPages}
            onClick={() => setPage((p) => p + 1)}
            style={{ padding: '0.4rem 0.85rem', borderRadius: '0.4rem', border: '1px solid #cbd5e1', backgroundColor: '#f8fafc', fontWeight: 700, cursor: page + 1 >= totalPages ? 'not-allowed' : 'pointer' }}
          >
            Next
          </button>
        </div>
      )}
    </div>
    );
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', backgroundColor: '#f1f5f9', fontFamily: 'Segoe UI, sans-serif' }}>
      {/* Top Header */}
      <header style={{ backgroundColor: '#0b2f5c', color: '#ffffff', padding: '0.65rem 1.25rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', boxShadow: '0 2px 8px rgba(0,0,0,0.2)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
          <img src="/tn_logo.png" alt="GH Emblem" style={{ width: '42px', height: '42px', borderRadius: '50%', backgroundColor: '#ffffff', objectFit: 'contain', padding: '2px' }} />
          <div>
            <div style={{ fontSize: '1.15rem', fontWeight: 800 }}>Government Hospital, Virudhachalam</div>
            <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#facc15' }}>Old Inpatient Record Management System</div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          {selectedRecord && (() => {
            const selIp = resolveField(selectedRecord, selectedRecord.ipNumber, ['IP NO', 'inpatient_number', 'ipNumber']);
            const isDis = String(selectedRecord.recordType || '').toUpperCase() === 'DISCHARGE';
            const selYr = isDis ? '' : classifyIpYear(selIp, selectedRecord);
            const selIpDisplay = selYr && selIp !== '—' && !selIp.includes(selYr) ? `${selYr}-${selIp}` : selIp;
            return (
              <div style={{ border: '1.5px solid #facc15', borderRadius: '999px', padding: '0.32rem 0.95rem', backgroundColor: '#0f294a', fontSize: '0.84rem', fontWeight: 900, color: '#ffffff' }}>
                Selected IP : <span style={{ color: '#facc15' }}>{selIpDisplay} – {resolvePatientName(selectedRecord)}</span>
              </div>
            );
          })()}
          <button
            type="button"
            onClick={() => navigate('/departments')}
            style={{ backgroundColor: 'rgba(255,255,255,0.14)', color: '#ffffff', border: '1px solid rgba(255,255,255,0.3)', borderRadius: '0.45rem', padding: '0.4rem 0.85rem', fontWeight: 700, fontSize: '0.82rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
          >
            <Home size={15} /> Home
          </button>
          <span style={{ backgroundColor: '#1e3a8a', padding: '0.4rem 0.85rem', borderRadius: '999px', fontSize: '0.82rem', fontWeight: 700 }}>
            Admin
          </span>
        </div>
      </header>

      <div style={{ display: 'flex', flex: 1 }}>
        {/* Left Sidebar */}
        <aside style={{ width: '230px', backgroundColor: '#0f294a', color: '#e2e8f0', padding: '1rem 0.75rem', display: 'flex', flexDirection: 'column', gap: '0.35rem', flexShrink: 0 }}>
          {navItems.map((item) => {
            const active = activeNav === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setActiveNav(item.key);
                  setPage(0);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.65rem',
                  padding: '0.65rem 0.85rem',
                  borderRadius: '0.5rem',
                  border: 'none',
                  backgroundColor: active ? '#1d4ed8' : 'transparent',
                  color: active ? '#ffffff' : '#cbd5e1',
                  fontWeight: active ? 800 : 600,
                  fontSize: '0.86rem',
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </aside>

        {/* Main Content */}
        <main style={{ flex: 1, padding: '1.25rem', overflowY: 'auto' }}>
          {activeNav === 'dashboard' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
              <div style={{ backgroundColor: '#ffffff', padding: '1.25rem', borderRadius: '0.75rem', border: '1px solid #cbd5e1' }}>
                <div style={{ fontSize: '0.85rem', fontWeight: 700, color: '#64748b' }}>Total Old Inpatient Records</div>
                <div style={{ fontSize: '2rem', fontWeight: 900, color: '#0b2f5c', marginTop: '0.35rem' }}>{summary.totalCount.toLocaleString()}</div>
              </div>
              <div style={{ backgroundColor: '#eff6ff', padding: '1.25rem', borderRadius: '0.75rem', border: '1px solid #93c5fd' }}>
                <div style={{ fontSize: '0.85rem', fontWeight: 700, color: '#1e40af' }}>Master Admission Records</div>
                <div style={{ fontSize: '2rem', fontWeight: 900, color: '#1d4ed8', marginTop: '0.35rem' }}>{summary.masterCount.toLocaleString()}</div>
              </div>
              <div style={{ backgroundColor: '#f0fdf4', padding: '1.25rem', borderRadius: '0.75rem', border: '1px solid #86efac' }}>
                <div style={{ fontSize: '0.85rem', fontWeight: 700, color: '#166534' }}>Discharge Records</div>
                <div style={{ fontSize: '2rem', fontWeight: 900, color: '#15803d', marginTop: '0.35rem' }}>{summary.dischargeCount.toLocaleString()}</div>
              </div>
            </div>
          )}

          {activeNav === 'upload' && (
            <div style={{ backgroundColor: '#ffffff', borderRadius: '0.85rem', border: '1px solid #cbd5e1', padding: '1.25rem', boxShadow: '0 4px 12px rgba(0,0,0,0.05)' }}>
              {/* Title Bar */}
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', marginBottom: '1rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', fontSize: '1.3rem', fontWeight: 900, color: '#0b2f5c' }}>
                  <Upload size={24} color="#1d4ed8" />
                  <span>Bulk Excel Upload</span>
                </div>
                <div style={{ backgroundColor: '#fef3c7', border: '1.5px solid #f59e0b', borderRadius: '0.5rem', padding: '0.4rem 0.9rem', fontSize: '0.85rem', fontWeight: 800, color: '#0f172a', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <Database size={16} color="#b45309" />
                  <span>Bulk Upload : Up to <strong style={{ color: '#dc2626' }}>30,000</strong> Rows in One Time</span>
                </div>
              </div>

              {/* Radio Cards: Master Excel vs Discharge Excel */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '0.85rem', marginBottom: '1rem' }}>
                <label
                  onClick={() => setUploadType('MASTER')}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.75rem',
                    padding: '0.85rem 1rem',
                    borderRadius: '0.65rem',
                    border: `2px solid ${uploadType === 'MASTER' ? '#1d4ed8' : '#cbd5e1'}`,
                    backgroundColor: uploadType === 'MASTER' ? '#1d4ed8' : '#f8fafc',
                    color: uploadType === 'MASTER' ? '#ffffff' : '#0f172a',
                    cursor: 'pointer',
                    fontWeight: 800,
                  }}
                >
                  <input type="radio" name="oldUploadType" checked={uploadType === 'MASTER'} onChange={() => setUploadType('MASTER')} />
                  <FileSpreadsheet size={24} />
                  <div>
                    <div style={{ fontSize: '0.96rem' }}>Upload Master Excel</div>
                    <div style={{ fontSize: '0.78rem', opacity: 0.9 }}>(Patient Admission Record)</div>
                  </div>
                </label>

                <label
                  onClick={() => setUploadType('DISCHARGE')}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.75rem',
                    padding: '0.85rem 1rem',
                    borderRadius: '0.65rem',
                    border: `2px solid ${uploadType === 'DISCHARGE' ? '#1d4ed8' : '#cbd5e1'}`,
                    backgroundColor: uploadType === 'DISCHARGE' ? '#1d4ed8' : '#f8fafc',
                    color: uploadType === 'DISCHARGE' ? '#ffffff' : '#0f172a',
                    cursor: 'pointer',
                    fontWeight: 800,
                  }}
                >
                  <input type="radio" name="oldUploadType" checked={uploadType === 'DISCHARGE'} onChange={() => setUploadType('DISCHARGE')} />
                  <FileSpreadsheet size={24} />
                  <div>
                    <div style={{ fontSize: '0.96rem' }}>Upload Discharge Excel</div>
                    <div style={{ fontSize: '0.78rem', opacity: 0.9 }}>(Patient Discharge Record)</div>
                  </div>
                </label>
              </div>

              {/* File Selection Box */}
              <div style={{ border: '2px dashed #93c5fd', borderRadius: '0.75rem', backgroundColor: '#f8fafc', padding: '1.15rem', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '1rem', marginBottom: '0.9rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
                  <FileSpreadsheet size={42} color="#15803d" />
                  <div>
                    <div style={{ fontSize: '1rem', fontWeight: 900, color: '#0f172a' }}>
                      {selectedFileName || 'No Excel file selected yet'}
                    </div>
                    {selectedFileName && (
                      <>
                        <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#15803d', display: 'flex', alignItems: 'center', gap: '4px', marginTop: '2px' }}>
                          <CheckCircle2 size={14} /> File Selected Successfully
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', marginTop: '6px' }}>
                          <span style={{ backgroundColor: '#fee2e2', border: '1px solid #fca5a5', borderRadius: '0.4rem', padding: '2px 10px', fontSize: '0.8rem', fontWeight: 800, color: '#b91c1c' }}>
                            Total Rows in File : {parsedRows.length.toLocaleString()}
                          </span>
                          <span style={{ backgroundColor: '#fef3c7', border: '1px solid #fcd34d', borderRadius: '0.4rem', padding: '2px 10px', fontSize: '0.8rem', fontWeight: 800, color: '#92400e' }}>
                            2025 (&gt;20,000) : {uploadStats.count2025.toLocaleString()}
                          </span>
                          <span style={{ backgroundColor: '#dbeafe', border: '1px solid #93c5fd', borderRadius: '0.4rem', padding: '2px 10px', fontSize: '0.8rem', fontWeight: 800, color: '#1e3a8a' }}>
                            2026 (&le;20,000) : {uploadStats.count2026.toLocaleString()}
                          </span>
                          <span style={{ backgroundColor: uploadStats.duplicates > 0 ? '#fef2f2' : '#dcfce7', border: `1px solid ${uploadStats.duplicates > 0 ? '#fca5a5' : '#86efac'}`, borderRadius: '0.4rem', padding: '2px 10px', fontSize: '0.8rem', fontWeight: 800, color: uploadStats.duplicates > 0 ? '#b91c1c' : '#166534' }}>
                            Duplicate Year+IP : {uploadStats.duplicates.toLocaleString()}
                          </span>
                        </div>
                      </>
                    )}
                  </div>
                </div>
                <div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    onChange={handleFileChange}
                    style={{ display: 'none' }}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    style={{ backgroundColor: '#1d4ed8', color: '#ffffff', border: 'none', borderRadius: '0.5rem', padding: '0.65rem 1.2rem', fontSize: '0.88rem', fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                  >
                    <FolderOpen size={17} /> Choose Excel File
                  </button>
                </div>
              </div>

              {/* Validation Info Pills */}
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '0.85rem', marginBottom: '1rem', fontSize: '0.8rem', fontWeight: 700, color: '#166534' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}><CheckCircle2 size={15} color="#16a34a" /> Empty Fields Allowed</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}><CheckCircle2 size={15} color="#16a34a" /> No Mandatory Validation</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}><CheckCircle2 size={15} color="#16a34a" /> All {parsedRows.length > 0 ? parsedRows.length.toLocaleString() : '30,000'} Rows Will Be Uploaded</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}><CheckCircle2 size={15} color="#16a34a" /> Original Data Will Be Preserved</span>
              </div>

              {uploadError && (
                <div style={{ backgroundColor: '#fef2f2', border: '1px solid #fca5a5', color: '#b91c1c', padding: '0.65rem 1rem', borderRadius: '0.5rem', marginBottom: '0.9rem', fontWeight: 700, fontSize: '0.85rem' }}>
                  {uploadError}
                </div>
              )}

              {uploadType === 'DISCHARGE' && (
                <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '0.85rem' }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '0.5rem', padding: '0.45rem 0.9rem', fontSize: '0.82rem', fontWeight: 700, color: '#0f172a', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={dischargeAutoAddYear}
                      onChange={(e) => setDischargeAutoAddYear(e.target.checked)}
                    />
                    <span>Optional: Auto-Add Year (2025 / 2026) to Discharge IP Number (Default: OFF)</span>
                  </label>
                </div>
              )}

              {/* Start Bulk Upload + Cancel (during upload only) */}
              <div style={{ textAlign: 'center', marginBottom: '1.15rem', display: 'flex', justifyContent: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  disabled={parsedRows.length === 0 || uploading}
                  onClick={handleStartBulkUpload}
                  style={{
                    backgroundColor: parsedRows.length === 0 || uploading ? '#94a3b8' : '#15803d',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '0.55rem',
                    padding: '0.75rem 1.8rem',
                    fontSize: '0.96rem',
                    fontWeight: 900,
                    cursor: parsedRows.length === 0 || uploading ? 'not-allowed' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '8px',
                    boxShadow: '0 4px 12px rgba(21,128,61,0.3)',
                  }}
                >
                  <Upload size={18} />
                  <span>{uploading ? `Uploading (${uploadProgress.percent}%)...` : `Start Bulk Upload (${parsedRows.length.toLocaleString()} Rows)`}</span>
                </button>
                {uploading && (
                  <button
                    type="button"
                    onClick={() => { uploadCancelledRef.current = true; }}
                    style={{
                      backgroundColor: '#dc2626',
                      color: '#ffffff',
                      border: 'none',
                      borderRadius: '0.55rem',
                      padding: '0.75rem 1.4rem',
                      fontSize: '0.94rem',
                      fontWeight: 900,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                    }}
                  >
                    <XCircle size={18} /> Cancel Upload
                  </button>
                )}
              </div>

              {/* Upload Progress Panel */}
              <div style={{ border: '1.5px solid #cbd5e1', borderRadius: '0.75rem', padding: '1rem', backgroundColor: '#f8fafc' }}>
                <div style={{ fontSize: '0.95rem', fontWeight: 900, color: '#0b2f5c', marginBottom: '0.65rem' }}>Upload Progress</div>
                <div style={{ width: '100%', height: '22px', backgroundColor: '#e2e8f0', borderRadius: '999px', overflow: 'hidden', marginBottom: '0.9rem' }}>
                  <div
                    style={{
                      width: `${uploadProgress.percent}%`,
                      height: '100%',
                      background: 'linear-gradient(90deg, #16a34a 0%, #22c55e 100%)',
                      color: '#ffffff',
                      fontSize: '0.76rem',
                      fontWeight: 900,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      transition: 'width 0.2s ease',
                    }}
                  >
                    {uploadProgress.percent > 0 ? `${uploadProgress.percent}%` : ''}
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.75rem', marginBottom: '0.9rem' }}>
                  <div style={{ backgroundColor: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '0.5rem', padding: '0.65rem 0.9rem', display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                    <FileText size={22} color="#1d4ed8" />
                    <div>
                      <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#475569' }}>Total Rows</div>
                      <div style={{ fontSize: '1.15rem', fontWeight: 900, color: '#0f172a' }}>{uploadProgress.total.toLocaleString()}</div>
                    </div>
                  </div>
                  <div style={{ backgroundColor: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '0.5rem', padding: '0.65rem 0.9rem', display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                    <CheckCircle2 size={22} color="#16a34a" />
                    <div>
                      <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#475569' }}>Processed</div>
                      <div style={{ fontSize: '1.15rem', fontWeight: 900, color: '#0f172a' }}>{uploadProgress.processed.toLocaleString()}</div>
                    </div>
                  </div>
                  <div style={{ backgroundColor: '#f0fdf4', border: '1px solid #86efac', borderRadius: '0.5rem', padding: '0.65rem 0.9rem', display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                    <Database size={22} color="#15803d" />
                    <div>
                      <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#475569' }}>Successfully Saved</div>
                      <div style={{ fontSize: '1.15rem', fontWeight: 900, color: '#15803d' }}>{uploadProgress.saved.toLocaleString()}</div>
                    </div>
                  </div>
                  <div style={{ backgroundColor: '#fef2f2', border: '1px solid #fecaca', borderRadius: '0.5rem', padding: '0.65rem 0.9rem', display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                    <XCircle size={22} color="#dc2626" />
                    <div>
                      <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#475569' }}>Failed Rows</div>
                      <div style={{ fontSize: '1.15rem', fontWeight: 900, color: '#dc2626' }}>{uploadProgress.failed.toLocaleString()}</div>
                    </div>
                  </div>
                </div>

                {uploadProgress.status === 'SUCCESS' && (
                  <div style={{ backgroundColor: '#dcfce7', border: '1.5px solid #22c55e', borderRadius: '0.6rem', padding: '0.85rem 1rem', textAlign: 'center', color: '#14532d' }}>
                    <div style={{ fontSize: '1.05rem', fontWeight: 900, display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                      <CheckCircle2 size={20} color="#16a34a" /> BULK EXCEL UPLOAD COMPLETED SUCCESSFULLY!
                    </div>
                    <div style={{ fontSize: '0.85rem', fontWeight: 800, marginTop: '4px' }}>
                      Total Excel Rows : {uploadProgress.total.toLocaleString()} &nbsp;|&nbsp; Total SQL Records Saved : {uploadProgress.saved.toLocaleString()} &nbsp;|&nbsp; Upload Status : SUCCESS
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {(activeNav === 'master' || activeNav === 'discharge' || activeNav === 'search' || activeNav === 'all' || activeNav === 'reports') &&
            renderRecordsTable()}

          {activeNav === 'settings' && (
            <div style={{ backgroundColor: '#ffffff', borderRadius: '0.75rem', border: '1px solid #cbd5e1', padding: '1.25rem' }}>
              <h3 style={{ margin: '0 0 0.5rem', color: '#0b2f5c' }}>Old Inpatient Record Settings</h3>
              <p style={{ margin: 0, fontSize: '0.88rem', color: '#475569' }}>
                All uploaded Master and Discharge Excel rows are stored in the dedicated <code>old_inpatient_records</code> PostgreSQL table without affecting live hospital admission or discharge tables.
              </p>
            </div>
          )}
        </main>
      </div>

      {/* Permanent Deletion Confirmation Modal */}
      {deleteConfirmModal && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15,23,42,0.65)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999 }}>
          <div style={{ backgroundColor: '#ffffff', borderRadius: '0.85rem', width: '92%', maxWidth: '460px', border: '2px solid #16a34a', overflow: 'hidden', boxShadow: '0 20px 50px rgba(0,0,0,0.35)' }}>
            <div style={{ backgroundColor: '#15803d', color: '#ffffff', padding: '0.9rem 1.25rem', fontWeight: 900, fontSize: '1.05rem', textAlign: 'center' }}>
              {deleteConfirmModal.status || 'PERMANENT DELETION COMPLETED'}
            </div>
            <div style={{ padding: '1.15rem 1.35rem', fontSize: '0.88rem', color: '#0f172a', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <div><strong>Module:</strong> {deleteConfirmModal.module}</div>
              <div><strong>Previous Records:</strong> {Number(deleteConfirmModal.previousRecords || 0).toLocaleString()}</div>
              <div><strong>Deleted Records:</strong> {Number(deleteConfirmModal.deletedRecords || 0).toLocaleString()}</div>
              <div><strong>Remaining Records:</strong> {Number(deleteConfirmModal.remainingRecords || 0).toLocaleString()}</div>
              <div><strong>Database:</strong> {deleteConfirmModal.database || 'PostgreSQL'}</div>
              <div><strong>Status:</strong> <span style={{ color: '#15803d', fontWeight: 900 }}>{deleteConfirmModal.status}</span></div>
              <div style={{ textAlign: 'center', marginTop: '0.75rem' }}>
                <button
                  type="button"
                  onClick={() => setDeleteConfirmModal(null)}
                  style={{ backgroundColor: '#15803d', color: '#ffffff', border: 'none', borderRadius: '0.45rem', padding: '0.5rem 1.5rem', fontWeight: 800, cursor: 'pointer' }}
                >
                  OK
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Record Detail Modal (High Contrast Table Format — No Raw JSON) */}
      {viewRecord && (() => {
        const admDate = resolveAdmissionDate(viewRecord);
        const disDate = resolveDischargeDate(viewRecord);
        const ipRaw = resolveField(viewRecord, viewRecord.ipNumber, ['IP NO', 'inpatient_number', 'ipNumber']);
        const isDischargeRow = String(viewRecord.recordType || '').toUpperCase() === 'DISCHARGE';
        const recYear = isDischargeRow
          ? ''
          : (extractYearFromDate(admDate) || extractYearFromDate(disDate));
        const ipFull = isDischargeRow
          ? ipRaw
          : (recYear && ipRaw !== '—' && !ipRaw.includes(recYear) ? `${recYear} - ${ipRaw}` : ipRaw);
        const statusInfo = resolveSingleStatusAndNumbers(viewRecord);
        const detailRows = [
          ['IP Number (Year - IP NO)', ipFull, true],
          ['Patient Name', resolvePatientName(viewRecord), true],
          ['Age / Gender', [cleanDisplayValue(viewRecord.age), cleanDisplayValue(viewRecord.gender)].filter((v) => v !== '—').join(' / ') || '—', true],
          ['Ward Name', resolveField(viewRecord, viewRecord.wardName, ['WARD NAME', 'ward_name', 'wardName']), true],
          ['Admission Date', admDate, true],
          ['Discharge Date', disDate, true],
          ['Case Sheet Received Date', resolveCaseSheetReceivedDate(viewRecord), true],
          ['Aadhaar Number', resolveField(viewRecord, viewRecord.aadhaarNumber, ['AatharNo', 'aadhaar_number', 'aadhaarNumber']), true],
          ['Village Name / Native Place', resolveField(viewRecord, viewRecord.villageName, ['Village', 'village_name']), true],
          ['MLC / NON-MLC / DEATH Status', resolveMlcBadge(statusInfo.finalStatus), true],
          ['Death Number', statusInfo.deathNumber, true],
          ['MLC Number', statusInfo.mlcNumber, true],
          ['NON-MLC Number', statusInfo.nonMlcNumber, true],
          ['Discharge Type', resolveField(viewRecord, viewRecord.dischargeStatus, ['Discharge Type', 'DISCHARGE', 'discharge_status']), false],
          ['Discharge Diagnosis', resolveDiagnosis(viewRecord), false],
          ['Mobile Number', resolveField(viewRecord, viewRecord.mobileNumber, ['mobileNo', 'mobile_number', 'mobileNumber']), false],
          ["Mother's Name / Care of", [resolveField(viewRecord, viewRecord.motherName, ['MotherN', 'mother_name']), resolveField(viewRecord, viewRecord.relationName, ['CoP', 'care_of', 'relationName'])].filter((v) => v !== '—').join(' / ') || '—', false],
          ['Taluk / District', [resolveField(viewRecord, viewRecord.talukName, ['Taluk', 'taluk_name']), resolveField(viewRecord, viewRecord.districtName, ['District', 'district_name'])].filter((v) => v !== '—').join(', ') || '—', false],
          ['Street / Residential Ward', [resolveField(viewRecord, viewRecord.streetName, ['Street', 'street_name']), resolveField(viewRecord, viewRecord.residentialWardName, ['WardName', 'residential_ward_name'])].filter((v) => v !== '—').join(', ') || '—', false],
          ['Occupation / Annual Income', [resolveField(viewRecord, viewRecord.occupation, ['Occupation', 'occupation']), resolveField(viewRecord, viewRecord.annualIncome, ['Income', 'annual_income'])].filter((v) => v !== '—').join(' / ') || '—', false],
          ['Outpatient No (OPno) / Inpatient ID', [resolveField(viewRecord, viewRecord.opNumber, ['OPno', 'outpatient_number', 'opNumber']), resolveField(viewRecord, viewRecord.inpatientId, ['IPID1', 'inpatient_id'])].filter((v) => v !== '—').join(' / ') || '—', false],
          ['Admission Time / Case Sheet / Death', [resolveField(viewRecord, viewRecord.admissionTime, ['AdmnTm', 'admission_time']), resolveField(viewRecord, viewRecord.caseSheetStatus, ['CASE SHEET', 'case_sheet_status']), resolveField(viewRecord, viewRecord.deathStatus, ['Death', 'death_status'])].filter((v) => v !== '—').join(' | ') || '—', false],
          ['Accident Register No (ARno)', resolveField(viewRecord, viewRecord.accidentRegisterNumber, ['ARno', 'accident_register_number']), false],
          ['Source File', viewRecord.sourceFileName || '—', false],
        ];
        return (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15,23,42,0.65)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999 }}>
          <div style={{ backgroundColor: '#ffffff', borderRadius: '0.85rem', width: '94%', maxWidth: '760px', maxHeight: '88vh', overflowY: 'auto', padding: '1.35rem', border: '2px solid #0b2f5c', boxShadow: '0 20px 50px rgba(0,0,0,0.35)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '2px solid #0b2f5c', paddingBottom: '0.65rem', marginBottom: '0.9rem' }}>
              <h3 style={{ margin: 0, color: '#0b2f5c', fontSize: '1.1rem', fontWeight: 900 }}>Old Inpatient Record Details — IP: {ipFull}</h3>
              <button type="button" onClick={() => setViewRecord(null)} style={{ background: '#fee2e2', color: '#b91c1c', border: 'none', borderRadius: '0.4rem', padding: '4px', cursor: 'pointer', display: 'flex' }}>
                <X size={20} />
              </button>
            </div>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.86rem' }}>
              <tbody>
                {detailRows.map(([label, value, highlight], idx) => (
                  <tr key={label} style={{ backgroundColor: highlight ? '#eff6ff' : idx % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                    <td style={{ padding: '0.5rem 0.75rem', border: '1px solid #cbd5e1', fontWeight: 800, color: '#334155', width: '38%' }}>{label}</td>
                    <td style={{ padding: '0.5rem 0.75rem', border: '1px solid #cbd5e1', fontWeight: highlight ? 900 : 700, color: '#0f172a' }}>{value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        );
      })()}
    </div>
  );
};

export default OldPatientDashboard;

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

const resolveAdmissionDate = (r) =>
  r?.admissionDate || extractFromRawJson(r?.rawRowJson, ['AdmnDt', 'admission_date', 'admissionDate', 'Admission Date', 'Date of Admission', 'DOA', 'Admitted Date']) || '—';

const resolveDischargeDate = (r) =>
  r?.dischargeDate || extractFromRawJson(r?.rawRowJson, ['DISCHARGE_1', 'discharge_date', 'dischargeDate', 'Discharge Date', 'Date of Discharge', 'DOD', 'Discharged Date']) || '—';

const resolveDiagnosis = (r) =>
  r?.diagnosis || extractFromRawJson(r?.rawRowJson, ['diagnosis', 'Diagnosis', 'Clinical Diagnosis', 'Provisional Diagnosis']) || '—';

const resolveField = (r, directVal, keys) =>
  directVal || extractFromRawJson(r?.rawRowJson, keys) || '—';

const OldPatientDashboard = () => {
  const navigate = useNavigate();
  const fileInputRef = useRef(null);

  const [activeNav, setActiveNav] = useState('upload'); // 'dashboard' | 'upload' | 'master' | 'discharge' | 'search' | 'all' | 'reports' | 'settings'
  const [summary, setSummary] = useState({ totalCount: 0, masterCount: 0, dischargeCount: 0 });

  // Bulk Excel Upload state (supports up to 30,000 rows in one time)
  const [uploadType, setUploadType] = useState('MASTER'); // 'MASTER' | 'DISCHARGE'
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

  // Records listing & search state
  const [records, setRecords] = useState([]);
  const [loadingRecords, setLoadingRecords] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [totalElements, setTotalElements] = useState(0);
  const [viewRecord, setViewRecord] = useState(null);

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

  const fetchRecords = useCallback(async (typeFilter = 'ALL', q = '', pageNum = 0) => {
    setLoadingRecords(true);
    try {
      const params = new URLSearchParams({
        recordType: typeFilter,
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
      fetchRecords('MASTER', searchQuery, page);
    } else if (activeNav === 'discharge') {
      fetchRecords('DISCHARGE', searchQuery, page);
    } else if (activeNav === 'all' || activeNav === 'search' || activeNav === 'reports') {
      fetchRecords('ALL', searchQuery, page);
    }
  }, [activeNav, searchQuery, page, fetchRecords]);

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
      const rows = XLSX.utils.sheet_to_json(sheet, { defval: '', raw: false });
      const cappedRows = rows.slice(0, 30000);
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
    setUploading(true);
    setUploadError('');

    const total = parsedRows.length;
    const chunkSize = 1000;
    let processed = 0;
    let saved = 0;
    let failed = 0;

    setUploadProgress({ percent: 0, total, processed: 0, saved: 0, failed: 0, status: 'UPLOADING' });

    for (let i = 0; i < total; i += chunkSize) {
      const chunk = parsedRows.slice(i, i + chunkSize);
      try {
        const res = await fetch(`${API_BASE_URL}/api/old-inpatients/bulk-upload`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recordType: uploadType,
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

  const renderRecordsTable = () => (
    <div style={{ backgroundColor: '#ffffff', borderRadius: '0.75rem', border: '1px solid #cbd5e1', padding: '1rem', boxShadow: '0 2px 8px rgba(0,0,0,0.05)' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', marginBottom: '0.9rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flex: '1 1 280px' }}>
          <Search size={18} color="#1d4ed8" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setPage(0);
            }}
            placeholder="Search by IP Number, Patient Name, Mobile, Ward, Diagnosis..."
            style={{ width: '100%', maxWidth: '420px', padding: '0.5rem 0.75rem', borderRadius: '0.5rem', border: '1.5px solid #93c5fd', fontSize: '0.86rem', fontWeight: 600 }}
          />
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
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
          <thead>
            <tr style={{ backgroundColor: '#0b2f5c', color: '#ffffff' }}>
              <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'center' }}>Sl.No</th>
              <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'center' }}>Type</th>
              <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'left' }}>IP Number</th>
              <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'left' }}>Patient Name</th>
              <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'center' }}>Age / Gender</th>
              <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'left' }}>Ward</th>
              <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'left' }}>Admission Date</th>
              <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'left' }}>Discharge Date</th>
              <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'left' }}>Diagnosis</th>
              <th style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'center' }}>View</th>
            </tr>
          </thead>
          <tbody>
            {loadingRecords ? (
              <tr>
                <td colSpan={10} style={{ padding: '1.5rem', textAlign: 'center', color: '#64748b', fontWeight: 700 }}>
                  Loading Old Inpatient Records...
                </td>
              </tr>
            ) : records.length === 0 ? (
              <tr>
                <td colSpan={10} style={{ padding: '1.5rem', textAlign: 'center', color: '#64748b', fontWeight: 700 }}>
                  No records found. Upload an Excel file from the &quot;Upload Excel&quot; section.
                </td>
              </tr>
            ) : (
              records.map((r, i) => (
                <tr key={r.id || i} style={{ backgroundColor: i % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                  <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', textAlign: 'center', fontWeight: 700 }}>{page * 50 + i + 1}</td>
                  <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', textAlign: 'center' }}>
                    <span style={{ padding: '2px 8px', borderRadius: '999px', fontSize: '0.72rem', fontWeight: 800, backgroundColor: r.recordType === 'DISCHARGE' ? '#fef3c7' : '#dbeafe', color: r.recordType === 'DISCHARGE' ? '#92400e' : '#1e3a8a' }}>
                      {r.recordType}
                    </span>
                  </td>
                  <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', fontWeight: 800, color: '#0f3b7a' }}>{r.ipNumber || '—'}</td>
                  <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', fontWeight: 700 }}>{resolvePatientName(r)}</td>
                  <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', textAlign: 'center' }}>{[r.age, r.gender].filter(Boolean).join(' / ') || '—'}</td>
                  <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1' }}>{r.wardName || '—'}</td>
                  <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1' }}>{resolveAdmissionDate(r)}</td>
                  <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1' }}>{resolveDischargeDate(r)}</td>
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
              ))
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
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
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
                        <div style={{ display: 'inline-block', marginTop: '4px', backgroundColor: '#fee2e2', border: '1px solid #fca5a5', borderRadius: '0.4rem', padding: '2px 10px', fontSize: '0.8rem', fontWeight: 800, color: '#b91c1c' }}>
                          Total Rows in File : {parsedRows.length.toLocaleString()}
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

              {/* Start Bulk Upload Button */}
              <div style={{ textAlign: 'center', marginBottom: '1.15rem' }}>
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

      {/* Record Detail Modal */}
      {viewRecord && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15,23,42,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999 }}>
          <div style={{ backgroundColor: '#ffffff', borderRadius: '0.75rem', width: '92%', maxWidth: '640px', maxHeight: '85vh', overflowY: 'auto', padding: '1.25rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #e2e8f0', paddingBottom: '0.6rem', marginBottom: '0.9rem' }}>
              <h3 style={{ margin: 0, color: '#0b2f5c' }}>Old Inpatient Record Details</h3>
              <button type="button" onClick={() => setViewRecord(null)} style={{ background: 'none', border: 'none', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem', fontSize: '0.84rem' }}>
              <div><strong>Inpatient Number (IP NO):</strong> {resolveField(viewRecord, viewRecord.ipNumber, ['IP NO', 'inpatient_number', 'ipNumber'])}</div>
              <div><strong>Inpatient ID (IPID1):</strong> {resolveField(viewRecord, viewRecord.inpatientId, ['IPID1', 'inpatient_id'])}</div>
              <div><strong>Outpatient Number (OPno):</strong> {resolveField(viewRecord, viewRecord.opNumber, ['OPno', 'outpatient_number', 'opNumber'])}</div>
              <div><strong>Patient Name:</strong> {resolvePatientName(viewRecord)}</div>
              <div><strong>Mother&apos;s Name (MotherN):</strong> {resolveField(viewRecord, viewRecord.motherName, ['MotherN', 'mother_name'])}</div>
              <div><strong>Care of (CoP):</strong> {resolveField(viewRecord, viewRecord.relationName, ['CoP', 'care_of', 'relationName'])}</div>
              <div><strong>Age / Gender:</strong> {[viewRecord.age, viewRecord.gender].filter(Boolean).join(' / ') || '—'}</div>
              <div><strong>Mobile Number (mobileNo):</strong> {resolveField(viewRecord, viewRecord.mobileNumber, ['mobileNo', 'mobile_number', 'mobileNumber'])}</div>
              <div><strong>Aadhaar Number (AatharNo):</strong> {resolveField(viewRecord, viewRecord.aadhaarNumber, ['AatharNo', 'aadhaar_number', 'aadhaarNumber'])}</div>
              <div><strong>Ward Name (WARD NAME):</strong> {resolveField(viewRecord, viewRecord.wardName, ['WARD NAME', 'ward_name', 'wardName'])}</div>
              <div><strong>Admission Date (AdmnDt):</strong> {resolveAdmissionDate(viewRecord)}</div>
              <div><strong>Admission Time (AdmnTm):</strong> {resolveField(viewRecord, viewRecord.admissionTime, ['AdmnTm', 'admission_time'])}</div>
              <div><strong>Discharge Status (DISCHARGE):</strong> {resolveField(viewRecord, viewRecord.dischargeStatus, ['DISCHARGE', 'discharge_status'])}</div>
              <div><strong>Discharge Date:</strong> {resolveDischargeDate(viewRecord)}</div>
              <div><strong>MLC / NMLC Status:</strong> {resolveField(viewRecord, viewRecord.medicoLegalStatus, ['MLC/NMLC', 'NON MLC', 'MLC', 'medico_legal_status'])}</div>
              <div><strong>MLC Number:</strong> {resolveField(viewRecord, viewRecord.medicoLegalNumber, ['MLC_1', 'medico_legal_number'])}</div>
              <div><strong>Accident Register No (ARno):</strong> {resolveField(viewRecord, viewRecord.accidentRegisterNumber, ['ARno', 'accident_register_number'])}</div>
              <div><strong>Case Sheet Status:</strong> {resolveField(viewRecord, viewRecord.caseSheetStatus, ['CASE SHEET', 'case_sheet_status'])}</div>
              <div><strong>Death Status:</strong> {resolveField(viewRecord, viewRecord.deathStatus, ['Death', 'death_status'])}</div>
              <div><strong>Occupation / Income:</strong> {[resolveField(viewRecord, viewRecord.occupation, ['Occupation', 'occupation']), resolveField(viewRecord, viewRecord.annualIncome, ['Income', 'annual_income'])].join(' / ')}</div>
              <div><strong>Street / Village:</strong> {[resolveField(viewRecord, viewRecord.streetName, ['Street', 'street_name']), resolveField(viewRecord, viewRecord.villageName, ['Village', 'village_name'])].join(', ')}</div>
              <div><strong>Taluk / District:</strong> {[resolveField(viewRecord, viewRecord.talukName, ['Taluk', 'taluk_name']), resolveField(viewRecord, viewRecord.districtName, ['District', 'district_name'])].join(', ')}</div>
              <div><strong>Residential Ward (WardName):</strong> {resolveField(viewRecord, viewRecord.residentialWardName, ['WardName', 'residential_ward_name'])}</div>
              <div><strong>Source File:</strong> {viewRecord.sourceFileName || '—'}</div>
            </div>
            {viewRecord.rawRowJson && (
              <div style={{ marginTop: '0.9rem' }}>
                <strong style={{ fontSize: '0.82rem' }}>Original Excel Row Data:</strong>
                <pre style={{ backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '0.45rem', padding: '0.65rem', fontSize: '0.76rem', overflowX: 'auto', whiteSpace: 'pre-wrap' }}>
                  {(() => {
                    try {
                      return JSON.stringify(JSON.parse(viewRecord.rawRowJson), null, 2);
                    } catch {
                      return viewRecord.rawRowJson;
                    }
                  })()}
                </pre>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default OldPatientDashboard;

import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  Home,
  ArrowLeft,
  User,
  Phone,
  MapPin,
  Bed,
  Calendar,
  FileText,
  X,
  RotateCcw,
  Eye,
  Info,
  Printer,
  Save,
  Box,
  Archive,
  Layers,
  CheckCircle2
} from 'lucide-react';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'https://api.ghvdm.org';

const DISCHARGE_TYPE_OPTIONS = [
  'Normal Discharge',
  'Medico-Legal Case (MLC)',
  'Abscond',
  'Death',
  'Refer Higher Institution',
  'AMA (Against Medical Advice)'
];

const BOX_NUMBERS = Array.from({ length: 200 }, (_, i) => String(i + 1));
const CUPBOARD_NUMBERS = Array.from({ length: 50 }, (_, i) => String(i + 1));
const LAYER_NUMBERS = Array.from({ length: 20 }, (_, i) => String(i + 1));

const SEARCH_FIELDS = [
  { value: '', label: '-- Select Field --' },
  { value: 'patientId', label: 'IP Number / Patient ID' },
  { value: 'patientName', label: 'Patient Name' },
  { value: 'age', label: 'Age' },
  { value: 'gender', label: 'Gender' },
  { value: 'motherName', label: 'Relation Name' },
  { value: 'wardName', label: 'Ward Name' },
  { value: 'admissionDate', label: 'Admission Date' },
  { value: 'mobileNo', label: 'Mobile Number' },
  { value: 'arNo', label: 'AR Number' },
  { value: 'aadharNo', label: 'Aadhar Number' },
  { value: 'address', label: 'Address' },
  { value: 'caseType', label: 'Case Type' },
  { value: 'dischargeNumber', label: 'Discharge Number' },
  { value: 'dischargeDate', label: 'Discharge Date' }
];

const formatDateDDMMYYYY = (val) => {
  if (!val) return '—';
  const s = String(val).trim();
  const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) return `${isoMatch[3]}-${isoMatch[2]}-${isoMatch[1]}`;
  return s;
};

const formatIndianNumber = (n) => {
  const num = Number(n || 0);
  if (Number.isNaN(num)) return '0';
  return num.toLocaleString('en-IN');
};

const PatientSearchPage = () => {
  const navigate = useNavigate();
  const [searchTable, setSearchTable] = useState('ADMISSION'); // 'ADMISSION' | 'DISCHARGE'
  const [activeTab, setActiveTab] = useState('ALL'); // 'ALL' | 'ACTIVE' | 'DISCHARGED'
  const [selectedField, setSelectedField] = useState('');
  const [query, setQuery] = useState('');
  const [appliedField, setAppliedField] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [sortMode, setSortMode] = useState('NAME_ASC'); // 'NAME_ASC' | 'LATEST'
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(50);
  const [totalPages, setTotalPages] = useState(0);
  const [foundCount, setFoundCount] = useState(0);
  const [totalRecords, setTotalRecords] = useState(0);
  const [selectedPatient, setSelectedPatient] = useState(null);

  // Discharge Table dedicated filter & Popup Form state
  const [dischargeDateFilter, setDischargeDateFilter] = useState('ALL'); // 'ALL' | 'TODAY' | 'THIS_MONTH' | 'DISCHARGED'
  const [dischargePopupForm, setDischargePopupForm] = useState(null);
  const [dischargeSaving, setDischargeSaving] = useState(false);
  const [dischargePopupError, setDischargePopupError] = useState('');
  const [toastMsg, setToastMsg] = useState('');

  const showToast = (msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 3200);
  };

  const openDischargeDetailsPopup = (p) => {
    setDischargePopupError('');
    setDischargePopupForm({
      id: p.id || null,
      patientId: p.patientId || '',
      patientName: p.patientName || '',
      age: p.age != null ? String(p.age) : '',
      gender: p.gender || 'Male',
      motherName: p.motherName || p.relationName || '',
      address: p.address || '',
      dischargeDate: p.dischargeDate ? String(p.dischargeDate).slice(0, 10) : '',
      dischargeNumber: p.dischargeNumber || '',
      arNo: p.arNo || '',
      mobileNo: p.mobileNo || '',
      dischargeType: p.dischargeType || 'Normal Discharge',
      caseSheetFrom: p.caseSheetFrom || '',
      caseSheetTo: p.caseSheetTo || '',
      boxNumber: p.boxNumber || '1',
      cupboardNumber: p.cupboardNumber || '1',
      layerNumber: p.layerNumber || '1'
    });
  };

  const handleSaveDischargePopup = async (e) => {
    e.preventDefault();
    if (!dischargePopupForm || dischargeSaving) return;
    const f = dischargePopupForm;
    if (
      !String(f.patientId).trim() ||
      !String(f.patientName).trim() ||
      !String(f.dischargeDate).trim() ||
      !String(f.dischargeNumber).trim() ||
      !String(f.dischargeType).trim() ||
      !String(f.caseSheetFrom).trim() ||
      !String(f.caseSheetTo).trim() ||
      !String(f.boxNumber).trim() ||
      !String(f.cupboardNumber).trim() ||
      !String(f.layerNumber).trim()
    ) {
      setDischargePopupError('அனைத்து கட்டாய விவரங்களையும் (*) நிரப்பவும். (Please fill all mandatory fields.)');
      return;
    }

    setDischargeSaving(true);
    setDischargePopupError('');
    try {
      const res = await fetch(`${API_BASE_URL}/api/patients/discharge-details/save`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(f)
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || `Save failed (HTTP ${res.status})`);
      }
      setDischargePopupForm(null);
      showToast(`✓ Discharge Details saved for ${f.patientId}`);
      fetchPatients();
    } catch (err) {
      setDischargePopupError(err.message || 'Failed to save Discharge Details.');
    } finally {
      setDischargeSaving(false);
    }
  };

  // Sync debounced live typing
  useEffect(() => {
    const t = setTimeout(() => {
      setAppliedQuery(query.trim());
      setAppliedField(selectedField);
      setPage(0);
    }, 300);
    return () => clearTimeout(t);
  }, [query, selectedField]);

  const handleSearchTableRadio = (tbl) => {
    setSearchTable(tbl);
    if (tbl === 'DISCHARGE') {
      setActiveTab('DISCHARGED');
    } else if (activeTab === 'DISCHARGED') {
      setActiveTab('ALL');
    }
    setPage(0);
  };

  const handleTabClick = (tab) => {
    setActiveTab(tab);
    if (tab === 'DISCHARGED') {
      setSearchTable('DISCHARGE');
    } else {
      setSearchTable('ADMISSION');
    }
    setPage(0);
  };

  const handleFieldChange = (val) => {
    setSelectedField(val);
    if (val === 'dischargeNumber' || val === 'dischargeDate') {
      setSearchTable('DISCHARGE');
      setActiveTab('DISCHARGED');
    }
    setPage(0);
  };

  const handleClear = () => {
    setSelectedField('');
    setQuery('');
    setAppliedField('');
    setAppliedQuery('');
    setPage(0);
  };

  const fetchPatients = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({
        scope: activeTab,
        sort: sortMode,
        dateFilter: activeTab === 'DISCHARGED' ? dischargeDateFilter : 'ALL',
        page: String(page),
        size: String(pageSize)
      });
      if (appliedField) params.set('field', appliedField);
      if (appliedQuery) params.set('query', appliedQuery);

      const res = await fetch(`${API_BASE_URL}/api/patients/portal-search?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setRows(Array.isArray(data.content) ? data.content : []);
        setTotalPages(Number(data.totalPages || 0));
        setFoundCount(Number(data.foundCount ?? data.totalElements ?? 0));
        setTotalRecords(Number(data.totalRecords ?? data.totalElements ?? 0));
        return;
      }

      // Graceful fallback to legacy paginated endpoints while backend deploys
      const fallbackParams = new URLSearchParams({ page: String(page), size: String(pageSize) });
      if (appliedQuery) fallbackParams.set('query', appliedQuery);
      let fallbackUrl = `${API_BASE_URL}/api/patients/master-admissions/paginated`;
      if (activeTab === 'ACTIVE') fallbackUrl = `${API_BASE_URL}/api/patients/active/paginated`;
      if (activeTab === 'DISCHARGED') fallbackUrl = `${API_BASE_URL}/api/patients/discharge-entries/paginated`;

      const fbRes = await fetch(`${fallbackUrl}?${fallbackParams.toString()}`);
      if (!fbRes.ok) throw new Error(`Server returned HTTP ${fbRes.status}`);
      const fbData = await fbRes.json();
      const content = Array.isArray(fbData) ? fbData : (Array.isArray(fbData.content) ? fbData.content : []);
      setRows(content);
      setTotalPages(Array.isArray(fbData) ? 1 : Number(fbData.totalPages || 0));
      const count = Array.isArray(fbData) ? content.length : Number(fbData.totalElements || 0);
      setFoundCount(count);
      setTotalRecords(count);
    } catch (err) {
      console.error('Patient search fetch error:', err);
      setError('நோயாளர் தகவல்களை ஏற்ற முடியவில்லை (Failed to load patient records).');
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [activeTab, appliedField, appliedQuery, sortMode, dischargeDateFilter, page, pageSize]);

  useEffect(() => {
    fetchPatients();
  }, [fetchPatients]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setAppliedField(selectedField);
    setAppliedQuery(query.trim());
    setPage(0);
  };

  const getStatusBadge = (p) => {
    const st = String(p.status || (activeTab === 'DISCHARGED' ? 'DISCHARGED' : 'ADMITTED')).toUpperCase();
    const isDischarged = st.includes('DISCHARGE') || activeTab === 'DISCHARGED' || Boolean(p.dischargeDate);
    if (isDischarged) {
      return (
        <span style={{ backgroundColor: '#fef3c7', color: '#92400e', border: '1px solid #fcd34d', padding: '3px 11px', borderRadius: '999px', fontSize: '11px', fontWeight: '800', letterSpacing: '0.3px', display: 'inline-block' }}>
          DISCHARGED
        </span>
      );
    }
    return (
      <span style={{ backgroundColor: '#dcfce7', color: '#15803d', border: '1px solid #86efac', padding: '3px 11px', borderRadius: '999px', fontSize: '11px', fontWeight: '800', letterSpacing: '0.3px', display: 'inline-block' }}>
        ADMITTED
      </span>
    );
  };

  // Compute numbered pagination buttons (window of up to 5 pages)
  const getPageNumbers = () => {
    if (totalPages <= 1) return [0];
    const maxButtons = 5;
    let start = Math.max(0, page - Math.floor(maxButtons / 2));
    let end = Math.min(totalPages - 1, start + maxButtons - 1);
    if (end - start + 1 < maxButtons) {
      start = Math.max(0, end - maxButtons + 1);
    }
    const nums = [];
    for (let i = start; i <= end; i += 1) nums.push(i);
    return nums;
  };

  const isDischargeView = activeTab === 'DISCHARGED';

  return (
    <div style={{ minHeight: '100vh', backgroundColor: '#dbeafe', background: 'linear-gradient(180deg, #e0f2fe 0%, #f1f5f9 100%)', padding: '0.75rem', fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" }}>
      <div style={{ maxWidth: '1580px', margin: '0 auto', backgroundColor: '#ffffff', borderRadius: '12px', overflow: 'hidden', border: '1px solid #bfdbfe', boxShadow: '0 10px 30px rgba(15, 45, 92, 0.14)' }}>
        {/* Header */}
        <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', padding: '0.85rem 1.4rem', backgroundColor: '#ffffff', borderBottom: '2px solid #e2e8f0' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <img src="/new_logo.jpg" alt="Logo" style={{ width: '50px', height: '50px', borderRadius: '50%', objectFit: 'cover', border: '2px solid #e2e8f0' }} />
            <button
              type="button"
              onClick={() => navigate('/departments')}
              style={{
                backgroundColor: '#1d4ed8',
                color: '#ffffff',
                border: 'none',
                borderRadius: '8px',
                padding: '0.5rem 1rem',
                fontSize: '0.85rem',
                fontWeight: '700',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                boxShadow: '0 2px 6px rgba(29, 78, 216, 0.25)'
              }}
            >
              <ArrowLeft size={16} />
              <span>Departments</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/')}
              style={{
                backgroundColor: '#ffffff',
                color: '#1e293b',
                border: '1px solid #cbd5e1',
                borderRadius: '8px',
                padding: '0.5rem 0.95rem',
                fontSize: '0.85rem',
                fontWeight: '700',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <Home size={16} />
              <span>Home</span>
            </button>
          </div>

          <div style={{ textAlign: 'center', flex: 1 }}>
            <h1 style={{ margin: 0, fontSize: '1.35rem', fontWeight: '900', color: '#0b2545', letterSpacing: '0.5px' }}>
              GOVERNMENT HOSPITAL, VIRUDHACHALAM
            </h1>
            <p style={{ margin: '2px 0 0', fontSize: '0.88rem', fontWeight: '800', color: '#1d4ed8' }}>
              PATIENT SEARCH PORTAL — நோயாளர் தேடல்
            </p>
          </div>

          <div style={{ fontSize: '0.88rem', fontWeight: '700', color: '#334155', backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '0.5rem 1rem', whiteSpace: 'nowrap' }}>
            Total Records : <span style={{ color: '#1d4ed8', fontSize: '1.05rem', fontWeight: '900' }}>{formatIndianNumber(totalRecords)}</span>
          </div>
        </header>

        {/* Search Panel */}
        <div style={{ padding: '1rem 1.4rem', backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {/* Row 1: Search Patient label + Field Selector + Input + Search + Clear */}
          <form onSubmit={handleSearchSubmit} style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center', backgroundColor: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '10px', padding: '10px 12px' }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', fontWeight: '800', color: '#0f2d5c', fontSize: '0.92rem', padding: '0 6px', whiteSpace: 'nowrap' }}>
              <Search size={18} color="#1d4ed8" />
              <span>Search Patient (தேடல்)</span>
            </div>

            <select
              value={selectedField}
              onChange={(e) => handleFieldChange(e.target.value)}
              style={{
                minWidth: '215px',
                padding: '0.62rem 0.85rem',
                fontSize: '0.9rem',
                fontWeight: '700',
                color: '#0f172a',
                backgroundColor: '#ffffff',
                border: '2px solid #93c5fd',
                borderRadius: '8px',
                outline: 'none',
                cursor: 'pointer'
              }}
            >
              {SEARCH_FIELDS.map((f) => (
                <option key={f.value || 'ALL'} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>

            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                selectedField === 'admissionDate' || selectedField === 'dischargeDate'
                  ? 'Enter date (DD-MM-YYYY or YYYY-MM-DD)...'
                  : 'Enter search value... (எ.கா. IP No, Name, Mobile No...)'
              }
              autoFocus
              style={{
                flex: '1 1 280px',
                padding: '0.64rem 0.95rem',
                fontSize: '0.92rem',
                border: '1.5px solid #93c5fd',
                borderRadius: '8px',
                outline: 'none',
                backgroundColor: '#ffffff',
                color: '#0f172a',
                minWidth: '220px'
              }}
            />

            <button
              type="submit"
              disabled={loading}
              style={{
                backgroundColor: '#1d4ed8',
                color: '#ffffff',
                border: 'none',
                borderRadius: '8px',
                padding: '0.64rem 1.3rem',
                fontSize: '0.9rem',
                fontWeight: '800',
                cursor: loading ? 'wait' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                boxShadow: '0 2px 6px rgba(29, 78, 216, 0.25)'
              }}
            >
              <Search size={16} />
              <span>{loading ? 'Searching...' : 'Search'}</span>
            </button>

            <button
              type="button"
              onClick={handleClear}
              style={{
                backgroundColor: '#ffffff',
                color: '#334155',
                border: '1.5px solid #cbd5e1',
                borderRadius: '8px',
                padding: '0.62rem 1.1rem',
                fontSize: '0.88rem',
                fontWeight: '700',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <RotateCcw size={15} />
              <span>Clear</span>
            </button>
          </form>

          {/* Row 2: Search In Radios (Left) + Quick Filter Pills (Right) */}
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <span style={{ fontWeight: '800', fontSize: '0.9rem', color: '#0f2d5c' }}>Search In :</span>

              <label
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '7px',
                  padding: '0.4rem 0.9rem',
                  borderRadius: '8px',
                  cursor: 'pointer',
                  fontSize: '0.86rem',
                  fontWeight: '700',
                  backgroundColor: searchTable === 'ADMISSION' ? '#dcfce7' : '#ffffff',
                  color: searchTable === 'ADMISSION' ? '#166534' : '#334155',
                  border: searchTable === 'ADMISSION' ? '1.5px solid #86efac' : '1px solid #cbd5e1'
                }}
              >
                <input
                  type="radio"
                  name="searchTable"
                  checked={searchTable === 'ADMISSION'}
                  onChange={() => handleSearchTableRadio('ADMISSION')}
                  style={{ accentColor: '#1d4ed8', cursor: 'pointer' }}
                />
                <span>Admission Table</span>
              </label>

              <label
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '7px',
                  padding: '0.4rem 0.9rem',
                  borderRadius: '8px',
                  cursor: 'pointer',
                  fontSize: '0.86rem',
                  fontWeight: '700',
                  backgroundColor: searchTable === 'DISCHARGE' ? '#ffe4e6' : '#fff1f2',
                  color: searchTable === 'DISCHARGE' ? '#9f1239' : '#475569',
                  border: searchTable === 'DISCHARGE' ? '1.5px solid #fda4af' : '1px solid #fecdd3'
                }}
              >
                <input
                  type="radio"
                  name="searchTable"
                  checked={searchTable === 'DISCHARGE'}
                  onChange={() => handleSearchTableRadio('DISCHARGE')}
                  style={{ accentColor: '#e11d48', cursor: 'pointer' }}
                />
                <span>Discharge Table</span>
              </label>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {searchTable === 'DISCHARGE'
                ? [
                    { id: 'ALL', label: 'All Discharges (Master)' },
                    { id: 'TODAY', label: 'Today Discharges' },
                    { id: 'THIS_MONTH', label: 'This Month' },
                    { id: 'DISCHARGED', label: 'Discharged Patients' }
                  ].map((df) => {
                    const active = dischargeDateFilter === df.id;
                    return (
                      <button
                        key={df.id}
                        type="button"
                        onClick={() => {
                          setDischargeDateFilter(df.id);
                          setActiveTab('DISCHARGED');
                          setPage(0);
                        }}
                        style={{
                          padding: '0.46rem 1.05rem',
                          borderRadius: '999px',
                          border: active ? '1.5px solid #1d4ed8' : '1px solid #cbd5e1',
                          backgroundColor: active ? '#1d4ed8' : '#ffffff',
                          color: active ? '#ffffff' : '#1e293b',
                          fontSize: '0.84rem',
                          fontWeight: '700',
                          cursor: 'pointer',
                          boxShadow: active ? '0 2px 6px rgba(29, 78, 216, 0.25)' : 'none'
                        }}
                      >
                        {df.label}
                      </button>
                    );
                  })
                : [
                    { id: 'ALL', label: 'All Admissions (Master)' },
                    { id: 'ACTIVE', label: 'Currently Admitted (Active)' },
                    { id: 'DISCHARGED', label: 'Discharged Patients' }
                  ].map((t) => {
                    const active = activeTab === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => handleTabClick(t.id)}
                        style={{
                          padding: '0.46rem 1.05rem',
                          borderRadius: '999px',
                          border: active ? '1.5px solid #1d4ed8' : '1px solid #cbd5e1',
                          backgroundColor: active ? '#1d4ed8' : '#ffffff',
                          color: active ? '#ffffff' : '#1e293b',
                          fontSize: '0.84rem',
                          fontWeight: '700',
                          cursor: 'pointer',
                          boxShadow: active ? '0 2px 6px rgba(29, 78, 216, 0.25)' : 'none'
                        }}
                      >
                        {t.label}
                      </button>
                    );
                  })}
            </div>
          </div>
        </div>

        {/* Error */}
        {error && (
          <div style={{ margin: '0.85rem 1.4rem 0', padding: '0.75rem 1rem', backgroundColor: '#fef2f2', border: '1px solid #fca5a5', borderRadius: '8px', color: '#991b1b', fontWeight: '600', fontSize: '0.88rem' }}>
            ❌ {error}
          </div>
        )}

        {/* Section Banner + Table */}
        <div style={{ padding: '0.9rem 1.4rem 1.2rem' }}>
          {/* Blue Banner */}
          <div style={{ background: 'linear-gradient(90deg, #0f3b7a 0%, #1d4ed8 100%)', color: '#ffffff', padding: '0.6rem 1rem', borderRadius: '8px 8px 0 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
            <div style={{ fontWeight: '800', fontSize: '0.95rem', letterSpacing: '0.2px' }}>
              {isDischargeView
                ? 'Discharge Records — வெளியேற்றப்பட்ட நோயாளர்கள் விவரம்'
                : activeTab === 'ACTIVE'
                  ? 'Currently Admitted Patients — தற்போது உள்நோயாளர்கள்'
                  : 'Admission Records — நோயாளர் சேர்க்கை பதிவுகள்'}
            </div>
            <div style={{ backgroundColor: '#ffffff', color: '#0f2d5c', padding: '0.25rem 0.85rem', borderRadius: '6px', fontSize: '0.82rem', fontWeight: '800' }}>
              Found : <span style={{ color: '#1d4ed8' }}>{formatIndianNumber(foundCount)}</span> Records
            </div>
          </div>

          {/* Data Table */}
          <div style={{ overflowX: 'auto', border: '1px solid #cbd5e1', borderTop: 'none', borderRadius: '0 0 8px 8px' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem', textAlign: 'left' }}>
              <thead>
                <tr style={{ backgroundColor: '#0f2d5c', color: '#ffffff' }}>
                  <th style={{ padding: '10px 10px', textAlign: 'center', width: '56px', whiteSpace: 'nowrap' }}>Sl.No</th>
                  <th style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>IP Number</th>
                  <th style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>Patient Name</th>
                  <th style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>Age / Gender</th>
                  <th style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>Relation Name</th>
                  <th style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>Ward</th>
                  <th style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>Admission Date</th>
                  {isDischargeView && <th style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>Discharge No</th>}
                  {isDischargeView && <th style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>Discharge Date</th>}
                  <th style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>Mobile No</th>
                  <th style={{ padding: '10px 12px', textAlign: 'center', whiteSpace: 'nowrap' }}>Status</th>
                  <th style={{ padding: '10px 12px', textAlign: 'center', whiteSpace: 'nowrap' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={isDischargeView ? 12 : 10} style={{ padding: '2.5rem', textAlign: 'center', color: '#64748b', fontWeight: '600' }}>
                      Loading patient records...
                    </td>
                  </tr>
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={isDischargeView ? 12 : 10} style={{ padding: '2.5rem', textAlign: 'center', color: '#64748b', fontWeight: '600' }}>
                      No matching patients found. Try another field or search value.
                    </td>
                  </tr>
                ) : (
                  rows.map((p, idx) => (
                    <tr
                      key={p.id || `${p.patientId}-${idx}`}
                      onClick={() => {
                        if (isDischargeView) {
                          openDischargeDetailsPopup(p);
                        } else {
                          navigate(`/discharge-summary-entry/${encodeURIComponent(p.patientId || '')}`, { state: { patient: p } });
                        }
                      }}
                      style={{
                        borderBottom: '1px solid #e2e8f0',
                        backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafc',
                        cursor: 'pointer'
                      }}
                    >
                      <td style={{ padding: '8px 10px', textAlign: 'center', fontWeight: '700', color: '#475569' }}>
                        {page * pageSize + idx + 1}
                      </td>
                      <td style={{ padding: '8px 12px', whiteSpace: 'nowrap' }}>
                        <span style={{ backgroundColor: '#fef9c3', color: '#1d4ed8', fontWeight: '800', fontFamily: 'monospace', fontSize: '0.88rem', padding: '3px 8px', borderRadius: '6px', display: 'inline-block' }}>
                          {p.patientId || '—'}
                        </span>
                      </td>
                      <td style={{ padding: '8px 12px' }}>
                        <span style={{ backgroundColor: '#fce7f3', color: '#0f172a', fontWeight: '800', padding: '3px 10px', borderRadius: '6px', display: 'inline-block' }}>
                          {p.patientName || '—'}
                        </span>
                      </td>
                      <td style={{ padding: '8px 12px', whiteSpace: 'nowrap', color: '#1e293b', fontWeight: '600' }}>
                        {p.age != null && p.age !== '' ? `${p.age} Y` : '—'} / {p.gender || '—'}
                      </td>
                      <td style={{ padding: '8px 12px', color: '#334155', fontWeight: '500' }}>
                        {p.motherName || p.relationName || '—'}
                      </td>
                      <td style={{ padding: '8px 12px', fontWeight: '800', color: '#0f2d5c', whiteSpace: 'nowrap' }}>
                        {p.wardName || '—'}
                      </td>
                      <td style={{ padding: '8px 12px', whiteSpace: 'nowrap', color: '#1e293b', fontWeight: '600' }}>
                        {formatDateDDMMYYYY(p.admissionDate)}
                      </td>
                      {isDischargeView && (
                        <td style={{ padding: '8px 12px', whiteSpace: 'nowrap', color: '#7c2d12', fontWeight: '700', fontFamily: 'monospace' }}>
                          {p.dischargeNumber || '—'}
                        </td>
                      )}
                      {isDischargeView && (
                        <td style={{ padding: '8px 12px', whiteSpace: 'nowrap', color: '#92400e', fontWeight: '700' }}>
                          {formatDateDDMMYYYY(p.dischargeDate)}
                        </td>
                      )}
                      <td style={{ padding: '8px 12px', whiteSpace: 'nowrap', color: '#1e293b', fontWeight: '600' }}>
                        {p.mobileNo || '—'}
                      </td>
                      <td style={{ padding: '8px 12px', textAlign: 'center', whiteSpace: 'nowrap' }}>
                        {getStatusBadge(p)}
                      </td>
                      <td style={{ padding: '8px 12px', textAlign: 'center', whiteSpace: 'nowrap' }}>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (isDischargeView) {
                              openDischargeDetailsPopup(p);
                            } else {
                              navigate(`/discharge-summary-entry/${encodeURIComponent(p.patientId || '')}`, { state: { patient: p } });
                            }
                          }}
                          style={{
                            backgroundColor: '#1d4ed8',
                            color: '#ffffff',
                            border: 'none',
                            borderRadius: '6px',
                            padding: '5px 12px',
                            fontSize: '0.78rem',
                            fontWeight: '700',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px',
                            boxShadow: '0 1px 3px rgba(29, 78, 216, 0.3)'
                          }}
                        >
                          <Eye size={14} />
                          <span>View Details</span>
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Footer: Sort Info + Records Per Page + Numbered Pagination */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginTop: '0.9rem', paddingTop: '0.75rem', borderTop: '1px solid #e2e8f0' }}>
            <button
              type="button"
              onClick={() => {
                setSortMode((prev) => (prev === 'NAME_ASC' ? 'LATEST' : 'NAME_ASC'));
                setPage(0);
              }}
              title="Click to toggle sort order"
              style={{
                background: 'transparent',
                border: 'none',
                padding: 0,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '7px',
                fontSize: '0.84rem',
                fontWeight: '700',
                color: '#0f2d5c'
              }}
            >
              <Info size={16} color="#1d4ed8" />
              <span>
                Sorted by :{' '}
                {sortMode === 'NAME_ASC'
                  ? 'Patient Name (A - Z)  |  Then IP Number (Ascending)'
                  : 'Latest Records First (ID Descending)'}
              </span>
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.84rem', fontWeight: '700', color: '#334155' }}>
                <span>Records per page :</span>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(0);
                  }}
                  style={{
                    padding: '4px 8px',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    fontWeight: '700',
                    color: '#0f172a',
                    backgroundColor: '#ffffff',
                    cursor: 'pointer'
                  }}
                >
                  {[25, 50, 100, 200].map((sz) => (
                    <option key={sz} value={sz}>{sz}</option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                <button
                  type="button"
                  disabled={page <= 0 || loading}
                  onClick={() => setPage(0)}
                  style={{
                    padding: '5px 9px',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    backgroundColor: page <= 0 ? '#f1f5f9' : '#ffffff',
                    color: page <= 0 ? '#94a3b8' : '#0f172a',
                    cursor: page <= 0 ? 'not-allowed' : 'pointer',
                    fontWeight: '700',
                    fontSize: '0.82rem'
                  }}
                >
                  «
                </button>
                <button
                  type="button"
                  disabled={page <= 0 || loading}
                  onClick={() => setPage((prev) => Math.max(0, prev - 1))}
                  style={{
                    padding: '5px 9px',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    backgroundColor: page <= 0 ? '#f1f5f9' : '#ffffff',
                    color: page <= 0 ? '#94a3b8' : '#0f172a',
                    cursor: page <= 0 ? 'not-allowed' : 'pointer',
                    fontWeight: '700',
                    fontSize: '0.82rem'
                  }}
                >
                  ‹
                </button>

                {getPageNumbers().map((num) => {
                  const isCurrent = num === page;
                  return (
                    <button
                      key={num}
                      type="button"
                      disabled={loading}
                      onClick={() => setPage(num)}
                      style={{
                        minWidth: '32px',
                        padding: '5px 9px',
                        borderRadius: '6px',
                        border: isCurrent ? '1px solid #1d4ed8' : '1px solid #cbd5e1',
                        backgroundColor: isCurrent ? '#1d4ed8' : '#ffffff',
                        color: isCurrent ? '#ffffff' : '#0f172a',
                        cursor: 'pointer',
                        fontWeight: '800',
                        fontSize: '0.82rem'
                      }}
                    >
                      {num + 1}
                    </button>
                  );
                })}

                <button
                  type="button"
                  disabled={page + 1 >= totalPages || loading}
                  onClick={() => setPage((prev) => prev + 1)}
                  style={{
                    padding: '5px 9px',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    backgroundColor: page + 1 >= totalPages ? '#f1f5f9' : '#ffffff',
                    color: page + 1 >= totalPages ? '#94a3b8' : '#0f172a',
                    cursor: page + 1 >= totalPages ? 'not-allowed' : 'pointer',
                    fontWeight: '700',
                    fontSize: '0.82rem'
                  }}
                >
                  ›
                </button>
                <button
                  type="button"
                  disabled={page + 1 >= totalPages || loading}
                  onClick={() => setPage(Math.max(0, totalPages - 1))}
                  style={{
                    padding: '5px 9px',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    backgroundColor: page + 1 >= totalPages ? '#f1f5f9' : '#ffffff',
                    color: page + 1 >= totalPages ? '#94a3b8' : '#0f172a',
                    cursor: page + 1 >= totalPages ? 'not-allowed' : 'pointer',
                    fontWeight: '700',
                    fontSize: '0.82rem'
                  }}
                >
                  »
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Patient Detail Modal */}
      {selectedPatient && (
        <div
          onClick={() => setSelectedPatient(null)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.72)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10050,
            padding: '1rem'
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '12px',
              maxWidth: '700px',
              width: '100%',
              overflow: 'hidden',
              boxShadow: '0 20px 50px rgba(0,0,0,0.35)'
            }}
          >
            <div style={{ backgroundColor: '#0f2d5c', color: '#ffffff', padding: '1rem 1.25rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.08rem', fontWeight: '800', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <User size={18} />
                  {selectedPatient.patientName || 'Patient Record'}
                </h3>
                <div style={{ fontSize: '0.82rem', color: '#fde047', marginTop: '2px', fontFamily: 'monospace', fontWeight: '800' }}>
                  IP No: {selectedPatient.patientId || '—'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPatient(null)}
                style={{ background: 'rgba(255,255,255,0.18)', border: 'none', color: '#ffffff', borderRadius: '6px', width: '32px', height: '32px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ padding: '1.25rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px', fontSize: '0.88rem' }}>
              <div><strong>Age / Gender:</strong> {selectedPatient.age ?? '—'} / {selectedPatient.gender || '—'}</div>
              <div><strong>Relation Name:</strong> {selectedPatient.motherName || '—'}</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}><Bed size={15} color="#1d4ed8" /> <strong>Ward:</strong> {selectedPatient.wardName || '—'}</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}><Calendar size={15} color="#1d4ed8" /> <strong>Admission Date:</strong> {formatDateDDMMYYYY(selectedPatient.admissionDate)}</div>
              <div><strong>Admission Time:</strong> {selectedPatient.admissionTime || '—'}</div>
              {selectedPatient.dischargeNumber && (
                <div><strong>Discharge No:</strong> {selectedPatient.dischargeNumber}</div>
              )}
              {selectedPatient.dischargeDate && (
                <div><strong>Discharge Date:</strong> {formatDateDDMMYYYY(selectedPatient.dischargeDate)}</div>
              )}
              <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}><Phone size={15} color="#16a34a" /> <strong>Mobile:</strong> {selectedPatient.mobileNo || '—'}</div>
              <div><strong>Aadhar No:</strong> {selectedPatient.aadharNo || '—'}</div>
              <div><strong>Case Type:</strong> {selectedPatient.caseType || '—'}</div>
              <div><strong>AR No / OP No:</strong> {selectedPatient.arNo || '—'} / {selectedPatient.opNo || '—'}</div>
              <div><strong>Occupation:</strong> {selectedPatient.occupation || '—'}</div>
              <div><strong>Income:</strong> {selectedPatient.income || '—'}</div>
              <div style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'flex-start', gap: '5px' }}>
                <MapPin size={15} color="#dc2626" style={{ marginTop: '2px', flexShrink: 0 }} />
                <span><strong>Address:</strong> {selectedPatient.address || '—'}</span>
              </div>
              {selectedPatient.diagnosis && (
                <div style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'flex-start', gap: '5px' }}>
                  <FileText size={15} color="#7c3aed" style={{ marginTop: '2px', flexShrink: 0 }} />
                  <span><strong>Diagnosis / Summary:</strong> {selectedPatient.diagnosis}</span>
                </div>
              )}
            </div>

            <div style={{ padding: '0.85rem 1.25rem', backgroundColor: '#f1f5f9', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>{getStatusBadge(selectedPatient)}</div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => window.print()}
                  style={{ backgroundColor: '#1d4ed8', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '0.48rem 1.05rem', fontSize: '0.82rem', fontWeight: '700', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  <Printer size={15} /> Print
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedPatient(null)}
                  style={{ backgroundColor: '#475569', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '0.48rem 1.05rem', fontSize: '0.82rem', fontWeight: '700', cursor: 'pointer' }}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toastMsg && (
        <div style={{ position: 'fixed', top: '18px', right: '22px', zIndex: 10099, backgroundColor: '#15803d', color: '#ffffff', padding: '10px 16px', borderRadius: '8px', fontWeight: 800, fontSize: '0.88rem', boxShadow: '0 8px 24px rgba(0,0,0,0.28)', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <CheckCircle2 size={18} /> {toastMsg}
        </div>
      )}

      {/* CENTERED BILINGUAL DISCHARGE DETAILS POPUP FORM (Discharge Table Workflow) */}
      {dischargePopupForm && (
        <div
          onClick={() => { if (!dischargeSaving) setDischargePopupForm(null); }}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.72)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10080,
            padding: '0.85rem'
          }}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveDischargePopup}
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '12px',
              maxWidth: '760px',
              width: '96%',
              maxHeight: '92vh',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              border: '2px solid #1d4ed8',
              boxShadow: '0 24px 60px rgba(0, 0, 0, 0.42)'
            }}
          >
            {/* Popup Header */}
            <div style={{ background: 'linear-gradient(90deg, #0f2d5c 0%, #1d4ed8 100%)', color: '#ffffff', padding: '0.75rem 1.15rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 900, letterSpacing: '0.2px' }}>
                Discharge Details — வெளியேற்ற விவரம்
              </h3>
              <button
                type="button"
                disabled={dischargeSaving}
                onClick={() => setDischargePopupForm(null)}
                style={{ background: 'rgba(255,255,255,0.2)', border: 'none', color: '#ffffff', width: '30px', height: '30px', borderRadius: '6px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <X size={17} />
              </button>
            </div>

            {/* Popup Body */}
            <div style={{ padding: '0.9rem 1.15rem', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {/* Section 1: நோயாளர் விவரம் / Patient Details */}
              <div style={{ border: '1px solid #bfdbfe', borderRadius: '8px', overflow: 'hidden' }}>
                <div style={{ backgroundColor: '#dbeafe', padding: '5px 10px', fontSize: '0.82rem', fontWeight: 900, color: '#0f3b7a' }}>
                  1. நோயாளர் விவரம் / Patient Details
                </div>
                <div style={{ padding: '8px 10px', display: 'grid', gridTemplateColumns: '1.15fr 1.4fr 0.6fr 0.85fr', gap: '8px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 800, color: '#334155', marginBottom: '2px' }}>
                      IP Number / IP எண் <span style={{ color: '#dc2626' }}>*</span>
                    </label>
                    <input
                      type="text"
                      readOnly
                      value={dischargePopupForm.patientId}
                      style={{ width: '100%', padding: '5px 8px', borderRadius: '6px', border: '1px solid #93c5fd', backgroundColor: '#eff6ff', fontFamily: 'monospace', fontWeight: 900, fontSize: '0.86rem', color: '#0f2d5c', boxSizing: 'border-box' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 800, color: '#334155', marginBottom: '2px' }}>
                      Patient Name / நோயாளர் பெயர் <span style={{ color: '#dc2626' }}>*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={dischargePopupForm.patientName}
                      onChange={(e) => setDischargePopupForm((prev) => ({ ...prev, patientName: e.target.value }))}
                      style={{ width: '100%', padding: '5px 8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontWeight: 800, fontSize: '0.85rem', boxSizing: 'border-box' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 800, color: '#334155', marginBottom: '2px' }}>
                      Age / வயது
                    </label>
                    <input
                      type="text"
                      value={dischargePopupForm.age}
                      onChange={(e) => setDischargePopupForm((prev) => ({ ...prev, age: e.target.value }))}
                      style={{ width: '100%', padding: '5px 8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontWeight: 700, fontSize: '0.85rem', boxSizing: 'border-box' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 800, color: '#334155', marginBottom: '2px' }}>
                      Gender / பாலினம்
                    </label>
                    <select
                      value={dischargePopupForm.gender}
                      onChange={(e) => setDischargePopupForm((prev) => ({ ...prev, gender: e.target.value }))}
                      style={{ width: '100%', padding: '5px 6px', borderRadius: '6px', border: '1px solid #cbd5e1', fontWeight: 700, fontSize: '0.84rem', backgroundColor: '#ffffff', boxSizing: 'border-box' }}
                    >
                      <option value="Male">Male</option>
                      <option value="Female">Female</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                </div>
                <div style={{ padding: '0 10px 8px', display: 'grid', gridTemplateColumns: '1fr 1.6fr', gap: '8px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 800, color: '#334155', marginBottom: '2px' }}>
                      Relation Name / உறவினர் பெயர்
                    </label>
                    <input
                      type="text"
                      value={dischargePopupForm.motherName}
                      onChange={(e) => setDischargePopupForm((prev) => ({ ...prev, motherName: e.target.value }))}
                      style={{ width: '100%', padding: '5px 8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontWeight: 700, fontSize: '0.84rem', boxSizing: 'border-box' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 800, color: '#334155', marginBottom: '2px' }}>
                      Address / முகவரி
                    </label>
                    <input
                      type="text"
                      value={dischargePopupForm.address}
                      onChange={(e) => setDischargePopupForm((prev) => ({ ...prev, address: e.target.value }))}
                      style={{ width: '100%', padding: '5px 8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontWeight: 600, fontSize: '0.84rem', boxSizing: 'border-box' }}
                    />
                  </div>
                </div>
              </div>

              {/* Section 2: வெளியேற்ற விவரம் / Discharge Details */}
              <div style={{ border: '1px solid #fbcfe8', borderRadius: '8px', overflow: 'hidden' }}>
                <div style={{ backgroundColor: '#fce7f3', padding: '5px 10px', fontSize: '0.82rem', fontWeight: 900, color: '#9d174d' }}>
                  2. Discharge விவரம் / Discharge Details
                </div>
                <div style={{ padding: '8px 10px', display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 800, color: '#334155', marginBottom: '2px' }}>
                      Discharge Date / வெளியேற்ற தேதி <span style={{ color: '#dc2626' }}>*</span>
                    </label>
                    <input
                      type="date"
                      required
                      value={dischargePopupForm.dischargeDate}
                      onChange={(e) => setDischargePopupForm((prev) => ({ ...prev, dischargeDate: e.target.value }))}
                      style={{ width: '100%', padding: '5px 6px', borderRadius: '6px', border: '1px solid #cbd5e1', fontWeight: 700, fontSize: '0.83rem', boxSizing: 'border-box' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 800, color: '#334155', marginBottom: '2px' }}>
                      Discharge No. / வெளியேற்ற எண் <span style={{ color: '#dc2626' }}>*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={dischargePopupForm.dischargeNumber}
                      onChange={(e) => setDischargePopupForm((prev) => ({ ...prev, dischargeNumber: e.target.value }))}
                      style={{ width: '100%', padding: '5px 8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontWeight: 800, fontFamily: 'monospace', fontSize: '0.84rem', boxSizing: 'border-box' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 800, color: '#334155', marginBottom: '2px' }}>
                      AIR No. / AIR எண்
                    </label>
                    <input
                      type="text"
                      value={dischargePopupForm.arNo}
                      onChange={(e) => setDischargePopupForm((prev) => ({ ...prev, arNo: e.target.value }))}
                      style={{ width: '100%', padding: '5px 8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontWeight: 700, fontSize: '0.84rem', boxSizing: 'border-box' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 800, color: '#334155', marginBottom: '2px' }}>
                      Mobile No. / கைபேசி எண்
                    </label>
                    <input
                      type="text"
                      value={dischargePopupForm.mobileNo}
                      onChange={(e) => setDischargePopupForm((prev) => ({ ...prev, mobileNo: e.target.value }))}
                      style={{ width: '100%', padding: '5px 8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontWeight: 700, fontSize: '0.84rem', boxSizing: 'border-box' }}
                    />
                  </div>
                </div>
              </div>

              {/* Section 3: Case Sheet விவரம் / Case Sheet Details */}
              <div style={{ border: '1px solid #bbf7d0', borderRadius: '8px', overflow: 'hidden' }}>
                <div style={{ backgroundColor: '#dcfce7', padding: '5px 10px', fontSize: '0.82rem', fontWeight: 900, color: '#166534' }}>
                  3. Case Sheet விவரம் / Case Sheet Details
                </div>
                <div style={{ padding: '8px 10px', display: 'grid', gridTemplateColumns: '1.35fr 1fr auto 1fr', gap: '8px', alignItems: 'end' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 800, color: '#334155', marginBottom: '2px' }}>
                      Discharge Type / வெளியேற்ற வகை <span style={{ color: '#dc2626' }}>*</span>
                    </label>
                    <select
                      required
                      value={dischargePopupForm.dischargeType}
                      onChange={(e) => setDischargePopupForm((prev) => ({ ...prev, dischargeType: e.target.value }))}
                      style={{ width: '100%', padding: '5px 7px', borderRadius: '6px', border: '1px solid #94a3b8', fontWeight: 700, fontSize: '0.84rem', backgroundColor: '#ffffff', boxSizing: 'border-box' }}
                    >
                      {!DISCHARGE_TYPE_OPTIONS.includes(dischargePopupForm.dischargeType) && dischargePopupForm.dischargeType && (
                        <option value={dischargePopupForm.dischargeType}>{dischargePopupForm.dischargeType}</option>
                      )}
                      {DISCHARGE_TYPE_OPTIONS.map((dt) => <option key={dt} value={dt}>{dt}</option>)}
                    </select>
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 800, color: '#334155', marginBottom: '2px' }}>
                      Case Sheet Serial No. (From) <span style={{ color: '#dc2626' }}>*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={dischargePopupForm.caseSheetFrom}
                      onChange={(e) => setDischargePopupForm((prev) => ({ ...prev, caseSheetFrom: e.target.value }))}
                      placeholder="e.g. 60"
                      style={{ width: '100%', padding: '5px 8px', borderRadius: '6px', border: '1px solid #94a3b8', fontWeight: 800, fontSize: '0.86rem', boxSizing: 'border-box' }}
                    />
                  </div>
                  <span style={{ fontWeight: 900, color: '#475569', paddingBottom: '6px' }}>—</span>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 800, color: '#334155', marginBottom: '2px' }}>
                      Case Sheet Serial No. (To) <span style={{ color: '#dc2626' }}>*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={dischargePopupForm.caseSheetTo}
                      onChange={(e) => setDischargePopupForm((prev) => ({ ...prev, caseSheetTo: e.target.value }))}
                      placeholder="e.g. 300"
                      style={{ width: '100%', padding: '5px 8px', borderRadius: '6px', border: '1px solid #94a3b8', fontWeight: 800, fontSize: '0.86rem', boxSizing: 'border-box' }}
                    />
                  </div>
                </div>
              </div>

              {/* Section 4: சேமிப்பு இட விவரம் / Storage Location */}
              <div style={{ border: '1px solid #fde047', borderRadius: '8px', overflow: 'hidden' }}>
                <div style={{ backgroundColor: '#fef9c3', padding: '5px 10px', fontSize: '0.82rem', fontWeight: 900, color: '#854d0e' }}>
                  4. சேமிப்பு இட விவரம் / Storage Location
                </div>
                <div style={{ padding: '8px 10px', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px', backgroundColor: '#fffbeb' }}>
                  <div>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '0.74rem', fontWeight: 800, color: '#334155', marginBottom: '3px' }}>
                      <Box size={14} color="#1d4ed8" /> Box No. / பெட்டி எண் <span style={{ color: '#dc2626' }}>*</span>
                    </label>
                    <select
                      required
                      value={dischargePopupForm.boxNumber}
                      onChange={(e) => setDischargePopupForm((prev) => ({ ...prev, boxNumber: e.target.value }))}
                      style={{ width: '100%', padding: '5px 7px', borderRadius: '6px', border: '1px solid #94a3b8', fontWeight: 800, fontSize: '0.86rem', backgroundColor: '#ffffff' }}
                    >
                      {BOX_NUMBERS.map((n) => <option key={n} value={n}>{n}</option>)}
                    </select>
                  </div>
                  <div>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '0.74rem', fontWeight: 800, color: '#334155', marginBottom: '3px' }}>
                      <Archive size={14} color="#1d4ed8" /> Cupboard No. / அலமாரி எண் <span style={{ color: '#dc2626' }}>*</span>
                    </label>
                    <select
                      required
                      value={dischargePopupForm.cupboardNumber}
                      onChange={(e) => setDischargePopupForm((prev) => ({ ...prev, cupboardNumber: e.target.value }))}
                      style={{ width: '100%', padding: '5px 7px', borderRadius: '6px', border: '1px solid #94a3b8', fontWeight: 800, fontSize: '0.86rem', backgroundColor: '#ffffff' }}
                    >
                      {CUPBOARD_NUMBERS.map((n) => <option key={n} value={n}>{n}</option>)}
                    </select>
                  </div>
                  <div>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '0.74rem', fontWeight: 800, color: '#334155', marginBottom: '3px' }}>
                      <Layers size={14} color="#1d4ed8" /> Layer No. / அடுக்கு எண் <span style={{ color: '#dc2626' }}>*</span>
                    </label>
                    <select
                      required
                      value={dischargePopupForm.layerNumber}
                      onChange={(e) => setDischargePopupForm((prev) => ({ ...prev, layerNumber: e.target.value }))}
                      style={{ width: '100%', padding: '5px 7px', borderRadius: '6px', border: '1px solid #94a3b8', fontWeight: 800, fontSize: '0.86rem', backgroundColor: '#ffffff' }}
                    >
                      {LAYER_NUMBERS.map((n) => <option key={n} value={n}>{n}</option>)}
                    </select>
                  </div>
                </div>
              </div>

              {dischargePopupError && (
                <div style={{ backgroundColor: '#fef2f2', border: '1px solid #fca5a5', color: '#b91c1c', padding: '7px 10px', borderRadius: '6px', fontSize: '0.8rem', fontWeight: 700 }}>
                  ⚠️ {dischargePopupError}
                </div>
              )}
            </div>

            {/* Popup Footer */}
            <div style={{ padding: '0.75rem 1.15rem', backgroundColor: '#f8fafc', borderTop: '1px solid #cbd5e1', display: 'flex', justifyContent: 'center', gap: '12px' }}>
              <button
                type="submit"
                disabled={dischargeSaving}
                style={{
                  backgroundColor: '#16a34a',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '8px',
                  padding: '0.58rem 1.8rem',
                  fontSize: '0.9rem',
                  fontWeight: 900,
                  cursor: dischargeSaving ? 'wait' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  boxShadow: '0 2px 8px rgba(22, 163, 74, 0.3)'
                }}
              >
                <Save size={16} />
                <span>{dischargeSaving ? 'Saving...' : 'Save / பதிவு'}</span>
              </button>
              <button
                type="button"
                disabled={dischargeSaving}
                onClick={() => setDischargePopupForm(null)}
                style={{
                  backgroundColor: '#ffffff',
                  color: '#334155',
                  border: '1.5px solid #94a3b8',
                  borderRadius: '8px',
                  padding: '0.58rem 1.6rem',
                  fontSize: '0.9rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
              >
                <X size={16} />
                <span>Cancel / ரத்துசெய்</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default PatientSearchPage;

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search, RotateCcw, Save, Printer, X, FolderOpen, User, Power, CheckCircle, AlertTriangle
} from 'lucide-react';
import tnLogo from '../../asserts/tn_logo.jpg';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'https://api.ghvdm.org';

const RETENTION_OPTIONS = ['1 Year', '2 Years', '3 Years', '5 Years', '10 Years', 'Permanent'];
const SIZE_OPTIONS = ['A4 Size Book', 'A3 Size Book', 'Legal Size Book', 'Foolscap'];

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

const RegisterInventoryInputPage = () => {
  const navigate = useNavigate();

  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState({ type: '', text: '' });

  const [filter, setFilter] = useState({
    department: '',
    employeeName: '',
    designation: '',
    registerName: '',
    fromDate: '',
    toDate: '',
    totalPages: '',
    bookSize: '',
    registerNo: ''
  });

  const [selectedRecord, setSelectedRecord] = useState(null);
  const [locForm, setLocForm] = useState({
    boxNo: '',
    rackNo: '',
    shelfNo: '',
    retentionPeriod: '5 Years'
  });

  const boxInputRef = useRef(null);
  const rackInputRef = useRef(null);
  const shelfInputRef = useRef(null);
  const retentionSelectRef = useRef(null);
  const saveBtnRef = useRef(null);

  const showToast = (type, text) => {
    setToast({ type, text });
    setTimeout(() => setToast({ type: '', text: '' }), 3800);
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
      showToast('error', 'Unable to load records from database.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRecords();
  }, []);

  const distinctOptions = useMemo(() => ({
    departments: Array.from(new Set(records.map((r) => r.departmentOrWard || r.department).filter(Boolean))).sort(),
    employees: Array.from(new Set(records.map((r) => r.employeeName || r.submittedBy).filter(Boolean))).sort(),
    designations: Array.from(new Set(records.map((r) => r.designation).filter(Boolean))).sort(),
    registers: Array.from(new Set(records.map((r) => r.registerName).filter(Boolean))).sort(),
    sizes: Array.from(new Set([...SIZE_OPTIONS, ...records.map((r) => r.bookSize).filter(Boolean)]))
  }), [records]);

  const filteredRecords = useMemo(() => {
    return records.filter((r) => {
      if (filter.department && (r.departmentOrWard || r.department) !== filter.department) return false;
      if (filter.employeeName && (r.employeeName || r.submittedBy) !== filter.employeeName) return false;
      if (filter.designation && r.designation !== filter.designation) return false;
      if (filter.registerName && r.registerName !== filter.registerName) return false;
      if (filter.bookSize && (r.bookSize || 'A4 Size Book') !== filter.bookSize) return false;
      if (filter.totalPages.trim() && String(r.totalPages || '') !== filter.totalPages.trim()) return false;
      if (filter.registerNo.trim()) {
        const q = filter.registerNo.trim().toLowerCase();
        const hay = `${r.refNo || ''} ${r.autoNo || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (filter.fromDate) {
        const fDmy = formatDateDMY(filter.fromDate);
        if (formatDateDMY(r.periodFrom) !== fDmy && r.periodFrom !== filter.fromDate) return false;
      }
      if (filter.toDate) {
        const tDmy = formatDateDMY(filter.toDate);
        if (formatDateDMY(r.periodTo) !== tDmy && r.periodTo !== filter.toDate) return false;
      }
      return true;
    });
  }, [records, filter]);

  const handleSelectRow = (row) => {
    setSelectedRecord(row);
    setLocForm({
      boxNo: row.boxNo || '',
      rackNo: row.rackNo || '',
      shelfNo: row.shelfNo || '',
      retentionPeriod: row.retentionPeriod || '5 Years'
    });
    setTimeout(() => {
      if (boxInputRef.current) {
        boxInputRef.current.focus();
        boxInputRef.current.select();
      }
    }, 50);
  };

  const handleCancelSelection = () => {
    setSelectedRecord(null);
    setLocForm({ boxNo: '', rackNo: '', shelfNo: '', retentionPeriod: '5 Years' });
  };

  const handleClearFilters = () => {
    setFilter({
      department: '',
      employeeName: '',
      designation: '',
      registerName: '',
      fromDate: '',
      toDate: '',
      totalPages: '',
      bookSize: '',
      registerNo: ''
    });
  };

  const handleSave = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!selectedRecord) {
      showToast('error', 'Please select a register from Search Results first.');
      return;
    }
    if (!locForm.rackNo.trim()) {
      showToast('error', 'Please enter Rack Number.');
      rackInputRef.current?.focus();
      return;
    }
    if (!locForm.shelfNo.trim()) {
      showToast('error', 'Please enter Shelf Number.');
      shelfInputRef.current?.focus();
      return;
    }
    setSaving(true);
    try {
      const updatedPayload = {
        ...selectedRecord,
        boxNo: locForm.boxNo.trim(),
        rackNo: locForm.rackNo.trim(),
        shelfNo: locForm.shelfNo.trim(),
        retentionPeriod: locForm.retentionPeriod.trim() || '5 Years'
      };
      const res = await fetch(`${API_BASE_URL}/api/record-room-inventory`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedPayload)
      });
      if (!res.ok) {
        showToast('error', 'Failed to save record to database.');
        return;
      }
      setRecords((prev) => prev.map((item) => (item.id === selectedRecord.id ? updatedPayload : item)));
      showToast('success', 'Record Successfully Saved.');
      handleCancelSelection();
    } catch {
      showToast('error', 'Connection error while saving.');
    } finally {
      setSaving(false);
    }
  };

  const handlePrintStorageLabel = () => {
    const safeBox = String(locForm.boxNo || '1').replace(/[<>&"]/g, '');
    const safeCup = String(locForm.rackNo || '1').replace(/[<>&"]/g, '');
    const safeLay = String(locForm.shelfNo || '1').replace(/[<>&"]/g, '');
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8" /><title>PATIENT CASE SHEET - STORAGE LABEL</title>
      <style>
        @page { size: A4 landscape; margin: 12mm; }
        * { box-sizing: border-box; }
        body { margin: 0; padding: 16px; font-family: 'Segoe UI', Arial, sans-serif; display: flex; justify-content: center; align-items: center; min-height: 100vh; }
        .card { width: 100%; max-width: 920px; border: 4px solid #0a2472; border-radius: 16px; padding: 20px; display: flex; flex-direction: column; gap: 18px; }
        .hdr { background: #062170; color: #fff; text-align: center; font-size: 38px; font-weight: 900; padding: 16px; border-radius: 12px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        .row { border: 3px solid #0a2472; border-radius: 14px; padding: 16px 22px; display: grid; grid-template-columns: 1fr 1.1fr; align-items: center; gap: 20px; }
        .lbl { background: #e0f2fe; padding: 14px 20px; border-radius: 10px; font-size: 34px; font-weight: 900; color: #062170; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        .val { border: 3px solid #0a2472; border-radius: 14px; padding: 12px 24px; text-align: center; font-size: 72px; font-weight: 900; color: #062170; }
      </style></head><body>
      <div class="card">
        <div class="hdr">PATIENT CASE SHEET – STORAGE LABEL</div>
        <div class="row"><div class="lbl">BOX NO.</div><div class="val">${safeBox}</div></div>
        <div class="row"><div class="lbl">CUPBOARD NO.</div><div class="val">${safeCup}</div></div>
        <div class="row"><div class="lbl">LAYER NO.</div><div class="val">${safeLay}</div></div>
      </div>
      <script>window.onload = function(){ setTimeout(function(){ window.print(); }, 180); };</script>
      </body></html>`;
    const win = window.open('', '_blank', 'width=1020,height=720');
    if (win) { win.document.open(); win.document.write(html); win.document.close(); }
  };

  const fieldStyle = {
    width: '100%',
    padding: '0.42rem 0.55rem',
    borderRadius: '6px',
    border: '1.5px solid #94a3b8',
    fontSize: '0.82rem',
    fontWeight: 700,
    color: '#0f172a',
    backgroundColor: '#ffffff',
    boxSizing: 'border-box',
    outline: 'none'
  };

  return (
    <div style={{ width: '100%', minHeight: '100vh', backgroundColor: '#e2e8f0', display: 'flex', flexDirection: 'column', fontFamily: "'Segoe UI', Roboto, Arial, sans-serif", color: '#0f172a', overflowX: 'hidden' }}>
      {toast.text && (
        <div style={{ position: 'fixed', top: '16px', right: '20px', zIndex: 99999, backgroundColor: toast.type === 'success' ? '#15803d' : '#dc2626', color: '#ffffff', padding: '0.7rem 1.2rem', borderRadius: '8px', fontWeight: 800, fontSize: '0.9rem', boxShadow: '0 10px 25px rgba(0,0,0,0.3)', display: 'flex', alignItems: 'center', gap: '8px' }}>
          {toast.type === 'success' ? <CheckCircle size={18} /> : <AlertTriangle size={18} />}
          <span>{toast.text}</span>
        </div>
      )}

      {/* TOP HEADER BAR (Matches Exact Mockup) */}
      <header style={{ background: 'linear-gradient(90deg, #071b44 0%, #0f3b7a 60%, #1d4ed8 100%)', color: '#ffffff', padding: '0.55rem 1.25rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem', boxShadow: '0 4px 12px rgba(0,0,0,0.22)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <img src={tnLogo} alt="TN Emblem" style={{ width: '44px', height: '44px', borderRadius: '50%', border: '2px solid #facc15', backgroundColor: '#ffffff', padding: '2px' }} />
          <div>
            <div style={{ fontWeight: 900, fontSize: '1.15rem', lineHeight: 1.15 }}>Government Hospital, Virudhachalam</div>
            <div style={{ fontSize: '0.84rem', color: '#bfdbfe', fontWeight: 700 }}>Record Room – Register Inventory</div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => navigate('/record-room-login')}
            style={{ backgroundColor: '#facc15', color: '#071b44', border: '2px solid #eab308', borderRadius: '8px', padding: '0.42rem 1rem', fontWeight: 900, fontSize: '0.86rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            <FolderOpen size={16} /> Record Room
          </button>
          <div style={{ backgroundColor: 'rgba(255,255,255,0.14)', border: '1.5px solid rgba(255,255,255,0.4)', borderRadius: '8px', padding: '0.4rem 0.9rem', fontWeight: 800, fontSize: '0.84rem', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <User size={15} /> Admin (HQ)
          </div>
          <button
            type="button"
            onClick={() => window.close()}
            title="Close Window"
            style={{ width: '36px', height: '36px', borderRadius: '8px', border: 'none', backgroundColor: '#dc2626', color: '#ffffff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
          >
            <Power size={18} />
          </button>
        </div>
      </header>

      {/* MAIN 4-PANEL WORKSPACE */}
      <main style={{ flex: 1, padding: '1rem 1.2rem', display: 'flex', flexDirection: 'column', gap: '1rem', maxWidth: '1640px', width: '100%', margin: '0 auto', boxSizing: 'border-box' }}>

        {/* TOP ROW: Panel 1 (Search) + Panel 2 (Search Results 9-Column Table) — Automatically hides when a record is selected */}
        {!selectedRecord && (
          <div className="rr-top-grid" style={{ display: 'grid', gridTemplateColumns: 'minmax(380px, 0.95fr) minmax(460px, 1.35fr)', gap: '1rem', alignItems: 'stretch' }}>
            {/* PANEL 1: SEARCH */}
            <section style={{ backgroundColor: '#ffffff', borderRadius: '12px', border: '2px solid #93c5fd', overflow: 'hidden', display: 'flex', flexDirection: 'column', boxShadow: '0 6px 18px rgba(15, 23, 42, 0.12)' }}>
              <div style={{ background: 'linear-gradient(90deg, #1d4ed8 0%, #2563eb 100%)', color: '#ffffff', padding: '0.52rem 0.95rem', display: 'flex', alignItems: 'center', gap: '0.55rem', fontWeight: 900, fontSize: '1rem' }}>
                <span style={{ width: '26px', height: '26px', borderRadius: '50%', backgroundColor: '#dc2626', color: '#ffffff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.86rem', fontWeight: 900 }}>1</span>
                <span>Search</span>
              </div>
              <div style={{ padding: '0.85rem 0.95rem', display: 'flex', flexDirection: 'column', gap: '0.7rem', flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.86rem', fontWeight: 900, color: '#0f294a', backgroundColor: '#eff6ff', padding: '0.4rem 0.65rem', borderRadius: '7px' }}>
                  <Search size={15} color="#1d4ed8" /> Search / Filter Options
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '0.55rem' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 800, color: '#334155', marginBottom: '2px' }}>Department / Ward</label>
                    <select value={filter.department} onChange={(e) => setFilter((p) => ({ ...p, department: e.target.value }))} style={fieldStyle}>
                      <option value="">Select</option>
                      {distinctOptions.departments.map((d) => <option key={d} value={d}>{d}</option>)}
                    </select>
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 800, color: '#334155', marginBottom: '2px' }}>Employee Name</label>
                    <select value={filter.employeeName} onChange={(e) => setFilter((p) => ({ ...p, employeeName: e.target.value }))} style={fieldStyle}>
                      <option value="">Select</option>
                      {distinctOptions.employees.map((n) => <option key={n} value={n}>{n}</option>)}
                    </select>
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 800, color: '#334155', marginBottom: '2px' }}>Designation</label>
                    <select value={filter.designation} onChange={(e) => setFilter((p) => ({ ...p, designation: e.target.value }))} style={fieldStyle}>
                      <option value="">Select</option>
                      {distinctOptions.designations.map((d) => <option key={d} value={d}>{d}</option>)}
                    </select>
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 800, color: '#334155', marginBottom: '2px' }}>Register Name</label>
                    <select value={filter.registerName} onChange={(e) => setFilter((p) => ({ ...p, registerName: e.target.value }))} style={fieldStyle}>
                      <option value="">Select</option>
                      {distinctOptions.registers.map((r) => <option key={r} value={r}>{r}</option>)}
                    </select>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: '0.55rem' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 800, color: '#334155', marginBottom: '2px' }}>From Date</label>
                    <input type="date" value={filter.fromDate} onChange={(e) => setFilter((p) => ({ ...p, fromDate: e.target.value }))} style={fieldStyle} />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 800, color: '#334155', marginBottom: '2px' }}>To Date</label>
                    <input type="date" value={filter.toDate} onChange={(e) => setFilter((p) => ({ ...p, toDate: e.target.value }))} style={fieldStyle} />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 800, color: '#334155', marginBottom: '2px' }}>Total Pages</label>
                    <input type="text" value={filter.totalPages} onChange={(e) => setFilter((p) => ({ ...p, totalPages: e.target.value.replace(/\D/g, '') }))} placeholder="Enter" style={fieldStyle} />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 800, color: '#334155', marginBottom: '2px' }}>Size</label>
                    <select value={filter.bookSize} onChange={(e) => setFilter((p) => ({ ...p, bookSize: e.target.value }))} style={fieldStyle}>
                      <option value="">Select</option>
                      {distinctOptions.sizes.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 800, color: '#334155', marginBottom: '2px' }}>Register Number</label>
                    <input type="text" value={filter.registerNo} onChange={(e) => setFilter((p) => ({ ...p, registerNo: e.target.value }))} placeholder="Enter" style={fieldStyle} />
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', marginTop: 'auto', paddingTop: '0.25rem' }}>
                  <button
                    type="button"
                    onClick={() => { if (filteredRecords.length > 0) handleSelectRow(filteredRecords[0]); }}
                    style={{ padding: '0.48rem 1.2rem', borderRadius: '7px', border: 'none', backgroundColor: '#15803d', color: '#ffffff', fontWeight: 900, fontSize: '0.86rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                  >
                    <Search size={15} /> Search
                  </button>
                  <button
                    type="button"
                    onClick={handleClearFilters}
                    style={{ padding: '0.48rem 1.1rem', borderRadius: '7px', border: '1.5px solid #2563eb', backgroundColor: '#ffffff', color: '#1d4ed8', fontWeight: 800, fontSize: '0.86rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                  >
                    <RotateCcw size={15} /> Clear
                  </button>
                </div>
              </div>
            </section>

            {/* PANEL 2: SEARCH RESULTS (9-Column Table) */}
            <section style={{ backgroundColor: '#ffffff', borderRadius: '12px', border: '2px solid #93c5fd', overflow: 'hidden', display: 'flex', flexDirection: 'column', boxShadow: '0 6px 18px rgba(15, 23, 42, 0.12)' }}>
              <div style={{ background: 'linear-gradient(90deg, #065f46 0%, #0d9488 100%)', color: '#ffffff', padding: '0.52rem 0.95rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontWeight: 900, fontSize: '1rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                  <span style={{ width: '26px', height: '26px', borderRadius: '50%', backgroundColor: '#dc2626', color: '#ffffff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.86rem', fontWeight: 900 }}>2</span>
                  <span>Search Results ({filteredRecords.length})</span>
                </div>
                <span style={{ fontSize: '0.78rem', opacity: 0.92 }}>Click any Register Row to Enter Location</span>
              </div>
              <div style={{ overflowX: 'auto', maxHeight: '62vh', overflowY: 'auto', flex: 1 }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                  <thead style={{ position: 'sticky', top: 0, zIndex: 5 }}>
                    <tr style={{ backgroundColor: '#1d4ed8', color: '#ffffff' }}>
                      <th style={{ padding: '0.5rem 0.5rem', border: '1px solid #3b82f6', whiteSpace: 'nowrap' }}>Register Number</th>
                      <th style={{ padding: '0.5rem 0.5rem', border: '1px solid #3b82f6', whiteSpace: 'nowrap', textAlign: 'left' }}>Department / Ward</th>
                      <th style={{ padding: '0.5rem 0.5rem', border: '1px solid #3b82f6', whiteSpace: 'nowrap', textAlign: 'left' }}>Employee Name</th>
                      <th style={{ padding: '0.5rem 0.5rem', border: '1px solid #3b82f6', whiteSpace: 'nowrap', textAlign: 'left' }}>Designation</th>
                      <th style={{ padding: '0.5rem 0.5rem', border: '1px solid #3b82f6', whiteSpace: 'nowrap', textAlign: 'left' }}>Register Name</th>
                      <th style={{ padding: '0.5rem 0.45rem', border: '1px solid #3b82f6', whiteSpace: 'nowrap' }}>From Date</th>
                      <th style={{ padding: '0.5rem 0.45rem', border: '1px solid #3b82f6', whiteSpace: 'nowrap' }}>To Date</th>
                      <th style={{ padding: '0.5rem 0.45rem', border: '1px solid #3b82f6', whiteSpace: 'nowrap' }}>Total Pages</th>
                      <th style={{ padding: '0.5rem 0.45rem', border: '1px solid #3b82f6', whiteSpace: 'nowrap' }}>Size</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      <tr><td colSpan={9} style={{ padding: '1.6rem', textAlign: 'center', fontWeight: 700, color: '#475569' }}>Loading registers...</td></tr>
                    ) : filteredRecords.length === 0 ? (
                      <tr><td colSpan={9} style={{ padding: '1.6rem', textAlign: 'center', fontWeight: 700, color: '#64748b' }}>No matching registers found.</td></tr>
                    ) : (
                      filteredRecords.map((row, idx) => (
                        <tr
                          key={row.id || idx}
                          onClick={() => handleSelectRow(row)}
                          style={{ backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafc', cursor: 'pointer' }}
                          onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = '#fef08a'; }}
                          onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = idx % 2 === 0 ? '#ffffff' : '#f8fafc'; }}
                        >
                          <td style={{ padding: '0.46rem 0.5rem', border: '1px solid #e2e8f0', color: '#1d4ed8', fontWeight: 900, whiteSpace: 'nowrap', textAlign: 'center' }}>{row.refNo || row.autoNo || '—'}</td>
                          <td style={{ padding: '0.46rem 0.5rem', border: '1px solid #e2e8f0', fontWeight: 700, whiteSpace: 'nowrap' }}>{row.departmentOrWard || row.department || '—'}</td>
                          <td style={{ padding: '0.46rem 0.5rem', border: '1px solid #e2e8f0', fontWeight: 700, whiteSpace: 'nowrap' }}>{row.employeeName || row.submittedBy || '—'}</td>
                          <td style={{ padding: '0.46rem 0.5rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap' }}>{row.designation || '—'}</td>
                          <td style={{ padding: '0.46rem 0.5rem', border: '1px solid #e2e8f0', fontWeight: 700, whiteSpace: 'nowrap' }}>{row.registerName || '—'}</td>
                          <td style={{ padding: '0.46rem 0.45rem', border: '1px solid #e2e8f0', textAlign: 'center', whiteSpace: 'nowrap' }}>{formatDateDMY(row.periodFrom)}</td>
                          <td style={{ padding: '0.46rem 0.45rem', border: '1px solid #e2e8f0', textAlign: 'center', whiteSpace: 'nowrap' }}>{formatDateDMY(row.periodTo)}</td>
                          <td style={{ padding: '0.46rem 0.45rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 800 }}>{Number(row.totalPages) || 0}</td>
                          <td style={{ padding: '0.46rem 0.45rem', border: '1px solid #e2e8f0', textAlign: 'center', whiteSpace: 'nowrap' }}>{row.bookSize || 'A4 Size Book'}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* BOTTOM ROW: Panel 3 (Selected Register Details & Input Entry) + Panel 4 (Label Print – Sample) — Shown when a record is selected */}
        {selectedRecord && (
          <div className="rr-bottom-grid" style={{ display: 'grid', gridTemplateColumns: 'minmax(460px, 1.45fr) minmax(320px, 0.85fr)', gap: '1rem', alignItems: 'stretch' }}>
            {/* PANEL 3 */}
            <section style={{ backgroundColor: '#ffffff', borderRadius: '12px', border: '2px solid #93c5fd', overflow: 'hidden', boxShadow: '0 6px 18px rgba(15, 23, 42, 0.12)' }}>
              <div style={{ background: 'linear-gradient(90deg, #1d4ed8 0%, #2563eb 100%)', color: '#ffffff', padding: '0.52rem 0.95rem', display: 'flex', alignItems: 'center', gap: '0.55rem', fontWeight: 900, fontSize: '1rem' }}>
                <span style={{ width: '26px', height: '26px', borderRadius: '50%', backgroundColor: '#dc2626', color: '#ffffff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.86rem', fontWeight: 900 }}>3</span>
                <span>Selected Register Details &amp; Input Entry</span>
              </div>

              <form onSubmit={handleSave} style={{ padding: '1rem 1.1rem', display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
                <div>
                  <div style={{ fontSize: '0.86rem', fontWeight: 900, color: '#0f294a', backgroundColor: '#eff6ff', padding: '0.4rem 0.7rem', borderRadius: '7px', marginBottom: '0.6rem' }}>
                    Selected Register Details (View Only)
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '0.6rem' }}>
                    {[
                      ['Register Number', selectedRecord.refNo || selectedRecord.autoNo || '—'],
                      ['Department / Ward', selectedRecord.departmentOrWard || selectedRecord.department || '—'],
                      ['Employee Name', selectedRecord.employeeName || selectedRecord.submittedBy || '—'],
                      ['Designation', selectedRecord.designation || '—'],
                      ['Register Name', selectedRecord.registerName || '—'],
                      ['From Date', formatDateDMY(selectedRecord.periodFrom)],
                      ['To Date', formatDateDMY(selectedRecord.periodTo)],
                      ['Total Pages', String(Number(selectedRecord.totalPages) || 0)],
                      ['Size', selectedRecord.bookSize || 'A4 Size Book']
                    ].map(([lbl, val]) => (
                      <div key={lbl}>
                        <div style={{ fontSize: '0.74rem', fontWeight: 800, color: '#475569', marginBottom: '3px' }}>{lbl}</div>
                        <input
                          type="text"
                          value={val}
                          disabled
                          readOnly
                          style={{ ...fieldStyle, backgroundColor: '#e2e8f0', color: '#0f172a', fontWeight: 800, cursor: 'not-allowed' }}
                        />
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: '0.86rem', fontWeight: 900, color: '#6b21a8', backgroundColor: '#f3e8ff', padding: '0.4rem 0.7rem', borderRadius: '7px', marginBottom: '0.6rem' }}>
                    Update Location &amp; Retention (Only these fields can be entered / edited)
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '0.7rem' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 800, color: '#0f294a', marginBottom: '3px' }}>Box Number <span style={{ color: '#dc2626' }}>*</span></label>
                      <input
                        ref={boxInputRef}
                        type="text"
                        value={locForm.boxNo}
                        onChange={(e) => setLocForm((p) => ({ ...p, boxNo: e.target.value }))}
                        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); rackInputRef.current?.focus(); } }}
                        placeholder="e.g. BX-001"
                        style={{ ...fieldStyle, border: '2px solid #9333ea', fontSize: '0.92rem', fontWeight: 800 }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 800, color: '#0f294a', marginBottom: '3px' }}>Rack Number <span style={{ color: '#dc2626' }}>*</span></label>
                      <input
                        ref={rackInputRef}
                        type="text"
                        value={locForm.rackNo}
                        onChange={(e) => setLocForm((p) => ({ ...p, rackNo: e.target.value }))}
                        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); shelfInputRef.current?.focus(); } }}
                        placeholder="e.g. RK-02"
                        style={{ ...fieldStyle, border: '2px solid #d97706', fontSize: '0.92rem', fontWeight: 800 }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 800, color: '#0f294a', marginBottom: '3px' }}>Shelf Number <span style={{ color: '#dc2626' }}>*</span></label>
                      <input
                        ref={shelfInputRef}
                        type="text"
                        value={locForm.shelfNo}
                        onChange={(e) => setLocForm((p) => ({ ...p, shelfNo: e.target.value }))}
                        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); retentionSelectRef.current?.focus(); } }}
                        placeholder="e.g. SH-05"
                        style={{ ...fieldStyle, border: '2px solid #16a34a', fontSize: '0.92rem', fontWeight: 800 }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 800, color: '#0f294a', marginBottom: '3px' }}>Retention Period <span style={{ color: '#dc2626' }}>*</span></label>
                      <select
                        ref={retentionSelectRef}
                        value={locForm.retentionPeriod}
                        onChange={(e) => {
                          setLocForm((p) => ({ ...p, retentionPeriod: e.target.value }));
                          setTimeout(() => saveBtnRef.current?.focus(), 20);
                        }}
                        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); saveBtnRef.current?.focus(); } }}
                        style={{ ...fieldStyle, border: '2px solid #2563eb', fontSize: '0.92rem', fontWeight: 800 }}
                      >
                        {RETENTION_OPTIONS.map((opt) => <option key={opt} value={opt}>{opt}</option>)}
                      </select>
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'center', gap: '0.85rem', flexWrap: 'wrap', paddingTop: '0.35rem' }}>
                  <button ref={saveBtnRef} type="submit" disabled={saving} style={{ minWidth: '145px', padding: '0.6rem 1.5rem', borderRadius: '8px', border: 'none', backgroundColor: '#16a34a', color: '#ffffff', fontWeight: 900, fontSize: '0.96rem', cursor: saving ? 'wait' : 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '7px' }}>
                    <Save size={17} /> {saving ? 'Saving...' : 'Save'}
                  </button>
                  <button type="button" onClick={handlePrintStorageLabel} style={{ minWidth: '155px', padding: '0.6rem 1.4rem', borderRadius: '8px', border: '2px solid #dc2626', backgroundColor: '#facc15', color: '#0f172a', fontWeight: 900, fontSize: '0.96rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '7px' }}>
                    <Printer size={17} /> Label Print
                  </button>
                  <button type="button" onClick={handleCancelSelection} style={{ minWidth: '125px', padding: '0.6rem 1.2rem', borderRadius: '8px', border: '1.5px solid #ef4444', backgroundColor: '#ffffff', color: '#dc2626', fontWeight: 800, fontSize: '0.92rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '7px' }}>
                    <X size={17} /> Cancel
                  </button>
                </div>
              </form>
            </section>

            {/* PANEL 4: LABEL PRINT – SAMPLE */}
            <section style={{ backgroundColor: '#ffffff', borderRadius: '12px', border: '2px solid #93c5fd', overflow: 'hidden', display: 'flex', flexDirection: 'column', boxShadow: '0 6px 18px rgba(15, 23, 42, 0.12)' }}>
              <div style={{ background: 'linear-gradient(90deg, #1d4ed8 0%, #2563eb 100%)', color: '#ffffff', padding: '0.52rem 0.95rem', display: 'flex', alignItems: 'center', gap: '0.55rem', fontWeight: 900, fontSize: '1rem' }}>
                <span style={{ width: '26px', height: '26px', borderRadius: '50%', backgroundColor: '#dc2626', color: '#ffffff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.86rem', fontWeight: 900 }}>4</span>
                <span>Label Print – Sample</span>
              </div>
              <div style={{ padding: '1rem', flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <div style={{ width: '100%', border: '2.5px solid #0a2472', borderRadius: '12px', padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.75rem', backgroundColor: '#ffffff' }}>
                  <div style={{ backgroundColor: '#062170', color: '#ffffff', textAlign: 'center', fontWeight: 900, fontSize: '0.94rem', padding: '0.6rem', borderRadius: '8px', letterSpacing: '0.4px' }}>
                    PATIENT CASE SHEET – STORAGE LABEL
                  </div>
                  {[
                    ['BOX NO.', locForm.boxNo || '—'],
                    ['CUPBOARD NO.', locForm.rackNo || '—'],
                    ['LAYER NO.', locForm.shelfNo || '—']
                  ].map(([lbl, val]) => (
                    <div key={lbl} style={{ border: '2px solid #0a2472', borderRadius: '10px', padding: '0.55rem 0.75rem', display: 'grid', gridTemplateColumns: '1fr 1fr', alignItems: 'center', gap: '0.7rem' }}>
                      <div style={{ backgroundColor: '#e0f2fe', color: '#062170', fontWeight: 900, fontSize: '0.9rem', padding: '0.5rem 0.65rem', borderRadius: '6px' }}>{lbl}</div>
                      <div style={{ border: '2px solid #0a2472', borderRadius: '8px', textAlign: 'center', fontWeight: 900, fontSize: '1.55rem', color: '#062170', padding: '0.25rem 0.45rem' }}>{val}</div>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          </div>
        )}
      </main>

      <style>{`
        @media (max-width: 1024px) {
          .rr-top-grid, .rr-bottom-grid {
            grid-template-columns: 1fr !important;
          }
        }
      `}</style>
    </div>
  );
};

export default RegisterInventoryInputPage;

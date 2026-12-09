import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search, RotateCcw, Save, Printer, FolderOpen, User, Power,
  CheckCircle, AlertTriangle, FileSearch, Check, Undo2, Edit3, ArrowLeft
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

const EMPTY_FILTER = {
  department: '',
  employeeName: '',
  designation: '',
  registerName: '',
  fromDate: '',
  toDate: '',
  totalPages: '',
  bookSize: '',
  registerNo: ''
};

const RegisterInventoryInputPage = () => {
  const navigate = useNavigate();

  // Strict single-screen state machine: 'SEARCH' | 'RESULTS' | 'INPUT'
  const [screen, setScreen] = useState('SEARCH');

  const [records, setRecords] = useState([]);
  const [searchResults, setSearchResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Step 1: Search Filters
  const [filter, setFilter] = useState(EMPTY_FILTER);
  const [showNoDataModal, setShowNoDataModal] = useState(false);

  // Step 3: Selected Record & Editable Fields
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [locForm, setLocForm] = useState({
    boxNo: '',
    rackNo: '',
    shelfNo: '',
    retentionPeriod: '5 Years'
  });

  // Step 4/5: Success Message Modal
  const [showSuccessModal, setShowSuccessModal] = useState(false);

  const boxInputRef = useRef(null);
  const rackInputRef = useRef(null);
  const shelfInputRef = useRef(null);
  const retentionSelectRef = useRef(null);
  const saveBtnRef = useRef(null);
  const noDataOkBtnRef = useRef(null);
  const successOkBtnRef = useRef(null);

  const showError = (text) => {
    setErrorMsg(text);
    setTimeout(() => setErrorMsg(''), 3800);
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
      showError('Unable to load records from database.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRecords();
  }, []);

  useEffect(() => {
    if (showNoDataModal) {
      setTimeout(() => noDataOkBtnRef.current?.focus(), 60);
    }
  }, [showNoDataModal]);

  useEffect(() => {
    if (showSuccessModal) {
      setTimeout(() => successOkBtnRef.current?.focus(), 60);
    }
  }, [showSuccessModal]);

  const distinctOptions = useMemo(() => ({
    departments: Array.from(new Set(records.map((r) => r.departmentOrWard || r.department).filter(Boolean))).sort(),
    employees: Array.from(new Set(records.map((r) => r.employeeName || r.submittedBy).filter(Boolean))).sort(),
    designations: Array.from(new Set(records.map((r) => r.designation).filter(Boolean))).sort(),
    registers: Array.from(new Set(records.map((r) => r.registerName).filter(Boolean))).sort(),
    sizes: Array.from(new Set([...SIZE_OPTIONS, ...records.map((r) => r.bookSize).filter(Boolean)]))
  }), [records]);

  const runFilter = (list, f) => {
    return list.filter((r) => {
      if (f.department && (r.departmentOrWard || r.department) !== f.department) return false;
      if (f.employeeName && (r.employeeName || r.submittedBy) !== f.employeeName) return false;
      if (f.designation && r.designation !== f.designation) return false;
      if (f.registerName && r.registerName !== f.registerName) return false;
      if (f.bookSize && (r.bookSize || 'A4 Size Book') !== f.bookSize) return false;
      if (f.totalPages.trim() && String(r.totalPages || '') !== f.totalPages.trim()) return false;
      if (f.registerNo.trim()) {
        const q = f.registerNo.trim().toLowerCase();
        const hay = `${r.refNo || ''} ${r.autoNo || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (f.fromDate) {
        const fDmy = formatDateDMY(f.fromDate);
        if (formatDateDMY(r.periodFrom) !== fDmy && r.periodFrom !== f.fromDate) return false;
      }
      if (f.toDate) {
        const tDmy = formatDateDMY(f.toDate);
        if (formatDateDMY(r.periodTo) !== tDmy && r.periodTo !== f.toDate) return false;
      }
      return true;
    });
  };

  // STEP 1 -> STEP 2 (or No Data Alert)
  const handleSearch = (e) => {
    if (e && e.preventDefault) e.preventDefault();
    const matched = runFilter(records, filter);
    if (matched.length === 0) {
      setSearchResults([]);
      setShowNoDataModal(true);
    } else {
      setShowNoDataModal(false);
      setSearchResults(matched);
      setScreen('RESULTS');
    }
  };

  const handleClearFilters = () => {
    setFilter(EMPTY_FILTER);
    setShowNoDataModal(false);
  };

  // STEP 2 -> STEP 3
  const handleSelectRow = (row) => {
    setSelectedRecord(row);
    setLocForm({
      boxNo: row.boxNo || '',
      rackNo: row.rackNo || '',
      shelfNo: row.shelfNo || '',
      retentionPeriod: row.retentionPeriod || '5 Years'
    });
    setScreen('INPUT');
    setTimeout(() => {
      if (boxInputRef.current) {
        boxInputRef.current.focus();
        boxInputRef.current.select();
      }
    }, 60);
  };

  // STEP 3 Revert -> Discard unsaved edits & return to STEP 1 (Search Screen)
  const handleRevert = () => {
    setSelectedRecord(null);
    setLocForm({ boxNo: '', rackNo: '', shelfNo: '', retentionPeriod: '5 Years' });
    setScreen('SEARCH');
  };

  // STEP 3 -> STEP 4 Save
  const handleSave = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!selectedRecord) {
      showError('Please select a register record first.');
      return;
    }
    if (!locForm.rackNo.trim()) {
      showError('Please enter Rack Number.');
      rackInputRef.current?.focus();
      return;
    }
    if (!locForm.shelfNo.trim()) {
      showError('Please enter Shelf Number.');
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
      const res = await fetch(`${API_BASE_URL}/api/record-room-inventory/${selectedRecord.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: selectedRecord.id,
          boxNo: updatedPayload.boxNo,
          rackNo: updatedPayload.rackNo,
          shelfNo: updatedPayload.shelfNo,
          retentionPeriod: updatedPayload.retentionPeriod
        })
      });
      if (!res.ok) {
        showError('Failed to save record to database.');
        return;
      }
      setRecords((prev) => prev.map((item) => (item.id === selectedRecord.id ? updatedPayload : item)));
      setShowSuccessModal(true);
    } catch {
      showError('Connection error while saving.');
    } finally {
      setSaving(false);
    }
  };

  // STEP 5: Success OK -> Clear all fields & return to STEP 1 (Search Screen)
  const handleSuccessOk = () => {
    setShowSuccessModal(false);
    setSelectedRecord(null);
    setLocForm({ boxNo: '', rackNo: '', shelfNo: '', retentionPeriod: '5 Years' });
    setFilter(EMPTY_FILTER);
    setSearchResults([]);
    setScreen('SEARCH');
  };

  // Independent A4 Landscape Label Print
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
    padding: '0.58rem 0.72rem',
    borderRadius: '8px',
    border: '1.5px solid #94a3b8',
    fontSize: '0.92rem',
    fontWeight: 700,
    color: '#0f172a',
    backgroundColor: '#ffffff',
    boxSizing: 'border-box',
    outline: 'none'
  };

  return (
    <div style={{ width: '100%', minHeight: '100vh', backgroundColor: '#e2e8f0', display: 'flex', flexDirection: 'column', fontFamily: "'Segoe UI', Roboto, Arial, sans-serif", color: '#0f172a', overflowX: 'hidden' }}>
      {/* Error Toast */}
      {errorMsg && (
        <div style={{ position: 'fixed', top: '16px', right: '20px', zIndex: 99999, backgroundColor: '#dc2626', color: '#ffffff', padding: '0.75rem 1.25rem', borderRadius: '8px', fontWeight: 800, fontSize: '0.92rem', boxShadow: '0 10px 25px rgba(0,0,0,0.3)', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <AlertTriangle size={18} />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* TOP HEADER BAR */}
      <header style={{ background: 'linear-gradient(90deg, #071b44 0%, #0f3b7a 60%, #1d4ed8 100%)', color: '#ffffff', padding: '0.6rem 1.4rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem', boxShadow: '0 4px 12px rgba(0,0,0,0.22)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem' }}>
          <img src={tnLogo} alt="TN Emblem" style={{ width: '46px', height: '46px', borderRadius: '50%', border: '2px solid #facc15', backgroundColor: '#ffffff', padding: '2px' }} />
          <div>
            <div style={{ fontWeight: 900, fontSize: '1.2rem', lineHeight: 1.15 }}>Government Hospital, Virudhachalam</div>
            <div style={{ fontSize: '0.88rem', color: '#facc15', fontWeight: 800 }}>Record Room – Register Inventory</div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => navigate('/record-room-login')}
            style={{ backgroundColor: '#facc15', color: '#071b44', border: '2px solid #eab308', borderRadius: '8px', padding: '0.45rem 1.05rem', fontWeight: 900, fontSize: '0.88rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            <FolderOpen size={16} /> Record Room
          </button>
          <div style={{ backgroundColor: 'rgba(255,255,255,0.14)', border: '1px solid rgba(255,255,255,0.35)', borderRadius: '8px', padding: '0.45rem 0.95rem', fontWeight: 800, fontSize: '0.86rem', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <User size={15} /> Admin (HQ)
          </div>
          <button
            type="button"
            onClick={() => navigate('/')}
            title="Exit to Home"
            style={{ backgroundColor: '#dc2626', color: '#ffffff', border: 'none', borderRadius: '8px', width: '38px', height: '38px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <Power size={18} />
          </button>
        </div>
      </header>

      {/* MAIN FULL-MONITOR STAGE (ONLY ONE SCREEN AT A TIME) */}
      <main style={{ flex: 1, padding: '1.25rem 1.5rem', width: '100%', boxSizing: 'border-box', display: 'flex', flexDirection: 'column' }}>

        {/* SCREEN 1: SEARCH SCREEN (Full Monitor) */}
        {screen === 'SEARCH' && (
          <form
            onSubmit={handleSearch}
            style={{
              flex: 1,
              backgroundColor: '#ffffff',
              borderRadius: '14px',
              border: '2px solid #93c5fd',
              boxShadow: '0 8px 24px rgba(15,23,42,0.1)',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column'
            }}
          >
            <div style={{ background: 'linear-gradient(90deg, #1d4ed8 0%, #2563eb 100%)', color: '#ffffff', padding: '0.8rem 1.25rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem', fontWeight: 900, fontSize: '1.08rem' }}>
                <span style={{ backgroundColor: '#be123c', color: '#ffffff', width: '30px', height: '30px', borderRadius: '50%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.92rem', fontWeight: 900 }}>1</span>
                <span>Search – Register Inventory</span>
              </div>
              <span style={{ fontSize: '0.82rem', fontWeight: 800, backgroundColor: 'rgba(255,255,255,0.18)', padding: '0.25rem 0.75rem', borderRadius: '999px' }}>
                {loading ? 'Loading Database...' : `Total Records: ${records.length}`}
              </span>
            </div>

            <div style={{ flex: 1, padding: '1.5rem 1.5rem', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '1.5rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                {/* Row 1: 4 Dropdowns */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '1rem' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.86rem', fontWeight: 800, color: '#1e293b', marginBottom: '6px' }}>Department / Ward</label>
                    <select value={filter.department} onChange={(e) => setFilter((p) => ({ ...p, department: e.target.value }))} style={fieldStyle}>
                      <option value="">Select</option>
                      {distinctOptions.departments.map((d) => <option key={d} value={d}>{d}</option>)}
                    </select>
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.86rem', fontWeight: 800, color: '#1e293b', marginBottom: '6px' }}>Employee Name</label>
                    <select value={filter.employeeName} onChange={(e) => setFilter((p) => ({ ...p, employeeName: e.target.value }))} style={fieldStyle}>
                      <option value="">Select</option>
                      {distinctOptions.employees.map((em) => <option key={em} value={em}>{em}</option>)}
                    </select>
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.86rem', fontWeight: 800, color: '#1e293b', marginBottom: '6px' }}>Designation</label>
                    <select value={filter.designation} onChange={(e) => setFilter((p) => ({ ...p, designation: e.target.value }))} style={fieldStyle}>
                      <option value="">Select</option>
                      {distinctOptions.designations.map((ds) => <option key={ds} value={ds}>{ds}</option>)}
                    </select>
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.86rem', fontWeight: 800, color: '#1e293b', marginBottom: '6px' }}>Register Name</label>
                    <select value={filter.registerName} onChange={(e) => setFilter((p) => ({ ...p, registerName: e.target.value }))} style={fieldStyle}>
                      <option value="">Select</option>
                      {distinctOptions.registers.map((rg) => <option key={rg} value={rg}>{rg}</option>)}
                    </select>
                  </div>
                </div>

                {/* Row 2: 5 Fields */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: '1rem' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.86rem', fontWeight: 800, color: '#1e293b', marginBottom: '6px' }}>From Date</label>
                    <input type="date" value={filter.fromDate} onChange={(e) => setFilter((p) => ({ ...p, fromDate: e.target.value }))} style={fieldStyle} />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.86rem', fontWeight: 800, color: '#1e293b', marginBottom: '6px' }}>To Date</label>
                    <input type="date" value={filter.toDate} onChange={(e) => setFilter((p) => ({ ...p, toDate: e.target.value }))} style={fieldStyle} />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.86rem', fontWeight: 800, color: '#1e293b', marginBottom: '6px' }}>Total Pages</label>
                    <input type="text" placeholder="Enter" value={filter.totalPages} onChange={(e) => setFilter((p) => ({ ...p, totalPages: e.target.value }))} style={fieldStyle} />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.86rem', fontWeight: 800, color: '#1e293b', marginBottom: '6px' }}>Size</label>
                    <select value={filter.bookSize} onChange={(e) => setFilter((p) => ({ ...p, bookSize: e.target.value }))} style={fieldStyle}>
                      <option value="">Select</option>
                      {distinctOptions.sizes.map((sz) => <option key={sz} value={sz}>{sz}</option>)}
                    </select>
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.86rem', fontWeight: 800, color: '#1e293b', marginBottom: '6px' }}>Register Number</label>
                    <input type="text" placeholder="Enter" value={filter.registerNo} onChange={(e) => setFilter((p) => ({ ...p, registerNo: e.target.value }))} style={fieldStyle} />
                  </div>
                </div>
              </div>

              {/* Search & Clear Buttons */}
              <div style={{ display: 'flex', justifyContent: 'center', gap: '1rem', paddingTop: '1.25rem', borderTop: '1.5px solid #e2e8f0' }}>
                <button
                  type="submit"
                  disabled={loading}
                  style={{ backgroundColor: '#15803d', color: '#ffffff', border: 'none', borderRadius: '10px', padding: '0.75rem 2.6rem', fontWeight: 900, fontSize: '1rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '8px', boxShadow: '0 4px 12px rgba(21,128,61,0.32)' }}
                >
                  <Search size={18} /> Search
                </button>
                <button
                  type="button"
                  onClick={handleClearFilters}
                  style={{ backgroundColor: '#ffffff', color: '#1e40af', border: '2px solid #93c5fd', borderRadius: '10px', padding: '0.72rem 2.2rem', fontWeight: 900, fontSize: '1rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '8px' }}
                >
                  <RotateCcw size={17} /> Clear
                </button>
              </div>
            </div>
          </form>
        )}

        {/* SCREEN 2: SEARCH RESULTS TABLE (Full Monitor — Screen 1 is Hidden) */}
        {screen === 'RESULTS' && (
          <div style={{ flex: 1, backgroundColor: '#ffffff', borderRadius: '14px', border: '2px solid #93c5fd', boxShadow: '0 8px 24px rgba(15,23,42,0.1)', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
            <div style={{ background: 'linear-gradient(90deg, #1d4ed8 0%, #1e40af 100%)', color: '#ffffff', padding: '0.8rem 1.25rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem', fontWeight: 900, fontSize: '1.08rem' }}>
                <span style={{ backgroundColor: '#be123c', color: '#ffffff', width: '30px', height: '30px', borderRadius: '50%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.92rem', fontWeight: 900 }}>2</span>
                <span>Search Results – Register List (Click Register Number to view / update)</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <span style={{ fontSize: '0.84rem', fontWeight: 800, backgroundColor: 'rgba(255,255,255,0.18)', padding: '0.28rem 0.8rem', borderRadius: '999px' }}>
                  {searchResults.length} Matching Records
                </span>
                <button
                  type="button"
                  onClick={() => setScreen('SEARCH')}
                  style={{ backgroundColor: '#ffffff', color: '#1e3a8a', border: 'none', borderRadius: '8px', padding: '0.42rem 0.95rem', fontWeight: 900, fontSize: '0.84rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  <ArrowLeft size={15} /> Back to Search
                </button>
              </div>
            </div>

            <div style={{ flex: 1, overflowX: 'auto', overflowY: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem', minWidth: '1100px' }}>
                <thead>
                  <tr style={{ backgroundColor: '#1e3a8a', color: '#ffffff', position: 'sticky', top: 0, zIndex: 2 }}>
                    <th style={{ padding: '0.8rem 0.65rem', textAlign: 'center', borderRight: '1px solid #3b82f6', width: '65px' }}>Sl. No.</th>
                    <th style={{ padding: '0.8rem 0.75rem', textAlign: 'left', borderRight: '1px solid #3b82f6' }}>Register Number</th>
                    <th style={{ padding: '0.8rem 0.75rem', textAlign: 'left', borderRight: '1px solid #3b82f6' }}>Department / Ward</th>
                    <th style={{ padding: '0.8rem 0.75rem', textAlign: 'left', borderRight: '1px solid #3b82f6' }}>Employee Name</th>
                    <th style={{ padding: '0.8rem 0.75rem', textAlign: 'left', borderRight: '1px solid #3b82f6' }}>Designation</th>
                    <th style={{ padding: '0.8rem 0.75rem', textAlign: 'left', borderRight: '1px solid #3b82f6' }}>Register Name</th>
                    <th style={{ padding: '0.8rem 0.75rem', textAlign: 'center', borderRight: '1px solid #3b82f6' }}>From Date</th>
                    <th style={{ padding: '0.8rem 0.75rem', textAlign: 'center', borderRight: '1px solid #3b82f6' }}>To Date</th>
                    <th style={{ padding: '0.8rem 0.75rem', textAlign: 'center', borderRight: '1px solid #3b82f6' }}>Total Pages</th>
                    <th style={{ padding: '0.8rem 0.75rem', textAlign: 'left' }}>Size</th>
                  </tr>
                </thead>
                <tbody>
                  {searchResults.map((row, idx) => (
                    <tr
                      key={row.id || idx}
                      onClick={() => handleSelectRow(row)}
                      title="Click to open and update this register"
                      style={{
                        cursor: 'pointer',
                        backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafc',
                        borderBottom: '1px solid #cbd5e1',
                        transition: 'background-color 0.12s ease'
                      }}
                      onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = '#fef9c3'; }}
                      onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = idx % 2 === 0 ? '#ffffff' : '#f8fafc'; }}
                    >
                      <td style={{ padding: '0.72rem 0.65rem', textAlign: 'center', fontWeight: 800, color: '#334155', borderRight: '1px solid #e2e8f0' }}>{idx + 1}</td>
                      <td style={{ padding: '0.72rem 0.75rem', fontWeight: 900, color: '#1d4ed8', textDecoration: 'underline', whiteSpace: 'nowrap', borderRight: '1px solid #e2e8f0' }}>{row.autoNo || row.refNo || '—'}</td>
                      <td style={{ padding: '0.72rem 0.75rem', fontWeight: 700, borderRight: '1px solid #e2e8f0' }}>{row.departmentOrWard || row.department || '—'}</td>
                      <td style={{ padding: '0.72rem 0.75rem', fontWeight: 700, borderRight: '1px solid #e2e8f0' }}>{row.employeeName || row.submittedBy || '—'}</td>
                      <td style={{ padding: '0.72rem 0.75rem', borderRight: '1px solid #e2e8f0' }}>{row.designation || '—'}</td>
                      <td style={{ padding: '0.72rem 0.75rem', fontWeight: 800, borderRight: '1px solid #e2e8f0' }}>{row.registerName || '—'}</td>
                      <td style={{ padding: '0.72rem 0.75rem', textAlign: 'center', whiteSpace: 'nowrap', borderRight: '1px solid #e2e8f0' }}>{formatDateDMY(row.periodFrom)}</td>
                      <td style={{ padding: '0.72rem 0.75rem', textAlign: 'center', whiteSpace: 'nowrap', borderRight: '1px solid #e2e8f0' }}>{formatDateDMY(row.periodTo)}</td>
                      <td style={{ padding: '0.72rem 0.75rem', textAlign: 'center', fontWeight: 800, borderRight: '1px solid #e2e8f0' }}>{row.totalPages || 0}</td>
                      <td style={{ padding: '0.72rem 0.75rem', whiteSpace: 'nowrap' }}>{row.bookSize || 'A4 Size Book'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* SCREEN 3: SELECTED REGISTER DETAILS & INPUT (Full Monitor — Screens 1 & 2 are Hidden) */}
        {screen === 'INPUT' && selectedRecord && (
          <form
            onSubmit={handleSave}
            style={{
              flex: 1,
              backgroundColor: '#ffffff',
              borderRadius: '14px',
              border: '2px solid #93c5fd',
              boxShadow: '0 8px 24px rgba(15,23,42,0.1)',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column'
            }}
          >
            <div style={{ background: 'linear-gradient(90deg, #1d4ed8 0%, #2563eb 100%)', color: '#ffffff', padding: '0.8rem 1.25rem', display: 'flex', alignItems: 'center', gap: '0.7rem', fontWeight: 900, fontSize: '1.08rem' }}>
              <span style={{ backgroundColor: '#be123c', color: '#ffffff', width: '30px', height: '30px', borderRadius: '50%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.92rem', fontWeight: 900 }}>3</span>
              <span>Register Details – Update Location &amp; Retention</span>
            </div>

            <div style={{ flex: 1, padding: '1.5rem', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '1.5rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                {/* View-Only Disabled Details Row 1 */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '1rem' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 800, color: '#334155', marginBottom: '5px' }}>Register Number</label>
                    <input disabled value={selectedRecord.autoNo || selectedRecord.refNo || '—'} style={{ ...fieldStyle, backgroundColor: '#e2e8f0', color: '#0f172a', cursor: 'not-allowed', fontWeight: 900 }} />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 800, color: '#334155', marginBottom: '5px' }}>Department / Ward</label>
                    <input disabled value={selectedRecord.departmentOrWard || selectedRecord.department || '—'} style={{ ...fieldStyle, backgroundColor: '#e2e8f0', color: '#0f172a', cursor: 'not-allowed' }} />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 800, color: '#334155', marginBottom: '5px' }}>Employee Name</label>
                    <input disabled value={selectedRecord.employeeName || selectedRecord.submittedBy || '—'} style={{ ...fieldStyle, backgroundColor: '#e2e8f0', color: '#0f172a', cursor: 'not-allowed' }} />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 800, color: '#334155', marginBottom: '5px' }}>Designation</label>
                    <input disabled value={selectedRecord.designation || '—'} style={{ ...fieldStyle, backgroundColor: '#e2e8f0', color: '#0f172a', cursor: 'not-allowed' }} />
                  </div>
                </div>

                {/* View-Only Disabled Details Row 2 */}
                <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr 1fr 0.8fr 1fr', gap: '1rem' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 800, color: '#334155', marginBottom: '5px' }}>Register Name</label>
                    <input disabled value={selectedRecord.registerName || '—'} style={{ ...fieldStyle, backgroundColor: '#e2e8f0', color: '#0f172a', cursor: 'not-allowed' }} />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 800, color: '#334155', marginBottom: '5px' }}>From Date</label>
                    <input disabled value={formatDateDMY(selectedRecord.periodFrom)} style={{ ...fieldStyle, backgroundColor: '#e2e8f0', color: '#0f172a', cursor: 'not-allowed' }} />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 800, color: '#334155', marginBottom: '5px' }}>To Date</label>
                    <input disabled value={formatDateDMY(selectedRecord.periodTo)} style={{ ...fieldStyle, backgroundColor: '#e2e8f0', color: '#0f172a', cursor: 'not-allowed' }} />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 800, color: '#334155', marginBottom: '5px' }}>Total Pages</label>
                    <input disabled value={String(selectedRecord.totalPages || 0)} style={{ ...fieldStyle, backgroundColor: '#e2e8f0', color: '#0f172a', cursor: 'not-allowed' }} />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 800, color: '#334155', marginBottom: '5px' }}>Size</label>
                    <input disabled value={selectedRecord.bookSize || 'A4 Size Book'} style={{ ...fieldStyle, backgroundColor: '#e2e8f0', color: '#0f172a', cursor: 'not-allowed' }} />
                  </div>
                </div>

                {/* Editable Section Header */}
                <div style={{ background: 'linear-gradient(90deg, #ede9fe 0%, #e0e7ff 100%)', border: '1.5px solid #c4b5fd', borderRadius: '8px', padding: '0.6rem 1rem', display: 'flex', alignItems: 'center', gap: '8px', color: '#3730a3', fontWeight: 900, fontSize: '0.95rem' }}>
                  <span style={{ backgroundColor: '#6d28d9', color: '#ffffff', width: '26px', height: '26px', borderRadius: '6px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Edit3 size={15} />
                  </span>
                  <span>Update Location &amp; Retention (Editable Fields)</span>
                </div>

                {/* Active Editable Fields with Automatic Enter Navigation */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '1.1rem' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.88rem', fontWeight: 900, color: '#0f172a', marginBottom: '6px' }}>
                      Box Number <span style={{ color: '#dc2626' }}>*</span>
                    </label>
                    <input
                      ref={boxInputRef}
                      type="text"
                      placeholder="e.g. BX-001"
                      value={locForm.boxNo}
                      onChange={(e) => setLocForm((p) => ({ ...p, boxNo: e.target.value }))}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          rackInputRef.current?.focus();
                          rackInputRef.current?.select();
                        }
                      }}
                      style={{ ...fieldStyle, border: '2px solid #6366f1', fontSize: '1rem', padding: '0.68rem 0.8rem' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.88rem', fontWeight: 900, color: '#0f172a', marginBottom: '6px' }}>
                      Rack Number <span style={{ color: '#dc2626' }}>*</span>
                    </label>
                    <input
                      ref={rackInputRef}
                      type="text"
                      placeholder="e.g. RK-02"
                      value={locForm.rackNo}
                      onChange={(e) => setLocForm((p) => ({ ...p, rackNo: e.target.value }))}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          shelfInputRef.current?.focus();
                          shelfInputRef.current?.select();
                        }
                      }}
                      style={{ ...fieldStyle, border: '2px solid #d97706', fontSize: '1rem', padding: '0.68rem 0.8rem' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.88rem', fontWeight: 900, color: '#0f172a', marginBottom: '6px' }}>
                      Shelf Number <span style={{ color: '#dc2626' }}>*</span>
                    </label>
                    <input
                      ref={shelfInputRef}
                      type="text"
                      placeholder="e.g. SH-05"
                      value={locForm.shelfNo}
                      onChange={(e) => setLocForm((p) => ({ ...p, shelfNo: e.target.value }))}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          retentionSelectRef.current?.focus();
                        }
                      }}
                      style={{ ...fieldStyle, border: '2px solid #16a34a', fontSize: '1rem', padding: '0.68rem 0.8rem' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.88rem', fontWeight: 900, color: '#0f172a', marginBottom: '6px' }}>
                      Retention Period <span style={{ color: '#dc2626' }}>*</span>
                    </label>
                    <select
                      ref={retentionSelectRef}
                      value={locForm.retentionPeriod}
                      onChange={(e) => {
                        setLocForm((p) => ({ ...p, retentionPeriod: e.target.value }));
                        setTimeout(() => saveBtnRef.current?.focus(), 40);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          saveBtnRef.current?.focus();
                        }
                      }}
                      style={{ ...fieldStyle, border: '2px solid #7c3aed', fontSize: '1rem', padding: '0.68rem 0.8rem' }}
                    >
                      {RETENTION_OPTIONS.map((opt) => <option key={opt} value={opt}>{opt}</option>)}
                    </select>
                  </div>
                </div>
              </div>

              {/* Action Buttons: Save | Label Print | Revert (NO Cancel button) */}
              <div style={{ display: 'flex', justifyContent: 'center', gap: '1.2rem', flexWrap: 'wrap', paddingTop: '1.25rem', borderTop: '1.5px solid #e2e8f0' }}>
                <button
                  ref={saveBtnRef}
                  type="submit"
                  disabled={saving}
                  style={{ backgroundColor: '#15803d', color: '#ffffff', border: 'none', borderRadius: '10px', padding: '0.78rem 2.6rem', fontWeight: 900, fontSize: '1rem', cursor: saving ? 'wait' : 'pointer', display: 'inline-flex', alignItems: 'center', gap: '8px', boxShadow: '0 4px 12px rgba(21,128,61,0.32)' }}
                >
                  <Save size={18} /> {saving ? 'Saving...' : 'Save'}
                </button>
                <button
                  type="button"
                  onClick={handlePrintStorageLabel}
                  style={{ backgroundColor: '#facc15', color: '#0f172a', border: '2px solid #eab308', borderRadius: '10px', padding: '0.75rem 2.1rem', fontWeight: 900, fontSize: '1rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '8px', boxShadow: '0 4px 12px rgba(234,179,8,0.28)' }}
                >
                  <Printer size={18} /> Label Print
                </button>
                <button
                  type="button"
                  onClick={handleRevert}
                  style={{ backgroundColor: '#ffffff', color: '#1e40af', border: '2px solid #93c5fd', borderRadius: '10px', padding: '0.75rem 2.1rem', fontWeight: 900, fontSize: '1rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '8px' }}
                >
                  <Undo2 size={18} /> Revert
                </button>
              </div>
            </div>
          </form>
        )}
      </main>

      {/* NO DATA AVAILABLE ALERT BOX */}
      {showNoDataModal && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.58)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <div style={{ backgroundColor: '#ffffff', borderRadius: '16px', border: '2px solid #93c5fd', boxShadow: '0 24px 60px rgba(0,0,0,0.35)', maxWidth: '440px', width: '100%', padding: '2.2rem 1.8rem', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.9rem' }}>
            <div style={{ width: '68px', height: '68px', borderRadius: '18px', backgroundColor: '#ede9fe', color: '#4338ca', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <FileSearch size={38} />
            </div>
            <div style={{ fontSize: '1.4rem', fontWeight: 900, color: '#0f172a' }}>No Data Available</div>
            <div style={{ fontSize: '0.96rem', fontWeight: 600, color: '#475569' }}>
              No records found for the given search criteria.
            </div>
            <button
              ref={noDataOkBtnRef}
              type="button"
              onClick={() => {
                setShowNoDataModal(false);
                setScreen('SEARCH');
              }}
              style={{ marginTop: '0.5rem', backgroundColor: '#2563eb', color: '#ffffff', border: 'none', borderRadius: '10px', padding: '0.68rem 2.8rem', fontWeight: 900, fontSize: '1rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px', boxShadow: '0 4px 12px rgba(37,99,235,0.35)' }}
            >
              <Check size={18} /> OK
            </button>
          </div>
        </div>
      )}

      {/* SUCCESS ALERT BOX -> OK RETURNS TO SEARCH SCREEN */}
      {showSuccessModal && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.58)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <div style={{ backgroundColor: '#ffffff', borderRadius: '16px', border: '2px solid #93c5fd', boxShadow: '0 24px 60px rgba(0,0,0,0.35)', maxWidth: '460px', width: '100%', overflow: 'hidden' }}>
            <div style={{ background: 'linear-gradient(90deg, #1d4ed8 0%, #2563eb 100%)', color: '#ffffff', padding: '0.75rem 1.2rem', display: 'flex', alignItems: 'center', gap: '0.65rem', fontWeight: 900, fontSize: '1.05rem' }}>
              <span style={{ backgroundColor: '#be123c', color: '#ffffff', width: '28px', height: '28px', borderRadius: '50%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.88rem', fontWeight: 900 }}>4</span>
              <span>Confirmation Message</span>
            </div>
            <div style={{ padding: '1.8rem 1.5rem', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1.25rem' }}>
              <div style={{ width: '100%', backgroundColor: '#dcfce7', border: '2px solid #86efac', borderRadius: '14px', padding: '1.6rem 1.2rem', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.75rem', textAlign: 'center' }}>
                <CheckCircle size={52} color="#15803d" />
                <div style={{ fontSize: '1.3rem', fontWeight: 900, color: '#0f172a' }}>Record Successfully Saved</div>
              </div>
              <button
                ref={successOkBtnRef}
                type="button"
                onClick={handleSuccessOk}
                style={{ backgroundColor: '#2563eb', color: '#ffffff', border: 'none', borderRadius: '10px', padding: '0.7rem 3rem', fontWeight: 900, fontSize: '1rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px', boxShadow: '0 4px 12px rgba(37,99,235,0.35)' }}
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

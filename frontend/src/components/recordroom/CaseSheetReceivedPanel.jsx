import React, { useState, useEffect, useRef } from 'react';
import { Calendar, Save, RotateCcw, X, Info, User, FileText, Box, Archive, Layers, CheckCircle2, RefreshCw, Printer, Search, Edit3 } from 'lucide-react';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'https://api.ghvdm.org';

// Strictly ONLY the 5 existing Antigravity Prefixes & Destination Table Mapping
const ANTIGRAVITY_DISCHARGE_TYPES = [
  { prefix: 'GEN-', table: 'general_side_discharge', label: 'GEN- — General Side Discharge' },
  { prefix: 'MAT-', table: 'maternity_block_discharge', label: 'MAT- — Maternity Block Discharge' },
  { prefix: 'MLC-', table: 'mlc_discharge', label: 'MLC- — Medico-Legal Case (MLC)' },
  { prefix: 'INSU-', table: 'insurance_block_discharge', label: 'INSU- — Insurance / CMCHIS Block Discharge' },
  { prefix: 'DEA-', table: 'death_discharge', label: 'DEA- — Death Discharge' }
];

const BOX_OPTIONS = Array.from({ length: 200 }, (_, i) => String(i + 1));
const CUPBOARD_OPTIONS = Array.from({ length: 50 }, (_, i) => String(i + 1));
const LAYER_OPTIONS = Array.from({ length: 20 }, (_, i) => String(i + 1));

const LOCAL_STORAGE_KEY = 'ghvdm_rr_case_sheet_received_v1';

const getTodayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const formatIsoToDmy = (val) => {
  if (!val) return '—';
  const m = String(val).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : val;
};

const CaseSheetReceivedPanel = ({ onClose }) => {
  const [receivingDate, setReceivingDate] = useState(getTodayIso());
  const [prefixCode, setPrefixCode] = useState('GEN-');
  const [serialFrom, setSerialFrom] = useState('');
  const [serialTo, setSerialTo] = useState('');
  const [ipFrom, setIpFrom] = useState('');
  const [patientNameFrom, setPatientNameFrom] = useState('');
  const [ipTo, setIpTo] = useState('');
  const [patientNameTo, setPatientNameTo] = useState('');
  const [boxNumber, setBoxNumber] = useState('1');
  const [cupboardNumber, setCupboardNumber] = useState('1');
  const [layerNumber, setLayerNumber] = useState('1');

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [toastMsg, setToastMsg] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [searchBoxQuery, setSearchBoxQuery] = useState('');
  const [searchTextQuery, setSearchTextQuery] = useState('');
  const [receivedList, setReceivedList] = useState(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(LOCAL_STORAGE_KEY) || '[]');
      return Array.isArray(raw) ? raw : [];
    } catch {
      return [];
    }
  });

  const serialFromInputRef = useRef(null);

  const showToast = (msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 3000);
  };

  const fetchReceivedList = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/record-room/case-sheet-received`);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          setReceivedList(data);
          localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(data));
        }
      }
    } catch {}
  };

  useEffect(() => {
    fetchReceivedList();
  }, []);

  // Read-only auto-lookup of existing Antigravity IP Number & Patient Name for From / To serial numbers
  const lookupSerial = async (prefix, serial, target) => {
    if (!prefix || !serial.trim()) return;
    try {
      const res = await fetch(
        `${API_BASE_URL}/api/record-room/case-sheet-received/lookup?prefix=${encodeURIComponent(prefix)}&serial=${encodeURIComponent(serial.trim())}`
      );
      if (res.ok) {
        const data = await res.json();
        if (data?.found) {
          if (target === 'FROM') {
            if (data.ipNumber) setIpFrom(String(data.ipNumber));
            if (data.patientName) setPatientNameFrom(String(data.patientName));
          } else {
            if (data.ipNumber) setIpTo(String(data.ipNumber));
            if (data.patientName) setPatientNameTo(String(data.patientName));
          }
        }
      }
    } catch {}
  };

  const handleClearCaseSheetOnly = () => {
    setEditingId(null);
    setSerialFrom('');
    setSerialTo('');
    setIpFrom('');
    setPatientNameFrom('');
    setIpTo('');
    setPatientNameTo('');
    setErrorMsg('');
    setTimeout(() => {
      if (serialFromInputRef.current) serialFromInputRef.current.focus();
    }, 40);
  };

  const handleLoadForEdit = (row) => {
    if (!row) return;
    setEditingId(row.id ?? null);
    setReceivingDate(row.receivingDate || getTodayIso());
    setPrefixCode(row.prefixCode || 'GEN-');
    setSerialFrom(String(row.serialFrom || ''));
    setSerialTo(String(row.serialTo || ''));
    setIpFrom(String(row.ipFrom || ''));
    setPatientNameFrom(String(row.patientNameFrom || ''));
    setIpTo(String(row.ipTo || ''));
    setPatientNameTo(String(row.patientNameTo || ''));
    setBoxNumber(String(row.boxNumber || '1'));
    setCupboardNumber(String(row.cupboardNumber || '1'));
    setLayerNumber(String(row.layerNumber || '1'));
    setErrorMsg('');
    setSearchModalOpen(false);
    showToast(`✎ Loaded Box No. ${row.boxNumber} (${row.prefixCode}${row.serialFrom}–${row.serialTo}) for editing.`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const filteredSearchRows = receivedList.filter((row) => {
    const bq = searchBoxQuery.trim().toLowerCase();
    const tq = searchTextQuery.trim().toLowerCase();
    if (bq && !String(row.boxNumber || '').toLowerCase().includes(bq)) return false;
    if (tq) {
      const hay = [
        row.boxNumber,
        row.cupboardNumber,
        row.layerNumber,
        row.prefixCode,
        row.serialFrom,
        row.serialTo,
        row.ipFrom,
        row.patientNameFrom,
        row.ipTo,
        row.patientNameTo,
        row.receivingDate
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(tq)) return false;
    }
    return true;
  });

  const handlePrintStorageLabel = (bNo = boxNumber, cNo = cupboardNumber, lNo = layerNumber) => {
    const safeBox = String(bNo || '1').replace(/[<>&"]/g, '');
    const safeCup = String(cNo || '1').replace(/[<>&"]/g, '');
    const safeLay = String(lNo || '1').replace(/[<>&"]/g, '');

    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>PATIENT CASE SHEET - STORAGE LABEL</title>
  <style>
    @page { size: A4 landscape; margin: 12mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 16px;
      font-family: 'Segoe UI', Arial, Helvetica, sans-serif;
      background: #ffffff;
      display: flex;
      justify-content: center;
      align-items: center;
      min-height: 100vh;
    }
    .label-card {
      width: 100%;
      max-width: 960px;
      border: 4px solid #0a2472;
      border-radius: 16px;
      padding: 20px;
      background: #ffffff;
      display: flex;
      flex-direction: column;
      gap: 18px;
    }
    .header-bar {
      background: #062170;
      color: #ffffff;
      text-align: center;
      font-size: 40px;
      font-weight: 900;
      letter-spacing: 1px;
      padding: 16px 20px;
      border-radius: 14px;
      text-transform: uppercase;
    }
    .row-card {
      border: 3.5px solid #0a2472;
      border-radius: 16px;
      padding: 16px 20px;
      display: grid;
      grid-template-columns: 112px 1fr 1.1fr;
      align-items: center;
      gap: 18px;
      background: #ffffff;
    }
    .icon-box {
      width: 104px;
      height: 104px;
      border-radius: 18px;
      background: #bae6fd;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .field-title {
      background: #e0f2fe;
      padding: 14px 18px;
      border-radius: 10px;
      font-size: 40px;
      font-weight: 900;
      color: #062170;
      letter-spacing: 0.5px;
      white-space: nowrap;
    }
    .field-title .star {
      color: #dc2626;
      margin-left: 4px;
    }
    .value-box {
      border: 3.5px solid #0a2472;
      border-radius: 18px;
      padding: 10px 24px;
      text-align: center;
      font-size: 86px;
      font-weight: 900;
      color: #062170;
      line-height: 1.05;
      background: #ffffff;
    }
    @media print {
      body { padding: 0; min-height: auto; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }
  </style>
</head>
<body>
  <div class="label-card">
    <div class="header-bar">PATIENT CASE SHEET – STORAGE LABEL</div>

    <div class="row-card">
      <div class="icon-box">
        <svg width="72" height="72" viewBox="0 0 24 24" fill="none" stroke="#062170" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <rect x="2" y="4" width="20" height="5" rx="1" fill="#ffffff"></rect>
          <path d="M4 9v9a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9" fill="#ffffff"></path>
          <path d="M10 13h4"></path>
        </svg>
      </div>
      <div class="field-title">BOX NO.<span class="star">*</span></div>
      <div class="value-box">${safeBox}</div>
    </div>

    <div class="row-card">
      <div class="icon-box">
        <svg width="72" height="72" viewBox="0 0 24 24" fill="none" stroke="#062170" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <rect x="3" y="3" width="18" height="17" rx="2" fill="#ffffff"></rect>
          <line x1="3" y1="7" x2="21" y2="7"></line>
          <line x1="12" y1="7" x2="12" y2="20"></line>
          <line x1="9" y1="12" x2="9" y2="15"></line>
          <line x1="15" y1="12" x2="15" y2="15"></line>
          <line x1="6" y1="20" x2="6" y2="22"></line>
          <line x1="18" y1="20" x2="18" y2="22"></line>
        </svg>
      </div>
      <div class="field-title">CUPBOARD NO.<span class="star">*</span></div>
      <div class="value-box">${safeCup}</div>
    </div>

    <div class="row-card">
      <div class="icon-box">
        <svg width="72" height="72" viewBox="0 0 24 24" fill="none" stroke="#062170" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <polygon points="12 2 2 7 12 12 22 7 12 2" fill="#ffffff"></polygon>
          <polyline points="2 12 12 17 22 12"></polyline>
          <polyline points="2 17 12 22 22 17"></polyline>
        </svg>
      </div>
      <div class="field-title">LAYER NO.<span class="star">*</span></div>
      <div class="value-box">${safeLay}</div>
    </div>
  </div>
  <script>
    window.onload = function() {
      setTimeout(function() { window.print(); }, 180);
    };
  </script>
</body>
</html>`;

    const win = window.open('', '_blank', 'width=1050,height=740');
    if (win) {
      win.document.open();
      win.document.write(html);
      win.document.close();
    } else {
      showToast('Please allow pop-ups in your browser to print the Storage Label.');
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    if (!receivingDate || !prefixCode || !serialFrom.trim() || !serialTo.trim() || !boxNumber || !cupboardNumber || !layerNumber) {
      setErrorMsg('Please fill Receiving Date, Case Sheet Serial No. (From & To), and Storage Location (Box, Cupboard, Layer).');
      return;
    }

    const selectedTypeObj = ANTIGRAVITY_DISCHARGE_TYPES.find((t) => t.prefix === prefixCode);
    const payload = {
      receivingDate,
      dischargeType: selectedTypeObj ? selectedTypeObj.label : prefixCode,
      prefixCode,
      serialFrom: serialFrom.trim(),
      serialTo: serialTo.trim(),
      ipFrom: ipFrom.trim(),
      patientNameFrom: patientNameFrom.trim(),
      ipTo: ipTo.trim(),
      patientNameTo: patientNameTo.trim(),
      boxNumber,
      cupboardNumber,
      layerNumber
    };

    setSaving(true);
    const isEditing = editingId !== null && !String(editingId).startsWith('local-');
    try {
      const url = isEditing
        ? `${API_BASE_URL}/api/record-room/case-sheet-received/${editingId}`
        : `${API_BASE_URL}/api/record-room/case-sheet-received`;
      const res = await fetch(url, {
        method: isEditing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (res.ok) {
        const saved = await res.json();
        const nextList = editingId !== null
          ? receivedList.map((r) => (String(r.id) === String(editingId) ? saved : r))
          : [saved, ...receivedList];
        setReceivedList(nextList);
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(nextList));
      } else {
        const errBody = await res.json().catch(() => ({}));
        if (res.status === 400) {
          setErrorMsg(errBody.error || 'Please check mandatory fields.');
          setSaving(false);
          return;
        }
        const localItem = { id: editingId || `local-${Date.now()}`, ...payload };
        const nextList = editingId !== null
          ? receivedList.map((r) => (String(r.id) === String(editingId) ? localItem : r))
          : [localItem, ...receivedList];
        setReceivedList(nextList);
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(nextList));
      }

      // Workflow 2 -> 3 -> 4 -> 2:
      showToast(
        editingId !== null
          ? `✓ Updated Box No. ${boxNumber} (${prefixCode}${serialFrom} – ${serialTo})!`
          : `✓ Saved Case Sheet ${prefixCode} (${serialFrom} – ${serialTo}) → Ready for next entry!`
      );
      handleClearCaseSheetOnly();
    } catch {
      const localItem = { id: editingId || `local-${Date.now()}`, ...payload };
      const nextList = editingId !== null
        ? receivedList.map((r) => (String(r.id) === String(editingId) ? localItem : r))
        : [localItem, ...receivedList];
      setReceivedList(nextList);
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(nextList));
      showToast(
        editingId !== null
          ? `✓ Updated locally (Box No. ${boxNumber})!`
          : `✓ Saved locally (${prefixCode} ${serialFrom} – ${serialTo}) → Ready for next entry!`
      );
      handleClearCaseSheetOnly();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {toastMsg && (
        <div style={{ position: 'fixed', top: '18px', right: '22px', zIndex: 10099, backgroundColor: '#15803d', color: '#ffffff', padding: '10px 16px', borderRadius: '8px', fontWeight: 800, fontSize: '0.88rem', boxShadow: '0 8px 24px rgba(0,0,0,0.28)', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <CheckCircle2 size={18} /> {toastMsg}
        </div>
      )}

      {/* Main Card */}
      <form
        onSubmit={handleSave}
        style={{ backgroundColor: '#ffffff', borderRadius: '12px', border: '1.5px solid #93c5fd', overflow: 'hidden', boxShadow: '0 8px 24px rgba(15, 45, 92, 0.14)' }}
      >
        {/* Blue Header */}
        <div style={{ background: 'linear-gradient(90deg, #0f3b7a 0%, #1d4ed8 100%)', color: '#ffffff', padding: '0.85rem 1.25rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '9px', fontSize: '1.05rem', fontWeight: 900 }}>
            <FileText size={20} />
            <span>Patient Case Sheet Received — நோயாளியின் மருத்துவச் சீட்டு பெறுதல்</span>
          </div>
          <span style={{ backgroundColor: 'rgba(255,255,255,0.18)', padding: '3px 10px', borderRadius: '999px', fontSize: '0.76rem', fontWeight: 800 }}>
            Total Received: {receivedList.length}
          </span>
        </div>

        <div style={{ padding: '1.1rem 1.25rem', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {/* STEP 1 (TOP): Receiving Date + Search Register (Box No.) */}
          <div style={{ backgroundColor: '#fef9c3', border: '1.5px solid #fde047', borderRadius: '9px', padding: '0.7rem 1rem', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '14px' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '14px' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', fontWeight: 900, fontSize: '0.92rem', color: '#0f2d5c' }}>
                <Calendar size={18} color="#1d4ed8" />
                <span>Receiving Date / பெறுதல் தேதி <span style={{ color: '#dc2626' }}>*</span></span>
              </label>
              <input
                type="date"
                value={receivingDate}
                onChange={(e) => setReceivingDate(e.target.value)}
                required
                style={{ padding: '0.48rem 0.8rem', borderRadius: '7px', border: '1.5px solid #94a3b8', fontSize: '0.95rem', fontWeight: 800, color: '#0f172a', backgroundColor: '#ffffff' }}
              />
              <span style={{ fontSize: '0.82rem', fontWeight: 700, color: '#854d0e' }}>
                ({formatIsoToDmy(receivingDate)})
              </span>
            </div>

            <button
              type="button"
              onClick={() => setSearchModalOpen(true)}
              style={{
                backgroundColor: '#0f172a',
                color: '#ffffff',
                border: '1.5px solid #334155',
                borderRadius: '8px',
                padding: '0.48rem 1rem',
                fontWeight: 800,
                fontSize: '0.84rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                boxShadow: '0 2px 8px rgba(15, 23, 42, 0.25)'
              }}
              title="Search saved Case Sheet entries by Box No. / Serial No. / IP No."
            >
              <Search size={16} />
              <span style={{ textAlign: 'left', lineHeight: 1.15 }}>
                Search Register
                <span style={{ display: 'block', fontSize: '0.7rem', color: '#cbd5e1', fontWeight: 700 }}>(பதிவேடு தேடல் — Box No.)</span>
              </span>
            </button>
          </div>

          {editingId !== null && (
            <div style={{ backgroundColor: '#eff6ff', border: '1.5px solid #3b82f6', borderRadius: '8px', padding: '0.55rem 0.9rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px', color: '#1e3a8a', fontWeight: 800, fontSize: '0.85rem' }}>
              <span>✎ Editing Saved Record (Box No. {boxNumber} • {prefixCode}{serialFrom} – {serialTo})</span>
              <button
                type="button"
                onClick={handleClearCaseSheetOnly}
                style={{ backgroundColor: '#ffffff', color: '#dc2626', border: '1.5px solid #fca5a5', borderRadius: '6px', padding: '3px 10px', fontWeight: 800, fontSize: '0.78rem', cursor: 'pointer' }}
              >
                Cancel Edit
              </button>
            </div>
          )}

          {/* SECTION 1 (Step 2 in 2->3->4->2): Case Sheet Details */}
          <div style={{ border: '1.5px solid #bfdbfe', borderRadius: '10px', overflow: 'hidden' }}>
            <div style={{ backgroundColor: '#dbeafe', padding: '0.55rem 0.95rem', fontWeight: 900, fontSize: '0.92rem', color: '#0f3b7a', borderBottom: '1px solid #93c5fd' }}>
              1. Case Sheet Details / மருத்துவச் சீட்டு விவரம்
            </div>

            <div style={{ padding: '0.95rem', display: 'grid', gridTemplateColumns: 'minmax(360px, 1.45fr) minmax(240px, 0.75fr)', gap: '14px', alignItems: 'start' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 800, color: '#0f2d5c', marginBottom: '4px' }}>
                    Discharge Type / வெளியேற்ற வகை <span style={{ color: '#dc2626' }}>*</span>
                  </label>
                  <select
                    value={prefixCode}
                    onChange={(e) => setPrefixCode(e.target.value)}
                    style={{ width: '100%', padding: '0.58rem 0.8rem', borderRadius: '8px', border: '1.5px solid #93c5fd', fontSize: '0.92rem', fontWeight: 800, color: '#0f172a', backgroundColor: '#ffffff' }}
                  >
                    {ANTIGRAVITY_DISCHARGE_TYPES.map((t) => (
                      <option key={t.prefix} value={t.prefix}>{t.label}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 800, color: '#0f2d5c', marginBottom: '6px' }}>
                    Case Sheet Serial No. / மருத்துவச் சீட்டு வரிசை எண் <span style={{ color: '#dc2626' }}>*</span>
                  </label>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', gap: '10px', alignItems: 'center' }}>
                    <div>
                      <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#475569', marginBottom: '3px' }}>
                        From / முதல் எண் <span style={{ color: '#dc2626' }}>*</span>
                      </div>
                      <div style={{ display: 'flex', border: '1.5px solid #94a3b8', borderRadius: '7px', overflow: 'hidden', backgroundColor: '#ffffff' }}>
                        <span style={{ padding: '0.55rem 0.65rem', backgroundColor: '#e0f2fe', color: '#0f2d5c', fontFamily: 'monospace', fontWeight: 900, fontSize: '0.92rem', borderRight: '1px solid #93c5fd', userSelect: 'none' }}>
                          {prefixCode}
                        </span>
                        <input
                          ref={serialFromInputRef}
                          type="text"
                          value={serialFrom}
                          onChange={(e) => setSerialFrom(e.target.value.replace(/\D/g, ''))}
                          onBlur={() => lookupSerial(prefixCode, serialFrom, 'FROM')}
                          placeholder="e.g. 1"
                          required
                          style={{ flex: 1, minWidth: 0, padding: '0.55rem 0.7rem', border: 'none', outline: 'none', fontSize: '0.95rem', fontWeight: 800, boxSizing: 'border-box' }}
                        />
                      </div>
                    </div>
                    <span style={{ fontWeight: 900, fontSize: '1.2rem', color: '#475569', marginTop: '18px' }}>—</span>
                    <div>
                      <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#475569', marginBottom: '3px' }}>
                        To / வரை எண் <span style={{ color: '#dc2626' }}>*</span>
                      </div>
                      <div style={{ display: 'flex', border: '1.5px solid #94a3b8', borderRadius: '7px', overflow: 'hidden', backgroundColor: '#ffffff' }}>
                        <span style={{ padding: '0.55rem 0.65rem', backgroundColor: '#e0f2fe', color: '#0f2d5c', fontFamily: 'monospace', fontWeight: 900, fontSize: '0.92rem', borderRight: '1px solid #93c5fd', userSelect: 'none' }}>
                          {prefixCode}
                        </span>
                        <input
                          type="text"
                          value={serialTo}
                          onChange={(e) => setSerialTo(e.target.value.replace(/\D/g, ''))}
                          onBlur={() => lookupSerial(prefixCode, serialTo, 'TO')}
                          placeholder="e.g. 500"
                          required
                          style={{ flex: 1, minWidth: 0, padding: '0.55rem 0.7rem', border: 'none', outline: 'none', fontSize: '0.95rem', fontWeight: 800, boxSizing: 'border-box' }}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Linked From & To IP Number & Patient Name Cards */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div style={{ backgroundColor: '#f8fafc', border: '1.5px solid #cbd5e1', borderRadius: '9px', padding: '0.7rem', display: 'flex', flexDirection: 'column', gap: '7px' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 800, color: '#334155', marginBottom: '2px' }}>
                        IP Number / ஐபி எண் (From)
                      </label>
                      <input
                        type="text"
                        value={ipFrom}
                        onChange={(e) => setIpFrom(e.target.value)}
                        placeholder="e.g. 2026-23318"
                        style={{ width: '100%', padding: '0.45rem 0.65rem', borderRadius: '6px', border: '1px solid #93c5fd', backgroundColor: '#eff6ff', fontFamily: 'monospace', fontWeight: 900, fontSize: '0.92rem', color: '#0f2d5c', boxSizing: 'border-box' }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.74rem', fontWeight: 800, color: '#334155', marginBottom: '2px' }}>
                        <User size={13} /> Patient Name / நோயாளர் பெயர் (From)
                      </label>
                      <input
                        type="text"
                        value={patientNameFrom}
                        onChange={(e) => setPatientNameFrom(e.target.value)}
                        placeholder="Patient Name (From)"
                        style={{ width: '100%', padding: '0.45rem 0.65rem', borderRadius: '6px', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', fontWeight: 800, fontSize: '0.88rem', color: '#0f172a', boxSizing: 'border-box' }}
                      />
                    </div>
                  </div>

                  <div style={{ backgroundColor: '#f8fafc', border: '1.5px solid #cbd5e1', borderRadius: '9px', padding: '0.7rem', display: 'flex', flexDirection: 'column', gap: '7px' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 800, color: '#334155', marginBottom: '2px' }}>
                        IP Number / ஐபி எண் (To)
                      </label>
                      <input
                        type="text"
                        value={ipTo}
                        onChange={(e) => setIpTo(e.target.value)}
                        placeholder="e.g. 2026-25600"
                        style={{ width: '100%', padding: '0.45rem 0.65rem', borderRadius: '6px', border: '1px solid #93c5fd', backgroundColor: '#eff6ff', fontFamily: 'monospace', fontWeight: 900, fontSize: '0.92rem', color: '#0f2d5c', boxSizing: 'border-box' }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.74rem', fontWeight: 800, color: '#334155', marginBottom: '2px' }}>
                        <User size={13} /> Patient Name / நோயாளர் பெயர் (To)
                      </label>
                      <input
                        type="text"
                        value={patientNameTo}
                        onChange={(e) => setPatientNameTo(e.target.value)}
                        placeholder="Patient Name (To)"
                        style={{ width: '100%', padding: '0.45rem 0.65rem', borderRadius: '6px', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', fontWeight: 800, fontSize: '0.88rem', color: '#0f172a', boxSizing: 'border-box' }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Note Box */}
              <div style={{ backgroundColor: '#f8fafc', border: '1.5px solid #cbd5e1', borderRadius: '10px', padding: '0.85rem 0.95rem', fontSize: '0.8rem', color: '#334155', lineHeight: 1.55 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 900, color: '#b45309', marginBottom: '6px' }}>
                  <Info size={16} color="#d97706" />
                  <span>குறிப்பு / Note :</span>
                </div>
                <p style={{ margin: '0 0 8px 0', fontWeight: 700, color: '#1e293b' }}>
                  Antigravity (ஆண்டிகிராவிட்டி) சாப்ட்வேர்-இல் ஏற்கனவே பயன்படுத்தப்படும் Prefix / Code மட்டுமே பயன்படுத்த வேண்டும்.
                </p>
                <p style={{ margin: 0, fontWeight: 600, color: '#475569' }}>
                  Use only the 5 existing Antigravity Prefixes (<strong>GEN-, MAT-, MLC-, INSU-, DEA-</strong>). Each prefix maintains its own independent serial sequence. Existing Discharge Records &amp; IP Numbers are never modified.
                </p>
              </div>
            </div>
          </div>

          {/* SECTION 2 (Step 3 in 2->3->4->2): Storage Location */}
          <div style={{ border: '1.5px solid #86efac', borderRadius: '10px', overflow: 'hidden' }}>
            <div style={{ backgroundColor: '#dcfce7', padding: '0.55rem 0.95rem', fontWeight: 900, fontSize: '0.92rem', color: '#166534', borderBottom: '1px solid #86efac' }}>
              2. Storage Location / சேமிப்பு இட விவரம்
            </div>
            <div style={{ padding: '0.9rem 1rem', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '14px', backgroundColor: '#f0fdf4' }}>
              <div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem', fontWeight: 800, color: '#0f2d5c', marginBottom: '4px' }}>
                  <Box size={15} color="#1d4ed8" /> Box No. / பெட்டி எண் <span style={{ color: '#dc2626' }}>*</span>
                </label>
                <input
                  type="text"
                  list="rr-box-options"
                  value={boxNumber}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => setBoxNumber(e.target.value)}
                  placeholder="Type or select Box No."
                  required
                  style={{ width: '100%', padding: '0.52rem 0.7rem', borderRadius: '7px', border: '1.5px solid #2563eb', fontSize: '0.92rem', fontWeight: 800, backgroundColor: '#ffffff', color: '#0f172a', boxSizing: 'border-box' }}
                />
                <datalist id="rr-box-options">
                  {BOX_OPTIONS.map((n) => <option key={n} value={n} />)}
                </datalist>
              </div>

              <div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem', fontWeight: 800, color: '#0f2d5c', marginBottom: '4px' }}>
                  <Archive size={15} color="#1d4ed8" /> Cupboard No. / அலமாரி எண் <span style={{ color: '#dc2626' }}>*</span>
                </label>
                <input
                  type="text"
                  list="rr-cupboard-options"
                  value={cupboardNumber}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => setCupboardNumber(e.target.value)}
                  placeholder="Type or select Cupboard No."
                  required
                  style={{ width: '100%', padding: '0.52rem 0.7rem', borderRadius: '7px', border: '1.5px solid #94a3b8', fontSize: '0.92rem', fontWeight: 800, backgroundColor: '#ffffff', color: '#0f172a', boxSizing: 'border-box' }}
                />
                <datalist id="rr-cupboard-options">
                  {CUPBOARD_OPTIONS.map((n) => <option key={n} value={n} />)}
                </datalist>
              </div>

              <div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem', fontWeight: 800, color: '#0f2d5c', marginBottom: '4px' }}>
                  <Layers size={15} color="#1d4ed8" /> Layer No. / அடுக்கு எண் <span style={{ color: '#dc2626' }}>*</span>
                </label>
                <input
                  type="text"
                  list="rr-layer-options"
                  value={layerNumber}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => setLayerNumber(e.target.value)}
                  placeholder="Type or select Layer No."
                  required
                  style={{ width: '100%', padding: '0.52rem 0.7rem', borderRadius: '7px', border: '1.5px solid #94a3b8', fontSize: '0.92rem', fontWeight: 800, backgroundColor: '#ffffff', color: '#0f172a', boxSizing: 'border-box' }}
                />
                <datalist id="rr-layer-options">
                  {LAYER_OPTIONS.map((n) => <option key={n} value={n} />)}
                </datalist>
              </div>
            </div>
          </div>

          {/* Workflow Banner (2 -> 3 -> 4 -> 2) */}
          <div style={{ backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '0.6rem 0.9rem', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '12px', justifyContent: 'space-between' }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontWeight: 900, fontSize: '0.86rem', color: '#0f2d5c' }}>
              <span>⚙️ Workflow / செயற்கூறு :</span>
              <span style={{ backgroundColor: '#1d4ed8', color: '#ffffff', padding: '3px 10px', borderRadius: '6px', fontFamily: 'monospace', fontSize: '0.9rem' }}>
                2 → 3 → 4 → 2
              </span>
            </div>
            <div style={{ fontSize: '0.76rem', fontWeight: 600, color: '#334155', lineHeight: 1.4 }}>
              வரிசை: 2. மருத்துவச் சீட்டு வரம்பு (From - To) மற்றும் IP விவரம் → 3. சேமிப்பு இடம் → 4. சேமிக்கவும் → 2. அடுத்த பதிவிற்குத் தயாராகும்.
            </div>
          </div>

          {errorMsg && (
            <div style={{ backgroundColor: '#fef2f2', border: '1.5px solid #fca5a5', color: '#b91c1c', padding: '0.65rem 0.9rem', borderRadius: '8px', fontSize: '0.85rem', fontWeight: 700 }}>
              ⚠️ {errorMsg}
            </div>
          )}

          {/* Action Buttons */}
          <div style={{ display: 'flex', justifyContent: 'center', gap: '12px', flexWrap: 'wrap', paddingTop: '4px' }}>
            <button
              type="submit"
              disabled={saving}
              style={{
                backgroundColor: '#16a34a',
                color: '#ffffff',
                border: 'none',
                borderRadius: '8px',
                padding: '0.68rem 2rem',
                fontSize: '0.95rem',
                fontWeight: 900,
                cursor: saving ? 'wait' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '7px',
                boxShadow: '0 3px 10px rgba(22, 163, 74, 0.3)'
              }}
            >
              <Save size={17} />
              <span>{saving ? 'Saving...' : editingId !== null ? 'Update / புதுப்பி' : 'Save / பதிவு'}</span>
            </button>

            <button
              type="button"
              onClick={handleClearCaseSheetOnly}
              style={{
                backgroundColor: '#ffffff',
                color: '#1e293b',
                border: '1.5px solid #94a3b8',
                borderRadius: '8px',
                padding: '0.68rem 1.6rem',
                fontSize: '0.92rem',
                fontWeight: 800,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '7px'
              }}
            >
              <RotateCcw size={16} />
              <span>Clear / அழிக்க</span>
            </button>

            {onClose && (
              <button
                type="button"
                onClick={onClose}
                style={{
                  backgroundColor: '#fef2f2',
                  color: '#b91c1c',
                  border: '1.5px solid #fca5a5',
                  borderRadius: '8px',
                  padding: '0.68rem 1.6rem',
                  fontSize: '0.92rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '7px'
                }}
              >
                <X size={16} />
                <span>Close / மூடு</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => handlePrintStorageLabel(boxNumber, cupboardNumber, layerNumber)}
              style={{
                backgroundColor: '#facc15',
                color: '#7c2d12',
                border: '2px solid #dc2626',
                borderRadius: '8px',
                padding: '0.68rem 1.8rem',
                fontSize: '0.95rem',
                fontWeight: 900,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '7px',
                boxShadow: '0 3px 10px rgba(234, 179, 8, 0.35)'
              }}
            >
              <Printer size={17} />
              <span>Label Print</span>
            </button>
          </div>
        </div>
      </form>

      {/* Recent Case Sheet Received Register Table */}
      <div style={{ backgroundColor: '#ffffff', borderRadius: '10px', border: '1.5px solid #cbd5e1', overflow: 'hidden' }}>
        <div style={{ backgroundColor: '#0f2d5c', color: '#ffffff', padding: '0.65rem 1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontWeight: 800, fontSize: '0.9rem' }}>
            📋 Recent Case Sheet Received Entries ({receivedList.length})
          </span>
          <button
            type="button"
            onClick={fetchReceivedList}
            style={{ backgroundColor: 'rgba(255,255,255,0.16)', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '4px 10px', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
          >
            <RefreshCw size={13} /> Refresh
          </button>
        </div>

        <div style={{ overflowX: 'auto', maxHeight: '300px', overflowY: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem', textAlign: 'left' }}>
            <thead>
              <tr style={{ backgroundColor: '#f1f5f9', color: '#0f2d5c', borderBottom: '1px solid #cbd5e1', position: 'sticky', top: 0 }}>
                <th style={{ padding: '7px 10px' }}>Sl.No</th>
                <th style={{ padding: '7px 10px' }}>Receiving Date</th>
                <th style={{ padding: '7px 10px' }}>Prefix / Type</th>
                <th style={{ padding: '7px 10px' }}>Serial From – To</th>
                <th style={{ padding: '7px 10px' }}>From IP / Name</th>
                <th style={{ padding: '7px 10px' }}>To IP / Name</th>
                <th style={{ padding: '7px 10px' }}>Storage (Box / Cupboard / Layer)</th>
                <th style={{ padding: '7px 10px', textAlign: 'center' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {receivedList.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ padding: '1.5rem', textAlign: 'center', color: '#64748b', fontWeight: 600 }}>
                    No Case Sheet Received entries recorded yet.
                  </td>
                </tr>
              ) : (
                receivedList.map((row, idx) => (
                  <tr key={row.id || idx} style={{ borderBottom: '1px solid #e2e8f0', backgroundColor: String(editingId) === String(row.id) ? '#eff6ff' : idx % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                    <td style={{ padding: '7px 10px', fontWeight: 700, color: '#64748b' }}>{idx + 1}</td>
                    <td style={{ padding: '7px 10px', fontWeight: 700, whiteSpace: 'nowrap' }}>{formatIsoToDmy(row.receivingDate)}</td>
                    <td style={{ padding: '7px 10px', fontWeight: 800, color: '#1d4ed8' }}>{row.prefixCode}</td>
                    <td style={{ padding: '7px 10px', fontWeight: 800, fontFamily: 'monospace' }}>{row.serialFrom} – {row.serialTo}</td>
                    <td style={{ padding: '7px 10px' }}>
                      <strong style={{ color: '#0f2d5c', fontFamily: 'monospace' }}>{row.ipFrom || '—'}</strong>
                      {row.patientNameFrom ? ` (${row.patientNameFrom})` : ''}
                    </td>
                    <td style={{ padding: '7px 10px' }}>
                      <strong style={{ color: '#0f2d5c', fontFamily: 'monospace' }}>{row.ipTo || '—'}</strong>
                      {row.patientNameTo ? ` (${row.patientNameTo})` : ''}
                    </td>
                    <td style={{ padding: '7px 10px', fontWeight: 800, color: '#166534', whiteSpace: 'nowrap' }}>
                      Box {row.boxNumber} • Cupboard {row.cupboardNumber} • Layer {row.layerNumber}
                    </td>
                    <td style={{ padding: '7px 10px', textAlign: 'center', whiteSpace: 'nowrap' }}>
                      <button
                        type="button"
                        onClick={() => handleLoadForEdit(row)}
                        style={{ backgroundColor: '#eff6ff', color: '#1d4ed8', border: '1px solid #93c5fd', borderRadius: '6px', padding: '3px 9px', fontSize: '0.76rem', fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px', marginRight: '5px' }}
                      >
                        <Edit3 size={12} /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePrintStorageLabel(row.boxNumber, row.cupboardNumber, row.layerNumber)}
                        style={{ backgroundColor: '#fef9c3', color: '#854d0e', border: '1px solid #facc15', borderRadius: '6px', padding: '3px 8px', fontSize: '0.76rem', fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                        title="Print Storage Label"
                      >
                        <Printer size={12} /> Label
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Search Register (Box No.) Modal */}
      {searchModalOpen && (
        <div
          onClick={() => setSearchModalOpen(false)}
          style={{ position: 'fixed', inset: 0, zIndex: 10050, backgroundColor: 'rgba(15, 23, 42, 0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ width: 'min(980px, 96vw)', maxHeight: '88vh', backgroundColor: '#ffffff', borderRadius: '12px', border: '2px solid #1d4ed8', boxShadow: '0 20px 50px rgba(0,0,0,0.35)', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
          >
            <div style={{ background: 'linear-gradient(90deg, #0f172a 0%, #1e3a8a 100%)', color: '#ffffff', padding: '0.8rem 1.1rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 900, fontSize: '1rem' }}>
                <Search size={18} />
                <span>Search Register (பதிவேடு தேடல்) — Search by Box No. / Serial No. / IP No.</span>
              </div>
              <button
                type="button"
                onClick={() => setSearchModalOpen(false)}
                style={{ backgroundColor: 'rgba(255,255,255,0.18)', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '4px 10px', fontWeight: 900, cursor: 'pointer' }}
              >
                ✕
              </button>
            </div>

            <div style={{ padding: '0.85rem 1.1rem', backgroundColor: '#f8fafc', borderBottom: '1px solid #cbd5e1', display: 'grid', gridTemplateColumns: '220px 1fr auto', gap: '10px', alignItems: 'end' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#0f2d5c', marginBottom: '3px' }}>
                  Box No. / பெட்டி எண்
                </label>
                <input
                  type="text"
                  autoFocus
                  value={searchBoxQuery}
                  onChange={(e) => setSearchBoxQuery(e.target.value)}
                  placeholder="Enter Box No. (e.g. 1, 12)..."
                  style={{ width: '100%', padding: '0.48rem 0.7rem', borderRadius: '7px', border: '1.5px solid #2563eb', fontWeight: 800, fontSize: '0.9rem', boxSizing: 'border-box' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#0f2d5c', marginBottom: '3px' }}>
                  Serial No. / IP No. / Patient Name / Prefix
                </label>
                <input
                  type="text"
                  value={searchTextQuery}
                  onChange={(e) => setSearchTextQuery(e.target.value)}
                  placeholder="Search GEN-, Serial No., IP No., or Patient Name..."
                  style={{ width: '100%', padding: '0.48rem 0.7rem', borderRadius: '7px', border: '1.5px solid #94a3b8', fontWeight: 700, fontSize: '0.9rem', boxSizing: 'border-box' }}
                />
              </div>
              <button
                type="button"
                onClick={() => { setSearchBoxQuery(''); setSearchTextQuery(''); }}
                style={{ padding: '0.48rem 0.9rem', borderRadius: '7px', border: '1.5px solid #94a3b8', backgroundColor: '#ffffff', color: '#334155', fontWeight: 800, cursor: 'pointer' }}
              >
                Clear
              </button>
            </div>

            <div style={{ flex: 1, overflow: 'auto', padding: '0.75rem 1.1rem' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem', textAlign: 'left' }}>
                <thead>
                  <tr style={{ backgroundColor: '#e2e8f0', color: '#0f2d5c' }}>
                    <th style={{ padding: '7px 8px' }}>Box No.</th>
                    <th style={{ padding: '7px 8px' }}>Cupboard / Layer</th>
                    <th style={{ padding: '7px 8px' }}>Date</th>
                    <th style={{ padding: '7px 8px' }}>Prefix &amp; Serial</th>
                    <th style={{ padding: '7px 8px' }}>From / To IP &amp; Name</th>
                    <th style={{ padding: '7px 8px', textAlign: 'center' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSearchRows.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ padding: '1.5rem', textAlign: 'center', color: '#64748b', fontWeight: 700 }}>
                        No matching Case Sheet Received records found.
                      </td>
                    </tr>
                  ) : (
                    filteredSearchRows.map((row, idx) => (
                      <tr key={row.id || idx} style={{ borderBottom: '1px solid #e2e8f0' }}>
                        <td style={{ padding: '7px 8px', fontWeight: 900, color: '#1d4ed8', fontSize: '0.92rem' }}>Box {row.boxNumber}</td>
                        <td style={{ padding: '7px 8px', fontWeight: 700, color: '#166534' }}>Cup {row.cupboardNumber} • Layer {row.layerNumber}</td>
                        <td style={{ padding: '7px 8px', fontWeight: 700, whiteSpace: 'nowrap' }}>{formatIsoToDmy(row.receivingDate)}</td>
                        <td style={{ padding: '7px 8px', fontWeight: 800, fontFamily: 'monospace' }}>{row.prefixCode}{row.serialFrom} – {row.serialTo}</td>
                        <td style={{ padding: '7px 8px' }}>
                          <div><strong>{row.ipFrom || '—'}</strong> {row.patientNameFrom ? `(${row.patientNameFrom})` : ''}</div>
                          <div><strong>{row.ipTo || '—'}</strong> {row.patientNameTo ? `(${row.patientNameTo})` : ''}</div>
                        </td>
                        <td style={{ padding: '7px 8px', textAlign: 'center', whiteSpace: 'nowrap' }}>
                          <button
                            type="button"
                            onClick={() => handleLoadForEdit(row)}
                            style={{ backgroundColor: '#1d4ed8', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '4px 10px', fontSize: '0.78rem', fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px', marginRight: '5px' }}
                          >
                            <Edit3 size={12} /> Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePrintStorageLabel(row.boxNumber, row.cupboardNumber, row.layerNumber)}
                            style={{ backgroundColor: '#facc15', color: '#7c2d12', border: '1px solid #eab308', borderRadius: '6px', padding: '4px 9px', fontSize: '0.78rem', fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                          >
                            <Printer size={12} /> Label
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default CaseSheetReceivedPanel;

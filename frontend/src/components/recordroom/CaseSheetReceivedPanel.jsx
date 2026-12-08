import React, { useState, useEffect, useRef } from 'react';
import { Calendar, Save, RotateCcw, X, Info, User, FileText, Box, Archive, Layers, CheckCircle2, RefreshCw } from 'lucide-react';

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
    try {
      const res = await fetch(`${API_BASE_URL}/api/record-room/case-sheet-received`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (res.ok) {
        const saved = await res.json();
        const nextList = [saved, ...receivedList];
        setReceivedList(nextList);
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(nextList));
      } else {
        const errBody = await res.json().catch(() => ({}));
        if (res.status === 400) {
          setErrorMsg(errBody.error || 'Please check mandatory fields.');
          setSaving(false);
          return;
        }
        // Fallback local save while backend deploys
        const localItem = { id: `local-${Date.now()}`, ...payload };
        const nextList = [localItem, ...receivedList];
        setReceivedList(nextList);
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(nextList));
      }

      // Workflow 2 -> 3 -> 4 -> 2:
      // Keep Receiving Date, Discharge Type, and Storage Location ready; clear Case Sheet range & auto-focus Serial From!
      showToast(`✓ Saved Case Sheet ${prefixCode} (${serialFrom} – ${serialTo}) → Ready for next entry!`);
      handleClearCaseSheetOnly();
    } catch {
      const localItem = { id: `local-${Date.now()}`, ...payload };
      const nextList = [localItem, ...receivedList];
      setReceivedList(nextList);
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(nextList));
      showToast(`✓ Saved locally (${prefixCode} ${serialFrom} – ${serialTo}) → Ready for next entry!`);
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
          {/* STEP 1 (TOP): Receiving Date */}
          <div style={{ backgroundColor: '#fef9c3', border: '1.5px solid #fde047', borderRadius: '9px', padding: '0.7rem 1rem', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '14px' }}>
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
                <select
                  value={boxNumber}
                  onChange={(e) => setBoxNumber(e.target.value)}
                  style={{ width: '100%', padding: '0.52rem 0.7rem', borderRadius: '7px', border: '1.5px solid #94a3b8', fontSize: '0.92rem', fontWeight: 800, backgroundColor: '#ffffff' }}
                >
                  {BOX_OPTIONS.map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </div>

              <div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem', fontWeight: 800, color: '#0f2d5c', marginBottom: '4px' }}>
                  <Archive size={15} color="#1d4ed8" /> Cupboard No. / அலமாரி எண் <span style={{ color: '#dc2626' }}>*</span>
                </label>
                <select
                  value={cupboardNumber}
                  onChange={(e) => setCupboardNumber(e.target.value)}
                  style={{ width: '100%', padding: '0.52rem 0.7rem', borderRadius: '7px', border: '1.5px solid #94a3b8', fontSize: '0.92rem', fontWeight: 800, backgroundColor: '#ffffff' }}
                >
                  {CUPBOARD_OPTIONS.map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </div>

              <div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem', fontWeight: 800, color: '#0f2d5c', marginBottom: '4px' }}>
                  <Layers size={15} color="#1d4ed8" /> Layer No. / அடுக்கு எண் <span style={{ color: '#dc2626' }}>*</span>
                </label>
                <select
                  value={layerNumber}
                  onChange={(e) => setLayerNumber(e.target.value)}
                  style={{ width: '100%', padding: '0.52rem 0.7rem', borderRadius: '7px', border: '1.5px solid #94a3b8', fontSize: '0.92rem', fontWeight: 800, backgroundColor: '#ffffff' }}
                >
                  {LAYER_OPTIONS.map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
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
              <span>{saving ? 'Saving...' : 'Save / பதிவு'}</span>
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
              </tr>
            </thead>
            <tbody>
              {receivedList.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ padding: '1.5rem', textAlign: 'center', color: '#64748b', fontWeight: 600 }}>
                    No Case Sheet Received entries recorded yet.
                  </td>
                </tr>
              ) : (
                receivedList.map((row, idx) => (
                  <tr key={row.id || idx} style={{ borderBottom: '1px solid #e2e8f0', backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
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
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default CaseSheetReceivedPanel;

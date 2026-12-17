import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Calendar, Clock, Search, CheckCircle2, AlertTriangle, Save, X, Settings, ShieldAlert } from 'lucide-react';

const QUICK_DISCHARGE_TYPES = [
  { key: 'N', value: 'Normal Discharge', en: 'Normal', fullEn: 'Normal Discharge', ta: 'சாதாரணம்', fullTa: 'சாதாரண டிஸ்சார்ஜ்', bg: '#dcfce7', border: '#22c55e', text: '#15803d' },
  { key: 'D', value: 'Death', en: 'Death', fullEn: 'Death', ta: 'இறப்பு', fullTa: 'இறப்பு', bg: '#fee2e2', border: '#ef4444', text: '#b91c1c' },
  { key: 'R', value: 'Refer Higher Institution', en: 'Transfer', fullEn: 'Refer / Transfer', ta: 'மாற்றம்', fullTa: 'மேல்நிலை மருத்துவமனைக்கு மாற்றம்', bg: '#fef3c7', border: '#f59e0b', text: '#b45309' },
  { key: 'A', value: 'Abscond', en: 'Abscondent', fullEn: 'Abscondent', ta: 'சிகிச்சை இன்றி வெளியேறல்', fullTa: 'சிகிச்சை இன்றி வெளியேறல்', bg: '#f3e8ff', border: '#a855f7', text: '#7e22ce' }
];

const DISCHARGE_SERIES_INFO = [
  { caseType: 'MLC Case / MLC வழக்கு', prefix: 'M', format: 'MLC-####', bg: '#fff1f2' },
  { caseType: 'Maternity Case / மகப்பேறு வழக்கு', prefix: 'MT', format: 'MT-####', bg: '#fdf2f8' },
  { caseType: 'Insurance Case / காப்பீடு வழக்கு', prefix: 'IN', format: 'IN-####', bg: '#eff6ff' },
  { caseType: 'Others (Non-MLC) / பிற (Non-MLC)', prefix: 'OT', format: 'OT-####', bg: '#f8fafc' },
  { caseType: 'Death / இறப்பு', prefix: 'D', format: 'D-####', bg: '#fef2f2' },
  { caseType: 'Normal Discharge / சாதாரணம்', prefix: 'GGN', format: 'GGN-####', bg: '#f0fdf4' }
];

function getTodayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getCurrentTime24() {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function formatIsoToSlash(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso || '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

function getDestTable(patient, dischargeTypeVal) {
  if (dischargeTypeVal === 'Death') return 'death_discharge';
  if (String(patient?.caseType || '').toUpperCase() === 'MLC') return 'mlc_discharge';
  const w = String(patient?.wardName || '');
  if (['LWD', 'CH-M', 'CH-F', 'PS2', 'Labour Ward', 'CH-Children Ward', 'SNCU', 'Children Ward'].some((k) => w.includes(k))) {
    return 'maternity_block_discharge';
  }
  if (['CMCHIS M', 'CMCHIS F', 'HD-Dialysis ward', 'CMCHIS Male Ward', 'CMCHIS Female Ward', 'Dialysis Ward', 'Dialysis Patient admitted in AE Ward'].some((k) => w.includes(k))) {
    return 'insurance_block_discharge';
  }
  return 'general_side_discharge';
}

export default function QuickDischargeWorkflow({ apiBaseUrl, currentUser, onDischargeSaved }) {
  // One-time Discharge Date & Time setting (persists across 50-100+ consecutive patients)
  const [dischargeDateIso, setDischargeDateIso] = useState(() => getTodayIso());
  const [dischargeTime24, setDischargeTime24] = useState(() => getCurrentTime24());
  const [isEditingDateTime, setIsEditingDateTime] = useState(false);

  // IP Number & 4-stage lookup state
  const [ipInput, setIpInput] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [patient, setPatient] = useState(null);
  const [lookupError, setLookupError] = useState(null); // { type: 'ALREADY_DISCHARGED' | 'NOT_FOUND' | 'ERROR', title, detail, dischargeNumber }

  // Single-key Discharge Type & Save state
  const [selectedTypeObj, setSelectedTypeObj] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [successInfo, setSuccessInfo] = useState(null);

  const ipInputRef = useRef(null);
  const saveBtnRef = useRef(null);
  const nextIpBtnRef = useRef(null);

  // Focus IP input on mount
  useEffect(() => {
    const t = setTimeout(() => {
      if (ipInputRef.current) ipInputRef.current.focus();
    }, 80);
    return () => clearTimeout(t);
  }, []);

  // Reset for next patient (keeps Date & Time intact!)
  const handleNextPatient = useCallback(() => {
    setSuccessInfo(null);
    setPatient(null);
    setSelectedTypeObj(null);
    setLookupError(null);
    setSaveError('');
    setIpInput('');
    setTimeout(() => {
      if (ipInputRef.current) {
        ipInputRef.current.focus();
        ipInputRef.current.select();
      }
    }, 40);
  }, []);

  const handleClearCurrent = useCallback(() => {
    setPatient(null);
    setSelectedTypeObj(null);
    setLookupError(null);
    setSaveError('');
    setIpInput('');
    setTimeout(() => {
      if (ipInputRef.current) ipInputRef.current.focus();
    }, 40);
  }, []);

  // 4-Stage IP Lookup
  const handleLookupIp = useCallback(async () => {
    const cleanDigits = String(ipInput || '').replace(/\D/g, '');
    if (!cleanDigits) {
      setLookupError({
        type: 'ERROR',
        title: 'Please enter IP Number / தயவுசெய்து IP எண்ணை உள்ளிடவும்'
      });
      return;
    }
    setIsSearching(true);
    setLookupError(null);
    setSaveError('');
    setPatient(null);
    setSelectedTypeObj(null);

    try {
      const res = await fetch(`${apiBaseUrl}/api/discharge/lookup/${encodeURIComponent(cleanDigits)}`);
      const data = await res.json();

      if (data.status === 'ACTIVE' || data.status === 'TEMPORARY_ACTIVE') {
        setPatient({ ...data.patient, tableSource: data.tableSource });
        // Blur IP input so single-key N/D/R/A works immediately without typing into IP box
        if (ipInputRef.current) ipInputRef.current.blur();
      } else if (data.status === 'ALREADY_DISCHARGED') {
        setLookupError({
          type: 'ALREADY_DISCHARGED',
          title: 'Already Discharged / ஏற்கனவே டிஸ்சார்ஜ் செய்யப்பட்டது',
          dischargeNumber: data.dischargeNumber,
          detail: `${data.patientName || ''} (${data.patientId || cleanDigits}) — ${data.dischargeWard || ''} | ${data.dischargeType || ''}`
        });
      } else {
        setLookupError({
          type: 'NOT_FOUND',
          title: 'IP Number Not Found / IP எண் கிடைக்கவில்லை',
          detail: `IP: ${cleanDigits}`
        });
      }
    } catch (err) {
      setLookupError({
        type: 'ERROR',
        title: 'Search failed. Check server connection. / தேடலில் பிழை ஏற்பட்டது.',
        detail: err?.message || ''
      });
    } finally {
      setIsSearching(false);
    }
  }, [ipInput, apiBaseUrl]);

  // Select Discharge Type & jump cursor directly to SAVE button
  const handleSelectType = useCallback((typeObj) => {
    if (!patient || isSaving) return;
    setSelectedTypeObj(typeObj);
    setSaveError('');
    setTimeout(() => {
      if (saveBtnRef.current) saveBtnRef.current.focus();
    }, 20);
  }, [patient, isSaving]);

  // Save Discharge (preserving existing backend Discharge Number Generation)
  const handleSaveDischarge = useCallback(async () => {
    if (!patient || !selectedTypeObj || isSaving) return;
    if (!dischargeDateIso || !dischargeTime24) {
      setSaveError('Please set Discharge Date & Time first. / முதலில் தேதி மற்றும் நேரத்தை அமைக்கவும்.');
      return;
    }

    setIsSaving(true);
    setSaveError('');
    const now = new Date();
    const localToday = getTodayIso();
    const localTime = now.toTimeString().split(' ')[0];
    const preparedBy = currentUser?.officerName || localStorage.getItem('username') || localStorage.getItem('dischargeUser') || 'Discharge Officer';
    const destTable = getDestTable(patient, selectedTypeObj.value);

    try {
      const res = await fetch(`${apiBaseUrl}/api/discharge/confirm`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('dischargeToken') || ''}`
        },
        body: JSON.stringify({
          ipNumber: patient.ipNumber || patient.patientId,
          patientId: patient.patientId,
          patientName: patient.patientName,
          dischargeWard: patient.wardName,
          dischargeDate: dischargeDateIso,
          dischargeTime: dischargeTime24,
          dischargeType: selectedTypeObj.value,
          caseType: patient.caseType || 'NON MLC',
          destinationTable: destTable,
          officerName: preparedBy,
          mobileNumber: currentUser?.mobileNumber || '',
          documentCompletedDate: localToday,
          documentCompletedTime: localTime,
          documentPreparedBy: preparedBy,
          allowTempActivePromotion: 'true'
        })
      });

      const data = await res.json().catch(() => ({}));

      if (res.status === 409 && data?.errorCode === 'ALREADY_DISCHARGED') {
        setLookupError({
          type: 'ALREADY_DISCHARGED',
          title: 'Already Discharged / ஏற்கனவே டிஸ்சார்ஜ் செய்யப்பட்டது',
          dischargeNumber: data.dischargeNumber,
          detail: `${patient.patientName || ''} (${patient.patientId})`
        });
        setPatient(null);
        setSelectedTypeObj(null);
        return;
      }

      if (!res.ok) {
        setSaveError(data?.error || 'Failed to save discharge. / சேமிப்பதில் பிழை ஏற்பட்டது.');
        return;
      }

      const generatedNo = data?.dischargeNumber || data?.dischargeId || `DIS-${data?.slNo || ''}`;
      setSuccessInfo({
        dischargeNumber: generatedNo,
        patientName: patient.patientName,
        ipNumber: patient.patientId || patient.ipNumber,
        wardName: patient.wardName,
        caseType: patient.caseType || 'NON MLC',
        dischargeType: `${selectedTypeObj.key} - ${selectedTypeObj.fullEn} (${selectedTypeObj.fullTa})`,
        dateTime: `${formatIsoToSlash(dischargeDateIso)} ${dischargeTime24}`
      });

      if (onDischargeSaved) onDischargeSaved();
    } catch (err) {
      setSaveError(err?.message || 'Network error while saving. / சேமிப்பதில் பிழை.');
    } finally {
      setIsSaving(false);
    }
  }, [patient, selectedTypeObj, isSaving, dischargeDateIso, dischargeTime24, apiBaseUrl, currentUser, onDischargeSaved]);

  // Focus Next IP button when Success Modal appears
  useEffect(() => {
    if (successInfo) {
      const t = setTimeout(() => {
        if (nextIpBtnRef.current) nextIpBtnRef.current.focus();
      }, 40);
      return () => clearTimeout(t);
    }
  }, [successInfo]);

  // Global Keyboard Handler for Single-Key Selection (N/D/R/A) & Enter on Success Modal
  useEffect(() => {
    const onKeyDown = (e) => {
      if (successInfo) {
        if (e.key === 'Enter' || e.key === 'Escape') {
          e.preventDefault();
          handleNextPatient();
        }
        return;
      }

      const tag = (e.target?.tagName || '').toLowerCase();
      const isTypingInInput = tag === 'input' || tag === 'textarea' || tag === 'select';
      if (isTypingInInput) return;

      if (patient && !isSaving) {
        const k = e.key.toUpperCase();
        const match = QUICK_DISCHARGE_TYPES.find((t) => t.key === k);
        if (match) {
          e.preventDefault();
          handleSelectType(match);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [successInfo, patient, isSaving, handleSelectType, handleNextPatient]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', width: '100%' }}>
      {/* TOP BAR: One-Time Discharge Date & Time Setting */}
      <div style={{
        backgroundColor: '#ffffff',
        border: '2px solid #93c5fd',
        borderRadius: '12px',
        padding: '0.75rem 1rem',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '0.85rem',
        boxShadow: '0 4px 12px rgba(15, 45, 92, 0.08)'
      }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Calendar size={22} color="#1d4ed8" />
            <div>
              <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0f2d5c' }}>
                Discharge Date / டிஸ்சார்ஜ் தேதி <span style={{ color: '#dc2626' }}>*</span>
              </div>
              {isEditingDateTime ? (
                <input
                  type="date"
                  value={dischargeDateIso}
                  onChange={(e) => setDischargeDateIso(e.target.value)}
                  style={{ padding: '0.32rem 0.6rem', borderRadius: '7px', border: '2px solid #2563eb', fontWeight: 800, fontSize: '0.95rem' }}
                />
              ) : (
                <div style={{ padding: '0.32rem 0.8rem', borderRadius: '7px', border: '1.5px solid #cbd5e1', backgroundColor: '#f8fafc', fontWeight: 900, fontSize: '1rem', color: '#0f172a' }}>
                  {formatIsoToSlash(dischargeDateIso)}
                </div>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Clock size={22} color="#1d4ed8" />
            <div>
              <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0f2d5c' }}>
                Discharge Time / டிஸ்சார்ஜ் நேரம் <span style={{ color: '#dc2626' }}>*</span>
              </div>
              {isEditingDateTime ? (
                <input
                  type="time"
                  value={dischargeTime24}
                  onChange={(e) => setDischargeTime24(e.target.value)}
                  style={{ padding: '0.32rem 0.6rem', borderRadius: '7px', border: '2px solid #2563eb', fontWeight: 800, fontSize: '0.95rem' }}
                />
              ) : (
                <div style={{ padding: '0.32rem 0.8rem', borderRadius: '7px', border: '1.5px solid #cbd5e1', backgroundColor: '#f8fafc', fontWeight: 900, fontSize: '1rem', color: '#0f172a' }}>
                  {dischargeTime24}
                </div>
              )}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.75rem' }}>
          <div style={{ backgroundColor: '#f0fdf4', border: '1.5px solid #86efac', borderRadius: '10px', padding: '0.45rem 0.85rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <CheckCircle2 size={20} color="#16a34a" />
            <div>
              <div style={{ fontSize: '0.75rem', fontWeight: 800, color: '#166534' }}>
                Current Discharge Setting / தற்போதைய டிஸ்சார்ஜ் அமைப்பு
              </div>
              <div style={{ fontSize: '0.86rem', fontWeight: 900, color: '#b91c1c' }}>
                Date : {formatIsoToSlash(dischargeDateIso)} &nbsp;|&nbsp; Time : {dischargeTime24}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setIsEditingDateTime((prev) => !prev);
              if (isEditingDateTime && ipInputRef.current) {
                setTimeout(() => ipInputRef.current?.focus(), 40);
              }
            }}
            style={{
              background: isEditingDateTime ? 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)' : 'linear-gradient(135deg, #16a34a 0%, #15803d 100%)',
              color: '#ffffff',
              border: 'none',
              borderRadius: '10px',
              padding: '0.55rem 0.95rem',
              fontWeight: 800,
              fontSize: '0.85rem',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.45rem',
              boxShadow: '0 3px 10px rgba(21, 128, 61, 0.25)'
            }}
          >
            <Settings size={17} />
            <span>{isEditingDateTime ? 'Save Date/Time / அமைப்பை சேமி' : 'Change Date/Time / தேதி / நேரம் மாற்று'}</span>
          </button>
        </div>
      </div>

      {/* MAIN GRID: Left Entry & Details | Right Workflow & System Flow */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 310px', gap: '0.85rem', alignItems: 'start' }}>
        {/* LEFT COLUMN */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          {/* ROW 1: (1) IP Number Input + (2) Single-Key Discharge Type */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.15fr', gap: '0.85rem' }}>
            {/* (1) IP NUMBER INPUT */}
            <div style={{ backgroundColor: '#ffffff', border: '1.5px solid #93c5fd', borderRadius: '12px', padding: '0.85rem 1rem', boxShadow: '0 3px 10px rgba(15, 45, 92, 0.06)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.55rem' }}>
                <span style={{ width: '24px', height: '24px', borderRadius: '50%', backgroundColor: '#1d4ed8', color: '#ffffff', fontWeight: 900, fontSize: '0.82rem', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>1</span>
                <span style={{ fontWeight: 900, fontSize: '0.96rem', color: '#0f2d5c' }}>
                  IP Number / IP எண் <span style={{ color: '#dc2626' }}>*</span>
                </span>
              </div>

              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'stretch' }}>
                <input
                  ref={ipInputRef}
                  type="text"
                  inputMode="numeric"
                  value={ipInput}
                  onChange={(e) => {
                    const digitsOnly = e.target.value.replace(/\D/g, '');
                    setIpInput(digitsOnly);
                    if (lookupError) setLookupError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleLookupIp();
                    }
                  }}
                  placeholder="Enter IP Number..."
                  style={{
                    flex: 1,
                    minWidth: 0,
                    padding: '0.6rem 0.85rem',
                    borderRadius: '9px',
                    border: '2px solid #2563eb',
                    fontSize: '1.35rem',
                    fontWeight: 900,
                    fontFamily: 'monospace',
                    color: '#0f172a',
                    outline: 'none',
                    letterSpacing: '1px'
                  }}
                />
                <button
                  type="button"
                  disabled={isSearching}
                  onClick={handleLookupIp}
                  style={{
                    background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '9px',
                    padding: '0 1rem',
                    fontWeight: 900,
                    fontSize: '0.95rem',
                    cursor: isSearching ? 'wait' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    whiteSpace: 'nowrap'
                  }}
                >
                  <Search size={17} />
                  <span>{isSearching ? '...' : 'Enter ↵'}</span>
                </button>
              </div>
              <div style={{ marginTop: '0.4rem', fontSize: '0.75rem', fontWeight: 700, color: '#475569' }}>
                Enter Full IP Number and press Enter / முழுமையான IP எண்ணை உள்ளிட்டு Enter அழுத்தவும்
              </div>
            </div>

            {/* (2) DISCHARGE TYPE — SINGLE KEY */}
            <div style={{ backgroundColor: '#ffffff', border: '1.5px solid #93c5fd', borderRadius: '12px', padding: '0.85rem 1rem', boxShadow: '0 3px 10px rgba(15, 45, 92, 0.06)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.55rem' }}>
                <span style={{ width: '24px', height: '24px', borderRadius: '50%', backgroundColor: '#1d4ed8', color: '#ffffff', fontWeight: 900, fontSize: '0.82rem', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>2</span>
                <span style={{ fontWeight: 900, fontSize: '0.96rem', color: '#0f2d5c' }}>
                  Discharge Type / டிஸ்சார்ஜ் வகை <span style={{ color: '#dc2626' }}>*</span> <span style={{ fontSize: '0.82rem', color: '#475569' }}>(Single Key)</span>
                </span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.5rem' }}>
                {QUICK_DISCHARGE_TYPES.map((dt) => {
                  const isSel = selectedTypeObj?.key === dt.key;
                  return (
                    <button
                      key={dt.key}
                      type="button"
                      disabled={!patient}
                      onClick={() => handleSelectType(dt)}
                      style={{
                        backgroundColor: dt.bg,
                        border: isSel ? `3px solid ${dt.text}` : `1.5px solid ${dt.border}`,
                        borderRadius: '10px',
                        padding: '0.45rem 0.35rem',
                        cursor: patient ? 'pointer' : 'not-allowed',
                        opacity: patient ? 1 : 0.6,
                        textAlign: 'center',
                        boxShadow: isSel ? `0 0 0 3px ${dt.border}44` : 'none',
                        transform: isSel ? 'scale(1.03)' : 'none',
                        transition: 'all 0.12s ease'
                      }}
                    >
                      <div style={{ fontSize: '1.35rem', fontWeight: 900, color: dt.text, lineHeight: 1.1 }}>{dt.key}</div>
                      <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0f172a', marginTop: '2px' }}>{dt.en}</div>
                      <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#334155', lineHeight: 1.2 }}>({dt.ta})</div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* LOOKUP ERROR BANNER (Already Discharged / Not Found) */}
          {lookupError && (
            <div style={{
              backgroundColor: lookupError.type === 'ALREADY_DISCHARGED' ? '#fffbeb' : '#fef2f2',
              border: `2px solid ${lookupError.type === 'ALREADY_DISCHARGED' ? '#f59e0b' : '#ef4444'}`,
              borderRadius: '12px',
              padding: '0.9rem 1.1rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '1rem'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <ShieldAlert size={28} color={lookupError.type === 'ALREADY_DISCHARGED' ? '#d97706' : '#dc2626'} />
                <div>
                  <div style={{ fontSize: '1.05rem', fontWeight: 900, color: lookupError.type === 'ALREADY_DISCHARGED' ? '#92400e' : '#b91c1c' }}>
                    {lookupError.title}
                  </div>
                  {lookupError.detail && (
                    <div style={{ fontSize: '0.88rem', fontWeight: 700, color: '#334155', marginTop: '2px' }}>
                      {lookupError.detail}
                    </div>
                  )}
                </div>
              </div>
              {lookupError.dischargeNumber && (
                <div style={{ backgroundColor: '#fde047', color: '#991b1b', border: '2px solid #dc2626', borderRadius: '8px', padding: '0.4rem 0.9rem', fontWeight: 900, fontSize: '1.1rem', whiteSpace: 'nowrap' }}>
                  {lookupError.dischargeNumber}
                </div>
              )}
            </div>
          )}

          {/* PATIENT DETAILS CARD */}
          <div style={{ backgroundColor: '#ffffff', border: '1.5px solid #93c5fd', borderRadius: '12px', overflow: 'hidden', boxShadow: '0 4px 12px rgba(15, 45, 92, 0.08)' }}>
            <div style={{ background: 'linear-gradient(90deg, #1d4ed8 0%, #2563eb 100%)', color: '#ffffff', padding: '0.55rem 1rem', fontWeight: 900, fontSize: '0.98rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span>👤 Patient Details / நோயாளர் விவரம்</span>
              {patient?.tableSource === 'TEMPORARY_ACTIVE' && (
                <span style={{ backgroundColor: '#fde047', color: '#92400e', padding: '2px 10px', borderRadius: '999px', fontSize: '0.76rem', fontWeight: 900 }}>
                  Temporary Active → Auto-Promote on Save
                </span>
              )}
            </div>

            {!patient ? (
              <div style={{ padding: '1.8rem 1rem', textAlign: 'center', color: '#64748b', fontWeight: 700, fontSize: '0.95rem' }}>
                IP Number உள்ளிட்டு Enter அழுத்தவும் — நோயாளர் விவரங்கள் தானாகத் தோன்றும்.
              </div>
            ) : (
              <div style={{ padding: '0.9rem 1rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 145px', gap: '0.85rem', alignItems: 'center' }}>
                  {/* Col 1 */}
                  <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr', rowGap: '0.35rem', fontSize: '0.88rem' }}>
                    <span style={{ color: '#475569', fontWeight: 700 }}>IP Number / IP எண் :</span>
                    <span style={{ fontWeight: 900, color: '#0f172a', fontFamily: 'monospace', fontSize: '0.98rem' }}>{patient.patientId || patient.ipNumber}</span>

                    <span style={{ color: '#475569', fontWeight: 700 }}>Patient Name / பெயர் :</span>
                    <span style={{ fontWeight: 900, color: '#0f172a' }}>{patient.patientName || '—'}</span>

                    <span style={{ color: '#475569', fontWeight: 700 }}>Age & Sex / வயது & பாலினம் :</span>
                    <span style={{ fontWeight: 800, color: '#0f172a' }}>
                      {patient.age ? `${patient.age} Years` : '—'} / {patient.gender || '—'}
                    </span>

                    <span style={{ color: '#475569', fontWeight: 700 }}>Case Type / வழக்கு வகை :</span>
                    <span style={{ fontWeight: 900, color: String(patient.caseType || '').toUpperCase() === 'MLC' ? '#dc2626' : '#15803d' }}>
                      {patient.caseType || 'NON MLC'}
                    </span>

                    <span style={{ color: '#475569', fontWeight: 700 }}>Admission Date / அனுமதி :</span>
                    <span style={{ fontWeight: 800, color: '#0f172a' }}>{patient.admissionDate || '—'}</span>
                  </div>

                  {/* Col 2 */}
                  <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr', rowGap: '0.35rem', fontSize: '0.88rem' }}>
                    <span style={{ color: '#475569', fontWeight: 700 }}>Father's Name / தந்தை :</span>
                    <span style={{ fontWeight: 800, color: '#0f172a' }}>{patient.fatherName || '—'}</span>

                    <span style={{ color: '#475569', fontWeight: 700 }}>Mother's Name / தாய் :</span>
                    <span style={{ fontWeight: 800, color: '#0f172a' }}>{patient.motherName || '—'}</span>

                    <span style={{ color: '#475569', fontWeight: 700 }}>Relative Name / உறவினர் :</span>
                    <span style={{ fontWeight: 800, color: '#0f172a' }}>{patient.relativeName || patient.motherName || '—'}</span>

                    <span style={{ color: '#475569', fontWeight: 700 }}>Address / முகவரி :</span>
                    <span style={{ fontWeight: 800, color: '#0f172a' }}>{patient.address || '—'}</span>
                  </div>

                  {/* LARGE BOLD HIGHLIGHTED WARD BOX */}
                  <div style={{
                    border: '2.5px solid #2563eb',
                    borderRadius: '12px',
                    overflow: 'hidden',
                    textAlign: 'center',
                    boxShadow: '0 4px 12px rgba(37, 99, 235, 0.2)'
                  }}>
                    <div style={{ backgroundColor: '#1d4ed8', color: '#ffffff', padding: '0.3rem 0.5rem', fontSize: '0.82rem', fontWeight: 900 }}>
                      WARD / வார்டு
                    </div>
                    <div style={{ backgroundColor: '#fde047', color: '#0f2d5c', padding: '0.65rem 0.4rem', fontSize: '2.1rem', fontWeight: 900, lineHeight: 1.1 }}>
                      {patient.wardName || '—'}
                    </div>
                  </div>
                </div>

                {/* SELECTED DISCHARGE TYPE + SAVE & CLEAR */}
                <div style={{
                  borderTop: '1.5px solid #e2e8f0',
                  paddingTop: '0.75rem',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.75rem'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '0.84rem', fontWeight: 800, color: '#334155' }}>
                      Discharge Type Selected / தேர்ந்தெடுக்கப்பட்ட வகை :
                    </span>
                    {selectedTypeObj ? (
                      <span style={{ backgroundColor: '#dcfce7', color: '#15803d', border: '1.5px solid #22c55e', borderRadius: '8px', padding: '0.32rem 0.75rem', fontWeight: 900, fontSize: '0.88rem' }}>
                        {selectedTypeObj.key} - {selectedTypeObj.fullEn} ({selectedTypeObj.fullTa}) ✓
                      </span>
                    ) : (
                      <span style={{ backgroundColor: '#f1f5f9', color: '#64748b', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '0.32rem 0.75rem', fontWeight: 800, fontSize: '0.85rem' }}>
                        Press N / D / R / A
                      </span>
                    )}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                    <button
                      ref={saveBtnRef}
                      type="button"
                      disabled={!selectedTypeObj || isSaving}
                      onClick={handleSaveDischarge}
                      style={{
                        background: selectedTypeObj ? 'linear-gradient(135deg, #22c55e 0%, #15803d 100%)' : '#94a3b8',
                        color: '#ffffff',
                        border: '2px solid #15803d',
                        borderRadius: '10px',
                        padding: '0.55rem 1.25rem',
                        fontWeight: 900,
                        fontSize: '0.96rem',
                        cursor: selectedTypeObj && !isSaving ? 'pointer' : 'not-allowed',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.45rem',
                        boxShadow: selectedTypeObj ? '0 4px 12px rgba(22, 163, 74, 0.35)' : 'none'
                      }}
                    >
                      <Save size={18} />
                      <span>{isSaving ? 'Saving... / சேமிக்கிறது...' : 'Save (Enter) / சேமி (Enter)'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleClearCurrent}
                      style={{
                        backgroundColor: '#f1f5f9',
                        color: '#334155',
                        border: '1.5px solid #cbd5e1',
                        borderRadius: '10px',
                        padding: '0.55rem 0.9rem',
                        fontWeight: 800,
                        fontSize: '0.88rem',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.35rem'
                      }}
                    >
                      <X size={16} />
                      <span>Clear / அழி</span>
                    </button>
                  </div>
                </div>

                {saveError && (
                  <div style={{ color: '#dc2626', fontWeight: 800, fontSize: '0.86rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <AlertTriangle size={16} /> <span>{saveError}</span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* DISCHARGE NUMBER SERIES REFERENCE TABLE */}
          <div style={{ backgroundColor: '#ffffff', border: '1.5px solid #93c5fd', borderRadius: '12px', overflow: 'hidden' }}>
            <div style={{ backgroundColor: '#0284c7', color: '#ffffff', padding: '0.45rem 0.9rem', fontWeight: 900, fontSize: '0.88rem' }}>
              Discharge Number Series / டிஸ்சார்ஜ் எண் தொடர் (Backend Preserved)
            </div>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
              <thead>
                <tr style={{ backgroundColor: '#eff6ff', color: '#0f2d5c' }}>
                  <th style={{ padding: '0.4rem 0.75rem', textAlign: 'left', borderBottom: '1px solid #bfdbfe' }}>Case Type / வழக்கு வகை</th>
                  <th style={{ padding: '0.4rem 0.75rem', textAlign: 'center', borderBottom: '1px solid #bfdbfe' }}>Prefix / முன்னெழுத்து</th>
                  <th style={{ padding: '0.4rem 0.75rem', textAlign: 'left', borderBottom: '1px solid #bfdbfe' }}>Number Format / எண் வடிவம்</th>
                </tr>
              </thead>
              <tbody>
                {DISCHARGE_SERIES_INFO.map((row) => (
                  <tr key={row.prefix} style={{ backgroundColor: row.bg }}>
                    <td style={{ padding: '0.35rem 0.75rem', fontWeight: 700, borderBottom: '1px solid #e2e8f0' }}>{row.caseType}</td>
                    <td style={{ padding: '0.35rem 0.75rem', textAlign: 'center', fontWeight: 900, borderBottom: '1px solid #e2e8f0' }}>{row.prefix}</td>
                    <td style={{ padding: '0.35rem 0.75rem', fontWeight: 900, fontFamily: 'monospace', borderBottom: '1px solid #e2e8f0' }}>{row.format}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* RIGHT COLUMN: Workflow + System Flow */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          {/* Workflow */}
          <div style={{ backgroundColor: '#ffffff', border: '1.5px solid #93c5fd', borderRadius: '12px', overflow: 'hidden' }}>
            <div style={{ backgroundColor: '#1d4ed8', color: '#ffffff', padding: '0.5rem 0.85rem', fontWeight: 900, fontSize: '0.92rem' }}>
              ⚙️ Workflow / செயல்முறை
            </div>
            <div style={{ padding: '0.75rem 0.85rem', display: 'flex', flexDirection: 'column', gap: '0.55rem', fontSize: '0.78rem', fontWeight: 700, color: '#0f172a' }}>
              {[
                ['1', 'தேதி & நேரம் ஒருமுறை அமைக்கவும்', 'Set Date & Time — One Time'],
                ['2', 'IP எண்ணை உள்ளிட்டு Enter அழுத்தவும்', 'Enter IP Number and Press Enter'],
                ['3', 'நோயாளர் விவரங்கள் தானாகக் காண்பிக்கப்படும்', 'Patient Details & Ward Displayed'],
                ['4', 'N / D / R / A — முதல் எழுத்தை உள்ளிடவும்', 'Single Key Discharge Type Selection'],
                ['5', 'Save பட்டனில் Enter அழுத்தவும்', 'Press Enter to Save'],
                ['6', 'டிஸ்சார்ஜ் எண் உடனடியாகக் காண்பிக்கப்படும்', 'Discharge Number Displayed'],
                ['7', 'Enter அழுத்தி அடுத்த IP-க்கு செல்லவும்', 'Press Enter for Next IP']
              ].map(([num, ta, en]) => (
                <div key={num} style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem' }}>
                  <span style={{ width: '20px', height: '20px', borderRadius: '50%', backgroundColor: '#1d4ed8', color: '#ffffff', fontWeight: 900, fontSize: '0.72rem', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{num}</span>
                  <div>
                    <div>{ta}</div>
                    <div style={{ color: '#475569', fontSize: '0.71rem' }}>({en})</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* System Flow */}
          <div style={{ backgroundColor: '#ffffff', border: '1.5px solid #93c5fd', borderRadius: '12px', overflow: 'hidden' }}>
            <div style={{ backgroundColor: '#0284c7', color: '#ffffff', padding: '0.5rem 0.85rem', fontWeight: 900, fontSize: '0.92rem' }}>
              🗄️ System Flow / அமைப்பு ஓட்டம்
            </div>
            <div style={{ padding: '0.75rem 0.85rem', display: 'flex', flexDirection: 'column', gap: '0.55rem', fontSize: '0.77rem', fontWeight: 700, color: '#0f172a' }}>
              <div>✓ முதலில் <strong>Active Patient Table</strong>-ல் தேடவும்</div>
              <div>✓ இல்லை என்றால் <strong>Temporary Active</strong>-ல் தேடவும் (கண்டறியப்பட்டால் Active-க்கு மாற்றவும்)</div>
              <div>✓ இல்லை என்றால் <strong>Discharge Table</strong>-ல் தேடவும் (இருந்தால்: "Already Discharged" எனக் காட்டவும்)</div>
              <div>✓ எந்த Table-யிலும் இல்லை என்றால் <strong>"IP Number Not Found"</strong> எனக் காட்டவும்</div>
            </div>
          </div>
        </div>
      </div>

      {/* CENTER-SCREEN BIG BOLD SUCCESS MESSAGE MODAL */}
      {successInfo && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 25000, padding: '1rem' }}>
          <div style={{
            backgroundColor: '#ffffff',
            borderRadius: '18px',
            maxWidth: '520px',
            width: '100%',
            padding: '1.75rem',
            textAlign: 'center',
            border: '4px solid #16a34a',
            boxShadow: '0 25px 60px rgba(0, 0, 0, 0.38)'
          }}>
            <div style={{ fontSize: '1.38rem', fontWeight: 900, color: '#15803d' }}>
              Discharge Saved Successfully
            </div>
            <div style={{ fontSize: '1rem', fontWeight: 800, color: '#166534', marginBottom: '1rem' }}>
              டிஸ்சார்ஜ் பதிவு வெற்றிகரமாக சேமிக்கப்பட்டது
            </div>

            <div style={{
              backgroundColor: '#fef08a',
              border: '3px solid #eab308',
              borderRadius: '12px',
              padding: '0.85rem 1rem',
              marginBottom: '1rem'
            }}>
              <div style={{ fontSize: '0.85rem', fontWeight: 800, color: '#0f172a' }}>
                Discharge No / டிஸ்சார்ஜ் எண் :
              </div>
              <div style={{ fontSize: '2.3rem', fontWeight: 900, color: '#b91c1c', fontFamily: 'monospace', letterSpacing: '1px', lineHeight: 1.15 }}>
                {successInfo.dischargeNumber}
              </div>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '0.65rem', marginBottom: '1rem', fontSize: '0.92rem', fontWeight: 800, color: '#0f172a' }}>
              <span>IP : <strong>{successInfo.ipNumber}</strong></span>
              <span>|</span>
              <span>Patient : <strong>{successInfo.patientName}</strong></span>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: '0.75rem', marginBottom: '1.15rem', fontSize: '0.9rem', fontWeight: 800 }}>
              <span>Type : <strong style={{ color: '#1d4ed8' }}>{successInfo.dischargeType}</strong></span>
              <span>|</span>
              <span style={{ backgroundColor: '#fde047', color: '#0f2d5c', border: '2px solid #2563eb', borderRadius: '8px', padding: '0.2rem 0.75rem', fontSize: '1.1rem', fontWeight: 900 }}>
                Ward : {successInfo.wardName}
              </span>
            </div>

            <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#475569', marginBottom: '1.1rem' }}>
              Date & Time : <strong>{successInfo.dateTime}</strong>
            </div>

            <button
              ref={nextIpBtnRef}
              type="button"
              onClick={handleNextPatient}
              style={{
                width: '100%',
                padding: '0.85rem 1.5rem',
                borderRadius: '10px',
                border: 'none',
                background: 'linear-gradient(135deg, #22c55e 0%, #15803d 100%)',
                color: '#ffffff',
                fontSize: '1.08rem',
                fontWeight: 900,
                cursor: 'pointer',
                boxShadow: '0 6px 16px rgba(22, 163, 74, 0.38)'
              }}
            >
              ✓ Enter – Next IP / Enter – அடுத்த IP
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

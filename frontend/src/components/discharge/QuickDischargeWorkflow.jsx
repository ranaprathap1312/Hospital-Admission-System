import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Calendar, Clock, Search, CheckCircle2, AlertTriangle, Save, X, Settings, ShieldAlert } from 'lucide-react';
import { STANDARD_WARD_LIST } from '../../pages/DischargeLoginPage';

const QUICK_DISCHARGE_TYPES = [
  { key: 'N', value: 'Normal Discharge', en: 'Normal', fullEn: 'Normal Discharge', ta: 'சாதாரணம்', fullTa: 'சாதாரண டிஸ்சார்ஜ்', bg: '#dcfce7', border: '#22c55e', text: '#15803d' },
  { key: 'D', value: 'Death', en: 'Death', fullEn: 'Death', ta: 'இறப்பு', fullTa: 'இறப்பு', bg: '#fee2e2', border: '#ef4444', text: '#b91c1c' },
  { key: 'R', value: 'Refer Higher Institution', en: 'Refer / Transfer', fullEn: 'Refer / Transfer', ta: 'மாற்றம்', fullTa: 'மேல்நிலை மருத்துவமனைக்கு மாற்றம்', bg: '#fef3c7', border: '#f59e0b', text: '#b45309' },
  { key: 'A', value: 'Abscond', en: 'Abscondent', fullEn: 'Abscondent', ta: 'சிகிச்சை இன்றி வெளியேறல்', fullTa: 'சிகிச்சை இன்றி வெளியேறல்', bg: '#f3e8ff', border: '#a855f7', text: '#7e22ce' }
];

const DISCHARGE_SERIES_INFO = [
  { caseType: 'MLC Case / MLC வழக்கு', prefix: 'MLC', format: 'MLC-####', bg: '#fff1f2' },
  { caseType: 'Maternity Case / மகப்பேறு வழக்கு', prefix: 'MT', format: 'MT-####', bg: '#fdf2f8' },
  { caseType: 'Insurance Case / காப்பீடு வழக்கு', prefix: 'IN', format: 'IN-####', bg: '#eff6ff' },
  { caseType: 'Death Case / இறப்பு வழக்கு', prefix: 'D', format: 'D-####', bg: '#fef2f2' },
  { caseType: 'Others (Non-MLC) / பிற வழக்கு', prefix: 'GGN', format: 'GGN-####', bg: '#f0fdf4' }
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
  // One-time Discharge Date, Time & Year setting (persists across 50-100+ consecutive patients)
  const [dischargeDateIso, setDischargeDateIso] = useState(() => getTodayIso());
  const [dischargeTime24, setDischargeTime24] = useState(() => getCurrentTime24());
  const [ipYear, setIpYear] = useState(() => String(new Date().getFullYear()));
  const [isEditingSettings, setIsEditingSettings] = useState(false);

  // IP Number & 4-stage lookup state
  const [ipInput, setIpInput] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [patient, setPatient] = useState(null);
  const [lookupError, setLookupError] = useState(null);

  // Single-key Discharge Type & Save state
  const [selectedTypeObj, setSelectedTypeObj] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [successInfo, setSuccessInfo] = useState(null);

  // Edit Option state for Already Discharged records
  const [editMlcChecked, setEditMlcChecked] = useState(false);
  const [editMlcValue, setEditMlcValue] = useState('NON MLC');
  const [editWardChecked, setEditWardChecked] = useState(false);
  const [editWardValue, setEditWardValue] = useState('');
  const [editDateChecked, setEditDateChecked] = useState(false);
  const [editNewDateIso, setEditNewDateIso] = useState('');
  const [isUpdatingDischarged, setIsUpdatingDischarged] = useState(false);
  const [editDischargedMsg, setEditDischargedMsg] = useState('');
  const [updateSuccessModal, setUpdateSuccessModal] = useState(null); // string title e.g. 'Date Updated Successfully'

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

  // Reset for next patient (keeps Date, Time & Year intact!)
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

  // 4-Stage IP Lookup (passes Year for prefix resolution)
  const handleLookupIp = useCallback(async () => {
    const cleanDigits = String(ipInput || '').replace(/\D/g, '');
    if (!cleanDigits) {
      setLookupError({
        type: 'ERROR',
        title: 'தயவுசெய்து IP எண்ணை உள்ளிடவும் / Please enter IP Number'
      });
      return;
    }
    setIsSearching(true);
    setLookupError(null);
    setSaveError('');
    setPatient(null);
    setSelectedTypeObj(null);

    try {
      const yearQuery = ipYear && /^\d{4}$/.test(ipYear) ? `?year=${encodeURIComponent(ipYear)}` : '';
      const res = await fetch(`${apiBaseUrl}/api/discharge/lookup/${encodeURIComponent(cleanDigits)}${yearQuery}`);
      const data = await res.json();

      if (data.status === 'ACTIVE' || data.status === 'TEMPORARY_ACTIVE') {
        const pData = { ...data.patient, tableSource: data.tableSource };
        setPatient(pData);
        setEditMlcChecked(false);
        setEditMlcValue(pData.caseType || 'NON MLC');
        setEditWardChecked(false);
        setEditWardValue(pData.wardName || '');
        setEditDateChecked(false);
        setEditNewDateIso(dischargeDateIso);
        setEditDischargedMsg('');
        if (ipInputRef.current) ipInputRef.current.blur();
      } else if (data.status === 'ALREADY_DISCHARGED') {
        const curCase = data.caseType || 'NON MLC';
        const curWard = data.dischargeWard || '';
        const curDate = data.dischargeDate || '';
        setLookupError({
          type: 'ALREADY_DISCHARGED',
          title: 'Already Discharged / ஏற்கனவே டிஸ்சார்ஜ் செய்யப்பட்டது',
          dischargeNumber: data.dischargeNumber,
          patientId: data.patientId || cleanDigits,
          patientName: data.patientName || '',
          age: data.age,
          gender: data.gender || '',
          motherName: data.motherName || '',
          address: data.address || '',
          admissionDate: data.admissionDate || '',
          dischargeWard: curWard,
          dischargeType: data.dischargeType || '',
          caseType: curCase,
          dischargeDate: curDate,
          detail: `IP : ${data.patientId || cleanDigits}  |  Patient : ${data.patientName || ''}  |  Ward : ${curWard}  |  Type : ${data.dischargeType || ''}`
        });
        setEditMlcChecked(false);
        setEditMlcValue(curCase);
        setEditWardChecked(false);
        setEditWardValue(curWard);
        setEditDateChecked(false);
        setEditNewDateIso(curDate);
        setEditDischargedMsg('');
      } else {
        setLookupError({
          type: 'NOT_FOUND',
          title: 'IP எண் கிடைக்கவில்லை / IP Number Not Found',
          detail: `IP: ${ipYear ? `${ipYear}-` : ''}${cleanDigits}`
        });
      }
    } catch (err) {
      setLookupError({
        type: 'ERROR',
        title: 'தேடலில் பிழை ஏற்பட்டது / Search failed. Check server connection.',
        detail: err?.message || ''
      });
    } finally {
      setIsSearching(false);
    }
  }, [ipInput, ipYear, apiBaseUrl]);

  // Update Already Discharged Record (MLC Status / Ward / Discharge Date)
  const handleUpdateDischarged = useCallback(async () => {
    if (!lookupError || lookupError.type !== 'ALREADY_DISCHARGED' || isUpdatingDischarged) return;
    if (!editMlcChecked && !editWardChecked && !editDateChecked) return;
    if (editDateChecked && !editNewDateIso) {
      setEditDischargedMsg('புதிய டிஸ்சார்ஜ் தேதியைத் தேர்ந்தெடுக்கவும் / Please select New Discharge Date.');
      return;
    }

    setIsUpdatingDischarged(true);
    setEditDischargedMsg('');
    try {
      const res = await fetch(`${apiBaseUrl}/api/discharge/update-discharged`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patientId: lookupError.patientId,
          caseType: editMlcChecked ? editMlcValue : '',
          dischargeWard: editWardChecked ? editWardValue : '',
          dischargeDate: editDateChecked ? editNewDateIso : ''
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setEditDischargedMsg(data?.error || 'Update failed / புதுப்பிப்பதில் பிழை.');
        return;
      }

      const nextWard = data.dischargeWard ?? lookupError.dischargeWard;
      const nextCase = data.caseType ?? lookupError.caseType;
      const nextDate = data.dischargeDate ?? lookupError.dischargeDate;

      setLookupError((prev) => prev ? ({
        ...prev,
        dischargeWard: nextWard,
        caseType: nextCase,
        dischargeDate: nextDate,
        detail: `IP : ${prev.patientId}  |  Patient : ${prev.patientName}  |  Ward : ${nextWard}  |  Type : ${prev.dischargeType}  |  Case : ${nextCase}`
      }) : prev);

      const msgs = [];
      if (editDateChecked) msgs.push('Date Updated Successfully');
      if (editMlcChecked) msgs.push(editMlcValue === 'MLC' ? 'MLC Updated Successfully' : 'Non-MLC Updated Successfully');
      if (editWardChecked) msgs.push('Ward Updated Successfully');

      setEditMlcChecked(false);
      setEditWardChecked(false);
      setEditDateChecked(false);
      setEditDischargedMsg('');
      setUpdateSuccessModal(msgs.join(' • ') || 'Updated Successfully');
      if (onDischargeSaved) onDischargeSaved();
    } catch (err) {
      setEditDischargedMsg(err?.message || 'Network error / பிழை.');
    } finally {
      setIsUpdatingDischarged(false);
    }
  }, [lookupError, isUpdatingDischarged, editMlcChecked, editMlcValue, editWardChecked, editWardValue, editDateChecked, editNewDateIso, apiBaseUrl, onDischargeSaved]);

  // Update Active Patient (Date / MLC Status / Ward)
  const handleUpdateActivePatient = useCallback(async () => {
    if (!patient || isUpdatingDischarged) return;
    if (!editDateChecked && !editMlcChecked && !editWardChecked) return;
    if (editDateChecked && !editNewDateIso) {
      setEditDischargedMsg('புதிய டிஸ்சார்ஜ் தேதியைத் தேர்ந்தெடுக்கவும் / Please select New Discharge Date.');
      return;
    }

    setIsUpdatingDischarged(true);
    setEditDischargedMsg('');
    try {
      if (editMlcChecked || editWardChecked) {
        const res = await fetch(`${apiBaseUrl}/api/discharge/update-active`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            patientId: patient.patientId || patient.ipNumber,
            caseType: editMlcChecked ? editMlcValue : '',
            wardName: editWardChecked ? editWardValue : ''
          })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setEditDischargedMsg(data?.error || 'Update failed / புதுப்பிப்பதில் பிழை.');
          return;
        }
        setPatient((prev) => prev ? ({
          ...prev,
          caseType: data.caseType ?? prev.caseType,
          wardName: data.wardName ?? prev.wardName
        }) : prev);
      }

      if (editDateChecked) {
        setDischargeDateIso(editNewDateIso);
      }

      const msgs = [];
      if (editDateChecked) msgs.push('Date Updated Successfully');
      if (editMlcChecked) msgs.push(editMlcValue === 'MLC' ? 'MLC Updated Successfully' : 'Non-MLC Updated Successfully');
      if (editWardChecked) msgs.push('Ward Updated Successfully');

      setEditMlcChecked(false);
      setEditWardChecked(false);
      setEditDateChecked(false);
      setEditDischargedMsg('');
      setUpdateSuccessModal(msgs.join(' • ') || 'Updated Successfully');
      if (onDischargeSaved) onDischargeSaved();
    } catch (err) {
      setEditDischargedMsg(err?.message || 'Network error / பிழை.');
    } finally {
      setIsUpdatingDischarged(false);
    }
  }, [patient, isUpdatingDischarged, editDateChecked, editNewDateIso, editMlcChecked, editMlcValue, editWardChecked, editWardValue, apiBaseUrl, onDischargeSaved]);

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
      setSaveError('முதலில் தேதி மற்றும் நேரத்தை அமைக்கவும் / Please set Discharge Date & Time first.');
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
          title: 'ஏற்கனவே டிஸ்சார்ஜ் செய்யப்பட்டது / Already Discharged',
          dischargeNumber: data.dischargeNumber,
          detail: `${patient.patientName || ''} (${patient.patientId})`
        });
        setPatient(null);
        setSelectedTypeObj(null);
        return;
      }

      if (!res.ok) {
        setSaveError(data?.error || 'சேமிப்பதில் பிழை ஏற்பட்டது / Failed to save discharge.');
        return;
      }

      const generatedNo = data?.dischargeNumber || data?.dischargeId || `DIS-${data?.slNo || ''}`;
      setSuccessInfo({
        dischargeNumber: generatedNo,
        patientName: patient.patientName,
        ipNumber: patient.patientId || patient.ipNumber,
        wardName: patient.wardName,
        caseType: patient.caseType || 'NON MLC',
        dischargeType: selectedTypeObj.en,
        dischargeTypeFull: `${selectedTypeObj.key} - ${selectedTypeObj.fullEn} (${selectedTypeObj.fullTa})`,
        dateTime: `${formatIsoToSlash(dischargeDateIso)} ${dischargeTime24}`
      });

      if (onDischargeSaved) onDischargeSaved();
    } catch (err) {
      setSaveError(err?.message || 'சேமிப்பதில் பிழை / Network error while saving.');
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
      if (updateSuccessModal) {
        if (e.key === 'Enter' || e.key === 'Escape') {
          e.preventDefault();
          setUpdateSuccessModal(null);
        }
        return;
      }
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
        gap: '0.75rem',
        boxShadow: '0 4px 12px rgba(15, 45, 92, 0.08)'
      }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.9rem' }}>
          {/* Discharge Date */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <Calendar size={20} color="#1d4ed8" />
            <div>
              <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#0f2d5c' }}>
                டிஸ்சார்ஜ் தேதி / Discharge Date <span style={{ color: '#dc2626' }}>*</span>
              </div>
              {isEditingSettings ? (
                <input
                  type="date"
                  value={dischargeDateIso}
                  onChange={(e) => setDischargeDateIso(e.target.value)}
                  style={{ padding: '0.3rem 0.55rem', borderRadius: '7px', border: '2px solid #2563eb', fontWeight: 800, fontSize: '0.92rem' }}
                />
              ) : (
                <div style={{ padding: '0.3rem 0.75rem', borderRadius: '7px', border: '1.5px solid #cbd5e1', backgroundColor: '#f8fafc', fontWeight: 900, fontSize: '0.98rem', color: '#0f172a' }}>
                  {formatIsoToSlash(dischargeDateIso)}
                </div>
              )}
            </div>
          </div>

          {/* Discharge Time */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <Clock size={20} color="#1d4ed8" />
            <div>
              <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#0f2d5c' }}>
                டிஸ்சார்ஜ் நேரம் / Discharge Time <span style={{ color: '#dc2626' }}>*</span>
              </div>
              {isEditingSettings ? (
                <input
                  type="time"
                  value={dischargeTime24}
                  onChange={(e) => setDischargeTime24(e.target.value)}
                  style={{ padding: '0.3rem 0.55rem', borderRadius: '7px', border: '2px solid #2563eb', fontWeight: 800, fontSize: '0.92rem' }}
                />
              ) : (
                <div style={{ padding: '0.3rem 0.75rem', borderRadius: '7px', border: '1.5px solid #cbd5e1', backgroundColor: '#f8fafc', fontWeight: 900, fontSize: '0.98rem', color: '#0f172a' }}>
                  {dischargeTime24}
                </div>
              )}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.7rem' }}>
          <div style={{ backgroundColor: '#f0fdf4', border: '1.5px solid #86efac', borderRadius: '10px', padding: '0.42rem 0.85rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <CheckCircle2 size={20} color="#16a34a" />
            <div>
              <div style={{ fontSize: '0.74rem', fontWeight: 800, color: '#166534' }}>
                தற்போதைய அமைப்பு / Current Setting
              </div>
              <div style={{ fontSize: '0.84rem', fontWeight: 900, color: '#b91c1c' }}>
                Date : {formatIsoToSlash(dischargeDateIso)} &nbsp;|&nbsp; Time : {dischargeTime24}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setIsEditingSettings((prev) => !prev);
              if (isEditingSettings && ipInputRef.current) {
                setTimeout(() => ipInputRef.current?.focus(), 40);
              }
            }}
            style={{
              background: isEditingSettings ? 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)' : 'linear-gradient(135deg, #16a34a 0%, #15803d 100%)',
              color: '#ffffff',
              border: 'none',
              borderRadius: '10px',
              padding: '0.52rem 0.9rem',
              fontWeight: 800,
              fontSize: '0.82rem',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.45rem',
              boxShadow: '0 3px 10px rgba(21, 128, 61, 0.25)'
            }}
          >
            <Settings size={17} />
            <span>{isEditingSettings ? 'அமைப்பை சேமி / Save Date / Time' : 'தேதி / நேரம் மாற்றும் / Change Date / Time'}</span>
          </button>
        </div>
      </div>

      {/* MAIN GRID: Left Entry & Details | Right Workflow & Key Points */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 315px', gap: '0.85rem', alignItems: 'start' }}>
        {/* LEFT COLUMN */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          {/* ROW 1: (1) Unified Year + IP Number Input | (2) Single-Key Discharge Type */}
          <div style={{ display: 'grid', gridTemplateColumns: '1.15fr 1.2fr', gap: '0.75rem' }}>
            {/* (1) UNIFIED IP NUMBER INPUT (Separate Year Box + Separate IP Box shown as IP : 2026 - 37874) */}
            <div style={{ backgroundColor: '#ffffff', border: '1.5px solid #93c5fd', borderRadius: '12px', padding: '0.75rem 0.95rem', boxShadow: '0 3px 10px rgba(15, 45, 92, 0.06)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.5rem' }}>
                <span style={{ width: '22px', height: '22px', borderRadius: '50%', backgroundColor: '#1d4ed8', color: '#ffffff', fontWeight: 900, fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>1</span>
                <span style={{ fontWeight: 900, fontSize: '0.94rem', color: '#0f2d5c' }}>
                  IP எண் / IP Number <span style={{ color: '#dc2626' }}>*</span>
                </span>
              </div>

              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'stretch' }}>
                <div style={{
                  flex: 1,
                  minWidth: 0,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  padding: '0.32rem 0.55rem',
                  borderRadius: '11px',
                  border: '2px solid #ef4444',
                  backgroundColor: '#ffffff',
                  boxShadow: '0 2px 8px rgba(239, 68, 68, 0.12)'
                }}>
                  <span style={{ fontWeight: 900, fontSize: '1.18rem', color: '#0f172a', whiteSpace: 'nowrap', userSelect: 'none' }}>
                    IP :
                  </span>
                  <input
                    type="text"
                    aria-label="IP Year"
                    inputMode="numeric"
                    maxLength={4}
                    value={ipYear}
                    onChange={(e) => setIpYear(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (ipInputRef.current) ipInputRef.current.focus();
                      }
                    }}
                    style={{
                      width: '74px',
                      padding: '0.35rem 0.35rem',
                      borderRadius: '8px',
                      border: '1.5px solid #93c5fd',
                      backgroundColor: '#fef9c3',
                      fontSize: '1.28rem',
                      fontWeight: 900,
                      fontFamily: 'monospace',
                      color: '#1d4ed8',
                      textAlign: 'center',
                      outline: 'none'
                    }}
                  />
                  <span style={{ fontWeight: 900, fontSize: '1.4rem', color: '#dc2626', userSelect: 'none' }}>
                    -
                  </span>
                  <input
                    ref={ipInputRef}
                    type="text"
                    aria-label="IP Number"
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
                    placeholder="37874"
                    style={{
                      flex: 1,
                      minWidth: 0,
                      padding: '0.35rem 0.5rem',
                      borderRadius: '8px',
                      border: '1.5px solid #93c5fd',
                      backgroundColor: '#ffffff',
                      fontSize: '1.28rem',
                      fontWeight: 900,
                      fontFamily: 'monospace',
                      color: '#0f172a',
                      outline: 'none',
                      letterSpacing: '0.5px'
                    }}
                  />
                </div>
                <button
                  type="button"
                  disabled={isSearching}
                  onClick={handleLookupIp}
                  style={{
                    background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '10px',
                    padding: '0 0.95rem',
                    fontWeight: 900,
                    fontSize: '0.94rem',
                    cursor: isSearching ? 'wait' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    whiteSpace: 'nowrap'
                  }}
                >
                  <Search size={17} />
                  <span>{isSearching ? '...' : 'Enter ↵'}</span>
                </button>
              </div>
              <div style={{ marginTop: '0.38rem', fontSize: '0.7rem', fontWeight: 700, color: '#475569' }}>
                ஆண்டு (2026) + IP எண் உள்ளிட்டு Enter அழுத்தவும்.
              </div>
            </div>

            {/* (2) DISCHARGE TYPE — SINGLE KEY */}
            <div style={{ backgroundColor: '#ffffff', border: '1.5px solid #93c5fd', borderRadius: '12px', padding: '0.75rem 0.9rem', boxShadow: '0 3px 10px rgba(15, 45, 92, 0.06)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.5rem' }}>
                <span style={{ width: '22px', height: '22px', borderRadius: '50%', backgroundColor: '#1d4ed8', color: '#ffffff', fontWeight: 900, fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>2</span>
                <span style={{ fontWeight: 900, fontSize: '0.9rem', color: '#0f2d5c' }}>
                  டிஸ்சார்ஜ் வகை / Discharge Type <span style={{ fontSize: '0.78rem', color: '#475569' }}>(Single Key)</span>
                </span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.42rem' }}>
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
                        borderRadius: '9px',
                        padding: '0.4rem 0.25rem',
                        cursor: patient ? 'pointer' : 'not-allowed',
                        opacity: patient ? 1 : 0.6,
                        textAlign: 'center',
                        boxShadow: isSel ? `0 0 0 3px ${dt.border}44` : 'none',
                        transform: isSel ? 'scale(1.03)' : 'none',
                        transition: 'all 0.12s ease'
                      }}
                    >
                      <div style={{ fontSize: '1.25rem', fontWeight: 900, color: dt.text, lineHeight: 1.1 }}>{dt.key}</div>
                      <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#0f172a', marginTop: '2px' }}>{dt.en}</div>
                      <div style={{ fontSize: '0.64rem', fontWeight: 700, color: '#334155', lineHeight: 1.2 }}>({dt.ta})</div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* ALREADY DISCHARGED PATIENT DETAILS + EDIT OPTIONS CARD (OR NOT FOUND BANNER) */}
          {lookupError && lookupError.type !== 'ALREADY_DISCHARGED' && (
            <div style={{
              backgroundColor: '#fef2f2',
              border: '2px solid #ef4444',
              borderRadius: '12px',
              padding: '0.8rem 1rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.75rem'
            }}>
              <ShieldAlert size={28} color="#dc2626" />
              <div>
                <div style={{ fontSize: '1.02rem', fontWeight: 900, color: '#b91c1c' }}>{lookupError.title}</div>
                {lookupError.detail && (
                  <div style={{ fontSize: '0.86rem', fontWeight: 700, color: '#334155', marginTop: '2px' }}>{lookupError.detail}</div>
                )}
              </div>
            </div>
          )}

          {lookupError?.type === 'ALREADY_DISCHARGED' && (
            <div style={{ backgroundColor: '#ffffff', border: '1.5px solid #93c5fd', borderRadius: '12px', overflow: 'hidden', boxShadow: '0 4px 12px rgba(15, 45, 92, 0.08)' }}>
              {/* Header */}
              <div style={{ background: 'linear-gradient(90deg, #1d4ed8 0%, #2563eb 100%)', color: '#ffffff', padding: '0.52rem 1rem', fontWeight: 900, fontSize: '0.96rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                <span>👤 Patient Details / நோயாளி விவரங்கள்</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span style={{ backgroundColor: '#fee2e2', color: '#b91c1c', padding: '2px 10px', borderRadius: '999px', fontSize: '0.76rem', fontWeight: 900 }}>
                    Already Discharged / ஏற்கனவே டிஸ்சார்ஜ்
                  </span>
                  {lookupError.dischargeNumber && (
                    <span style={{ backgroundColor: '#fde047', color: '#b91c1c', padding: '2px 10px', borderRadius: '8px', fontSize: '0.85rem', fontWeight: 900, fontFamily: 'monospace' }}>
                      {lookupError.dischargeNumber}
                    </span>
                  )}
                </div>
              </div>

              {/* Patient Info + Big Yellow Ward */}
              <div style={{ padding: '0.85rem 1rem', display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 145px', gap: '0.85rem', alignItems: 'center' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '130px 1fr', rowGap: '0.3rem', fontSize: '0.86rem' }}>
                    <span style={{ color: '#475569', fontWeight: 700 }}>IP Number :</span>
                    <span style={{ fontWeight: 900, color: '#0f172a', fontFamily: 'monospace' }}>{lookupError.patientId}</span>

                    <span style={{ color: '#475569', fontWeight: 700 }}>Patient Name :</span>
                    <span style={{ fontWeight: 900, color: '#0f172a' }}>{lookupError.patientName || '—'}</span>

                    <span style={{ color: '#475569', fontWeight: 700 }}>Age / Sex :</span>
                    <span style={{ fontWeight: 800, color: '#0f172a' }}>
                      {lookupError.age ? `${lookupError.age} Years` : '—'} / {lookupError.gender || '—'}
                    </span>

                    <span style={{ color: '#475569', fontWeight: 700 }}>Case Type :</span>
                    <span style={{ fontWeight: 900, color: String(lookupError.caseType || '').toUpperCase() === 'MLC' ? '#dc2626' : '#15803d' }}>
                      {lookupError.caseType || 'NON MLC'}
                    </span>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '130px 1fr', rowGap: '0.3rem', fontSize: '0.86rem' }}>
                    <span style={{ color: '#475569', fontWeight: 700 }}>Father's Name :</span>
                    <span style={{ fontWeight: 800, color: '#0f172a' }}>—</span>

                    <span style={{ color: '#475569', fontWeight: 700 }}>Mother's Name :</span>
                    <span style={{ fontWeight: 800, color: '#0f172a' }}>{lookupError.motherName || '—'}</span>

                    <span style={{ color: '#475569', fontWeight: 700 }}>Relative :</span>
                    <span style={{ fontWeight: 800, color: '#0f172a' }}>{lookupError.motherName || '—'}</span>

                    <span style={{ color: '#475569', fontWeight: 700 }}>Address :</span>
                    <span style={{ fontWeight: 800, color: '#0f172a' }}>{lookupError.address || '—'}</span>
                  </div>

                  <div style={{ border: '2.5px solid #2563eb', borderRadius: '12px', overflow: 'hidden', textAlign: 'center', boxShadow: '0 4px 12px rgba(37, 99, 235, 0.2)' }}>
                    <div style={{ backgroundColor: '#1d4ed8', color: '#ffffff', padding: '0.28rem 0.5rem', fontSize: '0.82rem', fontWeight: 900 }}>
                      Ward / வார்டு
                    </div>
                    <div style={{ backgroundColor: '#fde047', color: '#0f2d5c', padding: '0.6rem 0.4rem', fontSize: '2rem', fontWeight: 900, lineHeight: 1.1 }}>
                      {lookupError.dischargeWard || '—'}
                    </div>
                  </div>
                </div>

                {/* RED-BORDERED EDIT OPTIONS BOX */}
                <div style={{
                  border: '1.5px solid #fca5a5',
                  backgroundColor: '#fffafa',
                  borderRadius: '12px',
                  padding: '0.8rem 1rem',
                  display: 'grid',
                  gridTemplateColumns: '150px 215px 1fr',
                  gap: '0.85rem',
                  alignItems: 'center'
                }}>
                  <div>
                    <div style={{ fontSize: '1.02rem', fontWeight: 900, color: '#b91c1c' }}>Edit Options</div>
                    <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#b91c1c' }}>(Select to Update)</div>
                  </div>

                  {/* Checkboxes column */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.35rem 0.6rem', borderRadius: '8px', border: '1px solid #bfdbfe', backgroundColor: '#eff6ff', cursor: 'pointer', fontWeight: 800, fontSize: '0.84rem', color: '#0f172a' }}>
                      <input type="checkbox" checked={editDateChecked} onChange={(e) => { setEditDateChecked(e.target.checked); setEditDischargedMsg(''); }} style={{ width: '17px', height: '17px', accentColor: '#16a34a' }} />
                      <span>Edit Discharge Date</span>
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.35rem 0.6rem', borderRadius: '8px', border: '1px solid #bfdbfe', backgroundColor: '#eff6ff', cursor: 'pointer', fontWeight: 800, fontSize: '0.84rem', color: '#0f172a' }}>
                      <input type="checkbox" checked={editMlcChecked} onChange={(e) => { setEditMlcChecked(e.target.checked); setEditDischargedMsg(''); }} style={{ width: '17px', height: '17px', accentColor: '#16a34a' }} />
                      <span>Change MLC Status</span>
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.35rem 0.6rem', borderRadius: '8px', border: '1px solid #bfdbfe', backgroundColor: '#eff6ff', cursor: 'pointer', fontWeight: 800, fontSize: '0.84rem', color: '#0f172a' }}>
                      <input type="checkbox" checked={editWardChecked} onChange={(e) => { setEditWardChecked(e.target.checked); setEditDischargedMsg(''); }} style={{ width: '17px', height: '17px', accentColor: '#16a34a' }} />
                      <span>Change Ward Name</span>
                    </label>
                  </div>

                  {/* Inputs column */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                    <div>
                      <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0f172a', marginBottom: '2px' }}>
                        New Discharge Date <span style={{ color: '#dc2626' }}>*</span>
                      </div>
                      <input
                        type="date"
                        disabled={!editDateChecked}
                        value={editNewDateIso}
                        onChange={(e) => setEditNewDateIso(e.target.value)}
                        style={{ padding: '0.28rem 0.55rem', borderRadius: '7px', border: editDateChecked ? '1.5px solid #2563eb' : '1px solid #cbd5e1', backgroundColor: editDateChecked ? '#ffffff' : '#e2e8f0', fontWeight: 800, fontSize: '0.88rem' }}
                      />
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', padding: '0.2rem 0' }}>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', cursor: editMlcChecked ? 'pointer' : 'not-allowed', fontWeight: 800, fontSize: '0.88rem', opacity: editMlcChecked ? 1 : 0.6 }}>
                        <input type="radio" name="editMlcRadio" disabled={!editMlcChecked} checked={editMlcValue === 'MLC'} onChange={() => setEditMlcValue('MLC')} style={{ accentColor: '#2563eb' }} />
                        <span>MLC</span>
                      </label>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', cursor: editMlcChecked ? 'pointer' : 'not-allowed', fontWeight: 800, fontSize: '0.88rem', opacity: editMlcChecked ? 1 : 0.6 }}>
                        <input type="radio" name="editMlcRadio" disabled={!editMlcChecked} checked={editMlcValue !== 'MLC'} onChange={() => setEditMlcValue('NON MLC')} style={{ accentColor: '#2563eb' }} />
                        <span>Non-MLC</span>
                      </label>
                    </div>

                    <div>
                      <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0f172a', marginBottom: '2px' }}>
                        New Ward <span style={{ color: '#dc2626' }}>*</span>
                      </div>
                      <select
                        disabled={!editWardChecked}
                        value={editWardValue}
                        onChange={(e) => setEditWardValue(e.target.value)}
                        style={{ padding: '0.3rem 0.6rem', borderRadius: '7px', border: editWardChecked ? '1.5px solid #2563eb' : '1px solid #cbd5e1', backgroundColor: editWardChecked ? '#ffffff' : '#e2e8f0', fontWeight: 800, fontSize: '0.88rem', minWidth: '185px' }}
                      >
                        {STANDARD_WARD_LIST.map((w) => (
                          <option key={w} value={w}>{w}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {/* Update & Cancel Buttons */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
                  <button
                    type="button"
                    disabled={isUpdatingDischarged || (!editDateChecked && !editMlcChecked && !editWardChecked)}
                    onClick={handleUpdateDischarged}
                    style={{
                      background: (editDateChecked || editMlcChecked || editWardChecked) ? 'linear-gradient(135deg, #22c55e 0%, #15803d 100%)' : '#94a3b8',
                      color: '#ffffff',
                      border: 'none',
                      borderRadius: '10px',
                      padding: '0.52rem 1.8rem',
                      fontWeight: 900,
                      fontSize: '0.95rem',
                      cursor: (editDateChecked || editMlcChecked || editWardChecked) && !isUpdatingDischarged ? 'pointer' : 'not-allowed',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.45rem',
                      boxShadow: (editDateChecked || editMlcChecked || editWardChecked) ? '0 4px 12px rgba(22, 163, 74, 0.35)' : 'none'
                    }}
                  >
                    <Save size={17} />
                    <span>{isUpdatingDischarged ? 'Updating...' : 'Update / புதுப்பிக்க'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleClearCurrent}
                    style={{
                      backgroundColor: '#f8fafc',
                      color: '#0f172a',
                      border: '1.5px solid #cbd5e1',
                      borderRadius: '10px',
                      padding: '0.52rem 1.5rem',
                      fontWeight: 800,
                      fontSize: '0.92rem',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.35rem'
                    }}
                  >
                    <X size={16} />
                    <span>Cancel / ரத்து</span>
                  </button>

                  {editDischargedMsg && !editDischargedMsg.startsWith('✓') && (
                    <span style={{ color: '#dc2626', fontWeight: 800, fontSize: '0.85rem' }}>{editDischargedMsg}</span>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* PATIENT DETAILS CARD (Hidden when Already Discharged card is shown) */}
          {lookupError?.type !== 'ALREADY_DISCHARGED' && (
          <div style={{ backgroundColor: '#ffffff', border: '1.5px solid #93c5fd', borderRadius: '12px', overflow: 'hidden', boxShadow: '0 4px 12px rgba(15, 45, 92, 0.08)' }}>
            <div style={{ background: 'linear-gradient(90deg, #1d4ed8 0%, #2563eb 100%)', color: '#ffffff', padding: '0.52rem 1rem', fontWeight: 900, fontSize: '0.96rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span>👤 நோயாளி விவரங்கள் / Patient Details</span>
              {patient?.tableSource === 'TEMPORARY_ACTIVE' && (
                <span style={{ backgroundColor: '#fde047', color: '#92400e', padding: '2px 10px', borderRadius: '999px', fontSize: '0.75rem', fontWeight: 900 }}>
                  Temporary Active → Auto-Promote on Save
                </span>
              )}
            </div>

            {!patient ? (
              <div style={{ padding: '1.6rem 1rem', textAlign: 'center', color: '#64748b', fontWeight: 700, fontSize: '0.92rem' }}>
                IP எண் உள்ளிட்டு Enter அழுத்தவும் — நோயாளர் விவரங்கள் திரையில் தோன்றும்.
              </div>
            ) : (
              <div style={{ padding: '0.85rem 1rem', display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 145px', gap: '0.85rem', alignItems: 'center' }}>
                  {/* Col 1 */}
                  <div style={{ display: 'grid', gridTemplateColumns: '155px 1fr', rowGap: '0.32rem', fontSize: '0.85rem' }}>
                    <span style={{ color: '#475569', fontWeight: 700 }}>IP எண் / IP No :</span>
                    <span style={{ fontWeight: 900, color: '#0f172a', fontFamily: 'monospace', fontSize: '0.96rem' }}>{patient.patientId || patient.ipNumber}</span>

                    <span style={{ color: '#475569', fontWeight: 700 }}>நோயாளி பெயர் / Name :</span>
                    <span style={{ fontWeight: 900, color: '#0f172a' }}>{patient.patientName || '—'}</span>

                    <span style={{ color: '#475569', fontWeight: 700 }}>வயது / பாலினம் / Age / Sex :</span>
                    <span style={{ fontWeight: 800, color: '#0f172a' }}>
                      {patient.age ? `${patient.age} Years` : '—'} / {patient.gender || '—'}
                    </span>

                    <span style={{ color: '#475569', fontWeight: 700 }}>வகை / Case Type :</span>
                    <span style={{ fontWeight: 900, color: String(patient.caseType || '').toUpperCase() === 'MLC' ? '#dc2626' : '#15803d' }}>
                      {patient.caseType || 'NON MLC'}
                    </span>

                    <span style={{ color: '#475569', fontWeight: 700 }}>அனுமதி தேதி / Adm Date :</span>
                    <span style={{ fontWeight: 800, color: '#0f172a' }}>{patient.admissionDate || '—'}</span>
                  </div>

                  {/* Col 2 */}
                  <div style={{ display: 'grid', gridTemplateColumns: '155px 1fr', rowGap: '0.32rem', fontSize: '0.85rem' }}>
                    <span style={{ color: '#475569', fontWeight: 700 }}>தந்தை பெயர் / Father's Name :</span>
                    <span style={{ fontWeight: 800, color: '#0f172a' }}>{patient.fatherName || '—'}</span>

                    <span style={{ color: '#475569', fontWeight: 700 }}>தாய் பெயர் / Mother's Name :</span>
                    <span style={{ fontWeight: 800, color: '#0f172a' }}>{patient.motherName || '—'}</span>

                    <span style={{ color: '#475569', fontWeight: 700 }}>உறவினர் பெயர் / Relative :</span>
                    <span style={{ fontWeight: 800, color: '#0f172a' }}>{patient.relativeName || patient.motherName || '—'}</span>

                    <span style={{ color: '#475569', fontWeight: 700 }}>முகவரி / Address :</span>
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
                      வார்டு / WARD
                    </div>
                    <div style={{ backgroundColor: '#fde047', color: '#0f2d5c', padding: '0.65rem 0.4rem', fontSize: '2.1rem', fontWeight: 900, lineHeight: 1.1 }}>
                      {patient.wardName || '—'}
                    </div>
                  </div>
                </div>

                {/* SELECTED DISCHARGE TYPE + SAVE & CLEAR */}
                <div style={{
                  borderTop: '1.5px solid #e2e8f0',
                  paddingTop: '0.7rem',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.75rem'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '0.82rem', fontWeight: 800, color: '#334155' }}>
                      தேர்ந்தெடுக்கப்பட்ட டிஸ்சார்ஜ் வகை / Selected Discharge Type :
                    </span>
                    {selectedTypeObj ? (
                      <span style={{ backgroundColor: '#dcfce7', color: '#15803d', border: '1.5px solid #22c55e', borderRadius: '8px', padding: '0.3rem 0.72rem', fontWeight: 900, fontSize: '0.86rem' }}>
                        {selectedTypeObj.key} - {selectedTypeObj.en} ({selectedTypeObj.ta}) ✓
                      </span>
                    ) : (
                      <span style={{ backgroundColor: '#f1f5f9', color: '#64748b', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '0.3rem 0.72rem', fontWeight: 800, fontSize: '0.84rem' }}>
                        Press N / D / R / A
                      </span>
                    )}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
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
                        padding: '0.52rem 1.2rem',
                        fontWeight: 900,
                        fontSize: '0.94rem',
                        cursor: selectedTypeObj && !isSaving ? 'pointer' : 'not-allowed',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.42rem',
                        boxShadow: selectedTypeObj ? '0 4px 12px rgba(22, 163, 74, 0.35)' : 'none'
                      }}
                    >
                      <Save size={18} />
                      <span>{isSaving ? 'சேமிக்கிறது... / Saving...' : 'சேமி (Enter) / Save (Enter)'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleClearCurrent}
                      style={{
                        backgroundColor: '#f1f5f9',
                        color: '#334155',
                        border: '1.5px solid #cbd5e1',
                        borderRadius: '10px',
                        padding: '0.52rem 0.85rem',
                        fontWeight: 800,
                        fontSize: '0.86rem',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.32rem'
                      }}
                    >
                      <X size={16} />
                      <span>அழி / Clear</span>
                    </button>
                  </div>
                </div>

                {saveError && (
                  <div style={{ color: '#dc2626', fontWeight: 800, fontSize: '0.86rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <AlertTriangle size={16} /> <span>{saveError}</span>
                  </div>
                )}

                {/* EDIT OPTIONS BOX FOR ACTIVE PATIENT */}
                <div style={{
                  border: '1.5px solid #fca5a5',
                  backgroundColor: '#fffafa',
                  borderRadius: '12px',
                  padding: '0.75rem 0.95rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.65rem'
                }}>
                  <div style={{
                    display: 'grid',
                    gridTemplateColumns: '145px 210px 1fr',
                    gap: '0.8rem',
                    alignItems: 'center'
                  }}>
                    <div>
                      <div style={{ fontSize: '0.98rem', fontWeight: 900, color: '#b91c1c' }}>Edit Options</div>
                      <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#b91c1c' }}>(Select to Update)</div>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.32rem 0.55rem', borderRadius: '8px', border: '1px solid #bfdbfe', backgroundColor: '#eff6ff', cursor: 'pointer', fontWeight: 800, fontSize: '0.82rem', color: '#0f172a' }}>
                        <input type="checkbox" checked={editDateChecked} onChange={(e) => { setEditDateChecked(e.target.checked); setEditDischargedMsg(''); }} style={{ width: '16px', height: '16px', accentColor: '#16a34a' }} />
                        <span>Edit Discharge Date</span>
                      </label>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.32rem 0.55rem', borderRadius: '8px', border: '1px solid #bfdbfe', backgroundColor: '#eff6ff', cursor: 'pointer', fontWeight: 800, fontSize: '0.82rem', color: '#0f172a' }}>
                        <input type="checkbox" checked={editMlcChecked} onChange={(e) => { setEditMlcChecked(e.target.checked); setEditDischargedMsg(''); }} style={{ width: '16px', height: '16px', accentColor: '#16a34a' }} />
                        <span>Change MLC Status</span>
                      </label>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.32rem 0.55rem', borderRadius: '8px', border: '1px solid #bfdbfe', backgroundColor: '#eff6ff', cursor: 'pointer', fontWeight: 800, fontSize: '0.82rem', color: '#0f172a' }}>
                        <input type="checkbox" checked={editWardChecked} onChange={(e) => { setEditWardChecked(e.target.checked); setEditDischargedMsg(''); }} style={{ width: '16px', height: '16px', accentColor: '#16a34a' }} />
                        <span>Change Ward Name</span>
                      </label>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                      <div>
                        <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#0f172a', marginBottom: '2px' }}>
                          New Discharge Date <span style={{ color: '#dc2626' }}>*</span>
                        </div>
                        <input
                          type="date"
                          disabled={!editDateChecked}
                          value={editNewDateIso}
                          onChange={(e) => setEditNewDateIso(e.target.value)}
                          style={{ padding: '0.26rem 0.5rem', borderRadius: '7px', border: editDateChecked ? '1.5px solid #2563eb' : '1px solid #cbd5e1', backgroundColor: editDateChecked ? '#ffffff' : '#e2e8f0', fontWeight: 800, fontSize: '0.86rem' }}
                        />
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', padding: '0.18rem 0' }}>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', cursor: editMlcChecked ? 'pointer' : 'not-allowed', fontWeight: 800, fontSize: '0.86rem', opacity: editMlcChecked ? 1 : 0.6 }}>
                          <input type="radio" name="activeEditMlcRadio" disabled={!editMlcChecked} checked={editMlcValue === 'MLC'} onChange={() => setEditMlcValue('MLC')} style={{ accentColor: '#2563eb' }} />
                          <span>MLC</span>
                        </label>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', cursor: editMlcChecked ? 'pointer' : 'not-allowed', fontWeight: 800, fontSize: '0.86rem', opacity: editMlcChecked ? 1 : 0.6 }}>
                          <input type="radio" name="activeEditMlcRadio" disabled={!editMlcChecked} checked={editMlcValue !== 'MLC'} onChange={() => setEditMlcValue('NON MLC')} style={{ accentColor: '#2563eb' }} />
                          <span>Non-MLC</span>
                        </label>
                      </div>

                      <div>
                        <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#0f172a', marginBottom: '2px' }}>
                          New Ward <span style={{ color: '#dc2626' }}>*</span>
                        </div>
                        <select
                          disabled={!editWardChecked}
                          value={editWardValue}
                          onChange={(e) => setEditWardValue(e.target.value)}
                          style={{ padding: '0.28rem 0.55rem', borderRadius: '7px', border: editWardChecked ? '1.5px solid #2563eb' : '1px solid #cbd5e1', backgroundColor: editWardChecked ? '#ffffff' : '#e2e8f0', fontWeight: 800, fontSize: '0.86rem', minWidth: '180px' }}
                        >
                          {STANDARD_WARD_LIST.map((w) => (
                            <option key={w} value={w}>{w}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>

                  {(editDateChecked || editMlcChecked || editWardChecked) && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                      <button
                        type="button"
                        disabled={isUpdatingDischarged}
                        onClick={handleUpdateActivePatient}
                        style={{
                          background: 'linear-gradient(135deg, #22c55e 0%, #15803d 100%)',
                          color: '#ffffff',
                          border: 'none',
                          borderRadius: '9px',
                          padding: '0.45rem 1.4rem',
                          fontWeight: 900,
                          fontSize: '0.9rem',
                          cursor: isUpdatingDischarged ? 'wait' : 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.4rem'
                        }}
                      >
                        <Save size={16} />
                        <span>{isUpdatingDischarged ? 'Updating...' : 'Update / புதுப்பிக்க'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditDateChecked(false);
                          setEditMlcChecked(false);
                          setEditWardChecked(false);
                          setEditDischargedMsg('');
                        }}
                        style={{
                          backgroundColor: '#ffffff',
                          color: '#0f172a',
                          border: '1.5px solid #cbd5e1',
                          borderRadius: '9px',
                          padding: '0.45rem 1.1rem',
                          fontWeight: 800,
                          fontSize: '0.88rem',
                          cursor: 'pointer'
                        }}
                      >
                        ✕ Cancel / ரத்து
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
          )}

          {/* DISCHARGE NUMBER SERIES REFERENCE TABLE */}
          <div style={{ backgroundColor: '#ffffff', border: '1.5px solid #93c5fd', borderRadius: '12px', overflow: 'hidden' }}>
            <div style={{ backgroundColor: '#0284c7', color: '#ffffff', padding: '0.45rem 0.9rem', fontWeight: 900, fontSize: '0.88rem' }}>
              டிஸ்சார்ஜ் எண் தொடர்கள் / Discharge Number Series
            </div>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
              <thead>
                <tr style={{ backgroundColor: '#eff6ff', color: '#0f2d5c' }}>
                  <th style={{ padding: '0.4rem 0.75rem', textAlign: 'left', borderBottom: '1px solid #bfdbfe' }}>வகை / Case Type</th>
                  <th style={{ padding: '0.4rem 0.75rem', textAlign: 'center', borderBottom: '1px solid #bfdbfe' }}>Prefix</th>
                  <th style={{ padding: '0.4rem 0.75rem', textAlign: 'left', borderBottom: '1px solid #bfdbfe' }}>எண் வடிவம் / Number Format</th>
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

        {/* RIGHT COLUMN: Workflow + Key Points */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          {/* Workflow */}
          <div style={{ backgroundColor: '#ffffff', border: '1.5px solid #93c5fd', borderRadius: '12px', overflow: 'hidden' }}>
            <div style={{ backgroundColor: '#1d4ed8', color: '#ffffff', padding: '0.5rem 0.85rem', fontWeight: 900, fontSize: '0.92rem' }}>
              ⇄ செயல்முறை / Workflow
            </div>
            <div style={{ padding: '0.75rem 0.85rem', display: 'flex', flexDirection: 'column', gap: '0.52rem', fontSize: '0.77rem', fontWeight: 700, color: '#0f172a' }}>
              {[
                ['1', 'IP எண்ணை உள்ளிட்டு Enter அழுத்தவும்.'],
                ['2', 'டிஸ்சார்ஜ் வகையை தேர்வு செய்யவும் (N / D / R / A).'],
                ['3', 'Save (Enter) அழுத்தி பதிவு செய்யவும்.'],
                ['4', 'வெற்றி செய்தி மற்றும் டிஸ்சார்ஜ் எண் காண்பிக்கப்படும்.'],
                ['5', 'Enter அழுத்தியதும் அடுத்த IP எண்ணை உள்ளிடலாம்.']
              ].map(([num, ta]) => (
                <div key={num} style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem' }}>
                  <span style={{ width: '20px', height: '20px', borderRadius: '50%', backgroundColor: '#1d4ed8', color: '#ffffff', fontWeight: 900, fontSize: '0.72rem', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{num}</span>
                  <div>{ta}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Key Points */}
          <div style={{ backgroundColor: '#ffffff', border: '1.5px solid #93c5fd', borderRadius: '12px', overflow: 'hidden' }}>
            <div style={{ backgroundColor: '#be123c', color: '#ffffff', padding: '0.5rem 0.85rem', fontWeight: 900, fontSize: '0.9rem' }}>
              🎯 முக்கிய குறிப்புகள் / Key Points
            </div>
            <div style={{ padding: '0.75rem 0.85rem', display: 'flex', flexDirection: 'column', gap: '0.48rem', fontSize: '0.76rem', fontWeight: 700, color: '#0f172a' }}>
              <div>✓ <strong>IP எண் இரண்டு பகுதிகள்</strong> (ஆண்டு + எண்) ஆனாலும், ஒரே வடிவில் (IP : {ipYear || '2026'} - 37874) தோன்றும்.</div>
              <div>✓ டிஸ்சார்ஜ் எண் மாற்றப்படாது.</div>
              <div>✓ <strong>N</strong> = Normal, <strong>D</strong> = Death, <strong>R</strong> = Refer, <strong>A</strong> = Abscondent.</div>
              <div>✓ <strong>தேதி மற்றும் நேரம்</strong> ஒருமுறை அமைத்தால் தொடர்ந்து பயன்படுத்தலாம்.</div>
              <div>✓ தொடர்ந்து பல நோயாளிகளுக்காக விரைவு பதிவு செய்யலாம்.</div>
            </div>
          </div>
        </div>
      </div>

      {/* UPDATE SUCCESS POPUP MODAL (Date / MLC / Non-MLC / Ward Updated Successfully) */}
      {updateSuccessModal && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 25500, padding: '1rem' }}>
          <div style={{
            position: 'relative',
            backgroundColor: '#ffffff',
            borderRadius: '16px',
            maxWidth: '380px',
            width: '100%',
            padding: '1.5rem 1.4rem',
            textAlign: 'center',
            border: '3px solid #22c55e',
            boxShadow: '0 20px 50px rgba(0, 0, 0, 0.3)'
          }}>
            <button
              type="button"
              onClick={() => setUpdateSuccessModal(null)}
              style={{ position: 'absolute', top: '10px', right: '12px', background: 'none', border: 'none', cursor: 'pointer', color: '#334155', fontSize: '1.1rem', fontWeight: 900 }}
            >
              ✕
            </button>
            <div style={{ width: '56px', height: '56px', margin: '0 auto 0.85rem auto', borderRadius: '50%', backgroundColor: '#16a34a', color: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <CheckCircle2 size={34} />
            </div>
            <div style={{ fontSize: '1.15rem', fontWeight: 900, color: '#0f172a', marginBottom: '1rem' }}>
              {updateSuccessModal}
            </div>
            <button
              type="button"
              onClick={() => setUpdateSuccessModal(null)}
              style={{
                minWidth: '140px',
                padding: '0.5rem 2rem',
                borderRadius: '10px',
                border: 'none',
                background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
                color: '#ffffff',
                fontSize: '1rem',
                fontWeight: 900,
                cursor: 'pointer'
              }}
            >
              OK
            </button>
          </div>
        </div>
      )}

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
            <div style={{ fontSize: '1.15rem', fontWeight: 900, color: '#15803d' }}>
              டிஸ்சார்ஜ் பதிவு வெற்றிகரமாக சேமிக்கப்பட்டது
            </div>
            <div style={{ fontSize: '1.25rem', fontWeight: 900, color: '#0f172a', marginBottom: '0.95rem' }}>
              Discharge Saved Successfully
            </div>

            <div style={{
              backgroundColor: '#fef08a',
              border: '3px solid #eab308',
              borderRadius: '12px',
              padding: '0.85rem 1rem',
              marginBottom: '1rem'
            }}>
              <div style={{ fontSize: '0.88rem', fontWeight: 800, color: '#0f172a' }}>
                டிஸ்சார்ஜ் எண் / Discharge No
              </div>
              <div style={{ fontSize: '2.45rem', fontWeight: 900, color: '#dc2626', fontFamily: 'monospace', letterSpacing: '1px', lineHeight: 1.15 }}>
                {successInfo.dischargeNumber}
              </div>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: '0.65rem', marginBottom: '0.85rem', fontSize: '0.94rem', fontWeight: 800, color: '#0f172a' }}>
              <span>IP : <strong>{successInfo.ipNumber}</strong></span>
              <span>|</span>
              <span>வகை : <strong style={{ color: '#1d4ed8' }}>{successInfo.dischargeType}</strong></span>
              <span>|</span>
              <span style={{ backgroundColor: '#fde047', color: '#0f2d5c', border: '2px solid #2563eb', borderRadius: '8px', padding: '0.18rem 0.65rem', fontSize: '1.08rem', fontWeight: 900 }}>
                வார்டு : {successInfo.wardName}
              </span>
            </div>

            <div style={{ fontSize: '0.86rem', fontWeight: 700, color: '#334155', marginBottom: '1.1rem' }}>
              Patient : <strong>{successInfo.patientName}</strong> &nbsp;|&nbsp; {successInfo.dateTime}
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
              ✓ Enter – அடுத்த IP / Enter – Next IP
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Calendar, Clock, Search, CheckCircle2, AlertTriangle, Save, X, Settings, ShieldAlert } from 'lucide-react';
import { STANDARD_WARD_LIST } from '../../pages/DischargeLoginPage';

const QUICK_DISCHARGE_TYPES = [
  { key: 'N', value: 'Normal Discharge', en: 'Normal', fullEn: 'Normal Discharge', bg: '#dcfce7', border: '#22c55e', text: '#15803d' },
  { key: 'D', value: 'Death', en: 'Death', fullEn: 'Death', bg: '#fee2e2', border: '#ef4444', text: '#b91c1c' },
  { key: 'R', value: 'Refer Higher Institution', en: 'Refer / Transfer', fullEn: 'Refer / Transfer', bg: '#fef3c7', border: '#f59e0b', text: '#b45309' },
  { key: 'A', value: 'Abscond', en: 'Abscondent', fullEn: 'Abscondent', bg: '#f3e8ff', border: '#a855f7', text: '#7e22ce' }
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
  // One-time Discharge Date, Time & Year setting (persists across consecutive patients)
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

  // Edit Options state (for both Active and Already Discharged patients)
  const [editDateChecked, setEditDateChecked] = useState(false);
  const [editNewDateIso, setEditNewDateIso] = useState('');
  const [editMlcChecked, setEditMlcChecked] = useState(false);
  const [editMlcValue, setEditMlcValue] = useState('NON MLC');
  const [editWardChecked, setEditWardChecked] = useState(false);
  const [editWardValue, setEditWardValue] = useState('');
  const [isUpdating, setIsUpdating] = useState(false);
  const [editErrorMsg, setEditErrorMsg] = useState('');
  const [updateSuccessModal, setUpdateSuccessModal] = useState(null);

  const ipInputRef = useRef(null);
  const saveBtnRef = useRef(null);
  const nextIpBtnRef = useRef(null);

  useEffect(() => {
    const t = setTimeout(() => {
      if (ipInputRef.current) ipInputRef.current.focus();
    }, 80);
    return () => clearTimeout(t);
  }, []);

  const handleNextPatient = useCallback(() => {
    setSuccessInfo(null);
    setPatient(null);
    setSelectedTypeObj(null);
    setLookupError(null);
    setSaveError('');
    setEditDateChecked(false);
    setEditMlcChecked(false);
    setEditWardChecked(false);
    setEditErrorMsg('');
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
    setEditDateChecked(false);
    setEditMlcChecked(false);
    setEditWardChecked(false);
    setEditErrorMsg('');
    setIpInput('');
    setTimeout(() => {
      if (ipInputRef.current) ipInputRef.current.focus();
    }, 40);
  }, []);

  // 4-Stage IP Lookup
  const handleLookupIp = useCallback(async () => {
    const cleanDigits = String(ipInput || '').replace(/\D/g, '');
    if (!cleanDigits) {
      setLookupError({ type: 'ERROR', title: 'Please enter IP Number' });
      return;
    }
    setIsSearching(true);
    setLookupError(null);
    setSaveError('');
    setEditErrorMsg('');
    setPatient(null);
    setSelectedTypeObj(null);

    try {
      const yearQuery = ipYear && /^\d{4}$/.test(ipYear) ? `?year=${encodeURIComponent(ipYear)}` : '';
      const res = await fetch(`${apiBaseUrl}/api/discharge/lookup/${encodeURIComponent(cleanDigits)}${yearQuery}`);
      const data = await res.json();

      if (data.status === 'ACTIVE' || data.status === 'TEMPORARY_ACTIVE') {
        const pData = { ...data.patient, tableSource: data.tableSource };
        setPatient(pData);
        setEditDateChecked(false);
        setEditNewDateIso(dischargeDateIso);
        setEditMlcChecked(false);
        setEditMlcValue(pData.caseType || 'NON MLC');
        setEditWardChecked(false);
        setEditWardValue(pData.wardName || STANDARD_WARD_LIST[0] || '');
        if (ipInputRef.current) ipInputRef.current.blur();
      } else if (data.status === 'ALREADY_DISCHARGED') {
        const curCase = data.caseType || 'NON MLC';
        const curWard = data.dischargeWard || STANDARD_WARD_LIST[0] || '';
        const curDate = data.dischargeDate || dischargeDateIso;
        setLookupError({
          type: 'ALREADY_DISCHARGED',
          title: 'Already Discharged',
          dischargeNumber: data.dischargeNumber,
          patientId: data.patientId || cleanDigits,
          patientName: data.patientName || '',
          age: data.age,
          gender: data.gender || '',
          motherName: data.motherName || '',
          address: data.address || '',
          dischargeWard: curWard,
          dischargeType: data.dischargeType || '',
          caseType: curCase,
          dischargeDate: curDate
        });
        setEditDateChecked(false);
        setEditNewDateIso(curDate);
        setEditMlcChecked(false);
        setEditMlcValue(curCase);
        setEditWardChecked(false);
        setEditWardValue(curWard);
      } else {
        setLookupError({
          type: 'NOT_FOUND',
          title: 'IP Number Not Found',
          detail: `IP: ${ipYear ? `${ipYear}-` : ''}${cleanDigits}`
        });
      }
    } catch (err) {
      setLookupError({
        type: 'ERROR',
        title: 'Search failed. Check server connection.',
        detail: err?.message || ''
      });
    } finally {
      setIsSearching(false);
    }
  }, [ipInput, ipYear, dischargeDateIso, apiBaseUrl]);

  const handleSelectType = useCallback((typeObj) => {
    if (!patient || isSaving) return;
    setSelectedTypeObj(typeObj);
    setSaveError('');
    setTimeout(() => {
      if (saveBtnRef.current) saveBtnRef.current.focus();
    }, 20);
  }, [patient, isSaving]);

  const handleSaveDischarge = useCallback(async () => {
    if (!patient || !selectedTypeObj || isSaving) return;
    if (!dischargeDateIso || !dischargeTime24) {
      setSaveError('Please set Discharge Date & Time first.');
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
          title: 'Already Discharged',
          dischargeNumber: data.dischargeNumber,
          patientId: patient.patientId,
          patientName: patient.patientName,
          dischargeWard: patient.wardName,
          caseType: patient.caseType || 'NON MLC',
          dischargeDate: dischargeDateIso
        });
        setPatient(null);
        setSelectedTypeObj(null);
        return;
      }

      if (!res.ok) {
        setSaveError(data?.error || 'Failed to save discharge.');
        return;
      }

      const generatedNo = data?.dischargeNumber || data?.dischargeId || `DIS-${data?.slNo || ''}`;
      setSuccessInfo({
        dischargeNumber: generatedNo,
        patientName: patient.patientName,
        ipNumber: patient.patientId || patient.ipNumber,
        wardName: patient.wardName,
        dischargeType: selectedTypeObj.en,
        dateTime: `${formatIsoToSlash(dischargeDateIso)} ${dischargeTime24}`
      });

      if (onDischargeSaved) onDischargeSaved();
    } catch (err) {
      setSaveError(err?.message || 'Network error while saving.');
    } finally {
      setIsSaving(false);
    }
  }, [patient, selectedTypeObj, isSaving, dischargeDateIso, dischargeTime24, apiBaseUrl, currentUser, onDischargeSaved]);

  // Unified Update handler for Edit Options (both Active and Already Discharged)
  const handleUpdateRecord = useCallback(async () => {
    const isDischargedMode = lookupError?.type === 'ALREADY_DISCHARGED';
    if ((!patient && !isDischargedMode) || isUpdating) return;
    if (!editDateChecked && !editMlcChecked && !editWardChecked) return;
    if (editDateChecked && !editNewDateIso) {
      setEditErrorMsg('Please select New Discharge Date.');
      return;
    }

    setIsUpdating(true);
    setEditErrorMsg('');
    try {
      if (isDischargedMode) {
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
          setEditErrorMsg(data?.error || 'Update failed.');
          return;
        }
        setLookupError((prev) => prev ? ({
          ...prev,
          dischargeWard: data.dischargeWard ?? prev.dischargeWard,
          caseType: data.caseType ?? prev.caseType,
          dischargeDate: data.dischargeDate ?? prev.dischargeDate
        }) : prev);
      } else if (patient) {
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
            setEditErrorMsg(data?.error || 'Update failed.');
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
      }

      const msgs = [];
      if (editDateChecked) msgs.push('Date Updated Successfully');
      if (editMlcChecked) msgs.push(editMlcValue === 'MLC' ? 'MLC Updated Successfully' : 'Non-MLC Updated Successfully');
      if (editWardChecked) msgs.push('Ward Updated Successfully');

      setEditDateChecked(false);
      setEditMlcChecked(false);
      setEditWardChecked(false);
      setUpdateSuccessModal(msgs.join(' • ') || 'Updated Successfully');
      if (onDischargeSaved) onDischargeSaved();
    } catch (err) {
      setEditErrorMsg(err?.message || 'Network error.');
    } finally {
      setIsUpdating(false);
    }
  }, [patient, lookupError, isUpdating, editDateChecked, editNewDateIso, editMlcChecked, editMlcValue, editWardChecked, editWardValue, apiBaseUrl, onDischargeSaved]);

  useEffect(() => {
    if (successInfo) {
      const t = setTimeout(() => {
        if (nextIpBtnRef.current) nextIpBtnRef.current.focus();
      }, 40);
      return () => clearTimeout(t);
    }
  }, [successInfo]);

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
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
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
  }, [updateSuccessModal, successInfo, patient, isSaving, handleSelectType, handleNextPatient]);

  const activeRecord = lookupError?.type === 'ALREADY_DISCHARGED' ? lookupError : patient;
  const isDischargedRecord = lookupError?.type === 'ALREADY_DISCHARGED';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', width: '100%' }}>
      {/* TOP BAR: One-Time Discharge Date & Time Setting */}
      <div style={{
        backgroundColor: '#ffffff',
        border: '1.5px solid #93c5fd',
        borderRadius: '12px',
        padding: '0.7rem 1rem',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '0.75rem',
        boxShadow: '0 3px 10px rgba(15, 45, 92, 0.06)'
      }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <Calendar size={22} color="#1d4ed8" />
            <div>
              <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#0f2d5c' }}>Discharge Date</div>
              {isEditingSettings ? (
                <input
                  type="date"
                  value={dischargeDateIso}
                  onChange={(e) => setDischargeDateIso(e.target.value)}
                  style={{ padding: '0.28rem 0.55rem', borderRadius: '7px', border: '2px solid #2563eb', fontWeight: 800, fontSize: '0.94rem' }}
                />
              ) : (
                <div style={{ padding: '0.28rem 0.85rem', borderRadius: '7px', border: '1.5px solid #cbd5e1', backgroundColor: '#f8fafc', fontWeight: 900, fontSize: '1rem', color: '#0f172a' }}>
                  {formatIsoToSlash(dischargeDateIso)}
                </div>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <Clock size={22} color="#1d4ed8" />
            <div>
              <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#0f2d5c' }}>
                Discharge Time <span style={{ color: '#dc2626' }}>*</span>
              </div>
              {isEditingSettings ? (
                <input
                  type="time"
                  value={dischargeTime24}
                  onChange={(e) => setDischargeTime24(e.target.value)}
                  style={{ padding: '0.28rem 0.55rem', borderRadius: '7px', border: '2px solid #2563eb', fontWeight: 800, fontSize: '0.94rem' }}
                />
              ) : (
                <div style={{ padding: '0.28rem 0.85rem', borderRadius: '7px', border: '1.5px solid #cbd5e1', backgroundColor: '#f8fafc', fontWeight: 900, fontSize: '1rem', color: '#0f172a' }}>
                  {dischargeTime24}
                </div>
              )}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.75rem' }}>
          <div style={{ backgroundColor: '#f0fdf4', border: '1.5px solid #86efac', borderRadius: '10px', padding: '0.42rem 0.9rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <CheckCircle2 size={20} color="#16a34a" />
            <div>
              <div style={{ fontSize: '0.75rem', fontWeight: 800, color: '#166534' }}>Current Setting</div>
              <div style={{ fontSize: '0.86rem', fontWeight: 900, color: '#b91c1c' }}>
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
              padding: '0.55rem 1rem',
              fontWeight: 800,
              fontSize: '0.86rem',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.45rem',
              boxShadow: '0 3px 10px rgba(21, 128, 61, 0.25)'
            }}
          >
            <Settings size={17} />
            <span>{isEditingSettings ? 'Save Date / Time' : 'Change Date / Time'}</span>
          </button>
        </div>
      </div>

      {/* ROW 1: (1) IP Number * | (2) Discharge Type (Single Key) */}
      <div style={{ display: 'grid', gridTemplateColumns: '1.05fr 1.25fr', gap: '0.85rem' }}>
        {/* (1) IP NUMBER */}
        <div style={{ backgroundColor: '#ffffff', border: '1.5px solid #93c5fd', borderRadius: '12px', padding: '0.75rem 0.95rem', boxShadow: '0 3px 10px rgba(15, 45, 92, 0.06)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.5rem' }}>
            <span style={{ width: '24px', height: '24px', borderRadius: '50%', backgroundColor: '#1d4ed8', color: '#ffffff', fontWeight: 900, fontSize: '0.82rem', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>1</span>
            <span style={{ fontWeight: 900, fontSize: '0.96rem', color: '#0f2d5c' }}>
              IP Number <span style={{ color: '#dc2626' }}>*</span>
            </span>
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'stretch' }}>
            <div style={{
              flex: 1,
              minWidth: 0,
              display: 'flex',
              alignItems: 'center',
              gap: '0.4rem',
              padding: '0.28rem 0.55rem',
              borderRadius: '10px',
              border: '1.5px solid #93c5fd',
              backgroundColor: '#ffffff'
            }}>
              <span style={{ fontWeight: 900, fontSize: '1.15rem', color: '#0f172a', whiteSpace: 'nowrap', userSelect: 'none' }}>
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
                  width: '70px',
                  padding: '0.32rem 0.35rem',
                  borderRadius: '7px',
                  border: '1.5px solid #eab308',
                  backgroundColor: '#fef9c3',
                  fontSize: '1.22rem',
                  fontWeight: 900,
                  fontFamily: 'monospace',
                  color: '#1d4ed8',
                  textAlign: 'center',
                  outline: 'none'
                }}
              />
              <span style={{ fontWeight: 900, fontSize: '1.35rem', color: '#64748b', userSelect: 'none' }}>-</span>
              <input
                ref={ipInputRef}
                type="text"
                aria-label="IP Number"
                inputMode="numeric"
                value={ipInput}
                onChange={(e) => {
                  const digitsOnly = e.target.value.replace(/\D/g, '');
                  setIpInput(digitsOnly);
                  if (lookupError && lookupError.type !== 'ALREADY_DISCHARGED') setLookupError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleLookupIp();
                  }
                }}
                placeholder="37370"
                style={{
                  flex: 1,
                  minWidth: 0,
                  padding: '0.32rem 0.5rem',
                  borderRadius: '7px',
                  border: '1.5px solid #cbd5e1',
                  backgroundColor: '#ffffff',
                  fontSize: '1.22rem',
                  fontWeight: 900,
                  fontFamily: 'monospace',
                  color: '#0f172a',
                  outline: 'none'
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
                padding: '0 1rem',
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
        </div>

        {/* (2) DISCHARGE TYPE — SINGLE KEY */}
        <div style={{ backgroundColor: '#ffffff', border: '1.5px solid #93c5fd', borderRadius: '12px', padding: '0.75rem 0.95rem', boxShadow: '0 3px 10px rgba(15, 45, 92, 0.06)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.5rem' }}>
            <span style={{ width: '24px', height: '24px', borderRadius: '50%', backgroundColor: '#1d4ed8', color: '#ffffff', fontWeight: 900, fontSize: '0.82rem', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>2</span>
            <span style={{ fontWeight: 900, fontSize: '0.96rem', color: '#0f2d5c' }}>
              Discharge Type (Single Key)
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
                    padding: '0.42rem 0.3rem',
                    cursor: patient ? 'pointer' : 'not-allowed',
                    opacity: patient ? 1 : 0.72,
                    textAlign: 'center',
                    boxShadow: isSel ? `0 0 0 3px ${dt.border}44` : 'none',
                    transform: isSel ? 'scale(1.03)' : 'none',
                    transition: 'all 0.12s ease'
                  }}
                >
                  <div style={{ fontSize: '1.35rem', fontWeight: 900, color: dt.text, lineHeight: 1.05 }}>{dt.key}</div>
                  <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0f172a', marginTop: '2px' }}>{dt.en}</div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* NOT FOUND / ERROR BANNER */}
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
          <ShieldAlert size={26} color="#dc2626" />
          <div>
            <div style={{ fontSize: '1rem', fontWeight: 900, color: '#b91c1c' }}>{lookupError.title}</div>
            {lookupError.detail && (
              <div style={{ fontSize: '0.85rem', fontWeight: 700, color: '#334155' }}>{lookupError.detail}</div>
            )}
          </div>
        </div>
      )}

      {/* PATIENT DETAILS + EDIT OPTIONS CARD (Full Width — Matches Image 2) */}
      <div style={{ backgroundColor: '#ffffff', border: '1.5px solid #93c5fd', borderRadius: '12px', overflow: 'hidden', boxShadow: '0 4px 12px rgba(15, 45, 92, 0.08)' }}>
        <div style={{ background: 'linear-gradient(90deg, #1d4ed8 0%, #2563eb 100%)', color: '#ffffff', padding: '0.52rem 1rem', fontWeight: 900, fontSize: '0.98rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
          <span>👤 Patient Details</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            {patient?.tableSource === 'TEMPORARY_ACTIVE' && (
              <span style={{ backgroundColor: '#fde047', color: '#92400e', padding: '2px 10px', borderRadius: '999px', fontSize: '0.75rem', fontWeight: 900 }}>
                Temporary Active → Auto-Promote on Save
              </span>
            )}
            {isDischargedRecord && (
              <>
                <span style={{ backgroundColor: '#fee2e2', color: '#b91c1c', padding: '2px 10px', borderRadius: '999px', fontSize: '0.75rem', fontWeight: 900 }}>
                  Already Discharged
                </span>
                {lookupError.dischargeNumber && (
                  <span style={{ backgroundColor: '#fde047', color: '#b91c1c', padding: '2px 10px', borderRadius: '8px', fontSize: '0.85rem', fontWeight: 900, fontFamily: 'monospace' }}>
                    {lookupError.dischargeNumber}
                  </span>
                )}
              </>
            )}
          </div>
        </div>

        <div style={{ padding: '0.9rem 1.05rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          {/* ALREADY DISCHARGED PROMINENT ALERT CARD */}
          {isDischargedRecord ? (
            <div style={{
              background: 'linear-gradient(180deg, #fef08a 0%, #fef9c3 65%, #fef08a 100%)',
              border: '3px solid #ef4444',
              borderRadius: '14px',
              padding: '1rem 1.25rem',
              textAlign: 'center',
              boxShadow: '0 6px 18px rgba(239, 68, 68, 0.18)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.75rem', marginBottom: '0.75rem' }}>
                <span style={{ fontSize: '2.1rem', lineHeight: 1 }}>🏥</span>
                <span style={{ fontSize: '1.85rem', fontWeight: 900, color: '#b91c1c', letterSpacing: '0.3px' }}>
                  Already Discharged
                </span>
              </div>

              <div style={{
                backgroundColor: '#f8fafc',
                border: '1.5px solid #93c5fd',
                borderRadius: '10px',
                padding: '0.75rem 1rem',
                maxWidth: '640px',
                margin: '0 auto 0.75rem auto',
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '0.85rem',
                textAlign: 'left',
                fontSize: '0.92rem'
              }}>
                <div style={{ display: 'grid', gridTemplateColumns: '125px 1fr', rowGap: '0.3rem' }}>
                  <span style={{ color: '#334155', fontWeight: 800 }}>IP Number :</span>
                  <span style={{ color: '#1d4ed8', fontWeight: 900, fontFamily: 'monospace' }}>{lookupError.patientId}</span>

                  <span style={{ color: '#334155', fontWeight: 800 }}>Discharge No :</span>
                  <span style={{ color: '#dc2626', fontWeight: 900, fontFamily: 'monospace' }}>{lookupError.dischargeNumber || '—'}</span>

                  <span style={{ color: '#334155', fontWeight: 800 }}>Discharge Date :</span>
                  <span style={{ color: '#1d4ed8', fontWeight: 900 }}>{formatIsoToSlash(lookupError.dischargeDate) || '—'}</span>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '115px 1fr', rowGap: '0.3rem' }}>
                  <span style={{ color: '#334155', fontWeight: 800 }}>Patient Name :</span>
                  <span style={{ color: '#0f172a', fontWeight: 900 }}>{lookupError.patientName || '—'}</span>

                  <span style={{ color: '#334155', fontWeight: 800 }}>Age / Sex :</span>
                  <span style={{ color: '#0f172a', fontWeight: 800 }}>
                    {lookupError.age ? `${lookupError.age} Years` : '—'} / {lookupError.gender || '—'}
                  </span>

                  <span style={{ color: '#334155', fontWeight: 800 }}>Ward :</span>
                  <span style={{ color: '#1d4ed8', fontWeight: 900 }}>{lookupError.dischargeWard || '—'}</span>

                  <span style={{ color: '#334155', fontWeight: 800 }}>MLC Status :</span>
                  <span style={{ color: String(lookupError.caseType || '').toUpperCase() === 'MLC' ? '#dc2626' : '#15803d', fontWeight: 900 }}>
                    {lookupError.caseType || 'Non-MLC'}
                  </span>
                </div>
              </div>

              <div style={{
                backgroundColor: '#fce7f3',
                border: '1px solid #f472b6',
                borderRadius: '8px',
                padding: '0.4rem 1rem',
                maxWidth: '520px',
                margin: '0 auto 0.85rem auto',
                fontSize: '0.98rem',
                fontWeight: 900,
                color: '#1e3a8a'
              }}>
                This patient is already discharged.
              </div>

              <button
                type="button"
                onClick={handleClearCurrent}
                style={{
                  minWidth: '190px',
                  padding: '0.52rem 2rem',
                  borderRadius: '10px',
                  border: 'none',
                  background: 'linear-gradient(135deg, #22c55e 0%, #15803d 100%)',
                  color: '#ffffff',
                  fontSize: '1.1rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                  boxShadow: '0 4px 12px rgba(22, 163, 74, 0.35)'
                }}
              >
                ✓ OK
              </button>
            </div>
          ) : (
          /* Patient Fields + Big Yellow Ward */
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 150px', gap: '1rem', alignItems: 'center' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', rowGap: '0.32rem', fontSize: '0.88rem' }}>
              <span style={{ color: '#475569', fontWeight: 700 }}>IP Number :</span>
              <span style={{ fontWeight: 900, color: '#0f172a', fontFamily: 'monospace' }}>{activeRecord ? (activeRecord.patientId || activeRecord.ipNumber) : '—'}</span>

              <span style={{ color: '#475569', fontWeight: 700 }}>Patient Name :</span>
              <span style={{ fontWeight: 900, color: '#0f172a' }}>{activeRecord?.patientName || '—'}</span>

              <span style={{ color: '#475569', fontWeight: 700 }}>Age / Sex :</span>
              <span style={{ fontWeight: 800, color: '#0f172a' }}>
                {activeRecord ? `${activeRecord.age ? `${activeRecord.age} Years` : '—'} / ${activeRecord.gender || '—'}` : '—'}
              </span>

              <span style={{ color: '#475569', fontWeight: 700 }}>Case Type :</span>
              <span style={{ fontWeight: 900, color: String(activeRecord?.caseType || '').toUpperCase() === 'MLC' ? '#dc2626' : '#15803d' }}>
                {activeRecord?.caseType || '—'}
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', rowGap: '0.32rem', fontSize: '0.88rem' }}>
              <span style={{ color: '#475569', fontWeight: 700 }}>Father's Name :</span>
              <span style={{ fontWeight: 800, color: '#0f172a' }}>{activeRecord?.fatherName || '—'}</span>

              <span style={{ color: '#475569', fontWeight: 700 }}>Mother's Name :</span>
              <span style={{ fontWeight: 800, color: '#0f172a' }}>{activeRecord?.motherName || '—'}</span>

              <span style={{ color: '#475569', fontWeight: 700 }}>Relative :</span>
              <span style={{ fontWeight: 800, color: '#0f172a' }}>{activeRecord?.relativeName || activeRecord?.motherName || '—'}</span>

              <span style={{ color: '#475569', fontWeight: 700 }}>Address :</span>
              <span style={{ fontWeight: 800, color: '#0f172a' }}>{activeRecord?.address || '—'}</span>
            </div>

            <div style={{ border: '2px solid #2563eb', borderRadius: '12px', overflow: 'hidden', textAlign: 'center', boxShadow: '0 4px 12px rgba(37, 99, 235, 0.18)' }}>
              <div style={{ backgroundColor: '#1d4ed8', color: '#ffffff', padding: '0.28rem 0.5rem', fontSize: '0.85rem', fontWeight: 900 }}>
                Ward
              </div>
              <div style={{ backgroundColor: '#fde047', color: '#0f172a', padding: '0.65rem 0.4rem', fontSize: '2.1rem', fontWeight: 900, lineHeight: 1.1 }}>
                {activeRecord?.wardName || '—'}
              </div>
            </div>
          </div>
          )}

          {/* ACTIVE PATIENT DISCHARGE SAVE BAR (when N/D/R/A selected) */}
          {patient && (
            <div style={{
              borderTop: '1px solid #e2e8f0',
              paddingTop: '0.65rem',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.75rem'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.84rem', fontWeight: 800, color: '#334155' }}>Selected Discharge Type :</span>
                {selectedTypeObj ? (
                  <span style={{ backgroundColor: '#dcfce7', color: '#15803d', border: '1.5px solid #22c55e', borderRadius: '8px', padding: '0.28rem 0.75rem', fontWeight: 900, fontSize: '0.88rem' }}>
                    {selectedTypeObj.key} - {selectedTypeObj.fullEn} ✓
                  </span>
                ) : (
                  <span style={{ backgroundColor: '#f1f5f9', color: '#64748b', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '0.28rem 0.75rem', fontWeight: 800, fontSize: '0.84rem' }}>
                    Press N / D / R / A
                  </span>
                )}
              </div>

              <button
                ref={saveBtnRef}
                type="button"
                disabled={!selectedTypeObj || isSaving}
                onClick={handleSaveDischarge}
                style={{
                  background: selectedTypeObj ? 'linear-gradient(135deg, #22c55e 0%, #15803d 100%)' : '#94a3b8',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '10px',
                  padding: '0.5rem 1.35rem',
                  fontWeight: 900,
                  fontSize: '0.94rem',
                  cursor: selectedTypeObj && !isSaving ? 'pointer' : 'not-allowed',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  boxShadow: selectedTypeObj ? '0 4px 12px rgba(22, 163, 74, 0.35)' : 'none'
                }}
              >
                <Save size={17} />
                <span>{isSaving ? 'Saving...' : 'Save Discharge (Enter)'}</span>
              </button>
            </div>
          )}

          {saveError && (
            <div style={{ color: '#dc2626', fontWeight: 800, fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <AlertTriangle size={16} /> <span>{saveError}</span>
            </div>
          )}

          {/* RED-BORDERED EDIT OPTIONS BOX (Always Visible inside Patient Details) */}
          <div style={{
            border: '1.5px solid #fca5a5',
            backgroundColor: '#fffafa',
            borderRadius: '12px',
            padding: '0.8rem 1rem',
            display: 'grid',
            gridTemplateColumns: '155px 220px 1fr',
            gap: '0.9rem',
            alignItems: 'center',
            opacity: activeRecord ? 1 : 0.72
          }}>
            <div>
              <div style={{ fontSize: '1.05rem', fontWeight: 900, color: '#b91c1c' }}>Edit Options</div>
              <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#b91c1c' }}>(Select to Update)</div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.35rem 0.6rem', borderRadius: '8px', border: '1px solid #bfdbfe', backgroundColor: '#eff6ff', cursor: activeRecord ? 'pointer' : 'not-allowed', fontWeight: 800, fontSize: '0.85rem', color: '#0f172a' }}>
                <input type="checkbox" disabled={!activeRecord} checked={editDateChecked} onChange={(e) => { setEditDateChecked(e.target.checked); setEditErrorMsg(''); }} style={{ width: '17px', height: '17px', accentColor: '#16a34a' }} />
                <span>Edit Discharge Date</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.35rem 0.6rem', borderRadius: '8px', border: '1px solid #bfdbfe', backgroundColor: '#eff6ff', cursor: activeRecord ? 'pointer' : 'not-allowed', fontWeight: 800, fontSize: '0.85rem', color: '#0f172a' }}>
                <input type="checkbox" disabled={!activeRecord} checked={editMlcChecked} onChange={(e) => { setEditMlcChecked(e.target.checked); setEditErrorMsg(''); }} style={{ width: '17px', height: '17px', accentColor: '#16a34a' }} />
                <span>Change MLC Status</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.35rem 0.6rem', borderRadius: '8px', border: '1px solid #bfdbfe', backgroundColor: '#eff6ff', cursor: activeRecord ? 'pointer' : 'not-allowed', fontWeight: 800, fontSize: '0.85rem', color: '#0f172a' }}>
                <input type="checkbox" disabled={!activeRecord} checked={editWardChecked} onChange={(e) => { setEditWardChecked(e.target.checked); setEditErrorMsg(''); }} style={{ width: '17px', height: '17px', accentColor: '#16a34a' }} />
                <span>Change Ward Name</span>
              </label>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
              <div>
                <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0f172a', marginBottom: '2px' }}>
                  New Discharge Date <span style={{ color: '#dc2626' }}>*</span>
                </div>
                <input
                  type="date"
                  disabled={!activeRecord || !editDateChecked}
                  value={editNewDateIso || dischargeDateIso}
                  onChange={(e) => setEditNewDateIso(e.target.value)}
                  style={{ padding: '0.28rem 0.55rem', borderRadius: '7px', border: editDateChecked ? '1.5px solid #2563eb' : '1px solid #cbd5e1', backgroundColor: (activeRecord && editDateChecked) ? '#ffffff' : '#f1f5f9', fontWeight: 800, fontSize: '0.88rem' }}
                />
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '1.1rem', padding: '0.22rem 0.5rem', borderRadius: '7px', backgroundColor: '#fef9c3', border: '1px solid #fde047', width: 'fit-content' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', cursor: (activeRecord && editMlcChecked) ? 'pointer' : 'not-allowed', fontWeight: 800, fontSize: '0.88rem', opacity: (activeRecord && editMlcChecked) ? 1 : 0.65 }}>
                  <input type="radio" name="editMlcRadio" disabled={!activeRecord || !editMlcChecked} checked={editMlcValue === 'MLC'} onChange={() => setEditMlcValue('MLC')} style={{ accentColor: '#2563eb' }} />
                  <span>MLC</span>
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', cursor: (activeRecord && editMlcChecked) ? 'pointer' : 'not-allowed', fontWeight: 800, fontSize: '0.88rem', opacity: (activeRecord && editMlcChecked) ? 1 : 0.65 }}>
                  <input type="radio" name="editMlcRadio" disabled={!activeRecord || !editMlcChecked} checked={editMlcValue !== 'MLC'} onChange={() => setEditMlcValue('NON MLC')} style={{ accentColor: '#2563eb' }} />
                  <span>Non-MLC</span>
                </label>
              </div>

              <div>
                <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0f172a', marginBottom: '2px' }}>
                  New Ward <span style={{ color: '#dc2626' }}>*</span>
                </div>
                <select
                  disabled={!activeRecord || !editWardChecked}
                  value={editWardValue}
                  onChange={(e) => setEditWardValue(e.target.value)}
                  style={{ padding: '0.3rem 0.6rem', borderRadius: '7px', border: editWardChecked ? '1.5px solid #2563eb' : '1px solid #cbd5e1', backgroundColor: (activeRecord && editWardChecked) ? '#ffffff' : '#f1f5f9', fontWeight: 800, fontSize: '0.88rem', minWidth: '195px' }}
                >
                  {STANDARD_WARD_LIST.map((w) => (
                    <option key={w} value={w}>{w}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* UPDATE & CANCEL BUTTONS */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.9rem' }}>
            <button
              type="button"
              disabled={!activeRecord || isUpdating || (!editDateChecked && !editMlcChecked && !editWardChecked)}
              onClick={handleUpdateRecord}
              style={{
                background: (activeRecord && (editDateChecked || editMlcChecked || editWardChecked))
                  ? 'linear-gradient(135deg, #22c55e 0%, #15803d 100%)'
                  : '#94a3b8',
                color: '#ffffff',
                border: 'none',
                borderRadius: '10px',
                padding: '0.52rem 2rem',
                fontWeight: 900,
                fontSize: '0.96rem',
                cursor: (activeRecord && (editDateChecked || editMlcChecked || editWardChecked) && !isUpdating) ? 'pointer' : 'not-allowed',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.45rem',
                boxShadow: (activeRecord && (editDateChecked || editMlcChecked || editWardChecked)) ? '0 4px 12px rgba(22, 163, 74, 0.35)' : 'none'
              }}
            >
              <Save size={17} />
              <span>{isUpdating ? 'Updating...' : 'Update'}</span>
            </button>

            <button
              type="button"
              onClick={handleClearCurrent}
              style={{
                backgroundColor: '#f8fafc',
                color: '#0f172a',
                border: '1.5px solid #cbd5e1',
                borderRadius: '10px',
                padding: '0.52rem 1.7rem',
                fontWeight: 800,
                fontSize: '0.94rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem'
              }}
            >
              <X size={16} />
              <span>Cancel</span>
            </button>

            {editErrorMsg && (
              <span style={{ color: '#dc2626', fontWeight: 800, fontSize: '0.86rem' }}>{editErrorMsg}</span>
            )}
          </div>
        </div>
      </div>

      {/* UPDATE SUCCESS POPUP MODAL */}
      {updateSuccessModal && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 25500, padding: '1rem' }}>
          <div style={{
            position: 'relative',
            backgroundColor: '#ffffff',
            borderRadius: '16px',
            maxWidth: '370px',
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

      {/* CENTER-SCREEN DISCHARGE SAVED SUCCESS MODAL */}
      {successInfo && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 25000, padding: '1rem' }}>
          <div style={{
            backgroundColor: '#ffffff',
            borderRadius: '18px',
            maxWidth: '500px',
            width: '100%',
            padding: '1.75rem',
            textAlign: 'center',
            border: '4px solid #16a34a',
            boxShadow: '0 25px 60px rgba(0, 0, 0, 0.38)'
          }}>
            <div style={{ fontSize: '1.3rem', fontWeight: 900, color: '#15803d', marginBottom: '0.95rem' }}>
              Discharge Saved Successfully
            </div>

            <div style={{
              backgroundColor: '#fef08a',
              border: '3px solid #eab308',
              borderRadius: '12px',
              padding: '0.85rem 1rem',
              marginBottom: '1rem'
            }}>
              <div style={{ fontSize: '0.86rem', fontWeight: 800, color: '#0f172a' }}>Discharge No</div>
              <div style={{ fontSize: '2.4rem', fontWeight: 900, color: '#dc2626', fontFamily: 'monospace', letterSpacing: '1px', lineHeight: 1.15 }}>
                {successInfo.dischargeNumber}
              </div>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: '0.65rem', marginBottom: '0.85rem', fontSize: '0.94rem', fontWeight: 800, color: '#0f172a' }}>
              <span>IP : <strong>{successInfo.ipNumber}</strong></span>
              <span>|</span>
              <span>Type : <strong style={{ color: '#1d4ed8' }}>{successInfo.dischargeType}</strong></span>
              <span>|</span>
              <span style={{ backgroundColor: '#fde047', color: '#0f2d5c', border: '2px solid #2563eb', borderRadius: '8px', padding: '0.18rem 0.65rem', fontSize: '1.08rem', fontWeight: 900 }}>
                Ward : {successInfo.wardName}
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
              ✓ Enter – Next IP
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

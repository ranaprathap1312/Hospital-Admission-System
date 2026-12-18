import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Calendar, Clock, Search, CheckCircle2, AlertTriangle, Save, X, ShieldAlert, Edit3 } from 'lucide-react';
import { STANDARD_WARD_LIST } from '../../pages/DischargeLoginPage';

const QUICK_DISCHARGE_TYPES = [
  { key: 'N', value: 'Normal Discharge', en: 'Normal', fullEn: 'Normal Discharge', msgLabel: 'NORMAL (N)', bg: '#dcfce7', border: '#22c55e', text: '#15803d' },
  { key: 'D', value: 'Death', en: 'Death', fullEn: 'Death', msgLabel: 'DEATH (D)', bg: '#fee2e2', border: '#ef4444', text: '#b91c1c' },
  { key: 'R', value: 'Refer Higher Institution', en: 'Refer / Transfer', fullEn: 'Refer / Transfer', msgLabel: 'REFER / TRANSFER (R)', bg: '#fef3c7', border: '#f59e0b', text: '#b45309' },
  { key: 'A', value: 'Abscond', en: 'Abscondent', fullEn: 'Abscondent', msgLabel: 'ABSCONDENT (A)', bg: '#f3e8ff', border: '#a855f7', text: '#7e22ce' }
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

function getDestTable(patient, dischargeTypeVal, overrideCaseType) {
  if (dischargeTypeVal === 'Death') return 'death_discharge';
  const ct = String(overrideCaseType || patient?.caseType || '').toUpperCase();
  if (ct === 'MLC') return 'mlc_discharge';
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
  // One-time Discharge Date & Time (persists across all subsequent entries until manually changed)
  const [dischargeDateIso, setDischargeDateIso] = useState(() => getTodayIso());
  const [dischargeTime24, setDischargeTime24] = useState(() => getCurrentTime24());
  const [ipYear, setIpYear] = useState(() => String(new Date().getFullYear()));

  // IP Number & 4-stage lookup state
  const [ipInput, setIpInput] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [patient, setPatient] = useState(null);
  const [lookupError, setLookupError] = useState(null);

  // Per-patient Discharge Type & MLC status (never carried forward from previous patient!)
  const [selectedTypeObj, setSelectedTypeObj] = useState(null);
  const [selectedMlcStatus, setSelectedMlcStatus] = useState(null); // 'MLC' | 'NON MLC' | null
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  // Keyboard stage: 'IP' | 'TYPE' | 'MLC' | 'SAVE'
  const [kbdStage, setKbdStage] = useState('IP');

  // Central 8cm x 4cm Confirmation Message Box state (only dismisses on ENTER / OK)
  // stage: 'TYPE_CONFIRM' | 'MLC_CONFIRM' | 'DISCHARGE_SUCCESS' | 'NEXT_READY' | 'UPDATE_SUCCESS'
  const [centerModal, setCenterModal] = useState(null);
  const [alreadyDischargedModal, setAlreadyDischargedModal] = useState(false);

  // Edit Options state (for Already Discharged or Active adjustments)
  const [editDateChecked, setEditDateChecked] = useState(false);
  const [editNewDateIso, setEditNewDateIso] = useState('');
  const [editMlcChecked, setEditMlcChecked] = useState(false);
  const [editWardChecked, setEditWardChecked] = useState(false);
  const [editWardValue, setEditWardValue] = useState('');
  const [editTypeChecked, setEditTypeChecked] = useState(false);
  const [editTargetTypeObj, setEditTargetTypeObj] = useState(null);
  const [transferPreview, setTransferPreview] = useState(null);
  const [isUpdating, setIsUpdating] = useState(false);
  const [editErrorMsg, setEditErrorMsg] = useState('');

  const ipInputRef = useRef(null);
  const typeSectionRef = useRef(null);
  const mlcSectionRef = useRef(null);
  const saveBtnRef = useRef(null);
  const alreadyDisNoBtnRef = useRef(null);

  // Focus IP Number input on mount
  useEffect(() => {
    const t = setTimeout(() => {
      if (ipInputRef.current) ipInputRef.current.focus();
    }, 80);
    return () => clearTimeout(t);
  }, []);

  const resetForNextPatient = useCallback(() => {
    setAlreadyDischargedModal(false);
    setPatient(null);
    setSelectedTypeObj(null);
    setSelectedMlcStatus(null);
    setLookupError(null);
    setSaveError('');
    setEditDateChecked(false);
    setEditMlcChecked(false);
    setEditWardChecked(false);
    setEditTypeChecked(false);
    setEditTargetTypeObj(null);
    setTransferPreview(null);
    setEditErrorMsg('');
    setIpInput('');
    setKbdStage('IP');
    setTimeout(() => {
      if (ipInputRef.current) {
        ipInputRef.current.focus();
        ipInputRef.current.select();
      }
    }, 30);
  }, []);

  // Step 2 & 3: IP Number -> ENTER -> 4-Stage Lookup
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
    setSelectedMlcStatus(null);

    try {
      const yearQuery = ipYear && /^\d{4}$/.test(ipYear) ? `?year=${encodeURIComponent(ipYear)}` : '';
      const res = await fetch(`${apiBaseUrl}/api/discharge/lookup/${encodeURIComponent(cleanDigits)}${yearQuery}`);
      const data = await res.json();

      if (data.status === 'ACTIVE' || data.status === 'TEMPORARY_ACTIVE') {
        const pData = { ...data.patient, tableSource: data.tableSource };
        setPatient(pData);
        setSelectedTypeObj(null); // never carry forward
        setSelectedMlcStatus(String(pData.caseType || '').toUpperCase() === 'MLC' ? 'MLC' : 'NON MLC');
        setEditDateChecked(false);
        setEditNewDateIso(dischargeDateIso);
        setEditMlcChecked(false);
        setEditWardChecked(false);
        setEditWardValue(pData.wardName || STANDARD_WARD_LIST[0] || '');
        setKbdStage('TYPE');
        if (ipInputRef.current) ipInputRef.current.blur();
        setTimeout(() => {
          if (typeSectionRef.current) typeSectionRef.current.focus();
        }, 30);
      } else if (data.status === 'ALREADY_DISCHARGED') {
        const curCase = String(data.caseType || '').toUpperCase() === 'MLC' ? 'MLC' : 'NON MLC';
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
        setSelectedMlcStatus(curCase);
        setEditDateChecked(false);
        setEditNewDateIso(curDate);
        setEditMlcChecked(false);
        setEditWardChecked(false);
        setEditWardValue(curWard);
        setEditTypeChecked(false);
        setEditTargetTypeObj(null);
        setTransferPreview(null);
        setKbdStage('IP');
        setAlreadyDischargedModal(true);
        if (ipInputRef.current) ipInputRef.current.blur();
        setTimeout(() => {
          if (alreadyDisNoBtnRef.current) alreadyDisNoBtnRef.current.focus();
        }, 30);
      } else {
        setLookupError({
          type: 'NOT_FOUND',
          title: 'IP Number Not Found',
          detail: `IP: ${ipYear ? `${ipYear}-` : ''}${cleanDigits}`
        });
        setKbdStage('IP');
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

  // Step 4 & 5: Single-Key Discharge Type Selection -> Show 8x4cm Confirmation Box #1
  const handleSelectType = useCallback((typeObj) => {
    if (!patient || isSaving) return;
    setSelectedTypeObj(typeObj);
    setSaveError('');
    setCenterModal({
      stage: 'TYPE_CONFIRM',
      title: `DISCHARGE TYPE: ${typeObj.msgLabel}`,
      subtitle: typeObj.fullEn,
      bg: '#eff6ff',
      border: '#2563eb',
      textColor: '#1e3a8a'
    });
  }, [patient, isSaving]);

  // Step 6 & 7: Confirm MLC / Non-MLC -> Show 8x4cm Confirmation Box #2
  const handleConfirmMlc = useCallback((statusVal) => {
    if (!patient || isSaving) return;
    const norm = statusVal === 'MLC' ? 'MLC' : 'NON MLC';
    setSelectedMlcStatus(norm);
    setCenterModal({
      stage: 'MLC_CONFIRM',
      title: `MLC STATUS: ${norm === 'MLC' ? 'MLC' : 'NON-MLC'}`,
      subtitle: `Patient: ${patient.patientName || patient.patientId}`,
      bg: norm === 'MLC' ? '#fef2f2' : '#f0fdf4',
      border: norm === 'MLC' ? '#dc2626' : '#16a34a',
      textColor: norm === 'MLC' ? '#b91c1c' : '#15803d'
    });
  }, [patient, isSaving]);

  // Step 8 & 9: Execute Save Discharge -> Show 8x4cm Confirmation Box #3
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
    const effectiveCaseType = selectedMlcStatus || patient.caseType || 'NON MLC';
    const destTable = getDestTable(patient, selectedTypeObj.value, effectiveCaseType);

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
          caseType: effectiveCaseType,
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
          caseType: effectiveCaseType,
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
      setCenterModal({
        stage: 'DISCHARGE_SUCCESS',
        title: `PATIENT ID DISCHARGED SUCCESSFULLY`,
        dischargeNumber: generatedNo,
        patientId: patient.patientId || patient.ipNumber,
        patientName: patient.patientName,
        wardName: patient.wardName,
        dischargeType: selectedTypeObj.en,
        dateTime: `${formatIsoToSlash(dischargeDateIso)} ${dischargeTime24}`,
        bg: '#f0fdf4',
        border: '#16a34a',
        textColor: '#15803d'
      });

      if (onDischargeSaved) onDischargeSaved();
    } catch (err) {
      setSaveError(err?.message || 'Network error while saving.');
    } finally {
      setIsSaving(false);
    }
  }, [patient, selectedTypeObj, selectedMlcStatus, isSaving, dischargeDateIso, dischargeTime24, apiBaseUrl, currentUser, onDischargeSaved]);

  // Preview Discharge Type Transfer (for Already Discharged patient)
  const handleSelectEditTransferType = useCallback(async (typeObj) => {
    if (!lookupError || lookupError.type !== 'ALREADY_DISCHARGED') return;
    setEditTargetTypeObj(typeObj);
    setEditErrorMsg('');
    try {
      const res = await fetch(
        `${apiBaseUrl}/api/discharge/preview-transfer?patientId=${encodeURIComponent(lookupError.patientId)}&newDischargeType=${encodeURIComponent(typeObj.value)}`
      );
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setTransferPreview(data);
      } else {
        setEditErrorMsg(data?.error || 'Could not preview transfer.');
      }
    } catch (err) {
      setEditErrorMsg(err?.message || 'Preview error.');
    }
  }, [lookupError, apiBaseUrl]);

  // Update button handler (Edit Options: Date / MLC / Ward / Discharge Type Transfer)
  const handleUpdateRecord = useCallback(async () => {
    const isDischargedMode = lookupError?.type === 'ALREADY_DISCHARGED';
    if ((!patient && !isDischargedMode) || isUpdating) return;
    if (!editDateChecked && !editMlcChecked && !editWardChecked && !editTypeChecked) return;
    if (editDateChecked && !editNewDateIso) {
      setEditErrorMsg('Please select New Discharge Date.');
      return;
    }
    if (editTypeChecked && !editTargetTypeObj) {
      setEditErrorMsg('Please select New Discharge Type (N / D / R / A).');
      return;
    }

    setIsUpdating(true);
    setEditErrorMsg('');
    const mlcChoice = selectedMlcStatus || 'NON MLC';
    const updatedBy = currentUser?.officerName || localStorage.getItem('username') || localStorage.getItem('dischargeUser') || 'Discharge Officer';

    try {
      let transferResult = null;
      if (isDischargedMode) {
        if (editDateChecked || editMlcChecked || editWardChecked) {
          const res = await fetch(`${apiBaseUrl}/api/discharge/update-discharged`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              patientId: lookupError.patientId,
              caseType: editMlcChecked ? mlcChoice : '',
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
        }

        if (editTypeChecked && editTargetTypeObj) {
          const tRes = await fetch(`${apiBaseUrl}/api/discharge/transfer-type`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              patientId: lookupError.patientId,
              newDischargeType: editTargetTypeObj.value,
              updatedBy
            })
          });
          const tData = await tRes.json().catch(() => ({}));
          if (!tRes.ok) {
            setEditErrorMsg(tData?.error || 'Transfer failed.');
            return;
          }
          transferResult = tData;
          setLookupError((prev) => prev ? ({
            ...prev,
            dischargeNumber: tData.newDischargeNumber,
            dischargeType: tData.newDischargeType
          }) : prev);
        }
      } else if (patient) {
        if (editMlcChecked || editWardChecked) {
          const res = await fetch(`${apiBaseUrl}/api/discharge/update-active`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              patientId: patient.patientId || patient.ipNumber,
              caseType: editMlcChecked ? mlcChoice : '',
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
      if (transferResult) {
        msgs.push('DISCHARGE TYPE CHANGED SUCCESSFULLY');
      } else {
        if (editDateChecked) msgs.push('DATE UPDATED SUCCESSFULLY');
        if (editMlcChecked) msgs.push(mlcChoice === 'MLC' ? 'MLC UPDATED SUCCESSFULLY' : 'NON-MLC UPDATED SUCCESSFULLY');
        if (editWardChecked) msgs.push('WARD UPDATED SUCCESSFULLY');
      }

      setEditDateChecked(false);
      setEditMlcChecked(false);
      setEditWardChecked(false);
      setEditTypeChecked(false);
      setEditTargetTypeObj(null);
      setTransferPreview(null);

      setCenterModal({
        stage: 'UPDATE_SUCCESS',
        title: msgs.join(' • ') || 'UPDATED SUCCESSFULLY',
        subtitle: transferResult
          ? `${transferResult.oldDischargeNumber} → ${transferResult.newDischargeNumber}`
          : undefined,
        bg: '#f0fdf4',
        border: '#16a34a',
        textColor: '#15803d'
      });
      if (onDischargeSaved) onDischargeSaved();
    } catch (err) {
      setEditErrorMsg(err?.message || 'Network error.');
    } finally {
      setIsUpdating(false);
    }
  }, [patient, lookupError, isUpdating, editDateChecked, editNewDateIso, editMlcChecked, selectedMlcStatus, editWardChecked, editWardValue, editTypeChecked, editTargetTypeObj, currentUser, apiBaseUrl, onDischargeSaved]);

  // Dismiss Central 8cm x 4cm Modal on ENTER (advances keyboard stage!)
  const handleDismissCenterModal = useCallback(() => {
    if (!centerModal) return;
    const st = centerModal.stage;
    if (st === 'TYPE_CONFIRM') {
      setCenterModal(null);
      setKbdStage('MLC');
      setTimeout(() => {
        if (mlcSectionRef.current) mlcSectionRef.current.focus();
      }, 25);
    } else if (st === 'MLC_CONFIRM') {
      setCenterModal(null);
      setKbdStage('SAVE');
      setTimeout(() => {
        if (saveBtnRef.current) saveBtnRef.current.focus();
      }, 25);
    } else if (st === 'DISCHARGE_SUCCESS') {
      // Step 10: Show NEXT IP NUMBER - READY box
      setCenterModal({
        stage: 'NEXT_READY',
        title: 'NEXT IP NUMBER – READY',
        subtitle: 'Press ENTER to enter next patient IP Number',
        bg: '#fef9c3',
        border: '#eab308',
        textColor: '#0f2d5c'
      });
    } else if (st === 'NEXT_READY') {
      setCenterModal(null);
      resetForNextPatient();
    } else {
      setCenterModal(null);
    }
  }, [centerModal, resetForNextPatient]);

  // Global Keyboard Handler for the 10-step ENTER-driven workflow
  useEffect(() => {
    const onKeyDown = (e) => {
      // 0. If Already Discharged YES/NO modal is open, ENTER activates NO (Continue to Next IP) by default
      if (alreadyDischargedModal) {
        if (e.key === 'Enter' || e.key === 'Escape') {
          e.preventDefault();
          resetForNextPatient();
        }
        return;
      }

      // 1. If a central 8cm x 4cm confirmation box is open, ONLY ENTER dismisses/advances it
      if (centerModal) {
        if (e.key === 'Enter') {
          e.preventDefault();
          handleDismissCenterModal();
        }
        return;
      }

      const tag = (e.target?.tagName || '').toLowerCase();
      const isDateOrTimeInput = tag === 'input' && (e.target.type === 'date' || e.target.type === 'time');
      if (isDateOrTimeInput) return;

      // 2. When patient is loaded & in TYPE stage: N / D / R / A selects Discharge Type
      if (patient && kbdStage === 'TYPE') {
        const k = e.key.toUpperCase();
        const match = QUICK_DISCHARGE_TYPES.find((t) => t.key === k);
        if (match) {
          e.preventDefault();
          handleSelectType(match);
          return;
        }
        if (e.key === 'Enter' && selectedTypeObj) {
          e.preventDefault();
          handleSelectType(selectedTypeObj);
          return;
        }
      }

      // 3. When in MLC stage: M -> MLC, N/O -> NON MLC, Left/Right arrows toggle, ENTER confirms MLC status
      if (patient && kbdStage === 'MLC') {
        const k = e.key.toUpperCase();
        if (k === 'M') {
          e.preventDefault();
          setSelectedMlcStatus('MLC');
          return;
        }
        if (k === 'O' || k === 'N' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          setSelectedMlcStatus((prev) => (prev === 'MLC' ? 'NON MLC' : 'MLC'));
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          handleConfirmMlc(selectedMlcStatus || 'NON MLC');
          return;
        }
      }

      // 4. When in SAVE stage: ENTER executes Save Discharge!
      if (patient && kbdStage === 'SAVE' && e.key === 'Enter') {
        e.preventDefault();
        handleSaveDischarge();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [alreadyDischargedModal, resetForNextPatient, centerModal, handleDismissCenterModal, patient, kbdStage, selectedTypeObj, selectedMlcStatus, handleSelectType, handleConfirmMlc, handleSaveDischarge]);

  const activeRecord = lookupError?.type === 'ALREADY_DISCHARGED' ? lookupError : patient;
  const isDischargedRecord = lookupError?.type === 'ALREADY_DISCHARGED';
  const displayedMlc = selectedMlcStatus || activeRecord?.caseType || '';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', width: '100%', flex: 1, justifyContent: 'space-between' }}>
      {/* TOP BAR: One-Time Discharge Date & Time (Compact, No Extra Buttons) */}
      <div style={{
        backgroundColor: '#ffffff',
        border: '1.5px solid #93c5fd',
        borderRadius: '10px',
        padding: '0.5rem 0.9rem',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '1rem'
      }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '1.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Calendar size={22} color="#1d4ed8" />
            <div>
              <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0f2d5c' }}>
                Discharge Date <span style={{ color: '#dc2626' }}>*</span>
              </div>
              <input
                type="date"
                value={dischargeDateIso}
                onChange={(e) => setDischargeDateIso(e.target.value)}
                style={{
                  padding: '0.28rem 0.65rem',
                  borderRadius: '7px',
                  border: '1.5px solid #93c5fd',
                  backgroundColor: '#f8fafc',
                  fontWeight: 900,
                  fontSize: '1.05rem',
                  color: '#0f172a'
                }}
              />
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Clock size={22} color="#1d4ed8" />
            <div>
              <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0f2d5c' }}>
                Discharge Time <span style={{ color: '#dc2626' }}>*</span>
              </div>
              <input
                type="time"
                value={dischargeTime24}
                onChange={(e) => setDischargeTime24(e.target.value)}
                style={{
                  padding: '0.28rem 0.65rem',
                  borderRadius: '7px',
                  border: '1.5px solid #93c5fd',
                  backgroundColor: '#f8fafc',
                  fontWeight: 900,
                  fontSize: '1.05rem',
                  color: '#0f172a'
                }}
              />
            </div>
          </div>
        </div>

        <div style={{ fontSize: '0.84rem', fontWeight: 800, color: '#15803d', backgroundColor: '#f0fdf4', border: '1px solid #86efac', borderRadius: '8px', padding: '0.35rem 0.75rem' }}>
          Keyboard Flow: IP → Enter → N/D/R/A → Enter → MLC/Non-MLC → Enter → Save
        </div>
      </div>

      {/* ROW 1: (1) IP Number * | (2) Discharge Type (Single Key) */}
      <div style={{ display: 'grid', gridTemplateColumns: '1.05fr 1.25fr', gap: '0.65rem' }}>
        {/* (1) IP NUMBER */}
        <div style={{
          backgroundColor: '#ffffff',
          border: kbdStage === 'IP' ? '2.5px solid #2563eb' : '1.5px solid #93c5fd',
          borderRadius: '10px',
          padding: '0.55rem 0.85rem'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.4rem' }}>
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
              padding: '0.25rem 0.55rem',
              borderRadius: '9px',
              border: '2px solid #dc2626',
              backgroundColor: '#ffffff'
            }}>
              <span style={{ fontWeight: 900, fontSize: '1.15rem', color: '#0f172a', whiteSpace: 'nowrap', userSelect: 'none' }}>IP :</span>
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
                  width: '72px',
                  padding: '0.32rem 0.35rem',
                  borderRadius: '7px',
                  border: '1.5px solid #eab308',
                  backgroundColor: '#fef9c3',
                  fontSize: '1.25rem',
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
                placeholder="Enter IP..."
                style={{
                  flex: 1,
                  minWidth: 0,
                  padding: '0.32rem 0.5rem',
                  borderRadius: '7px',
                  border: '1.5px solid #cbd5e1',
                  backgroundColor: '#ffffff',
                  fontSize: '1.25rem',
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
                borderRadius: '9px',
                padding: '0 1.1rem',
                fontWeight: 900,
                fontSize: '0.96rem',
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
        <div
          ref={typeSectionRef}
          tabIndex={-1}
          style={{
            backgroundColor: '#ffffff',
            border: kbdStage === 'TYPE' ? '2.5px solid #16a34a' : '1.5px solid #93c5fd',
            borderRadius: '10px',
            padding: '0.55rem 0.85rem',
            outline: 'none'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.4rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <span style={{ width: '24px', height: '24px', borderRadius: '50%', backgroundColor: '#1d4ed8', color: '#ffffff', fontWeight: 900, fontSize: '0.82rem', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>2</span>
              <span style={{ fontWeight: 900, fontSize: '0.96rem', color: '#0f2d5c' }}>
                Discharge Type (Single Key)
              </span>
            </div>
            {selectedTypeObj && (
              <span style={{ backgroundColor: '#dcfce7', color: '#15803d', border: '1px solid #22c55e', borderRadius: '6px', padding: '1px 8px', fontSize: '0.78rem', fontWeight: 900 }}>
                {selectedTypeObj.fullEn}
              </span>
            )}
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
                    padding: '0.4rem 0.25rem',
                    cursor: patient ? 'pointer' : 'not-allowed',
                    opacity: patient ? 1 : 0.72,
                    textAlign: 'center',
                    boxShadow: isSel ? `0 0 0 3px ${dt.border}44` : 'none'
                  }}
                >
                  <div style={{ fontSize: '1.35rem', fontWeight: 900, color: dt.text, lineHeight: 1.05 }}>{dt.key}</div>
                  <div style={{ fontSize: '0.8rem', fontWeight: 800, color: '#0f172a', marginTop: '2px' }}>{dt.en}</div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* NOT FOUND / ERROR BANNER */}
      {lookupError && lookupError.type !== 'ALREADY_DISCHARGED' && (
        <div style={{ backgroundColor: '#fef2f2', border: '2px solid #ef4444', borderRadius: '10px', padding: '0.6rem 1rem', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <ShieldAlert size={24} color="#dc2626" />
          <div style={{ fontSize: '0.96rem', fontWeight: 900, color: '#b91c1c' }}>
            {lookupError.title} {lookupError.detail ? `— ${lookupError.detail}` : ''}
          </div>
        </div>
      )}

      {/* PATIENT DETAILS + EDIT OPTIONS + BOTTOM 3 ACTION BUTTONS */}
      <div style={{ backgroundColor: '#ffffff', border: '1.5px solid #93c5fd', borderRadius: '12px', overflow: 'hidden', flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
        <div style={{ background: 'linear-gradient(90deg, #1d4ed8 0%, #2563eb 100%)', color: '#ffffff', padding: '0.45rem 1rem', fontWeight: 900, fontSize: '0.96rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span>👤 Patient Details</span>
          {isDischargedRecord && (
            <span style={{ backgroundColor: '#fde047', color: '#b91c1c', padding: '2px 10px', borderRadius: '8px', fontSize: '0.84rem', fontWeight: 900 }}>
              Already Discharged — {lookupError.dischargeNumber}
            </span>
          )}
        </div>

        <div style={{ padding: '0.7rem 1rem', display: 'flex', flexDirection: 'column', gap: '0.65rem', flex: 1, justifyContent: 'space-between' }}>
          {/* Patient Fields + Big Yellow Ward */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 150px', gap: '1rem', alignItems: 'center' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', rowGap: '0.28rem', fontSize: '0.9rem' }}>
              <span style={{ color: '#475569', fontWeight: 700 }}>IP Number :</span>
              <span style={{ fontWeight: 900, color: '#0f172a', fontFamily: 'monospace' }}>{activeRecord ? (activeRecord.patientId || activeRecord.ipNumber) : '—'}</span>

              <span style={{ color: '#475569', fontWeight: 700 }}>Patient Name :</span>
              <span style={{ fontWeight: 900, color: '#0f172a' }}>{activeRecord?.patientName || '—'}</span>

              <span style={{ color: '#475569', fontWeight: 700 }}>Age / Sex :</span>
              <span style={{ fontWeight: 800, color: '#0f172a' }}>
                {activeRecord ? `${activeRecord.age ? `${activeRecord.age} Years` : '—'} / ${activeRecord.gender || '—'}` : '—'}
              </span>

              <span style={{ color: '#475569', fontWeight: 700 }}>Case Type :</span>
              <span style={{ fontWeight: 900, color: String(displayedMlc || '').toUpperCase() === 'MLC' ? '#dc2626' : '#15803d' }}>
                {displayedMlc || '—'}
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', rowGap: '0.28rem', fontSize: '0.9rem' }}>
              <span style={{ color: '#475569', fontWeight: 700 }}>Father's Name :</span>
              <span style={{ fontWeight: 800, color: '#0f172a' }}>{activeRecord?.fatherName || '—'}</span>

              <span style={{ color: '#475569', fontWeight: 700 }}>Mother's Name :</span>
              <span style={{ fontWeight: 800, color: '#0f172a' }}>{activeRecord?.motherName || '—'}</span>

              <span style={{ color: '#475569', fontWeight: 700 }}>Relative :</span>
              <span style={{ fontWeight: 800, color: '#0f172a' }}>{activeRecord?.relativeName || activeRecord?.motherName || '—'}</span>

              <span style={{ color: '#475569', fontWeight: 700 }}>Address :</span>
              <span style={{ fontWeight: 800, color: '#0f172a' }}>{activeRecord?.address || '—'}</span>
            </div>

            <div style={{ border: '2px solid #2563eb', borderRadius: '12px', overflow: 'hidden', textAlign: 'center' }}>
              <div style={{ backgroundColor: '#1d4ed8', color: '#ffffff', padding: '0.25rem 0.5rem', fontSize: '0.85rem', fontWeight: 900 }}>Ward</div>
              <div style={{ backgroundColor: '#fde047', color: '#0f172a', padding: '0.55rem 0.4rem', fontSize: '2rem', fontWeight: 900, lineHeight: 1.1 }}>
                {isDischargedRecord ? (activeRecord.dischargeWard || '—') : (activeRecord?.wardName || '—')}
              </div>
            </div>
          </div>

          {/* EDIT OPTIONS + MLC / NON-MLC SELECTION */}
          <div
            ref={mlcSectionRef}
            tabIndex={-1}
            style={{
              border: kbdStage === 'MLC' ? '2.5px solid #2563eb' : '1.5px solid #fca5a5',
              backgroundColor: '#fffafa',
              borderRadius: '10px',
              padding: '0.6rem 0.9rem',
              display: 'grid',
              gridTemplateColumns: '150px 215px 1fr',
              gap: '0.85rem',
              alignItems: 'center',
              outline: 'none'
            }}
          >
            <div>
              <div style={{ fontSize: '1rem', fontWeight: 900, color: '#b91c1c' }}>Edit Options</div>
              <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#b91c1c' }}>(Select to Update)</div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.28rem 0.55rem', borderRadius: '7px', border: '1px solid #bfdbfe', backgroundColor: '#eff6ff', cursor: activeRecord ? 'pointer' : 'not-allowed', fontWeight: 800, fontSize: '0.84rem', color: '#0f172a' }}>
                <input type="checkbox" disabled={!activeRecord} checked={editDateChecked} onChange={(e) => { setEditDateChecked(e.target.checked); setEditErrorMsg(''); }} style={{ width: '16px', height: '16px', accentColor: '#16a34a' }} />
                <span>Edit Discharge Date</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.28rem 0.55rem', borderRadius: '7px', border: '1px solid #bfdbfe', backgroundColor: '#eff6ff', cursor: activeRecord ? 'pointer' : 'not-allowed', fontWeight: 800, fontSize: '0.84rem', color: '#0f172a' }}>
                <input type="checkbox" disabled={!activeRecord} checked={editMlcChecked} onChange={(e) => { setEditMlcChecked(e.target.checked); setEditErrorMsg(''); }} style={{ width: '16px', height: '16px', accentColor: '#16a34a' }} />
                <span>Change MLC Status</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.28rem 0.55rem', borderRadius: '7px', border: '1px solid #bfdbfe', backgroundColor: '#eff6ff', cursor: activeRecord ? 'pointer' : 'not-allowed', fontWeight: 800, fontSize: '0.84rem', color: '#0f172a' }}>
                <input type="checkbox" disabled={!activeRecord} checked={editWardChecked} onChange={(e) => { setEditWardChecked(e.target.checked); setEditErrorMsg(''); }} style={{ width: '16px', height: '16px', accentColor: '#16a34a' }} />
                <span>Change Ward Name</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.28rem 0.55rem', borderRadius: '7px', border: '1px solid #bfdbfe', backgroundColor: isDischargedRecord ? '#eff6ff' : '#f1f5f9', cursor: isDischargedRecord ? 'pointer' : 'not-allowed', fontWeight: 800, fontSize: '0.84rem', color: '#0f172a', opacity: isDischargedRecord ? 1 : 0.65 }}>
                <input type="checkbox" disabled={!isDischargedRecord} checked={editTypeChecked} onChange={(e) => { setEditTypeChecked(e.target.checked); setEditTargetTypeObj(null); setTransferPreview(null); setEditErrorMsg(''); }} style={{ width: '16px', height: '16px', accentColor: '#16a34a' }} />
                <span>Edit Discharge Type</span>
              </label>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <span style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0f172a', minWidth: '130px' }}>
                  New Discharge Date <span style={{ color: '#dc2626' }}>*</span>
                </span>
                <input
                  type="date"
                  disabled={!activeRecord || !editDateChecked}
                  value={editNewDateIso || dischargeDateIso}
                  onChange={(e) => setEditNewDateIso(e.target.value)}
                  style={{ padding: '0.24rem 0.5rem', borderRadius: '7px', border: editDateChecked ? '1.5px solid #2563eb' : '1px solid #cbd5e1', backgroundColor: (activeRecord && editDateChecked) ? '#ffffff' : '#f1f5f9', fontWeight: 800, fontSize: '0.86rem' }}
                />
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '1.1rem', padding: '0.22rem 0.6rem', borderRadius: '7px', backgroundColor: '#fef9c3', border: kbdStage === 'MLC' ? '2px solid #2563eb' : '1px solid #fde047', width: 'fit-content' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', cursor: activeRecord ? 'pointer' : 'not-allowed', fontWeight: 900, fontSize: '0.9rem' }}>
                  <input
                    type="radio"
                    name="editMlcRadio"
                    disabled={!activeRecord}
                    checked={selectedMlcStatus === 'MLC'}
                    onChange={() => {
                      setSelectedMlcStatus('MLC');
                      if (patient && kbdStage === 'MLC') handleConfirmMlc('MLC');
                    }}
                    style={{ accentColor: '#dc2626' }}
                  />
                  <span>MLC</span>
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', cursor: activeRecord ? 'pointer' : 'not-allowed', fontWeight: 900, fontSize: '0.9rem' }}>
                  <input
                    type="radio"
                    name="editMlcRadio"
                    disabled={!activeRecord}
                    checked={selectedMlcStatus !== 'MLC'}
                    onChange={() => {
                      setSelectedMlcStatus('NON MLC');
                      if (patient && kbdStage === 'MLC') handleConfirmMlc('NON MLC');
                    }}
                    style={{ accentColor: '#16a34a' }}
                  />
                  <span>Non-MLC</span>
                </label>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <span style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0f172a', minWidth: '130px' }}>
                  New Ward <span style={{ color: '#dc2626' }}>*</span>
                </span>
                <select
                  disabled={!activeRecord || !editWardChecked}
                  value={editWardValue}
                  onChange={(e) => setEditWardValue(e.target.value)}
                  style={{ padding: '0.26rem 0.55rem', borderRadius: '7px', border: editWardChecked ? '1.5px solid #2563eb' : '1px solid #cbd5e1', backgroundColor: (activeRecord && editWardChecked) ? '#ffffff' : '#f1f5f9', fontWeight: 800, fontSize: '0.86rem', minWidth: '195px' }}
                >
                  {STANDARD_WARD_LIST.map((w) => (
                    <option key={w} value={w}>{w}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* EDIT DISCHARGE TYPE (TRANSFER) PANEL */}
          {isDischargedRecord && editTypeChecked && (
            <div style={{
              border: '2px solid #2563eb',
              backgroundColor: '#f8fafc',
              borderRadius: '10px',
              padding: '0.65rem 0.9rem',
              display: 'grid',
              gridTemplateColumns: '1fr 1.2fr',
              gap: '0.9rem',
              alignItems: 'center'
            }}>
              <div>
                <div style={{ fontSize: '0.86rem', fontWeight: 900, color: '#0f2d5c', marginBottom: '0.4rem' }}>
                  New Discharge Type <span style={{ color: '#dc2626' }}>*</span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.45rem' }}>
                  {QUICK_DISCHARGE_TYPES.map((dt) => {
                    const isSel = editTargetTypeObj?.key === dt.key;
                    return (
                      <button
                        key={dt.key}
                        type="button"
                        onClick={() => handleSelectEditTransferType(dt)}
                        style={{
                          backgroundColor: dt.bg,
                          border: isSel ? `3px solid ${dt.text}` : `1.5px solid ${dt.border}`,
                          borderRadius: '9px',
                          padding: '0.35rem 0.25rem',
                          cursor: 'pointer',
                          textAlign: 'center',
                          boxShadow: isSel ? `0 0 0 2px ${dt.border}55` : 'none'
                        }}
                      >
                        <div style={{ fontSize: '1.2rem', fontWeight: 900, color: dt.text, lineHeight: 1.05 }}>{dt.key}</div>
                        <div style={{ fontSize: '0.75rem', fontWeight: 800, color: '#0f172a', marginTop: '2px' }}>{dt.en}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div style={{ backgroundColor: '#ffffff', border: '1.5px solid #93c5fd', borderRadius: '9px', padding: '0.55rem 0.8rem' }}>
                <div style={{ fontSize: '0.82rem', fontWeight: 900, color: '#1d4ed8', marginBottom: '0.3rem' }}>
                  Transfer Information (Auto Display)
                </div>
                {transferPreview ? (
                  <>
                    <div style={{ fontSize: '0.84rem', fontWeight: 800, color: '#0f172a', display: 'flex', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.35rem' }}>
                      <span>Existing Number: <strong style={{ backgroundColor: '#fef08a', padding: '1px 6px', borderRadius: '4px' }}>{transferPreview.existingNumber}</strong> ({transferPreview.existingShortType})</span>
                      <span>→ Transfer To: <strong style={{ backgroundColor: '#fce7f3', color: '#9d174d', padding: '1px 6px', borderRadius: '4px' }}>{transferPreview.newShortType} Number – {transferPreview.nextSerialNo}</strong></span>
                    </div>
                    <div style={{ backgroundColor: '#fdf2f8', border: '1px solid #f472b6', borderRadius: '7px', padding: '0.35rem 0.65rem', fontSize: '0.9rem', fontWeight: 900, color: '#831843' }}>
                      » {transferPreview.remarks}
                    </div>
                  </>
                ) : (
                  <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#64748b' }}>
                    Select N / D / R / A to preview Transfer Number & Remarks.
                  </div>
                )}
              </div>
            </div>
          )}

          {(saveError || editErrorMsg) && (
            <div style={{ color: '#dc2626', fontWeight: 800, fontSize: '0.86rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <AlertTriangle size={16} /> <span>{saveError || editErrorMsg}</span>
            </div>
          )}

          {/* ONLY 3 ACTION BUTTONS AT THE BOTTOM IN ONE HORIZONTAL ROW: UPDATE | CANCEL | SAVE DISCHARGE */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1.15fr', gap: '1rem', paddingTop: '0.25rem' }}>
            <button
              type="button"
              disabled={!activeRecord || isUpdating || (!editDateChecked && !editMlcChecked && !editWardChecked && !editTypeChecked)}
              onClick={handleUpdateRecord}
              style={{
                background: (activeRecord && (editDateChecked || editMlcChecked || editWardChecked || editTypeChecked))
                  ? 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)'
                  : '#60a5fa',
                color: '#ffffff',
                border: 'none',
                borderRadius: '10px',
                padding: '0.7rem 1.25rem',
                fontWeight: 900,
                fontSize: '1.08rem',
                cursor: (activeRecord && (editDateChecked || editMlcChecked || editWardChecked || editTypeChecked) && !isUpdating) ? 'pointer' : 'not-allowed',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.5rem',
                boxShadow: '0 4px 12px rgba(37, 99, 235, 0.28)'
              }}
            >
              <Edit3 size={20} />
              <span>{isUpdating ? 'UPDATING...' : (editTypeChecked ? 'UPDATE / TRANSFER' : 'UPDATE')}</span>
            </button>

            <button
              type="button"
              onClick={resetForNextPatient}
              style={{
                background: 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)',
                color: '#ffffff',
                border: 'none',
                borderRadius: '10px',
                padding: '0.7rem 1.25rem',
                fontWeight: 900,
                fontSize: '1.08rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.5rem',
                boxShadow: '0 4px 12px rgba(220, 38, 38, 0.28)'
              }}
            >
              <X size={20} />
              <span>CANCEL</span>
            </button>

            <button
              ref={saveBtnRef}
              type="button"
              disabled={!patient || !selectedTypeObj || isSaving}
              onClick={handleSaveDischarge}
              style={{
                background: (patient && selectedTypeObj)
                  ? 'linear-gradient(135deg, #22c55e 0%, #15803d 100%)'
                  : '#4ade80',
                color: '#ffffff',
                border: kbdStage === 'SAVE' ? '3px solid #0f2d5c' : '2px solid #15803d',
                borderRadius: '10px',
                padding: '0.7rem 1.25rem',
                fontWeight: 900,
                fontSize: '1.12rem',
                cursor: (patient && selectedTypeObj && !isSaving) ? 'pointer' : 'not-allowed',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.5rem',
                boxShadow: '0 5px 16px rgba(22, 163, 74, 0.42)'
              }}
            >
              <Save size={21} />
              <span>{isSaving ? 'SAVING...' : 'SAVE DISCHARGE'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* ALREADY DISCHARGED CONFIRMATION MESSAGE BOX (8cm x 4cm, YES = Mouse Edit, NO / ENTER = Next IP) */}
      {alreadyDischargedModal && lookupError?.type === 'ALREADY_DISCHARGED' && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.65)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 26500, padding: '1rem' }}>
          <div style={{
            minWidth: '8cm',
            minHeight: '4cm',
            width: '430px',
            maxWidth: '94vw',
            backgroundColor: '#ffffff',
            border: '3px solid #dc2626',
            borderRadius: '14px',
            overflow: 'hidden',
            boxShadow: '0 24px 60px rgba(0, 0, 0, 0.45)',
            textAlign: 'center'
          }}>
            <div style={{
              background: 'linear-gradient(90deg, #b91c1c 0%, #dc2626 100%)',
              color: '#ffffff',
              padding: '0.7rem 1rem',
              fontSize: '1.28rem',
              fontWeight: 900,
              letterSpacing: '0.4px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.5rem'
            }}>
              <AlertTriangle size={24} color="#fde047" />
              <span>ALREADY DISCHARGED</span>
            </div>

            <div style={{ backgroundColor: '#fef9c3', padding: '0.95rem 1.15rem', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              <div style={{
                backgroundColor: '#ffffff',
                border: '1.5px solid #fca5a5',
                borderRadius: '8px',
                padding: '0.45rem 0.85rem',
                fontSize: '1.15rem',
                fontWeight: 900,
                color: '#1e3a8a'
              }}>
                Discharge ID: <span style={{ color: '#dc2626', fontFamily: 'monospace' }}>{lookupError.dischargeNumber}</span>
              </div>

              <div style={{ borderTop: '1px solid #f87171', paddingTop: '0.55rem', fontSize: '1.05rem', fontWeight: 900, color: '#0f172a' }}>
                Do you want to update this record?
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', marginTop: '0.2rem' }}>
                <button
                  type="button"
                  onClick={() => setAlreadyDischargedModal(false)}
                  style={{
                    background: 'linear-gradient(135deg, #22c55e 0%, #15803d 100%)',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '10px',
                    padding: '0.6rem 0.75rem',
                    cursor: 'pointer',
                    boxShadow: '0 4px 12px rgba(22, 163, 74, 0.35)'
                  }}
                >
                  <div style={{ fontSize: '1.15rem', fontWeight: 900, lineHeight: 1.1 }}>✓ YES</div>
                  <div style={{ fontSize: '0.76rem', fontWeight: 700, marginTop: '2px' }}>Edit Record</div>
                </button>

                <button
                  ref={alreadyDisNoBtnRef}
                  type="button"
                  onClick={resetForNextPatient}
                  style={{
                    background: 'linear-gradient(135deg, #ef4444 0%, #b91c1c 100%)',
                    color: '#ffffff',
                    border: '3px solid #fde047',
                    borderRadius: '10px',
                    padding: '0.6rem 0.75rem',
                    cursor: 'pointer',
                    boxShadow: '0 4px 12px rgba(220, 38, 38, 0.38)'
                  }}
                >
                  <div style={{ fontSize: '1.15rem', fontWeight: 900, lineHeight: 1.1 }}>✕ NO</div>
                  <div style={{ fontSize: '0.76rem', fontWeight: 700, marginTop: '2px' }}>Continue to Next IP (Enter)</div>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CENTRAL 8cm x 4cm CONFIRMATION MESSAGE BOX (Stays until ENTER) */}
      {centerModal && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 26000, padding: '1rem' }}>
          <div style={{
            minWidth: '8cm',
            minHeight: '4cm',
            maxWidth: '520px',
            backgroundColor: centerModal.bg || '#ffffff',
            border: `4px solid ${centerModal.border || '#16a34a'}`,
            borderRadius: '16px',
            padding: '1.25rem 1.6rem',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.65rem',
            boxShadow: '0 24px 60px rgba(0, 0, 0, 0.4)'
          }}>
            <CheckCircle2 size={38} color={centerModal.textColor || '#15803d'} />

            <div style={{ fontSize: '1.3rem', fontWeight: 900, color: centerModal.textColor || '#0f172a', lineHeight: 1.25 }}>
              {centerModal.title}
            </div>

            {centerModal.dischargeNumber && (
              <div style={{ backgroundColor: '#fef08a', border: '2.5px solid #eab308', borderRadius: '10px', padding: '0.4rem 1.1rem' }}>
                <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0f172a' }}>Discharge No</div>
                <div style={{ fontSize: '2rem', fontWeight: 900, color: '#dc2626', fontFamily: 'monospace', lineHeight: 1.1 }}>
                  {centerModal.dischargeNumber}
                </div>
              </div>
            )}

            {centerModal.patientId && (
              <div style={{ fontSize: '0.9rem', fontWeight: 800, color: '#0f172a' }}>
                IP: {centerModal.patientId} | {centerModal.patientName} | Ward: <strong style={{ backgroundColor: '#fde047', padding: '1px 6px', borderRadius: '4px' }}>{centerModal.wardName}</strong>
              </div>
            )}

            {centerModal.subtitle && (
              <div style={{ fontSize: '0.92rem', fontWeight: 700, color: '#334155' }}>
                {centerModal.subtitle}
              </div>
            )}

            <button
              type="button"
              onClick={handleDismissCenterModal}
              style={{
                marginTop: '0.25rem',
                padding: '0.45rem 1.8rem',
                borderRadius: '9px',
                border: 'none',
                backgroundColor: centerModal.border || '#16a34a',
                color: '#ffffff',
                fontSize: '0.98rem',
                fontWeight: 900,
                cursor: 'pointer'
              }}
            >
              Press ENTER ↵
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

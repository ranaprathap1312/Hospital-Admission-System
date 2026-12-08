import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import {
  ArrowLeft,
  RotateCcw,
  Save,
  Printer,
  Download,
  Info,
  ChevronDown,
  CheckCircle2,
  Users
} from 'lucide-react';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'https://api.ghvdm.org';

const HOSPITAL_WARDS = [
  'M1', 'M2', 'F1', 'F2', 'LWD', 'PS1', 'PS2', 'SNCU',
  'CH-M', 'CH-F', 'EYE M', 'EYE F', 'Ortho 1',
  '500-M', '500-F', 'HD-M', 'HD-F', 'AE-M', 'AE-F',
  'Fever-M', 'Fever-F', 'Fever-CH-M', 'Fever-CH-F'
];

const DISCHARGE_TYPES = [
  'Normal Discharge',
  'AMA (Against Medical Advice)',
  'Referred to Higher Center',
  'Discharge on Request',
  'Absconded',
  'Expired / Death'
];

const DEFAULT_CLINICAL_PHRASES = [
  'The patient was treated with appropriate medications.',
  'The patient showed good clinical improvement.',
  'The patient remained stable and is fit for discharge.',
  'The patient is advised to continue the prescribed medications.',
  'The patient is advised to follow up in the concerned OPD.',
  'The patient was admitted with complaints of fever and body pain.',
  'The patient was maintained on regular medications and showed significant improvement.',
  'Vital signs were stable throughout the stay. The patient tolerated feeds well and had no new complaints.',
  'The patient is advised to continue the prescribed medications, maintain diet as advised and follow up in the concerned OPD after 7 days.',
  'All routine investigations were done and found to be within normal limits.',
  'IV fluids, antibiotics, and supportive treatment were administered.',
  'Wound dressing was done regularly and healing is satisfactory.',
  'Post-operative period was uneventful and patient recovered well.',
  'Normal vaginal delivery conducted; both mother and baby are healthy and stable.',
  'Patient is hemodynamically stable at the time of discharge.'
];

const PHRASES_STORAGE_KEY = 'ghvdm_clinical_phrases_v1';

const formatDateDDMMYYYY = (val) => {
  if (!val) return '—';
  const s = String(val).trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[3]}-${iso[2]}-${iso[1]}`;
  return s;
};

const formatTime12Hr = (val) => {
  if (!val) return '';
  const s = String(val).trim();
  if (/am|pm/i.test(s)) return s.toUpperCase();
  const m = s.match(/^(\d{1,2}):(\d{2})/);
  if (!m) return s;
  let hh = parseInt(m[1], 10);
  const mm = m[2];
  const ampm = hh >= 12 ? 'PM' : 'AM';
  hh = hh % 12 || 12;
  return `${String(hh).padStart(2, '0')}:${mm} ${ampm}`;
};

const getTodayIsoDate = () => {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
};

const getCurrentTime24 = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

const getGeneratedTimestamp = () => {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  let hh = d.getHours();
  const min = String(d.getMinutes()).padStart(2, '0');
  const sec = String(d.getSeconds()).padStart(2, '0');
  const ampm = hh >= 12 ? 'PM' : 'AM';
  hh = hh % 12 || 12;
  return `${dd}-${mm}-${yyyy} ${String(hh).padStart(2, '0')}:${min}:${sec} ${ampm}`;
};

const splitSummaryForPages = (text) => {
  const clean = (text || '').trim();
  if (!clean) return { page1: '', page2: '' };

  const MAX_PAGE1_CHARS = 760;
  const MAX_PAGE1_LINES = 11;
  const lines = clean.split('\n');

  let p1Lines = [];
  let charCount = 0;
  let splitIdx = lines.length;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const lineWeight = Math.max(1, Math.ceil((line.length || 1) / 80));
    if ((charCount + line.length > MAX_PAGE1_CHARS || p1Lines.length + lineWeight > MAX_PAGE1_LINES) && i > 0) {
      splitIdx = i;
      break;
    }
    if (line.length > MAX_PAGE1_CHARS && i === 0) {
      // Split single long paragraph cleanly at word boundary
      let cut = line.lastIndexOf(' ', MAX_PAGE1_CHARS);
      if (cut < 200) cut = MAX_PAGE1_CHARS;
      const firstPart = line.slice(0, cut).trim();
      const restPart = [line.slice(cut).trim(), ...lines.slice(1)].filter(Boolean).join('\n');
      return { page1: firstPart, page2: restPart };
    }
    p1Lines.push(line);
    charCount += line.length + 1;
  }

  return {
    page1: p1Lines.join('\n').trim(),
    page2: lines.slice(splitIdx).join('\n').trim()
  };
};

const DischargeSummaryEntryPage = () => {
  const navigate = useNavigate();
  const { patientId: routePatientId } = useParams();
  const location = useLocation();
  const initialPatient = location.state?.patient || null;

  const [patient, setPatient] = useState(initialPatient);
  const [loadingPatient, setLoadingPatient] = useState(!initialPatient && Boolean(routePatientId));

  // Ward Name dropdown + IP Number list box state
  const [selectedWard, setSelectedWard] = useState(initialPatient?.wardName || '');
  const [wardPatients, setWardPatients] = useState([]);
  const [loadingWardPatients, setLoadingWardPatients] = useState(false);
  const [showWardIpList, setShowWardIpList] = useState(false);
  const wardDropdownRef = useRef(null);

  // Form fields
  const [dischargeType, setDischargeType] = useState('Normal Discharge');
  const [dischargeDate, setDischargeDate] = useState(getTodayIsoDate());
  const [dischargeTime, setDischargeTime] = useState(getCurrentTime24());
  const [conditionAtDischarge, setConditionAtDischarge] = useState('Stable / Improved');
  const [customCondition, setCustomCondition] = useState('');
  const [clinicalSummary, setClinicalSummary] = useState('');

  // F2 Autocomplete state
  const [savedPhrases, setSavedPhrases] = useState(() => {
    try {
      const raw = localStorage.getItem(PHRASES_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return Array.from(new Set([...DEFAULT_CLINICAL_PHRASES, ...parsed]));
      }
    } catch {}
    return DEFAULT_CLINICAL_PHRASES;
  });
  const [selectedSuggestionIdx, setSelectedSuggestionIdx] = useState(0);
  const textareaRef = useRef(null);

  // Toast / PDF export state
  const [toastMsg, setToastMsg] = useState('');
  const [exportingPdf, setExportingPdf] = useState(false);
  const page1Ref = useRef(null);
  const page2Ref = useRef(null);

  const showToast = (msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 3000);
  };

  // Close Ward IP popover on outside click
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (wardDropdownRef.current && !wardDropdownRef.current.contains(e.target)) {
        setShowWardIpList(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Load patient by route param if not passed via location.state;
  // if opened directly (e.g. from Patient Summary), auto-load the latest admitted patient
  useEffect(() => {
    if (patient) return;

    const loadInitial = async () => {
      setLoadingPatient(true);
      try {
        if (routePatientId) {
          const cleanId = decodeURIComponent(routePatientId);
          const res = await fetch(`${API_BASE_URL}/api/patients/master-admissions/by-patient-id/${encodeURIComponent(cleanId)}`);
          if (res.ok) {
            const data = await res.json();
            setPatient(data);
            if (data.wardName) setSelectedWard(data.wardName);
            return;
          }
          const sRes = await fetch(`${API_BASE_URL}/api/patients/portal-search?scope=ALL&field=patientId&query=${encodeURIComponent(cleanId)}&size=1`);
          if (sRes.ok) {
            const sData = await sRes.json();
            if (Array.isArray(sData.content) && sData.content.length > 0) {
              setPatient(sData.content[0]);
              if (sData.content[0].wardName) setSelectedWard(sData.content[0].wardName);
              return;
            }
          }
        } else {
          const latestRes = await fetch(`${API_BASE_URL}/api/patients/portal-search?scope=ACTIVE&sort=LATEST&size=1`);
          if (latestRes.ok) {
            const latestData = await latestRes.json();
            if (Array.isArray(latestData.content) && latestData.content.length > 0) {
              setPatient(latestData.content[0]);
              if (latestData.content[0].wardName) setSelectedWard(latestData.content[0].wardName);
              return;
            }
          }
        }
      } catch (err) {
        console.error('Error loading patient:', err);
      } finally {
        setLoadingPatient(false);
      }
    };
    loadInitial();
  }, [routePatientId]);

  // Load saved draft whenever active patient changes
  useEffect(() => {
    if (!patient?.patientId) return;
    const draftKey = `ghvdm_discharge_summary_${patient.patientId}`;
    try {
      const raw = localStorage.getItem(draftKey);
      if (raw) {
        const d = JSON.parse(raw);
        setDischargeType(d.dischargeType || 'Normal Discharge');
        setDischargeDate(d.dischargeDate || getTodayIsoDate());
        setDischargeTime(d.dischargeTime || getCurrentTime24());
        setConditionAtDischarge(d.conditionAtDischarge || 'Stable / Improved');
        setCustomCondition(d.customCondition || '');
        setClinicalSummary(d.clinicalSummary || '');
        return;
      }
    } catch {}

    // Default starter clinical summary
    setDischargeType('Normal Discharge');
    setDischargeDate(patient.dischargeDate ? String(patient.dischargeDate).slice(0, 10) : getTodayIsoDate());
    setDischargeTime(patient.dischargeTime ? String(patient.dischargeTime).slice(0, 5) : getCurrentTime24());
    setConditionAtDischarge('Stable / Improved');
    setCustomCondition('');
    const pName = patient.patientName || 'The patient';
    const ageStr = patient.age != null && patient.age !== '' ? `${patient.age} years old` : '';
    const genderStr = patient.gender ? String(patient.gender).toLowerCase() : '';
    const admDateStr = formatDateDDMMYYYY(patient.admissionDate);
    const admTimeStr = formatTime12Hr(patient.admissionTime);
    const wardStr = patient.wardName || '';
    const starter = `The patient ${pName}${ageStr || genderStr ? `, ${[ageStr, genderStr].filter(Boolean).join(' ')}` : ''}, was admitted on ${admDateStr}${admTimeStr ? ` at ${admTimeStr}` : ''}${wardStr ? ` in Ward ${wardStr}` : ''}. The patient was treated with appropriate medications, monitoring and supportive care. The patient showed good clinical improvement, remained stable and is fit for discharge. The patient is advised to continue the prescribed medications, follow the diet and review at the concerned OPD on the next scheduled date.`;
    setClinicalSummary(patient.diagnosis || patient.summary || starter);
  }, [patient?.patientId]);

  // Fetch IP numbers in selected ward
  const fetchWardPatients = async (wardName) => {
    if (!wardName) {
      setWardPatients([]);
      return;
    }
    setLoadingWardPatients(true);
    try {
      // Try active patients in this ward first
      let res = await fetch(`${API_BASE_URL}/api/patients/portal-search?scope=ACTIVE&field=wardName&query=${encodeURIComponent(wardName)}&sort=LATEST&size=200`);
      let list = [];
      if (res.ok) {
        const data = await res.json();
        list = Array.isArray(data.content) ? data.content : [];
      }
      // If none active, pull from Master Admissions for that ward
      if (list.length === 0) {
        const resAll = await fetch(`${API_BASE_URL}/api/patients/portal-search?scope=ALL&field=wardName&query=${encodeURIComponent(wardName)}&sort=LATEST&size=200`);
        if (resAll.ok) {
          const dataAll = await resAll.json();
          list = Array.isArray(dataAll.content) ? dataAll.content : [];
        }
      }
      setWardPatients(list);
    } catch (err) {
      console.error('Error fetching ward IP list:', err);
      setWardPatients([]);
    } finally {
      setLoadingWardPatients(false);
    }
  };

  useEffect(() => {
    if (selectedWard) {
      fetchWardPatients(selectedWard);
    }
  }, [selectedWard]);

  const handleWardSelectChange = (ward) => {
    setSelectedWard(ward);
    if (ward) {
      setShowWardIpList(true);
    } else {
      setWardPatients([]);
      setShowWardIpList(false);
    }
  };

  const handleSelectPatientFromWardList = (p) => {
    setPatient(p);
    setShowWardIpList(false);
    if (p.patientId) {
      navigate(`/discharge-summary-entry/${encodeURIComponent(p.patientId)}`, { replace: true, state: { patient: p } });
    }
  };

  // Compute F2 autocomplete suggestions based on current line/fragment being typed
  const activeFragment = useMemo(() => {
    const lines = (clinicalSummary || '').split('\n');
    const lastLine = lines[lines.length - 1] || '';
    const lastSentence = lastLine.split('.').pop() || '';
    return lastSentence.trim().toLowerCase();
  }, [clinicalSummary]);

  const filteredSuggestions = useMemo(() => {
    if (!activeFragment) return savedPhrases.slice(0, 6);
    const matches = savedPhrases.filter((p) => p.toLowerCase().includes(activeFragment));
    return (matches.length > 0 ? matches : savedPhrases).slice(0, 6);
  }, [activeFragment, savedPhrases]);

  useEffect(() => {
    if (selectedSuggestionIdx >= filteredSuggestions.length) {
      setSelectedSuggestionIdx(0);
    }
  }, [filteredSuggestions, selectedSuggestionIdx]);

  const insertSuggestion = (phrase) => {
    if (!phrase) return;
    setClinicalSummary((prev) => {
      const current = prev || '';
      if (!current.trim()) return phrase;
      // Replace the current trailing fragment if it's a prefix of the phrase, else append cleanly
      const lines = current.split('\n');
      const lastLine = lines[lines.length - 1];
      const trimmedLast = lastLine.trim();
      if (trimmedLast && phrase.toLowerCase().startsWith(trimmedLast.toLowerCase())) {
        lines[lines.length - 1] = phrase;
        return lines.join('\n');
      }
      if (current.endsWith('\n') || current.endsWith(' ')) {
        return current + phrase;
      }
      return `${current}\n${phrase}`;
    });
    if (textareaRef.current) {
      textareaRef.current.focus();
    }
  };

  const handleSummaryKeyDown = (e) => {
    if (e.key === 'F2') {
      e.preventDefault();
      const chosen = filteredSuggestions[selectedSuggestionIdx] || filteredSuggestions[0];
      if (chosen) insertSuggestion(chosen);
    } else if (e.key === 'ArrowDown' && e.altKey) {
      e.preventDefault();
      setSelectedSuggestionIdx((prev) => (prev + 1) % Math.max(1, filteredSuggestions.length));
    } else if (e.key === 'ArrowUp' && e.altKey) {
      e.preventDefault();
      setSelectedSuggestionIdx((prev) => (prev - 1 + Math.max(1, filteredSuggestions.length)) % Math.max(1, filteredSuggestions.length));
    }
  };

  const handleSaveDraft = () => {
    if (!patient?.patientId) {
      showToast('Please select a patient IP Number first.');
      return;
    }
    const draftKey = `ghvdm_discharge_summary_${patient.patientId}`;
    const payload = {
      patientId: patient.patientId,
      dischargeType,
      dischargeDate,
      dischargeTime,
      conditionAtDischarge,
      customCondition,
      clinicalSummary,
      savedAt: new Date().toISOString()
    };
    try {
      localStorage.setItem(draftKey, JSON.stringify(payload));
      // Learn new sentences for future F2 autocomplete
      const newSentences = clinicalSummary
        .split(/[\n.]/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 18)
        .map((s) => (s.endsWith('.') ? s : `${s}.`));
      if (newSentences.length > 0) {
        const merged = Array.from(new Set([...savedPhrases, ...newSentences])).slice(-60);
        setSavedPhrases(merged);
        localStorage.setItem(PHRASES_STORAGE_KEY, JSON.stringify(merged));
      }
      showToast(`Draft saved for ${patient.patientId} ✓`);
    } catch (err) {
      console.error('Save draft error:', err);
      showToast('Failed to save draft.');
    }
  };

  const handleClear = () => {
    setClinicalSummary('');
    setCustomCondition('');
    setConditionAtDischarge('Stable / Improved');
    if (textareaRef.current) textareaRef.current.focus();
  };

  const handleDownloadPdf = async () => {
    if (!page1Ref.current || exportingPdf) return;
    setExportingPdf(true);
    try {
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = pdf.internal.pageSize.getHeight();

      const canvas1 = await html2canvas(page1Ref.current, { scale: 2, useCORS: true, backgroundColor: '#ffffff' });
      const img1 = canvas1.toDataURL('image/png');
      const h1 = Math.min(pdfHeight, (canvas1.height * pdfWidth) / canvas1.width);
      pdf.addImage(img1, 'PNG', 0, 0, pdfWidth, h1);

      if (page2Ref.current) {
        const canvas2 = await html2canvas(page2Ref.current, { scale: 2, useCORS: true, backgroundColor: '#ffffff' });
        const img2 = canvas2.toDataURL('image/png');
        const h2 = Math.min(pdfHeight, (canvas2.height * pdfWidth) / canvas2.width);
        pdf.addPage();
        pdf.addImage(img2, 'PNG', 0, 0, pdfWidth, h2);
      }

      const fileName = `${(patient?.patientId || 'Discharge_Summary').replace(/[^A-Za-z0-9_-]/g, '_')}.pdf`;
      pdf.save(fileName);
      showToast(`Downloaded ${fileName}`);
    } catch (err) {
      console.error('PDF export error:', err);
      showToast('PDF download failed. Try Print → Save as PDF.');
    } finally {
      setExportingPdf(false);
    }
  };

  const effectiveCondition = conditionAtDischarge === 'Others'
    ? (customCondition.trim() || 'Others')
    : conditionAtDischarge;

  const { page1: page1Text, page2: page2Text } = useMemo(
    () => splitSummaryForPages(clinicalSummary),
    [clinicalSummary]
  );

  const generatedAt = useMemo(() => getGeneratedTimestamp(), [patient?.patientId, clinicalSummary]);
  const ipDisplay = patient?.patientId || '—';
  const nameDisplay = (patient?.patientName || 'SELECT PATIENT').toUpperCase();
  const ageGenderDisplay = `${patient?.age != null && patient?.age !== '' ? `${patient.age} Yrs` : '—'} / ${(patient?.gender || '—').toUpperCase()}`;
  const admDateTimeDisplay = `${formatDateDDMMYYYY(patient?.admissionDate)} ${formatTime12Hr(patient?.admissionTime)}`.trim();
  const disDateDisplay = formatDateDDMMYYYY(dischargeDate);
  const disTimeDisplay = formatTime12Hr(dischargeTime);

  return (
    <div style={{ minHeight: '100vh', backgroundColor: '#e2e8f0', padding: '0.75rem', fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" }}>
      <style>{`
        @media print {
          body * { visibility: hidden !important; }
          .ds-print-area, .ds-print-area * { visibility: visible !important; }
          .ds-print-area { position: absolute !important; left: 0 !important; top: 0 !important; width: 100% !important; padding: 0 !important; margin: 0 !important; }
          .ds-page-badge { display: none !important; }
          .ds-a4-card { box-shadow: none !important; border: none !important; page-break-after: always; margin: 0 !important; }
          .ds-a4-card:last-child { page-break-after: auto; }
        }
      `}</style>

      {toastMsg && (
        <div style={{ position: 'fixed', top: '16px', right: '20px', zIndex: 10099, backgroundColor: '#15803d', color: '#ffffff', padding: '10px 16px', borderRadius: '8px', fontWeight: '700', fontSize: '0.88rem', boxShadow: '0 6px 20px rgba(0,0,0,0.25)', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <CheckCircle2 size={17} /> {toastMsg}
        </div>
      )}

      <div style={{ maxWidth: '1620px', margin: '0 auto', display: 'grid', gridTemplateColumns: 'minmax(500px, 1.05fr) minmax(460px, 0.95fr)', gap: '14px', alignItems: 'start' }}>
        {/* ================= LEFT PANE: DISCHARGE SUMMARY ENTRY ================= */}
        <div style={{ backgroundColor: '#ffffff', borderRadius: '12px', border: '1.5px solid #93c5fd', boxShadow: '0 8px 24px rgba(15, 45, 92, 0.12)', overflow: 'visible' }}>
          {/* Top Hospital Banner */}
          <div style={{ padding: '0.8rem 1rem 0.65rem', borderBottom: '1px solid #e2e8f0', background: 'linear-gradient(180deg, #eff6ff 0%, #ffffff 100%)', borderRadius: '12px 12px 0 0' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <img src="/new_logo.jpg" alt="Logo" style={{ width: '46px', height: '46px', borderRadius: '50%', objectFit: 'cover', border: '2px solid #cbd5e1' }} />
              <div style={{ flex: 1, textAlign: 'center', paddingRight: '40px' }}>
                <h1 style={{ margin: 0, fontSize: '1.18rem', fontWeight: '900', color: '#0f2d5c', letterSpacing: '0.4px' }}>
                  GOVERNMENT HOSPITAL, VIRUDHACHALAM
                </h1>
                <div style={{ fontSize: '0.72rem', fontWeight: '700', color: '#475569', marginTop: '1px' }}>
                  DEPARTMENT OF HEALTH &amp; FAMILY WELFARE • GOVERNMENT OF TAMIL NADU
                </div>
              </div>
            </div>

            {/* Action Row: Back to Patient Search | Title Pill | Ward Name + IP Number List Box */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', marginTop: '10px' }}>
              <button
                type="button"
                onClick={() => navigate('/patient-search')}
                style={{
                  backgroundColor: '#1d4ed8',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '7px',
                  padding: '6px 12px',
                  fontSize: '0.82rem',
                  fontWeight: '800',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px'
                }}
              >
                <ArrowLeft size={15} /> Patient Search
              </button>

              <div style={{ backgroundColor: '#0f3b7a', color: '#ffffff', padding: '6px 18px', borderRadius: '8px', fontSize: '0.9rem', fontWeight: '800', letterSpacing: '0.3px' }}>
                Discharge Summary Entry
              </div>

              {/* Ward Name Selector + IP Number List Box */}
              <div ref={wardDropdownRef} style={{ position: 'relative' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <select
                    value={selectedWard}
                    onChange={(e) => handleWardSelectChange(e.target.value)}
                    title="Select Ward Name to list IP Numbers"
                    style={{
                      padding: '6px 10px',
                      borderRadius: '7px',
                      border: '2px solid #dc2626',
                      backgroundColor: '#fff5f5',
                      color: '#991b1b',
                      fontWeight: '800',
                      fontSize: '0.84rem',
                      cursor: 'pointer',
                      minWidth: '132px'
                    }}
                  >
                    <option value="">Ward Name</option>
                    {HOSPITAL_WARDS.map((w) => (
                      <option key={w} value={w}>{w}</option>
                    ))}
                  </select>
                  {selectedWard && (
                    <button
                      type="button"
                      onClick={() => setShowWardIpList((prev) => !prev)}
                      title="Show IP Numbers in selected Ward"
                      style={{
                        padding: '6px 9px',
                        borderRadius: '7px',
                        border: '2px solid #dc2626',
                        backgroundColor: '#dc2626',
                        color: '#ffffff',
                        fontWeight: '800',
                        fontSize: '0.78rem',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px'
                      }}
                    >
                      <Users size={13} />
                      <span>{wardPatients.length}</span>
                      <ChevronDown size={13} />
                    </button>
                  )}
                </div>

                {/* IP Number List Box Popover */}
                {showWardIpList && selectedWard && (
                  <div style={{ position: 'absolute', right: 0, top: 'calc(100% + 6px)', width: '310px', maxHeight: '320px', backgroundColor: '#ffffff', border: '2px solid #dc2626', borderRadius: '10px', boxShadow: '0 14px 30px rgba(0,0,0,0.22)', zIndex: 10040, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                    <div style={{ backgroundColor: '#991b1b', color: '#ffffff', padding: '7px 11px', fontSize: '0.8rem', fontWeight: '800', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span>Ward {selectedWard} — IP Numbers ({wardPatients.length})</span>
                      <button
                        type="button"
                        onClick={() => setShowWardIpList(false)}
                        style={{ background: 'transparent', border: 'none', color: '#ffffff', cursor: 'pointer', fontWeight: '800' }}
                      >
                        ✕
                      </button>
                    </div>
                    <div style={{ overflowY: 'auto', maxHeight: '275px' }}>
                      {loadingWardPatients ? (
                        <div style={{ padding: '14px', textAlign: 'center', fontSize: '0.82rem', color: '#64748b' }}>
                          Loading IP Numbers...
                        </div>
                      ) : wardPatients.length === 0 ? (
                        <div style={{ padding: '14px', textAlign: 'center', fontSize: '0.82rem', color: '#64748b' }}>
                          No patients found in Ward {selectedWard}.
                        </div>
                      ) : (
                        wardPatients.map((wp, idx) => {
                          const isCurrent = wp.patientId === patient?.patientId;
                          return (
                            <button
                              key={wp.id || `${wp.patientId}-${idx}`}
                              type="button"
                              onClick={() => handleSelectPatientFromWardList(wp)}
                              style={{
                                width: '100%',
                                textAlign: 'left',
                                padding: '8px 11px',
                                border: 'none',
                                borderBottom: '1px solid #f1f5f9',
                                backgroundColor: isCurrent ? '#fef9c3' : (idx % 2 === 0 ? '#ffffff' : '#f8fafc'),
                                cursor: 'pointer',
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                gap: '8px'
                              }}
                            >
                              <div>
                                <div style={{ fontFamily: 'monospace', fontWeight: '900', fontSize: '0.86rem', color: '#1d4ed8' }}>
                                  {wp.patientId || '—'}
                                </div>
                                <div style={{ fontSize: '0.78rem', fontWeight: '700', color: '#0f172a' }}>
                                  {wp.patientName || '—'}
                                </div>
                              </div>
                              <span style={{ fontSize: '0.72rem', fontWeight: '700', color: '#475569', whiteSpace: 'nowrap' }}>
                                {wp.age ?? '—'}Y / {wp.gender || '—'}
                              </span>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Form Body */}
          <div style={{ padding: '0.9rem 1rem 1rem', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {loadingPatient ? (
              <div style={{ padding: '2rem', textAlign: 'center', color: '#64748b', fontWeight: '700' }}>
                Loading patient particulars...
              </div>
            ) : (
              <>
                {/* Patient IP No & Full Name Highlight Bar */}
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '12px', justifyContent: 'space-between', padding: '4px 0' }}>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontWeight: '800', fontSize: '0.86rem', color: '#0f2d5c' }}>Patient IP No :</span>
                    <span style={{ backgroundColor: '#fef08a', color: '#1d4ed8', fontFamily: 'monospace', fontWeight: '900', fontSize: '1rem', padding: '4px 12px', borderRadius: '6px', border: '1px solid #fde047' }}>
                      {ipDisplay}
                    </span>
                  </div>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', flex: 1, justifyContent: 'flex-end' }}>
                    <span style={{ fontWeight: '800', fontSize: '0.86rem', color: '#0f2d5c' }}>Patient Full Name :</span>
                    <span style={{ backgroundColor: '#f5d0fe', color: '#1e1b4b', fontWeight: '900', fontSize: '1.12rem', padding: '4px 16px', borderRadius: '6px', border: '1px solid #e879f9', letterSpacing: '0.5px' }}>
                      {nameDisplay}
                    </span>
                  </div>
                </div>

                {/* Discharge Type & Date/Time Row */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#f8fafc', padding: '8px 10px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '7px' }}>
                    <label style={{ fontWeight: '700', fontSize: '0.82rem', color: '#334155', whiteSpace: 'nowrap' }}>Discharge Type :</label>
                    <select
                      value={dischargeType}
                      onChange={(e) => setDischargeType(e.target.value)}
                      style={{ padding: '5px 9px', borderRadius: '6px', border: '1px solid #94a3b8', fontSize: '0.83rem', fontWeight: '700', color: '#0f172a', backgroundColor: '#ffffff' }}
                    >
                      {DISCHARGE_TYPES.map((dt) => <option key={dt} value={dt}>{dt}</option>)}
                    </select>
                  </div>

                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', flexWrap: 'wrap' }}>
                    <label style={{ fontWeight: '700', fontSize: '0.82rem', color: '#334155', whiteSpace: 'nowrap' }}>Discharge Date &amp; Time :</label>
                    <input
                      type="date"
                      value={dischargeDate}
                      onChange={(e) => setDischargeDate(e.target.value)}
                      style={{ padding: '4px 8px', borderRadius: '6px', border: '1px solid #94a3b8', fontSize: '0.82rem', fontWeight: '700', color: '#0f172a' }}
                    />
                    <input
                      type="time"
                      value={dischargeTime}
                      onChange={(e) => setDischargeTime(e.target.value)}
                      style={{ padding: '4px 8px', borderRadius: '6px', border: '1px solid #94a3b8', fontSize: '0.82rem', fontWeight: '700', color: '#0f172a' }}
                    />
                  </div>
                </div>

                {/* 1. PATIENT & CLINICAL DIAGNOSIS PARTICULARS */}
                <div>
                  <div style={{ fontSize: '0.84rem', fontWeight: '900', color: '#1d4ed8', marginBottom: '5px', letterSpacing: '0.3px' }}>
                    1. PATIENT &amp; CLINICAL DIAGNOSIS PARTICULARS
                  </div>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem', border: '1px solid #cbd5e1' }}>
                    <thead>
                      <tr style={{ backgroundColor: '#0f4c9c', color: '#ffffff' }}>
                        <th style={{ padding: '6px 9px', textAlign: 'left', width: '20%' }}>Field</th>
                        <th style={{ padding: '6px 9px', textAlign: 'left', width: '30%' }}>Details</th>
                        <th style={{ padding: '6px 9px', textAlign: 'left', width: '22%' }}>Field</th>
                        <th style={{ padding: '6px 9px', textAlign: 'left', width: '28%' }}>Details</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr style={{ borderBottom: '1px solid #e2e8f0' }}>
                        <td style={{ padding: '6px 9px', fontWeight: '800', color: '#334155', backgroundColor: '#f8fafc' }}>Age / Gender</td>
                        <td style={{ padding: '6px 9px', fontWeight: '700', color: '#0f172a' }}>{ageGenderDisplay}</td>
                        <td style={{ padding: '6px 9px', fontWeight: '800', color: '#334155', backgroundColor: '#f8fafc' }}>Admission Date &amp; Time</td>
                        <td style={{ padding: '6px 9px', fontWeight: '700', color: '#0f172a' }}>{admDateTimeDisplay || '—'}</td>
                      </tr>
                      <tr style={{ borderBottom: '1px solid #e2e8f0' }}>
                        <td style={{ padding: '6px 9px', fontWeight: '800', color: '#334155', backgroundColor: '#f8fafc' }}>IP No / Case Type</td>
                        <td style={{ padding: '6px 9px', fontWeight: '700', color: '#0f172a' }}>{ipDisplay} / {patient?.caseType || 'NON MLC'}</td>
                        <td style={{ padding: '6px 9px', fontWeight: '800', color: '#334155', backgroundColor: '#f8fafc' }}>Admitted Ward</td>
                        <td style={{ padding: '6px 9px', fontWeight: '800', color: '#1d4ed8' }}>{patient?.wardName || '—'}</td>
                      </tr>
                      <tr>
                        <td style={{ padding: '6px 9px', fontWeight: '800', color: '#334155', backgroundColor: '#f8fafc' }}>Mobile / Address</td>
                        <td style={{ padding: '6px 9px', fontWeight: '600', color: '#334155' }}>{patient?.mobileNo || patient?.address || '—'}</td>
                        <td style={{ padding: '6px 9px', fontWeight: '800', color: '#334155', backgroundColor: '#f8fafc' }}>Attender / Relative</td>
                        <td style={{ padding: '6px 9px', fontWeight: '700', color: '#0f172a' }}>{patient?.motherName || '—'}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Condition at Discharge */}
                <div style={{ backgroundColor: '#dcfce7', border: '1px solid #86efac', borderRadius: '8px', padding: '8px 12px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px' }}>
                  <span style={{ fontWeight: '800', fontSize: '0.84rem', color: '#166534' }}>Condition at Discharge :</span>
                  <select
                    value={conditionAtDischarge}
                    onChange={(e) => setConditionAtDischarge(e.target.value)}
                    style={{ padding: '5px 10px', borderRadius: '6px', border: '1.5px solid #16a34a', fontWeight: '700', fontSize: '0.84rem', color: '#0f172a', backgroundColor: '#ffffff', minWidth: '175px' }}
                  >
                    <option value="Stable / Improved">Stable / Improved</option>
                    <option value="Others">Others</option>
                  </select>
                  {conditionAtDischarge === 'Others' && (
                    <input
                      type="text"
                      value={customCondition}
                      onChange={(e) => setCustomCondition(e.target.value)}
                      placeholder="Enter condition (if Others selected)"
                      style={{ flex: 1, minWidth: '180px', padding: '5px 10px', borderRadius: '6px', border: '1.5px solid #1d4ed8', fontSize: '0.84rem', fontWeight: '600', backgroundColor: '#ffffff' }}
                    />
                  )}
                </div>

                {/* CLINICAL SUMMARY REPORT + F2 Autocomplete */}
                <div style={{ border: '1.5px solid #93c5fd', borderRadius: '8px', overflow: 'hidden', backgroundColor: '#ffffff' }}>
                  <div style={{ backgroundColor: '#eff6ff', padding: '6px 10px', borderBottom: '1px solid #bfdbfe', fontWeight: '900', fontSize: '0.84rem', color: '#0f3b7a' }}>
                    CLINICAL SUMMARY REPORT
                  </div>
                  <div style={{ backgroundColor: '#fef9c3', borderBottom: '1px solid #fde047', padding: '6px 10px', fontSize: '0.78rem', fontWeight: '700', color: '#854d0e', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                    <Info size={14} color="#ca8a04" />
                    <span>முன்பே உள்ள வார்த்தைகள் கீழே தோன்றும். தேவையான வார்த்தையை தேர்வுசெய்ய</span>
                    <kbd style={{ backgroundColor: '#1d4ed8', color: '#ffffff', padding: '1px 6px', borderRadius: '4px', fontWeight: '800', fontSize: '0.76rem' }}>F2</kbd>
                    <span>அழுத்தவும்.</span>
                  </div>

                  <div style={{ padding: '8px 10px' }}>
                    <textarea
                      ref={textareaRef}
                      rows={5}
                      value={clinicalSummary}
                      onChange={(e) => setClinicalSummary(e.target.value)}
                      onKeyDown={handleSummaryKeyDown}
                      placeholder="Type clinical summary here... Press F2 to insert the highlighted suggestion below."
                      style={{
                        width: '100%',
                        padding: '8px 10px',
                        borderRadius: '6px',
                        border: '1.5px solid #94a3b8',
                        fontSize: '0.88rem',
                        lineHeight: '1.55',
                        color: '#0f172a',
                        resize: 'vertical',
                        boxSizing: 'border-box',
                        fontFamily: 'inherit'
                      }}
                    />

                    {/* Suggestion List Box + F2 Badge */}
                    <div style={{ marginTop: '6px', display: 'grid', gridTemplateColumns: '1fr auto', gap: '8px', alignItems: 'center' }}>
                      <div style={{ border: '1px solid #93c5fd', borderRadius: '6px', overflow: 'hidden', backgroundColor: '#f8fafc' }}>
                        {filteredSuggestions.map((phrase, idx) => {
                          const active = idx === selectedSuggestionIdx;
                          return (
                            <div
                              key={idx}
                              onClick={() => {
                                setSelectedSuggestionIdx(idx);
                                insertSuggestion(phrase);
                              }}
                              onMouseEnter={() => setSelectedSuggestionIdx(idx)}
                              style={{
                                padding: '5px 10px',
                                fontSize: '0.79rem',
                                fontWeight: active ? '700' : '500',
                                backgroundColor: active ? '#1d4ed8' : 'transparent',
                                color: active ? '#ffffff' : '#1e293b',
                                cursor: 'pointer',
                                borderBottom: idx < filteredSuggestions.length - 1 ? '1px solid #e2e8f0' : 'none',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis'
                              }}
                              title={phrase}
                            >
                              {phrase}
                            </div>
                          );
                        })}
                      </div>

                      <div style={{ backgroundColor: '#fefce8', border: '1px solid #fde047', borderRadius: '8px', padding: '8px 10px', textAlign: 'center', minWidth: '108px' }}>
                        <div style={{ display: 'inline-block', backgroundColor: '#e2e8f0', border: '2px solid #64748b', borderRadius: '5px', padding: '2px 10px', fontWeight: '900', fontSize: '0.82rem', color: '#0f172a', marginBottom: '4px' }}>
                          F2
                        </div>
                        <div style={{ fontSize: '0.7rem', fontWeight: '700', color: '#713f12', lineHeight: '1.25' }}>
                          Press F2 to Insert<br />Selected Suggestion
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Bottom Action Buttons */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', justifyContent: 'space-between', alignItems: 'center', paddingTop: '4px' }}>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={handleClear}
                      style={{ backgroundColor: '#ffffff', color: '#334155', border: '1.5px solid #cbd5e1', borderRadius: '7px', padding: '8px 14px', fontSize: '0.84rem', fontWeight: '700', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                    >
                      <RotateCcw size={15} /> Clear
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveDraft}
                      style={{ backgroundColor: '#1d4ed8', color: '#ffffff', border: 'none', borderRadius: '7px', padding: '8px 16px', fontSize: '0.84rem', fontWeight: '800', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                    >
                      <Save size={15} /> Save Draft
                    </button>
                  </div>

                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      style={{ backgroundColor: '#ffffff', color: '#0f2d5c', border: '1.5px solid #94a3b8', borderRadius: '7px', padding: '8px 14px', fontSize: '0.84rem', fontWeight: '800', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                    >
                      <Printer size={15} /> Print
                    </button>
                    <button
                      type="button"
                      disabled={exportingPdf}
                      onClick={handleDownloadPdf}
                      style={{ backgroundColor: '#16a34a', color: '#ffffff', border: 'none', borderRadius: '7px', padding: '8px 16px', fontSize: '0.84rem', fontWeight: '800', cursor: exportingPdf ? 'wait' : 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px', boxShadow: '0 2px 8px rgba(22, 163, 74, 0.3)' }}
                    >
                      <Download size={15} />
                      <span>{exportingPdf ? 'Generating PDF...' : `Download PDF (${ipDisplay}.pdf)`}</span>
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {/* ================= RIGHT PANE: LIVE A4 PREVIEW (PAGE 1 & PAGE 2) ================= */}
        <div className="ds-print-area" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {/* PAGE 1 (A4) */}
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
            <div
              ref={page1Ref}
              className="ds-a4-card"
              style={{
                flex: 1,
                backgroundColor: '#ffffff',
                borderRadius: '10px',
                border: '1.5px solid #94a3b8',
                boxShadow: '0 6px 20px rgba(15, 23, 42, 0.12)',
                padding: '16px 18px',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px'
              }}
            >
              {/* A4 Header */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', borderBottom: '2px solid #0f3b7a', paddingBottom: '8px' }}>
                <img src="/new_logo.jpg" alt="Logo" style={{ width: '40px', height: '40px', borderRadius: '50%', objectFit: 'cover' }} />
                <div style={{ flex: 1, textAlign: 'center', paddingRight: '36px' }}>
                  <div style={{ fontSize: '1rem', fontWeight: '900', color: '#0f2d5c' }}>GOVERNMENT HOSPITAL, VIRUDHACHALAM</div>
                  <div style={{ fontSize: '0.68rem', fontWeight: '700', color: '#475569' }}>DEPARTMENT OF HEALTH &amp; FAMILY WELFARE</div>
                  <div style={{ fontSize: '0.66rem', fontWeight: '700', color: '#475569' }}>GOVERNMENT OF TAMIL NADU</div>
                </div>
              </div>

              {/* Report Banner */}
              <div style={{ backgroundColor: '#e0f2fe', border: '1px solid #7dd3fc', borderRadius: '6px', padding: '5px 8px', textAlign: 'center' }}>
                <div style={{ fontSize: '0.78rem', fontWeight: '900', color: '#0f2d5c' }}>
                  COMPREHENSIVE PATIENT CLINICAL &amp; INPATIENT MEDICAL REPORT
                </div>
                <div style={{ fontSize: '0.74rem', fontWeight: '800', color: '#1d4ed8' }}>
                  – Discharge Summary –
                </div>
              </div>

              {/* Identity Strip */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px', fontSize: '0.76rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                  <strong>Patient IP No :</strong>
                  <span style={{ backgroundColor: '#fef08a', color: '#1d4ed8', fontFamily: 'monospace', fontWeight: '900', padding: '2px 7px', borderRadius: '4px' }}>
                    {ipDisplay}
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '5px', justifyContent: 'flex-end' }}>
                  <strong>Discharge Type :</strong>
                  <span style={{ backgroundColor: '#fce7f3', color: '#831843', fontWeight: '800', padding: '2px 7px', borderRadius: '4px' }}>
                    {dischargeType}
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                  <strong>Patient Full Name :</strong>
                  <span style={{ backgroundColor: '#f5d0fe', color: '#1e1b4b', fontWeight: '900', padding: '2px 8px', borderRadius: '4px', fontSize: '0.82rem' }}>
                    {nameDisplay}
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '5px', justifyContent: 'flex-end' }}>
                  <strong>Discharge Date &amp; Time :</strong>
                  <span style={{ backgroundColor: '#fef9c3', color: '#0f2d5c', fontWeight: '800', padding: '2px 7px', borderRadius: '4px' }}>
                    {disDateDisplay} {disTimeDisplay}
                  </span>
                </div>
              </div>

              {/* Particulars Table */}
              <div>
                <div style={{ fontSize: '0.74rem', fontWeight: '900', color: '#1d4ed8', marginBottom: '3px' }}>
                  1. PATIENT &amp; CLINICAL DIAGNOSIS PARTICULARS
                </div>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.72rem', border: '1px solid #cbd5e1' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#0f4c9c', color: '#ffffff' }}>
                      <th style={{ padding: '4px 6px', textAlign: 'left' }}>Field</th>
                      <th style={{ padding: '4px 6px', textAlign: 'left' }}>Details</th>
                      <th style={{ padding: '4px 6px', textAlign: 'left' }}>Field</th>
                      <th style={{ padding: '4px 6px', textAlign: 'left' }}>Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr style={{ borderBottom: '1px solid #e2e8f0' }}>
                      <td style={{ padding: '4px 6px', fontWeight: '700', backgroundColor: '#f8fafc' }}>Age / Gender</td>
                      <td style={{ padding: '4px 6px', fontWeight: '600' }}>{ageGenderDisplay}</td>
                      <td style={{ padding: '4px 6px', fontWeight: '700', backgroundColor: '#f8fafc' }}>Admission Date &amp; Time</td>
                      <td style={{ padding: '4px 6px', fontWeight: '600' }}>{admDateTimeDisplay || '—'}</td>
                    </tr>
                    <tr style={{ borderBottom: '1px solid #e2e8f0' }}>
                      <td style={{ padding: '4px 6px', fontWeight: '700', backgroundColor: '#f8fafc' }}>IP No / Case Type</td>
                      <td style={{ padding: '4px 6px', fontWeight: '600' }}>{ipDisplay} / {patient?.caseType || 'NON MLC'}</td>
                      <td style={{ padding: '4px 6px', fontWeight: '700', backgroundColor: '#f8fafc' }}>Admitted Ward</td>
                      <td style={{ padding: '4px 6px', fontWeight: '700' }}>{patient?.wardName || '—'}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: '4px 6px', fontWeight: '700', backgroundColor: '#f8fafc' }}>Mobile</td>
                      <td style={{ padding: '4px 6px' }}>{patient?.mobileNo || '—'}</td>
                      <td style={{ padding: '4px 6px', fontWeight: '700', backgroundColor: '#f8fafc' }}>Attender / Relative</td>
                      <td style={{ padding: '4px 6px', fontWeight: '600' }}>{patient?.motherName || '—'}</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Condition Pill */}
              <div style={{ textAlign: 'center' }}>
                <span style={{ display: 'inline-block', backgroundColor: '#dcfce7', border: '1px solid #86efac', color: '#166534', padding: '4px 16px', borderRadius: '6px', fontSize: '0.78rem', fontWeight: '800' }}>
                  Condition at Discharge : <span style={{ color: '#0f172a' }}>{effectiveCondition}</span>
                </span>
              </div>

              {/* Clinical Summary Box */}
              <div style={{ border: '1px solid #93c5fd', borderRadius: '6px', overflow: 'hidden', minHeight: '140px', display: 'flex', flexDirection: 'column' }}>
                <div style={{ backgroundColor: '#eff6ff', padding: '4px 8px', borderBottom: '1px solid #bfdbfe', fontSize: '0.76rem', fontWeight: '900', color: '#0f3b7a' }}>
                  CLINICAL SUMMARY REPORT
                </div>
                <div style={{ padding: '8px 10px', fontSize: '0.77rem', lineHeight: '1.55', color: '#0f172a', whiteSpace: 'pre-wrap', flex: 1 }}>
                  {page1Text || 'Enter clinical summary notes in the left panel...'}
                </div>
              </div>

              {/* Signatures Footer */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', paddingTop: '14px', borderTop: '1px dashed #cbd5e1', fontSize: '0.72rem', color: '#334155' }}>
                <div>
                  <div style={{ fontWeight: '800', color: '#0f172a' }}>Prepared By / Staff Nurse</div>
                  <div style={{ fontSize: '0.66rem', color: '#64748b' }}>Medical Records Section, GH Virudhachalam</div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontWeight: '800', color: '#0f172a' }}>Medical Officer / Duty Doctor</div>
                  <div style={{ fontSize: '0.66rem', color: '#64748b' }}>Generated on : {generatedAt}</div>
                </div>
              </div>
            </div>

            <div className="ds-page-badge" style={{ backgroundColor: '#fce7f3', border: '1.5px solid #f472b6', color: '#9d174d', fontWeight: '800', fontSize: '0.76rem', padding: '6px 8px', borderRadius: '8px', textAlign: 'center', minWidth: '64px', marginTop: '48px' }}>
              Page - 1<br />(A4)
            </div>
          </div>

          {/* PAGE 2 (A4) — Continuation Page (renders automatically when text continues) */}
          {page2Text && (
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
              <div
                ref={page2Ref}
                className="ds-a4-card"
                style={{
                  flex: 1,
                  backgroundColor: '#ffffff',
                  borderRadius: '10px',
                  border: '1.5px solid #94a3b8',
                  boxShadow: '0 6px 20px rgba(15, 23, 42, 0.12)',
                  padding: '16px 18px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', borderBottom: '2px solid #0f3b7a', paddingBottom: '6px' }}>
                  <img src="/new_logo.jpg" alt="Logo" style={{ width: '34px', height: '34px', borderRadius: '50%', objectFit: 'cover' }} />
                  <div style={{ flex: 1, textAlign: 'center', paddingRight: '30px', fontSize: '0.96rem', fontWeight: '900', color: '#0f2d5c' }}>
                    GOVERNMENT HOSPITAL, VIRUDHACHALAM
                  </div>
                </div>

                <div style={{ backgroundColor: '#e0f2fe', border: '1px solid #7dd3fc', borderRadius: '6px', padding: '4px 8px', textAlign: 'center', fontSize: '0.76rem', fontWeight: '900', color: '#0f3b7a' }}>
                  Discharge Summary - Continuation (Page 2)
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.76rem' }}>
                  <div>
                    <strong>IP No :</strong>{' '}
                    <span style={{ backgroundColor: '#fef08a', color: '#1d4ed8', fontFamily: 'monospace', fontWeight: '900', padding: '2px 7px', borderRadius: '4px' }}>
                      {ipDisplay}
                    </span>
                  </div>
                  <div>
                    <strong>Patient Name :</strong>{' '}
                    <span style={{ backgroundColor: '#f5d0fe', color: '#1e1b4b', fontWeight: '900', padding: '2px 8px', borderRadius: '4px' }}>
                      {nameDisplay}
                    </span>
                  </div>
                </div>

                <div style={{ border: '1px solid #93c5fd', borderRadius: '6px', overflow: 'hidden', minHeight: '150px', display: 'flex', flexDirection: 'column' }}>
                  <div style={{ backgroundColor: '#eff6ff', padding: '4px 8px', borderBottom: '1px solid #bfdbfe', fontSize: '0.76rem', fontWeight: '900', color: '#0f3b7a' }}>
                    CLINICAL SUMMARY REPORT (Continued...)
                  </div>
                  <div style={{ padding: '8px 10px', fontSize: '0.77rem', lineHeight: '1.55', color: '#0f172a', whiteSpace: 'pre-wrap', flex: 1 }}>
                    {page2Text}
                  </div>
                </div>

                <div style={{ textAlign: 'right', fontSize: '0.72rem', fontWeight: '700', color: '#475569' }}>
                  Page 2 of 2
                </div>
              </div>

              <div className="ds-page-badge" style={{ backgroundColor: '#fce7f3', border: '1.5px solid #f472b6', color: '#9d174d', fontWeight: '800', fontSize: '0.76rem', padding: '6px 8px', borderRadius: '8px', textAlign: 'center', minWidth: '64px', marginTop: '48px' }}>
                Page - 2<br />(A4)
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default DischargeSummaryEntryPage;

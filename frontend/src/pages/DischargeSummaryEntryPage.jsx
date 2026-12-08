import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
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
  CheckCircle2,
  BookOpen,
  Plus,
  Pencil,
  Trash2,
  X,
  Check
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

const DEFAULT_CLINICAL_SENTENCES = [
  { id: 'def-1', sentence: 'The patient showed good clinical improvement.', status: 'Active' },
  { id: 'def-2', sentence: 'The patient is advised to continue the prescribed medications.', status: 'Active' },
  { id: 'def-3', sentence: 'The patient remained stable and is fit for discharge.', status: 'Active' },
  { id: 'def-4', sentence: 'The patient was treated with appropriate medications.', status: 'Active' },
  { id: 'def-5', sentence: 'The patient is advised to follow up in the concerned OPD.', status: 'Active' },
  { id: 'def-6', sentence: 'The patient was maintained on regular medications and showed significant improvement.', status: 'Active' },
  { id: 'def-7', sentence: 'Vital signs were stable throughout the stay. The patient tolerated feeds well and had no new complaints.', status: 'Active' },
  { id: 'def-8', sentence: 'The patient is advised to continue the prescribed medications, maintain diet as advised and follow up in the concerned OPD after 7 days.', status: 'Active' },
  { id: 'def-9', sentence: 'All routine investigations were done and found to be within normal limits.', status: 'Active' },
  { id: 'def-10', sentence: 'IV fluids, antibiotics, and supportive treatment were administered.', status: 'Active' }
];

const SENTENCES_LOCAL_KEY = 'ghvdm_clinical_sentence_master_v2';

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
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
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

// Extract ONLY a single sentence for F3 insertion (matches partial word if multi-sentence, else first sentence)
const extractSingleSentence = (fullText, partialWord = '') => {
  const clean = String(fullText || '').trim();
  if (!clean) return '';
  const parts = clean
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length <= 1) return clean;
  if (partialWord) {
    const lower = partialWord.toLowerCase();
    const matched = parts.find((p) => p.toLowerCase().includes(lower));
    if (matched) return matched;
  }
  return parts[0];
};

const splitSummaryForPages = (text) => {
  const clean = (text || '').trim();
  if (!clean) return { page1: '', page2: '' };

  const MAX_PAGE1_CHARS = 760;
  const MAX_PAGE1_LINES = 11;
  const lines = clean.split('\n');

  const p1Lines = [];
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
  const [loadingPatient, setLoadingPatient] = useState(!initialPatient);

  // Ward Name + Full IP Number dropdown state
  const [selectedWard, setSelectedWard] = useState(initialPatient?.wardName || '');
  const [wardPatients, setWardPatients] = useState([]);
  const [loadingWardPatients, setLoadingWardPatients] = useState(false);

  // Form fields
  const [dischargeType, setDischargeType] = useState('Normal Discharge');
  const [dischargeDate, setDischargeDate] = useState(getTodayIsoDate());
  const [dischargeTime, setDischargeTime] = useState(getCurrentTime24());
  const [conditionAtDischarge, setConditionAtDischarge] = useState('Stable / Improved');
  const [customCondition, setCustomCondition] = useState('');
  const [clinicalSummary, setClinicalSummary] = useState('');

  // Sentence Master (DB-backed with localStorage mirror)
  const [sentenceMaster, setSentenceMaster] = useState(() => {
    try {
      const raw = localStorage.getItem(SENTENCES_LOCAL_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    } catch {}
    return DEFAULT_CLINICAL_SENTENCES;
  });
  const [showSentenceMasterModal, setShowSentenceMasterModal] = useState(false);
  const [newSentenceText, setNewSentenceText] = useState('');
  const [newSentenceStatus, setNewSentenceStatus] = useState('Active');
  const [sentenceMasterError, setSentenceMasterError] = useState('');
  const [sentenceMasterBusy, setSentenceMasterBusy] = useState(false);
  const [editingSentenceId, setEditingSentenceId] = useState(null);
  const [editingSentenceText, setEditingSentenceText] = useState('');
  const [editingSentenceStatus, setEditingSentenceStatus] = useState('Active');

  // F2 / F3 Suggestion state + cursor tracking
  const [selectedSuggestionIdx, setSelectedSuggestionIdx] = useState(0);
  const [cursorPos, setCursorPos] = useState(0);
  const textareaRef = useRef(null);

  // Toast / PDF state
  const [toastMsg, setToastMsg] = useState('');
  const [exportingPdf, setExportingPdf] = useState(false);
  const page1Ref = useRef(null);
  const page2Ref = useRef(null);

  const showToast = useCallback((msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 3000);
  }, []);

  // Load Sentence Master from PostgreSQL backend
  const fetchSentenceMaster = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/patients/clinical-sentences`);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data) && data.length > 0) {
          setSentenceMaster(data);
          localStorage.setItem(SENTENCES_LOCAL_KEY, JSON.stringify(data));
        }
      }
    } catch (err) {
      console.error('Failed to fetch Sentence Master:', err);
    }
  }, []);

  useEffect(() => {
    fetchSentenceMaster();
  }, [fetchSentenceMaster]);

  // Load initial patient (by route param or latest active patient)
  useEffect(() => {
    if (patient) {
      setLoadingPatient(false);
      return;
    }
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
        console.error('Error loading initial patient:', err);
      } finally {
        setLoadingPatient(false);
      }
    };
    loadInitial();
  }, [routePatientId, patient]);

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

  // Fetch full IP numbers for the selected ward
  const fetchWardPatients = useCallback(async (wardName) => {
    if (!wardName) {
      setWardPatients([]);
      return;
    }
    setLoadingWardPatients(true);
    try {
      let res = await fetch(`${API_BASE_URL}/api/patients/portal-search?scope=ACTIVE&field=wardName&query=${encodeURIComponent(wardName)}&sort=LATEST&size=200`);
      let list = [];
      if (res.ok) {
        const data = await res.json();
        list = Array.isArray(data.content) ? data.content : [];
      }
      if (list.length === 0) {
        const resAll = await fetch(`${API_BASE_URL}/api/patients/portal-search?scope=ALL&field=wardName&query=${encodeURIComponent(wardName)}&sort=LATEST&size=200`);
        if (resAll.ok) {
          const dataAll = await resAll.json();
          list = Array.isArray(dataAll.content) ? dataAll.content : [];
        }
      }
      setWardPatients(list);
    } catch (err) {
      console.error('Error fetching ward IP numbers:', err);
      setWardPatients([]);
    } finally {
      setLoadingWardPatients(false);
    }
  }, []);

  useEffect(() => {
    if (selectedWard) {
      fetchWardPatients(selectedWard);
    }
  }, [selectedWard, fetchWardPatients]);

  const handleWardSelectChange = (ward) => {
    setSelectedWard(ward);
    if (!ward) {
      setWardPatients([]);
    }
  };

  const handleIpSelectChange = (ipValue) => {
    if (!ipValue) return;
    const found = wardPatients.find((wp) => String(wp.patientId) === String(ipValue));
    if (found) {
      setPatient(found);
      if (location.pathname.startsWith('/discharge-summary-entry')) {
        navigate(`/discharge-summary-entry/${encodeURIComponent(found.patientId)}`, { replace: true, state: { patient: found } });
      }
    }
  };

  // Active sentences only for F2 / F3 suggestions
  const activeSentences = useMemo(
    () => sentenceMaster.filter((s) => String(s.status || 'Active').toLowerCase() === 'active').map((s) => s.sentence),
    [sentenceMaster]
  );

  // Extract partial word/fragment right before cursor for live matching
  const currentTypingToken = useMemo(() => {
    const pos = Math.min(cursorPos, clinicalSummary.length);
    const before = clinicalSummary.slice(0, pos);
    const m = before.match(/([A-Za-z0-9\u0B80-\u0BFF]+)$/);
    return m ? m[1] : '';
  }, [clinicalSummary, cursorPos]);

  const filteredSuggestions = useMemo(() => {
    if (!currentTypingToken) return activeSentences.slice(0, 8);
    const lower = currentTypingToken.toLowerCase();
    const startsWithMatches = activeSentences.filter((s) => s.toLowerCase().startsWith(lower));
    const wordMatches = activeSentences.filter(
      (s) => !s.toLowerCase().startsWith(lower) && s.toLowerCase().includes(lower)
    );
    const combined = [...startsWithMatches, ...wordMatches];
    return (combined.length > 0 ? combined : activeSentences).slice(0, 8);
  }, [activeSentences, currentTypingToken]);

  useEffect(() => {
    if (selectedSuggestionIdx >= filteredSuggestions.length) {
      setSelectedSuggestionIdx(0);
    }
  }, [filteredSuggestions.length, selectedSuggestionIdx]);

  // Core Cursor-Exact Insertion for BOTH F2 (full sentence) and F3 (single sentence)
  const insertAtCursor = useCallback((mode) => {
    const chosen = filteredSuggestions[selectedSuggestionIdx] || filteredSuggestions[0];
    if (!chosen) return;

    const el = textareaRef.current;
    const currentText = clinicalSummary || '';
    const selStart = el && typeof el.selectionStart === 'number' ? el.selectionStart : currentText.length;
    const selEnd = el && typeof el.selectionEnd === 'number' ? el.selectionEnd : selStart;

    const beforeCursor = currentText.slice(0, selStart);
    const afterCursor = currentText.slice(selEnd);

    // Check if there is a partial word directly before cursor (e.g. "Cont") that matches inside the chosen sentence
    const partialMatch = beforeCursor.match(/([A-Za-z0-9\u0B80-\u0BFF]+)$/);
    const partialWord = partialMatch ? partialMatch[1] : '';

    const textToInsert = mode === 'SINGLE'
      ? extractSingleSentence(chosen, partialWord)
      : chosen;

    let cleanBefore = beforeCursor;
    if (partialWord && textToInsert.toLowerCase().includes(partialWord.toLowerCase())) {
      // Replace ONLY the partial trigger word right before cursor; never delete existing sentences!
      cleanBefore = beforeCursor.slice(0, beforeCursor.length - partialWord.length);
    }

    const needsLeadingSpace =
      cleanBefore.length > 0 &&
      !/[\s\n]$/.test(cleanBefore) &&
      !/^[\s.,;:]/.test(textToInsert);

    const needsTrailingSpace =
      afterCursor.length > 0 &&
      !/^[\s\n.,;:]/.test(afterCursor);

    const insertedChunk = `${needsLeadingSpace ? ' ' : ''}${textToInsert}${needsTrailingSpace ? ' ' : ''}`;
    const updatedText = `${cleanBefore}${insertedChunk}${afterCursor}`;
    const nextCursor = cleanBefore.length + insertedChunk.length;

    setClinicalSummary(updatedText);
    setCursorPos(nextCursor);

    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(nextCursor, nextCursor);
      }
    });
  }, [clinicalSummary, filteredSuggestions, selectedSuggestionIdx]);

  // GLOBAL CAPTURE KEYBOARD HANDLER: F2 (Full Sentence) & F3 (Single Sentence)
  // Blocks browser F3 Find bar, popups, page refresh, and any other shortcut!
  useEffect(() => {
    const onGlobalKeyDown = (e) => {
      if (showSentenceMasterModal) return;
      if (e.key === 'F2' || e.key === 'F3') {
        e.preventDefault();
        e.stopPropagation();
        if (typeof e.stopImmediatePropagation === 'function') {
          e.stopImmediatePropagation();
        }
        insertAtCursor(e.key === 'F3' ? 'SINGLE' : 'FULL');
      }
    };
    window.addEventListener('keydown', onGlobalKeyDown, true);
    return () => window.removeEventListener('keydown', onGlobalKeyDown, true);
  }, [insertAtCursor, showSentenceMasterModal]);

  const handleTextareaKeyDown = (e) => {
    if (e.key === 'F2' || e.key === 'F3') {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (e.key === 'ArrowDown' && e.altKey) {
      e.preventDefault();
      setSelectedSuggestionIdx((prev) => (prev + 1) % Math.max(1, filteredSuggestions.length));
    } else if (e.key === 'ArrowUp' && e.altKey) {
      e.preventDefault();
      setSelectedSuggestionIdx((prev) => (prev - 1 + Math.max(1, filteredSuggestions.length)) % Math.max(1, filteredSuggestions.length));
    }
  };

  // Sentence Master CRUD handlers
  const handleAddSentence = async (e) => {
    e.preventDefault();
    const clean = newSentenceText.trim();
    if (!clean) {
      setSentenceMasterError('Please enter a clinical summary sentence.');
      return;
    }
    const localDup = sentenceMaster.some((s) => String(s.sentence || '').trim().toLowerCase() === clean.toLowerCase());
    if (localDup) {
      setSentenceMasterError('Duplicate sentence already exists in Sentence Master.');
      return;
    }

    setSentenceMasterBusy(true);
    setSentenceMasterError('');
    try {
      const res = await fetch(`${API_BASE_URL}/api/patients/clinical-sentences`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sentence: clean, status: newSentenceStatus })
      });
      if (res.status === 409) {
        const err = await res.json().catch(() => ({}));
        setSentenceMasterError(err.error || 'Duplicate sentence already exists.');
        return;
      }
      if (res.ok) {
        const created = await res.json();
        const updated = [...sentenceMaster, created];
        setSentenceMaster(updated);
        localStorage.setItem(SENTENCES_LOCAL_KEY, JSON.stringify(updated));
        setNewSentenceText('');
        setNewSentenceStatus('Active');
        showToast('Sentence added to Master ✓');
      } else {
        // Local fallback if backend is restarting
        const fallbackItem = { id: `local-${Date.now()}`, sentence: clean, status: newSentenceStatus };
        const updated = [...sentenceMaster, fallbackItem];
        setSentenceMaster(updated);
        localStorage.setItem(SENTENCES_LOCAL_KEY, JSON.stringify(updated));
        setNewSentenceText('');
        showToast('Sentence saved locally ✓');
      }
    } catch {
      const fallbackItem = { id: `local-${Date.now()}`, sentence: clean, status: newSentenceStatus };
      const updated = [...sentenceMaster, fallbackItem];
      setSentenceMaster(updated);
      localStorage.setItem(SENTENCES_LOCAL_KEY, JSON.stringify(updated));
      setNewSentenceText('');
      showToast('Sentence saved locally ✓');
    } finally {
      setSentenceMasterBusy(false);
    }
  };

  const handleStartEditSentence = (item) => {
    setEditingSentenceId(item.id);
    setEditingSentenceText(item.sentence);
    setEditingSentenceStatus(item.status || 'Active');
    setSentenceMasterError('');
  };

  const handleSaveEditSentence = async (id) => {
    const clean = editingSentenceText.trim();
    if (!clean) {
      setSentenceMasterError('Sentence cannot be empty.');
      return;
    }
    const localDup = sentenceMaster.some(
      (s) => String(s.id) !== String(id) && String(s.sentence || '').trim().toLowerCase() === clean.toLowerCase()
    );
    if (localDup) {
      setSentenceMasterError('Duplicate sentence already exists in Sentence Master.');
      return;
    }

    setSentenceMasterBusy(true);
    setSentenceMasterError('');
    try {
      const isNumericId = /^\d+$/.test(String(id));
      if (isNumericId) {
        const res = await fetch(`${API_BASE_URL}/api/patients/clinical-sentences/${id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sentence: clean, status: editingSentenceStatus })
        });
        if (res.status === 409) {
          const err = await res.json().catch(() => ({}));
          setSentenceMasterError(err.error || 'Duplicate sentence already exists.');
          return;
        }
      }
      const updated = sentenceMaster.map((s) =>
        String(s.id) === String(id) ? { ...s, sentence: clean, status: editingSentenceStatus } : s
      );
      setSentenceMaster(updated);
      localStorage.setItem(SENTENCES_LOCAL_KEY, JSON.stringify(updated));
      setEditingSentenceId(null);
      showToast('Sentence updated ✓');
    } catch {
      const updated = sentenceMaster.map((s) =>
        String(s.id) === String(id) ? { ...s, sentence: clean, status: editingSentenceStatus } : s
      );
      setSentenceMaster(updated);
      localStorage.setItem(SENTENCES_LOCAL_KEY, JSON.stringify(updated));
      setEditingSentenceId(null);
    } finally {
      setSentenceMasterBusy(false);
    }
  };

  const handleToggleSentenceStatus = async (item) => {
    const nextStatus = String(item.status || 'Active').toLowerCase() === 'active' ? 'Inactive' : 'Active';
    try {
      if (/^\d+$/.test(String(item.id))) {
        await fetch(`${API_BASE_URL}/api/patients/clinical-sentences/${item.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sentence: item.sentence, status: nextStatus })
        });
      }
    } catch {}
    const updated = sentenceMaster.map((s) =>
      String(s.id) === String(item.id) ? { ...s, status: nextStatus } : s
    );
    setSentenceMaster(updated);
    localStorage.setItem(SENTENCES_LOCAL_KEY, JSON.stringify(updated));
  };

  const handleDeleteSentence = async (id) => {
    try {
      if (/^\d+$/.test(String(id))) {
        await fetch(`${API_BASE_URL}/api/patients/clinical-sentences/${id}`, { method: 'DELETE' });
      }
    } catch {}
    const updated = sentenceMaster.filter((s) => String(s.id) !== String(id));
    setSentenceMaster(updated);
    localStorage.setItem(SENTENCES_LOCAL_KEY, JSON.stringify(updated));
    showToast('Sentence deleted ✓');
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
      showToast(`Draft saved for ${patient.patientId} ✓`);
    } catch (err) {
      console.error('Save draft error:', err);
      showToast('Failed to save draft.');
    }
  };

  const handleClear = () => {
    setClinicalSummary('');
    setCursorPos(0);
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

      <div style={{ maxWidth: '1660px', margin: '0 auto', display: 'grid', gridTemplateColumns: 'minmax(540px, 1.08fr) minmax(480px, 0.92fr)', gap: '14px', alignItems: 'start' }}>
        {/* ================= LEFT PANE: DISCHARGE SUMMARY ENTRY ================= */}
        <div style={{ backgroundColor: '#ffffff', borderRadius: '12px', border: '1.5px solid #93c5fd', boxShadow: '0 8px 24px rgba(15, 45, 92, 0.12)', overflow: 'visible' }}>
          {/* Top Hospital Banner */}
          <div style={{ padding: '0.8rem 1rem 0.7rem', borderBottom: '1px solid #e2e8f0', background: 'linear-gradient(180deg, #eff6ff 0%, #ffffff 100%)', borderRadius: '12px 12px 0 0' }}>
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

            {/* Action Row: Back to Patient Search | Title Pill | Ward Name + FULL IP Number Select */}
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

              <div style={{ backgroundColor: '#0f3b7a', color: '#ffffff', padding: '6px 16px', borderRadius: '8px', fontSize: '0.88rem', fontWeight: '800', letterSpacing: '0.3px' }}>
                Discharge Summary Entry
              </div>

              {/* Ward Name + FULL IP NUMBER LIST BOX (Never truncated!) */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                <select
                  value={selectedWard}
                  onChange={(e) => handleWardSelectChange(e.target.value)}
                  title="Select Ward Name"
                  style={{
                    padding: '6px 10px',
                    borderRadius: '7px',
                    border: '2px solid #dc2626',
                    backgroundColor: '#fff5f5',
                    color: '#991b1b',
                    fontWeight: '800',
                    fontSize: '0.85rem',
                    cursor: 'pointer',
                    minWidth: '105px'
                  }}
                >
                  <option value="">Ward Name</option>
                  {HOSPITAL_WARDS.map((w) => (
                    <option key={w} value={w}>{w}</option>
                  ))}
                </select>

                <select
                  value={patient?.patientId || ''}
                  onChange={(e) => handleIpSelectChange(e.target.value)}
                  disabled={!selectedWard || loadingWardPatients}
                  title="Full Patient IP Number List for selected Ward"
                  style={{
                    padding: '6px 12px',
                    borderRadius: '7px',
                    border: '2px solid #1d4ed8',
                    backgroundColor: '#eff6ff',
                    color: '#0f172a',
                    fontFamily: 'monospace',
                    fontWeight: '900',
                    fontSize: '0.92rem',
                    cursor: selectedWard ? 'pointer' : 'not-allowed',
                    minWidth: '225px',
                    maxWidth: '300px'
                  }}
                >
                  {loadingWardPatients ? (
                    <option value="">Loading IP Numbers...</option>
                  ) : !selectedWard ? (
                    <option value="">-- Select Ward First --</option>
                  ) : wardPatients.length === 0 ? (
                    <option value="">No IP Numbers in {selectedWard}</option>
                  ) : (
                    <>
                      {patient?.patientId && !wardPatients.some((wp) => String(wp.patientId) === String(patient.patientId)) && (
                        <option value={patient.patientId}>
                          {patient.patientId} — {patient.patientName || ''}
                        </option>
                      )}
                      {wardPatients.map((wp, idx) => (
                        <option key={wp.id || `${wp.patientId}-${idx}`} value={wp.patientId || ''}>
                          {wp.patientId} — {wp.patientName || ''}
                        </option>
                      ))}
                    </>
                  )}
                </select>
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
                {/* EXTRA LARGE PATIENT IP NUMBER & PATIENT FULL NAME */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', alignItems: 'stretch' }}>
                  <div style={{ backgroundColor: '#fef9c3', border: '2px solid #eab308', borderRadius: '10px', padding: '8px 14px', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                    <span style={{ fontSize: '0.72rem', fontWeight: '900', color: '#854d0e', letterSpacing: '0.6px', textTransform: 'uppercase' }}>
                      PATIENT IP NUMBER
                    </span>
                    <span style={{ fontFamily: 'monospace', fontSize: '1.65rem', fontWeight: '900', color: '#0f172a', letterSpacing: '0.8px', lineHeight: '1.2', whiteSpace: 'nowrap', marginTop: '2px' }}>
                      {ipDisplay}
                    </span>
                  </div>

                  <div style={{ backgroundColor: '#f5d0fe', border: '2px solid #c026d3', borderRadius: '10px', padding: '8px 14px', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                    <span style={{ fontSize: '0.72rem', fontWeight: '900', color: '#701a75', letterSpacing: '0.6px', textTransform: 'uppercase' }}>
                      PATIENT FULL NAME
                    </span>
                    <span style={{ fontSize: '1.38rem', fontWeight: '900', color: '#1e1b4b', letterSpacing: '0.4px', lineHeight: '1.2', wordBreak: 'break-word', marginTop: '2px' }}>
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

                {/* CLINICAL SUMMARY REPORT + F2 / F3 + SENTENCE MASTER */}
                <div style={{ border: '1.5px solid #93c5fd', borderRadius: '8px', overflow: 'hidden', backgroundColor: '#ffffff' }}>
                  <div style={{ backgroundColor: '#eff6ff', padding: '6px 10px', borderBottom: '1px solid #bfdbfe', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                    <span style={{ fontWeight: '900', fontSize: '0.84rem', color: '#0f3b7a' }}>
                      CLINICAL SUMMARY REPORT
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSentenceMasterError('');
                        setShowSentenceMasterModal(true);
                      }}
                      style={{
                        backgroundColor: '#7c3aed',
                        color: '#ffffff',
                        border: 'none',
                        borderRadius: '6px',
                        padding: '4px 10px',
                        fontSize: '0.76rem',
                        fontWeight: '800',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px'
                      }}
                    >
                      <BookOpen size={13} /> Sentence Master ({activeSentences.length})
                    </button>
                  </div>

                  <div style={{ backgroundColor: '#fef9c3', borderBottom: '1px solid #fde047', padding: '6px 10px', fontSize: '0.77rem', fontWeight: '700', color: '#854d0e', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                    <Info size={14} color="#ca8a04" />
                    <span>முழு வாக்கியம்:</span>
                    <kbd style={{ backgroundColor: '#1d4ed8', color: '#ffffff', padding: '1px 6px', borderRadius: '4px', fontWeight: '800', fontSize: '0.75rem' }}>F2</kbd>
                    <span>| ஒரு வாக்கியம் மட்டும்:</span>
                    <kbd style={{ backgroundColor: '#7c3aed', color: '#ffffff', padding: '1px 6px', borderRadius: '4px', fontWeight: '800', fontSize: '0.75rem' }}>F3</kbd>
                    <span>(Cursor இருக்கும் இடத்தில் மட்டுமே Insert ஆகும்)</span>
                  </div>

                  <div style={{ padding: '8px 10px' }}>
                    <textarea
                      ref={textareaRef}
                      rows={5}
                      value={clinicalSummary}
                      onChange={(e) => {
                        setClinicalSummary(e.target.value);
                        setCursorPos(e.target.selectionStart || 0);
                      }}
                      onClick={(e) => setCursorPos(e.target.selectionStart || 0)}
                      onKeyUp={(e) => setCursorPos(e.target.selectionStart || 0)}
                      onKeyDown={handleTextareaKeyDown}
                      placeholder="Type clinical summary here... Press F2 (Full Sentence) or F3 (Single Sentence) to insert at cursor."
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

                    {/* Suggestion List Box + F2 / F3 Quick Buttons */}
                    <div style={{ marginTop: '6px', display: 'grid', gridTemplateColumns: '1fr auto', gap: '8px', alignItems: 'stretch' }}>
                      <div style={{ border: '1px solid #93c5fd', borderRadius: '6px', overflow: 'hidden', backgroundColor: '#f8fafc', maxHeight: '152px', overflowY: 'auto' }}>
                        {filteredSuggestions.length === 0 ? (
                          <div style={{ padding: '10px', fontSize: '0.78rem', color: '#64748b' }}>
                            No Active sentences in Sentence Master. Click "Sentence Master" to add.
                          </div>
                        ) : (
                          filteredSuggestions.map((phrase, idx) => {
                            const active = idx === selectedSuggestionIdx;
                            return (
                              <div
                                key={idx}
                                onMouseDown={(e) => {
                                  // Prevent textarea blur so cursor position stays intact!
                                  e.preventDefault();
                                  setSelectedSuggestionIdx(idx);
                                }}
                                onDoubleClick={(e) => {
                                  e.preventDefault();
                                  setSelectedSuggestionIdx(idx);
                                  insertAtCursor('FULL');
                                }}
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
                          })
                        )}
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', minWidth: '122px' }}>
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            insertAtCursor('FULL');
                          }}
                          style={{
                            flex: 1,
                            backgroundColor: '#eff6ff',
                            border: '1.5px solid #1d4ed8',
                            borderRadius: '7px',
                            padding: '6px 8px',
                            cursor: 'pointer',
                            textAlign: 'center'
                          }}
                        >
                          <div style={{ display: 'inline-block', backgroundColor: '#1d4ed8', color: '#ffffff', borderRadius: '4px', padding: '1px 8px', fontWeight: '900', fontSize: '0.78rem' }}>
                            F2
                          </div>
                          <div style={{ fontSize: '0.68rem', fontWeight: '800', color: '#1e3a8a', marginTop: '2px' }}>
                            Full Sentence
                          </div>
                        </button>

                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            insertAtCursor('SINGLE');
                          }}
                          style={{
                            flex: 1,
                            backgroundColor: '#f5f3ff',
                            border: '1.5px solid #7c3aed',
                            borderRadius: '7px',
                            padding: '6px 8px',
                            cursor: 'pointer',
                            textAlign: 'center'
                          }}
                        >
                          <div style={{ display: 'inline-block', backgroundColor: '#7c3aed', color: '#ffffff', borderRadius: '4px', padding: '1px 8px', fontWeight: '900', fontSize: '0.78rem' }}>
                            F3
                          </div>
                          <div style={{ fontSize: '0.68rem', fontWeight: '800', color: '#5b21b6', marginTop: '2px' }}>
                            Single Sentence
                          </div>
                        </button>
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

              {/* PDF PATIENT DETAILS DESIGN: Top Row = Extra-Large IP Number (Left) + Extra-Large Full Name (Right) */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                <div style={{ backgroundColor: '#fef08a', border: '2px solid #eab308', borderRadius: '8px', padding: '6px 10px' }}>
                  <div style={{ fontSize: '0.64rem', fontWeight: '900', color: '#854d0e', letterSpacing: '0.6px' }}>
                    PATIENT IP NUMBER
                  </div>
                  <div style={{ fontFamily: 'monospace', fontSize: '1.45rem', fontWeight: '900', color: '#0f172a', letterSpacing: '0.7px', lineHeight: '1.18', whiteSpace: 'nowrap', marginTop: '2px' }}>
                    {ipDisplay}
                  </div>
                </div>

                <div style={{ backgroundColor: '#f5d0fe', border: '2px solid #c026d3', borderRadius: '8px', padding: '6px 10px' }}>
                  <div style={{ fontSize: '0.64rem', fontWeight: '900', color: '#701a75', letterSpacing: '0.6px' }}>
                    PATIENT FULL NAME
                  </div>
                  <div style={{ fontSize: '1.28rem', fontWeight: '900', color: '#1e1b4b', letterSpacing: '0.4px', lineHeight: '1.18', wordBreak: 'break-word', marginTop: '2px' }}>
                    {nameDisplay}
                  </div>
                </div>
              </div>

              {/* Next Row (Directly BELOW IP Number & Full Name): Discharge Type (Left) + Discharge Date & Time (Right) */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', padding: '5px 8px', backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '0.76rem' }}>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <strong style={{ color: '#0f2d5c' }}>Discharge Type :</strong>
                  <span style={{ backgroundColor: '#fce7f3', color: '#831843', border: '1px solid #f472b6', fontWeight: '900', padding: '2px 9px', borderRadius: '5px' }}>
                    {dischargeType}
                  </span>
                </div>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <strong style={{ color: '#0f2d5c' }}>Discharge Date &amp; Time :</strong>
                  <span style={{ backgroundColor: '#fef9c3', color: '#0f2d5c', border: '1px solid #fde047', fontWeight: '800', padding: '2px 8px', borderRadius: '5px' }}>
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

          {/* PAGE 2 (A4) — Continuation Page */}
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

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                  <div style={{ backgroundColor: '#fef08a', border: '2px solid #eab308', borderRadius: '6px', padding: '4px 8px' }}>
                    <span style={{ fontSize: '0.62rem', fontWeight: '900', color: '#854d0e' }}>PATIENT IP NUMBER: </span>
                    <span style={{ fontFamily: 'monospace', fontSize: '1.05rem', fontWeight: '900', color: '#0f172a' }}>{ipDisplay}</span>
                  </div>
                  <div style={{ backgroundColor: '#f5d0fe', border: '2px solid #c026d3', borderRadius: '6px', padding: '4px 8px' }}>
                    <span style={{ fontSize: '0.62rem', fontWeight: '900', color: '#701a75' }}>PATIENT FULL NAME: </span>
                    <span style={{ fontSize: '1rem', fontWeight: '900', color: '#1e1b4b' }}>{nameDisplay}</span>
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

      {/* ================= CLINICAL SUMMARY SENTENCE MASTER MODAL ================= */}
      {showSentenceMasterModal && (
        <div
          onClick={() => setShowSentenceMasterModal(false)}
          style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.72)', zIndex: 10070, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ backgroundColor: '#ffffff', borderRadius: '12px', maxWidth: '880px', width: '96%', maxHeight: '88vh', display: 'flex', flexDirection: 'column', overflow: 'hidden', border: '2px solid #7c3aed', boxShadow: '0 20px 50px rgba(0,0,0,0.35)' }}
          >
            {/* Modal Header */}
            <div style={{ background: 'linear-gradient(135deg, #5b21b6 0%, #7c3aed 100%)', color: '#ffffff', padding: '0.9rem 1.25rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: '900', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <BookOpen size={18} /> Clinical Summary — Sentence Master (F2 / F3)
                </h3>
                <div style={{ fontSize: '0.76rem', color: '#ede9fe', marginTop: '2px' }}>
                  Add, Edit, Delete, or Toggle Active/Inactive clinical sentences. Active sentences appear in F2 &amp; F3 suggestions.
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowSentenceMasterModal(false)}
                style={{ background: 'rgba(255,255,255,0.2)', border: 'none', color: '#ffffff', width: '32px', height: '32px', borderRadius: '6px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <X size={18} />
              </button>
            </div>

            {/* Add New Sentence Form */}
            <form onSubmit={handleAddSentence} style={{ padding: '0.9rem 1.25rem', backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
              <input
                type="text"
                value={newSentenceText}
                onChange={(e) => {
                  setNewSentenceText(e.target.value);
                  if (sentenceMasterError) setSentenceMasterError('');
                }}
                placeholder="Enter new Clinical Summary sentence..."
                style={{ flex: '1 1 360px', padding: '8px 11px', borderRadius: '7px', border: '1.5px solid #a78bfa', fontSize: '0.88rem', fontWeight: '600' }}
              />
              <select
                value={newSentenceStatus}
                onChange={(e) => setNewSentenceStatus(e.target.value)}
                style={{ padding: '8px 10px', borderRadius: '7px', border: '1.5px solid #cbd5e1', fontSize: '0.85rem', fontWeight: '700' }}
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
              <button
                type="submit"
                disabled={sentenceMasterBusy}
                style={{ backgroundColor: '#7c3aed', color: '#ffffff', border: 'none', borderRadius: '7px', padding: '8px 15px', fontSize: '0.85rem', fontWeight: '800', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
              >
                <Plus size={15} /> Add Sentence
              </button>
              {sentenceMasterError && (
                <div style={{ width: '100%', color: '#b91c1c', backgroundColor: '#fef2f2', border: '1px solid #fca5a5', borderRadius: '6px', padding: '6px 10px', fontSize: '0.8rem', fontWeight: '700' }}>
                  ⚠️ {sentenceMasterError}
                </div>
              )}
            </form>

            {/* Sentence Master Table */}
            <div style={{ flex: 1, overflowY: 'auto', padding: '0.9rem 1.25rem' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem', textAlign: 'left', border: '1px solid #cbd5e1' }}>
                <thead>
                  <tr style={{ backgroundColor: '#0f2d5c', color: '#ffffff' }}>
                    <th style={{ padding: '8px 10px', width: '60px', textAlign: 'center' }}>Sl.No</th>
                    <th style={{ padding: '8px 10px' }}>Sentence / Clinical Summary</th>
                    <th style={{ padding: '8px 10px', width: '115px', textAlign: 'center' }}>Status</th>
                    <th style={{ padding: '8px 10px', width: '150px', textAlign: 'center' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {sentenceMaster.map((item, idx) => {
                    const isEditing = String(editingSentenceId) === String(item.id);
                    const isActive = String(item.status || 'Active').toLowerCase() === 'active';
                    return (
                      <tr key={item.id || idx} style={{ borderBottom: '1px solid #e2e8f0', backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                        <td style={{ padding: '8px 10px', textAlign: 'center', fontWeight: '700', color: '#64748b' }}>
                          {idx + 1}
                        </td>
                        <td style={{ padding: '8px 10px' }}>
                          {isEditing ? (
                            <input
                              type="text"
                              value={editingSentenceText}
                              onChange={(e) => setEditingSentenceText(e.target.value)}
                              style={{ width: '100%', padding: '5px 8px', borderRadius: '5px', border: '1.5px solid #2563eb', fontSize: '0.84rem', fontWeight: '600', boxSizing: 'border-box' }}
                            />
                          ) : (
                            <span style={{ fontWeight: '600', color: '#0f172a' }}>{item.sentence}</span>
                          )}
                        </td>
                        <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                          {isEditing ? (
                            <select
                              value={editingSentenceStatus}
                              onChange={(e) => setEditingSentenceStatus(e.target.value)}
                              style={{ padding: '4px 7px', borderRadius: '5px', border: '1px solid #94a3b8', fontSize: '0.8rem', fontWeight: '700' }}
                            >
                              <option value="Active">Active</option>
                              <option value="Inactive">Inactive</option>
                            </select>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleToggleSentenceStatus(item)}
                              title="Click to toggle Active / Inactive"
                              style={{
                                backgroundColor: isActive ? '#dcfce7' : '#f1f5f9',
                                color: isActive ? '#166534' : '#64748b',
                                border: `1px solid ${isActive ? '#86efac' : '#cbd5e1'}`,
                                padding: '3px 10px',
                                borderRadius: '999px',
                                fontSize: '0.75rem',
                                fontWeight: '800',
                                cursor: 'pointer'
                              }}
                            >
                              {isActive ? 'Active' : 'Inactive'}
                            </button>
                          )}
                        </td>
                        <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                          {isEditing ? (
                            <div style={{ display: 'inline-flex', gap: '5px' }}>
                              <button
                                type="button"
                                onClick={() => handleSaveEditSentence(item.id)}
                                style={{ backgroundColor: '#16a34a', color: '#ffffff', border: 'none', borderRadius: '5px', padding: '4px 9px', fontSize: '0.76rem', fontWeight: '700', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '3px' }}
                              >
                                <Check size={13} /> Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingSentenceId(null)}
                                style={{ backgroundColor: '#64748b', color: '#ffffff', border: 'none', borderRadius: '5px', padding: '4px 8px', fontSize: '0.76rem', fontWeight: '700', cursor: 'pointer' }}
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div style={{ display: 'inline-flex', gap: '6px' }}>
                              <button
                                type="button"
                                onClick={() => handleStartEditSentence(item)}
                                style={{ backgroundColor: '#eff6ff', color: '#1d4ed8', border: '1px solid #93c5fd', borderRadius: '5px', padding: '4px 9px', fontSize: '0.76rem', fontWeight: '700', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                              >
                                <Pencil size={12} /> Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteSentence(item.id)}
                                style={{ backgroundColor: '#fef2f2', color: '#dc2626', border: '1px solid #fca5a5', borderRadius: '5px', padding: '4px 9px', fontSize: '0.76rem', fontWeight: '700', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                              >
                                <Trash2 size={12} /> Delete
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div style={{ padding: '0.75rem 1.25rem', backgroundColor: '#f1f5f9', borderTop: '1px solid #cbd5e1', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.8rem', fontWeight: '700', color: '#475569' }}>
                Total: {sentenceMaster.length} sentences ({activeSentences.length} Active)
              </span>
              <button
                type="button"
                onClick={() => setShowSentenceMasterModal(false)}
                style={{ backgroundColor: '#475569', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '6px 16px', fontSize: '0.84rem', fontWeight: '700', cursor: 'pointer' }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default DischargeSummaryEntryPage;

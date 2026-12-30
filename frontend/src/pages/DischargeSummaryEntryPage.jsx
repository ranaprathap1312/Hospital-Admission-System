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
  Check,
  AlertCircle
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

const DISCHARGE_ENTRY_OPTIONS = [
  { key: 'N', label: 'Normal', apiType: 'Normal', summaryType: 'Normal Discharge', bg: '#dcfce7', border: '#22c55e', activeBg: '#16a34a', text: '#166534' },
  { key: 'D', label: 'Death', apiType: 'Death', summaryType: 'Expired / Death', bg: '#fee2e2', border: '#ef4444', activeBg: '#dc2626', text: '#991b1b' },
  { key: 'R', label: 'Refer / Transfer', apiType: 'Refer / Transfer', summaryType: 'Referred to Higher Center', bg: '#fef3c7', border: '#f59e0b', activeBg: '#d97706', text: '#92400e' },
  { key: 'A', label: 'Abscondent', apiType: 'Abscondent', summaryType: 'Absconded', bg: '#f3e8ff', border: '#a855f7', activeBg: '#9333ea', text: '#6b21a8' }
];

const computeDestinationTable = (apiDischargeType, caseType, ward) => {
  if (apiDischargeType === 'Death' || apiDischargeType === 'Expired / Death') return 'death_discharge';
  if (String(caseType || '').toUpperCase() === 'MLC') return 'mlc_discharge';
  if (['LWD', 'CH-M', 'CH-F', 'PS2', 'Labour Ward', 'CH-Children Ward', 'SNCU', 'Children Ward'].includes(ward)) {
    return 'maternity_block_discharge';
  }
  if (['CMCHIS M', 'CMCHIS F', 'HD-Dialysis ward', 'CMCHIS Male Ward', 'CMCHIS Female Ward', 'Dialysis Ward'].includes(ward)) {
    return 'insurance_block_discharge';
  }
  return 'general_side_discharge';
};

const inferEntryKeyFromType = (val) => {
  const s = String(val || '').toLowerCase();
  if (s.includes('death') || s.includes('expir')) return 'D';
  if (s.includes('refer') || s.includes('transfer')) return 'R';
  if (s.includes('abscond')) return 'A';
  return 'N';
};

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
const SHORTCUT_MASTER_LOCAL_KEY = 'ghvdm_shortcut_master_v1';

const DEFAULT_CTRL_SHORTCUTS = [
  { id: 'ctrl-1', key: 'Ctrl + 1', code: '1', group: 'CTRL', templateName: 'BP', inputFormat: '000/000', autoOutput: 'BP : 120/80 mmHg.' },
  { id: 'ctrl-2', key: 'Ctrl + 2', code: '2', group: 'CTRL', templateName: 'Platelet', inputFormat: '#.## L / ### TH', autoOutput: 'Platelet : 1.50 L (1,50,000)' },
  { id: 'ctrl-3', key: 'Ctrl + 3', code: '3', group: 'CTRL', templateName: 'FBS', inputFormat: '###', autoOutput: 'FBS : 92 mg/dL' },
  { id: 'ctrl-4', key: 'Ctrl + 4', code: '4', group: 'CTRL', templateName: 'RBS', inputFormat: '###', autoOutput: 'RBS : 138 mg/dL' },
  { id: 'ctrl-5', key: 'Ctrl + 5', code: '5', group: 'CTRL', templateName: 'Hb', inputFormat: '#.##', autoOutput: 'Hb : 10.8 g/dL' },
  { id: 'ctrl-6', key: 'Ctrl + 6', code: '6', group: 'CTRL', templateName: 'Others', inputFormat: 'Text', autoOutput: 'Patient clinically stable. Advised to continue medication and follow up in OPD.' },
  { id: 'ctrl-7', key: 'Ctrl + 7', code: '7', group: 'CTRL', templateName: 'Inj. Ceftriaxone', inputFormat: '1 g', autoOutput: 'Inj. Ceftriaxone – 1 g IV BD' },
  { id: 'ctrl-8', key: 'Ctrl + 8', code: '8', group: 'CTRL', templateName: 'Inj. Diclofenac', inputFormat: '1 Amp', autoOutput: 'Inj. Diclofenac – 1 Amp IM OD' },
  { id: 'ctrl-9', key: 'Ctrl + 9', code: '9', group: 'CTRL', templateName: 'Diet Advice', inputFormat: 'Text', autoOutput: 'Diet Advice : Light Diet, Take medicines regularly.' },
];

const DEFAULT_SHIFT_SHORTCUTS = [
  { id: 'shift-1', key: 'Shift + 1', code: '1', group: 'SHIFT', templateName: 'General Advice', inputFormat: 'Text', autoOutput: 'Advice : Take prescribed medicines regularly.' },
  { id: 'shift-2', key: 'Shift + 2', code: '2', group: 'SHIFT', templateName: 'Activity', inputFormat: 'Text', autoOutput: 'Activity : Normal ambulation, avoid heavy exertion.' },
  { id: 'shift-3', key: 'Shift + 3', code: '3', group: 'SHIFT', templateName: 'Diet', inputFormat: 'Text', autoOutput: 'Diet : Soft nutritious diet, avoid oily and spicy food.' },
  { id: 'shift-4', key: 'Shift + 4', code: '4', group: 'SHIFT', templateName: 'Rest', inputFormat: 'Text', autoOutput: 'Rest : Adequate bed rest for 5 days.' },
  { id: 'shift-5', key: 'Shift + 5', code: '5', group: 'SHIFT', templateName: 'Follow Up', inputFormat: 'Text', autoOutput: 'Follow Up : Review after 7 days in concerned OPD.' },
  { id: 'shift-6', key: 'Shift + 6', code: '6', group: 'SHIFT', templateName: 'Warning Signs', inputFormat: 'Text', autoOutput: 'Warning Signs : Report immediately if fever, severe pain, or breathlessness occurs.' },
  { id: 'shift-7', key: 'Shift + 7', code: '7', group: 'SHIFT', templateName: 'Physiotherapy', inputFormat: 'Text', autoOutput: 'Physiotherapy : Limb mobilization exercises as advised.' },
  { id: 'shift-8', key: 'Shift + 8', code: '8', group: 'SHIFT', templateName: 'Others', inputFormat: 'Text', autoOutput: 'Tab. Paracetamol – 1-0-1, Tab. Ranitidine – 1-0-0, Tab. Amoxicillin – 1-0-1.' },
  { id: 'shift-9', key: 'Shift + 9', code: '9', group: 'SHIFT', templateName: 'Special Note', inputFormat: 'Text', autoOutput: 'Special Note : Continue ongoing medications and bring previous records on review.' },
];

const DEFAULT_CASE_SHORTCUTS = [
  { id: 'case-1', key: 'F1', code: 'F1', group: 'CASE', templateName: 'Accident Cases', inputFormat: 'Trauma / Ortho', autoOutput: 'Inj. Tetanus Toxoid – 0.5 mL IM Stat, Inj. Diclofenac – 1 Amp IM BD, Tab. Paracetamol – 1-0-1, Tab. Amoxicillin – 1-0-1, Tab. Ranitidine – 1-0-0.' },
  { id: 'case-2', key: 'F2', code: 'F2', group: 'CASE', templateName: 'Stomach Pain Cases', inputFormat: 'Gastric / Abdomen', autoOutput: 'Tab. Pantoprazole – 1-0-0, Tab. Dicyclomine – 1-0-1, Tab. Paracetamol – 1-0-1, Diet Advice : Avoid oily and spicy food.' },
  { id: 'case-3', key: 'F3', code: 'F3', group: 'CASE', templateName: 'Operation Cases', inputFormat: 'Post-Op', autoOutput: 'Inj. Ceftriaxone – 1 g IV BD, Tab. Amoxicillin – 1-0-1, Tab. Paracetamol – 1-0-1, Tab. Ranitidine – 1-0-0, Follow Up : Suture removal / wound check after 7 days in OPD.' },
  { id: 'case-4', key: 'F4', code: 'F4', group: 'CASE', templateName: 'Delivery Cases', inputFormat: 'OBG / Postnatal', autoOutput: 'Tab. Amoxicillin – 1-0-1, Tab. Paracetamol – 1-0-1, Tab. Iron & Folic Acid – 0-1-0, Tab. Calcium – 0-1-0, Advice : Exclusive breastfeeding and postnatal care.' },
  { id: 'case-5', key: 'F5', code: 'F5', group: 'CASE', templateName: 'Vomiting Cases', inputFormat: 'Emesis', autoOutput: 'Inj. Ondansetron – 4 mg IV Stat, Tab. Ondansetron – 1-0-1, Tab. Pantoprazole – 1-0-0, Advice : Oral rehydration and light liquid diet.' },
  { id: 'case-6', key: 'F6', code: 'F6', group: 'CASE', templateName: 'Diarrhoea Cases', inputFormat: 'AGE', autoOutput: 'Tab. Ciprofloxacin – 1-0-1, Tab. Metronidazole – 1-1-1, ORS Powder – 1 sachet in 1L water frequently, Tab. Zinc – 0-1-0.' },
  { id: 'case-7', key: 'F7', code: 'F7', group: 'CASE', templateName: 'Chest Pain Cases', inputFormat: 'Thoracic / Resp', autoOutput: 'Tab. Paracetamol – 1-0-1, Tab. Pantoprazole – 1-0-0, Rest : Complete physical rest, Warning Signs : Report immediately if pain radiates or breathlessness occurs.' },
  { id: 'case-8', key: 'F8', code: 'F8', group: 'CASE', templateName: 'Heart Pain Cases', inputFormat: 'Cardiac', autoOutput: 'Tab. Aspirin 75 mg – 0-1-0, Tab. Atorvastatin 20 mg – 0-0-1, Tab. Clopidogrel 75 mg – 0-1-0, Tab. Pantoprazole – 1-0-0, Follow Up : Cardiology review in OPD.' },
  { id: 'case-9', key: 'F9', code: 'F9', group: 'CASE', templateName: 'Joint Pain Cases', inputFormat: 'Arthralgia', autoOutput: 'Tab. Diclofenac – 1-0-1, Tab. Paracetamol – 1-0-1, Tab. Ranitidine – 1-0-0, Tab. Calcium – 0-1-0, Advice : Hot fomentation and gentle joint rest.' },
  { id: 'case-10', key: 'F10', code: 'F10', group: 'CASE', templateName: 'Other Cases', inputFormat: 'General', autoOutput: 'Tab. Paracetamol – 1-0-1, Tab. Ranitidine – 1-0-0, Tab. B-Complex – 0-1-0, Follow Up : Review after 7 days in OPD.' },
];

const DEFAULT_SHORTCUT_MASTER = [
  ...DEFAULT_CTRL_SHORTCUTS,
  ...DEFAULT_SHIFT_SHORTCUTS,
  ...DEFAULT_CASE_SHORTCUTS,
];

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

  const MAX_PAGE1_CHARS = 1450;
  const MAX_PAGE1_LINES = 19;
  const lines = clean.split('\n');

  const p1Lines = [];
  let charCount = 0;
  let totalWeight = 0;
  let splitIdx = lines.length;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const lineWeight = Math.max(1, Math.ceil((line.length || 1) / 78));
    if ((charCount + line.length > MAX_PAGE1_CHARS || totalWeight + lineWeight > MAX_PAGE1_LINES) && i > 0) {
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
    totalWeight += lineWeight;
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
  const isViewerOnly = location.pathname.startsWith('/discharge-summary-entry') || Boolean(location.state?.viewerOnly);

  const [patient, setPatient] = useState(initialPatient);
  const [loadingPatient, setLoadingPatient] = useState(!initialPatient && Boolean(routePatientId));

  // Keyboard-first Discharge Entry & IP Search state
  const [ipSearchInput, setIpSearchInput] = useState(initialPatient?.patientId || routePatientId || '');
  const [dischargeNo, setDischargeNo] = useState(initialPatient?.dischargeNumber || '');
  const [isAlreadyDischarged, setIsAlreadyDischarged] = useState(
    Boolean(initialPatient?.dischargeNumber || (initialPatient?.status && String(initialPatient.status).toUpperCase() !== 'ACTIVE'))
  );
  const [dischargeEntryKey, setDischargeEntryKey] = useState(() => inferEntryKeyFromType(initialPatient?.dischargeType));
  const [savingDischargeEntry, setSavingDischargeEntry] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [dischargeEntryError, setDischargeEntryError] = useState('');
  const ipInputRef = useRef(null);
  const dischargeTypeRef = useRef(null);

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

  // Shortcut Master – Setup & Mapping (Ctrl+1~9, Shift+1~9, F1~F10 Cases)
  const [shortcutMaster, setShortcutMaster] = useState(() => {
    try {
      const raw = localStorage.getItem(SHORTCUT_MASTER_LOCAL_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    } catch {}
    return DEFAULT_SHORTCUT_MASTER;
  });
  const [shortcutTab, setShortcutTab] = useState('CTRL'); // 'CTRL' | 'SHIFT' | 'CASE'
  const [selectedShortcutId, setSelectedShortcutId] = useState('ctrl-1');
  const [shortcutModal, setShortcutModal] = useState({ open: false, mode: 'ADD', id: null, group: 'CTRL', key: '', code: '', templateName: '', inputFormat: '', autoOutput: '' });
  const [shortcutModalError, setShortcutModalError] = useState('');

  // F2 / F3 Suggestion state + cursor tracking
  const [selectedSuggestionIdx, setSelectedSuggestionIdx] = useState(0);
  const [cursorPos, setCursorPos] = useState(0);
  const textareaRef = useRef(null);

  // Toast / Save Modal / Error Modal / Saved Reports / PDF state
  const [toastMsg, setToastMsg] = useState('');
  const [savingReport, setSavingReport] = useState(false);
  const [saveSuccessModalOpen, setSaveSuccessModalOpen] = useState(false);
  const [saveErrorModal, setSaveErrorModal] = useState({ open: false, reason: '' });
  const [showSavedReportsModal, setShowSavedReportsModal] = useState(false);
  const [savedReportsList, setSavedReportsList] = useState([]);
  const [loadingSavedReports, setLoadingSavedReports] = useState(false);
  const [savedReportsSearch, setSavedReportsSearch] = useState('');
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

  // Load permanently saved report from PostgreSQL (with localStorage cache fallback) whenever active patient changes
  useEffect(() => {
    if (!patient?.patientId) return;
    let cancelled = false;
    const draftKey = `ghvdm_discharge_summary_${patient.patientId}`;

    const applySavedData = (d) => {
      setDischargeType(d.dischargeType || 'Normal Discharge');
      setDischargeDate(d.dischargeDate || (patient.dischargeDate ? String(patient.dischargeDate).slice(0, 10) : getTodayIsoDate()));
      setDischargeTime(d.dischargeTime || (patient.dischargeTime ? String(patient.dischargeTime).slice(0, 5) : getCurrentTime24()));
      setConditionAtDischarge(d.conditionAtDischarge || 'Stable / Improved');
      setCustomCondition(d.customCondition || '');
      setClinicalSummary(d.clinicalSummary || '');
    };

    let hasLocal = false;
    try {
      const raw = localStorage.getItem(draftKey);
      if (raw) {
        applySavedData(JSON.parse(raw));
        hasLocal = true;
      }
    } catch {}

    if (!hasLocal) {
      setDischargeType('Normal Discharge');
      setDischargeDate(patient.dischargeDate ? String(patient.dischargeDate).slice(0, 10) : getTodayIsoDate());
      setDischargeTime(patient.dischargeTime ? String(patient.dischargeTime).slice(0, 5) : getCurrentTime24());
      setConditionAtDischarge('Stable / Improved');
      setCustomCondition('');
      setClinicalSummary('');
    }

    const loadFromDb = async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/api/patients/summary-reports?patientId=${encodeURIComponent(patient.patientId)}`, { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled && data?.success && data.report) {
          applySavedData(data.report);
          try {
            localStorage.setItem(draftKey, JSON.stringify(data.report));
          } catch {}
        }
      } catch (err) {
        console.error('Error loading saved patient summary from DB:', err);
      }
    };
    loadFromDb();

    return () => {
      cancelled = true;
    };
  }, [patient?.patientId]);

  // Sync dischargeNo / status when patient loads from route or initial load
  useEffect(() => {
    if (!patient) return;
    if (patient.patientId) setIpSearchInput(patient.patientId);
    if (patient.dischargeNumber) {
      setDischargeNo(patient.dischargeNumber);
      setIsAlreadyDischarged(true);
    }
    if (patient.dischargeType) {
      setDischargeEntryKey(inferEntryKeyFromType(patient.dischargeType));
    }
  }, [patient]);

  // Auto-focus IP Number input on initial load when no patient is selected
  useEffect(() => {
    if (!patient && !routePatientId && ipInputRef.current) {
      ipInputRef.current.focus();
    }
  }, [patient, routePatientId]);

  const handleSelectDischargeKey = useCallback((keyChar) => {
    const upper = String(keyChar || '').toUpperCase();
    const match = DISCHARGE_ENTRY_OPTIONS.find((o) => o.key === upper);
    if (!match) return;
    setDischargeEntryKey(match.key);
    setDischargeType(match.summaryType);
  }, []);

  // Keyboard-first IP lookup across BOTH Active Patients and Discharged Patients
  const handleFetchByIp = useCallback(async (overrideIp) => {
    let cleanIp = String(overrideIp ?? ipSearchInput ?? '').trim().toUpperCase();
    if (!cleanIp) {
      setLookupError('Please enter an IP Number.');
      ipInputRef.current?.focus();
      return;
    }
    if (/^\d+$/.test(cleanIp)) {
      cleanIp = `${new Date().getFullYear()}-${cleanIp}`;
      setIpSearchInput(cleanIp);
    }

    setLoadingPatient(true);
    setLookupError('');
    setDischargeEntryError('');

    try {
      const [activeRes, dischRes, masterRes, portalRes] = await Promise.all([
        fetch(`${API_BASE_URL}/api/patients/id/${encodeURIComponent(cleanIp)}`).catch(() => null),
        fetch(`${API_BASE_URL}/api/patients/discharge-entry/${encodeURIComponent(cleanIp)}`).catch(() => null),
        fetch(`${API_BASE_URL}/api/patients/master-admissions/by-patient-id/${encodeURIComponent(cleanIp)}`).catch(() => null),
        fetch(`${API_BASE_URL}/api/patients/portal-search?scope=ALL&field=patientId&query=${encodeURIComponent(cleanIp)}&size=1`).catch(() => null)
      ]);

      const activeData = activeRes && activeRes.ok ? await activeRes.json() : null;
      const dischData = dischRes && dischRes.ok ? await dischRes.json() : null;
      const masterData = masterRes && masterRes.ok ? await masterRes.json() : null;
      let portalPatient = null;
      if (portalRes && portalRes.ok) {
        const pJson = await portalRes.json();
        if (Array.isArray(pJson.content) && pJson.content.length > 0) {
          portalPatient = pJson.content[0];
        }
      }

      const merged = {
        ...(portalPatient || {}),
        ...(masterData || {}),
        ...(activeData || {}),
        ...(dischData || {})
      };

      if (!merged || (!merged.patientId && !merged.patientName)) {
        setLookupError(`No patient found for IP Number "${cleanIp}".`);
        setLoadingPatient(false);
        ipInputRef.current?.focus();
        return;
      }

      merged.patientId = merged.patientId || cleanIp;
      if (!merged.wardName && merged.admissionWard) {
        merged.wardName = merged.admissionWard;
      }

      const isDischarged = Boolean(
        dischData?.dischargeNumber ||
        merged.dischargeNumber ||
        (activeData && activeData.status && String(activeData.status).toUpperCase() !== 'ACTIVE') ||
        (!activeData && dischData)
      );

      setPatient(merged);
      setIsAlreadyDischarged(isDischarged);
      setDischargeNo(dischData?.dischargeNumber || merged.dischargeNumber || '');

      if (isDischarged) {
        const dType = dischData?.dischargeType || merged.dischargeType || 'Normal Discharge';
        const dKey = inferEntryKeyFromType(dType);
        const opt = DISCHARGE_ENTRY_OPTIONS.find((o) => o.key === dKey);
        setDischargeEntryKey(dKey);
        setDischargeType(opt ? opt.summaryType : dType);
        if (dischData?.dischargeDate) {
          const iso = String(dischData.dischargeDate);
          if (iso.includes('T')) {
            setDischargeDate(iso.split('T')[0]);
            setDischargeTime(iso.split('T')[1].slice(0, 5));
          } else if (/^\d{4}-\d{2}-\d{2}/.test(iso)) {
            setDischargeDate(iso.slice(0, 10));
          }
        }
        showToast(`Loaded Discharged Patient ${merged.patientId} — Ready for Discharge Summary`);
        setTimeout(() => textareaRef.current?.focus(), 80);
      } else {
        setDischargeEntryKey('N');
        setDischargeType('Normal Discharge');
        showToast(`Loaded Active Patient ${merged.patientId} — Select Discharge Type (N/D/R/A)`);
        setTimeout(() => dischargeTypeRef.current?.focus(), 80);
      }
    } catch (err) {
      console.error('IP Lookup error:', err);
      setLookupError('Unable to reach server while searching IP Number.');
    } finally {
      setLoadingPatient(false);
    }
  }, [ipSearchInput, showToast]);

  const handleSaveDischargeEntry = useCallback(async () => {
    if (!patient?.patientId) {
      setDischargeEntryError('Please fetch a patient by IP Number first.');
      ipInputRef.current?.focus();
      return;
    }
    if (isAlreadyDischarged && dischargeNo) {
      showToast(`Already discharged (${dischargeNo}). Proceed to Discharge Summary.`);
      textareaRef.current?.focus();
      return;
    }

    const selectedOpt = DISCHARGE_ENTRY_OPTIONS.find((o) => o.key === dischargeEntryKey) || DISCHARGE_ENTRY_OPTIONS[0];
    const ward = patient.wardName || patient.admissionWard || '';
    const cType = patient.caseType || 'NON MLC';
    const destTable = computeDestinationTable(selectedOpt.apiType, cType, ward);
    const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(dischargeDate) ? dischargeDate : getTodayIsoDate();
    const safeTime = /^\d{2}:\d{2}/.test(dischargeTime) ? dischargeTime.slice(0, 5) : getCurrentTime24();

    setSavingDischargeEntry(true);
    setDischargeEntryError('');

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 60000);

    try {
      const now = new Date();
      const localToday = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().split('T')[0];
      const localTime = now.toTimeString().split(' ')[0];
      const preparedBy = localStorage.getItem('username') || localStorage.getItem('dischargeUser') || 'Staff';

      const response = await fetch(`${API_BASE_URL}/api/patients/${encodeURIComponent(patient.patientId)}/discharge`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dischargeType: selectedOpt.apiType,
          dischargeWard: ward,
          dischargeDate: `${safeDate}T${safeTime}`,
          destinationTable: destTable,
          caseType: cType,
          summaryText: clinicalSummary || '',
          documentCompletedDate: localToday,
          documentCompletedTime: localTime,
          documentPreparedBy: preparedBy,
          otpVerifiedSession: false
        }),
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      if (response.ok) {
        const result = await response.json();
        const genNo = result.destinationId || result.dischargeNumber || 'SAVED';
        setDischargeNo(genNo);
        setIsAlreadyDischarged(true);
        setDischargeType(selectedOpt.summaryType);
        setPatient((prev) => prev ? { ...prev, dischargeNumber: genNo, dischargeType: selectedOpt.summaryType, status: 'DISCHARGED' } : prev);
        window.dispatchEvent(new CustomEvent('gh_discharge_updated'));
        showToast(`Discharge Entry Saved! Discharge No: ${genNo}`);
        setTimeout(() => textareaRef.current?.focus(), 80);
      } else {
        let msg = 'Failed to save Discharge Entry.';
        try {
          const errData = await response.json();
          msg = errData.error || msg;
        } catch {}
        setDischargeEntryError(msg);
      }
    } catch (err) {
      clearTimeout(timeoutId);
      setDischargeEntryError(err.name === 'AbortError' ? 'Request timed out. Please click Fetch to verify.' : 'Server connection failed.');
    } finally {
      setSavingDischargeEntry(false);
    }
  }, [patient, isAlreadyDischarged, dischargeNo, dischargeEntryKey, dischargeDate, dischargeTime, clinicalSummary, showToast]);

  const handleNewEntry = useCallback(() => {
    setPatient(null);
    setIpSearchInput('');
    setDischargeNo('');
    setIsAlreadyDischarged(false);
    setDischargeEntryKey('N');
    setDischargeType('Normal Discharge');
    setDischargeDate(getTodayIsoDate());
    setDischargeTime(getCurrentTime24());
    setConditionAtDischarge('Stable / Improved');
    setCustomCondition('');
    setClinicalSummary('');
    setCursorPos(0);
    setLookupError('');
    setDischargeEntryError('');
    setTimeout(() => ipInputRef.current?.focus(), 40);
  }, []);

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

  const saveShortcutMaster = useCallback((nextList) => {
    setShortcutMaster(nextList);
    try {
      localStorage.setItem(SHORTCUT_MASTER_LOCAL_KEY, JSON.stringify(nextList));
    } catch {}
  }, []);

  const insertShortcutOutput = useCallback((rawText) => {
    const clean = String(rawText || '').trim();
    if (!clean) return;
    const ta = textareaRef.current;
    const pos = ta ? (ta.selectionStart ?? clinicalSummary.length) : clinicalSummary.length;
    const endPos = ta ? (ta.selectionEnd ?? pos) : pos;
    const before = clinicalSummary.slice(0, pos);
    const after = clinicalSummary.slice(endPos);
    const trimmedBefore = before.replace(/\s+$/, '');
    let sep = '';
    if (trimmedBefore.length > 0) {
      sep = /[,.;:]$/.test(trimmedBefore) ? ' ' : ', ';
    }
    const afterSep = after.length > 0 && !/^\s/.test(after) ? ' ' : '';
    const updated = `${trimmedBefore}${sep}${clean}${afterSep}${after}`;
    const nextPos = trimmedBefore.length + sep.length + clean.length;
    setClinicalSummary(updated);
    setCursorPos(nextPos);
    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(nextPos, nextPos);
      }
    });
  }, [clinicalSummary]);

  // GLOBAL CAPTURE KEYBOARD HANDLER: F2/F3 Sentence Master + Ctrl+1~9, Shift+1~9, F1/F4~F10 Shortcuts
  useEffect(() => {
    const onGlobalKeyDown = (e) => {
      if (showSentenceMasterModal || shortcutModal.open) return;

      // Ctrl + 1..9
      if (e.ctrlKey && !e.shiftKey && !e.altKey && /^[1-9]$/.test(e.key)) {
        const match = shortcutMaster.find((s) => s.group === 'CTRL' && String(s.code) === e.key);
        if (match) {
          e.preventDefault();
          e.stopPropagation();
          setSelectedShortcutId(match.id);
          insertShortcutOutput(match.autoOutput);
          showToast(`Inserted ${match.key}: ${match.templateName}`);
          return;
        }
      }

      // Shift + 1..9 (note: e.code Digit1..Digit9 handles Shift+number symbols like !,@,#)
      if (e.shiftKey && !e.ctrlKey && !e.altKey && /^Digit[1-9]$/.test(e.code || '')) {
        const digit = e.code.replace('Digit', '');
        const match = shortcutMaster.find((s) => s.group === 'SHIFT' && String(s.code) === digit);
        if (match && document.activeElement?.tagName !== 'INPUT') {
          e.preventDefault();
          e.stopPropagation();
          setSelectedShortcutId(match.id);
          insertShortcutOutput(match.autoOutput);
          showToast(`Inserted ${match.key}: ${match.templateName}`);
          return;
        }
      }

      // Escape to exit when no modal is open
      if (e.key === 'Escape' && !shortcutModal.open && !showSentenceMasterModal) {
        e.preventDefault();
        navigate('/patient-search');
        return;
      }

      const inEditor = document.activeElement === textareaRef.current;

      // Bottom bar function keys when NOT typing in clinical summary editor
      if (!inEditor && !e.ctrlKey && !e.altKey && !e.shiftKey) {
        if (e.key === 'F2') {
          e.preventDefault();
          handleClear();
          return;
        }
        if (e.key === 'F3') {
          e.preventDefault();
          handleNewEntry();
          return;
        }
        if (e.key === 'F5') {
          e.preventDefault();
          handleSaveReport();
          return;
        }
        if (e.key === 'F6') {
          e.preventDefault();
          window.print();
          return;
        }
      }

      // F1, F4..F10 Case Prescriptions (Alt+F2/F3 or F1/F4..F10)
      if (!e.ctrlKey && !e.altKey && /^F([1-9]|10)$/.test(e.key)) {
        if (e.key === 'F2' || e.key === 'F3') {
          if (e.shiftKey) {
            const caseMatch = shortcutMaster.find((s) => s.group === 'CASE' && s.code === e.key);
            if (caseMatch) {
              e.preventDefault();
              e.stopPropagation();
              setSelectedShortcutId(caseMatch.id);
              insertShortcutOutput(caseMatch.autoOutput);
              showToast(`Inserted ${caseMatch.key}: ${caseMatch.templateName}`);
              return;
            }
          }
          e.preventDefault();
          e.stopPropagation();
          if (typeof e.stopImmediatePropagation === 'function') {
            e.stopImmediatePropagation();
          }
          insertAtCursor(e.key === 'F3' ? 'SINGLE' : 'FULL');
          return;
        }
        const caseMatch = shortcutMaster.find((s) => s.group === 'CASE' && s.code === e.key);
        if (caseMatch) {
          e.preventDefault();
          e.stopPropagation();
          setSelectedShortcutId(caseMatch.id);
          insertShortcutOutput(caseMatch.autoOutput);
          showToast(`Inserted ${caseMatch.key}: ${caseMatch.templateName}`);
        }
      }
    };
    window.addEventListener('keydown', onGlobalKeyDown, true);
    return () => window.removeEventListener('keydown', onGlobalKeyDown, true);
  }, [insertAtCursor, insertShortcutOutput, shortcutMaster, shortcutModal.open, showSentenceMasterModal, showToast, navigate, handleNewEntry]);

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

  const handleSaveReport = async () => {
    if (!patient?.patientId) {
      setSaveErrorModal({ open: true, reason: 'Patient IP Number is missing. Please select a patient first.' });
      return;
    }
    if (savingReport) return;
    setSavingReport(true);

    const payload = {
      patientId: patient.patientId,
      patientName: patient.patientName || '',
      age: patient.age != null ? String(patient.age) : '',
      gender: patient.gender || '',
      wardName: patient.wardName || '',
      caseType: patient.caseType || 'NON MLC',
      mobileNo: patient.mobileNo || '',
      motherName: patient.motherName || '',
      address: patient.address || '',
      admissionDate: patient.admissionDate || '',
      admissionTime: patient.admissionTime || '',
      dischargeType,
      dischargeDate,
      dischargeTime,
      conditionAtDischarge,
      customCondition,
      clinicalSummary,
      savedBy: localStorage.getItem('userName') || localStorage.getItem('assistantName') || 'Hospital Staff',
      savedAt: new Date().toISOString()
    };

    const draftKey = `ghvdm_discharge_summary_${patient.patientId}`;
    try {
      localStorage.setItem(draftKey, JSON.stringify(payload));
    } catch {}

    try {
      const res = await fetch(`${API_BASE_URL}/api/patients/summary-reports`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        const reason = errData.error || errData.message || `HTTP ${res.status} ${res.statusText || 'Server Error'}`;
        throw new Error(reason);
      }
      const data = await res.json();
      if (data?.success === false) {
        throw new Error(data.error || 'Database rejected the save request.');
      }
      if (data?.report) {
        try {
          localStorage.setItem(draftKey, JSON.stringify(data.report));
        } catch {}
      }
      setSaveSuccessModalOpen(true);
    } catch (err) {
      console.error('Save patient summary error:', err);
      const rawMsg = err?.message || 'Database Connection Error';
      const friendlyReason = rawMsg === 'Failed to fetch'
        ? 'Network / Database Server Unreachable (api.ghvdm.org)'
        : rawMsg;
      setSaveErrorModal({ open: true, reason: friendlyReason });
    } finally {
      setSavingReport(false);
    }
  };

  const fetchSavedReports = async (searchText = '') => {
    setLoadingSavedReports(true);
    try {
      const q = searchText.trim() ? `?search=${encodeURIComponent(searchText.trim())}` : '';
      const res = await fetch(`${API_BASE_URL}/api/patients/summary-reports${q}`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setSavedReportsList(Array.isArray(data?.reports) ? data.reports : []);
      }
    } catch (err) {
      console.error('Error loading saved reports:', err);
    } finally {
      setLoadingSavedReports(false);
    }
  };

  const handleOpenSavedReport = (rep) => {
    if (!rep?.patientId) return;
    setPatient({
      patientId: rep.patientId,
      patientName: rep.patientName,
      age: rep.age,
      gender: rep.gender,
      wardName: rep.wardName,
      caseType: rep.caseType,
      mobileNo: rep.mobileNo,
      motherName: rep.motherName,
      address: rep.address,
      admissionDate: rep.admissionDate,
      admissionTime: rep.admissionTime,
      dischargeDate: rep.dischargeDate,
      dischargeTime: rep.dischargeTime
    });
    if (rep.wardName) setSelectedWard(rep.wardName);
    setDischargeType(rep.dischargeType || 'Normal Discharge');
    setDischargeDate(rep.dischargeDate || getTodayIsoDate());
    setDischargeTime(rep.dischargeTime || getCurrentTime24());
    setConditionAtDischarge(rep.conditionAtDischarge || 'Stable / Improved');
    setCustomCondition(rep.customCondition || '');
    setClinicalSummary(rep.clinicalSummary || '');
    setShowSavedReportsModal(false);
    showToast(`Loaded saved report for ${rep.patientId}`);
  };

  const handleClear = () => {
    setClinicalSummary('');
    setCursorPos(0);
    setCustomCondition('');
    setConditionAtDischarge('Stable / Improved');
    if (textareaRef.current) textareaRef.current.focus();
  };

  const handleDownloadPdf = async () => {
    if (exportingPdf) return;
    setExportingPdf(true);
    try {
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pageW = pdf.internal.pageSize.getWidth();   // 210 mm
      const pageH = pdf.internal.pageSize.getHeight();  // 297 mm
      const marginX = 7;
      const topY = 5;
      const bottomY = 5;
      const contentW = pageW - marginX * 2;
      let y = topY + 5;

      // Crisp Dark Border
      pdf.setDrawColor(0, 0, 0);
      pdf.setLineWidth(0.4);
      pdf.rect(marginX - 2, topY, contentW + 4, pageH - topY - bottomY);

      // Header (Pure Black & Bold)
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(14);
      pdf.setTextColor(0, 0, 0);
      pdf.text('GOVERNMENT HOSPITAL, VIRUDHACHALAM', pageW / 2, y, { align: 'center' });
      y += 4.5;
      pdf.setFontSize(9);
      pdf.setTextColor(0, 0, 0);
      pdf.text('DEPARTMENT OF HEALTH & FAMILY WELFARE • GOVERNMENT OF TAMIL NADU', pageW / 2, y, { align: 'center' });
      y += 2.5;
      pdf.setDrawColor(0, 0, 0);
      pdf.setLineWidth(0.6);
      pdf.line(marginX, y, pageW - marginX, y);
      y += 3.5;

      // Banner
      pdf.setFillColor(224, 242, 254);
      pdf.setDrawColor(0, 0, 0);
      pdf.setLineWidth(0.3);
      pdf.roundedRect(marginX, y, contentW, 10.5, 1.5, 1.5, 'FD');
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(10.5);
      pdf.setTextColor(0, 0, 0);
      pdf.text('COMPREHENSIVE PATIENT CLINICAL & INPATIENT MEDICAL REPORT', pageW / 2, y + 4.5, { align: 'center' });
      pdf.setFontSize(9.5);
      pdf.setTextColor(0, 0, 0);
      pdf.text('– Discharge Summary –', pageW / 2, y + 8.8, { align: 'center' });
      y += 12.5;

      // IP Number + Patient Name Boxes
      const halfW = (contentW - 4) / 2;
      pdf.setFillColor(254, 240, 138);
      pdf.setDrawColor(0, 0, 0);
      pdf.setLineWidth(0.45);
      pdf.roundedRect(marginX, y, halfW, 14, 1.5, 1.5, 'FD');
      pdf.setFontSize(8);
      pdf.setTextColor(0, 0, 0);
      pdf.text('PATIENT IP NUMBER', marginX + 3, y + 4.2);
      pdf.setFontSize(15);
      pdf.setTextColor(0, 0, 0);
      pdf.text(String(ipDisplay || '—'), marginX + 3, y + 11.2);

      const rightBoxX = marginX + halfW + 4;
      pdf.setFillColor(245, 208, 254);
      pdf.setDrawColor(0, 0, 0);
      pdf.roundedRect(rightBoxX, y, halfW, 14, 1.5, 1.5, 'FD');
      pdf.setFontSize(8);
      pdf.setTextColor(0, 0, 0);
      pdf.text('PATIENT FULL NAME', rightBoxX + 3, y + 4.2);
      pdf.setFontSize(13);
      pdf.setTextColor(0, 0, 0);
      const nameClipped = pdf.splitTextToSize(String(nameDisplay || '—'), halfW - 6)[0] || '';
      pdf.text(nameClipped, rightBoxX + 3, y + 11.2);
      y += 16;

      // Discharge Type & Date/Time Row
      pdf.setFillColor(248, 250, 252);
      pdf.setDrawColor(0, 0, 0);
      pdf.setLineWidth(0.3);
      pdf.roundedRect(marginX, y, contentW, 8, 1, 1, 'FD');
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9.5);
      pdf.setTextColor(0, 0, 0);
      pdf.text(`Discharge Type : ${dischargeType}`, marginX + 3, y + 5.3);
      pdf.text(`Discharge Date & Time : ${disDateDisplay} ${disTimeDisplay}`, pageW - marginX - 3, y + 5.3, { align: 'right' });
      y += 12;

      // Particulars Table
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(10);
      pdf.setTextColor(0, 0, 0);
      pdf.text('1. PATIENT & CLINICAL DIAGNOSIS PARTICULARS', marginX, y);
      y += 2;

      const colW = [34, contentW / 2 - 34, 40, contentW / 2 - 40];
      const tableRows = [
        ['Age / Gender', ageGenderDisplay, 'Admission Date & Time', admDateTimeDisplay || '—'],
        ['IP No / Case Type', `${ipDisplay} / ${patient?.caseType || 'NON MLC'}`, 'Admitted Ward', patient?.wardName || '—'],
        ['Mobile', patient?.mobileNo || '—', 'Attender / Relative', patient?.motherName || '—'],
      ];
      pdf.setFillColor(15, 76, 156);
      pdf.rect(marginX, y, contentW, 6.2, 'F');
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9);
      pdf.setTextColor(255, 255, 255);
      let cx = marginX;
      ['Field', 'Details', 'Field', 'Details'].forEach((h, i) => {
        pdf.text(h, cx + 2, y + 4.3);
        cx += colW[i];
      });
      y += 6.2;

      tableRows.forEach((r) => {
        pdf.setDrawColor(0, 0, 0);
        pdf.setLineWidth(0.25);
        pdf.rect(marginX, y, contentW, 6.5);
        let rx = marginX;
        r.forEach((cell, i) => {
          pdf.setFont('helvetica', 'bold');
          pdf.setFontSize(9.2);
          pdf.setTextColor(0, 0, 0);
          const txt = pdf.splitTextToSize(String(cell || '—'), colW[i] - 3)[0] || '';
          pdf.text(txt, rx + 2, y + 4.5);
          rx += colW[i];
        });
        y += 6.5;
      });
      y += 3.5;

      // Condition at Discharge
      pdf.setFillColor(220, 252, 231);
      pdf.setDrawColor(0, 0, 0);
      pdf.setLineWidth(0.3);
      pdf.roundedRect(marginX, y, contentW, 7.5, 1.2, 1.2, 'FD');
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(10);
      pdf.setTextColor(0, 0, 0);
      pdf.text(`Condition at Discharge : ${effectiveCondition}`, pageW / 2, y + 5.1, { align: 'center' });
      y += 10;

      // Unified Clinical Summary & Medicine Prescription Box (15px / 11.25pt Bold Pure Black, 1 Page Primary, Auto Page 2 Max)
      const footerReserve = 15;
      const summaryText = String(clinicalSummary || '—').trim() || '—';
      const fontSize = 11.25; // 15px CSS equivalent, preserved on both pages
      const lineHeightMm = fontSize * 0.46; // ~5.175mm
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(fontSize);
      const allLines = pdf.splitTextToSize(summaryText, contentW - 6);

      // Check if everything fits on Page 1 with footer
      const availBodyHWithFooter = Math.max(30, pageH - bottomY - footerReserve - (y + 6.8));
      const maxLinesOnePage = Math.max(1, Math.floor((availBodyHWithFooter - 6) / lineHeightMm));

      const drawFooter = (fY) => {
        const footerTop = fY - 3;
        const footerBottom = pageH - bottomY;
        pdf.setDrawColor(0, 0, 0);
        pdf.setLineWidth(0.35);
        pdf.line(marginX - 2, footerTop, pageW - marginX + 2, footerTop);
        pdf.line(pageW / 2, footerTop, pageW / 2, footerBottom);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(9.5);
        pdf.setTextColor(0, 0, 0);
        pdf.text('Prepared By / Staff Nurse', marginX + 2, footerTop + 4.5);
        pdf.text('Medical Officer / Duty Doctor', pageW - marginX - 2, footerTop + 4.5, { align: 'right' });
        pdf.setFontSize(8.5);
        pdf.text('Medical Records Section, GH Virudhachalam', marginX + 2, footerTop + 9);
        // Signature lines
        pdf.setLineWidth(0.35);
        pdf.line(marginX + 2, footerBottom - 2.5, pageW / 2 - 6, footerBottom - 2.5);
        pdf.line(pageW / 2 + 6, footerBottom - 2.5, pageW - marginX - 2, footerBottom - 2.5);
      };

      pdf.setDrawColor(0, 0, 0);
      pdf.setFillColor(239, 246, 255);
      pdf.setLineWidth(0.35);
      pdf.rect(marginX, y, contentW, 6.8, 'FD');
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9.5);
      pdf.setTextColor(0, 0, 0);
      pdf.text('CLINICAL SUMMARY & MEDICINE PRESCRIPTION', marginX + 2.5, y + 4.7);

      const summaryBodyY = y + 6.8;
      const footerTopY = pageH - bottomY - 15;
      const page1BodyH = Math.max(30, footerTopY - 3 - summaryBodyY);
      const maxLinesP1 = Math.max(1, Math.floor((page1BodyH - 6) / lineHeightMm));

      // Page 1 always fills remaining space down to the two signature boxes
      pdf.setFillColor(255, 255, 255);
      pdf.setDrawColor(0, 0, 0);
      pdf.rect(marginX, summaryBodyY, contentW, page1BodyH, 'FD');
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(fontSize);
      pdf.setTextColor(0, 0, 0);
      pdf.text(allLines.slice(0, maxLinesP1), marginX + 3, summaryBodyY + 5.2);
      drawFooter(footerTopY + 1);

      // Automatically create continuation A4 pages as needed if text overflows Page 1
      let remaining = allLines.slice(maxLinesP1);
      let pageNum = 2;
      const totalPagesEstimate = 1 + Math.max(0, Math.ceil(remaining.length / Math.max(1, Math.floor((pageH - topY - bottomY - 40) / lineHeightMm))));
      while (remaining.length > 0) {
        pdf.addPage();
        let yN = topY + 5;
        pdf.setDrawColor(0, 0, 0);
        pdf.setLineWidth(0.4);
        pdf.rect(marginX - 2, topY, contentW + 4, pageH - topY - bottomY);

        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(12);
        pdf.setTextColor(0, 0, 0);
        pdf.text(`GOVERNMENT HOSPITAL, VIRUDHACHALAM — DISCHARGE SUMMARY (PAGE ${pageNum} OF ${totalPagesEstimate})`, pageW / 2, yN, { align: 'center' });
        yN += 4.5;
        pdf.setFontSize(9.5);
        pdf.text(`IP No: ${ipDisplay}   |   Patient: ${nameDisplay}`, marginX + 2, yN);
        pdf.text(`Date: ${disDateDisplay}`, pageW - marginX - 2, yN, { align: 'right' });
        yN += 3;
        pdf.setLineWidth(0.5);
        pdf.line(marginX, yN, pageW - marginX, yN);
        yN += 4;

        pdf.setDrawColor(0, 0, 0);
        pdf.setFillColor(239, 246, 255);
        pdf.setLineWidth(0.35);
        pdf.rect(marginX, yN, contentW, 6.8, 'FD');
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(9.5);
        pdf.setTextColor(0, 0, 0);
        pdf.text('CLINICAL SUMMARY & MEDICINE PRESCRIPTION (Continued)', marginX + 2.5, yN + 4.7);

        const bodyYN = yN + 6.8;
        const availHN = Math.max(30, footerTopY - 3 - bodyYN);
        const maxLinesN = Math.max(1, Math.floor((availHN - 6) / lineHeightMm));
        const chunk = remaining.slice(0, maxLinesN);
        remaining = remaining.slice(maxLinesN);

        pdf.setFillColor(255, 255, 255);
        pdf.setDrawColor(0, 0, 0);
        pdf.rect(marginX, bodyYN, contentW, availHN, 'FD');
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(fontSize);
        pdf.setTextColor(0, 0, 0);
        pdf.text(chunk, marginX + 3, bodyYN + 5.2);
        drawFooter(footerTopY + 1);
        pageNum += 1;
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
        @page {
          size: A4 portrait;
          margin: 5mm;
        }
        @media print {
          body * { visibility: hidden !important; }
          .ds-print-area, .ds-print-area * { visibility: visible !important; color: #000000 !important; font-weight: 700 !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
          .ds-print-area th { color: #ffffff !important; }
          .ds-print-area { position: absolute !important; left: 0 !important; top: 0 !important; width: 100% !important; padding: 0 !important; margin: 0 !important; }
          .ds-page-badge { display: none !important; }
          .ds-a4-card { box-shadow: none !important; border: 1.5px solid #000000 !important; break-inside: avoid !important; margin: 0 !important; max-height: 287mm !important; overflow: hidden !important; }
          .ds-a4-page-2 { page-break-before: always !important; break-before: page !important; }
        }
      `}</style>

      {toastMsg && (
        <div style={{ position: 'fixed', top: '16px', right: '20px', zIndex: 10099, backgroundColor: '#15803d', color: '#ffffff', padding: '10px 16px', borderRadius: '8px', fontWeight: '700', fontSize: '0.88rem', boxShadow: '0 6px 20px rgba(0,0,0,0.25)', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <CheckCircle2 size={17} /> {toastMsg}
        </div>
      )}

      <div
        style={{
          maxWidth: isViewerOnly ? '960px' : '1660px',
          margin: '0 auto',
          display: isViewerOnly ? 'block' : 'grid',
          gridTemplateColumns: isViewerOnly ? undefined : 'minmax(540px, 1.08fr) minmax(480px, 0.92fr)',
          gap: '14px',
          alignItems: 'start',
        }}
      >
        {/* ================= LEFT PANE: DISCHARGE SUMMARY ENTRY ================= */}
        <div style={{ backgroundColor: '#ffffff', borderRadius: '12px', border: '1.5px solid #93c5fd', boxShadow: '0 8px 24px rgba(15, 45, 92, 0.12)', overflow: 'visible' }}>
          {/* Top Hospital Banner */}
          <div style={{ padding: '0.75rem 1rem 0.65rem', borderBottom: '1px solid #cbd5e1', background: 'linear-gradient(180deg, #eff6ff 0%, #ffffff 100%)', borderRadius: '12px 12px 0 0' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <img src="/new_logo.jpg" alt="Logo" style={{ width: '44px', height: '44px', borderRadius: '50%', objectFit: 'cover', border: '2px solid #cbd5e1' }} />
                <div>
                  <h1 style={{ margin: 0, fontSize: '1.15rem', fontWeight: '900', color: '#0f2d5c', letterSpacing: '0.4px' }}>
                    GOVERNMENT HOSPITAL, VIRUDHACHALAM
                  </h1>
                  <div style={{ fontSize: '0.71rem', fontWeight: '700', color: '#475569', marginTop: '1px' }}>
                    DEPARTMENT OF HEALTH &amp; FAMILY WELFARE • GOVERNMENT OF TAMIL NADU
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => {
                    setShowSavedReportsModal(true);
                    fetchSavedReports(savedReportsSearch);
                  }}
                  style={{
                    backgroundColor: '#0f766e',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '7px',
                    padding: '6px 11px',
                    fontSize: '0.78rem',
                    fontWeight: '800',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px'
                  }}
                >
                  <BookOpen size={14} /> Saved Reports
                </button>
                <div style={{ backgroundColor: '#0f3b7a', color: '#ffffff', padding: '7px 16px', borderRadius: '8px', fontSize: '0.88rem', fontWeight: '800', letterSpacing: '0.3px' }}>
                  Discharge Entry &amp; Discharge Summary
                </div>
              </div>
            </div>
          </div>

          {/* Form Body */}
          <div style={{ padding: '0.85rem 1rem 1rem', display: 'flex', flexDirection: 'column', gap: '11px' }}>
            {/* 1. DISCHARGE ENTRY – PATIENT SEARCH (Keyboard-First) */}
            <div style={{ border: '1.5px solid #2563eb', borderRadius: '10px', overflow: 'hidden', backgroundColor: '#ffffff' }}>
              <div style={{ backgroundColor: '#0b4aa2', color: '#ffffff', padding: '6px 12px', fontSize: '0.86rem', fontWeight: '800', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>1. Discharge Entry – Patient Search</span>
                <span style={{ fontSize: '0.72rem', fontWeight: '600', opacity: 0.9 }}>Keyboard: IP Number → Enter → N/D/R/A → Enter</span>
              </div>
              <div style={{ padding: '10px 12px', display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#f8fafc' }}>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <label style={{ fontWeight: '800', fontSize: '0.82rem', color: '#1e293b', whiteSpace: 'nowrap' }}>
                    Discharge Date <span style={{ color: '#dc2626' }}>*</span>
                  </label>
                  <input
                    type="date"
                    value={dischargeDate}
                    onChange={(e) => setDischargeDate(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        ipInputRef.current?.focus();
                      }
                    }}
                    style={{ padding: '5px 8px', borderRadius: '6px', border: '1.5px solid #94a3b8', fontSize: '0.84rem', fontWeight: '700', color: '#0f172a', backgroundColor: '#ffffff' }}
                  />
                </div>

                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <label style={{ fontWeight: '800', fontSize: '0.82rem', color: '#1e293b', whiteSpace: 'nowrap' }}>
                    Discharge Time <span style={{ color: '#dc2626' }}>*</span>
                  </label>
                  <input
                    type="time"
                    value={dischargeTime}
                    onChange={(e) => setDischargeTime(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        ipInputRef.current?.focus();
                      }
                    }}
                    style={{ padding: '5px 8px', borderRadius: '6px', border: '1.5px solid #94a3b8', fontSize: '0.84rem', fontWeight: '700', color: '#0f172a', backgroundColor: '#ffffff' }}
                  />
                </div>

                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', flex: '1 1 260px', justifyContent: 'flex-end' }}>
                  <label style={{ fontWeight: '800', fontSize: '0.82rem', color: '#1e293b', whiteSpace: 'nowrap' }}>
                    IP Number <span style={{ color: '#dc2626' }}>*</span>
                  </label>
                  <input
                    ref={ipInputRef}
                    type="text"
                    value={ipSearchInput}
                    onChange={(e) => {
                      setIpSearchInput(e.target.value);
                      if (lookupError) setLookupError('');
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleFetchByIp();
                      }
                    }}
                    placeholder="e.g. 2026-39235 or 39235"
                    style={{
                      padding: '6px 10px',
                      borderRadius: '7px',
                      border: '2px solid #dc2626',
                      fontFamily: 'monospace',
                      fontSize: '0.95rem',
                      fontWeight: '900',
                      color: '#0f172a',
                      backgroundColor: '#ffffff',
                      minWidth: '175px',
                      maxWidth: '220px',
                      flex: 1
                    }}
                  />
                  <button
                    type="button"
                    disabled={loadingPatient}
                    onClick={() => handleFetchByIp()}
                    style={{
                      backgroundColor: '#1d4ed8',
                      color: '#ffffff',
                      border: 'none',
                      borderRadius: '7px',
                      padding: '7px 14px',
                      fontSize: '0.84rem',
                      fontWeight: '800',
                      cursor: loadingPatient ? 'wait' : 'pointer',
                      whiteSpace: 'nowrap'
                    }}
                  >
                    {loadingPatient ? 'Searching...' : 'Fetch (Enter)'}
                  </button>
                </div>
              </div>
              {lookupError && (
                <div style={{ padding: '6px 12px', backgroundColor: '#fef2f2', borderTop: '1px solid #fecaca', color: '#b91c1c', fontSize: '0.8rem', fontWeight: '700', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <AlertCircle size={15} /> {lookupError}
                </div>
              )}
            </div>

            {loadingPatient ? (
              <div style={{ padding: '2rem', textAlign: 'center', color: '#64748b', fontWeight: '700' }}>
                Loading patient particulars...
              </div>
            ) : (
              <>
                {/* 2. PATIENT DETAILS (AUTO FETCH) */}
                <div style={{ border: '1.5px solid #2563eb', borderRadius: '10px', overflow: 'hidden', backgroundColor: '#ffffff' }}>
                  <div style={{ backgroundColor: '#0b4aa2', color: '#ffffff', padding: '6px 12px', fontSize: '0.86rem', fontWeight: '800', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span>2. Patient Details (Auto Fetch)</span>
                    {patient?.patientId && (
                      <span style={{ fontSize: '0.73rem', fontWeight: '800', backgroundColor: isAlreadyDischarged ? '#16a34a' : '#f59e0b', color: '#ffffff', padding: '2px 8px', borderRadius: '999px' }}>
                        {isAlreadyDischarged ? `Discharged${dischargeNo ? ` • ${dischargeNo}` : ''}` : 'Active Patient'}
                      </span>
                    )}
                  </div>
                  <div style={{ padding: '10px 12px', display: 'grid', gridTemplateColumns: 'minmax(170px, 0.9fr) minmax(200px, 1.3fr) minmax(220px, 1.2fr) minmax(190px, 1fr)', gap: '10px', alignItems: 'center' }}>
                    <div style={{ backgroundColor: '#fef9c3', border: '2px solid #eab308', borderRadius: '9px', padding: '7px 11px', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                      <span style={{ fontSize: '0.7rem', fontWeight: '900', color: '#854d0e', letterSpacing: '0.5px', textTransform: 'uppercase' }}>
                        IP Number
                      </span>
                      <span style={{ fontFamily: 'monospace', fontSize: '1.35rem', fontWeight: '900', color: '#0f172a', lineHeight: '1.2', whiteSpace: 'nowrap', marginTop: '2px' }}>
                        {ipDisplay}
                      </span>
                    </div>

                    <div style={{ backgroundColor: '#f5d0fe', border: '2px solid #c026d3', borderRadius: '9px', padding: '7px 11px', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                      <span style={{ fontSize: '0.7rem', fontWeight: '900', color: '#701a75', letterSpacing: '0.5px', textTransform: 'uppercase' }}>
                        Patient Name
                      </span>
                      <span style={{ fontSize: '1.12rem', fontWeight: '900', color: '#1e1b4b', lineHeight: '1.2', wordBreak: 'break-word', marginTop: '2px' }}>
                        {nameDisplay}
                      </span>
                    </div>

                    <div style={{ fontSize: '0.8rem', lineHeight: '1.55', color: '#0f172a' }}>
                      <div><strong style={{ color: '#475569' }}>Age / Gender :</strong> <span style={{ fontWeight: '800' }}>{ageGenderDisplay}</span></div>
                      <div><strong style={{ color: '#475569' }}>Case Type :</strong> <span style={{ fontWeight: '800' }}>{patient?.caseType || 'NON MLC'}</span></div>
                      <div><strong style={{ color: '#475569' }}>Admission Date &amp; Time :</strong> <span style={{ fontWeight: '800' }}>{admDateTimeDisplay || '—'}</span></div>
                    </div>

                    <div style={{ fontSize: '0.8rem', lineHeight: '1.55', color: '#0f172a' }}>
                      <div><strong style={{ color: '#475569' }}>Admitted Ward :</strong> <span style={{ fontWeight: '900', color: '#1d4ed8' }}>{patient?.wardName || '—'}</span></div>
                      <div><strong style={{ color: '#475569' }}>Attender / Relative :</strong> <span style={{ fontWeight: '800' }}>{patient?.motherName || '—'}</span></div>
                      <div><strong style={{ color: '#475569' }}>Mobile No :</strong> <span style={{ fontWeight: '800' }}>{patient?.mobileNo || patient?.address || '—'}</span></div>
                    </div>
                  </div>
                </div>

                {/* 3. DISCHARGE ENTRY (Keyboard N / D / R / A + Save Discharge Entry) */}
                <div style={{ border: '1.5px solid #2563eb', borderRadius: '10px', overflow: 'hidden', backgroundColor: '#ffffff' }}>
                  <div style={{ backgroundColor: '#0b4aa2', color: '#ffffff', padding: '6px 12px', fontSize: '0.86rem', fontWeight: '800', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span>3. Discharge Entry</span>
                    <span style={{ fontSize: '0.72rem', fontWeight: '600', opacity: 0.9 }}>Press N / D / R / A then Enter to Save Discharge Entry</span>
                  </div>
                  <div
                    ref={dischargeTypeRef}
                    tabIndex={0}
                    onKeyDown={(e) => {
                      const k = e.key.toUpperCase();
                      if (['N', 'D', 'R', 'A'].includes(k) && !e.ctrlKey && !e.altKey) {
                        e.preventDefault();
                        handleSelectDischargeKey(k);
                        return;
                      }
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleSaveDischargeEntry();
                      }
                    }}
                    style={{ padding: '10px 12px', display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#f8fafc', outline: 'none' }}
                  >
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <span style={{ fontSize: '0.76rem', fontWeight: '800', color: '#1e293b' }}>
                        Discharge Type <span style={{ color: '#dc2626' }}>*</span>
                      </span>
                      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                        {DISCHARGE_ENTRY_OPTIONS.map((opt) => {
                          const isSelected = dischargeEntryKey === opt.key;
                          return (
                            <button
                              key={opt.key}
                              type="button"
                              onClick={() => handleSelectDischargeKey(opt.key)}
                              style={{
                                minWidth: '86px',
                                padding: '5px 10px',
                                borderRadius: '8px',
                                border: `2px solid ${opt.border}`,
                                backgroundColor: isSelected ? opt.activeBg : opt.bg,
                                color: isSelected ? '#ffffff' : opt.text,
                                cursor: 'pointer',
                                textAlign: 'center',
                                boxShadow: isSelected ? '0 2px 8px rgba(15, 23, 42, 0.2)' : 'none'
                              }}
                            >
                              <div style={{ fontSize: '1rem', fontWeight: '900', lineHeight: 1.1 }}>{opt.key}</div>
                              <div style={{ fontSize: '0.71rem', fontWeight: '800', marginTop: '1px', whiteSpace: 'nowrap' }}>{opt.label}</div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <span style={{ fontSize: '0.76rem', fontWeight: '800', color: '#1e293b' }}>Discharge No.</span>
                      <div style={{
                        padding: '7px 12px',
                        borderRadius: '7px',
                        border: isAlreadyDischarged && dischargeNo ? '1.5px solid #16a34a' : '1.5px solid #94a3b8',
                        backgroundColor: isAlreadyDischarged && dischargeNo ? '#dcfce7' : '#e2e8f0',
                        color: isAlreadyDischarged && dischargeNo ? '#166534' : '#475569',
                        fontWeight: '800',
                        fontSize: '0.84rem',
                        fontFamily: dischargeNo ? 'monospace' : 'inherit',
                        minWidth: '175px',
                        textAlign: 'center'
                      }}>
                        {dischargeNo || '(Auto Generate on Save)'}
                      </div>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <span style={{ fontSize: '0.76rem', fontWeight: '800', color: '#1e293b' }}>Discharge Date &amp; Time</span>
                      <div style={{ padding: '7px 12px', borderRadius: '7px', border: '1.5px solid #cbd5e1', backgroundColor: '#ffffff', color: '#0f172a', fontWeight: '800', fontSize: '0.84rem', whiteSpace: 'nowrap' }}>
                        {disDateDisplay} &nbsp; {disTimeDisplay}
                      </div>
                    </div>

                    {!isViewerOnly && (
                      <button
                        type="button"
                        disabled={!patient?.patientId || savingDischargeEntry}
                        onClick={handleSaveDischargeEntry}
                        style={{
                          backgroundColor: isAlreadyDischarged && dischargeNo ? '#0f766e' : '#15803d',
                          color: '#ffffff',
                          border: 'none',
                          borderRadius: '8px',
                          padding: '10px 18px',
                          fontSize: '0.88rem',
                          fontWeight: '800',
                          cursor: (!patient?.patientId || savingDischargeEntry) ? 'not-allowed' : 'pointer',
                          opacity: !patient?.patientId ? 0.6 : 1,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          boxShadow: '0 2px 8px rgba(21, 128, 61, 0.25)',
                          marginTop: '14px'
                        }}
                      >
                        <CheckCircle2 size={16} />
                        {savingDischargeEntry
                          ? 'Saving...'
                          : isAlreadyDischarged && dischargeNo
                            ? 'Discharged ✓'
                            : 'Save Discharge Entry'}
                      </button>
                    )}
                  </div>
                  {dischargeEntryError && (
                    <div style={{ padding: '6px 12px', backgroundColor: '#fef2f2', borderTop: '1px solid #fecaca', color: '#b91c1c', fontSize: '0.8rem', fontWeight: '700', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <AlertCircle size={15} /> {dischargeEntryError}
                    </div>
                  )}
                </div>

                {/* 4. DISCHARGE SUMMARY (TYPE BELOW) */}
                <div style={{ backgroundColor: '#5b21b6', color: '#ffffff', padding: '6px 12px', borderRadius: '8px 8px 0 0', fontSize: '0.86rem', fontWeight: '800', marginBottom: '-11px' }}>
                  4. Discharge Summary (Type Below)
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

                {/* UNIFIED CLINICAL SUMMARY & MEDICINE PRESCRIPTION (SINGLE PARAGRAPH BOX) */}
                {!isViewerOnly && (
                <div style={{ border: '1.5px solid #93c5fd', borderRadius: '8px', overflow: 'hidden', backgroundColor: '#ffffff' }}>
                  <div style={{ backgroundColor: '#eff6ff', padding: '6px 10px', borderBottom: '1px solid #bfdbfe', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                    <span style={{ fontWeight: '900', fontSize: '0.84rem', color: '#0f3b7a' }}>
                      CLINICAL SUMMARY &amp; MEDICINE PRESCRIPTION (Single Paragraph)
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                      <span style={{ backgroundColor: '#ede9fe', color: '#5b21b6', border: '1px solid #c4b5fd', borderRadius: '6px', padding: '3px 9px', fontSize: '0.73rem', fontWeight: '800' }}>
                        ⚡ Quick Insert (Ctrl / Shift / F1–F10)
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
                      placeholder="Type or insert BP, Hb, Platelet, Medicines (Tab. Paracetamol – 1-0-1, Tab. Ranitidine – 1-0-0, ...), Injections, Advice & Follow Up in a single paragraph..."
                      style={{
                        width: '100%',
                        padding: '10px 12px',
                        borderRadius: '6px',
                        border: '1.5px solid #000000',
                        fontSize: '15px',
                        fontWeight: '700',
                        lineHeight: '1.5',
                        color: '#000000',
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
                )}

                {/* Bottom Keyboard-Shortcut Action Bar */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', justifyContent: 'space-between', alignItems: 'center', paddingTop: '6px', borderTop: '1px solid #e2e8f0' }}>
                  <button
                    type="button"
                    onClick={handleClear}
                    style={{ backgroundColor: '#ffffff', color: '#1e293b', border: '1.5px solid #94a3b8', borderRadius: '7px', padding: '8px 14px', fontSize: '0.84rem', fontWeight: '800', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                  >
                    <RotateCcw size={15} /> Clear (F2)
                  </button>

                  <button
                    type="button"
                    onClick={handleNewEntry}
                    style={{ backgroundColor: '#eff6ff', color: '#1d4ed8', border: '1.5px solid #60a5fa', borderRadius: '7px', padding: '8px 14px', fontSize: '0.84rem', fontWeight: '800', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                  >
                    <Plus size={15} /> New Entry (F3)
                  </button>

                  {!isViewerOnly && (
                    <button
                      type="button"
                      disabled={savingReport}
                      onClick={handleSaveReport}
                      style={{ backgroundColor: '#15803d', color: '#ffffff', border: 'none', borderRadius: '7px', padding: '9px 18px', fontSize: '0.88rem', fontWeight: '800', cursor: savingReport ? 'wait' : 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px', boxShadow: '0 2px 8px rgba(21, 128, 61, 0.25)' }}
                    >
                      <Save size={15} /> {savingReport ? 'Saving...' : 'Save Summary (F5)'}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => window.print()}
                    style={{ backgroundColor: '#0f4c9c', color: '#ffffff', border: 'none', borderRadius: '7px', padding: '9px 16px', fontSize: '0.85rem', fontWeight: '800', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                  >
                    <Printer size={15} /> Print Discharge Summary (F6)
                  </button>

                  <button
                    type="button"
                    disabled={exportingPdf}
                    onClick={handleDownloadPdf}
                    style={{ backgroundColor: '#16a34a', color: '#ffffff', border: 'none', borderRadius: '7px', padding: '8px 14px', fontSize: '0.84rem', fontWeight: '800', cursor: exportingPdf ? 'wait' : 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px', boxShadow: '0 2px 8px rgba(22, 163, 74, 0.25)' }}
                  >
                    <Download size={15} />
                    <span>{exportingPdf ? 'Generating...' : 'PDF'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigate('/patient-search')}
                    style={{ backgroundColor: '#fef2f2', color: '#b91c1c', border: '1.5px solid #fca5a5', borderRadius: '7px', padding: '8px 14px', fontSize: '0.84rem', fontWeight: '800', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                  >
                    <X size={15} /> Exit (Esc)
                  </button>
                </div>
              </>
            )}
          </div>
        </div>

        {/* ================= OFF-SCREEN SINGLE-PAGE A4 PRINT / PDF TEMPLATE ================= */}
        <div
          className="ds-print-area"
          style={{ position: 'fixed', left: '-99999px', top: 0, width: '794px', pointerEvents: 'none', zIndex: -1, display: 'flex', flexDirection: 'column', gap: '10px' }}
        >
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
                minHeight: '275mm',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px'
              }}
            >
              {/* A4 Header */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', borderBottom: '2px solid #000000', paddingBottom: '6px' }}>
                <img src="/new_logo.jpg" alt="Logo" style={{ width: '42px', height: '42px', borderRadius: '50%', objectFit: 'cover' }} />
                <div style={{ flex: 1, textAlign: 'center', paddingRight: '36px' }}>
                  <div style={{ fontSize: '18px', fontWeight: '900', color: '#000000' }}>GOVERNMENT HOSPITAL, VIRUDHACHALAM</div>
                  <div style={{ fontSize: '12px', fontWeight: '800', color: '#000000' }}>DEPARTMENT OF HEALTH &amp; FAMILY WELFARE</div>
                  <div style={{ fontSize: '12px', fontWeight: '800', color: '#000000' }}>GOVERNMENT OF TAMIL NADU</div>
                </div>
              </div>

              {/* Report Banner */}
              <div style={{ backgroundColor: '#e0f2fe', border: '1.5px solid #000000', borderRadius: '6px', padding: '5px 8px', textAlign: 'center' }}>
                <div style={{ fontSize: '14px', fontWeight: '900', color: '#000000' }}>
                  COMPREHENSIVE PATIENT CLINICAL &amp; INPATIENT MEDICAL REPORT
                </div>
                <div style={{ fontSize: '13px', fontWeight: '800', color: '#000000' }}>
                  – Discharge Summary –
                </div>
              </div>

              {/* PDF PATIENT DETAILS DESIGN: Top Row = Extra-Large IP Number (Left) + Extra-Large Full Name (Right) */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                <div style={{ backgroundColor: '#fef08a', border: '2px solid #000000', borderRadius: '8px', padding: '6px 10px' }}>
                  <div style={{ fontSize: '11px', fontWeight: '900', color: '#000000', letterSpacing: '0.5px' }}>
                    PATIENT IP NUMBER
                  </div>
                  <div style={{ fontFamily: 'monospace', fontSize: '21px', fontWeight: '900', color: '#000000', letterSpacing: '0.7px', lineHeight: '1.18', whiteSpace: 'nowrap', marginTop: '2px' }}>
                    {ipDisplay}
                  </div>
                </div>

                <div style={{ backgroundColor: '#f5d0fe', border: '2px solid #000000', borderRadius: '8px', padding: '6px 10px' }}>
                  <div style={{ fontSize: '11px', fontWeight: '900', color: '#000000', letterSpacing: '0.5px' }}>
                    PATIENT FULL NAME
                  </div>
                  <div style={{ fontSize: '19px', fontWeight: '900', color: '#000000', letterSpacing: '0.4px', lineHeight: '1.18', wordBreak: 'break-word', marginTop: '2px' }}>
                    {nameDisplay}
                  </div>
                </div>
              </div>

              {/* Next Row (Directly BELOW IP Number & Full Name): Discharge Type (Left) + Discharge Date & Time (Right) */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', padding: '5px 8px', backgroundColor: '#f8fafc', border: '1.5px solid #000000', borderRadius: '6px', fontSize: '13px', fontWeight: '800', color: '#000000' }}>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <strong style={{ color: '#000000' }}>Discharge Type :</strong>
                  <span style={{ backgroundColor: '#fce7f3', color: '#000000', border: '1.5px solid #000000', fontWeight: '900', padding: '2px 9px', borderRadius: '5px' }}>
                    {dischargeType}
                  </span>
                </div>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <strong style={{ color: '#000000' }}>Discharge Date &amp; Time :</strong>
                  <span style={{ backgroundColor: '#fef9c3', color: '#000000', border: '1.5px solid #000000', fontWeight: '900', padding: '2px 8px', borderRadius: '5px' }}>
                    {disDateDisplay} {disTimeDisplay}
                  </span>
                </div>
              </div>

              {/* Particulars Table */}
              <div>
                <div style={{ fontSize: '13.5px', fontWeight: '900', color: '#000000', marginBottom: '3px' }}>
                  1. PATIENT &amp; CLINICAL DIAGNOSIS PARTICULARS
                </div>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px', fontWeight: '700', color: '#000000', border: '1.5px solid #000000' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#0f4c9c', color: '#ffffff' }}>
                      <th style={{ padding: '5px 7px', textAlign: 'left', fontWeight: '800', border: '1px solid #000000' }}>Field</th>
                      <th style={{ padding: '5px 7px', textAlign: 'left', fontWeight: '800', border: '1px solid #000000' }}>Details</th>
                      <th style={{ padding: '5px 7px', textAlign: 'left', fontWeight: '800', border: '1px solid #000000' }}>Field</th>
                      <th style={{ padding: '5px 7px', textAlign: 'left', fontWeight: '800', border: '1px solid #000000' }}>Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td style={{ padding: '5px 7px', fontWeight: '800', color: '#000000', backgroundColor: '#f8fafc', border: '1px solid #000000' }}>Age / Gender</td>
                      <td style={{ padding: '5px 7px', fontWeight: '800', color: '#000000', border: '1px solid #000000' }}>{ageGenderDisplay}</td>
                      <td style={{ padding: '5px 7px', fontWeight: '800', color: '#000000', backgroundColor: '#f8fafc', border: '1px solid #000000' }}>Admission Date &amp; Time</td>
                      <td style={{ padding: '5px 7px', fontWeight: '800', color: '#000000', border: '1px solid #000000' }}>{admDateTimeDisplay || '—'}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: '5px 7px', fontWeight: '800', color: '#000000', backgroundColor: '#f8fafc', border: '1px solid #000000' }}>IP No / Case Type</td>
                      <td style={{ padding: '5px 7px', fontWeight: '800', color: '#000000', border: '1px solid #000000' }}>{ipDisplay} / {patient?.caseType || 'NON MLC'}</td>
                      <td style={{ padding: '5px 7px', fontWeight: '800', color: '#000000', backgroundColor: '#f8fafc', border: '1px solid #000000' }}>Admitted Ward</td>
                      <td style={{ padding: '5px 7px', fontWeight: '800', color: '#000000', border: '1px solid #000000' }}>{patient?.wardName || '—'}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: '5px 7px', fontWeight: '800', color: '#000000', backgroundColor: '#f8fafc', border: '1px solid #000000' }}>Mobile</td>
                      <td style={{ padding: '5px 7px', fontWeight: '800', color: '#000000', border: '1px solid #000000' }}>{patient?.mobileNo || '—'}</td>
                      <td style={{ padding: '5px 7px', fontWeight: '800', color: '#000000', backgroundColor: '#f8fafc', border: '1px solid #000000' }}>Attender / Relative</td>
                      <td style={{ padding: '5px 7px', fontWeight: '800', color: '#000000', border: '1px solid #000000' }}>{patient?.motherName || '—'}</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Condition Pill */}
              <div style={{ textAlign: 'center' }}>
                <span style={{ display: 'inline-block', backgroundColor: '#dcfce7', border: '1.5px solid #000000', color: '#000000', padding: '4px 16px', borderRadius: '6px', fontSize: '13.5px', fontWeight: '900' }}>
                  Condition at Discharge : <span style={{ color: '#000000' }}>{effectiveCondition}</span>
                </span>
              </div>

              {/* Unified Clinical Summary & Medicine Prescription Box (15px Bold Pure Black, expands to fill Page 1) */}
              {!isViewerOnly && (
              <div style={{ flex: 1, border: '1.5px solid #000000', borderRadius: '6px', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                <div style={{ backgroundColor: '#eff6ff', padding: '5px 8px', borderBottom: '1.5px solid #000000', fontSize: '13.5px', fontWeight: '900', color: '#000000' }}>
                  CLINICAL SUMMARY &amp; MEDICINE PRESCRIPTION
                </div>
                <div
                  style={{
                    padding: '8px 10px',
                    fontSize: '15px',
                    fontWeight: '700',
                    lineHeight: '1.45',
                    color: '#000000',
                    whiteSpace: 'pre-wrap',
                    overflowWrap: 'anywhere',
                    wordBreak: 'break-word',
                  }}
                >
                  {(page2Text ? page1Text : clinicalSummary) || '—'}
                </div>
              </div>
              )}

              {/* Signatures Footer on Page 1 (Reference UI Design: 2 signature boxes with divider & signature lines) */}
              <div style={{ marginTop: 'auto', display: 'grid', gridTemplateColumns: '1fr 1fr', borderTop: '1.5px solid #000000', fontSize: '12.5px', fontWeight: '800', color: '#000000' }}>
                <div style={{ padding: '8px 10px 6px', borderRight: '1.5px solid #000000', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', minHeight: '52px' }}>
                  <div>
                    <div style={{ fontWeight: '900', color: '#000000' }}>Prepared By / Staff Nurse</div>
                    <div style={{ fontSize: '11.5px', fontWeight: '700', color: '#000000' }}>Medical Records Section, GH Virudhachalam</div>
                  </div>
                  <div style={{ borderBottom: '1.5px solid #000000', marginTop: '16px', width: '88%' }} />
                </div>
                <div style={{ padding: '8px 10px 6px', textAlign: 'right', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', alignItems: 'flex-end', minHeight: '52px' }}>
                  <div>
                    <div style={{ fontWeight: '900', color: '#000000' }}>Medical Officer / Duty Doctor</div>
                  </div>
                  <div style={{ borderBottom: '1.5px solid #000000', marginTop: '16px', width: '88%' }} />
                </div>
              </div>
            </div>

            <div className="ds-page-badge" style={{ backgroundColor: '#fce7f3', border: '1.5px solid #f472b6', color: '#9d174d', fontWeight: '800', fontSize: '0.76rem', padding: '6px 8px', borderRadius: '8px', textAlign: 'center', minWidth: '64px', marginTop: '48px' }}>
              Page - 1<br />(A4)
            </div>
          </div>

          {/* PAGE 2 (A4) - Automatically rendered only when lengthy Clinical Summary overflows Page 1 */}
          {page2Text && !isViewerOnly && (
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
            <div
              ref={page2Ref}
              className="ds-a4-card ds-a4-page-2"
              style={{
                flex: 1,
                backgroundColor: '#ffffff',
                borderRadius: '10px',
                border: '1.5px solid #000000',
                padding: '16px 18px',
                minHeight: '275mm',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px'
              }}
            >
              <div style={{ borderBottom: '2px solid #000000', paddingBottom: '6px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                <div style={{ fontSize: '14px', fontWeight: '900', color: '#000000' }}>
                  GOVERNMENT HOSPITAL, VIRUDHACHALAM — DISCHARGE SUMMARY (PAGE 2 OF 2)
                </div>
                <div style={{ fontSize: '12.5px', fontWeight: '900', color: '#000000' }}>
                  IP No: {ipDisplay} | Patient: {nameDisplay}
                </div>
              </div>

              <div style={{ border: '1.5px solid #000000', borderRadius: '6px', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                <div style={{ backgroundColor: '#eff6ff', padding: '5px 8px', borderBottom: '1.5px solid #000000', fontSize: '13.5px', fontWeight: '900', color: '#000000' }}>
                  CLINICAL SUMMARY &amp; MEDICINE PRESCRIPTION (Continued)
                </div>
                <div
                  style={{
                    padding: '8px 10px',
                    fontSize: '15px',
                    fontWeight: '700',
                    lineHeight: '1.45',
                    color: '#000000',
                    whiteSpace: 'pre-wrap',
                    overflowWrap: 'anywhere',
                    wordBreak: 'break-word',
                  }}
                >
                  {page2Text}
                </div>
              </div>

              <div style={{ marginTop: 'auto', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', paddingTop: '10px', borderTop: '1.5px solid #000000', fontSize: '12.5px', fontWeight: '800', color: '#000000' }}>
                <div>
                  <div style={{ fontWeight: '900', color: '#000000' }}>Prepared By / Staff Nurse</div>
                  <div style={{ fontSize: '11.5px', fontWeight: '700', color: '#000000' }}>Medical Records Section, GH Virudhachalam</div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontWeight: '900', color: '#000000' }}>Medical Officer / Duty Doctor</div>
                  <div style={{ fontSize: '11.5px', fontWeight: '700', color: '#000000' }}>Generated on : {generatedAt}</div>
                </div>
              </div>
            </div>

            <div className="ds-page-badge" style={{ backgroundColor: '#fce7f3', border: '1.5px solid #f472b6', color: '#9d174d', fontWeight: '800', fontSize: '0.76rem', padding: '6px 8px', borderRadius: '8px', textAlign: 'center', minWidth: '64px', marginTop: '48px' }}>
              Page - 2<br />(A4)
            </div>
          </div>
          )}
        </div>

        {/* ================= RIGHT PANE (ENTRY MODE): SHORTCUT MASTER & WORKFLOW ================= */}
        {!isViewerOnly && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {/* Shortcut Master – Setup & Mapping */}
            <div style={{ backgroundColor: '#ffffff', borderRadius: '12px', border: '1.5px solid #93c5fd', boxShadow: '0 8px 24px rgba(15, 45, 92, 0.1)', overflow: 'hidden' }}>
              <div style={{ padding: '10px 14px', background: 'linear-gradient(180deg, #eff6ff 0%, #ffffff 100%)', borderBottom: '1px solid #cbd5e1', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                <div style={{ fontWeight: '900', fontSize: '0.96rem', color: '#0f2d5c', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span>⚙️ Shortcut Master – Setup &amp; Mapping</span>
                </div>
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => {
                      setShortcutModalError('');
                      setShortcutModal({
                        open: true,
                        mode: 'ADD',
                        id: null,
                        group: shortcutTab,
                        key: shortcutTab === 'CTRL' ? 'Ctrl + ' : shortcutTab === 'SHIFT' ? 'Shift + ' : 'F',
                        code: '',
                        templateName: '',
                        inputFormat: 'Text',
                        autoOutput: '',
                      });
                    }}
                    style={{ backgroundColor: '#16a34a', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '5px 11px', fontSize: '0.78rem', fontWeight: '800', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                  >
                    <Plus size={14} /> Add
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const sel = shortcutMaster.find((s) => s.id === selectedShortcutId) || shortcutMaster.find((s) => s.group === shortcutTab);
                      if (!sel) {
                        showToast('Select a shortcut row first.');
                        return;
                      }
                      setShortcutModalError('');
                      setShortcutModal({ open: true, mode: 'EDIT', ...sel });
                    }}
                    style={{ backgroundColor: '#2563eb', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '5px 11px', fontSize: '0.78rem', fontWeight: '800', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                  >
                    <Pencil size={13} /> Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const sel = shortcutMaster.find((s) => s.id === selectedShortcutId);
                      if (!sel) {
                        showToast('Select a shortcut row to delete.');
                        return;
                      }
                      const next = shortcutMaster.filter((s) => s.id !== sel.id);
                      saveShortcutMaster(next);
                      setSelectedShortcutId(next[0]?.id || null);
                      showToast(`Deleted shortcut ${sel.key}`);
                    }}
                    style={{ backgroundColor: '#dc2626', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '5px 11px', fontSize: '0.78rem', fontWeight: '800', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                  >
                    <Trash2 size={13} /> Delete
                  </button>
                </div>
              </div>

              {/* Tabs: Control (Ctrl + 1 ~ 9) | Shift (Shift + 1 ~ 9) | F1–F10 Cases */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', borderBottom: '1px solid #cbd5e1', backgroundColor: '#f8fafc' }}>
                {[
                  { id: 'CTRL', label: 'Control (Ctrl + 1 ~ 9)', activeBg: '#dbeafe', activeColor: '#1e3a8a' },
                  { id: 'SHIFT', label: 'Shift (Shift + 1 ~ 9)', activeBg: '#dcfce7', activeColor: '#166534' },
                  { id: 'CASE', label: 'F1–F10 Cases', activeBg: '#fef3c7', activeColor: '#92400e' },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setShortcutTab(t.id)}
                    style={{
                      padding: '8px 6px',
                      border: 'none',
                      borderBottom: shortcutTab === t.id ? '3px solid #1d4ed8' : '3px solid transparent',
                      backgroundColor: shortcutTab === t.id ? t.activeBg : 'transparent',
                      color: shortcutTab === t.id ? t.activeColor : '#475569',
                      fontWeight: '800',
                      fontSize: '0.78rem',
                      cursor: 'pointer',
                    }}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {/* Active Tab Table */}
              <div style={{ overflowX: 'auto', maxHeight: '420px', overflowY: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#0f4c9c', color: '#ffffff', position: 'sticky', top: 0 }}>
                      <th style={{ padding: '6px 8px', textAlign: 'left', width: '44px' }}>S.No</th>
                      <th style={{ padding: '6px 8px', textAlign: 'left', width: '88px' }}>Key</th>
                      <th style={{ padding: '6px 8px', textAlign: 'left', width: '130px' }}>Template Name</th>
                      <th style={{ padding: '6px 8px', textAlign: 'left', width: '105px' }}>Input Format</th>
                      <th style={{ padding: '6px 8px', textAlign: 'left' }}>Auto Output (Click to Insert)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shortcutMaster
                      .filter((s) => s.group === shortcutTab)
                      .map((row, idx) => {
                        const isSelected = row.id === selectedShortcutId;
                        return (
                          <tr
                            key={row.id}
                            onClick={() => {
                              setSelectedShortcutId(row.id);
                              insertShortcutOutput(row.autoOutput);
                              showToast(`Inserted ${row.key}: ${row.templateName}`);
                            }}
                            style={{
                              cursor: 'pointer',
                              backgroundColor: isSelected ? '#eff6ff' : idx % 2 === 0 ? '#ffffff' : '#f8fafc',
                              borderBottom: '1px solid #e2e8f0',
                            }}
                            title="Click to insert into Clinical Summary & Medicine Prescription paragraph"
                          >
                            <td style={{ padding: '6px 8px', fontWeight: '700', color: '#334155' }}>{idx + 1}</td>
                            <td style={{ padding: '6px 8px', fontWeight: '800', color: '#1d4ed8', whiteSpace: 'nowrap' }}>{row.key}</td>
                            <td style={{ padding: '6px 8px', fontWeight: '700', color: '#0f172a' }}>{row.templateName}</td>
                            <td style={{ padding: '6px 8px', color: '#475569' }}>{row.inputFormat}</td>
                            <td style={{ padding: '6px 8px', color: '#0f172a' }}>{row.autoOutput}</td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Workflow / செயல்முறை Card */}
            <div style={{ backgroundColor: '#ffffff', borderRadius: '12px', border: '1.5px solid #c4b5fd', boxShadow: '0 4px 14px rgba(91, 33, 182, 0.08)', overflow: 'hidden' }}>
              <div style={{ backgroundColor: '#ede9fe', padding: '7px 14px', borderBottom: '1px solid #ddd6fe', fontWeight: '900', fontSize: '0.86rem', color: '#4c1d95', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Info size={16} color="#6d28d9" /> Workflow / செயல்முறை (Workflow)
              </div>
              <div style={{ padding: '10px 14px', display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.8rem', fontWeight: '700', color: '#1e293b' }}>
                <div>1️⃣ நோயாளியைத் தேடிச் சேமிக்கவும். (Patient Search → Select IP Number)</div>
                <div>2️⃣ சம்பந்தமான Template-ஐ (Ctrl+1~9 / Shift+1~9 / F1–F10) தேர்வு செய்து, விவரங்களை ஒரே Paragraph-ல் பெறவும்.</div>
                <div>3️⃣ தேவையான மாற்றங்களைச் செய்து Save செய்யவும்.</div>
                <div>4️⃣ Single-Page A4 Print (2mm Margin) / Download PDF செய்து பதிவை முடிக்கவும்.</div>
              </div>
            </div>
          </div>
        )}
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
      {/* ================= SHORTCUT MASTER ADD / EDIT MODAL ================= */}
      {shortcutModal.open && (
        <div
          onClick={() => setShortcutModal((p) => ({ ...p, open: false }))}
          style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.72)', zIndex: 10080, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ backgroundColor: '#ffffff', borderRadius: '12px', maxWidth: '540px', width: '96%', overflow: 'hidden', border: '2px solid #1d4ed8', boxShadow: '0 20px 50px rgba(0,0,0,0.35)' }}
          >
            <div style={{ background: 'linear-gradient(135deg, #0f2d5c 0%, #1d4ed8 100%)', color: '#ffffff', padding: '0.85rem 1.15rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontWeight: '900', fontSize: '0.98rem' }}>
                {shortcutModal.mode === 'ADD' ? 'Add Shortcut Template' : 'Edit Shortcut Template'}
              </span>
              <button type="button" onClick={() => setShortcutModal((p) => ({ ...p, open: false }))} style={{ background: 'none', border: 'none', color: '#ffffff', cursor: 'pointer' }}>
                <X size={18} />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!shortcutModal.key.trim() || !shortcutModal.templateName.trim() || !shortcutModal.autoOutput.trim()) {
                  setShortcutModalError('Key, Template Name, and Auto Output are required.');
                  return;
                }
                const derivedCode = shortcutModal.code.trim() || shortcutModal.key.replace(/[^0-9F]/gi, '').toUpperCase();
                if (shortcutModal.mode === 'ADD') {
                  const newItem = {
                    id: `sc-${Date.now()}`,
                    group: shortcutModal.group,
                    key: shortcutModal.key.trim(),
                    code: derivedCode,
                    templateName: shortcutModal.templateName.trim(),
                    inputFormat: shortcutModal.inputFormat.trim() || 'Text',
                    autoOutput: shortcutModal.autoOutput.trim(),
                  };
                  saveShortcutMaster([...shortcutMaster, newItem]);
                  setSelectedShortcutId(newItem.id);
                  showToast('Shortcut added ✓');
                } else {
                  const updated = shortcutMaster.map((s) =>
                    s.id === shortcutModal.id
                      ? {
                          ...s,
                          group: shortcutModal.group,
                          key: shortcutModal.key.trim(),
                          code: derivedCode,
                          templateName: shortcutModal.templateName.trim(),
                          inputFormat: shortcutModal.inputFormat.trim() || 'Text',
                          autoOutput: shortcutModal.autoOutput.trim(),
                        }
                      : s
                  );
                  saveShortcutMaster(updated);
                  showToast('Shortcut updated ✓');
                }
                setShortcutModal((p) => ({ ...p, open: false }));
              }}
              style={{ padding: '1rem 1.15rem', display: 'flex', flexDirection: 'column', gap: '10px' }}
            >
              {shortcutModalError && (
                <div style={{ backgroundColor: '#fee2e2', color: '#991b1b', padding: '6px 10px', borderRadius: '6px', fontSize: '0.8rem', fontWeight: '700' }}>
                  {shortcutModalError}
                </div>
              )}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                <div>
                  <label style={{ fontSize: '0.76rem', fontWeight: '800', color: '#334155' }}>Group</label>
                  <select
                    value={shortcutModal.group}
                    onChange={(e) => setShortcutModal((p) => ({ ...p, group: e.target.value }))}
                    style={{ width: '100%', padding: '6px 8px', borderRadius: '6px', border: '1.5px solid #cbd5e1', fontWeight: '700', fontSize: '0.84rem' }}
                  >
                    <option value="CTRL">Control (Ctrl + 1 ~ 9)</option>
                    <option value="SHIFT">Shift (Shift + 1 ~ 9)</option>
                    <option value="CASE">F1–F10 Case</option>
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: '0.76rem', fontWeight: '800', color: '#334155' }}>Shortcut Key</label>
                  <input
                    type="text"
                    value={shortcutModal.key}
                    onChange={(e) => setShortcutModal((p) => ({ ...p, key: e.target.value }))}
                    placeholder="e.g. Ctrl + 1 or F1"
                    style={{ width: '100%', padding: '6px 8px', borderRadius: '6px', border: '1.5px solid #cbd5e1', fontWeight: '700', fontSize: '0.84rem', boxSizing: 'border-box' }}
                  />
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                <div>
                  <label style={{ fontSize: '0.76rem', fontWeight: '800', color: '#334155' }}>Template Name</label>
                  <input
                    type="text"
                    value={shortcutModal.templateName}
                    onChange={(e) => setShortcutModal((p) => ({ ...p, templateName: e.target.value }))}
                    placeholder="e.g. BP / Accident Cases"
                    style={{ width: '100%', padding: '6px 8px', borderRadius: '6px', border: '1.5px solid #cbd5e1', fontWeight: '700', fontSize: '0.84rem', boxSizing: 'border-box' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.76rem', fontWeight: '800', color: '#334155' }}>Input Format</label>
                  <input
                    type="text"
                    value={shortcutModal.inputFormat}
                    onChange={(e) => setShortcutModal((p) => ({ ...p, inputFormat: e.target.value }))}
                    placeholder="e.g. 000/000 or Text"
                    style={{ width: '100%', padding: '6px 8px', borderRadius: '6px', border: '1.5px solid #cbd5e1', fontWeight: '700', fontSize: '0.84rem', boxSizing: 'border-box' }}
                  />
                </div>
              </div>
              <div>
                <label style={{ fontSize: '0.76rem', fontWeight: '800', color: '#334155' }}>Auto Output (Paragraph Format)</label>
                <textarea
                  rows={3}
                  value={shortcutModal.autoOutput}
                  onChange={(e) => setShortcutModal((p) => ({ ...p, autoOutput: e.target.value }))}
                  placeholder="e.g. Tab. Paracetamol – 1-0-1, Tab. Ranitidine – 1-0-0."
                  style={{ width: '100%', padding: '6px 8px', borderRadius: '6px', border: '1.5px solid #cbd5e1', fontWeight: '600', fontSize: '0.84rem', boxSizing: 'border-box' }}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '4px' }}>
                <button type="button" onClick={() => setShortcutModal((p) => ({ ...p, open: false }))} style={{ backgroundColor: '#e2e8f0', color: '#334155', border: 'none', borderRadius: '6px', padding: '7px 14px', fontWeight: '700', cursor: 'pointer' }}>
                  Cancel
                </button>
                <button type="submit" style={{ backgroundColor: '#15803d', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '7px 16px', fontWeight: '800', cursor: 'pointer' }}>
                  Save Shortcut
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= SAVE ERROR MODAL POPUP (CENTRE OF SCREEN, FULL RED COLOUR, BOLD WHITE TEXT) ================= */}
      {saveErrorModal.open && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.7)', zIndex: 10095, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <div style={{ backgroundColor: '#b91c1c', borderRadius: '14px', width: '100%', maxWidth: '470px', border: '3px solid #fca5a5', boxShadow: '0 22px 55px rgba(0, 0, 0, 0.45)', padding: '26px 24px', textAlign: 'center', color: '#ffffff' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', marginBottom: '12px' }}>
              <AlertCircle size={28} color="#ffffff" strokeWidth={2.5} />
              <span style={{ fontSize: '1.15rem', fontWeight: '900', letterSpacing: '0.6px', color: '#ffffff' }}>
                SAVE FAILED
              </span>
            </div>
            <div style={{ fontSize: '1.2rem', fontWeight: '900', color: '#ffffff', marginBottom: '10px' }}>
              Failed to Save to Database!
            </div>
            <div style={{ fontSize: '0.95rem', fontWeight: '800', color: '#ffffff', backgroundColor: 'rgba(0, 0, 0, 0.22)', border: '1px solid rgba(255, 255, 255, 0.35)', borderRadius: '8px', padding: '10px 12px', marginBottom: '18px', wordBreak: 'break-word' }}>
              Save Failed – Reason: {saveErrorModal.reason || 'Database Connection Error'}
            </div>
            <button
              type="button"
              onClick={() => setSaveErrorModal({ open: false, reason: '' })}
              style={{ backgroundColor: '#ffffff', color: '#991b1b', border: '2px solid #ffffff', borderRadius: '8px', padding: '9px 36px', fontSize: '0.98rem', fontWeight: '900', cursor: 'pointer', boxShadow: '0 4px 12px rgba(0, 0, 0, 0.25)' }}
            >
              OK
            </button>
          </div>
        </div>
      )}

      {/* ================= SAVE SUCCESS CONFIRMATION MODAL ================= */}
      {saveSuccessModalOpen && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.65)', zIndex: 10090, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <div style={{ backgroundColor: '#ffffff', borderRadius: '14px', width: '100%', maxWidth: '400px', border: '2px solid #16a34a', boxShadow: '0 20px 50px rgba(0,0,0,0.35)', padding: '24px 20px', textAlign: 'center' }}>
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '12px' }}>
              <CheckCircle2 size={46} color="#16a34a" />
            </div>
            <div style={{ fontSize: '1.15rem', fontWeight: '900', color: '#000000', marginBottom: '8px' }}>
              Patient Summary Saved Successfully!
            </div>
            <div style={{ fontSize: '0.88rem', fontWeight: '700', color: '#334155', marginBottom: '18px' }}>
              IP Number: {ipDisplay} — Permanently stored in Database.
            </div>
            <button
              type="button"
              onClick={() => setSaveSuccessModalOpen(false)}
              style={{ backgroundColor: '#15803d', color: '#ffffff', border: 'none', borderRadius: '8px', padding: '9px 32px', fontSize: '0.95rem', fontWeight: '800', cursor: 'pointer' }}
            >
              OK
            </button>
          </div>
        </div>
      )}

      {/* ================= SAVED PATIENT SUMMARY REPORTS MODAL ================= */}
      {showSavedReportsModal && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.65)', zIndex: 10085, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <div style={{ backgroundColor: '#ffffff', borderRadius: '14px', width: '100%', maxWidth: '820px', maxHeight: '85vh', display: 'flex', flexDirection: 'column', border: '2px solid #0f766e', boxShadow: '0 20px 50px rgba(0,0,0,0.35)', overflow: 'hidden' }}>
            <div style={{ backgroundColor: '#0f766e', color: '#ffffff', padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontWeight: '900', fontSize: '1rem' }}>Saved Patient Summary Reports (Database)</span>
              <button type="button" onClick={() => setShowSavedReportsModal(false)} style={{ background: 'transparent', border: 'none', color: '#ffffff', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>
            <div style={{ padding: '12px 16px', borderBottom: '1px solid #e2e8f0', display: 'flex', gap: '8px', alignItems: 'center' }}>
              <input
                type="text"
                value={savedReportsSearch}
                onChange={(e) => setSavedReportsSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') fetchSavedReports(savedReportsSearch);
                }}
                placeholder="Search by Patient IP Number or Patient Name..."
                style={{ flex: 1, padding: '8px 12px', borderRadius: '7px', border: '1.5px solid #94a3b8', fontSize: '0.9rem', fontWeight: '700', color: '#000000' }}
              />
              <button
                type="button"
                onClick={() => fetchSavedReports(savedReportsSearch)}
                style={{ backgroundColor: '#1d4ed8', color: '#ffffff', border: 'none', borderRadius: '7px', padding: '8px 16px', fontWeight: '800', cursor: 'pointer' }}
              >
                Search
              </button>
            </div>
            <div style={{ flex: 1, overflowY: 'auto', padding: '12px 16px' }}>
              {loadingSavedReports ? (
                <div style={{ textAlign: 'center', padding: '2rem', fontWeight: '700', color: '#334155' }}>Loading saved reports...</div>
              ) : savedReportsList.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '2rem', fontWeight: '700', color: '#64748b' }}>No saved Patient Summary Reports found.</div>
              ) : (
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.86rem' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#f1f5f9', color: '#000000', borderBottom: '2px solid #cbd5e1' }}>
                      <th style={{ padding: '8px', textAlign: 'left', fontWeight: '900' }}>IP Number</th>
                      <th style={{ padding: '8px', textAlign: 'left', fontWeight: '900' }}>Patient Name</th>
                      <th style={{ padding: '8px', textAlign: 'left', fontWeight: '900' }}>Ward</th>
                      <th style={{ padding: '8px', textAlign: 'left', fontWeight: '900' }}>Discharge Date</th>
                      <th style={{ padding: '8px', textAlign: 'center', fontWeight: '900' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {savedReportsList.map((rep) => (
                      <tr key={rep.id || rep.patientId} style={{ borderBottom: '1px solid #e2e8f0' }}>
                        <td style={{ padding: '8px', fontFamily: 'monospace', fontWeight: '900', color: '#000000' }}>{rep.patientId}</td>
                        <td style={{ padding: '8px', fontWeight: '800', color: '#000000' }}>{rep.patientName || '—'}</td>
                        <td style={{ padding: '8px', fontWeight: '700', color: '#000000' }}>{rep.wardName || '—'}</td>
                        <td style={{ padding: '8px', fontWeight: '700', color: '#000000' }}>{formatDateDDMMYYYY(rep.dischargeDate) || '—'}</td>
                        <td style={{ padding: '8px', textAlign: 'center' }}>
                          <button
                            type="button"
                            onClick={() => handleOpenSavedReport(rep)}
                            style={{ backgroundColor: '#15803d', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '5px 12px', fontSize: '0.8rem', fontWeight: '800', cursor: 'pointer' }}
                          >
                            View / Print / PDF
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default DischargeSummaryEntryPage;

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import {
  FileText,
  LogOut,
  Eye,
  Edit3,
  Save,
  Download,
  Printer,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  Archive,
  Mic,
  MicOff,
  Sparkles,
  Table as TableIcon,
} from 'lucide-react';

const LETTERS_API = '/api/letters-otp/letters';
const AI_REFINE_API = '/api/letters-otp/ai-refine';
const AI_EXTRACT_API = '/api/letters-otp/ai-extract';

const getTodayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const formatDateDotDmy = (val) => {
  const s = String(val || '').trim();
  if (!s) return '';
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[3]}.${iso[2]}.${iso[1]}`;
  const dmy = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})/);
  if (dmy) return `${dmy[1].padStart(2, '0')}.${dmy[2].padStart(2, '0')}.${dmy[3]}`;
  return s;
};

const createInitialModel1 = () => ({
  id: null,
  dispatchModeSelect: 'Others',
  dispatchMode: 'பதிவஞ்சல் (Registered Post)',
  refNo: '',
  letterDate: getTodayIso(),
  fromAddress: 'முதன்மை குடிமை மருத்துவ அலுவலர்,\nஅரசு மருத்துவமனை,\nவிருதாச்சலம்.',
  toAddress: '',
  salutationSelect: 'Others',
  salutation: 'அம்மையீர்,',
  departmentSelect: 'Others',
  department: 'நிர்வாகம்',
  subjectSummary: '',
  referencesText: '',
  bodyText: '',
  hasTable: 'NO', // 'YES' | 'NO'
  tableColumns: ['வ.எண்', 'பொருளின் விவரம்', 'அளவு / எண்ணிக்கை', 'குறிப்பு'],
  tableRows: [['1', '', '', '']],
  copyToText: '1. மாவட்ட சுகாதார அலுவலர், கடலூர்.\n2. சம்பந்தப்பட்ட அலுவலகம்.',
});

const createInitialModel2 = () => ({
  id: null,
  dispatchMode: 'நேரில் (By Hand)',
  headingTitle: 'சுற்றறிக்கை / அலுவலக ஆணை (Circular / Office Order)',
  refNo: '',
  letterDate: getTodayIso(),
  department: 'நிர்வாகம்',
  subjectSummary: '',
  bodyText: '',
  copyToText: '1. அனைத்துப் பிரிவுகள் / வார்டுகள், அரசு மருத்துவமனை, விருதாச்சலம்.',
});

const createInitialModel3 = () => ({
  id: null,
  dispatchMode: 'பதிவஞ்சல் (Registered Post)',
  headingTitle: 'நேர்முகக் கடிதம் / நினைவூட்டல் (D.O. / Reminder Letter)',
  fromAddress: 'முதன்மை குடிமை மருத்துவ அலுவலர்,\nஅரசு மருத்துவமனை,\nவிருதாச்சலம்.',
  toAddress: '',
  refNo: '',
  letterDate: getTodayIso(),
  salutation: 'ஐயா,',
  department: 'நிர்வாகம்',
  subjectSummary: '',
  bodyText: '',
  copyToText: '1. அலுவலகக் கோப்பு.',
});

const LettersDashboard = () => {
  const navigate = useNavigate();
  const previewRef = useRef(null);
  const recognitionRef = useRef(null);

  const [activeModel, setActiveModel] = useState('MODEL_1'); // 'MODEL_1' | 'MODEL_2' | 'MODEL_3' | 'SAVED'
  const [viewMode, setViewMode] = useState('SPLIT'); // 'SPLIT' | 'PREVIEW'
  const [model1, setModel1] = useState(createInitialModel1);
  const [model2, setModel2] = useState(createInitialModel2);
  const [model3, setModel3] = useState(createInitialModel3);

  const [savedLetters, setSavedLetters] = useState([]);
  const [loadingSaved, setLoadingSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [aiProcessing, setAiProcessing] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [toast, setToast] = useState('');

  // Voice Recognition state (Per-field + Global default language + Panel B Quick Input)
  const [globalVoiceLang, setGlobalVoiceLang] = useState('ta-IN'); // 'ta-IN' | 'en-IN'
  const [fieldLangs, setFieldLangs] = useState({});
  const [activeMicField, setActiveMicField] = useState(null);
  const [quickInputMode, setQuickInputMode] = useState('VOICE'); // 'VOICE' | 'TYPE'
  const [quickInputText, setQuickInputText] = useState('');
  const [extractingAi, setExtractingAi] = useState(false);
  const [aiDraftReady, setAiDraftReady] = useState(false);

  const showToast = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3400);
  }, []);

  useEffect(() => {
    const token = localStorage.getItem('lettersToken');
    if (!token) {
      navigate('/letters-login', { replace: true });
    }
  }, [navigate]);

  const stopVoiceInput = useCallback(() => {
    try {
      if (recognitionRef.current) {
        recognitionRef.current.onresult = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
        recognitionRef.current = null;
      }
    } catch {}
    setActiveMicField(null);
  }, []);

  useEffect(() => () => stopVoiceInput(), [stopVoiceInput]);

  const appendSpokenToField = useCallback((fieldKey, spokenText) => {
    const clean = String(spokenText || '').trim();
    if (!clean) return;
    if (fieldKey === 'quickInput') {
      setQuickInputText((prev) => (prev ? `${prev.trimEnd()} ${clean}` : clean));
      return;
    }
    if (fieldKey === 'letterDate') {
      // If user speaks a date or keep existing ISO
      const m = clean.match(/(\d{1,2})[./-\s](\d{1,2})[./-\s](\d{4})/);
      if (m) {
        const iso = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
        setModel1((p) => ({ ...p, letterDate: iso }));
      }
      return;
    }
    setModel1((prev) => {
      const cur = String(prev[fieldKey] || '');
      const updated = cur ? `${cur.trimEnd()} ${clean}` : clean;
      return { ...prev, [fieldKey]: updated };
    });
  }, []);

  const startOrToggleMic = (fieldKey, explicitLang = null) => {
    const chosenLang = explicitLang || fieldLangs[fieldKey] || globalVoiceLang;
    if (explicitLang) {
      setFieldLangs((prev) => ({ ...prev, [fieldKey]: explicitLang }));
    }

    if (activeMicField === fieldKey && !explicitLang) {
      stopVoiceInput();
      return;
    }

    stopVoiceInput();
    const SpeechRecognition =
      typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
    if (!SpeechRecognition) {
      showToast('Voice input requires Chrome or Edge browser.');
      return;
    }

    try {
      const rec = new SpeechRecognition();
      rec.lang = chosenLang;
      rec.continuous = true;
      rec.interimResults = false;
      rec.onresult = (event) => {
        let transcript = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          if (event.results[i].isFinal) {
            transcript += `${event.results[i][0].transcript} `;
          }
        }
        if (transcript.trim()) {
          appendSpokenToField(fieldKey, transcript);
        }
      };
      rec.onerror = (ev) => {
        if (ev.error === 'not-allowed') {
          showToast('Microphone permission denied. Allow mic in browser.');
        }
        stopVoiceInput();
      };
      rec.onend = () => {
        setActiveMicField(null);
        recognitionRef.current = null;
      };
      recognitionRef.current = rec;
      rec.start();
      setActiveMicField(fieldKey);
    } catch (err) {
      showToast(err.message || 'Could not start microphone.');
      stopVoiceInput();
    }
  };

  const renderMicControls = (fieldKey) => {
    const isRec = activeMicField === fieldKey;
    const curLang = fieldLangs[fieldKey] || globalVoiceLang;
    return (
      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
        <button
          type="button"
          onClick={() => startOrToggleMic(fieldKey)}
          title={isRec ? 'Stop Voice Input' : 'Start Voice Input'}
          style={{
            width: '32px',
            height: '32px',
            borderRadius: '50%',
            border: isRec ? '2px solid #ffffff' : '1.5px solid #9333ea',
            backgroundColor: isRec ? '#dc2626' : '#7e22ce',
            color: '#ffffff',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            boxShadow: isRec ? '0 0 0 3px rgba(220,38,38,0.35)' : 'none',
          }}
        >
          {isRec ? <MicOff size={15} /> : <Mic size={15} />}
        </button>
        <button
          type="button"
          onClick={() => startOrToggleMic(fieldKey, 'en-IN')}
          style={{
            height: '28px',
            padding: '0 8px',
            borderRadius: '6px',
            border: curLang === 'en-IN' ? '1.5px solid #1e3a8a' : '1px solid #93c5fd',
            backgroundColor: curLang === 'en-IN' ? '#1d4ed8' : '#eff6ff',
            color: curLang === 'en-IN' ? '#ffffff' : '#1e3a8a',
            fontWeight: '800',
            fontSize: '0.72rem',
            cursor: 'pointer',
          }}
        >
          En
        </button>
        <button
          type="button"
          onClick={() => startOrToggleMic(fieldKey, 'ta-IN')}
          style={{
            height: '28px',
            padding: '0 8px',
            borderRadius: '6px',
            border: curLang === 'ta-IN' ? '1.5px solid #6b21a8' : '1px solid #d8b4fe',
            backgroundColor: curLang === 'ta-IN' ? '#7e22ce' : '#faf5ff',
            color: curLang === 'ta-IN' ? '#ffffff' : '#6b21a8',
            fontWeight: '800',
            fontSize: '0.72rem',
            cursor: 'pointer',
          }}
        >
          தமிழ்
        </button>
      </div>
    );
  };

  const fetchSavedLetters = useCallback(async () => {
    setLoadingSaved(true);
    try {
      const res = await fetch(LETTERS_API);
      if (res.ok) {
        const data = await res.json();
        setSavedLetters(Array.isArray(data.letters) ? data.letters : []);
      }
    } catch (err) {
      console.error('Failed to load saved letters:', err);
    } finally {
      setLoadingSaved(false);
    }
  }, []);

  useEffect(() => {
    fetchSavedLetters();
  }, [fetchSavedLetters]);

  const handleLogout = () => {
    stopVoiceInput();
    localStorage.removeItem('lettersToken');
    sessionStorage.removeItem('letterUsername');
    sessionStorage.removeItem('letterRole');
    navigate('/letters-login', { replace: true });
  };

  const buildModel1Subject = (dept, summary) => {
    const cleanDept = String(dept || 'நிர்வாகம்').trim();
    const cleanSum = String(summary || '').trim().replace(/\s*தொடர்பாக\.?$/i, '').trim();
    if (!cleanSum) {
      return `${cleanDept} – அரசு மருத்துவமனை, விருதாச்சலம் – ................................ தொடர்பாக.`;
    }
    return `${cleanDept} – அரசு மருத்துவமனை, விருதாச்சலம் – ${cleanSum} தொடர்பாக.`;
  };

  const handleQuickAiFillFormA = async () => {
    stopVoiceInput();
    if (!String(quickInputText || '').trim()) {
      showToast('Please speak or type your letter details in Panel B first.');
      return;
    }
    setExtractingAi(true);
    try {
      const res = await fetch(AI_EXTRACT_API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ quickText: quickInputText, currentForm: model1 }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success && data.extracted) {
        setModel1((prev) => ({
          ...prev,
          refNo: data.extracted.refNo || prev.refNo,
          letterDate: data.extracted.letterDate || prev.letterDate,
          toAddress: data.extracted.toAddress || prev.toAddress,
          department: data.extracted.department || prev.department,
          subjectSummary: data.extracted.subjectSummary || prev.subjectSummary,
          bodyText: data.extracted.bodyText || prev.bodyText,
        }));
        setAiDraftReady(true);
        showToast('AI Draft Ready — Form A auto-filled! Review & Edit if needed ✓');
      } else {
        showToast(data.error || 'Failed to extract Form A fields.');
      }
    } catch (err) {
      showToast(err.message || 'Network error during AI extraction.');
    } finally {
      setExtractingAi(false);
    }
  };

  const handleAiLetterProcessing = async () => {
    stopVoiceInput();
    setAiProcessing(true);
    try {
      const res = await fetch(AI_REFINE_API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(model1),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success && data.refined) {
        setModel1((prev) => ({
          ...prev,
          dispatchMode: data.refined.dispatchMode || prev.dispatchMode,
          refNo: data.refined.refNo || prev.refNo,
          fromAddress: data.refined.fromAddress || prev.fromAddress,
          toAddress: data.refined.toAddress || prev.toAddress,
          salutation: data.refined.salutation || prev.salutation,
          department: data.refined.department || prev.department,
          subjectSummary: data.refined.subjectSummary || prev.subjectSummary,
          referencesText: data.refined.referencesText || prev.referencesText,
          bodyText: data.refined.bodyText || prev.bodyText,
          copyToText: data.refined.copyToText || prev.copyToText,
        }));
        showToast('AI Letter Processing complete ✓ (Grammar & formal Tamil refined)');
      } else {
        showToast(data.error || 'AI processing failed.');
      }
    } catch (err) {
      showToast(err.message || 'Network error during AI processing.');
    } finally {
      setAiProcessing(false);
    }
  };

  const handleSaveLetter = async () => {
    if (activeModel === 'SAVED') return;
    setSaving(true);
    try {
      const currentPayload =
        activeModel === 'MODEL_1' ? model1 : activeModel === 'MODEL_2' ? model2 : model3;
      const res = await fetch(LETTERS_API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: currentPayload.id || null,
          modelType: activeModel,
          payload: currentPayload,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        showToast(data.error || 'Failed to save letter.');
        return;
      }
      if (activeModel === 'MODEL_1') setModel1((p) => ({ ...p, id: data.id }));
      if (activeModel === 'MODEL_2') setModel2((p) => ({ ...p, id: data.id }));
      if (activeModel === 'MODEL_3') setModel3((p) => ({ ...p, id: data.id }));
      await fetchSavedLetters();
      showToast('Letter saved permanently to database ✓');
    } catch (err) {
      showToast(err.message || 'Network error while saving letter.');
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!previewRef.current || exportingPdf) return;
    setExportingPdf(true);
    try {
      const canvas = await html2canvas(previewRef.current, {
        scale: 2,
        useCORS: true,
        backgroundColor: '#ffffff',
      });
      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pdfW = pdf.internal.pageSize.getWidth();
      const pdfH = Math.min(pdf.internal.pageSize.getHeight(), (canvas.height * pdfW) / canvas.width);
      pdf.addImage(imgData, 'PNG', 0, 0, pdfW, pdfH);
      const refClean =
        (activeModel === 'MODEL_1' ? model1.refNo : activeModel === 'MODEL_2' ? model2.refNo : model3.refNo) ||
        activeModel;
      const safeFile = `${refClean.replace(/[^A-Za-z0-9_-]/g, '_')}.pdf`;
      pdf.save(safeFile);
      showToast(`Downloaded ${safeFile} ✓`);
    } catch {
      showToast('PDF export failed. Please use Print → Save as PDF.');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleReset = () => {
    stopVoiceInput();
    if (activeModel === 'MODEL_1') setModel1(createInitialModel1());
    if (activeModel === 'MODEL_2') setModel2(createInitialModel2());
    if (activeModel === 'MODEL_3') setModel3(createInitialModel3());
    setViewMode('SPLIT');
    showToast('Form reset.');
  };

  const handleOpenSaved = (item) => {
    if (!item) return;
    const payload = item.payload || {};
    if (item.modelType === 'MODEL_2') {
      setModel2({ ...createInitialModel2(), ...payload, id: item.id });
      setActiveModel('MODEL_2');
    } else if (item.modelType === 'MODEL_3') {
      setModel3({ ...createInitialModel3(), ...payload, id: item.id });
      setActiveModel('MODEL_3');
    } else {
      setModel1({ ...createInitialModel1(), ...payload, id: item.id });
      setActiveModel('MODEL_1');
    }
    setViewMode('SPLIT');
  };

  const handleDeleteSaved = async (id) => {
    try {
      await fetch(`${LETTERS_API}?id=${id}`, { method: 'DELETE' });
      await fetchSavedLetters();
      showToast('Letter deleted.');
    } catch {}
  };

  const addTableRow = () => {
    setModel1((prev) => {
      const nextIdx = prev.tableRows.length + 1;
      const emptyRow = prev.tableColumns.map((_, cIdx) => (cIdx === 0 ? String(nextIdx) : ''));
      return { ...prev, tableRows: [...prev.tableRows, emptyRow] };
    });
  };
  const deleteTableRow = (rIdx) => {
    setModel1((prev) => ({
      ...prev,
      tableRows: prev.tableRows.filter((_, idx) => idx !== rIdx),
    }));
  };
  const addTableCol = () => {
    setModel1((prev) => ({
      ...prev,
      tableColumns: [...prev.tableColumns, `Column ${prev.tableColumns.length + 1}`],
      tableRows: prev.tableRows.map((r) => [...r, '']),
    }));
  };
  const deleteTableCol = (cIdx) => {
    setModel1((prev) => {
      if (prev.tableColumns.length <= 1) return prev;
      return {
        ...prev,
        tableColumns: prev.tableColumns.filter((_, idx) => idx !== cIdx),
        tableRows: prev.tableRows.map((r) => r.filter((_, idx) => idx !== cIdx)),
      };
    });
  };

  const pluralWarning = /தெரிவிக்கின்றோம்|தெரிவித்துக்கொள்கிறோம்|கேட்டுக்கொள்கிறோம்|சமர்ப்பிக்கிறோம்|கோருகிறோம்/.test(
    model1.bodyText || ''
  );

  const uniformBtnStyle = (bg) => ({
    backgroundColor: bg,
    color: '#ffffff',
    border: 'none',
    borderRadius: '7px',
    height: '40px',
    width: '100%',
    fontSize: '0.8rem',
    fontWeight: '800',
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '6px',
    padding: '0 8px',
    boxSizing: 'border-box',
  });

  const inputBoxStyle = {
    width: '100%',
    padding: '7px 10px',
    borderRadius: '6px',
    border: '1.5px solid #94a3b8',
    fontSize: '0.82rem',
    boxSizing: 'border-box',
    fontFamily: 'inherit',
  };

  return (
    <div style={{ minHeight: '100vh', backgroundColor: '#e2e8f0', fontFamily: "'Noto Sans Tamil', 'Latha', Arial, sans-serif" }}>
      <style>{`
        @media print {
          body * { visibility: hidden !important; }
          .gh-letter-print-area, .gh-letter-print-area * { visibility: visible !important; }
          .gh-letter-print-area {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            margin: 0 !important;
            padding: 12mm 16mm !important;
            box-shadow: none !important;
            border: none !important;
          }
          .no-print { display: none !important; }
        }
      `}</style>

      {toast && (
        <div
          className="no-print"
          style={{
            position: 'fixed',
            top: '16px',
            right: '64px',
            zIndex: 10099,
            backgroundColor: '#15803d',
            color: '#ffffff',
            padding: '10px 16px',
            borderRadius: '8px',
            fontWeight: '800',
            fontSize: '0.84rem',
            boxShadow: '0 8px 20px rgba(0,0,0,0.22)',
          }}
        >
          {toast}
        </div>
      )}

      {/* Top Header with Voice Language & AI Badge */}
      <header
        className="no-print"
        style={{
          background: 'linear-gradient(90deg, #0b2d5c 0%, #1d4ed8 100%)',
          color: '#ffffff',
          padding: '10px 64px 10px 18px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '10px',
          boxShadow: '0 4px 12px rgba(15, 23, 42, 0.2)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <img
            src="/new_logo.jpg"
            alt="Logo"
            style={{ width: '44px', height: '44px', borderRadius: '50%', objectFit: 'cover', border: '2px solid #facc15' }}
          />
          <div>
            <div style={{ fontSize: '1.06rem', fontWeight: '900' }}>
              GOVERNMENT HOSPITAL, VIRUDHACHALAM
            </div>
            <div style={{ fontSize: '0.74rem', color: '#dbeafe', fontWeight: '700' }}>
              Hospital Letters Management System • Voice Input + AI Letter Generation
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          {/* Global Voice Input Language Selector */}
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', backgroundColor: 'rgba(255,255,255,0.14)', border: '1px solid rgba(255,255,255,0.3)', borderRadius: '8px', padding: '4px 8px' }}>
            <Mic size={15} color="#fde047" />
            <span style={{ fontSize: '0.74rem', fontWeight: '800' }}>Voice Input:</span>
            <button
              type="button"
              onClick={() => setGlobalVoiceLang('en-IN')}
              style={{
                backgroundColor: globalVoiceLang === 'en-IN' ? '#2563eb' : '#ffffff',
                color: globalVoiceLang === 'en-IN' ? '#ffffff' : '#0f172a',
                border: 'none',
                borderRadius: '5px',
                padding: '2px 8px',
                fontSize: '0.73rem',
                fontWeight: '800',
                cursor: 'pointer',
              }}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => setGlobalVoiceLang('ta-IN')}
              style={{
                backgroundColor: globalVoiceLang === 'ta-IN' ? '#7e22ce' : '#ffffff',
                color: globalVoiceLang === 'ta-IN' ? '#ffffff' : '#0f172a',
                border: 'none',
                borderRadius: '5px',
                padding: '2px 8px',
                fontSize: '0.73rem',
                fontWeight: '800',
                cursor: 'pointer',
              }}
            >
              தமிழ்
            </button>
          </div>

          <button
            type="button"
            disabled={aiProcessing}
            onClick={handleAiLetterProcessing}
            style={{
              backgroundColor: '#7c3aed',
              color: '#ffffff',
              border: '1.5px solid #ddd6fe',
              borderRadius: '8px',
              padding: '6px 12px',
              fontSize: '0.78rem',
              fontWeight: '900',
              cursor: aiProcessing ? 'wait' : 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
            }}
          >
            <Sparkles size={15} /> {aiProcessing ? 'AI Processing...' : 'AI கடிதம் தானாக உருவாக்கம்'}
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveModel('SAVED');
              fetchSavedLetters();
            }}
            style={{
              backgroundColor: activeModel === 'SAVED' ? '#facc15' : 'rgba(255,255,255,0.16)',
              color: activeModel === 'SAVED' ? '#0f172a' : '#ffffff',
              border: '1px solid rgba(255,255,255,0.35)',
              borderRadius: '7px',
              padding: '6px 10px',
              fontSize: '0.78rem',
              fontWeight: '800',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
            }}
          >
            <Archive size={14} /> Saved ({savedLetters.length})
          </button>

          <button
            type="button"
            onClick={handleLogout}
            style={{
              backgroundColor: '#dc2626',
              color: '#ffffff',
              border: '1.5px solid #ffffff',
              borderRadius: '7px',
              padding: '6px 10px',
              fontSize: '0.78rem',
              fontWeight: '800',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
            }}
          >
            <LogOut size={14} /> Logout
          </button>
        </div>
      </header>

      {/* Main Layout */}
      <div style={{ display: 'grid', gridTemplateColumns: '215px 1fr', gap: '12px', padding: '12px', alignItems: 'start' }}>
        {/* Left Sidebar: Letter Models */}
        <aside
          className="no-print"
          style={{
            backgroundColor: '#0f2d5c',
            borderRadius: '12px',
            padding: '12px',
            color: '#ffffff',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
            boxShadow: '0 8px 20px rgba(15, 23, 42, 0.16)',
          }}
        >
          <div style={{ fontSize: '0.78rem', fontWeight: '900', color: '#93c5fd', textTransform: 'uppercase', padding: '2px 4px' }}>
            Letter Models
          </div>
          {[
            { id: 'MODEL_1', title: 'Model Letter – 1', sub: 'கடித மாதிரி – 1' },
            { id: 'MODEL_2', title: 'Model Letter – 2', sub: 'கடித மாதிரி – 2' },
            { id: 'MODEL_3', title: 'Model Letter – 3', sub: 'கடித மாதிரி – 3' },
          ].map((m) => {
            const active = activeModel === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setActiveModel(m.id);
                  setViewMode('SPLIT');
                }}
                style={{
                  width: '100%',
                  textAlign: 'left',
                  padding: '10px 12px',
                  borderRadius: '8px',
                  border: active ? '2px solid #facc15' : '1px solid rgba(255,255,255,0.18)',
                  backgroundColor: active ? '#1d4ed8' : 'rgba(255,255,255,0.06)',
                  color: '#ffffff',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '9px',
                }}
              >
                <FileText size={18} color={active ? '#facc15' : '#93c5fd'} />
                <div>
                  <div style={{ fontSize: '0.85rem', fontWeight: '900' }}>{m.title}</div>
                  <div style={{ fontSize: '0.72rem', color: '#dbeafe', fontWeight: '600' }}>{m.sub}</div>
                </div>
              </button>
            );
          })}
        </aside>

        {/* Right Workspace */}
        <div>
          {activeModel === 'SAVED' ? (
            <div className="no-print" style={{ backgroundColor: '#ffffff', borderRadius: '12px', border: '1.5px solid #93c5fd', padding: '1rem' }}>
              <h3 style={{ margin: '0 0 12px', color: '#0f2d5c', fontWeight: '900' }}>
                Saved Official Letters ({savedLetters.length})
              </h3>
              {loadingSaved ? (
                <div style={{ padding: '2rem', textAlign: 'center', color: '#64748b', fontWeight: '700' }}>Loading saved letters...</div>
              ) : savedLetters.length === 0 ? (
                <div style={{ padding: '2rem', textAlign: 'center', color: '#64748b', fontWeight: '600' }}>No saved letters yet.</div>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                    <thead>
                      <tr style={{ backgroundColor: '#0f2d5c', color: '#ffffff', textAlign: 'left' }}>
                        <th style={{ padding: '8px 10px' }}>Sl.No</th>
                        <th style={{ padding: '8px 10px' }}>Model</th>
                        <th style={{ padding: '8px 10px' }}>ந.க.எண்</th>
                        <th style={{ padding: '8px 10px' }}>Date</th>
                        <th style={{ padding: '8px 10px' }}>Department</th>
                        <th style={{ padding: '8px 10px' }}>Subject</th>
                        <th style={{ padding: '8px 10px', textAlign: 'center' }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {savedLetters.map((item, idx) => (
                        <tr key={item.id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                          <td style={{ padding: '7px 10px', fontWeight: '800' }}>{idx + 1}</td>
                          <td style={{ padding: '7px 10px', fontWeight: '800', color: '#1d4ed8' }}>{item.modelType}</td>
                          <td style={{ padding: '7px 10px', fontWeight: '700' }}>{item.refNo || '—'}</td>
                          <td style={{ padding: '7px 10px' }}>{formatDateDotDmy(item.letterDate)}</td>
                          <td style={{ padding: '7px 10px' }}>{item.department || '—'}</td>
                          <td style={{ padding: '7px 10px' }}>{item.subjectSummary || '—'}</td>
                          <td style={{ padding: '7px 10px', textAlign: 'center', whiteSpace: 'nowrap' }}>
                            <div style={{ display: 'inline-flex', gap: '6px' }}>
                              <button type="button" onClick={() => handleOpenSaved(item)} style={{ backgroundColor: '#1d4ed8', color: '#fff', border: 'none', borderRadius: '5px', padding: '4px 10px', fontWeight: '800', fontSize: '0.75rem', cursor: 'pointer' }}>Open / Edit</button>
                              <button type="button" onClick={() => handleDeleteSaved(item.id)} style={{ backgroundColor: '#dc2626', color: '#fff', border: 'none', borderRadius: '5px', padding: '4px 8px', fontWeight: '800', fontSize: '0.75rem', cursor: 'pointer' }}>Delete</button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns:
                    viewMode === 'PREVIEW'
                      ? '1fr'
                      : activeModel === 'MODEL_1'
                      ? 'minmax(265px, 0.72fr) minmax(440px, 1.18fr) minmax(350px, 0.9fr)'
                      : 'minmax(440px, 1.1fr) minmax(380px, 0.9fr)',
                  gap: '12px',
                  alignItems: 'start',
                }}
              >
                {/* PANEL B: QUICK INPUT – VOICE / TEXT (MODEL 1) */}
                {viewMode !== 'PREVIEW' && activeModel === 'MODEL_1' && (
                  <div
                    className="no-print"
                    style={{
                      backgroundColor: '#ffffff',
                      borderRadius: '12px',
                      border: '1.5px solid #7c3aed',
                      overflow: 'hidden',
                      display: 'flex',
                      flexDirection: 'column',
                    }}
                  >
                    <div style={{ backgroundColor: '#f5f3ff', padding: '10px 12px', borderBottom: '1px solid #ddd6fe', display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span style={{ backgroundColor: '#7c3aed', color: '#ffffff', width: '24px', height: '24px', borderRadius: '50%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: '900', fontSize: '0.82rem' }}>B</span>
                      <div>
                        <div style={{ fontWeight: '900', fontSize: '0.86rem', color: '#4c1d95' }}>Quick Input – Voice / Text</div>
                        <div style={{ fontSize: '0.7rem', color: '#6b21a8', fontWeight: '700' }}>(விரைவான உள்ளீடு – குரல் / உரை)</div>
                      </div>
                    </div>

                    <div style={{ padding: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
                        <button
                          type="button"
                          onClick={() => setQuickInputMode('VOICE')}
                          style={{
                            padding: '6px',
                            borderRadius: '7px',
                            border: 'none',
                            backgroundColor: quickInputMode === 'VOICE' ? '#7c3aed' : '#f1f5f9',
                            color: quickInputMode === 'VOICE' ? '#ffffff' : '#334155',
                            fontWeight: '800',
                            fontSize: '0.74rem',
                            cursor: 'pointer',
                          }}
                        >
                          🎤 Voice Input (மைக்)
                        </button>
                        <button
                          type="button"
                          onClick={() => setQuickInputMode('TYPE')}
                          style={{
                            padding: '6px',
                            borderRadius: '7px',
                            border: 'none',
                            backgroundColor: quickInputMode === 'TYPE' ? '#1d4ed8' : '#f1f5f9',
                            color: quickInputMode === 'TYPE' ? '#ffffff' : '#334155',
                            fontWeight: '800',
                            fontSize: '0.74rem',
                            cursor: 'pointer',
                          }}
                        >
                          ⌨ Type / Paste
                        </button>
                      </div>

                      {quickInputMode === 'VOICE' && (
                        <div style={{ backgroundColor: '#faf5ff', border: '1px solid #e9d5ff', borderRadius: '8px', padding: '10px', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
                          <div style={{ display: 'flex', gap: '6px' }}>
                            <button type="button" onClick={() => setGlobalVoiceLang('ta-IN')} style={{ padding: '3px 10px', borderRadius: '999px', border: '1px solid #7e22ce', backgroundColor: globalVoiceLang === 'ta-IN' ? '#7e22ce' : '#fff', color: globalVoiceLang === 'ta-IN' ? '#fff' : '#6b21a8', fontWeight: '800', fontSize: '0.72rem', cursor: 'pointer' }}>தமிழ்</button>
                            <button type="button" onClick={() => setGlobalVoiceLang('en-IN')} style={{ padding: '3px 10px', borderRadius: '999px', border: '1px solid #1d4ed8', backgroundColor: globalVoiceLang === 'en-IN' ? '#1d4ed8' : '#fff', color: globalVoiceLang === 'en-IN' ? '#fff' : '#1e3a8a', fontWeight: '800', fontSize: '0.72rem', cursor: 'pointer' }}>English</button>
                          </div>
                          <div style={{ display: 'flex', gap: '6px', width: '100%' }}>
                            <button
                              type="button"
                              onClick={() => startOrToggleMic('quickInput', globalVoiceLang)}
                              style={{ flex: 1, backgroundColor: activeMicField === 'quickInput' ? '#dc2626' : '#7c3aed', color: '#fff', border: 'none', borderRadius: '7px', padding: '7px 8px', fontWeight: '800', fontSize: '0.76rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '5px' }}
                            >
                              <Mic size={14} /> {activeMicField === 'quickInput' ? 'Listening...' : 'Start Speaking'}
                            </button>
                            <button
                              type="button"
                              onClick={stopVoiceInput}
                              style={{ backgroundColor: '#fee2e2', color: '#b91c1c', border: '1px solid #fca5a5', borderRadius: '7px', padding: '7px 10px', fontWeight: '800', fontSize: '0.76rem', cursor: 'pointer' }}
                            >
                              ■ Stop
                            </button>
                          </div>
                        </div>
                      )}

                      <div style={{ fontSize: '0.71rem', color: '#475569', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '6px', padding: '6px 8px', lineHeight: 1.4 }}>
                        <strong>Example:</strong> கடிதத்தின் முழு கருத்தையும் பேசுங்கள் / எழுதுங்கள் (From, To, Ref.No., Date உட்பட).
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: '800', color: '#4c1d95', marginBottom: '3px' }}>
                          Recognised Text (AI – Voice to Text)
                        </label>
                        <textarea
                          rows={6}
                          value={quickInputText}
                          onChange={(e) => setQuickInputText(e.target.value)}
                          placeholder="தமிழ் அல்லது ஆங்கிலத்தில் பேசவும் அல்லது Type / Paste செய்யவும்..."
                          style={{ ...inputBoxStyle, lineHeight: '1.45' }}
                        />
                      </div>

                      <button
                        type="button"
                        disabled={extractingAi}
                        onClick={handleQuickAiFillFormA}
                        style={{
                          width: '100%',
                          background: 'linear-gradient(90deg, #6d28d9 0%, #4338ca 100%)',
                          color: '#ffffff',
                          border: 'none',
                          borderRadius: '8px',
                          padding: '9px 12px',
                          fontSize: '0.8rem',
                          fontWeight: '900',
                          cursor: extractingAi ? 'wait' : 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '6px',
                        }}
                      >
                        <Sparkles size={15} /> {extractingAi ? 'Extracting...' : 'Generate & Fill Form A (AI மூலம் நிரப்பவும்)'}
                      </button>
                    </div>
                  </div>
                )}

                {/* PANEL A: TWO-COLUMN TABLE INPUT FORM */}
                {viewMode !== 'PREVIEW' && (
                  <div
                    className="no-print"
                    style={{
                      backgroundColor: '#ffffff',
                      borderRadius: '12px',
                      border: '1.5px solid #1d4ed8',
                      overflow: 'hidden',
                    }}
                  >
                    <div style={{ backgroundColor: '#eff6ff', padding: '10px 14px', borderBottom: '1px solid #bfdbfe', fontWeight: '900', color: '#0f2d5c', fontSize: '0.92rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
                      <span>
                        {activeModel === 'MODEL_1'
                          ? 'A. Detailed Input Form – Auto Filled by AI (Model Letter – 1)'
                          : activeModel === 'MODEL_2'
                          ? 'Model Letter – 2 (கடித மாதிரி – 2)'
                          : 'Model Letter – 3 (கடித மாதிரி – 3)'}
                      </span>
                      {aiDraftReady && activeModel === 'MODEL_1' && (
                        <span style={{ backgroundColor: '#dcfce7', color: '#166534', border: '1px solid #86efac', padding: '2px 9px', borderRadius: '999px', fontSize: '0.72rem', fontWeight: '800' }}>
                          ✓ AI Draft Ready
                        </span>
                      )}
                    </div>

                    {activeModel === 'MODEL_1' && (
                      <div style={{ padding: '10px' }}>
                        {pluralWarning && (
                          <div style={{ backgroundColor: '#fef3c7', border: '1px solid #fcd34d', color: '#92400e', borderRadius: '6px', padding: '6px 10px', fontSize: '0.76rem', fontWeight: '700', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <AlertTriangle size={15} />
                            <span>பன்மைச் சொற்கள் கண்டறியப்பட்டன — "AI Letter Processing" அழுத்தினால் ஒருமை நடையில் திருத்தப்படும்.</span>
                          </div>
                        )}

                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                          <thead>
                            <tr style={{ backgroundColor: '#0b3b75', color: '#ffffff' }}>
                              <th style={{ padding: '8px 10px', border: '1px solid #cbd5e1', width: '34%', textAlign: 'left' }}>
                                கடித விவரங்கள் / Letter Details
                              </th>
                              <th style={{ padding: '8px 10px', border: '1px solid #cbd5e1', textAlign: 'left' }}>
                                உள்ளீடு / Input (Voice + Type)
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {/* 1. Dispatch Mode (Dropdown: Others only + Text Input + Mic) */}
                            <tr>
                              <td style={{ padding: '7px 10px', border: '1px solid #cbd5e1', fontWeight: '800', backgroundColor: '#f8fafc' }}>
                                1. அஞ்சல் முறை / Dispatch Mode <span style={{ color: '#dc2626' }}>*</span>
                              </td>
                              <td style={{ padding: '7px 10px', border: '1px solid #cbd5e1' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                  <select
                                    value={model1.dispatchModeSelect}
                                    onChange={(e) => setModel1((p) => ({ ...p, dispatchModeSelect: e.target.value }))}
                                    style={{ padding: '6px 8px', borderRadius: '6px', border: '1.5px solid #94a3b8', fontWeight: '700', fontSize: '0.8rem' }}
                                  >
                                    <option value="Others">Others</option>
                                  </select>
                                  {model1.dispatchModeSelect === 'Others' && (
                                    <input
                                      type="text"
                                      value={model1.dispatchMode}
                                      onChange={(e) => setModel1((p) => ({ ...p, dispatchMode: e.target.value }))}
                                      placeholder="அஞ்சல் முறையை உள்ளிடவும் / Type or Speak..."
                                      style={{ ...inputBoxStyle, flex: 1 }}
                                    />
                                  )}
                                  {renderMicControls('dispatchMode')}
                                </div>
                              </td>
                            </tr>

                            {/* 2. Reference Number */}
                            <tr>
                              <td style={{ padding: '7px 10px', border: '1px solid #cbd5e1', fontWeight: '800', backgroundColor: '#f8fafc' }}>
                                2. ந.க.எண் / Reference Number <span style={{ color: '#dc2626' }}>*</span>
                              </td>
                              <td style={{ padding: '7px 10px', border: '1px solid #cbd5e1' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                  <input
                                    type="text"
                                    value={model1.refNo}
                                    onChange={(e) => setModel1((p) => ({ ...p, refNo: e.target.value }))}
                                    placeholder="ந.க.எண்ணை உள்ளிடவும் / Type or Speak..."
                                    style={{ ...inputBoxStyle, flex: 1 }}
                                  />
                                  {renderMicControls('refNo')}
                                </div>
                              </td>
                            </tr>

                            {/* 3. Date */}
                            <tr>
                              <td style={{ padding: '7px 10px', border: '1px solid #cbd5e1', fontWeight: '800', backgroundColor: '#f8fafc' }}>
                                3. நாள் / Date <span style={{ color: '#dc2626' }}>*</span>
                              </td>
                              <td style={{ padding: '7px 10px', border: '1px solid #cbd5e1' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', justifyContent: 'space-between' }}>
                                  <input
                                    type="date"
                                    value={model1.letterDate}
                                    onChange={(e) => setModel1((p) => ({ ...p, letterDate: e.target.value }))}
                                    style={{ ...inputBoxStyle, maxWidth: '210px' }}
                                  />
                                  {renderMicControls('letterDate')}
                                </div>
                              </td>
                            </tr>

                            {/* 4. From Address */}
                            <tr>
                              <td style={{ padding: '7px 10px', border: '1px solid #cbd5e1', fontWeight: '800', backgroundColor: '#f8fafc', verticalAlign: 'top' }}>
                                4. அனுப்புநர் முகவரி /<br />From (Sender Address) <span style={{ color: '#dc2626' }}>*</span>
                              </td>
                              <td style={{ padding: '7px 10px', border: '1px solid #cbd5e1' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                  <textarea
                                    rows={3}
                                    value={model1.fromAddress}
                                    onChange={(e) => setModel1((p) => ({ ...p, fromAddress: e.target.value }))}
                                    placeholder="அனுப்புநர் முகவரியை உள்ளிடவும் / Type or Speak..."
                                    style={{ ...inputBoxStyle, flex: 1 }}
                                  />
                                  {renderMicControls('fromAddress')}
                                </div>
                              </td>
                            </tr>

                            {/* 5. To Address */}
                            <tr>
                              <td style={{ padding: '7px 10px', border: '1px solid #cbd5e1', fontWeight: '800', backgroundColor: '#f8fafc', verticalAlign: 'top' }}>
                                5. பெறுநர் முகவரி /<br />To (Receiver Address) <span style={{ color: '#dc2626' }}>*</span>
                              </td>
                              <td style={{ padding: '7px 10px', border: '1px solid #cbd5e1' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                  <textarea
                                    rows={3}
                                    value={model1.toAddress}
                                    onChange={(e) => setModel1((p) => ({ ...p, toAddress: e.target.value }))}
                                    placeholder="பெறுநர் முகவரியை உள்ளிடவும் / Type or Speak..."
                                    style={{ ...inputBoxStyle, flex: 1 }}
                                  />
                                  {renderMicControls('toAddress')}
                                </div>
                              </td>
                            </tr>

                            {/* 6. Salutation (Dropdown: Others only + Text Input + Mic) */}
                            <tr>
                              <td style={{ padding: '7px 10px', border: '1px solid #cbd5e1', fontWeight: '800', backgroundColor: '#f8fafc' }}>
                                6. விளிப்பு / Salutation <span style={{ color: '#dc2626' }}>*</span>
                              </td>
                              <td style={{ padding: '7px 10px', border: '1px solid #cbd5e1' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                  <select
                                    value={model1.salutationSelect}
                                    onChange={(e) => setModel1((p) => ({ ...p, salutationSelect: e.target.value }))}
                                    style={{ padding: '6px 8px', borderRadius: '6px', border: '1.5px solid #94a3b8', fontWeight: '700', fontSize: '0.8rem' }}
                                  >
                                    <option value="Others">Others</option>
                                  </select>
                                  {model1.salutationSelect === 'Others' && (
                                    <input
                                      type="text"
                                      value={model1.salutation}
                                      onChange={(e) => setModel1((p) => ({ ...p, salutation: e.target.value }))}
                                      placeholder="விளிப்பை உள்ளிடவும் / Type or Speak..."
                                      style={{ ...inputBoxStyle, flex: 1 }}
                                    />
                                  )}
                                  {renderMicControls('salutation')}
                                </div>
                              </td>
                            </tr>

                            {/* 7. Department / Section (Dropdown: Others only + Text Input + Mic) */}
                            <tr>
                              <td style={{ padding: '7px 10px', border: '1px solid #cbd5e1', fontWeight: '800', backgroundColor: '#f8fafc' }}>
                                7. துறை / பிரிவு / Section <span style={{ color: '#dc2626' }}>*</span>
                              </td>
                              <td style={{ padding: '7px 10px', border: '1px solid #cbd5e1' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                  <select
                                    value={model1.departmentSelect}
                                    onChange={(e) => setModel1((p) => ({ ...p, departmentSelect: e.target.value }))}
                                    style={{ padding: '6px 8px', borderRadius: '6px', border: '1.5px solid #94a3b8', fontWeight: '700', fontSize: '0.8rem' }}
                                  >
                                    <option value="Others">Others</option>
                                  </select>
                                  {model1.departmentSelect === 'Others' && (
                                    <input
                                      type="text"
                                      value={model1.department}
                                      onChange={(e) => setModel1((p) => ({ ...p, department: e.target.value }))}
                                      placeholder="துறையை உள்ளிடவும் / Type or Speak..."
                                      style={{ ...inputBoxStyle, flex: 1 }}
                                    />
                                  )}
                                  {renderMicControls('department')}
                                </div>
                              </td>
                            </tr>

                            {/* 8. Subject */}
                            <tr>
                              <td style={{ padding: '7px 10px', border: '1px solid #cbd5e1', fontWeight: '800', backgroundColor: '#f8fafc', verticalAlign: 'top' }}>
                                8. பொருள் / Subject <span style={{ color: '#dc2626' }}>*</span>
                              </td>
                              <td style={{ padding: '7px 10px', border: '1px solid #cbd5e1' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                  <textarea
                                    rows={2}
                                    value={model1.subjectSummary}
                                    onChange={(e) => setModel1((p) => ({ ...p, subjectSummary: e.target.value }))}
                                    placeholder="பொருளை உள்ளிடவும் / Type or Speak..."
                                    style={{ ...inputBoxStyle, flex: 1 }}
                                  />
                                  {renderMicControls('subjectSummary')}
                                </div>
                              </td>
                            </tr>

                            {/* 9. Reference */}
                            <tr>
                              <td style={{ padding: '7px 10px', border: '1px solid #cbd5e1', fontWeight: '800', backgroundColor: '#f8fafc', verticalAlign: 'top' }}>
                                9. பார்வை / Reference
                              </td>
                              <td style={{ padding: '7px 10px', border: '1px solid #cbd5e1' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                  <textarea
                                    rows={2}
                                    value={model1.referencesText}
                                    onChange={(e) => setModel1((p) => ({ ...p, referencesText: e.target.value }))}
                                    placeholder="பார்வை விவரத்தை உள்ளிடவும் / Type or Speak..."
                                    style={{ ...inputBoxStyle, flex: 1 }}
                                  />
                                  {renderMicControls('referencesText')}
                                </div>
                              </td>
                            </tr>

                            {/* 10. Body of the Letter */}
                            <tr>
                              <td style={{ padding: '7px 10px', border: '1px solid #cbd5e1', fontWeight: '800', backgroundColor: '#f8fafc', verticalAlign: 'top' }}>
                                10. கடிதத்தின் சாராம்சம் /<br />Body of the Letter <span style={{ color: '#dc2626' }}>*</span>
                              </td>
                              <td style={{ padding: '7px 10px', border: '1px solid #cbd5e1' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                  <textarea
                                    rows={4}
                                    value={model1.bodyText}
                                    onChange={(e) => setModel1((p) => ({ ...p, bodyText: e.target.value }))}
                                    placeholder="கடிதத்தின் முழு விவரத்தை உள்ளிடவும் / Type or Speak..."
                                    style={{ ...inputBoxStyle, flex: 1 }}
                                  />
                                  {renderMicControls('bodyText')}
                                </div>
                              </td>
                            </tr>

                            {/* 11. Table Yes / No */}
                            <tr>
                              <td style={{ padding: '7px 10px', border: '1px solid #cbd5e1', fontWeight: '800', backgroundColor: '#f8fafc', verticalAlign: 'top' }}>
                                11. அட்டவணை / Table
                              </td>
                              <td style={{ padding: '7px 10px', border: '1px solid #cbd5e1' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
                                  <label style={{ fontWeight: '800', cursor: 'pointer' }}>
                                    <input type="radio" checked={model1.hasTable === 'YES'} onChange={() => setModel1((p) => ({ ...p, hasTable: 'YES' }))} /> உண்டு / Yes
                                  </label>
                                  <label style={{ fontWeight: '800', cursor: 'pointer' }}>
                                    <input type="radio" checked={model1.hasTable === 'NO'} onChange={() => setModel1((p) => ({ ...p, hasTable: 'NO' }))} /> இல்லை / No
                                  </label>
                                  {model1.hasTable === 'YES' && (
                                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', backgroundColor: '#7e22ce', color: '#fff', padding: '3px 10px', borderRadius: '6px', fontSize: '0.74rem', fontWeight: '800' }}>
                                      <TableIcon size={13} /> அட்டவணை விவரம் (Add / Edit Table)
                                    </span>
                                  )}
                                </div>

                                {model1.hasTable === 'YES' && (
                                  <div style={{ marginTop: '8px' }}>
                                    <div style={{ display: 'flex', gap: '6px', marginBottom: '6px' }}>
                                      <button type="button" onClick={addTableRow} style={{ backgroundColor: '#1d4ed8', color: '#fff', border: 'none', borderRadius: '5px', padding: '3px 9px', fontSize: '0.72rem', fontWeight: '800', cursor: 'pointer' }}>+ Add Row</button>
                                      <button type="button" onClick={addTableCol} style={{ backgroundColor: '#7c3aed', color: '#fff', border: 'none', borderRadius: '5px', padding: '3px 9px', fontSize: '0.72rem', fontWeight: '800', cursor: 'pointer' }}>+ Add Column</button>
                                    </div>
                                    <div style={{ overflowX: 'auto' }}>
                                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.74rem' }}>
                                        <thead>
                                          <tr>
                                            {model1.tableColumns.map((col, cIdx) => (
                                              <th key={cIdx} style={{ border: '1px solid #cbd5e1', padding: '3px', backgroundColor: '#e2e8f0' }}>
                                                <div style={{ display: 'flex', gap: '2px' }}>
                                                  <input
                                                    type="text"
                                                    value={col}
                                                    onChange={(e) => setModel1((p) => ({ ...p, tableColumns: p.tableColumns.map((c, i) => (i === cIdx ? e.target.value : c)) }))}
                                                    style={{ width: '100%', padding: '2px 4px', fontWeight: '800', fontSize: '0.72rem' }}
                                                  />
                                                  {model1.tableColumns.length > 1 && (
                                                    <button type="button" onClick={() => deleteTableCol(cIdx)} style={{ background: '#dc2626', color: '#fff', border: 'none', borderRadius: '3px', padding: '0 4px', cursor: 'pointer' }}>×</button>
                                                  )}
                                                </div>
                                              </th>
                                            ))}
                                            <th style={{ border: '1px solid #cbd5e1', width: '32px' }}>Del</th>
                                          </tr>
                                        </thead>
                                        <tbody>
                                          {model1.tableRows.map((row, rIdx) => (
                                            <tr key={rIdx}>
                                              {row.map((val, cIdx) => (
                                                <td key={cIdx} style={{ border: '1px solid #cbd5e1', padding: '2px' }}>
                                                  <input
                                                    type="text"
                                                    value={val}
                                                    onChange={(e) =>
                                                      setModel1((p) => ({
                                                        ...p,
                                                        tableRows: p.tableRows.map((rw, ri) => (ri === rIdx ? rw.map((cv, ci) => (ci === cIdx ? e.target.value : cv)) : rw)),
                                                      }))
                                                    }
                                                    style={{ width: '100%', padding: '2px 4px', fontSize: '0.72rem', boxSizing: 'border-box' }}
                                                  />
                                                </td>
                                              ))}
                                              <td style={{ border: '1px solid #cbd5e1', textAlign: 'center' }}>
                                                <button type="button" onClick={() => deleteTableRow(rIdx)} style={{ background: '#dc2626', color: '#fff', border: 'none', borderRadius: '3px', padding: '1px 5px', cursor: 'pointer' }}>×</button>
                                              </td>
                                            </tr>
                                          ))}
                                        </tbody>
                                      </table>
                                    </div>
                                  </div>
                                )}
                              </td>
                            </tr>

                            {/* 12. Copy To */}
                            <tr>
                              <td style={{ padding: '7px 10px', border: '1px solid #cbd5e1', fontWeight: '800', backgroundColor: '#f8fafc', verticalAlign: 'top' }}>
                                12. நகல் / Copy To
                              </td>
                              <td style={{ padding: '7px 10px', border: '1px solid #cbd5e1' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                  <textarea
                                    rows={2}
                                    value={model1.copyToText}
                                    onChange={(e) => setModel1((p) => ({ ...p, copyToText: e.target.value }))}
                                    placeholder="நகல் அனுப்பவேண்டிய முகவரிகளை உள்ளிடவும் / Type or Speak..."
                                    style={{ ...inputBoxStyle, flex: 1 }}
                                  />
                                  {renderMicControls('copyToText')}
                                </div>
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    )}

                    {activeModel === 'MODEL_2' && (
                      <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                        <input type="text" value={model2.headingTitle} onChange={(e) => setModel2((p) => ({ ...p, headingTitle: e.target.value }))} style={inputBoxStyle} />
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                          <input type="text" value={model2.refNo} onChange={(e) => setModel2((p) => ({ ...p, refNo: e.target.value }))} placeholder="ந.க.எண்" style={inputBoxStyle} />
                          <input type="date" value={model2.letterDate} onChange={(e) => setModel2((p) => ({ ...p, letterDate: e.target.value }))} style={inputBoxStyle} />
                        </div>
                        <input type="text" value={model2.subjectSummary} onChange={(e) => setModel2((p) => ({ ...p, subjectSummary: e.target.value }))} placeholder="பொருள்" style={inputBoxStyle} />
                        <textarea rows={7} value={model2.bodyText} onChange={(e) => setModel2((p) => ({ ...p, bodyText: e.target.value }))} placeholder="சுற்றறிக்கை / அலுவலக ஆணை விவரங்கள்..." style={inputBoxStyle} />
                      </div>
                    )}

                    {activeModel === 'MODEL_3' && (
                      <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                        <input type="text" value={model3.headingTitle} onChange={(e) => setModel3((p) => ({ ...p, headingTitle: e.target.value }))} style={inputBoxStyle} />
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                          <input type="text" value={model3.refNo} onChange={(e) => setModel3((p) => ({ ...p, refNo: e.target.value }))} placeholder="ந.க.எண்" style={inputBoxStyle} />
                          <input type="date" value={model3.letterDate} onChange={(e) => setModel3((p) => ({ ...p, letterDate: e.target.value }))} style={inputBoxStyle} />
                        </div>
                        <textarea rows={3} value={model3.toAddress} onChange={(e) => setModel3((p) => ({ ...p, toAddress: e.target.value }))} placeholder="பெறுநர் முகவரி..." style={inputBoxStyle} />
                        <input type="text" value={model3.subjectSummary} onChange={(e) => setModel3((p) => ({ ...p, subjectSummary: e.target.value }))} placeholder="பொருள்" style={inputBoxStyle} />
                        <textarea rows={6} value={model3.bodyText} onChange={(e) => setModel3((p) => ({ ...p, bodyText: e.target.value }))} placeholder="நினைவூட்டல் விவரங்கள்..." style={inputBoxStyle} />
                      </div>
                    )}
                  </div>
                )}

                {/* RIGHT: LIVE A4 OFFICIAL LETTER PREVIEW */}
                <div
                  ref={previewRef}
                  className="gh-letter-print-area"
                  style={{
                    backgroundColor: '#ffffff',
                    borderRadius: '10px',
                    border: '1.5px solid #94a3b8',
                    boxShadow: '0 8px 24px rgba(15, 23, 42, 0.14)',
                    padding: '28px 34px',
                    minHeight: '780px',
                    color: '#000000',
                    fontSize: '0.88rem',
                    lineHeight: 1.35,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    maxWidth: viewMode === 'PREVIEW' ? '820px' : '100%',
                    margin: viewMode === 'PREVIEW' ? '0 auto' : '0',
                  }}
                >
                  {activeModel === 'MODEL_1' && (
                    <div>
                      <div style={{ textAlign: 'right', fontSize: '0.78rem', fontWeight: '800', marginBottom: '10px', textDecoration: 'underline' }}>
                        {model1.dispatchMode}
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '24px', marginBottom: '16px', alignItems: 'start' }}>
                        <div>
                          <div style={{ fontWeight: '800', marginBottom: '2px' }}>அனுப்புநர்</div>
                          <div style={{ whiteSpace: 'pre-wrap', paddingLeft: '14px' }}>{model1.fromAddress}</div>
                        </div>
                        <div>
                          <div style={{ fontWeight: '800', marginBottom: '2px' }}>பெறுநர்</div>
                          <div style={{ whiteSpace: 'pre-wrap', paddingLeft: '14px' }}>
                            {model1.toAddress || '................................................\n................................................'}
                          </div>
                        </div>
                      </div>

                      <div style={{ textAlign: 'center', fontWeight: '800', margin: '12px 0 16px' }}>
                        ந.க.எண். {model1.refNo || '................'} &nbsp;&nbsp;&nbsp; நாள் : {formatDateDotDmy(model1.letterDate)}
                      </div>

                      <div style={{ fontWeight: '700', marginBottom: '10px' }}>{model1.salutation}</div>

                      <div style={{ marginBottom: '8px', paddingLeft: '24px' }}>
                        <strong>பொருள் :</strong> {buildModel1Subject(model1.department, model1.subjectSummary)}
                      </div>

                      <div style={{ marginBottom: '10px', paddingLeft: '24px' }}>
                        <strong>பார்வை :</strong>
                        <div style={{ whiteSpace: 'pre-wrap', paddingLeft: '18px', marginTop: '2px' }}>
                          {model1.referencesText || '................................................'}
                        </div>
                      </div>

                      <hr style={{ border: 'none', borderTop: '1px solid #000000', width: '55%', margin: '10px auto 14px' }} />

                      <div style={{ whiteSpace: 'pre-wrap', textAlign: 'justify', lineHeight: 1.35, textIndent: '28px', marginBottom: '14px' }}>
                        {model1.bodyText || 'பார்வையில் காணும் கடிதம் தொடர்பாக, ................................................ எனத் தெரிவித்துக்கொள்கிறேன்.'}
                      </div>

                      {model1.hasTable === 'YES' && (
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem', marginBottom: '16px' }}>
                          <thead>
                            <tr>
                              {model1.tableColumns.map((col, idx) => (
                                <th key={idx} style={{ border: '1px solid #000000', padding: '5px 7px', backgroundColor: '#f1f5f9', textAlign: 'center', fontWeight: '800' }}>
                                  {col}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {model1.tableRows.map((row, rIdx) => (
                              <tr key={rIdx}>
                                {row.map((cellVal, cIdx) => (
                                  <td key={cIdx} style={{ border: '1px solid #000000', padding: '5px 7px', textAlign: cIdx === 0 ? 'center' : 'left' }}>
                                    {cellVal}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>
                  )}

                  {activeModel === 'MODEL_2' && (
                    <div>
                      <div style={{ textAlign: 'right', fontSize: '0.78rem', fontWeight: '800', marginBottom: '8px' }}>{model2.dispatchMode}</div>
                      <div style={{ textAlign: 'center', fontWeight: '900', fontSize: '0.96rem', marginBottom: '6px' }}>அரசு மருத்துவமனை, விருதாச்சலம்</div>
                      <div style={{ textAlign: 'center', fontWeight: '800', textDecoration: 'underline', marginBottom: '10px' }}>{model2.headingTitle}</div>
                      <div style={{ textAlign: 'center', fontWeight: '800', marginBottom: '14px' }}>
                        ந.க.எண். {model2.refNo || '................'} &nbsp;&nbsp;&nbsp; நாள் : {formatDateDotDmy(model2.letterDate)}
                      </div>
                      <div style={{ marginBottom: '10px' }}><strong>பொருள் :</strong> {buildModel1Subject(model2.department, model2.subjectSummary)}</div>
                      <hr style={{ border: 'none', borderTop: '1px solid #000000', margin: '8px 0 12px' }} />
                      <div style={{ whiteSpace: 'pre-wrap', textAlign: 'justify', lineHeight: 1.35 }}>{model2.bodyText || 'சுற்றறிக்கை விவரங்கள்...'}</div>
                    </div>
                  )}

                  {activeModel === 'MODEL_3' && (
                    <div>
                      <div style={{ textAlign: 'right', fontSize: '0.78rem', fontWeight: '800', marginBottom: '8px' }}>{model3.dispatchMode}</div>
                      <div style={{ textAlign: 'center', fontWeight: '800', textDecoration: 'underline', marginBottom: '12px' }}>{model3.headingTitle}</div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px', marginBottom: '14px' }}>
                        <div style={{ whiteSpace: 'pre-wrap' }}><strong>அனுப்புநர்:</strong>{'\n'}{model3.fromAddress}</div>
                        <div style={{ whiteSpace: 'pre-wrap' }}><strong>பெறுநர்:</strong>{'\n'}{model3.toAddress || '................'}</div>
                      </div>
                      <div style={{ textAlign: 'center', fontWeight: '800', marginBottom: '12px' }}>
                        ந.க.எண். {model3.refNo || '................'} &nbsp;&nbsp;&nbsp; நாள் : {formatDateDotDmy(model3.letterDate)}
                      </div>
                      <div style={{ marginBottom: '8px' }}><strong>பொருள் :</strong> {model3.subjectSummary || '................'}</div>
                      <div style={{ whiteSpace: 'pre-wrap', textAlign: 'justify', lineHeight: 1.35, marginTop: '10px' }}>{model3.bodyText || 'நினைவூட்டல் விவரங்கள்...'}</div>
                    </div>
                  )}

                  {/* Footer: Permanent Authority Block (Right) & Copy To (Left) */}
                  <div style={{ marginTop: '28px' }}>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '18px' }}>
                      <div style={{ textAlign: 'center', fontWeight: '800', lineHeight: 1.4 }}>
                        முதன்மை குடிமை மருத்துவ அலுவலர்
                        <br />
                        அரசு மருத்துவமனை,
                        <br />
                        விருதாச்சலம்.
                      </div>
                    </div>

                    <div>
                      <div style={{ fontWeight: '800', marginBottom: '2px' }}>நகல்:</div>
                      <div style={{ whiteSpace: 'pre-wrap', paddingLeft: '14px' }}>
                        {activeModel === 'MODEL_1'
                          ? model1.copyToText
                          : activeModel === 'MODEL_2'
                          ? model2.copyToText
                          : model3.copyToText}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* 4-STEP AI WORKFLOW STRIP */}
              <div
                className="no-print"
                style={{
                  backgroundColor: '#ffffff',
                  borderRadius: '10px',
                  border: '1.5px solid #cbd5e1',
                  padding: '8px 14px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                  flexWrap: 'wrap',
                  boxShadow: '0 2px 6px rgba(15,23,42,0.05)',
                }}
              >
                <div style={{ fontWeight: '800', fontSize: '0.82rem', color: '#1e3a8a', whiteSpace: 'nowrap' }}>
                  Workflow (செயல்முறை)
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', flex: 1, justifyContent: 'space-around' }}>
                  {[
                    { num: '1.', title: 'Speak / Type Full Content', sub: '(முழு கருத்தையும் பேச / எழுத)', active: Boolean(quickInputText.trim()) },
                    { num: '2.', title: 'AI Understands & Extracts', sub: '(AI கருத்தை புரிந்து பகுப்பாய்வு செய்கிறது)', active: extractingAi || aiDraftReady },
                    { num: '3.', title: 'Auto Fill Form A', sub: '(Form A-ஐ தானாக நிரப்புகிறது)', active: aiDraftReady },
                    { num: '4.', title: 'Generate Letter', sub: '(கடிதத்தை உருவாக்குகிறது)', active: viewMode === 'PREVIEW' },
                  ].map((step, idx, arr) => (
                    <React.Fragment key={step.num}>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          padding: '4px 10px',
                          borderRadius: '8px',
                          backgroundColor: step.active ? '#eef2ff' : '#f8fafc',
                          border: step.active ? '1px solid #818cf8' : '1px solid #e2e8f0',
                        }}
                      >
                        <span style={{ fontWeight: '800', fontSize: '0.78rem', color: step.active ? '#4338ca' : '#1e293b' }}>
                          {step.num} {step.title}
                        </span>
                        <span style={{ fontSize: '0.68rem', color: '#475569' }}>{step.sub}</span>
                      </div>
                      {idx < arr.length - 1 && (
                        <span style={{ color: '#64748b', fontWeight: '800', fontSize: '0.9rem' }}>→</span>
                      )}
                    </React.Fragment>
                  ))}
                </div>
              </div>

              {/* BOTTOM 2-ROW UNIFORM BUTTONS (5 + 5 = 10 Equal-Sized Buttons) */}
              <div
                className="no-print"
                style={{
                  backgroundColor: '#ffffff',
                  borderRadius: '10px',
                  border: '1.5px solid #93c5fd',
                  padding: '10px 12px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                }}
              >
                {/* Row 1 */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '8px' }}>
                  <button type="button" onClick={() => { setViewMode('PREVIEW'); showToast('Letter generated ✓'); }} style={uniformBtnStyle('#15803d')}>
                    <CheckCircle2 size={15} /> Generate Letter
                  </button>
                  <button type="button" onClick={() => setViewMode('PREVIEW')} style={uniformBtnStyle('#1d4ed8')}>
                    <Eye size={15} /> Preview
                  </button>
                  <button type="button" onClick={() => setViewMode('SPLIT')} style={uniformBtnStyle('#7c3aed')}>
                    <Edit3 size={15} /> Edit
                  </button>
                  <button type="button" disabled={saving} onClick={handleSaveLetter} style={uniformBtnStyle('#0369a1')}>
                    <Save size={15} /> {saving ? 'Saving...' : 'Save'}
                  </button>
                  <button type="button" disabled={exportingPdf} onClick={handleDownloadPdf} style={uniformBtnStyle('#dc2626')}>
                    <Download size={15} /> {exportingPdf ? 'Exporting...' : 'Download PDF'}
                  </button>
                </div>

                {/* Row 2 */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '8px' }}>
                  <button type="button" onClick={() => window.print()} style={uniformBtnStyle('#334155')}>
                    <Printer size={15} /> Print
                  </button>
                  <button type="button" onClick={handleReset} style={uniformBtnStyle('#ea580c')}>
                    <RotateCcw size={15} /> Reset
                  </button>
                  <button type="button" onClick={() => startOrToggleMic('bodyText')} style={uniformBtnStyle(activeMicField ? '#dc2626' : '#7e22ce')}>
                    {activeMicField ? <MicOff size={15} /> : <Mic size={15} />} {activeMicField ? 'Stop Voice' : 'Voice Input'}
                  </button>
                  <button type="button" disabled={aiProcessing} onClick={handleAiLetterProcessing} style={uniformBtnStyle('#4338ca')}>
                    <Sparkles size={15} /> {aiProcessing ? 'Processing...' : 'AI Letter Processing'}
                  </button>
                  <button type="button" onClick={() => setViewMode('PREVIEW')} style={uniformBtnStyle('#0f766e')}>
                    <FileText size={15} /> Final Letter
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default LettersDashboard;

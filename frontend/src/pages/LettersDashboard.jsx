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
  Plus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Archive,
} from 'lucide-react';

const LETTERS_API = '/api/letters-otp/letters';

const DISPATCH_MODES = [
  { value: 'பதிவஞ்சல் (Registered Post)', label: 'பதிவஞ்சல் (Registered Post)' },
  { value: 'சாதாரண அஞ்சல் (Ordinary Post)', label: 'சாதாரண அஞ்சல் (Ordinary Post)' },
  { value: 'நேரில் (By Hand)', label: 'நேரில் (By Hand)' },
];

const DEPARTMENTS = [
  { value: 'நிர்வாகம்', label: 'நிர்வாகம் (Administration)' },
  { value: 'கணக்குப் பிரிவு', label: 'கணக்குப் பிரிவு (Accounts Section)' },
  { value: 'கிடங்கு பிரிவு', label: 'கிடங்கு பிரிவு (Warehouse Section)' },
  { value: 'ஸ்டோர்', label: 'ஸ்டோர் (Store)' },
  { value: 'மருந்துகள்', label: 'மருந்துகள் (Medicines)' },
];

const SALUTATIONS = ['அம்மையீர்,', 'ஐயா,'];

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
  dispatchMode: 'பதிவஞ்சல் (Registered Post)',
  fromAddress: 'முதன்மை குடிமை மருத்துவ அலுவலர்,\nஅரசு மருத்துவமனை,\nவிருதாச்சலம்.',
  toAddress: '',
  refNo: '',
  letterDate: getTodayIso(),
  salutation: 'அம்மையீர்,',
  department: 'நிர்வாகம்',
  subjectSummary: '',
  references: [{ detail: '', refNo: '', refDate: getTodayIso() }],
  bodyText: '',
  hasTable: 'NO', // 'YES' | 'NO'
  tableColumns: ['வ.எண்', 'பொருளின் விவரம்', 'அளவு / எண்ணிக்கை', 'குறிப்பு'],
  tableRows: [['1', '', '', '']],
  copyToList: ['மாவட்ட சுகாதார அலுவலர், கடலூர்.', 'சம்பந்தப்பட்ட அலுவலகம்.'],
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
  copyToList: ['அனைத்துப் பிரிவுகள் / வார்டுகள், அரசு மருத்துவமனை, விருதாச்சலம்.'],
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
  prevRefLine: '',
  bodyText: '',
  copyToList: ['அலுவலகக் கோப்பு.'],
});

const LettersDashboard = () => {
  const navigate = useNavigate();
  const previewRef = useRef(null);

  const [activeModel, setActiveModel] = useState('MODEL_1'); // 'MODEL_1' | 'MODEL_2' | 'MODEL_3' | 'SAVED'
  const [viewMode, setViewMode] = useState('SPLIT'); // 'SPLIT' | 'PREVIEW' | 'EDIT'
  const [model1, setModel1] = useState(createInitialModel1);
  const [model2, setModel2] = useState(createInitialModel2);
  const [model3, setModel3] = useState(createInitialModel3);

  const [savedLetters, setSavedLetters] = useState([]);
  const [loadingSaved, setLoadingSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [toast, setToast] = useState('');

  const showToast = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3200);
  }, []);

  useEffect(() => {
    const token = localStorage.getItem('lettersToken');
    if (!token) {
      navigate('/letters-login', { replace: true });
    }
  }, [navigate]);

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
    localStorage.removeItem('lettersToken');
    sessionStorage.removeItem('letterUsername');
    sessionStorage.removeItem('letterRole');
    navigate('/letters-login', { replace: true });
  };

  // Build standardized Subject line for Model Letter – 1
  const buildModel1Subject = (dept, summary) => {
    const cleanSum = String(summary || '').trim().replace(/\s*தொடர்பாக\.?$/i, '').trim();
    if (!cleanSum) {
      return `${dept} – அரசு மருத்துவமனை, விருதாச்சலம் – ................................ தொடர்பாக.`;
    }
    return `${dept} – அரசு மருத்துவமனை, விருதாச்சலம் – ${cleanSum} தொடர்பாக.`;
  };

  // Warn if plural verbs appear in Model 1 body
  const pluralWarning = /தெரிவிக்கின்றோம்|தெரிவித்துக்கொள்கிறோம்|கேட்டுக்கொள்கிறோம்|சமர்ப்பிக்கிறோம்|கோருகிறோம்/.test(
    model1.bodyText || ''
  );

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
    } catch (err) {
      showToast('PDF export failed. Please use Print → Save as PDF.');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleReset = () => {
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

  // Dynamic Table helpers for Model 1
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

      {/* Top Header */}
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
            style={{ width: '42px', height: '42px', borderRadius: '50%', objectFit: 'cover', border: '2px solid #facc15' }}
          />
          <div>
            <div style={{ fontSize: '1.05rem', fontWeight: '900' }}>
              GOVERNMENT HOSPITAL, VIRUDHACHALAM
            </div>
            <div style={{ fontSize: '0.74rem', color: '#dbeafe', fontWeight: '700' }}>
              Hospital Letters Management System • Rajaji.gvChat@gmail.com
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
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
              padding: '6px 12px',
              fontSize: '0.8rem',
              fontWeight: '800',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
            }}
          >
            <Archive size={15} /> Saved Letters ({savedLetters.length})
          </button>
          <button
            type="button"
            onClick={handleLogout}
            style={{
              backgroundColor: '#dc2626',
              color: '#ffffff',
              border: '1.5px solid #ffffff',
              borderRadius: '7px',
              padding: '6px 12px',
              fontSize: '0.8rem',
              fontWeight: '800',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
            }}
          >
            <LogOut size={15} /> Logout
          </button>
        </div>
      </header>

      {/* Main Layout: Left 3-Model Sidebar + Content */}
      <div style={{ display: 'grid', gridTemplateColumns: '230px 1fr', gap: '14px', padding: '14px', alignItems: 'start' }}>
        {/* Left Sidebar: ONLY Three Letter Models */}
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
          <div style={{ fontSize: '0.78rem', fontWeight: '900', color: '#93c5fd', textTransform: 'uppercase', letterSpacing: '0.5px', padding: '2px 4px' }}>
            Select Letter Model
          </div>
          {[
            { id: 'MODEL_1', title: 'Model Letter – 1', sub: 'அதிகாரப்பூர்வ கடிதம்' },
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
                  <div style={{ fontSize: '0.86rem', fontWeight: '900' }}>{m.title}</div>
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
                        <th style={{ padding: '8px 10px' }}>ந.க.எண் (Ref. No)</th>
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
                              <button
                                type="button"
                                onClick={() => handleOpenSaved(item)}
                                style={{ backgroundColor: '#1d4ed8', color: '#ffffff', border: 'none', borderRadius: '5px', padding: '4px 10px', fontWeight: '800', fontSize: '0.75rem', cursor: 'pointer' }}
                              >
                                Open / Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteSaved(item.id)}
                                style={{ backgroundColor: '#dc2626', color: '#ffffff', border: 'none', borderRadius: '5px', padding: '4px 8px', fontWeight: '800', fontSize: '0.75rem', cursor: 'pointer' }}
                              >
                                Delete
                              </button>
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
              {/* Top Action Bar */}
              <div
                className="no-print"
                style={{
                  backgroundColor: '#ffffff',
                  borderRadius: '10px',
                  border: '1.5px solid #93c5fd',
                  padding: '10px 14px',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                }}
              >
                <div style={{ fontSize: '0.98rem', fontWeight: '900', color: '#0f2d5c' }}>
                  {activeModel === 'MODEL_1'
                    ? 'Model Letter – 1 (அதிகாரப்பூர்வ கடிதம் தயாரிக்கும் உள்ளீட்டு படிவம்)'
                    : activeModel === 'MODEL_2'
                    ? 'Model Letter – 2 (கடித மாதிரி – 2)'
                    : 'Model Letter – 3 (கடித மாதிரி – 3)'}
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  <button
                    type="button"
                    onClick={() => {
                      setViewMode('PREVIEW');
                      showToast('Letter generated! Review preview below.');
                    }}
                    style={{ backgroundColor: '#15803d', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '6px 12px', fontSize: '0.78rem', fontWeight: '800', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                  >
                    <CheckCircle2 size={14} /> கடிதம் உருவாக்கு (Generate Letter)
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('PREVIEW')}
                    style={{ backgroundColor: '#1d4ed8', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '6px 12px', fontSize: '0.78rem', fontWeight: '800', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                  >
                    <Eye size={14} /> முன்னோட்டம் (Preview)
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('SPLIT')}
                    style={{ backgroundColor: '#7c3aed', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '6px 12px', fontSize: '0.78rem', fontWeight: '800', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                  >
                    <Edit3 size={14} /> திருத்து (Edit Letter)
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleSaveLetter}
                    style={{ backgroundColor: '#0369a1', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '6px 12px', fontSize: '0.78rem', fontWeight: '800', cursor: saving ? 'wait' : 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                  >
                    <Save size={14} /> {saving ? 'Saving...' : 'சேமி (Save)'}
                  </button>
                  <button
                    type="button"
                    disabled={exportingPdf}
                    onClick={handleDownloadPdf}
                    style={{ backgroundColor: '#dc2626', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '6px 12px', fontSize: '0.78rem', fontWeight: '800', cursor: exportingPdf ? 'wait' : 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                  >
                    <Download size={14} /> {exportingPdf ? 'Generating...' : 'Download PDF'}
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    style={{ backgroundColor: '#334155', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '6px 12px', fontSize: '0.78rem', fontWeight: '800', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                  >
                    <Printer size={14} /> Print
                  </button>
                  <button
                    type="button"
                    onClick={handleReset}
                    style={{ backgroundColor: '#ea580c', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '6px 12px', fontSize: '0.78rem', fontWeight: '800', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                  >
                    <RotateCcw size={14} /> Reset
                  </button>
                </div>
              </div>

              {/* Split / Form + A4 Preview */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: viewMode === 'PREVIEW' ? '1fr' : 'minmax(420px, 1.05fr) minmax(420px, 0.95fr)',
                  gap: '14px',
                  alignItems: 'start',
                }}
              >
                {/* LEFT: INPUT FORM */}
                {viewMode !== 'PREVIEW' && (
                  <div
                    className="no-print"
                    style={{
                      backgroundColor: '#ffffff',
                      borderRadius: '12px',
                      border: '1.5px solid #93c5fd',
                      padding: '14px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '12px',
                    }}
                  >
                    {activeModel === 'MODEL_1' && (
                      <>
                        {/* 1. Letter Details: Dispatch Mode | Ref No | Date */}
                        <div style={{ backgroundColor: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '8px', padding: '10px' }}>
                          <div style={{ fontWeight: '900', fontSize: '0.84rem', color: '#0f2d5c', marginBottom: '8px' }}>
                            1. கடித விவரம் (Letter Details)
                          </div>
                          <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 0.9fr', gap: '8px' }}>
                            <div>
                              <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: '800', marginBottom: '2px' }}>அஞ்சல் முறை / Dispatch Mode *</label>
                              <select
                                value={model1.dispatchMode}
                                onChange={(e) => setModel1((p) => ({ ...p, dispatchMode: e.target.value }))}
                                style={{ width: '100%', padding: '6px 8px', borderRadius: '6px', border: '1px solid #94a3b8', fontSize: '0.8rem', fontWeight: '700' }}
                              >
                                {DISPATCH_MODES.map((d) => (
                                  <option key={d.value} value={d.value}>{d.label}</option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: '800', marginBottom: '2px' }}>ந.க.எண் (Ref. No.) *</label>
                              <input
                                type="text"
                                value={model1.refNo}
                                onChange={(e) => setModel1((p) => ({ ...p, refNo: e.target.value }))}
                                placeholder="e.g. 6132/A2/2026"
                                style={{ width: '100%', padding: '6px 8px', borderRadius: '6px', border: '1px solid #94a3b8', fontSize: '0.8rem', boxSizing: 'border-box' }}
                              />
                            </div>
                            <div>
                              <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: '800', marginBottom: '2px' }}>நாள் (Date) *</label>
                              <input
                                type="date"
                                value={model1.letterDate}
                                onChange={(e) => setModel1((p) => ({ ...p, letterDate: e.target.value }))}
                                style={{ width: '100%', padding: '6px 8px', borderRadius: '6px', border: '1px solid #94a3b8', fontSize: '0.8rem', boxSizing: 'border-box' }}
                              />
                            </div>
                          </div>
                        </div>

                        {/* 2 & 3. From & To side-by-side */}
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                          <div style={{ backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '10px' }}>
                            <label style={{ display: 'block', fontWeight: '900', fontSize: '0.8rem', color: '#0f2d5c', marginBottom: '4px' }}>
                              2. அனுப்புநர் முகவரி (From)
                            </label>
                            <textarea
                              rows={4}
                              value={model1.fromAddress}
                              onChange={(e) => setModel1((p) => ({ ...p, fromAddress: e.target.value }))}
                              style={{ width: '100%', padding: '6px 8px', borderRadius: '6px', border: '1px solid #94a3b8', fontSize: '0.8rem', boxSizing: 'border-box', fontFamily: 'inherit' }}
                            />
                          </div>
                          <div style={{ backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '10px' }}>
                            <label style={{ display: 'block', fontWeight: '900', fontSize: '0.8rem', color: '#0f2d5c', marginBottom: '4px' }}>
                              3. பெறுநர் முகவரி (To)
                            </label>
                            <textarea
                              rows={4}
                              value={model1.toAddress}
                              onChange={(e) => setModel1((p) => ({ ...p, toAddress: e.target.value }))}
                              placeholder={'இணை இயக்குநர்,\nமருத்துவம் மற்றும் ஊரக நலப்பணிகள்,\nகடலூர்.'}
                              style={{ width: '100%', padding: '6px 8px', borderRadius: '6px', border: '1px solid #94a3b8', fontSize: '0.8rem', boxSizing: 'border-box', fontFamily: 'inherit' }}
                            />
                          </div>
                        </div>

                        {/* 4. Salutation & 5. Subject */}
                        <div style={{ display: 'grid', gridTemplateColumns: '160px 1fr', gap: '10px', alignItems: 'end' }}>
                          <div>
                            <label style={{ display: 'block', fontWeight: '900', fontSize: '0.8rem', color: '#0f2d5c', marginBottom: '4px' }}>
                              4. விளிப்பு (Salutation)
                            </label>
                            <select
                              value={model1.salutation}
                              onChange={(e) => setModel1((p) => ({ ...p, salutation: e.target.value }))}
                              style={{ width: '100%', padding: '6px 8px', borderRadius: '6px', border: '1px solid #94a3b8', fontSize: '0.82rem', fontWeight: '700' }}
                            >
                              {SALUTATIONS.map((s) => (
                                <option key={s} value={s}>{s}</option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label style={{ display: 'block', fontWeight: '900', fontSize: '0.8rem', color: '#0f2d5c', marginBottom: '4px' }}>
                              5. பொருள் (Department + Summary + தொடர்பாக.)
                            </label>
                            <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                              <select
                                value={model1.department}
                                onChange={(e) => setModel1((p) => ({ ...p, department: e.target.value }))}
                                style={{ padding: '6px 8px', borderRadius: '6px', border: '1px solid #94a3b8', fontSize: '0.8rem', fontWeight: '700' }}
                              >
                                {DEPARTMENTS.map((d) => (
                                  <option key={d.value} value={d.value}>{d.label}</option>
                                ))}
                              </select>
                              <input
                                type="text"
                                value={model1.subjectSummary}
                                onChange={(e) => setModel1((p) => ({ ...p, subjectSummary: e.target.value }))}
                                placeholder="பொருளின் சாராம்சம் (எ.கா. அலுவலக நிர்வாகம்)"
                                style={{ flex: 1, padding: '6px 8px', borderRadius: '6px', border: '1px solid #94a3b8', fontSize: '0.8rem' }}
                              />
                            </div>
                          </div>
                        </div>

                        {/* 6. Reference (பார்வை) */}
                        <div style={{ backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '10px' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                            <span style={{ fontWeight: '900', fontSize: '0.82rem', color: '#0f2d5c' }}>6. பார்வை (Reference)</span>
                            <button
                              type="button"
                              onClick={() =>
                                setModel1((p) => ({
                                  ...p,
                                  references: [...p.references, { detail: '', refNo: '', refDate: getTodayIso() }],
                                }))
                              }
                              style={{ backgroundColor: '#15803d', color: '#ffffff', border: 'none', borderRadius: '5px', padding: '3px 9px', fontSize: '0.74rem', fontWeight: '800', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                            >
                              <Plus size={13} /> சேர்க்க
                            </button>
                          </div>
                          {model1.references.map((r, rIdx) => (
                            <div key={rIdx} style={{ display: 'grid', gridTemplateColumns: '1.6fr 0.9fr 0.8fr auto', gap: '6px', marginBottom: '6px', alignItems: 'center' }}>
                              <input
                                type="text"
                                value={r.detail}
                                onChange={(e) =>
                                  setModel1((p) => ({
                                    ...p,
                                    references: p.references.map((x, idx) => (idx === rIdx ? { ...x, detail: e.target.value } : x)),
                                  }))
                                }
                                placeholder="பார்வை விவரம்"
                                style={{ padding: '5px 8px', borderRadius: '5px', border: '1px solid #cbd5e1', fontSize: '0.78rem' }}
                              />
                              <input
                                type="text"
                                value={r.refNo}
                                onChange={(e) =>
                                  setModel1((p) => ({
                                    ...p,
                                    references: p.references.map((x, idx) => (idx === rIdx ? { ...x, refNo: e.target.value } : x)),
                                  }))
                                }
                                placeholder="பார்வை எண்"
                                style={{ padding: '5px 8px', borderRadius: '5px', border: '1px solid #cbd5e1', fontSize: '0.78rem' }}
                              />
                              <input
                                type="date"
                                value={r.refDate}
                                onChange={(e) =>
                                  setModel1((p) => ({
                                    ...p,
                                    references: p.references.map((x, idx) => (idx === rIdx ? { ...x, refDate: e.target.value } : x)),
                                  }))
                                }
                                style={{ padding: '5px 6px', borderRadius: '5px', border: '1px solid #cbd5e1', fontSize: '0.76rem' }}
                              />
                              {model1.references.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setModel1((p) => ({
                                      ...p,
                                      references: p.references.filter((_, idx) => idx !== rIdx),
                                    }))
                                  }
                                  style={{ backgroundColor: '#dc2626', color: '#ffffff', border: 'none', borderRadius: '5px', padding: '5px 7px', cursor: 'pointer' }}
                                >
                                  <Trash2 size={13} />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>

                        {/* 7. Letter Body (First-person singular formal Tamil) */}
                        <div>
                          <label style={{ display: 'block', fontWeight: '900', fontSize: '0.82rem', color: '#0f2d5c', marginBottom: '4px' }}>
                            7. கடிதத்தின் சாராம்சம் (Body of the Letter – ஒருமை / Single Line Spacing)
                          </label>
                          {pluralWarning && (
                            <div style={{ backgroundColor: '#fef3c7', border: '1px solid #fcd34d', color: '#92400e', borderRadius: '6px', padding: '5px 9px', fontSize: '0.74rem', fontWeight: '700', marginBottom: '5px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <AlertTriangle size={14} />
                              <span>ஒருமைச் சொற்கள் (தெரிவிக்கிறேன், கேட்டுக்கொள்கிறேன், சமர்ப்பிக்கிறேன்) பயன்படுத்தவும்; பன்மை தவிர்க்கவும்.</span>
                            </div>
                          )}
                          <textarea
                            rows={6}
                            value={model1.bodyText}
                            onChange={(e) => setModel1((p) => ({ ...p, bodyText: e.target.value }))}
                            placeholder="கடிதத்தின் சாராம்சத்தை முதல் நபர் ஒருமையில் உள்ளிடவும் (எ.கா. தெரிவிக்கிறேன் / கேட்டுக்கொள்கிறேன்)..."
                            style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1.5px solid #94a3b8', fontSize: '0.84rem', lineHeight: '1.45', boxSizing: 'border-box', fontFamily: 'inherit' }}
                          />
                        </div>

                        {/* 8. Optional Table */}
                        <div style={{ backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '10px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                            <span style={{ fontWeight: '900', fontSize: '0.82rem', color: '#0f2d5c' }}>8. அட்டவணை தேவையா? (Table – Optional)</span>
                            <div style={{ display: 'flex', gap: '12px', fontSize: '0.8rem', fontWeight: '800' }}>
                              <label style={{ cursor: 'pointer' }}>
                                <input type="radio" checked={model1.hasTable === 'YES'} onChange={() => setModel1((p) => ({ ...p, hasTable: 'YES' }))} /> ஆம் (Yes)
                              </label>
                              <label style={{ cursor: 'pointer' }}>
                                <input type="radio" checked={model1.hasTable === 'NO'} onChange={() => setModel1((p) => ({ ...p, hasTable: 'NO' }))} /> இல்லை (No)
                              </label>
                            </div>
                          </div>

                          {model1.hasTable === 'YES' && (
                            <div style={{ marginTop: '8px' }}>
                              <div style={{ display: 'flex', gap: '6px', marginBottom: '6px', flexWrap: 'wrap' }}>
                                <button type="button" onClick={addTableRow} style={{ backgroundColor: '#1d4ed8', color: '#fff', border: 'none', borderRadius: '5px', padding: '4px 9px', fontSize: '0.73rem', fontWeight: '800', cursor: 'pointer' }}>
                                  + Add Row
                                </button>
                                <button type="button" onClick={addTableCol} style={{ backgroundColor: '#7c3aed', color: '#fff', border: 'none', borderRadius: '5px', padding: '4px 9px', fontSize: '0.73rem', fontWeight: '800', cursor: 'pointer' }}>
                                  + Add Column
                                </button>
                              </div>
                              <div style={{ overflowX: 'auto' }}>
                                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.76rem' }}>
                                  <thead>
                                    <tr>
                                      {model1.tableColumns.map((col, cIdx) => (
                                        <th key={cIdx} style={{ border: '1px solid #cbd5e1', padding: '4px', backgroundColor: '#e2e8f0' }}>
                                          <div style={{ display: 'flex', gap: '3px', alignItems: 'center' }}>
                                            <input
                                              type="text"
                                              value={col}
                                              onChange={(e) =>
                                                setModel1((p) => ({
                                                  ...p,
                                                  tableColumns: p.tableColumns.map((c, idx) => (idx === cIdx ? e.target.value : c)),
                                                }))
                                              }
                                              style={{ width: '100%', padding: '3px 5px', fontWeight: '800', fontSize: '0.74rem' }}
                                            />
                                            {model1.tableColumns.length > 1 && (
                                              <button type="button" onClick={() => deleteTableCol(cIdx)} style={{ background: '#dc2626', color: '#fff', border: 'none', borderRadius: '3px', padding: '1px 5px', cursor: 'pointer', fontSize: '0.7rem' }}>×</button>
                                            )}
                                          </div>
                                        </th>
                                      ))}
                                      <th style={{ border: '1px solid #cbd5e1', padding: '4px', width: '40px' }}>Del</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {model1.tableRows.map((row, rIdx) => (
                                      <tr key={rIdx}>
                                        {row.map((cellVal, cIdx) => (
                                          <td key={cIdx} style={{ border: '1px solid #cbd5e1', padding: '3px' }}>
                                            <input
                                              type="text"
                                              value={cellVal}
                                              onChange={(e) =>
                                                setModel1((p) => ({
                                                  ...p,
                                                  tableRows: p.tableRows.map((rw, idx) =>
                                                    idx === rIdx ? rw.map((cv, ci) => (ci === cIdx ? e.target.value : cv)) : rw
                                                  ),
                                                }))
                                              }
                                              style={{ width: '100%', padding: '3px 5px', fontSize: '0.74rem', boxSizing: 'border-box' }}
                                            />
                                          </td>
                                        ))}
                                        <td style={{ border: '1px solid #cbd5e1', textAlign: 'center' }}>
                                          <button type="button" onClick={() => deleteTableRow(rIdx)} style={{ background: '#dc2626', color: '#fff', border: 'none', borderRadius: '4px', padding: '2px 6px', cursor: 'pointer' }}>×</button>
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          )}
                        </div>

                        {/* 9. Copy To (நகல்) */}
                        <div style={{ backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '10px' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                            <span style={{ fontWeight: '900', fontSize: '0.82rem', color: '#0f2d5c' }}>9. நகல் (Copy To)</span>
                            <button
                              type="button"
                              onClick={() => setModel1((p) => ({ ...p, copyToList: [...p.copyToList, ''] }))}
                              style={{ backgroundColor: '#15803d', color: '#fff', border: 'none', borderRadius: '5px', padding: '3px 9px', fontSize: '0.74rem', fontWeight: '800', cursor: 'pointer' }}
                            >
                              + Add Copy
                            </button>
                          </div>
                          {model1.copyToList.map((cp, idx) => (
                            <div key={idx} style={{ display: 'flex', gap: '6px', marginBottom: '5px' }}>
                              <input
                                type="text"
                                value={cp}
                                onChange={(e) =>
                                  setModel1((p) => ({
                                    ...p,
                                    copyToList: p.copyToList.map((x, i) => (i === idx ? e.target.value : x)),
                                  }))
                                }
                                placeholder="நகல் முகவரி"
                                style={{ flex: 1, padding: '5px 8px', borderRadius: '5px', border: '1px solid #cbd5e1', fontSize: '0.78rem' }}
                              />
                              {model1.copyToList.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => setModel1((p) => ({ ...p, copyToList: p.copyToList.filter((_, i) => i !== idx) }))}
                                  style={{ backgroundColor: '#dc2626', color: '#fff', border: 'none', borderRadius: '5px', padding: '4px 8px', cursor: 'pointer' }}
                                >
                                  <Trash2 size={13} />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      </>
                    )}

                    {activeModel === 'MODEL_2' && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px' }}>
                          <div>
                            <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: '800' }}>Dispatch Mode</label>
                            <select value={model2.dispatchMode} onChange={(e) => setModel2((p) => ({ ...p, dispatchMode: e.target.value }))} style={{ width: '100%', padding: '6px', borderRadius: '6px', border: '1px solid #94a3b8' }}>
                              {DISPATCH_MODES.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
                            </select>
                          </div>
                          <div>
                            <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: '800' }}>ந.க.எண் (Ref. No.)</label>
                            <input type="text" value={model2.refNo} onChange={(e) => setModel2((p) => ({ ...p, refNo: e.target.value }))} style={{ width: '100%', padding: '6px', borderRadius: '6px', border: '1px solid #94a3b8', boxSizing: 'border-box' }} />
                          </div>
                          <div>
                            <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: '800' }}>நாள் (Date)</label>
                            <input type="date" value={model2.letterDate} onChange={(e) => setModel2((p) => ({ ...p, letterDate: e.target.value }))} style={{ width: '100%', padding: '6px', borderRadius: '6px', border: '1px solid #94a3b8', boxSizing: 'border-box' }} />
                          </div>
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: '800' }}>தலைப்பு (Circular / Order Heading)</label>
                          <input type="text" value={model2.headingTitle} onChange={(e) => setModel2((p) => ({ ...p, headingTitle: e.target.value }))} style={{ width: '100%', padding: '6px 8px', borderRadius: '6px', border: '1px solid #94a3b8', boxSizing: 'border-box' }} />
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: '180px 1fr', gap: '8px' }}>
                          <select value={model2.department} onChange={(e) => setModel2((p) => ({ ...p, department: e.target.value }))} style={{ padding: '6px', borderRadius: '6px', border: '1px solid #94a3b8' }}>
                            {DEPARTMENTS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
                          </select>
                          <input type="text" value={model2.subjectSummary} onChange={(e) => setModel2((p) => ({ ...p, subjectSummary: e.target.value }))} placeholder="பொருள் விவரம்..." style={{ padding: '6px 8px', borderRadius: '6px', border: '1px solid #94a3b8' }} />
                        </div>
                        <textarea rows={7} value={model2.bodyText} onChange={(e) => setModel2((p) => ({ ...p, bodyText: e.target.value }))} placeholder="சுற்றறிக்கை / அலுவலக ஆணை விவரங்கள்..." style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #94a3b8', boxSizing: 'border-box', fontFamily: 'inherit' }} />
                      </div>
                    )}

                    {activeModel === 'MODEL_3' && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px' }}>
                          <div>
                            <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: '800' }}>Dispatch Mode</label>
                            <select value={model3.dispatchMode} onChange={(e) => setModel3((p) => ({ ...p, dispatchMode: e.target.value }))} style={{ width: '100%', padding: '6px', borderRadius: '6px', border: '1px solid #94a3b8' }}>
                              {DISPATCH_MODES.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
                            </select>
                          </div>
                          <div>
                            <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: '800' }}>ந.க.எண் (Ref. No.)</label>
                            <input type="text" value={model3.refNo} onChange={(e) => setModel3((p) => ({ ...p, refNo: e.target.value }))} style={{ width: '100%', padding: '6px', borderRadius: '6px', border: '1px solid #94a3b8', boxSizing: 'border-box' }} />
                          </div>
                          <div>
                            <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: '800' }}>நாள் (Date)</label>
                            <input type="date" value={model3.letterDate} onChange={(e) => setModel3((p) => ({ ...p, letterDate: e.target.value }))} style={{ width: '100%', padding: '6px', borderRadius: '6px', border: '1px solid #94a3b8', boxSizing: 'border-box' }} />
                          </div>
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                          <textarea rows={3} value={model3.fromAddress} onChange={(e) => setModel3((p) => ({ ...p, fromAddress: e.target.value }))} style={{ padding: '6px 8px', borderRadius: '6px', border: '1px solid #94a3b8', fontFamily: 'inherit' }} />
                          <textarea rows={3} value={model3.toAddress} onChange={(e) => setModel3((p) => ({ ...p, toAddress: e.target.value }))} placeholder="பெறுநர் முகவரி..." style={{ padding: '6px 8px', borderRadius: '6px', border: '1px solid #94a3b8', fontFamily: 'inherit' }} />
                        </div>
                        <input type="text" value={model3.subjectSummary} onChange={(e) => setModel3((p) => ({ ...p, subjectSummary: e.target.value }))} placeholder="பொருள் / நினைவூட்டல்..." style={{ padding: '6px 8px', borderRadius: '6px', border: '1px solid #94a3b8' }} />
                        <textarea rows={7} value={model3.bodyText} onChange={(e) => setModel3((p) => ({ ...p, bodyText: e.target.value }))} placeholder="நேர்முகக் கடிதம் / நினைவூட்டல் சாராம்சம்..." style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #94a3b8', boxSizing: 'border-box', fontFamily: 'inherit' }} />
                      </div>
                    )}
                  </div>
                )}

                {/* RIGHT: LIVE A4 OFFICIAL LETTER PREVIEW (Used identically for Preview, Print & PDF) */}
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
                    lineHeight: 1.35, // Single Line Spacing
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    maxWidth: viewMode === 'PREVIEW' ? '820px' : '100%',
                    margin: viewMode === 'PREVIEW' ? '0 auto' : '0',
                  }}
                >
                  {activeModel === 'MODEL_1' && (
                    <div>
                      {/* 10. Dispatch Mode at Top */}
                      <div style={{ textAlign: 'right', fontSize: '0.78rem', fontWeight: '800', marginBottom: '10px', textDecoration: 'underline' }}>
                        {model1.dispatchMode}
                      </div>

                      {/* 1. Letter Header: From (Left) & To (Right) */}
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

                      {/* 2. Reference & Date (Centre Aligned) */}
                      <div style={{ textAlign: 'center', fontWeight: '800', margin: '12px 0 16px' }}>
                        ந.க.எண். {model1.refNo || '................'} &nbsp;&nbsp;&nbsp; நாள் : {formatDateDotDmy(model1.letterDate)}
                      </div>

                      {/* 3. Salutation (Left Side) */}
                      <div style={{ fontWeight: '700', marginBottom: '10px' }}>{model1.salutation}</div>

                      {/* 4. Subject */}
                      <div style={{ marginBottom: '8px', paddingLeft: '24px' }}>
                        <strong>பொருள் :</strong> {buildModel1Subject(model1.department, model1.subjectSummary)}
                      </div>

                      {/* 5. References */}
                      <div style={{ marginBottom: '10px', paddingLeft: '24px' }}>
                        <strong>பார்வை :</strong>
                        {model1.references.filter((r) => r.detail || r.refNo).length === 0 ? (
                          <span> ................................................</span>
                        ) : (
                          <div style={{ paddingLeft: '18px', marginTop: '2px' }}>
                            {model1.references.map((r, i) => (
                              <div key={i}>
                                {i + 1}. {r.detail || '—'}
                                {r.refNo ? `, ந.க.எண்.${r.refNo}` : ''}
                                {r.refDate ? `, நாள்.${formatDateDotDmy(r.refDate)}` : ''}.
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Horizontal Separator after Reference */}
                      <hr style={{ border: 'none', borderTop: '1px solid #000000', width: '55%', margin: '10px auto 14px' }} />

                      {/* 6. Body of the Letter (Single Line Spacing) */}
                      <div style={{ whiteSpace: 'pre-wrap', textAlign: 'justify', lineHeight: 1.35, textIndent: '28px', marginBottom: '14px' }}>
                        {model1.bodyText || 'பார்வையில் காணும் கடிதம் தொடர்பாக, ................................................ எனத் தெரிவித்துக்கொள்கிறேன்.'}
                      </div>

                      {/* 7. Optional Table */}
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
                      <div style={{ textAlign: 'right', fontSize: '0.78rem', fontWeight: '800', marginBottom: '8px' }}>
                        {model2.dispatchMode}
                      </div>
                      <div style={{ textAlign: 'center', fontWeight: '900', fontSize: '0.96rem', marginBottom: '6px' }}>
                        அரசு மருத்துவமனை, விருதாச்சலம்
                      </div>
                      <div style={{ textAlign: 'center', fontWeight: '800', textDecoration: 'underline', marginBottom: '10px' }}>
                        {model2.headingTitle}
                      </div>
                      <div style={{ textAlign: 'center', fontWeight: '800', marginBottom: '14px' }}>
                        ந.க.எண். {model2.refNo || '................'} &nbsp;&nbsp;&nbsp; நாள் : {formatDateDotDmy(model2.letterDate)}
                      </div>
                      <div style={{ marginBottom: '10px' }}>
                        <strong>பொருள் :</strong> {buildModel1Subject(model2.department, model2.subjectSummary)}
                      </div>
                      <hr style={{ border: 'none', borderTop: '1px solid #000000', margin: '8px 0 12px' }} />
                      <div style={{ whiteSpace: 'pre-wrap', textAlign: 'justify', lineHeight: 1.35 }}>
                        {model2.bodyText || 'சுற்றறிக்கை விவரங்கள்...'}
                      </div>
                    </div>
                  )}

                  {activeModel === 'MODEL_3' && (
                    <div>
                      <div style={{ textAlign: 'right', fontSize: '0.78rem', fontWeight: '800', marginBottom: '8px' }}>
                        {model3.dispatchMode}
                      </div>
                      <div style={{ textAlign: 'center', fontWeight: '800', textDecoration: 'underline', marginBottom: '12px' }}>
                        {model3.headingTitle}
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px', marginBottom: '14px' }}>
                        <div style={{ whiteSpace: 'pre-wrap' }}><strong>அனுப்புநர்:</strong>{'\n'}{model3.fromAddress}</div>
                        <div style={{ whiteSpace: 'pre-wrap' }}><strong>பெறுநர்:</strong>{'\n'}{model3.toAddress || '................'}</div>
                      </div>
                      <div style={{ textAlign: 'center', fontWeight: '800', marginBottom: '12px' }}>
                        ந.க.எண். {model3.refNo || '................'} &nbsp;&nbsp;&nbsp; நாள் : {formatDateDotDmy(model3.letterDate)}
                      </div>
                      <div style={{ marginBottom: '8px' }}><strong>பொருள் :</strong> {model3.subjectSummary || '................'}</div>
                      <div style={{ whiteSpace: 'pre-wrap', textAlign: 'justify', lineHeight: 1.35, marginTop: '10px' }}>
                        {model3.bodyText || 'நினைவூட்டல் விவரங்கள்...'}
                      </div>
                    </div>
                  )}

                  {/* Footer: Right-side Permanent Authority Block (NO Signature, NO Signature Image, NO "இப்படிக்கு") + Left-side Copy To */}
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

                    {/* 9. Copy To (Bottom Left) */}
                    <div>
                      <div style={{ fontWeight: '800', marginBottom: '2px' }}>நகல்:</div>
                      <div style={{ paddingLeft: '14px' }}>
                        {(activeModel === 'MODEL_1'
                          ? model1.copyToList
                          : activeModel === 'MODEL_2'
                          ? model2.copyToList
                          : model3.copyToList
                        )
                          .filter((c) => String(c || '').trim())
                          .map((cp, idx) => (
                            <div key={idx}>
                              {idx + 1}. {cp}
                            </div>
                          ))}
                      </div>
                    </div>
                  </div>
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

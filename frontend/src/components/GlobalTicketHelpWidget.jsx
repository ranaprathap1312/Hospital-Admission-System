import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  LifeBuoy,
  X,
  Upload,
  Send,
  CheckCircle2,
  AlertCircle,
  Clock,
  Image as ImageIcon,
  Trash2,
  Eye,
  ShieldCheck,
  RefreshCw,
  Mic,
  MicOff,
} from 'lucide-react';
import { captureTicketContext } from '../utils/ticketContextDetector';

const TICKETS_API_URL = '/api/help-tickets';

export const STATUS_COLORS = {
  Pending: { bg: '#fef3c7', text: '#92400e', border: '#fcd34d' },
  'Under Review': { bg: '#dbeafe', text: '#1e40af', border: '#93c5fd' },
  Approved: { bg: '#e0e7ff', text: '#3730a3', border: '#a5b4fc' },
  'In Progress': { bg: '#f3e8ff', text: '#6b21a8', border: '#d8b4fe' },
  Completed: { bg: '#dcfce7', text: '#166534', border: '#86efac' },
  Rejected: { bg: '#fee2e2', text: '#991b1b', border: '#fca5a5' },
};

function compressImageFile(file, maxDim = 1280, quality = 0.78) {
  return new Promise((resolve, reject) => {
    if (!file) return resolve(null);
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const img = new window.Image();
      img.onerror = () => resolve({ name: file.name, data: String(reader.result || '') });
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL('image/jpeg', quality);
        resolve({ name: file.name, data: compressed });
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

const GlobalTicketHelpWidget = () => {
  const location = useLocation();
  const navigate = useNavigate();

  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState('submit'); // 'submit' | 'track'
  const [contextInfo, setContextInfo] = useState(() =>
    captureTicketContext(location.pathname, location.search)
  );

  // Form state
  const [correctionRequest, setCorrectionRequest] = useState('');
  const [image1, setImage1] = useState(null); // { name, data }
  const [image2, setImage2] = useState(null); // { name, data }
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submitSuccess, setSubmitSuccess] = useState(null);
  const [isListening, setIsListening] = useState(false);
  const [micLang, setMicLang] = useState('en-IN'); // 'en-IN' | 'ta-IN'
  const recognitionRef = useRef(null);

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
    setIsListening(false);
  }, []);

  useEffect(() => {
    if (!isOpen) stopVoiceInput();
  }, [isOpen, stopVoiceInput]);

  useEffect(() => () => stopVoiceInput(), [stopVoiceInput]);

  const toggleVoiceInput = () => {
    if (isListening) {
      stopVoiceInput();
      return;
    }
    const SpeechRecognition =
      typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
    if (!SpeechRecognition) {
      setSubmitError('Voice input is not supported in this browser. Please use Chrome or Edge.');
      return;
    }
    try {
      const recognition = new SpeechRecognition();
      recognition.lang = micLang;
      recognition.continuous = true;
      recognition.interimResults = false;
      recognition.onresult = (event) => {
        let spoken = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          if (event.results[i].isFinal) {
            spoken += `${event.results[i][0].transcript} `;
          }
        }
        const cleanSpoken = spoken.trim();
        if (cleanSpoken) {
          setCorrectionRequest((prev) => {
            const combined = prev ? `${prev.trimEnd()} ${cleanSpoken}` : cleanSpoken;
            return combined.slice(0, 500);
          });
        }
      };
      recognition.onerror = (ev) => {
        if (ev.error === 'not-allowed') {
          setSubmitError('Microphone permission denied. Please allow microphone access in your browser.');
        }
        stopVoiceInput();
      };
      recognition.onend = () => {
        setIsListening(false);
        recognitionRef.current = null;
      };
      recognitionRef.current = recognition;
      setSubmitError('');
      recognition.start();
      setIsListening(true);
    } catch (err) {
      setSubmitError(err.message || 'Could not start microphone.');
      stopVoiceInput();
    }
  };

  // Tracking state
  const [tickets, setTickets] = useState([]);
  const [loadingTickets, setLoadingTickets] = useState(false);
  const [filterScope, setFilterScope] = useState('dashboard'); // 'dashboard' | 'all'
  const [selectedTicketDetail, setSelectedTicketDetail] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const refreshContext = useCallback(() => {
    setContextInfo(captureTicketContext(location.pathname, location.search));
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (isOpen) {
      refreshContext();
    }
  }, [isOpen, refreshContext]);

  const fetchTickets = useCallback(async () => {
    setLoadingTickets(true);
    try {
      const params = new URLSearchParams();
      if (filterScope === 'dashboard' && contextInfo.dashboardName) {
        params.set('dashboard', contextInfo.dashboardName);
      }
      const res = await fetch(`${TICKETS_API_URL}?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setTickets(Array.isArray(data.tickets) ? data.tickets : []);
      }
    } catch (err) {
      console.error('Failed to fetch help tickets:', err);
    } finally {
      setLoadingTickets(false);
    }
  }, [filterScope, contextInfo.dashboardName]);

  useEffect(() => {
    if (isOpen && activeTab === 'track') {
      fetchTickets();
    }
  }, [isOpen, activeTab, fetchTickets]);

  const handleOpenWidget = () => {
    refreshContext();
    setSubmitError('');
    setIsOpen(true);
  };

  const handleImageSelect = async (slot, file) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setSubmitError('Only image files (PNG, JPG, WebP) are allowed.');
      return;
    }
    try {
      const processed = await compressImageFile(file);
      if (slot === 1) setImage1(processed);
      if (slot === 2) setImage2(processed);
      setSubmitError('');
    } catch (err) {
      setSubmitError(err.message || 'Failed to process image.');
    }
  };

  const handleSubmitTicket = async (e) => {
    e.preventDefault();
    const cleanText = correctionRequest.trim();
    if (!cleanText) {
      setSubmitError('Please describe your correction or requirement (up to 500 characters).');
      return;
    }
    if (cleanText.length > 500) {
      setSubmitError('Maximum 500 characters allowed.');
      return;
    }

    setSubmitting(true);
    setSubmitError('');
    setSubmitSuccess(null);

    try {
      const latestCtx = captureTicketContext(location.pathname, location.search);
      const res = await fetch(TICKETS_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dashboardName: latestCtx.dashboardName,
          subDashboardName: latestCtx.subDashboardName,
          userName: latestCtx.userName,
          departmentSection: latestCtx.departmentSection,
          pageUrl: latestCtx.pageUrl,
          moduleReference: latestCtx.moduleReference,
          correctionRequest: cleanText,
          image1Name: image1?.name || '',
          image1Data: image1?.data || '',
          image2Name: image2?.name || '',
          image2Data: image2?.data || '',
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSubmitError(data.error || 'Failed to submit ticket. Please try again.');
        return;
      }

      setSubmitSuccess(data.ticket || { ticketNo: 'Submitted' });
      setCorrectionRequest('');
      setImage1(null);
      setImage2(null);
    } catch (err) {
      setSubmitError(err.message || 'Network error while submitting ticket.');
    } finally {
      setSubmitting(false);
    }
  };

  const openTicketDetail = async (ticketId) => {
    setLoadingDetail(true);
    try {
      const res = await fetch(`${TICKETS_API_URL}/${ticketId}`);
      if (res.ok) {
        const data = await res.json();
        setSelectedTicketDetail(data);
      }
    } catch (err) {
      console.error('Failed to load ticket detail:', err);
    } finally {
      setLoadingDetail(false);
    }
  };

  return (
    <>
      <style>{`
        aside, [class*="sidebar"] {
          padding-bottom: 64px;
        }
        @media (max-width: 768px) {
          .ghvdm-floating-ticket-btn {
            bottom: 10px !important;
            left: 10px !important;
            padding: 6px 10px !important;
            font-size: 0.76rem !important;
          }
        }
        @media print {
          .ghvdm-floating-ticket-btn,
          .ghvdm-ticket-modal-overlay {
            display: none !important;
          }
        }
      `}</style>

      {/* Permanent Floating Ticket / Help Button on All Dashboards */}
      <button
        type="button"
        className="ghvdm-floating-ticket-btn"
        onClick={handleOpenWidget}
        title="Ticket / Help – Correction & Update Request"
        style={{
          position: 'fixed',
          bottom: '14px',
          left: '14px',
          zIndex: 9990,
          backgroundColor: '#0f172a',
          color: '#ffffff',
          border: '2.5px solid #ef4444',
          borderRadius: '10px',
          padding: '8px 14px',
          fontSize: '0.84rem',
          fontWeight: '800',
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          gap: '7px',
          boxShadow: '0 8px 22px rgba(15, 23, 42, 0.35)',
        }}
      >
        <LifeBuoy size={17} color="#f87171" />
        <span>Ticket / உதவி</span>
      </button>

      {/* Ticket / Help Modal */}
      {isOpen && (
        <div
          className="ghvdm-ticket-modal-overlay"
          onClick={() => setIsOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            zIndex: 10050,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '14px',
              border: '2px solid #1e3a8a',
              maxWidth: '820px',
              width: '100%',
              maxHeight: '92vh',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 24px 55px rgba(15, 23, 42, 0.35)',
              overflow: 'hidden',
              fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
            }}
          >
            {/* Header */}
            <div
              style={{
                background: 'linear-gradient(90deg, #0f2d5c 0%, #1d4ed8 100%)',
                color: '#ffffff',
                padding: '12px 18px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '10px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <LifeBuoy size={20} color="#fde047" />
                <div>
                  <div style={{ fontSize: '1rem', fontWeight: '900' }}>
                    Ticket / Help – Correction &amp; Update Request
                  </div>
                  <div style={{ fontSize: '0.73rem', color: '#dbeafe', fontWeight: '600' }}>
                    Common Auto-Capture System • Government Hospital, Virudhachalam
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    navigate('/ticket-management');
                  }}
                  style={{
                    backgroundColor: '#facc15',
                    color: '#0f172a',
                    border: 'none',
                    borderRadius: '6px',
                    padding: '5px 10px',
                    fontSize: '0.74rem',
                    fontWeight: '800',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                  }}
                >
                  <ShieldCheck size={14} /> Admin Tickets
                </button>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  aria-label="Close"
                  style={{
                    backgroundColor: 'rgba(255,255,255,0.18)',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '6px',
                    width: '30px',
                    height: '30px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                  }}
                >
                  <X size={17} />
                </button>
              </div>
            </div>

            {/* Tabs */}
            <div
              style={{
                display: 'flex',
                gap: '8px',
                padding: '10px 18px',
                backgroundColor: '#f8fafc',
                borderBottom: '1px solid #e2e8f0',
              }}
            >
              <button
                type="button"
                onClick={() => {
                  setActiveTab('submit');
                  setSelectedTicketDetail(null);
                }}
                style={{
                  padding: '6px 14px',
                  borderRadius: '7px',
                  border: activeTab === 'submit' ? '1.5px solid #1d4ed8' : '1px solid #cbd5e1',
                  backgroundColor: activeTab === 'submit' ? '#1d4ed8' : '#ffffff',
                  color: activeTab === 'submit' ? '#ffffff' : '#334155',
                  fontWeight: '800',
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                }}
              >
                + Submit New Ticket
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('track');
                  setSelectedTicketDetail(null);
                }}
                style={{
                  padding: '6px 14px',
                  borderRadius: '7px',
                  border: activeTab === 'track' ? '1.5px solid #1d4ed8' : '1px solid #cbd5e1',
                  backgroundColor: activeTab === 'track' ? '#1d4ed8' : '#ffffff',
                  color: activeTab === 'track' ? '#ffffff' : '#334155',
                  fontWeight: '800',
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                }}
              >
                <Clock size={14} /> Track Ticket Status
              </button>
            </div>

            {/* Body */}
            <div style={{ padding: '16px 18px', overflowY: 'auto', flex: 1 }}>
              {activeTab === 'submit' ? (
                <form onSubmit={handleSubmitTicket} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  {/* Auto-Captured Ticket Metadata */}
                  <div
                    style={{
                      backgroundColor: '#eff6ff',
                      border: '1px solid #bfdbfe',
                      borderRadius: '8px',
                      padding: '10px 12px',
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                      gap: '6px 12px',
                      fontSize: '0.76rem',
                    }}
                  >
                    <div>
                      <strong style={{ color: '#1e3a8a' }}>Dashboard:</strong>{' '}
                      <span style={{ color: '#0f172a', fontWeight: '700' }}>{contextInfo.dashboardName}</span>
                    </div>
                    <div>
                      <strong style={{ color: '#1e3a8a' }}>Sub-Dashboard:</strong>{' '}
                      <span style={{ color: '#0f172a', fontWeight: '700' }}>{contextInfo.subDashboardName || '—'}</span>
                    </div>
                    <div>
                      <strong style={{ color: '#1e3a8a' }}>User / Assistant:</strong>{' '}
                      <span style={{ color: '#0f172a', fontWeight: '700' }}>{contextInfo.userName}</span>
                    </div>
                    <div>
                      <strong style={{ color: '#1e3a8a' }}>Department / Section:</strong>{' '}
                      <span style={{ color: '#0f172a', fontWeight: '700' }}>{contextInfo.departmentSection}</span>
                    </div>
                    <div>
                      <strong style={{ color: '#1e3a8a' }}>Date &amp; Time:</strong>{' '}
                      <span style={{ color: '#0f172a', fontWeight: '700' }}>{contextInfo.capturedAt}</span>
                    </div>
                    <div>
                      <strong style={{ color: '#1e3a8a' }}>Page URL:</strong>{' '}
                      <span style={{ color: '#0f172a', fontFamily: 'monospace' }}>{contextInfo.pageUrl}</span>
                    </div>
                  </div>

                  {submitError && (
                    <div
                      style={{
                        backgroundColor: '#fef2f2',
                        border: '1px solid #fca5a5',
                        color: '#991b1b',
                        borderRadius: '8px',
                        padding: '8px 12px',
                        fontSize: '0.82rem',
                        fontWeight: '700',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '7px',
                      }}
                    >
                      <AlertCircle size={16} />
                      <span>{submitError}</span>
                    </div>
                  )}

                  {submitSuccess && (
                    <div
                      style={{
                        backgroundColor: '#dcfce7',
                        border: '1px solid #86efac',
                        color: '#166534',
                        borderRadius: '8px',
                        padding: '10px 12px',
                        fontSize: '0.83rem',
                        fontWeight: '700',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                        flexWrap: 'wrap',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                        <CheckCircle2 size={17} />
                        <span>
                          Ticket <strong>{submitSuccess.ticketNo}</strong> submitted! Status: <strong>{submitSuccess.status || 'Pending'}</strong>.
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('track')}
                        style={{
                          backgroundColor: '#166534',
                          color: '#ffffff',
                          border: 'none',
                          borderRadius: '5px',
                          padding: '4px 10px',
                          fontSize: '0.75rem',
                          fontWeight: '800',
                          cursor: 'pointer',
                        }}
                      >
                        View Status →
                      </button>
                    </div>
                  )}

                  {/* Correction Request Box + 2 Image Upload Boxes (matching red-box design) */}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'minmax(260px, 1.35fr) minmax(140px, 0.65fr) minmax(140px, 0.65fr)',
                      gap: '10px',
                      alignItems: 'stretch',
                    }}
                  >
                    <div style={{ display: 'flex', flexDirection: 'column' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px', gap: '6px' }}>
                        <label style={{ fontSize: '0.8rem', fontWeight: '800', color: '#b91c1c' }}>
                          தங்களின் எதிர்பார்ப்பு / கோரிக்கை (Max 500 letters)
                        </label>
                        <button
                          type="button"
                          onClick={() => setMicLang((l) => (l === 'en-IN' ? 'ta-IN' : 'en-IN'))}
                          title="Switch Voice Language (English / Tamil)"
                          style={{
                            backgroundColor: '#eff6ff',
                            color: '#1d4ed8',
                            border: '1px solid #93c5fd',
                            borderRadius: '5px',
                            padding: '2px 7px',
                            fontSize: '0.68rem',
                            fontWeight: '800',
                            cursor: 'pointer',
                          }}
                        >
                          🎤 {micLang === 'en-IN' ? 'EN' : 'தமிழ்'}
                        </button>
                      </div>
                      <div style={{ position: 'relative', flex: 1, display: 'flex', flexDirection: 'column' }}>
                        <textarea
                          rows={5}
                          maxLength={500}
                          value={correctionRequest}
                          onChange={(e) => setCorrectionRequest(e.target.value)}
                          placeholder="Describe your correction or requirement (maximum 500 characters)..."
                          style={{
                            width: '100%',
                            flex: 1,
                            padding: '8px 46px 8px 10px',
                            borderRadius: '8px',
                            border: '2px solid #dc2626',
                            fontSize: '0.85rem',
                            lineHeight: '1.45',
                            resize: 'vertical',
                            boxSizing: 'border-box',
                            fontFamily: 'inherit',
                          }}
                        />
                        <button
                          type="button"
                          onClick={toggleVoiceInput}
                          title={isListening ? 'Stop Voice Recording' : `Speak in ${micLang === 'en-IN' ? 'English' : 'Tamil'} (Voice to Text)`}
                          aria-label={isListening ? 'Stop Mic' : 'Start Mic'}
                          style={{
                            position: 'absolute',
                            bottom: '8px',
                            right: '8px',
                            width: '34px',
                            height: '34px',
                            borderRadius: '50%',
                            border: isListening ? '2px solid #ffffff' : '1.5px solid #dc2626',
                            backgroundColor: isListening ? '#dc2626' : '#fff1f2',
                            color: isListening ? '#ffffff' : '#0f172a',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                            boxShadow: isListening ? '0 0 0 4px rgba(220, 38, 38, 0.25)' : '0 1px 4px rgba(0,0,0,0.12)',
                          }}
                        >
                          {isListening ? <MicOff size={17} /> : <Mic size={17} />}
                        </button>
                      </div>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          fontSize: '0.72rem',
                          fontWeight: '700',
                          color: correctionRequest.length >= 480 ? '#dc2626' : '#64748b',
                          marginTop: '3px',
                        }}
                      >
                        <span style={{ color: isListening ? '#dc2626' : '#64748b' }}>
                          {isListening ? `● Listening (${micLang === 'en-IN' ? 'English' : 'தமிழ்'})...` : 'Click 🎤 mic to speak'}
                        </span>
                        <span>{correctionRequest.length} / 500</span>
                      </div>
                    </div>

                    {/* Add Image-1 */}
                    <div
                      style={{
                        border: '2px dashed #dc2626',
                        borderRadius: '8px',
                        padding: '8px',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        textAlign: 'center',
                        backgroundColor: '#fff5f5',
                        minHeight: '132px',
                        position: 'relative',
                      }}
                    >
                      {image1 ? (
                        <>
                          <img
                            src={image1.data}
                            alt="Screenshot 1"
                            style={{ maxWidth: '100%', maxHeight: '95px', borderRadius: '5px', objectFit: 'contain' }}
                          />
                          <div style={{ fontSize: '0.68rem', color: '#334155', marginTop: '4px', wordBreak: 'break-all' }}>
                            {image1.name}
                          </div>
                          <button
                            type="button"
                            onClick={() => setImage1(null)}
                            style={{
                              position: 'absolute',
                              top: '4px',
                              right: '4px',
                              backgroundColor: '#dc2626',
                              color: '#ffffff',
                              border: 'none',
                              borderRadius: '4px',
                              padding: '2px 5px',
                              cursor: 'pointer',
                            }}
                          >
                            <Trash2 size={12} />
                          </button>
                        </>
                      ) : (
                        <label style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px', width: '100%' }}>
                          <Upload size={20} color="#dc2626" />
                          <span style={{ fontSize: '0.82rem', fontWeight: '800', color: '#b91c1c' }}>Add Image-1</span>
                          <span style={{ fontSize: '0.7rem', color: '#64748b' }}>Upload screenshot</span>
                          <input
                            type="file"
                            accept="image/*"
                            style={{ display: 'none' }}
                            onChange={(e) => handleImageSelect(1, e.target.files?.[0])}
                          />
                        </label>
                      )}
                    </div>

                    {/* Add Image-2 */}
                    <div
                      style={{
                        border: '2px dashed #dc2626',
                        borderRadius: '8px',
                        padding: '8px',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        textAlign: 'center',
                        backgroundColor: '#fff5f5',
                        minHeight: '132px',
                        position: 'relative',
                      }}
                    >
                      {image2 ? (
                        <>
                          <img
                            src={image2.data}
                            alt="Reference 2"
                            style={{ maxWidth: '100%', maxHeight: '95px', borderRadius: '5px', objectFit: 'contain' }}
                          />
                          <div style={{ fontSize: '0.68rem', color: '#334155', marginTop: '4px', wordBreak: 'break-all' }}>
                            {image2.name}
                          </div>
                          <button
                            type="button"
                            onClick={() => setImage2(null)}
                            style={{
                              position: 'absolute',
                              top: '4px',
                              right: '4px',
                              backgroundColor: '#dc2626',
                              color: '#ffffff',
                              border: 'none',
                              borderRadius: '4px',
                              padding: '2px 5px',
                              cursor: 'pointer',
                            }}
                          >
                            <Trash2 size={12} />
                          </button>
                        </>
                      ) : (
                        <label style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px', width: '100%' }}>
                          <ImageIcon size={20} color="#dc2626" />
                          <span style={{ fontSize: '0.82rem', fontWeight: '800', color: '#b91c1c' }}>Add Image-2</span>
                          <span style={{ fontSize: '0.7rem', color: '#64748b' }}>Upload reference image</span>
                          <input
                            type="file"
                            accept="image/*"
                            style={{ display: 'none' }}
                            onChange={(e) => handleImageSelect(2, e.target.files?.[0])}
                          />
                        </label>
                      )}
                    </div>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', paddingTop: '4px' }}>
                    <span style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: '600' }}>
                      Note: Live dashboards are updated only after Admin review, approval, and testing.
                    </span>
                    <button
                      type="submit"
                      disabled={submitting}
                      style={{
                        backgroundColor: '#16a34a',
                        color: '#ffffff',
                        border: 'none',
                        borderRadius: '8px',
                        padding: '9px 20px',
                        fontSize: '0.86rem',
                        fontWeight: '800',
                        cursor: submitting ? 'wait' : 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '7px',
                      }}
                    >
                      <Send size={15} />
                      <span>{submitting ? 'Submitting...' : 'Submit Ticket'}</span>
                    </button>
                  </div>
                </form>
              ) : selectedTicketDetail ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <button
                    type="button"
                    onClick={() => setSelectedTicketDetail(null)}
                    style={{
                      alignSelf: 'flex-start',
                      backgroundColor: '#f1f5f9',
                      border: '1px solid #cbd5e1',
                      borderRadius: '6px',
                      padding: '5px 12px',
                      fontSize: '0.78rem',
                      fontWeight: '700',
                      cursor: 'pointer',
                    }}
                  >
                    ← Back to Ticket List
                  </button>

                  {(() => {
                    const t = selectedTicketDetail.ticket;
                    const logs = selectedTicketDetail.auditLogs || [];
                    const sc = STATUS_COLORS[t.status] || STATUS_COLORS.Pending;
                    return (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                          <div style={{ fontWeight: '900', fontSize: '1rem', color: '#0f2d5c' }}>
                            {t.ticketNo} — {t.dashboardName}
                          </div>
                          <span
                            style={{
                              backgroundColor: sc.bg,
                              color: sc.text,
                              border: `1px solid ${sc.border}`,
                              padding: '3px 10px',
                              borderRadius: '999px',
                              fontSize: '0.78rem',
                              fontWeight: '800',
                            }}
                          >
                            {t.status}
                          </span>
                        </div>

                        <div style={{ backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '10px', fontSize: '0.82rem' }}>
                          <div><strong>Sub-Dashboard:</strong> {t.subDashboardName || '—'}</div>
                          <div><strong>User:</strong> {t.userName} • <strong>Section:</strong> {t.departmentSection || '—'}</div>
                          <div><strong>URL:</strong> <code>{t.pageUrl}</code></div>
                          <div style={{ marginTop: '6px' }}><strong>Request:</strong> {t.correctionRequest}</div>
                          {t.adminRemarks && (
                            <div style={{ marginTop: '6px', color: '#1e3a8a' }}>
                              <strong>Admin Remarks:</strong> {t.adminRemarks}
                            </div>
                          )}
                          {t.implementedVersion && (
                            <div style={{ marginTop: '4px', color: '#166534' }}>
                              <strong>Implemented Version:</strong> {t.implementedVersion}
                            </div>
                          )}
                        </div>

                        {(t.image1Data || t.image2Data) && (
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px' }}>
                            {t.image1Data && (
                              <div style={{ border: '1px solid #cbd5e1', borderRadius: '8px', padding: '8px' }}>
                                <div style={{ fontSize: '0.74rem', fontWeight: '700', marginBottom: '4px' }}>Image-1 ({t.image1Name || 'Screenshot'})</div>
                                <img src={t.image1Data} alt="Image 1" style={{ width: '100%', maxHeight: '220px', objectFit: 'contain' }} />
                              </div>
                            )}
                            {t.image2Data && (
                              <div style={{ border: '1px solid #cbd5e1', borderRadius: '8px', padding: '8px' }}>
                                <div style={{ fontSize: '0.74rem', fontWeight: '700', marginBottom: '4px' }}>Image-2 ({t.image2Name || 'Reference'})</div>
                                <img src={t.image2Data} alt="Image 2" style={{ width: '100%', maxHeight: '220px', objectFit: 'contain' }} />
                              </div>
                            )}
                          </div>
                        )}

                        <div>
                          <div style={{ fontWeight: '800', fontSize: '0.82rem', color: '#0f2d5c', marginBottom: '6px' }}>
                            Audit Trail &amp; History
                          </div>
                          <div style={{ border: '1px solid #e2e8f0', borderRadius: '8px', overflow: 'hidden' }}>
                            {logs.map((l) => (
                              <div
                                key={l.id}
                                style={{
                                  padding: '7px 10px',
                                  borderBottom: '1px solid #f1f5f9',
                                  fontSize: '0.76rem',
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  gap: '8px',
                                  flexWrap: 'wrap',
                                }}
                              >
                                <div>
                                  <strong>{l.newStatus || l.action}</strong> — {l.remarks} <em>({l.changedBy})</em>
                                </div>
                                <div style={{ color: '#64748b' }}>
                                  {l.createdAt ? new Date(l.createdAt).toLocaleString('en-IN') : ''}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <button
                        type="button"
                        onClick={() => setFilterScope('dashboard')}
                        style={{
                          padding: '5px 10px',
                          borderRadius: '6px',
                          border: '1px solid #cbd5e1',
                          backgroundColor: filterScope === 'dashboard' ? '#eff6ff' : '#ffffff',
                          fontWeight: '700',
                          fontSize: '0.76rem',
                          cursor: 'pointer',
                        }}
                      >
                        This Dashboard ({contextInfo.dashboardName})
                      </button>
                      <button
                        type="button"
                        onClick={() => setFilterScope('all')}
                        style={{
                          padding: '5px 10px',
                          borderRadius: '6px',
                          border: '1px solid #cbd5e1',
                          backgroundColor: filterScope === 'all' ? '#eff6ff' : '#ffffff',
                          fontWeight: '700',
                          fontSize: '0.76rem',
                          cursor: 'pointer',
                        }}
                      >
                        All Dashboards
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={fetchTickets}
                      style={{
                        padding: '5px 10px',
                        borderRadius: '6px',
                        border: '1px solid #cbd5e1',
                        backgroundColor: '#ffffff',
                        fontWeight: '700',
                        fontSize: '0.76rem',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                      }}
                    >
                      <RefreshCw size={13} /> Refresh
                    </button>
                  </div>

                  {loadingTickets || loadingDetail ? (
                    <div style={{ padding: '2rem', textAlign: 'center', color: '#64748b', fontWeight: '700' }}>
                      Loading tickets...
                    </div>
                  ) : tickets.length === 0 ? (
                    <div style={{ padding: '2rem', textAlign: 'center', color: '#64748b', fontWeight: '600' }}>
                      No tickets submitted yet for this view.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      {tickets.map((t) => {
                        const sc = STATUS_COLORS[t.status] || STATUS_COLORS.Pending;
                        return (
                          <div
                            key={t.id}
                            style={{
                              border: '1px solid #cbd5e1',
                              borderRadius: '8px',
                              padding: '10px 12px',
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: '10px',
                              flexWrap: 'wrap',
                              backgroundColor: '#ffffff',
                            }}
                          >
                            <div style={{ flex: 1, minWidth: '220px' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                <strong style={{ fontFamily: 'monospace', color: '#0f2d5c' }}>{t.ticketNo}</strong>
                                <span style={{ fontSize: '0.76rem', fontWeight: '700', color: '#1d4ed8' }}>
                                  {t.dashboardName}
                                </span>
                                <span
                                  style={{
                                    backgroundColor: sc.bg,
                                    color: sc.text,
                                    border: `1px solid ${sc.border}`,
                                    padding: '2px 8px',
                                    borderRadius: '999px',
                                    fontSize: '0.72rem',
                                    fontWeight: '800',
                                  }}
                                >
                                  {t.status}
                                </span>
                              </div>
                              <div style={{ fontSize: '0.8rem', color: '#1e293b', marginTop: '4px' }}>
                                {t.correctionRequest}
                              </div>
                              <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '3px' }}>
                                By {t.userName} • {t.createdAt ? new Date(t.createdAt).toLocaleString('en-IN') : ''}
                                {t.implementedVersion ? ` • Version: ${t.implementedVersion}` : ''}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => openTicketDetail(t.id)}
                              style={{
                                backgroundColor: '#1d4ed8',
                                color: '#ffffff',
                                border: 'none',
                                borderRadius: '6px',
                                padding: '6px 12px',
                                fontSize: '0.76rem',
                                fontWeight: '800',
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                              }}
                            >
                              <Eye size={13} /> Details
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default GlobalTicketHelpWidget;

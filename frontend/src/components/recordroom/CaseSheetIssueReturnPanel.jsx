import React, { useState, useEffect, useRef } from 'react';
import {
  Search, User, Calendar, Box, Archive, Layers, Lock,
  ArrowRightCircle, RotateCcw, History, CheckCircle2, X,
  Edit3, Trash2, Save, Eye, Clock, Building2, RefreshCw, AlertTriangle
} from 'lucide-react';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'https://api.ghvdm.org';

const HOSPITAL_DEPARTMENTS = [
  'Orthopaedics',
  'General Medicine',
  'General Surgery',
  'Obstetrics & Gynaecology',
  'Paediatrics',
  'Ophthalmology',
  'ENT',
  'Dental',
  'Casualty / Emergency',
  'ICU / Critical Care',
  'CMCHIS / Insurance',
  'Medical Records / Office',
  'Administration / Superintendent',
  'Court / Legal (MLC)'
];

const formatDateDMY = (val) => {
  if (!val) return '—';
  const s = String(val).trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : s;
};

const formatDateTimeDisplay = (val) => {
  if (!val) return '—';
  const s = String(val).trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return s;
  const hour24 = parseInt(m[4], 10);
  const ampm = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${m[3]}-${m[2]}-${m[1]} ${String(hour12).padStart(2, '0')}:${m[5]} ${ampm}`;
};

const getNowIstDisplay = () => {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true
    }).format(new Date());
  } catch {
    return new Date().toLocaleString();
  }
};

const readOnlyInputStyle = {
  width: '100%',
  padding: '0.5rem 0.7rem',
  borderRadius: '7px',
  border: '1.5px solid #cbd5e1',
  backgroundColor: '#f1f5f9',
  color: '#0f172a',
  fontWeight: 800,
  fontSize: '0.88rem',
  boxSizing: 'border-box',
  cursor: 'not-allowed',
  userSelect: 'text'
};

const CaseSheetIssueReturnPanel = ({ onClose }) => {
  const [searchType, setSearchType] = useState('ip'); // 'ip' | 'name' | 'dischargeNo' | 'boxNo' | 'all'
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState([]);
  const [searchExecuted, setSearchExecuted] = useState(false);

  const [selectedPatient, setSelectedPatient] = useState(null);
  const [historyList, setHistoryList] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  // Modals
  const [issueModalOpen, setIssueModalOpen] = useState(false);
  const [issueToName, setIssueToName] = useState('');
  const [issueDeptWard, setIssueDeptWard] = useState('');
  const [issueRemarks, setIssueRemarks] = useState('');
  const [issueSubmitting, setIssueSubmitting] = useState(false);

  const [returnModalOpen, setReturnModalOpen] = useState(false);
  const [returnedFromName, setReturnedFromName] = useState('');
  const [returnRemarks, setReturnRemarks] = useState('');
  const [returnSubmitting, setReturnSubmitting] = useState(false);

  const [viewTxModal, setViewTxModal] = useState(null);
  const [liveClock, setLiveClock] = useState(getNowIstDisplay());
  const [errorMsg, setErrorMsg] = useState('');
  const [toastMsg, setToastMsg] = useState('');

  const historySectionRef = useRef(null);
  const searchInputRef = useRef(null);

  const showToast = (msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 3500);
  };

  // Live clock for auto date/time display inside Issue/Return modals
  useEffect(() => {
    if (!issueModalOpen && !returnModalOpen) return;
    setLiveClock(getNowIstDisplay());
    const id = setInterval(() => setLiveClock(getNowIstDisplay()), 1000);
    return () => clearInterval(id);
  }, [issueModalOpen, returnModalOpen]);

  const fetchHistory = async (ipNumber = '') => {
    setLoadingHistory(true);
    try {
      const qs = ipNumber ? `?ipNumber=${encodeURIComponent(ipNumber)}` : '';
      const res = await fetch(`${API_BASE_URL}/api/record-room/case-sheet-issue/history${qs}`);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          setHistoryList(data);
        }
      }
    } catch {
      // ignore network error
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    fetchHistory('');
  }, []);

  const handlePatientSearch = async (e) => {
    if (e) e.preventDefault();
    const q = searchQuery.trim();
    if (!q) {
      setErrorMsg('தயவுசெய்து தேடுவதற்கு IP Number / Patient Name / Box No. உள்ளிடவும்.');
      return;
    }
    setErrorMsg('');
    setSearching(true);
    setSearchExecuted(true);
    try {
      const res = await fetch(
        `${API_BASE_URL}/api/record-room/case-sheet-issue/search?searchType=${encodeURIComponent(searchType)}&query=${encodeURIComponent(q)}`
      );
      if (res.ok) {
        const data = await res.json();
        const list = Array.isArray(data) ? data : [];
        setSearchResults(list);
        if (list.length === 1) {
          handleSelectPatient(list[0]);
        }
      } else {
        setSearchResults([]);
        setErrorMsg('Patient Search failed. Please try again.');
      }
    } catch {
      setSearchResults([]);
      setErrorMsg('Server connection error during Patient Search.');
    } finally {
      setSearching(false);
    }
  };

  const handleSelectPatient = (patient) => {
    setSelectedPatient(patient);
    setErrorMsg('');
    if (patient?.ipNumber) {
      fetchHistory(patient.ipNumber);
    }
  };

  const handleClearSelection = () => {
    setSelectedPatient(null);
    setSearchQuery('');
    setSearchResults([]);
    setSearchExecuted(false);
    setErrorMsg('');
    fetchHistory('');
    setTimeout(() => {
      if (searchInputRef.current) searchInputRef.current.focus();
    }, 40);
  };

  const refreshSelectedPatient = async (ipNumber) => {
    if (!ipNumber) return;
    try {
      const res = await fetch(
        `${API_BASE_URL}/api/record-room/case-sheet-issue/search?searchType=ip&query=${encodeURIComponent(ipNumber)}`
      );
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          const exact = data.find((r) => String(r.ipNumber || '').toLowerCase() === String(ipNumber).toLowerCase()) || data[0];
          if (exact) {
            setSelectedPatient(exact);
            setSearchResults((prev) =>
              prev.map((item) => (String(item.ipNumber || '').toLowerCase() === String(ipNumber).toLowerCase() ? exact : item))
            );
          }
        }
      }
    } catch {}
    fetchHistory(ipNumber);
  };

  const openTemporaryIssueModal = () => {
    if (!selectedPatient) return;
    if (selectedPatient.recordStatus === 'Issued (Temporary)') {
      setErrorMsg('இந்தப் பதிவேடு ஏற்கனவே Temporary Issue நிலையில் உள்ளது.');
      return;
    }
    setIssueToName('');
    setIssueDeptWard(selectedPatient.ward || '');
    setIssueRemarks('');
    setErrorMsg('');
    setIssueModalOpen(true);
  };

  const handleConfirmTemporaryIssue = async (e) => {
    e.preventDefault();
    if (!selectedPatient || issueSubmitting) return;
    if (!issueToName.trim() || !issueDeptWard.trim()) {
      setErrorMsg('பெற்றுச் செல்லும் நபரின் பெயர் மற்றும் துறை / வார்டு விவரம் கட்டாயம்.');
      return;
    }

    setIssueSubmitting(true);
    setErrorMsg('');
    try {
      const res = await fetch(`${API_BASE_URL}/api/record-room/case-sheet-issue/temporary-issue`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ipNumber: selectedPatient.ipNumber,
          patientName: selectedPatient.patientName,
          ageGender: selectedPatient.ageGender,
          ward: selectedPatient.ward,
          admissionDate: selectedPatient.admissionDate,
          dischargeDate: selectedPatient.dischargeDate,
          dischargeNumber: selectedPatient.dischargeNumber,
          dischargeType: selectedPatient.dischargeType,
          boxNumber: selectedPatient.boxNumber,
          cupboardNumber: selectedPatient.cupboardNumber,
          layerNumber: selectedPatient.layerNumber,
          issuedToName: issueToName.trim(),
          departmentWard: issueDeptWard.trim(),
          remarks: issueRemarks.trim()
        })
      });

      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(body.error || 'Temporary Issue பதிவு செய்ய முடியவில்லை.');
        setIssueSubmitting(false);
        return;
      }

      setIssueModalOpen(false);
      showToast(`✓ Temporary Issue saved — ${selectedPatient.ipNumber} → ${issueToName.trim()} (Issued (Temporary))`);
      await refreshSelectedPatient(selectedPatient.ipNumber);
    } catch {
      setErrorMsg('Server error while saving Temporary Issue.');
    } finally {
      setIssueSubmitting(false);
    }
  };

  const openReturnReceivedModal = () => {
    if (!selectedPatient || selectedPatient.recordStatus !== 'Issued (Temporary)') return;
    setReturnedFromName(selectedPatient.activeIssue?.issuedToName || '');
    setReturnRemarks('');
    setErrorMsg('');
    setReturnModalOpen(true);
  };

  const handleConfirmReturnReceived = async (e) => {
    e.preventDefault();
    if (!selectedPatient || returnSubmitting) return;
    if (!returnedFromName.trim()) {
      setErrorMsg('யாரிடமிருந்து திரும்பப் பெறப்பட்டது என்ற பெயர் கட்டாயம்.');
      return;
    }

    setReturnSubmitting(true);
    setErrorMsg('');
    try {
      const res = await fetch(`${API_BASE_URL}/api/record-room/case-sheet-issue/return-received`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ipNumber: selectedPatient.ipNumber,
          returnedFromName: returnedFromName.trim(),
          remarks: returnRemarks.trim()
        })
      });

      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(body.error || 'Return Received பதிவு செய்ய முடியவில்லை.');
        setReturnSubmitting(false);
        return;
      }

      setReturnModalOpen(false);
      showToast(`✓ Return Received saved — ${selectedPatient.ipNumber} → Status: Returned (In Stock)`);
      await refreshSelectedPatient(selectedPatient.ipNumber);
    } catch {
      setErrorMsg('Server error while saving Return Received.');
    } finally {
      setReturnSubmitting(false);
    }
  };

  const handleScrollToHistory = () => {
    if (selectedPatient?.ipNumber) {
      fetchHistory(selectedPatient.ipNumber);
    } else {
      fetchHistory('');
    }
    if (historySectionRef.current) {
      historySectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const isIssued = selectedPatient?.recordStatus === 'Issued (Temporary)';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {toastMsg && (
        <div style={{ position: 'fixed', top: '18px', right: '22px', zIndex: 10099, backgroundColor: '#15803d', color: '#ffffff', padding: '10px 16px', borderRadius: '8px', fontWeight: 800, fontSize: '0.88rem', boxShadow: '0 8px 24px rgba(0,0,0,0.28)', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <CheckCircle2 size={18} /> {toastMsg}
        </div>
      )}

      {/* MAIN CONTAINER CARD */}
      <div style={{ backgroundColor: '#ffffff', borderRadius: '12px', border: '1.5px solid #93c5fd', overflow: 'hidden', boxShadow: '0 8px 24px rgba(15, 45, 92, 0.14)' }}>
        {/* Header */}
        <div style={{ background: 'linear-gradient(90deg, #0f3b7a 0%, #1d4ed8 100%)', color: '#ffffff', padding: '0.85rem 1.25rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '1.05rem', fontWeight: 900 }}>
            <Search size={20} />
            <span>Patient Search – Case Sheet Temporary Issue / Return / History (Read-Only Patient Details)</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ backgroundColor: 'rgba(255,255,255,0.18)', padding: '3px 10px', borderRadius: '999px', fontSize: '0.76rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
              <Lock size={12} /> Admission Details: Read-Only
            </span>
          </div>
        </div>

        <div style={{ padding: '1.1rem 1.25rem', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {/* PATIENT SEARCH BOX */}
          <form
            onSubmit={handlePatientSearch}
            style={{ backgroundColor: '#f5f3ff', border: '2px solid #8b5cf6', borderRadius: '10px', padding: '0.9rem 1rem', display: 'flex', flexDirection: 'column', gap: '10px' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 900, fontSize: '0.95rem', color: '#4c1d95' }}>
                <Search size={18} color="#6d28d9" />
                <span>Patient Search — Search by IP Number / Patient Name / Discharge No. / Box No.</span>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', fontSize: '0.82rem', fontWeight: 800, color: '#3b0764' }}>
                {[
                  { id: 'ip', label: 'IP Number' },
                  { id: 'name', label: 'Patient Name' },
                  { id: 'dischargeNo', label: 'Discharge No.' },
                  { id: 'boxNo', label: 'Box No.' },
                  { id: 'all', label: 'All' }
                ].map((opt) => (
                  <label key={opt.id} style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', cursor: 'pointer' }}>
                    <input
                      type="radio"
                      name="rr_patient_search_type"
                      checked={searchType === opt.id}
                      onChange={() => setSearchType(opt.id)}
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Enter IP Number (e.g. 2026-23318), Patient Name, Discharge No., or Box No...."
                style={{ flex: 1, minWidth: '240px', padding: '0.55rem 0.85rem', borderRadius: '8px', border: '1.5px solid #7c3aed', fontSize: '0.94rem', fontWeight: 800, color: '#0f172a', backgroundColor: '#ffffff' }}
              />
              <button
                type="submit"
                disabled={searching}
                style={{ background: 'linear-gradient(90deg, #6d28d9 0%, #4f46e5 100%)', color: '#ffffff', border: 'none', borderRadius: '8px', padding: '0.55rem 1.35rem', fontWeight: 900, fontSize: '0.9rem', cursor: searching ? 'wait' : 'pointer', display: 'inline-flex', alignItems: 'center', gap: '7px' }}
              >
                <Search size={16} />
                <span>{searching ? 'Searching...' : 'Search'}</span>
              </button>
              <button
                type="button"
                onClick={handleClearSelection}
                style={{ backgroundColor: '#ffffff', color: '#475569', border: '1.5px solid #cbd5e1', borderRadius: '8px', padding: '0.55rem 1.1rem', fontWeight: 800, fontSize: '0.88rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <RotateCcw size={15} />
                <span>Clear</span>
              </button>
            </div>

            {/* Multiple search results selector */}
            {searchExecuted && searchResults.length > 0 && (
              <div style={{ marginTop: '4px', maxHeight: '190px', overflowY: 'auto', border: '1px solid #ddd6fe', borderRadius: '8px', backgroundColor: '#ffffff' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem', textAlign: 'left' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#ede9fe', color: '#4c1d95', position: 'sticky', top: 0 }}>
                      <th style={{ padding: '6px 8px' }}>IP Number</th>
                      <th style={{ padding: '6px 8px' }}>Patient Name</th>
                      <th style={{ padding: '6px 8px' }}>Age / Gender</th>
                      <th style={{ padding: '6px 8px' }}>Ward</th>
                      <th style={{ padding: '6px 8px' }}>Box / Cup / Layer</th>
                      <th style={{ padding: '6px 8px' }}>Status</th>
                      <th style={{ padding: '6px 8px', textAlign: 'center' }}>Select</th>
                    </tr>
                  </thead>
                  <tbody>
                    {searchResults.map((row, idx) => {
                      const isSelected = selectedPatient && String(selectedPatient.ipNumber) === String(row.ipNumber);
                      return (
                        <tr
                          key={`${row.ipNumber}-${idx}`}
                          onClick={() => handleSelectPatient(row)}
                          style={{ cursor: 'pointer', borderBottom: '1px solid #f1f5f9', backgroundColor: isSelected ? '#eff6ff' : idx % 2 === 0 ? '#ffffff' : '#fafafa' }}
                        >
                          <td style={{ padding: '6px 8px', fontWeight: 900, color: '#1d4ed8', fontFamily: 'monospace' }}>{row.ipNumber || '—'}</td>
                          <td style={{ padding: '6px 8px', fontWeight: 800 }}>{row.patientName || '—'}</td>
                          <td style={{ padding: '6px 8px' }}>{row.ageGender || '—'}</td>
                          <td style={{ padding: '6px 8px' }}>{row.ward || '—'}</td>
                          <td style={{ padding: '6px 8px', fontWeight: 800, color: '#166534' }}>
                            Box {row.boxNumber || '—'} • Cup {row.cupboardNumber || '—'} • Layer {row.layerNumber || '—'}
                          </td>
                          <td style={{ padding: '6px 8px' }}>
                            <span style={{
                              padding: '2px 8px',
                              borderRadius: '999px',
                              fontSize: '0.73rem',
                              fontWeight: 800,
                              backgroundColor: row.recordStatus === 'Issued (Temporary)' ? '#fef3c7' : '#dcfce7',
                              color: row.recordStatus === 'Issued (Temporary)' ? '#92400e' : '#166534'
                            }}>
                              {row.recordStatus}
                            </span>
                          </td>
                          <td style={{ padding: '6px 8px', textAlign: 'center' }}>
                            <button
                              type="button"
                              onClick={(ev) => { ev.stopPropagation(); handleSelectPatient(row); }}
                              style={{ backgroundColor: isSelected ? '#1d4ed8' : '#ede9fe', color: isSelected ? '#ffffff' : '#5b21b6', border: 'none', borderRadius: '5px', padding: '3px 10px', fontWeight: 800, fontSize: '0.75rem', cursor: 'pointer' }}
                            >
                              {isSelected ? 'Selected' : 'Select'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {searchExecuted && !searching && searchResults.length === 0 && (
              <div style={{ padding: '0.65rem', backgroundColor: '#ffffff', borderRadius: '7px', border: '1px dashed #c4b5fd', color: '#6b21a8', fontWeight: 700, fontSize: '0.84rem', textAlign: 'center' }}>
                பொருந்தும் நோயாளி விவரம் எதுவும் இல்லை. (No matching patient records found.)
              </div>
            )}
          </form>

          {/* SECTION 1: READ-ONLY PATIENT DETAILS (FROM ADMISSION SOFTWARE) */}
          <div style={{ border: '1.5px solid #bfdbfe', borderRadius: '10px', overflow: 'hidden' }}>
            <div style={{ background: 'linear-gradient(90deg, #1d4ed8 0%, #2563eb 100%)', padding: '0.55rem 0.95rem', fontWeight: 900, fontSize: '0.94rem', color: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
              <span>1. Patient Case Sheet Details (Admission Software — Read Only)</span>
              <span style={{ fontSize: '0.75rem', backgroundColor: 'rgba(255,255,255,0.2)', padding: '2px 9px', borderRadius: '999px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                <Lock size={12} /> Edit / Delete Disabled
              </span>
            </div>

            <div style={{ padding: '0.95rem 1rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '12px', backgroundColor: '#f8fafc' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#0f2d5c', marginBottom: '3px' }}>
                  IP Number (மாற்ற முடியாது)
                </label>
                <input type="text" value={selectedPatient?.ipNumber || ''} readOnly disabled style={{ ...readOnlyInputStyle, fontFamily: 'monospace', color: '#1e3a8a', backgroundColor: '#fef9c3' }} placeholder="—" />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#0f2d5c', marginBottom: '3px' }}>
                  Patient Name
                </label>
                <input type="text" value={selectedPatient?.patientName || ''} readOnly disabled style={readOnlyInputStyle} placeholder="—" />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#0f2d5c', marginBottom: '3px' }}>
                  Age / Gender
                </label>
                <input type="text" value={selectedPatient?.ageGender || ''} readOnly disabled style={readOnlyInputStyle} placeholder="—" />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#0f2d5c', marginBottom: '3px' }}>
                  Ward
                </label>
                <input type="text" value={selectedPatient?.ward || ''} readOnly disabled style={readOnlyInputStyle} placeholder="—" />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#0f2d5c', marginBottom: '3px' }}>
                  Admission Date
                </label>
                <input type="text" value={formatDateDMY(selectedPatient?.admissionDate)} readOnly disabled style={readOnlyInputStyle} />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#0f2d5c', marginBottom: '3px' }}>
                  Discharge Date
                </label>
                <input type="text" value={formatDateDMY(selectedPatient?.dischargeDate)} readOnly disabled style={readOnlyInputStyle} />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#0f2d5c', marginBottom: '3px' }}>
                  Discharge No. / Type
                </label>
                <input
                  type="text"
                  value={selectedPatient ? [selectedPatient.dischargeNumber, selectedPatient.dischargeType].filter(Boolean).join(' • ') || '—' : ''}
                  readOnly
                  disabled
                  style={readOnlyInputStyle}
                  placeholder="—"
                />
              </div>
            </div>
          </div>

          {/* SECTION 2: STORAGE LOCATION (RECORD ROOM — READ ONLY) + RECORD STATUS */}
          <div style={{ border: '1.5px solid #86efac', borderRadius: '10px', overflow: 'hidden' }}>
            <div style={{ background: 'linear-gradient(90deg, #15803d 0%, #16a34a 100%)', padding: '0.55rem 0.95rem', fontWeight: 900, fontSize: '0.94rem', color: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
              <span>2. Storage Location (Record Room — Read Only)</span>
              <span style={{ fontSize: '0.75rem', backgroundColor: 'rgba(255,255,255,0.2)', padding: '2px 9px', borderRadius: '999px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                <Lock size={12} /> Box / Cupboard / Layer Locked
              </span>
            </div>

            <div style={{ padding: '0.9rem 1rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '14px', backgroundColor: '#f0fdf4', alignItems: 'end' }}>
              <div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem', fontWeight: 800, color: '#0f2d5c', marginBottom: '4px' }}>
                  <Box size={15} color="#1d4ed8" /> Box Number (மாற்ற முடியாது)
                </label>
                <input type="text" value={selectedPatient?.boxNumber || ''} readOnly disabled style={{ ...readOnlyInputStyle, backgroundColor: '#fef9c3' }} placeholder="—" />
              </div>

              <div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem', fontWeight: 800, color: '#0f2d5c', marginBottom: '4px' }}>
                  <Archive size={15} color="#1d4ed8" /> Cupboard Number (மாற்ற முடியாது)
                </label>
                <input type="text" value={selectedPatient?.cupboardNumber || ''} readOnly disabled style={readOnlyInputStyle} placeholder="—" />
              </div>

              <div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem', fontWeight: 800, color: '#0f2d5c', marginBottom: '4px' }}>
                  <Layers size={15} color="#1d4ed8" /> Layer Number (மாற்ற முடியாது)
                </label>
                <input type="text" value={selectedPatient?.layerNumber || ''} readOnly disabled style={readOnlyInputStyle} placeholder="—" />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 800, color: '#0f2d5c', marginBottom: '4px' }}>
                  Record Status (தற்போதைய நிலை)
                </label>
                <div style={{
                  padding: '0.5rem 0.85rem',
                  borderRadius: '7px',
                  fontWeight: 900,
                  fontSize: '0.9rem',
                  textAlign: 'center',
                  border: isIssued ? '1.5px solid #f59e0b' : '1.5px solid #22c55e',
                  backgroundColor: !selectedPatient ? '#f1f5f9' : isIssued ? '#fef3c7' : '#dcfce7',
                  color: !selectedPatient ? '#64748b' : isIssued ? '#92400e' : '#166534'
                }}>
                  {!selectedPatient ? 'Select a Patient' : selectedPatient.recordStatus}
                </div>
              </div>
            </div>

            {isIssued && selectedPatient?.activeIssue && (
              <div style={{ padding: '0.6rem 1rem', backgroundColor: '#fffbeb', borderTop: '1px solid #fde68a', color: '#92400e', fontSize: '0.84rem', fontWeight: 800, display: 'flex', flexWrap: 'wrap', gap: '16px', alignItems: 'center' }}>
                <span>⚠ தற்போது வழங்கப்பட்டுள்ளது (Issued To): <strong>{selectedPatient.activeIssue.issuedToName}</strong> ({selectedPatient.activeIssue.departmentWard})</span>
                <span>• வழங்கப்பட்ட நேரம்: <strong>{formatDateTimeDisplay(selectedPatient.activeIssue.issuedAt)}</strong></span>
              </div>
            )}
          </div>

          {errorMsg && (
            <div style={{ backgroundColor: '#fef2f2', border: '1.5px solid #fca5a5', color: '#b91c1c', padding: '0.65rem 0.9rem', borderRadius: '8px', fontSize: '0.86rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
              <AlertTriangle size={17} /> {errorMsg}
            </div>
          )}

          {/* ACTION BUTTONS BAR */}
          <div style={{ display: 'flex', justifyContent: 'center', gap: '10px', flexWrap: 'wrap', paddingTop: '4px' }}>
            {/* Save / Update Patient Details - EXPLICITLY DISABLED */}
            <button
              type="button"
              disabled
              title="Save / Update Patient Details is Disabled on this page (Read-Only)."
              style={{
                backgroundColor: '#e2e8f0',
                color: '#94a3b8',
                border: '1.5px solid #cbd5e1',
                borderRadius: '8px',
                padding: '0.62rem 1.25rem',
                fontSize: '0.88rem',
                fontWeight: 800,
                cursor: 'not-allowed',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <Save size={16} />
              <span>Save / Update (Disabled)</span>
            </button>

            {/* Edit / Delete - EXPLICITLY DISABLED */}
            <button
              type="button"
              disabled
              title="Edit / Delete is Disabled on this page."
              style={{
                backgroundColor: '#e2e8f0',
                color: '#94a3b8',
                border: '1.5px solid #cbd5e1',
                borderRadius: '8px',
                padding: '0.62rem 1.15rem',
                fontSize: '0.88rem',
                fontWeight: 800,
                cursor: 'not-allowed',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <Edit3 size={15} />
              <Trash2 size={15} />
              <span>Edit / Delete (Disabled)</span>
            </button>

            {/* Temporary Issue - ACTIVE when In Stock */}
            <button
              type="button"
              disabled={!selectedPatient || isIssued}
              onClick={openTemporaryIssueModal}
              style={{
                backgroundColor: !selectedPatient || isIssued ? '#fde68a' : '#f59e0b',
                color: !selectedPatient || isIssued ? '#92400e' : '#ffffff',
                opacity: !selectedPatient || isIssued ? 0.55 : 1,
                border: 'none',
                borderRadius: '8px',
                padding: '0.65rem 1.5rem',
                fontSize: '0.94rem',
                fontWeight: 900,
                cursor: !selectedPatient || isIssued ? 'not-allowed' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '7px',
                boxShadow: !selectedPatient || isIssued ? 'none' : '0 3px 10px rgba(245, 158, 11, 0.35)'
              }}
            >
              <ArrowRightCircle size={17} />
              <span>Temporary Issue (தற்காலிக வழங்கல்)</span>
            </button>

            {/* Return Received - ACTIVE when Issued (Temporary) */}
            <button
              type="button"
              disabled={!selectedPatient || !isIssued}
              onClick={openReturnReceivedModal}
              style={{
                backgroundColor: !selectedPatient || !isIssued ? '#ddd6fe' : '#7c3aed',
                color: !selectedPatient || !isIssued ? '#6b21a8' : '#ffffff',
                opacity: !selectedPatient || !isIssued ? 0.55 : 1,
                border: 'none',
                borderRadius: '8px',
                padding: '0.65rem 1.5rem',
                fontSize: '0.94rem',
                fontWeight: 900,
                cursor: !selectedPatient || !isIssued ? 'not-allowed' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '7px',
                boxShadow: !selectedPatient || !isIssued ? 'none' : '0 3px 10px rgba(124, 58, 237, 0.35)'
              }}
            >
              <RotateCcw size={17} />
              <span>Return Received (திரும்பப் பெறுதல்)</span>
            </button>

            {/* View History - ACTIVE */}
            <button
              type="button"
              onClick={handleScrollToHistory}
              style={{
                backgroundColor: '#eff6ff',
                color: '#1d4ed8',
                border: '1.5px solid #93c5fd',
                borderRadius: '8px',
                padding: '0.65rem 1.35rem',
                fontSize: '0.9rem',
                fontWeight: 900,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '7px'
              }}
            >
              <History size={17} />
              <span>View History</span>
            </button>

            {onClose && (
              <button
                type="button"
                onClick={onClose}
                style={{
                  backgroundColor: '#dc2626',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '8px',
                  padding: '0.65rem 1.25rem',
                  fontSize: '0.9rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
              >
                <X size={16} />
                <span>Close</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* SECTION 4: CASE SHEET TRANSACTION HISTORY */}
      <div ref={historySectionRef} style={{ backgroundColor: '#ffffff', borderRadius: '10px', border: '1.5px solid #cbd5e1', overflow: 'hidden' }}>
        <div style={{ backgroundColor: '#0f2d5c', color: '#ffffff', padding: '0.7rem 1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
          <span style={{ fontWeight: 900, fontSize: '0.94rem', display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
            <History size={17} />
            {selectedPatient
              ? `Case Sheet Transaction History — IP No.: ${selectedPatient.ipNumber} (${selectedPatient.patientName}) • Total: ${historyList.length}`
              : `All Case Sheet Temporary Issue / Return History • Total: ${historyList.length}`}
          </span>
          <button
            type="button"
            onClick={() => fetchHistory(selectedPatient?.ipNumber || '')}
            style={{ backgroundColor: 'rgba(255,255,255,0.16)', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '4px 10px', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
          >
            <RefreshCw size={13} /> Refresh
          </button>
        </div>

        <div style={{ overflowX: 'auto', maxHeight: '360px', overflowY: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem', textAlign: 'left' }}>
            <thead>
              <tr style={{ backgroundColor: '#f1f5f9', color: '#0f2d5c', borderBottom: '1px solid #cbd5e1', position: 'sticky', top: 0 }}>
                <th style={{ padding: '8px 10px' }}>Sl.No</th>
                <th style={{ padding: '8px 10px' }}>IP No. / Patient</th>
                <th style={{ padding: '8px 10px' }}>Issued To (Name / Dept.)</th>
                <th style={{ padding: '8px 10px' }}>Box / Cup / Layer</th>
                <th style={{ padding: '8px 10px' }}>Issued Date &amp; Time</th>
                <th style={{ padding: '8px 10px' }}>Returned Date &amp; Time</th>
                <th style={{ padding: '8px 10px' }}>Returned From</th>
                <th style={{ padding: '8px 10px' }}>Status</th>
                <th style={{ padding: '8px 10px', textAlign: 'center' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {loadingHistory ? (
                <tr>
                  <td colSpan={9} style={{ padding: '1.5rem', textAlign: 'center', color: '#64748b', fontWeight: 700 }}>
                    Loading history...
                  </td>
                </tr>
              ) : historyList.length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ padding: '1.5rem', textAlign: 'center', color: '#64748b', fontWeight: 600 }}>
                    வரலாற்றுப் பதிவுகள் எதுவும் இல்லை. (No Temporary Issue / Return history recorded yet.)
                  </td>
                </tr>
              ) : (
                historyList.map((row, idx) => {
                  const rowIsIssued = row.status === 'Issued (Temporary)';
                  return (
                    <tr key={row.id || idx} style={{ borderBottom: '1px solid #e2e8f0', backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                      <td style={{ padding: '8px 10px', fontWeight: 700, color: '#64748b' }}>{idx + 1}</td>
                      <td style={{ padding: '8px 10px' }}>
                        <div style={{ fontWeight: 900, color: '#1d4ed8', fontFamily: 'monospace' }}>{row.ipNumber}</div>
                        <div style={{ fontSize: '0.76rem', color: '#334155', fontWeight: 700 }}>{row.patientName}</div>
                      </td>
                      <td style={{ padding: '8px 10px' }}>
                        <div style={{ fontWeight: 800, color: '#0f172a' }}>{row.issuedToName}</div>
                        <div style={{ fontSize: '0.76rem', color: '#475569', fontWeight: 700 }}>{row.departmentWard}</div>
                      </td>
                      <td style={{ padding: '8px 10px', fontWeight: 800, color: '#166534', whiteSpace: 'nowrap' }}>
                        Box {row.boxNumber || '—'} • Cup {row.cupboardNumber || '—'} • Layer {row.layerNumber || '—'}
                      </td>
                      <td style={{ padding: '8px 10px', fontWeight: 700, whiteSpace: 'nowrap' }}>{formatDateTimeDisplay(row.issuedAt)}</td>
                      <td style={{ padding: '8px 10px', fontWeight: 700, whiteSpace: 'nowrap' }}>{formatDateTimeDisplay(row.returnedAt)}</td>
                      <td style={{ padding: '8px 10px', fontWeight: 700 }}>{row.returnedFromName || '—'}</td>
                      <td style={{ padding: '8px 10px' }}>
                        <span style={{
                          padding: '3px 9px',
                          borderRadius: '999px',
                          fontSize: '0.74rem',
                          fontWeight: 900,
                          whiteSpace: 'nowrap',
                          backgroundColor: rowIsIssued ? '#fef3c7' : '#dcfce7',
                          color: rowIsIssued ? '#92400e' : '#166534'
                        }}>
                          {row.status}
                        </span>
                      </td>
                      <td style={{ padding: '8px 10px', textAlign: 'center', whiteSpace: 'nowrap' }}>
                        {rowIsIssued && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedPatient({
                                ipNumber: row.ipNumber,
                                patientName: row.patientName,
                                ageGender: row.ageGender,
                                ward: row.ward,
                                admissionDate: row.admissionDate,
                                dischargeDate: row.dischargeDate,
                                dischargeNumber: row.dischargeNumber,
                                dischargeType: row.dischargeType,
                                boxNumber: row.boxNumber,
                                cupboardNumber: row.cupboardNumber,
                                layerNumber: row.layerNumber,
                                recordStatus: 'Issued (Temporary)',
                                activeIssue: row
                              });
                              setReturnedFromName(row.issuedToName || '');
                              setReturnRemarks('');
                              setReturnModalOpen(true);
                            }}
                            style={{ backgroundColor: '#16a34a', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '4px 9px', fontSize: '0.75rem', fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px', marginRight: '5px' }}
                          >
                            <RotateCcw size={12} /> Return
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setViewTxModal(row)}
                          style={{ backgroundColor: '#1d4ed8', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '4px 9px', fontSize: '0.75rem', fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                        >
                          <Eye size={12} /> View
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL 1: TEMPORARY ISSUE */}
      {issueModalOpen && selectedPatient && (
        <div
          onClick={() => setIssueModalOpen(false)}
          style={{ position: 'fixed', inset: 0, zIndex: 10060, backgroundColor: 'rgba(15, 23, 42, 0.65)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleConfirmTemporaryIssue}
            style={{ width: 'min(540px, 95vw)', backgroundColor: '#ffffff', borderRadius: '12px', border: '2px solid #f59e0b', boxShadow: '0 20px 50px rgba(0,0,0,0.35)', overflow: 'hidden' }}
          >
            <div style={{ background: 'linear-gradient(90deg, #b45309 0%, #f59e0b 100%)', color: '#ffffff', padding: '0.8rem 1.1rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontWeight: 900, fontSize: '0.98rem', display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                <ArrowRightCircle size={18} /> Temporary Issue — {selectedPatient.ipNumber}
              </span>
              <button type="button" onClick={() => setIssueModalOpen(false)} style={{ backgroundColor: 'rgba(255,255,255,0.2)', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '3px 9px', fontWeight: 900, cursor: 'pointer' }}>✕</button>
            </div>

            <div style={{ padding: '1rem 1.15rem', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ backgroundColor: '#fef9c3', border: '1px solid #fde047', borderRadius: '8px', padding: '0.6rem 0.85rem', fontSize: '0.82rem', fontWeight: 800, color: '#713f12' }}>
                <div>Patient: <strong>{selectedPatient.patientName}</strong> ({selectedPatient.ipNumber})</div>
                <div>Storage: Box <strong>{selectedPatient.boxNumber || '—'}</strong> • Cupboard <strong>{selectedPatient.cupboardNumber || '—'}</strong> • Layer <strong>{selectedPatient.layerNumber || '—'}</strong></div>
              </div>

              <div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem', fontWeight: 800, color: '#0f2d5c', marginBottom: '4px' }}>
                  <User size={14} /> 1. பெற்றுச் செல்லும் நபரின் பெயர் (Issued To Name) <span style={{ color: '#dc2626' }}>*</span>
                </label>
                <input
                  type="text"
                  autoFocus
                  required
                  value={issueToName}
                  onChange={(e) => setIssueToName(e.target.value)}
                  placeholder="e.g. Dr. Suresh / Staff Nurse / Clerk Name"
                  style={{ width: '100%', padding: '0.52rem 0.75rem', borderRadius: '7px', border: '1.5px solid #94a3b8', fontSize: '0.9rem', fontWeight: 800, boxSizing: 'border-box' }}
                />
              </div>

              <div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem', fontWeight: 800, color: '#0f2d5c', marginBottom: '4px' }}>
                  <Building2 size={14} /> 2. துறை / வார்டு விவரம் (Department / Ward) <span style={{ color: '#dc2626' }}>*</span>
                </label>
                <input
                  type="text"
                  list="rr-issue-dept-options"
                  required
                  value={issueDeptWard}
                  onChange={(e) => setIssueDeptWard(e.target.value)}
                  placeholder="e.g. Orthopaedics / M1 Ward"
                  style={{ width: '100%', padding: '0.52rem 0.75rem', borderRadius: '7px', border: '1.5px solid #94a3b8', fontSize: '0.9rem', fontWeight: 800, boxSizing: 'border-box' }}
                />
                <datalist id="rr-issue-dept-options">
                  {HOSPITAL_DEPARTMENTS.map((d) => <option key={d} value={d} />)}
                </datalist>
              </div>

              <div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem', fontWeight: 800, color: '#0f2d5c', marginBottom: '4px' }}>
                  <Clock size={14} /> 3. வழங்கப்படும் தேதி &amp; நேரம் (Auto Recorded)
                </label>
                <input
                  type="text"
                  value={liveClock}
                  readOnly
                  disabled
                  style={{ ...readOnlyInputStyle, backgroundColor: '#eff6ff', color: '#1e3a8a' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 800, color: '#0f2d5c', marginBottom: '4px' }}>
                  Remarks / Purpose (Optional)
                </label>
                <input
                  type="text"
                  value={issueRemarks}
                  onChange={(e) => setIssueRemarks(e.target.value)}
                  placeholder="Optional remarks..."
                  style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: '7px', border: '1.5px solid #cbd5e1', fontSize: '0.88rem', fontWeight: 600, boxSizing: 'border-box' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '4px' }}>
                <button type="button" onClick={() => setIssueModalOpen(false)} style={{ padding: '0.55rem 1.1rem', borderRadius: '7px', border: '1.5px solid #cbd5e1', backgroundColor: '#ffffff', color: '#334155', fontWeight: 800, cursor: 'pointer' }}>Cancel</button>
                <button type="submit" disabled={issueSubmitting} style={{ padding: '0.55rem 1.3rem', borderRadius: '7px', border: 'none', backgroundColor: '#d97706', color: '#ffffff', fontWeight: 900, cursor: issueSubmitting ? 'wait' : 'pointer' }}>
                  {issueSubmitting ? 'Saving...' : '✓ Confirm Temporary Issue'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* MODAL 2: RETURN RECEIVED */}
      {returnModalOpen && selectedPatient && (
        <div
          onClick={() => setReturnModalOpen(false)}
          style={{ position: 'fixed', inset: 0, zIndex: 10060, backgroundColor: 'rgba(15, 23, 42, 0.65)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleConfirmReturnReceived}
            style={{ width: 'min(520px, 95vw)', backgroundColor: '#ffffff', borderRadius: '12px', border: '2px solid #7c3aed', boxShadow: '0 20px 50px rgba(0,0,0,0.35)', overflow: 'hidden' }}
          >
            <div style={{ background: 'linear-gradient(90deg, #5b21b6 0%, #7c3aed 100%)', color: '#ffffff', padding: '0.8rem 1.1rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontWeight: 900, fontSize: '0.98rem', display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                <RotateCcw size={18} /> Return Received — {selectedPatient.ipNumber}
              </span>
              <button type="button" onClick={() => setReturnModalOpen(false)} style={{ backgroundColor: 'rgba(255,255,255,0.2)', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '3px 9px', fontWeight: 900, cursor: 'pointer' }}>✕</button>
            </div>

            <div style={{ padding: '1rem 1.15rem', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ backgroundColor: '#f5f3ff', border: '1px solid #ddd6fe', borderRadius: '8px', padding: '0.6rem 0.85rem', fontSize: '0.82rem', fontWeight: 800, color: '#4c1d95' }}>
                <div>Patient: <strong>{selectedPatient.patientName}</strong> ({selectedPatient.ipNumber})</div>
                {selectedPatient.activeIssue && (
                  <div>Issued To: <strong>{selectedPatient.activeIssue.issuedToName}</strong> ({selectedPatient.activeIssue.departmentWard})</div>
                )}
              </div>

              <div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem', fontWeight: 800, color: '#0f2d5c', marginBottom: '4px' }}>
                  <User size={14} /> யாரிடமிருந்து திரும்பப் பெறப்பட்டது? (Returned From Name) <span style={{ color: '#dc2626' }}>*</span>
                </label>
                <input
                  type="text"
                  autoFocus
                  required
                  value={returnedFromName}
                  onChange={(e) => setReturnedFromName(e.target.value)}
                  placeholder="Enter name of person returning the case sheet"
                  style={{ width: '100%', padding: '0.52rem 0.75rem', borderRadius: '7px', border: '1.5px solid #94a3b8', fontSize: '0.9rem', fontWeight: 800, boxSizing: 'border-box' }}
                />
              </div>

              <div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem', fontWeight: 800, color: '#0f2d5c', marginBottom: '4px' }}>
                  <Clock size={14} /> திரும்பப் பெறும் தேதி &amp; நேரம் (Auto Recorded)
                </label>
                <input
                  type="text"
                  value={liveClock}
                  readOnly
                  disabled
                  style={{ ...readOnlyInputStyle, backgroundColor: '#f0fdf4', color: '#166534' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 800, color: '#0f2d5c', marginBottom: '4px' }}>
                  Return Remarks (Optional)
                </label>
                <input
                  type="text"
                  value={returnRemarks}
                  onChange={(e) => setReturnRemarks(e.target.value)}
                  placeholder="Optional return remarks..."
                  style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: '7px', border: '1.5px solid #cbd5e1', fontSize: '0.88rem', fontWeight: 600, boxSizing: 'border-box' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '4px' }}>
                <button type="button" onClick={() => setReturnModalOpen(false)} style={{ padding: '0.55rem 1.1rem', borderRadius: '7px', border: '1.5px solid #cbd5e1', backgroundColor: '#ffffff', color: '#334155', fontWeight: 800, cursor: 'pointer' }}>Cancel</button>
                <button type="submit" disabled={returnSubmitting} style={{ padding: '0.55rem 1.3rem', borderRadius: '7px', border: 'none', backgroundColor: '#7c3aed', color: '#ffffff', fontWeight: 900, cursor: returnSubmitting ? 'wait' : 'pointer' }}>
                  {returnSubmitting ? 'Saving...' : '✓ Confirm Return Received (In Stock)'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* MODAL 3: VIEW TRANSACTION DETAILS */}
      {viewTxModal && (
        <div
          onClick={() => setViewTxModal(null)}
          style={{ position: 'fixed', inset: 0, zIndex: 10060, backgroundColor: 'rgba(15, 23, 42, 0.65)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ width: 'min(520px, 95vw)', backgroundColor: '#ffffff', borderRadius: '12px', border: '2px solid #1d4ed8', boxShadow: '0 20px 50px rgba(0,0,0,0.35)', overflow: 'hidden' }}
          >
            <div style={{ background: 'linear-gradient(90deg, #0f2d5c 0%, #1d4ed8 100%)', color: '#ffffff', padding: '0.8rem 1.1rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontWeight: 900, fontSize: '0.96rem' }}>Case Sheet Transaction Details</span>
              <button type="button" onClick={() => setViewTxModal(null)} style={{ backgroundColor: 'rgba(255,255,255,0.2)', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '3px 9px', fontWeight: 900, cursor: 'pointer' }}>✕</button>
            </div>
            <div style={{ padding: '1rem 1.15rem', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', fontSize: '0.84rem' }}>
              <div><strong>IP Number:</strong><div>{viewTxModal.ipNumber}</div></div>
              <div><strong>Patient Name:</strong><div>{viewTxModal.patientName || '—'}</div></div>
              <div><strong>Age / Gender:</strong><div>{viewTxModal.ageGender || '—'}</div></div>
              <div><strong>Ward:</strong><div>{viewTxModal.ward || '—'}</div></div>
              <div><strong>Storage Location:</strong><div>Box {viewTxModal.boxNumber || '—'} • Cup {viewTxModal.cupboardNumber || '—'} • Layer {viewTxModal.layerNumber || '—'}</div></div>
              <div><strong>Status:</strong><div>{viewTxModal.status}</div></div>
              <div><strong>Issued To:</strong><div>{viewTxModal.issuedToName}</div></div>
              <div><strong>Department / Ward:</strong><div>{viewTxModal.departmentWard}</div></div>
              <div><strong>Issued Date &amp; Time:</strong><div>{formatDateTimeDisplay(viewTxModal.issuedAt)}</div></div>
              <div><strong>Returned Date &amp; Time:</strong><div>{formatDateTimeDisplay(viewTxModal.returnedAt)}</div></div>
              <div><strong>Returned From:</strong><div>{viewTxModal.returnedFromName || '—'}</div></div>
              <div><strong>Remarks:</strong><div>{viewTxModal.remarks || '—'}</div></div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default CaseSheetIssueReturnPanel;

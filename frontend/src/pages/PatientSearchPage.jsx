import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  Home,
  ArrowLeft,
  User,
  Phone,
  MapPin,
  Bed,
  Calendar,
  FileText,
  X,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Printer
} from 'lucide-react';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'https://api.ghvdm.org';

const formatDateDDMMYYYY = (val) => {
  if (!val) return '—';
  const s = String(val).trim();
  const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) return `${isoMatch[3]}-${isoMatch[2]}-${isoMatch[1]}`;
  return s;
};

const PatientSearchPage = () => {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('ALL'); // 'ALL' | 'ACTIVE' | 'DISCHARGED'
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [totalElements, setTotalElements] = useState(0);
  const [selectedPatient, setSelectedPatient] = useState(null);
  const pageSize = 50;

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQuery(query.trim());
      setPage(0);
    }, 300);
    return () => clearTimeout(t);
  }, [query]);

  const fetchPatients = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({
        page: String(page),
        size: String(pageSize)
      });
      if (debouncedQuery) {
        params.set('query', debouncedQuery);
      }

      let endpoint = `${API_BASE_URL}/api/patients/master-admissions/paginated`;
      if (activeTab === 'ACTIVE') {
        endpoint = `${API_BASE_URL}/api/patients/active/paginated`;
      } else if (activeTab === 'DISCHARGED') {
        endpoint = `${API_BASE_URL}/api/patients/discharge-entries/paginated`;
      }

      const res = await fetch(`${endpoint}?${params.toString()}`);
      if (!res.ok) {
        throw new Error(`Server returned HTTP ${res.status}`);
      }
      const data = await res.json();
      if (Array.isArray(data)) {
        setRows(data);
        setTotalPages(1);
        setTotalElements(data.length);
      } else {
        setRows(Array.isArray(data.content) ? data.content : []);
        setTotalPages(Number(data.totalPages || 0));
        setTotalElements(Number(data.totalElements || 0));
      }
    } catch (err) {
      console.error('Patient search fetch error:', err);
      setError('நோயாளர் தகவல்களை ஏற்ற முடியவில்லை (Failed to load patient records).');
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [activeTab, debouncedQuery, page]);

  useEffect(() => {
    fetchPatients();
  }, [fetchPatients]);

  const handleTabChange = (tab) => {
    setActiveTab(tab);
    setPage(0);
  };

  const getStatusBadge = (p) => {
    const st = String(p.status || (activeTab === 'DISCHARGED' ? 'DISCHARGED' : 'ADMITTED')).toUpperCase();
    const isDischarged = st.includes('DISCHARGE') || activeTab === 'DISCHARGED' || Boolean(p.dischargeDate);
    if (isDischarged) {
      return (
        <span style={{ backgroundColor: '#fef3c7', color: '#92400e', border: '1px solid #fcd34d', padding: '3px 9px', borderRadius: '999px', fontSize: '11px', fontWeight: '800' }}>
          DISCHARGED
        </span>
      );
    }
    return (
      <span style={{ backgroundColor: '#dcfce7', color: '#166534', border: '1px solid #86efac', padding: '3px 9px', borderRadius: '999px', fontSize: '11px', fontWeight: '800' }}>
        ADMITTED
      </span>
    );
  };

  return (
    <div style={{ minHeight: '100vh', backgroundColor: '#0f294a', padding: '1rem', fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" }}>
      <div style={{ maxWidth: '1500px', margin: '0 auto', backgroundColor: '#ffffff', borderRadius: '12px', overflow: 'hidden', boxShadow: '0 16px 40px rgba(0,0,0,0.28)' }}>
        {/* Header */}
        <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', padding: '1rem 1.5rem', backgroundColor: '#ffffff', borderBottom: '2px solid #e2e8f0' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <img src="/new_logo.jpg" alt="Logo" style={{ width: '48px', height: '48px', borderRadius: '50%', objectFit: 'cover' }} />
            <button
              type="button"
              onClick={() => navigate('/departments')}
              style={{
                backgroundColor: '#004e92',
                color: '#ffffff',
                border: 'none',
                borderRadius: '8px',
                padding: '0.5rem 1rem',
                fontSize: '0.85rem',
                fontWeight: '700',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <ArrowLeft size={16} />
              <span>Departments</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/')}
              style={{
                backgroundColor: '#f1f5f9',
                color: '#0f172a',
                border: '1px solid #cbd5e1',
                borderRadius: '8px',
                padding: '0.5rem 0.9rem',
                fontSize: '0.85rem',
                fontWeight: '700',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <Home size={16} />
              <span>Home</span>
            </button>
          </div>

          <div style={{ textAlign: 'center', flex: 1 }}>
            <h1 style={{ margin: 0, fontSize: '1.2rem', fontWeight: '800', color: '#0b2545', letterSpacing: '0.4px' }}>
              GOVERNMENT HOSPITAL, VIRUDHACHALAM
            </h1>
            <p style={{ margin: '2px 0 0', fontSize: '0.82rem', fontWeight: '700', color: '#1d4ed8' }}>
              PATIENT SEARCH PORTAL — நோயாளர் தேடல்
            </p>
          </div>

          <div style={{ fontSize: '0.82rem', fontWeight: '700', color: '#334155', backgroundColor: '#eff6ff', border: '1px solid #93c5fd', borderRadius: '8px', padding: '0.45rem 0.85rem' }}>
            Total Found: <span style={{ color: '#1d4ed8', fontSize: '0.95rem' }}>{totalElements}</span>
          </div>
        </header>

        {/* Search & Filter Toolbar */}
        <div style={{ padding: '1.15rem 1.5rem', backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
            <div style={{ position: 'relative', flex: '1 1 340px' }}>
              <Search size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#64748b' }} />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by IP No, Patient Name, Mobile No, Aadhar No, Ward, Address..."
                autoFocus
                style={{
                  width: '100%',
                  padding: '0.72rem 2.4rem 0.72rem 2.5rem',
                  fontSize: '0.95rem',
                  border: '2px solid #93c5fd',
                  borderRadius: '8px',
                  outline: 'none',
                  backgroundColor: '#ffffff',
                  color: '#0f172a',
                  boxSizing: 'border-box'
                }}
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  title="Clear search"
                  style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', border: 'none', background: 'transparent', cursor: 'pointer', color: '#64748b', display: 'flex' }}
                >
                  <X size={17} />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={fetchPatients}
              disabled={loading}
              style={{
                backgroundColor: '#2563eb',
                color: '#ffffff',
                border: 'none',
                borderRadius: '8px',
                padding: '0.72rem 1.2rem',
                fontSize: '0.88rem',
                fontWeight: '700',
                cursor: loading ? 'wait' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <RefreshCw size={16} />
              <span>{loading ? 'Searching...' : 'Search'}</span>
            </button>
          </div>

          {/* Filter Tabs */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            {[
              { id: 'ALL', label: 'All Admissions (Master)' },
              { id: 'ACTIVE', label: 'Currently Admitted (Active)' },
              { id: 'DISCHARGED', label: 'Discharged Patients' }
            ].map((t) => {
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => handleTabChange(t.id)}
                  style={{
                    padding: '0.45rem 1rem',
                    borderRadius: '999px',
                    border: active ? '2px solid #1d4ed8' : '1px solid #cbd5e1',
                    backgroundColor: active ? '#1d4ed8' : '#ffffff',
                    color: active ? '#ffffff' : '#334155',
                    fontSize: '0.82rem',
                    fontWeight: '700',
                    cursor: 'pointer'
                  }}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Error */}
        {error && (
          <div style={{ margin: '1rem 1.5rem 0', padding: '0.8rem 1rem', backgroundColor: '#fef2f2', border: '1px solid #fca5a5', borderRadius: '8px', color: '#991b1b', fontWeight: '600', fontSize: '0.88rem' }}>
            ❌ {error}
          </div>
        )}

        {/* Table */}
        <div style={{ padding: '1rem 1.5rem', overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem', textAlign: 'left' }}>
            <thead>
              <tr style={{ backgroundColor: '#0b2545', color: '#ffffff' }}>
                <th style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>IP No</th>
                <th style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>Patient Name</th>
                <th style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>Age / Gender</th>
                <th style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>Relation</th>
                <th style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>Ward</th>
                <th style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>Adm. Date</th>
                {activeTab === 'DISCHARGED' && <th style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>Discharge Date</th>}
                <th style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>Mobile</th>
                <th style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>Status</th>
                <th style={{ padding: '10px 12px', textAlign: 'center', whiteSpace: 'nowrap' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={activeTab === 'DISCHARGED' ? 10 : 9} style={{ padding: '2.5rem', textAlign: 'center', color: '#64748b', fontWeight: '600' }}>
                    Loading patient records...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={activeTab === 'DISCHARGED' ? 10 : 9} style={{ padding: '2.5rem', textAlign: 'center', color: '#64748b', fontWeight: '600' }}>
                    No matching patients found. Try searching by IP Number, Name, Mobile, or Ward.
                  </td>
                </tr>
              ) : (
                rows.map((p, idx) => (
                  <tr
                    key={p.id || `${p.patientId}-${idx}`}
                    onClick={() => setSelectedPatient(p)}
                    style={{
                      borderBottom: '1px solid #e2e8f0',
                      backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafc',
                      cursor: 'pointer'
                    }}
                  >
                    <td style={{ padding: '9px 12px', fontWeight: '800', color: '#1d4ed8', fontFamily: 'monospace', whiteSpace: 'nowrap' }}>
                      {p.patientId || '—'}
                    </td>
                    <td style={{ padding: '9px 12px', fontWeight: '700', color: '#0f172a' }}>
                      {p.patientName || '—'}
                    </td>
                    <td style={{ padding: '9px 12px', whiteSpace: 'nowrap', color: '#334155' }}>
                      {p.age != null && p.age !== '' ? `${p.age} Y` : '—'} / {p.gender || '—'}
                    </td>
                    <td style={{ padding: '9px 12px', color: '#475569' }}>
                      {p.motherName || p.relationName || '—'}
                    </td>
                    <td style={{ padding: '9px 12px', fontWeight: '600', color: '#0f172a' }}>
                      {p.wardName || '—'}
                    </td>
                    <td style={{ padding: '9px 12px', whiteSpace: 'nowrap', color: '#334155' }}>
                      {formatDateDDMMYYYY(p.admissionDate)}
                    </td>
                    {activeTab === 'DISCHARGED' && (
                      <td style={{ padding: '9px 12px', whiteSpace: 'nowrap', color: '#92400e', fontWeight: '600' }}>
                        {formatDateDDMMYYYY(p.dischargeDate)}
                      </td>
                    )}
                    <td style={{ padding: '9px 12px', whiteSpace: 'nowrap', color: '#334155' }}>
                      {p.mobileNo || '—'}
                    </td>
                    <td style={{ padding: '9px 12px', whiteSpace: 'nowrap' }}>
                      {getStatusBadge(p)}
                    </td>
                    <td style={{ padding: '9px 12px', textAlign: 'center', whiteSpace: 'nowrap' }}>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedPatient(p);
                        }}
                        style={{
                          backgroundColor: '#eff6ff',
                          color: '#1d4ed8',
                          border: '1px solid #93c5fd',
                          borderRadius: '6px',
                          padding: '4px 10px',
                          fontSize: '0.78rem',
                          fontWeight: '700',
                          cursor: 'pointer'
                        }}
                      >
                        View
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>

          {/* Pagination */}
          {totalPages > 1 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '1rem', paddingTop: '0.75rem', borderTop: '1px solid #e2e8f0' }}>
              <span style={{ fontSize: '0.84rem', color: '#475569', fontWeight: '600' }}>
                Page {page + 1} of {totalPages} ({totalElements} records)
              </span>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  disabled={page <= 0 || loading}
                  onClick={() => setPage((prev) => Math.max(0, prev - 1))}
                  style={{
                    padding: '0.45rem 0.9rem',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    backgroundColor: page <= 0 ? '#f1f5f9' : '#ffffff',
                    color: page <= 0 ? '#94a3b8' : '#0f172a',
                    cursor: page <= 0 ? 'not-allowed' : 'pointer',
                    fontWeight: '700',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px'
                  }}
                >
                  <ChevronLeft size={16} /> Prev
                </button>
                <button
                  type="button"
                  disabled={page + 1 >= totalPages || loading}
                  onClick={() => setPage((prev) => prev + 1)}
                  style={{
                    padding: '0.45rem 0.9rem',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    backgroundColor: page + 1 >= totalPages ? '#f1f5f9' : '#ffffff',
                    color: page + 1 >= totalPages ? '#94a3b8' : '#0f172a',
                    cursor: page + 1 >= totalPages ? 'not-allowed' : 'pointer',
                    fontWeight: '700',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px'
                  }}
                >
                  Next <ChevronRight size={16} />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Patient Detail Modal */}
      {selectedPatient && (
        <div
          onClick={() => setSelectedPatient(null)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.7)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10050,
            padding: '1rem'
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '12px',
              maxWidth: '680px',
              width: '100%',
              overflow: 'hidden',
              boxShadow: '0 20px 50px rgba(0,0,0,0.35)'
            }}
          >
            <div style={{ backgroundColor: '#0b2545', color: '#ffffff', padding: '1rem 1.25rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: '800', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <User size={18} />
                  {selectedPatient.patientName || 'Patient Record'}
                </h3>
                <div style={{ fontSize: '0.8rem', color: '#bae6fd', marginTop: '2px', fontFamily: 'monospace', fontWeight: '700' }}>
                  IP No: {selectedPatient.patientId || '—'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPatient(null)}
                style={{ background: 'rgba(255,255,255,0.18)', border: 'none', color: '#ffffff', borderRadius: '6px', width: '32px', height: '32px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ padding: '1.25rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px', fontSize: '0.88rem' }}>
              <div><strong>Age / Gender:</strong> {selectedPatient.age ?? '—'} / {selectedPatient.gender || '—'}</div>
              <div><strong>Relation &amp; Name:</strong> {selectedPatient.motherName || '—'}</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}><Bed size={15} color="#1d4ed8" /> <strong>Ward:</strong> {selectedPatient.wardName || '—'}</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}><Calendar size={15} color="#1d4ed8" /> <strong>Admission Date:</strong> {formatDateDDMMYYYY(selectedPatient.admissionDate)}</div>
              <div><strong>Admission Time:</strong> {selectedPatient.admissionTime || '—'}</div>
              {selectedPatient.dischargeDate && (
                <div><strong>Discharge Date:</strong> {formatDateDDMMYYYY(selectedPatient.dischargeDate)}</div>
              )}
              <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}><Phone size={15} color="#16a34a" /> <strong>Mobile:</strong> {selectedPatient.mobileNo || '—'}</div>
              <div><strong>Aadhar No:</strong> {selectedPatient.aadharNo || '—'}</div>
              <div><strong>Case Type:</strong> {selectedPatient.caseType || '—'}</div>
              <div><strong>OP No / AR No:</strong> {selectedPatient.opNo || '—'} / {selectedPatient.arNo || '—'}</div>
              <div><strong>Occupation:</strong> {selectedPatient.occupation || '—'}</div>
              <div><strong>Income:</strong> {selectedPatient.income || '—'}</div>
              <div style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'flex-start', gap: '5px' }}>
                <MapPin size={15} color="#dc2626" style={{ marginTop: '2px', flexShrink: 0 }} />
                <span><strong>Address:</strong> {selectedPatient.address || '—'}</span>
              </div>
              {selectedPatient.diagnosis && (
                <div style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'flex-start', gap: '5px' }}>
                  <FileText size={15} color="#7c3aed" style={{ marginTop: '2px', flexShrink: 0 }} />
                  <span><strong>Diagnosis:</strong> {selectedPatient.diagnosis}</span>
                </div>
              )}
            </div>

            <div style={{ padding: '0.85rem 1.25rem', backgroundColor: '#f1f5f9', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>{getStatusBadge(selectedPatient)}</div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => window.print()}
                  style={{ backgroundColor: '#2563eb', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '0.45rem 1rem', fontSize: '0.82rem', fontWeight: '700', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  <Printer size={15} /> Print
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedPatient(null)}
                  style={{ backgroundColor: '#475569', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '0.45rem 1rem', fontSize: '0.82rem', fontWeight: '700', cursor: 'pointer' }}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PatientSearchPage;

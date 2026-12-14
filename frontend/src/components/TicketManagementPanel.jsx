import React, { useState, useEffect, useCallback } from 'react';
import {
  LifeBuoy,
  Search,
  RefreshCw,
  Eye,
  CheckCircle2,
  X,
  Clock,
  ShieldCheck,
  Image as ImageIcon,
} from 'lucide-react';
import { ALL_MAIN_DASHBOARDS } from '../utils/ticketContextDetector';
import { STATUS_COLORS } from './GlobalTicketHelpWidget';

const TICKETS_API_URL = '/api/help-tickets';
const WORKFLOW_STATUSES = ['Pending', 'Under Review', 'Approved', 'In Progress', 'Completed', 'Rejected'];

const TicketManagementPanel = ({ currentAdminName = 'Higher Official / Admin' }) => {
  const [tickets, setTickets] = useState([]);
  const [counts, setCounts] = useState({
    Total: 0,
    Pending: 0,
    'Under Review': 0,
    Approved: 0,
    'In Progress': 0,
    Completed: 0,
    Rejected: 0,
  });
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [dashboardFilter, setDashboardFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Review Modal state
  const [selectedDetail, setSelectedDetail] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [nextStatus, setNextStatus] = useState('Under Review');
  const [adminRemarks, setAdminRemarks] = useState('');
  const [implementedVersion, setImplementedVersion] = useState('');
  const [savingUpdate, setSavingUpdate] = useState(false);
  const [toast, setToast] = useState('');

  const fetchTickets = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      if (dashboardFilter !== 'ALL') params.set('dashboard', dashboardFilter);
      if (searchQuery.trim()) params.set('search', searchQuery.trim());

      const res = await fetch(`${TICKETS_API_URL}?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setTickets(Array.isArray(data.tickets) ? data.tickets : []);
        if (data.counts) setCounts(data.counts);
      }
    } catch (err) {
      console.error('Ticket management fetch error:', err);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, dashboardFilter, searchQuery]);

  useEffect(() => {
    fetchTickets();
  }, [fetchTickets]);

  const openReviewModal = async (ticketId) => {
    setLoadingDetail(true);
    try {
      const res = await fetch(`${TICKETS_API_URL}/${ticketId}`);
      if (res.ok) {
        const data = await res.json();
        setSelectedDetail(data);
        setNextStatus(data.ticket?.status || 'Under Review');
        setAdminRemarks(data.ticket?.adminRemarks || '');
        setImplementedVersion(data.ticket?.implementedVersion || '');
      }
    } catch (err) {
      console.error('Failed to open ticket review:', err);
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleUpdateStatus = async (e) => {
    e.preventDefault();
    if (!selectedDetail?.ticket?.id) return;
    setSavingUpdate(true);
    try {
      const res = await fetch(`${TICKETS_API_URL}/${selectedDetail.ticket.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: nextStatus,
          adminRemarks,
          approvedBy: currentAdminName,
          implementedVersion,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setToast(`Ticket ${selectedDetail.ticket.ticketNo} updated to ${nextStatus} ✓`);
        setTimeout(() => setToast(''), 3500);
        await openReviewModal(selectedDetail.ticket.id);
        await fetchTickets();
      } else {
        setToast(data.error || 'Failed to update ticket status.');
      }
    } catch (err) {
      setToast(err.message || 'Network error while updating ticket.');
    } finally {
      setSavingUpdate(false);
    }
  };

  return (
    <div style={{ padding: '1rem', maxWidth: '1500px', margin: '0 auto', fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" }}>
      {toast && (
        <div
          style={{
            position: 'fixed',
            top: '18px',
            right: '20px',
            zIndex: 10099,
            backgroundColor: '#15803d',
            color: '#ffffff',
            padding: '10px 16px',
            borderRadius: '8px',
            fontWeight: '700',
            fontSize: '0.86rem',
            boxShadow: '0 8px 20px rgba(0,0,0,0.22)',
            display: 'flex',
            alignItems: 'center',
            gap: '7px',
          }}
        >
          <CheckCircle2 size={16} /> {toast}
        </div>
      )}

      {/* Header */}
      <div
        style={{
          background: 'linear-gradient(90deg, #0f2d5c 0%, #1d4ed8 100%)',
          color: '#ffffff',
          borderRadius: '12px',
          padding: '14px 18px',
          marginBottom: '14px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '10px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <LifeBuoy size={24} color="#fde047" />
          <div>
            <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: '900' }}>
              Admin Dashboard – Central Ticket &amp; Auto-Correction Management
            </h2>
            <div style={{ fontSize: '0.78rem', color: '#dbeafe', fontWeight: '600' }}>
              Review, approve, test, and track correction requests across all 19 Main Dashboards
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={fetchTickets}
          style={{
            backgroundColor: '#ffffff',
            color: '#0f2d5c',
            border: 'none',
            borderRadius: '7px',
            padding: '7px 14px',
            fontWeight: '800',
            fontSize: '0.82rem',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
          }}
        >
          <RefreshCw size={15} /> Refresh
        </button>
      </div>

      {/* Summary Status Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))',
          gap: '10px',
          marginBottom: '14px',
        }}
      >
        {[
          { label: 'Total Tickets', key: 'Total', bg: '#f8fafc', border: '#cbd5e1', text: '#0f172a' },
          ...WORKFLOW_STATUSES.map((st) => ({
            label: st,
            key: st,
            ...(STATUS_COLORS[st] || STATUS_COLORS.Pending),
          })),
        ].map((card) => (
          <button
            key={card.key}
            type="button"
            onClick={() => setStatusFilter(card.key === 'Total' ? 'ALL' : card.key)}
            style={{
              backgroundColor: card.bg,
              border: `1.5px solid ${
                (card.key === 'Total' && statusFilter === 'ALL') || statusFilter === card.key
                  ? '#1d4ed8'
                  : card.border
              }`,
              borderRadius: '10px',
              padding: '10px 12px',
              textAlign: 'left',
              cursor: 'pointer',
            }}
          >
            <div style={{ fontSize: '0.74rem', fontWeight: '800', color: card.text }}>{card.label}</div>
            <div style={{ fontSize: '1.45rem', fontWeight: '900', color: card.text, marginTop: '2px' }}>
              {counts[card.key] ?? 0}
            </div>
          </button>
        ))}
      </div>

      {/* Filters */}
      <div
        style={{
          backgroundColor: '#ffffff',
          border: '1px solid #cbd5e1',
          borderRadius: '10px',
          padding: '10px 12px',
          marginBottom: '14px',
          display: 'flex',
          flexWrap: 'wrap',
          gap: '10px',
          alignItems: 'center',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flex: '1 1 240px' }}>
          <Search size={16} color="#64748b" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search Ticket No, User, Dashboard, or Correction text..."
            style={{
              width: '100%',
              padding: '7px 10px',
              borderRadius: '6px',
              border: '1px solid #cbd5e1',
              fontSize: '0.84rem',
            }}
          />
        </div>

        <select
          value={dashboardFilter}
          onChange={(e) => setDashboardFilter(e.target.value)}
          style={{
            padding: '7px 10px',
            borderRadius: '6px',
            border: '1px solid #cbd5e1',
            fontSize: '0.84rem',
            fontWeight: '700',
          }}
        >
          <option value="ALL">All 19 Dashboards</option>
          {ALL_MAIN_DASHBOARDS.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          style={{
            padding: '7px 10px',
            borderRadius: '6px',
            border: '1px solid #cbd5e1',
            fontSize: '0.84rem',
            fontWeight: '700',
          }}
        >
          <option value="ALL">All Statuses</option>
          {WORKFLOW_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      {/* Tickets Table */}
      <div
        style={{
          backgroundColor: '#ffffff',
          border: '1px solid #cbd5e1',
          borderRadius: '10px',
          overflowX: 'auto',
        }}
      >
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
          <thead>
            <tr style={{ backgroundColor: '#0f2d5c', color: '#ffffff', textAlign: 'left' }}>
              <th style={{ padding: '10px 12px' }}>Ticket No</th>
              <th style={{ padding: '10px 12px' }}>Dashboard &amp; Sub-Dashboard</th>
              <th style={{ padding: '10px 12px' }}>User / Section</th>
              <th style={{ padding: '10px 12px' }}>Correction Request</th>
              <th style={{ padding: '10px 12px', textAlign: 'center' }}>Images</th>
              <th style={{ padding: '10px 12px', textAlign: 'center' }}>Status</th>
              <th style={{ padding: '10px 12px' }}>Submitted</th>
              <th style={{ padding: '10px 12px', textAlign: 'center' }}>Action</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={8} style={{ padding: '2rem', textAlign: 'center', color: '#64748b', fontWeight: '700' }}>
                  Loading tickets...
                </td>
              </tr>
            ) : tickets.length === 0 ? (
              <tr>
                <td colSpan={8} style={{ padding: '2rem', textAlign: 'center', color: '#64748b', fontWeight: '600' }}>
                  No tickets found matching the current filters.
                </td>
              </tr>
            ) : (
              tickets.map((t, idx) => {
                const sc = STATUS_COLORS[t.status] || STATUS_COLORS.Pending;
                return (
                  <tr
                    key={t.id}
                    style={{
                      borderBottom: '1px solid #e2e8f0',
                      backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafc',
                    }}
                  >
                    <td style={{ padding: '9px 12px', fontFamily: 'monospace', fontWeight: '800', color: '#0f2d5c', whiteSpace: 'nowrap' }}>
                      {t.ticketNo}
                    </td>
                    <td style={{ padding: '9px 12px' }}>
                      <div style={{ fontWeight: '800', color: '#1d4ed8' }}>{t.dashboardName}</div>
                      <div style={{ fontSize: '0.74rem', color: '#475569' }}>{t.subDashboardName || t.pageUrl}</div>
                    </td>
                    <td style={{ padding: '9px 12px' }}>
                      <div style={{ fontWeight: '700' }}>{t.userName}</div>
                      <div style={{ fontSize: '0.73rem', color: '#64748b' }}>{t.departmentSection}</div>
                    </td>
                    <td style={{ padding: '9px 12px', maxWidth: '320px' }}>
                      <div style={{ color: '#0f172a', lineHeight: '1.35' }}>{t.correctionRequest}</div>
                      {t.implementedVersion && (
                        <div style={{ fontSize: '0.72rem', color: '#166534', fontWeight: '700', marginTop: '2px' }}>
                          Version: {t.implementedVersion}
                        </div>
                      )}
                    </td>
                    <td style={{ padding: '9px 12px', textAlign: 'center', whiteSpace: 'nowrap' }}>
                      {t.hasImage1 || t.hasImage2 ? (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', backgroundColor: '#eff6ff', color: '#1d4ed8', padding: '2px 8px', borderRadius: '6px', fontWeight: '700', fontSize: '0.74rem' }}>
                          <ImageIcon size={13} /> {[t.hasImage1, t.hasImage2].filter(Boolean).length}
                        </span>
                      ) : (
                        <span style={{ color: '#94a3b8' }}>—</span>
                      )}
                    </td>
                    <td style={{ padding: '9px 12px', textAlign: 'center', whiteSpace: 'nowrap' }}>
                      <span
                        style={{
                          backgroundColor: sc.bg,
                          color: sc.text,
                          border: `1px solid ${sc.border}`,
                          padding: '3px 9px',
                          borderRadius: '999px',
                          fontSize: '0.74rem',
                          fontWeight: '800',
                        }}
                      >
                        {t.status}
                      </span>
                    </td>
                    <td style={{ padding: '9px 12px', fontSize: '0.75rem', color: '#475569', whiteSpace: 'nowrap' }}>
                      {t.createdAt ? new Date(t.createdAt).toLocaleString('en-IN') : '—'}
                    </td>
                    <td style={{ padding: '9px 12px', textAlign: 'center', whiteSpace: 'nowrap' }}>
                      <button
                        type="button"
                        onClick={() => openReviewModal(t.id)}
                        style={{
                          backgroundColor: '#1d4ed8',
                          color: '#ffffff',
                          border: 'none',
                          borderRadius: '6px',
                          padding: '5px 11px',
                          fontSize: '0.76rem',
                          fontWeight: '800',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                        }}
                      >
                        <Eye size={13} /> Review
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Review & Status Update Modal */}
      {(selectedDetail || loadingDetail) && (
        <div
          onClick={() => setSelectedDetail(null)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            zIndex: 10060,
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
              borderRadius: '12px',
              border: '2px solid #0f2d5c',
              maxWidth: '860px',
              width: '100%',
              maxHeight: '92vh',
              overflowY: 'auto',
              padding: '18px',
              boxShadow: '0 24px 55px rgba(0,0,0,0.3)',
            }}
          >
            {loadingDetail ? (
              <div style={{ padding: '2rem', textAlign: 'center', fontWeight: '700' }}>Loading ticket details...</div>
            ) : (
              (() => {
                const t = selectedDetail.ticket;
                const logs = selectedDetail.auditLogs || [];
                return (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #e2e8f0', paddingBottom: '10px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <ShieldCheck size={20} color="#1d4ed8" />
                        <strong style={{ fontSize: '1.05rem', color: '#0f2d5c' }}>
                          {t.ticketNo} — {t.dashboardName}
                        </strong>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedDetail(null)}
                        style={{ backgroundColor: '#f1f5f9', border: 'none', borderRadius: '6px', padding: '5px 8px', cursor: 'pointer' }}
                      >
                        <X size={17} />
                      </button>
                    </div>

                    <div style={{ backgroundColor: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '8px', padding: '10px 12px', fontSize: '0.82rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '6px' }}>
                      <div><strong>Sub-Dashboard:</strong> {t.subDashboardName || '—'}</div>
                      <div><strong>User / Assistant:</strong> {t.userName}</div>
                      <div><strong>Section:</strong> {t.departmentSection || '—'}</div>
                      <div><strong>URL:</strong> <code>{t.pageUrl}</code></div>
                    </div>

                    <div style={{ backgroundColor: '#fff5f5', border: '1px solid #fca5a5', borderRadius: '8px', padding: '10px 12px', fontSize: '0.86rem' }}>
                      <strong style={{ color: '#991b1b' }}>Correction Request:</strong>
                      <div style={{ marginTop: '4px', color: '#0f172a', whiteSpace: 'pre-wrap' }}>{t.correctionRequest}</div>
                    </div>

                    {(t.image1Data || t.image2Data) && (
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '10px' }}>
                        {t.image1Data && (
                          <div style={{ border: '1px solid #cbd5e1', borderRadius: '8px', padding: '8px' }}>
                            <div style={{ fontSize: '0.76rem', fontWeight: '800', marginBottom: '4px' }}>Image-1: {t.image1Name || 'Screenshot'}</div>
                            <img src={t.image1Data} alt="Image 1" style={{ width: '100%', maxHeight: '240px', objectFit: 'contain' }} />
                          </div>
                        )}
                        {t.image2Data && (
                          <div style={{ border: '1px solid #cbd5e1', borderRadius: '8px', padding: '8px' }}>
                            <div style={{ fontSize: '0.76rem', fontWeight: '800', marginBottom: '4px' }}>Image-2: {t.image2Name || 'Reference'}</div>
                            <img src={t.image2Data} alt="Image 2" style={{ width: '100%', maxHeight: '240px', objectFit: 'contain' }} />
                          </div>
                        )}
                      </div>
                    )}

                    {/* Status Update Form */}
                    <form onSubmit={handleUpdateStatus} style={{ backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      <div style={{ fontWeight: '800', fontSize: '0.86rem', color: '#0f2d5c' }}>
                        Review, Approval &amp; Implementation Status Update
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '10px' }}>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: '700', marginBottom: '4px' }}>Ticket Status</label>
                          <select
                            value={nextStatus}
                            onChange={(e) => setNextStatus(e.target.value)}
                            style={{ width: '100%', padding: '7px 10px', borderRadius: '6px', border: '1px solid #94a3b8', fontWeight: '700' }}
                          >
                            {WORKFLOW_STATUSES.map((s) => (
                              <option key={s} value={s}>{s}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: '700', marginBottom: '4px' }}>Implemented Version (e.g. v734)</label>
                          <input
                            type="text"
                            value={implementedVersion}
                            onChange={(e) => setImplementedVersion(e.target.value)}
                            placeholder="Optional version tag after testing"
                            style={{ width: '100%', padding: '7px 10px', borderRadius: '6px', border: '1px solid #94a3b8', boxSizing: 'border-box' }}
                          />
                        </div>
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: '700', marginBottom: '4px' }}>Admin / Developer Remarks</label>
                        <textarea
                          rows={2}
                          value={adminRemarks}
                          onChange={(e) => setAdminRemarks(e.target.value)}
                          placeholder="Add review notes, approval decision, or completion details..."
                          style={{ width: '100%', padding: '7px 10px', borderRadius: '6px', border: '1px solid #94a3b8', boxSizing: 'border-box', fontFamily: 'inherit' }}
                        />
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                        <button
                          type="submit"
                          disabled={savingUpdate}
                          style={{
                            backgroundColor: '#16a34a',
                            color: '#ffffff',
                            border: 'none',
                            borderRadius: '7px',
                            padding: '8px 18px',
                            fontWeight: '800',
                            fontSize: '0.84rem',
                            cursor: savingUpdate ? 'wait' : 'pointer',
                          }}
                        >
                          {savingUpdate ? 'Saving...' : 'Save Status & Audit Log'}
                        </button>
                      </div>
                    </form>

                    {/* Audit Trail */}
                    <div>
                      <div style={{ fontWeight: '800', fontSize: '0.84rem', color: '#0f2d5c', marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '5px' }}>
                        <Clock size={14} /> Complete Correction History &amp; Audit Trail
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
              })()
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default TicketManagementPanel;

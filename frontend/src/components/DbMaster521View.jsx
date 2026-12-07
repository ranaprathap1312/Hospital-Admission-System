import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { Database, Clock, Search, Download, Trash2, AlertTriangle, CheckCircle2 } from 'lucide-react';
import * as XLSX from 'xlsx';
import { getDbMasterRecords, deleteFromDbMaster } from '../utils/dbMasterStore';
import QuickDeleteModal from './QuickDeleteModal';

const formatInvoiceDateSlash = (dateStr) => {
  if (!dateStr) return '—';
  const s = String(dateStr).trim();
  if (!s || s === '—' || s === '-') return '—';
  const iso = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (iso) return `${iso[3].padStart(2, '0')}/${iso[2].padStart(2, '0')}/${iso[1]}`;
  const dmy = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (dmy) return `${dmy[1].padStart(2, '0')}/${dmy[2].padStart(2, '0')}/${dmy[3]}`;
  return s;
};

export default function DbMaster521View({ hideInnerBanner = false, onHeaderStatsChange = null }) {
  const [records, setRecords] = useState(() => getDbMasterRecords());
  const [searchTerm, setSearchTerm] = useState('');
  const [sectionFilter, setSectionFilter] = useState('ALL'); // 'ALL' | 'FORW_PENDING'
  const [selectedRowKeys, setSelectedRowKeys] = useState(() => new Set());
  const [deleteTargetRows, setDeleteTargetRows] = useState(null); // array of rows to delete
  const [isDeletingRow, setIsDeletingRow] = useState(false);
  const [deleteNotice, setDeleteNotice] = useState(null); // { type: 'success' | 'error', text: string }
  const [showInfoBanner, setShowInfoBanner] = useState(true);
  const [showQuickDeleteModal, setShowQuickDeleteModal] = useState(false);

  const getRowKey = (r) =>
    `${String(r?.billRegisterNo || '').trim().toUpperCase()}__${String(r?.invoiceNo || '').trim().toUpperCase()}`;

  const reloadRecords = useCallback(() => {
    setRecords(getDbMasterRecords());
  }, []);

  // STRICT DATABASE SEPARATION:
  // DB MASTER listens ONLY to its own independent storage/channel events — NEVER pulls or syncs from B1 or CMCHIS!
  useEffect(() => {
    reloadRecords();
    const onCustom = () => reloadRecords();
    const onStorage = (ev) => {
      if (!ev || ev.key === 'ghvdm_db_master_auto_save_v3_482') reloadRecords();
    };
    window.addEventListener('ghvdm_db_master_updated', onCustom);
    window.addEventListener('storage', onStorage);
    let bc = null;
    try {
      bc = new BroadcastChannel('ghvdm_db_master_sync');
      bc.onmessage = () => reloadRecords();
    } catch (e) {}
    return () => {
      window.removeEventListener('ghvdm_db_master_updated', onCustom);
      window.removeEventListener('storage', onStorage);
      try { if (bc) bc.close(); } catch (e) {}
    };
  }, [reloadRecords]);

  const isForwPending = (r) => {
    const sec = String(r?.assistantSection || '').trim().toLowerCase();
    return !sec || sec === 'pending' || sec === 'billing entry';
  };

  const summary = useMemo(() => {
    const all = records;
    const forwPend = all.filter((r) => isForwPending(r));
    const fwd = all.filter((r) => String(r.status || '').toLowerCase() === 'forwarded');
    const pend = all.filter((r) => String(r.status || '').toLowerCase() !== 'forwarded');
    return {
      totalCount: all.length,
      totalAmount: all.reduce((s, r) => s + (Number(r.invoiceAmount) || 0), 0),
      forwPendingCount: forwPend.length,
      forwPendingAmount: forwPend.reduce((s, r) => s + (Number(r.invoiceAmount) || 0), 0),
      forwardedCount: fwd.length,
      pendingCount: pend.length,
      pendingAmount: pend.reduce((s, r) => s + (Number(r.invoiceAmount) || 0), 0),
    };
  }, [records]);

  // Final Sorting Rule:
  // 1. Company Code-wise Grouping (alphabetical by Company Name, then Company Code)
  // 2. Inside each Company Group: No. of Days Pending DESC (highest pending days first)
  // 3. Tie-breaker: Invoice Number ASC (natural numeric ascending order)
  const sortedFilteredRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const filtered = records.filter((r) => {
      if (sectionFilter === 'FORW_PENDING' && !isForwPending(r)) return false;
      if (sectionFilter === 'FORWARDED' && String(r.status || '').toLowerCase() !== 'forwarded') return false;
      if (sectionFilter === 'PENDING' && String(r.status || '').toLowerCase() === 'forwarded') return false;
      if (!q) return true;
      return (
        String(r.slNo).includes(q) ||
        String(r.billRegisterNo || '').toLowerCase().includes(q) ||
        String(r.companyCode || '').toLowerCase().includes(q) ||
        String(r.companyName || '').toLowerCase().includes(q) ||
        String(r.invoiceNo || '').toLowerCase().includes(q) ||
        String(r.invoiceDate || '').toLowerCase().includes(q) ||
        String(r.assistantSection || '').toLowerCase().includes(q) ||
        String(r.status || '').toLowerCase().includes(q) ||
        String(r.forwardedDate || '').toLowerCase().includes(q)
      );
    });

    const sorted = [...filtered].sort((a, b) => {
      const compA = String(a.companyName || '').trim().toUpperCase();
      const compB = String(b.companyName || '').trim().toUpperCase();
      if (compA !== compB) return compA.localeCompare(compB);

      const codeA = String(a.companyCode || '').trim().toUpperCase();
      const codeB = String(b.companyCode || '').trim().toUpperCase();
      if (codeA !== codeB) return codeA.localeCompare(codeB, undefined, { numeric: true, sensitivity: 'base' });

      const daysA = Number(a.daysPending) || 0;
      const daysB = Number(b.daysPending) || 0;
      if (daysB !== daysA) return daysB - daysA; // Descending

      const invA = String(a.invoiceNo || '').trim();
      const invB = String(b.invoiceNo || '').trim();
      return invA.localeCompare(invB, undefined, { numeric: true, sensitivity: 'base' }); // Ascending
    });

    let running = 0;
    return sorted.map((r, idx) => {
      const amt = Number(r.invoiceAmount) || 0;
      running += amt;
      return {
        ...r,
        displaySlNo: idx + 1,
        displayRunningTotal: running,
      };
    });
  }, [records, searchTerm, sectionFilter]);

  const filteredRows = sortedFilteredRows;

  // Group counts for Company Code-wise group headers
  const companyGroupCounts = useMemo(() => {
    const map = new Map();
    for (const r of filteredRows) {
      const key = `${String(r.companyCode || '').trim().toUpperCase()}__${String(r.companyName || '').trim().toUpperCase()}`;
      map.set(key, (map.get(key) || 0) + 1);
    }
    return map;
  }, [filteredRows]);

  const filteredAmount = useMemo(
    () => filteredRows.reduce((s, r) => s + (Number(r.invoiceAmount) || 0), 0),
    [filteredRows]
  );

  const handleDownloadExcel = useCallback(() => {
    const exportData = filteredRows.map((r) => ({
      'Sl.No': r.displaySlNo,
      'Bill Register No': r.billRegisterNo,
      'Company Code': r.companyCode,
      'Company Name': r.companyName,
      'Invoice Number': r.invoiceNo,
      'Invoice Date': r.invoiceDate,
      'Invoice Amount (₹)': r.invoiceAmount,
      'Running Total (₹)': r.displayRunningTotal,
      'Number of Days Pending': r.daysPending,
      'Forwarded Date': r.forwardedDate || '—',
    }));
    const ws = XLSX.utils.json_to_sheet(exportData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'DB_Master');
    XLSX.writeFile(wb, `DB_Master_${filteredRows.length}_Bills.xlsx`);
  }, [filteredRows]);

  useEffect(() => {
    if (typeof onHeaderStatsChange === 'function') {
      onHeaderStatsChange({
        totalCount: summary.totalCount,
        filteredCount: filteredRows.length,
        totalAmount: summary.totalAmount,
      });
    }
  }, [summary.totalCount, summary.totalAmount, filteredRows.length, onHeaderStatsChange]);

  useEffect(() => {
    const onExportTrigger = () => handleDownloadExcel();
    window.addEventListener('ghvdm_db_master_export_excel', onExportTrigger);
    return () => window.removeEventListener('ghvdm_db_master_export_excel', onExportTrigger);
  }, [handleDownloadExcel]);

  const allVisibleSelected = useMemo(
    () => filteredRows.length > 0 && filteredRows.every((r) => selectedRowKeys.has(getRowKey(r))),
    [filteredRows, selectedRowKeys]
  );

  const selectedRowsList = useMemo(
    () => filteredRows.filter((r) => selectedRowKeys.has(getRowKey(r))),
    [filteredRows, selectedRowKeys]
  );

  const toggleSelectAllVisible = () => {
    setSelectedRowKeys((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        filteredRows.forEach((r) => next.delete(getRowKey(r)));
      } else {
        filteredRows.forEach((r) => next.add(getRowKey(r)));
      }
      return next;
    });
  };

  const toggleSelectSingleRow = (row) => {
    const k = getRowKey(row);
    setSelectedRowKeys((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  };

  // STRICT INDEPENDENT DELETE:
  // Deletes ONLY from DB MASTER — Auto Save Registry.
  // NEVER touches B1 Dashboard, CMCHIS Dashboard, or their databases.
  const handleConfirmDeleteRows = async () => {
    if (!Array.isArray(deleteTargetRows) || deleteTargetRows.length === 0 || isDeletingRow) return;
    setIsDeletingRow(true);
    setDeleteNotice(null);
    const rows = deleteTargetRows;
    try {
      const { records: nextRecords } = deleteFromDbMaster(rows);
      setRecords(nextRecords);
      setSelectedRowKeys((prev) => {
        const next = new Set(prev);
        rows.forEach((r) => next.delete(getRowKey(r)));
        return next;
      });
      setDeleteTargetRows(null);

      setDeleteNotice({
        type: 'success',
        text:
          rows.length === 1
            ? `✅ Bill ${rows[0].billRegisterNo} (Invoice: ${rows[0].invoiceNo}) permanently deleted from DB MASTER only. B1 & CMCHIS databases are unaffected. Re-entry is now allowed in Billing Entry.`
            : `✅ ${rows.length} Bills permanently deleted from DB MASTER only. B1 & CMCHIS databases are unaffected. Re-entry is now allowed in Billing Entry.`
      });
    } catch (err) {
      setDeleteNotice({
        type: 'error',
        text: 'Failed to delete from DB MASTER. Please retry.'
      });
      setDeleteTargetRows(null);
    } finally {
      setIsDeletingRow(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', height: '100%', padding: hideInnerBanner ? '0.45rem 0.65rem' : '0.85rem 1rem', backgroundColor: '#f1f5f9', overflowY: 'auto' }}>
      {deleteNotice && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            padding: '0.55rem 0.9rem',
            borderRadius: '0.5rem',
            backgroundColor: deleteNotice.type === 'success' ? '#dcfce7' : '#fee2e2',
            border: `1.5px solid ${deleteNotice.type === 'success' ? '#22c55e' : '#ef4444'}`,
            color: deleteNotice.type === 'success' ? '#14532d' : '#991b1b',
            fontWeight: '800',
            fontSize: '0.82rem'
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
            {deleteNotice.type === 'success' ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
            {deleteNotice.text}
          </span>
          <button
            type="button"
            onClick={() => setDeleteNotice(null)}
            style={{ border: 'none', background: 'transparent', fontWeight: '900', cursor: 'pointer', color: 'inherit', fontSize: '0.9rem' }}
          >
            ✕
          </button>
        </div>
      )}
      {/* Independent Database Info Banner */}
      {showInfoBanner && !deleteNotice && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            padding: '0.45rem 0.85rem',
            borderRadius: '0.5rem',
            backgroundColor: '#dcfce7',
            border: '1.5px solid #22c55e',
            color: '#14532d',
            fontWeight: '800',
            fontSize: '0.82rem'
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
            <CheckCircle2 size={16} color="#16a34a" />
            DB MASTER — Auto Save Registry : All bills entered through Billing Entry are saved here (Independent Database).
          </span>
          <button
            type="button"
            onClick={() => setShowInfoBanner(false)}
            style={{ border: 'none', backgroundColor: '#dc2626', color: '#ffffff', borderRadius: '0.3rem', width: '22px', height: '22px', fontWeight: '900', cursor: 'pointer', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
            title="Dismiss"
          >
            ✕
          </button>
        </div>
      )}

      {/* Header Banner (Hidden when merged into unified single-row top header) */}
      {!hideInnerBanner && (
      <div style={{ background: 'linear-gradient(135deg, #0f294a 0%, #1d4ed8 100%)', color: '#ffffff', borderRadius: '0.75rem', padding: '0.85rem 1.2rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', boxShadow: '0 4px 12px rgba(15, 41, 74, 0.2)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div style={{ position: 'relative', backgroundColor: 'rgba(255,255,255,0.16)', padding: '0.5rem', borderRadius: '0.55rem', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
            <Database size={24} color="#ffffff" />
            <Clock size={12} color="#0f294a" style={{ position: 'absolute', right: 3, bottom: 3, backgroundColor: '#ffffff', borderRadius: '50%' }} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: '900', color: '#ffffff' }}>DB MASTER — Auto Save Registry ({summary.totalCount} Bills)</h2>
              <span style={{ fontSize: '0.68rem', fontWeight: '900', backgroundColor: '#16a34a', color: '#ffffff', padding: '0.15rem 0.55rem', borderRadius: '999px' }}>
                Independent Database
              </span>
            </div>
            <div style={{ fontSize: '0.76rem', color: '#dbeafe', fontWeight: '600', marginTop: '0.15rem' }}>
              Billing Entry Independent Database • Separate from B1 &amp; CMCHIS Dashboards
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={handleDownloadExcel}
          style={{ padding: '0.48rem 0.95rem', borderRadius: '0.45rem', border: 'none', backgroundColor: '#059669', color: '#ffffff', fontWeight: '800', fontSize: '0.8rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.35rem', boxShadow: '0 2px 6px rgba(5, 150, 105, 0.35)' }}
        >
          <Download size={15} /> Download Excel ({filteredRows.length})
        </button>
      </div>
      )}

      {/* KPI Summary Cards (B1 & B4 cards permanently removed) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.6rem' }}>
        <div style={{ backgroundColor: '#ffffff', border: '1px solid #cbd5e1', borderLeft: '4px solid #0f294a', borderRadius: '0.55rem', padding: '0.6rem 0.85rem' }}>
          <div style={{ fontSize: '0.68rem', fontWeight: '800', color: '#64748b' }}>TOTAL BILLS (DB MASTER)</div>
          <div style={{ fontSize: '1.35rem', fontWeight: '900', color: '#0f172a' }}>{summary.totalCount}</div>
        </div>
        <div style={{ backgroundColor: '#ffffff', border: '1px solid #cbd5e1', borderLeft: '4px solid #2563eb', borderRadius: '0.55rem', padding: '0.6rem 0.85rem' }}>
          <div style={{ fontSize: '0.68rem', fontWeight: '800', color: '#64748b' }}>TOTAL INVOICE AMOUNT</div>
          <div style={{ fontSize: '1.25rem', fontWeight: '900', color: '#1d4ed8' }}>₹{summary.totalAmount.toLocaleString('en-IN')}</div>
        </div>
        <div style={{ backgroundColor: '#f5f3ff', border: '1px solid #c4b5fd', borderLeft: '4px solid #7c3aed', borderRadius: '0.55rem', padding: '0.6rem 0.85rem' }}>
          <div style={{ fontSize: '0.68rem', fontWeight: '800', color: '#5b21b6' }}>FORW-PENDING (TO BE FORWARDED)</div>
          <div style={{ fontSize: '1.1rem', fontWeight: '900', color: '#6d28d9' }}>{summary.forwPendingCount} • ₹{summary.forwPendingAmount.toLocaleString('en-IN')}</div>
        </div>
        <div style={{ backgroundColor: '#fff7ed', border: '1px solid #fed7aa', borderLeft: '4px solid #ea580c', borderRadius: '0.55rem', padding: '0.6rem 0.85rem' }}>
          <div style={{ fontSize: '0.68rem', fontWeight: '800', color: '#9a3412' }}>PENDING BILLS</div>
          <div style={{ fontSize: '1.1rem', fontWeight: '900', color: '#c2410c' }}>{summary.pendingCount} • ₹{summary.pendingAmount.toLocaleString('en-IN')}</div>
        </div>
      </div>

      {/* Search & Filter Bar (B1 & B4 filter buttons permanently removed) */}
      <div style={{ backgroundColor: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '0.55rem', padding: '0.5rem 0.75rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
        <div style={{ position: 'relative', flex: '1 1 260px' }}>
          <Search size={15} style={{ position: 'absolute', left: '0.65rem', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by Bill No. / Company Code / Company Name / Invoice No..."
            style={{ width: '100%', padding: '0.42rem 0.7rem 0.42rem 2rem', borderRadius: '0.4rem', border: '1.5px solid #cbd5e1', fontSize: '0.82rem' }}
          />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
          {[
            { id: 'ALL', label: `All (${summary.totalCount})` },
            { id: 'FORW_PENDING', label: `Forw-Pending (${summary.forwPendingCount})` },
          ].map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => setSectionFilter(btn.id)}
              style={{
                padding: '0.32rem 0.65rem',
                borderRadius: '0.38rem',
                border: sectionFilter === btn.id ? 'none' : '1px solid #cbd5e1',
                backgroundColor: sectionFilter === btn.id ? '#1e3a8a' : '#f8fafc',
                color: sectionFilter === btn.id ? '#ffffff' : '#334155',
                fontWeight: '800',
                fontSize: '0.75rem',
                cursor: 'pointer',
              }}
            >
              {btn.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setShowQuickDeleteModal(true)}
            style={{
              padding: '0.32rem 0.72rem',
              borderRadius: '0.38rem',
              border: '1.5px solid #dc2626',
              backgroundColor: '#fef2f2',
              color: '#b91c1c',
              fontWeight: '900',
              fontSize: '0.75rem',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.3rem',
            }}
            title="Quick Delete / Search Delete (Continuous Keyboard Delete)"
          >
            <Trash2 size={13} /> QUICK DELETE
          </button>
          {selectedRowsList.length > 0 && (
            <button
              type="button"
              onClick={() => setDeleteTargetRows(selectedRowsList)}
              style={{
                padding: '0.32rem 0.7rem',
                borderRadius: '0.38rem',
                border: '1px solid #dc2626',
                backgroundColor: '#dc2626',
                color: '#ffffff',
                fontWeight: '900',
                fontSize: '0.75rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.3rem',
              }}
            >
              <Trash2 size={13} /> Delete Selected ({selectedRowsList.length})
            </button>
          )}
          <span style={{ fontSize: '0.76rem', fontWeight: '800', color: '#475569', marginLeft: '0.35rem' }}>
            Showing {filteredRows.length} • ₹{filteredAmount.toLocaleString('en-IN')}
          </span>
        </div>
      </div>

      {/* Standalone DB Master Table */}
      <div style={{ backgroundColor: '#ffffff', border: '1.5px solid #cbd5e1', borderRadius: '0.6rem', overflow: 'auto', flex: '1 1 auto', minHeight: '420px' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
          <thead style={{ position: 'sticky', top: 0, zIndex: 2, backgroundColor: '#0f294a', color: '#ffffff' }}>
            <tr>
              <th style={{ padding: '0.55rem 0.45rem', textAlign: 'center', width: '36px', borderRight: '1px solid rgba(255,255,255,0.15)' }}>
                <input
                  type="checkbox"
                  checked={allVisibleSelected}
                  onChange={toggleSelectAllVisible}
                  title="Select / Deselect All"
                  style={{ width: '15px', height: '15px', cursor: 'pointer', accentColor: '#3b82f6' }}
                />
              </th>
              <th style={{ padding: '0.55rem 0.45rem', textAlign: 'center', borderRight: '1px solid rgba(255,255,255,0.15)' }}>Sl.No</th>
              <th style={{ padding: '0.55rem 0.5rem', textAlign: 'left', borderRight: '1px solid rgba(255,255,255,0.15)' }}>Bill Register No</th>
              <th style={{ padding: '0.55rem 0.45rem', textAlign: 'center', borderRight: '1px solid rgba(255,255,255,0.15)' }}>Company Code</th>
              <th style={{ padding: '0.55rem 0.55rem', textAlign: 'left', borderRight: '1px solid rgba(255,255,255,0.15)' }}>Company Name</th>
              <th className="invoice-no-th" style={{ padding: '0.55rem 0.5rem', textAlign: 'center', borderRight: '1px solid rgba(255,255,255,0.15)' }}>Invoice No ↑</th>
              <th style={{ padding: '0.55rem 0.5rem', textAlign: 'center', borderRight: '1px solid rgba(255,255,255,0.15)' }}>Invoice Date</th>
              <th style={{ padding: '0.55rem 0.55rem', textAlign: 'right', borderRight: '1px solid rgba(255,255,255,0.15)' }}>Invoice Amount (₹)</th>
              <th style={{ padding: '0.55rem 0.55rem', textAlign: 'right', borderRight: '1px solid rgba(255,255,255,0.15)' }}>Running Total (₹)</th>
              <th style={{ padding: '0.55rem 0.45rem', textAlign: 'center', borderRight: '1px solid rgba(255,255,255,0.15)', color: '#fef08a' }}>No. of Days Pending ↓</th>
              <th style={{ padding: '0.55rem 0.5rem', textAlign: 'center' }}>Forwarded Date</th>
            </tr>
          </thead>
          <tbody>
            {filteredRows.length === 0 ? (
              <tr>
                <td colSpan={11} style={{ padding: '2rem', textAlign: 'center', color: '#64748b', fontWeight: '700' }}>
                  No matching records found in DB Master.
                </td>
              </tr>
            ) : (
              filteredRows.map((r, idx) => {
                const isFwd = String(r.status || '').toLowerCase() === 'forwarded';
                const isUnforwardedPortal = isForwPending(r);
                const isSelected = selectedRowKeys.has(getRowKey(r));
                const groupKey = `${String(r.companyCode || '').trim().toUpperCase()}__${String(r.companyName || '').trim().toUpperCase()}`;
                const prevGroupKey = idx > 0
                  ? `${String(filteredRows[idx - 1].companyCode || '').trim().toUpperCase()}__${String(filteredRows[idx - 1].companyName || '').trim().toUpperCase()}`
                  : null;
                const showGroupHeader = groupKey !== prevGroupKey;
                const groupCount = companyGroupCounts.get(groupKey) || 1;
                return (
                  <React.Fragment key={`${r.displaySlNo}-${r.billRegisterNo}-${r.invoiceNo}`}>
                    {showGroupHeader && (
                      <tr style={{ backgroundColor: '#e0edff', borderTop: '1.5px solid #93c5fd', borderBottom: '1px solid #bfdbfe' }}>
                        <td colSpan={11} style={{ padding: '0.32rem 0.65rem', fontWeight: '900', fontSize: '0.78rem', color: '#0f294a' }}>
                          ▼ {r.companyCode} — {r.companyName} <span style={{ color: '#1d4ed8', fontWeight: '800', marginLeft: '0.35rem' }}>({groupCount} {groupCount === 1 ? 'Bill' : 'Bills'})</span>
                        </td>
                      </tr>
                    )}
                    <tr
                      style={{
                        backgroundColor: isSelected ? '#eff6ff' : (isUnforwardedPortal ? '#fef9c3' : (idx % 2 === 0 ? '#ffffff' : '#f8fafc')),
                        borderBottom: isUnforwardedPortal ? '1.5px solid #f59e0b' : '1px solid #e2e8f0'
                      }}
                    >
                      <td style={{ padding: '0.38rem 0.45rem', textAlign: 'center' }}>
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectSingleRow(r)}
                          style={{ width: '15px', height: '15px', cursor: 'pointer', accentColor: '#2563eb' }}
                        />
                      </td>
                      <td style={{ padding: '0.38rem 0.45rem', textAlign: 'center', fontWeight: '700', color: '#475569' }}>{r.displaySlNo}</td>
                      <td style={{ padding: '0.38rem 0.5rem', fontWeight: '800', color: '#0f172a', whiteSpace: 'nowrap' }}>{r.billRegisterNo}</td>
                      <td style={{ padding: '0.38rem 0.45rem', textAlign: 'center' }}>
                        <span style={{ backgroundColor: '#e0e7ff', color: '#3730a3', padding: '0.1rem 0.42rem', borderRadius: '0.28rem', fontWeight: '800', fontSize: '0.73rem' }}>
                          {r.companyCode}
                        </span>
                      </td>
                      <td style={{ padding: '0.38rem 0.55rem', fontWeight: '700', color: '#1e293b' }}>{r.companyName}</td>
                      <td style={{ padding: '0.38rem 0.5rem', textAlign: 'center', whiteSpace: 'nowrap' }}>
                        <span className="invoice-no">{r.invoiceNo || '—'}</span>
                      </td>
                      <td style={{ padding: '0.38rem 0.5rem', textAlign: 'center', whiteSpace: 'nowrap' }}>
                        <span className="invoice-date">{formatInvoiceDateSlash(r.invoiceDate)}</span>
                      </td>
                      <td style={{ padding: '0.38rem 0.55rem', textAlign: 'right', fontWeight: '800', color: '#0f172a', whiteSpace: 'nowrap' }}>
                        ₹{(Number(r.invoiceAmount) || 0).toLocaleString('en-IN')}
                      </td>
                      <td style={{ padding: '0.38rem 0.55rem', textAlign: 'right', fontWeight: '700', color: '#4338ca', whiteSpace: 'nowrap' }}>
                        ₹{(Number(r.displayRunningTotal) || 0).toLocaleString('en-IN')}
                      </td>
                      <td style={{ padding: '0.38rem 0.45rem', textAlign: 'center', fontWeight: '800', color: r.daysPending > 300 ? '#b91c1c' : '#0f766e' }}>
                        {r.daysPending}
                      </td>
                      <td style={{ padding: '0.38rem 0.5rem', textAlign: 'center', whiteSpace: 'nowrap', fontSize: '0.74rem', fontWeight: '700', color: isFwd ? '#166534' : '#94a3b8' }}>
                        {r.forwardedDate || '—'}
                      </td>
                    </tr>
                  </React.Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Footer Sorting Rule & Verification Strip */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', backgroundColor: '#fffbeb', border: '1px solid #fde68a', borderRadius: '0.5rem', padding: '0.4rem 0.8rem', fontSize: '0.74rem', fontWeight: '800', color: '#78350f' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
          <span style={{ backgroundColor: '#dc2626', color: '#ffffff', padding: '0.1rem 0.45rem', borderRadius: '0.25rem', fontSize: '0.7rem' }}>Sorting Rule</span>
          1. No. of Days Pending ↓ (Descending) • 2. Same Days → Invoice No ↑ (Ascending) • 3. Company Code-wise Grouping
        </span>
        <span style={{ color: '#0f294a' }}>Showing {filteredRows.length} Bills • Grand Total: ₹{filteredAmount.toLocaleString('en-IN')}</span>
      </div>

      {/* Delete Confirmation Modal (DB MASTER ONLY — Strict Independent Database) */}
      {Array.isArray(deleteTargetRows) && deleteTargetRows.length > 0 && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 100001,
            backgroundColor: 'rgba(15, 23, 42, 0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem'
          }}
        >
          <div style={{ width: '100%', maxWidth: '540px', backgroundColor: '#ffffff', borderRadius: '0.85rem', border: '2px solid #dc2626', padding: '1.35rem', boxShadow: '0 20px 45px rgba(15, 23, 42, 0.3)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', color: '#dc2626', fontWeight: '900', fontSize: '1.08rem', marginBottom: '0.75rem' }}>
              <AlertTriangle size={22} />
              <span>Confirm Permanent Delete ({deleteTargetRows.length} {deleteTargetRows.length === 1 ? 'Bill' : 'Bills'})</span>
            </div>
            <div style={{ backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '0.5rem', padding: '0.75rem 0.9rem', marginBottom: '0.75rem', fontSize: '0.82rem', color: '#1e293b', lineHeight: 1.5 }}>
              <p style={{ margin: '0 0 0.45rem', fontWeight: '700' }}>
                Are you sure you want to permanently delete the selected {deleteTargetRows.length === 1 ? 'bill' : 'bills'} from the <strong>DB MASTER — Auto Save Registry</strong>?
              </p>
              <p style={{ margin: '0 0 0.45rem', color: '#991b1b', fontWeight: '700' }}>
                Important: This action will permanently delete {deleteTargetRows.length === 1 ? 'this record' : 'these records'} from the DB MASTER database only. It will not affect the B1 Dashboard or CMCHIS Dashboard or their respective databases.
              </p>
              <p style={{ margin: 0, color: '#166534', fontWeight: '700' }}>
                After deletion, {deleteTargetRows.length === 1 ? 'this bill' : 'these bills'} can be entered again through Billing Entry.
              </p>
            </div>
            <div style={{ backgroundColor: '#fffbeb', border: '1px solid #fde68a', borderRadius: '0.5rem', padding: '0.75rem 0.9rem', marginBottom: '0.85rem', fontSize: '0.8rem', color: '#451a03', lineHeight: 1.55 }}>
              <p style={{ margin: '0 0 0.4rem', fontWeight: '700' }}>
                தேர்வு செய்யப்பட்ட பில் விவரத்தை <strong>DB MASTER — Auto Save Registry</strong>-யிலிருந்து நிரந்தரமாக நீக்க விரும்புகிறீர்களா?
              </p>
              <p style={{ margin: '0 0 0.4rem', color: '#991b1b', fontWeight: '700' }}>
                முக்கிய குறிப்பு: இந்த நீக்கம் DB MASTER தனிப்பட்ட டேட்டாபேஸில் மட்டுமே செயல்படும். B1 Dashboard மற்றும் CMCHIS Dashboard அல்லது அவற்றின் தனிப்பட்ட டேட்டாபேஸ்களில் உள்ள எந்தவொரு பதிவும் பாதிக்கப்படாது.
              </p>
              <p style={{ margin: 0, color: '#166534', fontWeight: '700' }}>
                இந்தப் பதிவு நீக்கப்பட்ட பிறகு, அதே பில் விவரத்தை Billing Entry மூலம் மீண்டும் பதிவு செய்ய அனுமதிக்கப்படும்.
              </p>
            </div>
            {deleteTargetRows.length === 1 ? (
              <div style={{ backgroundColor: '#fef2f2', border: '1px solid #fecaca', borderRadius: '0.5rem', padding: '0.6rem 0.85rem', marginBottom: '1rem', fontSize: '0.82rem', color: '#7f1d1d', display: 'grid', rowGap: '0.2rem' }}>
                <div><strong>Bill Register No:</strong> {deleteTargetRows[0].billRegisterNo}</div>
                <div><strong>Company:</strong> {deleteTargetRows[0].companyCode} — {deleteTargetRows[0].companyName}</div>
                <div><strong>Invoice No:</strong> {deleteTargetRows[0].invoiceNo}</div>
                <div><strong>Invoice Amount:</strong> ₹{(Number(deleteTargetRows[0].invoiceAmount) || 0).toLocaleString('en-IN')}</div>
              </div>
            ) : (
              <div style={{ backgroundColor: '#fef2f2', border: '1px solid #fecaca', borderRadius: '0.5rem', padding: '0.6rem 0.85rem', marginBottom: '1rem', fontSize: '0.8rem', color: '#7f1d1d', maxHeight: '120px', overflowY: 'auto' }}>
                {deleteTargetRows.slice(0, 10).map((row) => (
                  <div key={getRowKey(row)}>• {row.billRegisterNo} — {row.companyCode} — {row.invoiceNo} (₹{(Number(row.invoiceAmount) || 0).toLocaleString('en-IN')})</div>
                ))}
                {deleteTargetRows.length > 10 && <div style={{ fontWeight: '800', marginTop: '0.25rem' }}>… and {deleteTargetRows.length - 10} more bills</div>}
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
              <button
                type="button"
                disabled={isDeletingRow}
                onClick={() => setDeleteTargetRows(null)}
                style={{ padding: '0.5rem 1rem', borderRadius: '0.45rem', border: '1.5px solid #cbd5e1', backgroundColor: '#f8fafc', color: '#334155', fontWeight: '800', cursor: 'pointer' }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeletingRow}
                onClick={handleConfirmDeleteRows}
                style={{ padding: '0.5rem 1.15rem', borderRadius: '0.45rem', border: 'none', backgroundColor: '#dc2626', color: '#ffffff', fontWeight: '900', cursor: isDeletingRow ? 'not-allowed' : 'pointer', opacity: isDeletingRow ? 0.7 : 1 }}
              >
                {isDeletingRow ? 'Deleting...' : 'Yes, Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
      <QuickDeleteModal
        isOpen={showQuickDeleteModal}
        onClose={() => {
          setShowQuickDeleteModal(false);
          reloadRecords();
        }}
        liveBills={records}
        deletedByLabel="DB MASTER"
        dbMasterOnly={true}
        onBillDeleted={() => {
          reloadRecords();
        }}
      />
    </div>
  );
}

import React, { useState, useEffect, useMemo } from 'react';
import {
  Search, RotateCcw, FileSpreadsheet, FileText, Printer, Calendar,
  BedDouble, ChevronsLeft, ChevronLeft, ChevronRight, ChevronsRight, ClipboardList
} from 'lucide-react';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { WARD_MASTER_14, mapToCanonicalWard } from '../../utils/activePatientsHelper';
import tnLogo from '../../../asserts/tn_logo.jpg';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'https://api.ghvdm.org';

const getTodayIso = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().split('T')[0];
};

const getMonthStartIso = () => {
  const today = getTodayIso();
  return `${today.slice(0, 8)}01`;
};

const parseDateRobust = (dateStr) => {
  if (!dateStr) return null;
  const s = String(dateStr).trim();
  const dmy = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (dmy) return new Date(parseInt(dmy[3], 10), parseInt(dmy[2], 10) - 1, parseInt(dmy[1], 10));
  const ymd = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (ymd) return new Date(parseInt(ymd[1], 10), parseInt(ymd[2], 10) - 1, parseInt(ymd[3], 10));
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
};

const formatDMY = (dateStr) => {
  const d = parseDateRobust(dateStr);
  if (!d) return '';
  return `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
};

const computeStayDays = (admDateStr, endDateStr) => {
  const adm = parseDateRobust(admDateStr);
  const end = parseDateRobust(endDateStr) || new Date();
  if (!adm) return 1;
  const msPerDay = 24 * 60 * 60 * 1000;
  const utcAdm = Date.UTC(adm.getFullYear(), adm.getMonth(), adm.getDate());
  const utcEnd = Date.UTC(end.getFullYear(), end.getMonth(), end.getDate());
  const diff = Math.round((utcEnd - utcAdm) / msPerDay);
  return Math.max(1, diff);
};

const getIpKey = (p) => String(p.ipNo || p.ipNumber || p.patientId || '').trim();

const isMlcPatient = (p) => {
  const raw = String(p.caseType || p.mlcStatus || p.mlc || p.isMlc || '').trim().toUpperCase();
  if (!raw) return false;
  if (raw.includes('NON')) return false;
  return raw === 'MLC' || raw === 'YES' || raw === 'TRUE' || raw.startsWith('MLC');
};

// Numeric-aware DESCENDING comparison preserving exact original IP No. format (e.g. 2026-5000, 2026-4999...)
const compareIpDescending = (a, b) => {
  const ipA = getIpKey(a);
  const ipB = getIpKey(b);
  const numsA = ipA.match(/\d+/g)?.map((n) => parseInt(n, 10)) || [];
  const numsB = ipB.match(/\d+/g)?.map((n) => parseInt(n, 10)) || [];
  const maxLen = Math.max(numsA.length, numsB.length);
  for (let i = 0; i < maxLen; i++) {
    const va = numsA[i] ?? -1;
    const vb = numsB[i] ?? -1;
    if (va !== vb) return vb - va; // Descending
  }
  return ipB.localeCompare(ipA, undefined, { numeric: true, sensitivity: 'base' });
};

export default function DischargeListIpWiseReport({ onOpenPatientDetails }) {
  const [fromDate, setFromDate] = useState(getMonthStartIso());
  const [toDate, setToDate] = useState(getTodayIso());
  const [selectedWard, setSelectedWard] = useState('All Wards');
  const [selectedDischargeType, setSelectedDischargeType] = useState('All');

  const [appliedFrom, setAppliedFrom] = useState(getMonthStartIso());
  const [appliedTo, setAppliedTo] = useState(getTodayIso());
  const [appliedWard, setAppliedWard] = useState('All Wards');
  const [appliedType, setAppliedType] = useState('All');

  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const rowsPerPage = 10;

  const fetchAllRecords = async (startStr, endStr) => {
    setLoading(true);
    setError('');
    try {
      const [admRes, disRes] = await Promise.all([
        fetch(`${API_BASE_URL}/api/patients/master-admissions/by-date-range?startDate=${startStr}&endDate=${endStr}`),
        fetch(`${API_BASE_URL}/api/patients/discharge-entries/by-date-range?startDate=${startStr}&endDate=${endStr}`)
      ]);

      const admList = admRes.ok ? await admRes.json() : [];
      const disList = disRes.ok ? await disRes.json() : [];

      // Merge by IP Number so every IP in the continuous sequence appears once,
      // with Discharge Date populated if discharged and "Discharge Pending" if still active.
      const mergedMap = new Map();

      (Array.isArray(admList) ? admList : []).forEach((p) => {
        const key = getIpKey(p);
        if (!key) return;
        mergedMap.set(key, { ...p });
      });

      (Array.isArray(disList) ? disList : []).forEach((d) => {
        const key = getIpKey(d);
        if (!key) return;
        const existing = mergedMap.get(key) || {};
        mergedMap.set(key, {
          ...existing,
          ...d,
          admissionDate: existing.admissionDate || d.admissionDate || d.dateOfAdmission || existing.createdAt || d.createdAt,
          age: d.age ?? existing.age,
          caseType: d.caseType || existing.caseType,
          dischargeDate: d.dischargeDate || d.documentCompletedDate || existing.dischargeDate || existing.documentCompletedDate
        });
      });

      setRecords(Array.from(mergedMap.values()));
    } catch (err) {
      setError(err.message || 'Unable to load discharge summary records.');
      setRecords([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAllRecords(appliedFrom, appliedTo);
  }, []);

  const dischargeTypeOptions = useMemo(() => {
    const set = new Set([
      'Discharged',
      'Discharge Pending',
      'Normal',
      'General Side Discharge',
      'Maternity Discharge',
      'MLC Discharge',
      'Insurance Discharge',
      'Referred',
      'AMA',
      'Absconded',
      'Death'
    ]);
    records.forEach((p) => {
      const dt = String(p.dischargeType || p.outcome || '').trim();
      if (dt) set.add(dt);
    });
    return Array.from(set);
  }, [records]);

  const wardOptions = useMemo(() => {
    const set = new Set(WARD_MASTER_14);
    records.forEach((p) => {
      const w = mapToCanonicalWard(p.dischargeWard || p.admissionWard || p.wardName || p.ward, p.gender || p.sex);
      if (w) set.add(w);
    });
    return Array.from(set);
  }, [records]);

  const filteredSorted = useMemo(() => {
    return (records || [])
      .filter((p) => {
        if (appliedWard !== 'All Wards') {
          const w = mapToCanonicalWard(p.dischargeWard || p.admissionWard || p.wardName || p.ward, p.gender || p.sex) || '';
          const rawW = String(p.dischargeWard || p.admissionWard || p.wardName || p.ward || '').trim();
          if (w !== appliedWard && rawW !== appliedWard) return false;
        }
        const isDischarged = Boolean(p.dischargeDate || p.documentCompletedDate);
        if (appliedType !== 'All') {
          if (appliedType === 'Discharged') {
            if (!isDischarged) return false;
          } else if (appliedType === 'Discharge Pending') {
            if (isDischarged) return false;
          } else {
            const dt = String(p.dischargeType || p.outcome || '').trim().toLowerCase();
            if (!dt.includes(appliedType.toLowerCase())) return false;
          }
        }
        return true;
      })
      .sort(compareIpDescending);
  }, [records, appliedWard, appliedType]);

  const counts = useMemo(() => {
    let discharged = 0;
    let pending = 0;
    filteredSorted.forEach((p) => {
      if (p.dischargeDate || p.documentCompletedDate) discharged++;
      else pending++;
    });
    return { total: filteredSorted.length, discharged, pending };
  }, [filteredSorted]);

  const totalPages = Math.max(1, Math.ceil(filteredSorted.length / rowsPerPage));
  const safePage = Math.min(currentPage, totalPages);
  const startIdx = (safePage - 1) * rowsPerPage;
  const pageRows = filteredSorted.slice(startIdx, startIdx + rowsPerPage);

  const handleSearch = (e) => {
    if (e && e.preventDefault) e.preventDefault();
    setAppliedFrom(fromDate);
    setAppliedTo(toDate);
    setAppliedWard(selectedWard);
    setAppliedType(selectedDischargeType);
    setCurrentPage(1);
    fetchAllRecords(fromDate, toDate);
  };

  const handleClear = () => {
    const defFrom = getMonthStartIso();
    const defTo = getTodayIso();
    setFromDate(defFrom);
    setToDate(defTo);
    setSelectedWard('All Wards');
    setSelectedDischargeType('All');
    setAppliedFrom(defFrom);
    setAppliedTo(defTo);
    setAppliedWard('All Wards');
    setAppliedType('All');
    setCurrentPage(1);
    fetchAllRecords(defFrom, defTo);
  };

  const getRowExportData = () => filteredSorted.map((p, idx) => {
    const disDate = p.dischargeDate || p.documentCompletedDate;
    const admDate = p.admissionDate || p.dateOfAdmission || p.createdAt;
    const isDischarged = Boolean(disDate);
    return {
      'Sl.No.': idx + 1,
      'IP Number': getIpKey(p) || '—',
      'Discharge Date': isDischarged ? formatDMY(disDate) : 'Discharge Pending',
      'No. of Days': computeStayDays(admDate, isDischarged ? disDate : getTodayIso()),
      'Patient Name': p.patientName || p.name || '—',
      'Age': p.age !== null && p.age !== undefined && String(p.age).trim() !== '' ? String(p.age) : '—',
      'MLC / Non-MLC': isMlcPatient(p) ? 'MLC' : 'Non-MLC'
    };
  });

  const handleExportExcel = () => {
    const rows = getRowExportData();
    if (!rows.length) return;
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Discharge_Summary_IP_Wise');
    XLSX.writeFile(wb, `GHVDM_Discharge_Summary_IP_Wise_${appliedFrom}_to_${appliedTo}.xlsx`);
  };

  const handleExportPDF = () => {
    const rows = getRowExportData();
    if (!rows.length) return;
    const doc = new jsPDF('p', 'mm', 'a4');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text('GOVERNMENT HOSPITAL, VIRUDHACHALAM', 105, 12, { align: 'center' });
    doc.setFontSize(10.5);
    doc.text(`Discharge Summary Report – IP Wise (${formatDMY(appliedFrom)} to ${formatDMY(appliedTo)})`, 105, 18, { align: 'center' });
    doc.setFontSize(9);
    doc.text(`Total: ${counts.total}  |  Discharged: ${counts.discharged}  |  Pending: ${counts.pending}`, 105, 24, { align: 'center' });
    autoTable(doc, {
      startY: 28,
      head: [['Sl.No.', 'IP Number', 'Discharge Date', 'No. of Days', 'Patient Name', 'Age', 'MLC / Non-MLC']],
      body: rows.map((r) => [r['Sl.No.'], r['IP Number'], r['Discharge Date'], r['No. of Days'], r['Patient Name'], r['Age'], r['MLC / Non-MLC']]),
      styles: { fontSize: 8.5, cellPadding: 2.2 },
      headStyles: { fillColor: [13, 71, 161], textColor: 255, fontStyle: 'bold' },
      columnStyles: {
        0: { halign: 'center', cellWidth: 14 },
        1: { halign: 'center', cellWidth: 30 },
        2: { halign: 'center', cellWidth: 32 },
        3: { halign: 'center', cellWidth: 20 },
        4: { halign: 'left' },
        5: { halign: 'center', cellWidth: 16 },
        6: { halign: 'center', cellWidth: 26 }
      }
    });
    doc.save(`GHVDM_Discharge_Summary_IP_Wise_${appliedFrom}_to_${appliedTo}.pdf`);
  };

  const handlePrint = () => {
    const rows = getRowExportData();
    if (!rows.length) return;
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8" /><title>Discharge Summary Report – IP Wise</title>
      <style>
        @page { size: A4 portrait; margin: 10mm; }
        body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; }
        h2, h4 { text-align: center; margin: 2px 0; }
        .meta { display: flex; justify-content: space-between; font-size: 11px; font-weight: 700; margin: 8px 0; }
        table { width: 100%; border-collapse: collapse; font-size: 11px; }
        th, td { border: 1px solid #334155; padding: 5px 6px; }
        th { background: #0d47a1; color: #ffffff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        thead { display: table-header-group; }
        .center { text-align: center; }
        .pending { color: #b91c1c; font-weight: 800; }
      </style></head><body>
      <h2>GOVERNMENT HOSPITAL, VIRUDHACHALAM</h2>
      <h4>Discharge Summary Report – IP Wise</h4>
      <div class="meta">
        <span>Period: ${formatDMY(appliedFrom)} to ${formatDMY(appliedTo)}</span>
        <span>Total: ${counts.total} | Discharged: ${counts.discharged} | Pending: ${counts.pending}</span>
      </div>
      <table>
        <thead>
          <tr>
            <th class="center">Sl.No.</th>
            <th class="center">IP Number</th>
            <th class="center">Discharge Date</th>
            <th class="center">No. of Days</th>
            <th style="text-align:left;">Patient Name</th>
            <th class="center">Age</th>
            <th class="center">MLC / Non-MLC</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map((r) => `<tr>
            <td class="center">${r['Sl.No.']}</td>
            <td class="center" style="font-weight:800;">${r['IP Number']}</td>
            <td class="center ${r['Discharge Date'] === 'Discharge Pending' ? 'pending' : ''}">${r['Discharge Date']}</td>
            <td class="center" style="font-weight:700;">${r['No. of Days']}</td>
            <td>${r['Patient Name']}</td>
            <td class="center">${r['Age']}</td>
            <td class="center" style="font-weight:700;">${r['MLC / Non-MLC']}</td>
          </tr>`).join('')}
        </tbody>
      </table>
      <script>window.onload = function(){ setTimeout(function(){ window.print(); }, 200); };</script>
      </body></html>`;
    const win = window.open('', '_blank', 'width=980,height=740');
    if (win) { win.document.open(); win.document.write(html); win.document.close(); }
  };

  // Pagination numbers with ellipsis
  const paginationItems = useMemo(() => {
    if (totalPages <= 6) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    const items = [];
    const start = Math.max(1, Math.min(safePage - 2, totalPages - 5));
    const end = Math.min(totalPages - 1, start + 4);
    for (let i = start; i <= end; i++) items.push(i);
    if (end < totalPages - 1) items.push('...');
    items.push(totalPages);
    return items;
  }, [safePage, totalPages]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', backgroundColor: '#ffffff', borderRadius: '14px', border: '2px solid #1d4ed8', overflow: 'hidden', boxShadow: '0 8px 24px rgba(15,23,42,0.12)' }}>
      {/* TOP BLUE HEADER BANNER */}
      <div style={{ background: 'linear-gradient(90deg, #071b44 0%, #0f3b7a 55%, #1d4ed8 100%)', color: '#ffffff', padding: '0.6rem 1.15rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
          <img src={tnLogo} alt="TN Logo" style={{ width: '42px', height: '42px', borderRadius: '50%', border: '2px solid #facc15', backgroundColor: '#ffffff', padding: '2px' }} />
          <div>
            <div style={{ fontWeight: 900, fontSize: '1.08rem', lineHeight: 1.15 }}>Government Hospital, Virudhachalam</div>
            <div style={{ fontSize: '0.8rem', color: '#facc15', fontWeight: 800 }}>Hospital Information System</div>
          </div>
        </div>

        <div style={{ backgroundColor: 'rgba(255,255,255,0.12)', border: '1.5px solid rgba(255,255,255,0.45)', borderRadius: '10px', padding: '0.45rem 1.35rem', display: 'inline-flex', alignItems: 'center', gap: '8px', fontWeight: 900, fontSize: '1.05rem' }}>
          <ClipboardList size={19} color="#facc15" />
          <span>Discharge Summary Report – <span style={{ color: '#facc15' }}>IP Wise</span></span>
        </div>

        <div style={{ display: 'inline-flex', alignItems: 'center', opacity: 0.9 }}>
          <BedDouble size={28} color="#ffffff" />
        </div>
      </div>

      <div style={{ padding: '0 1rem 1rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
        {/* SEARCH / FILTER CRITERIA CARD */}
        <form
          onSubmit={handleSearch}
          style={{ backgroundColor: '#ffffff', borderRadius: '10px', border: '1.5px solid #93c5fd', overflow: 'hidden' }}
        >
          <div style={{ background: 'linear-gradient(90deg, #ede9fe 0%, #e0e7ff 100%)', padding: '0.45rem 0.85rem', display: 'flex', alignItems: 'center', gap: '7px', fontWeight: 900, fontSize: '0.9rem', color: '#1e1b4b', borderBottom: '1px solid #c4b5fd' }}>
            <span style={{ backgroundColor: '#4338ca', color: '#ffffff', width: '22px', height: '22px', borderRadius: '5px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
              <Search size={13} />
            </span>
            <span>Search / Filter Criteria</span>
          </div>

          <div style={{ padding: '0.75rem 0.9rem', display: 'grid', gridTemplateColumns: '1fr 1fr 1.15fr 1.15fr auto', gap: '0.75rem', alignItems: 'end' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#0f172a', marginBottom: '4px' }}>
                From Date <span style={{ color: '#dc2626' }}>*</span>
              </label>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                required
                style={{ width: '100%', padding: '0.48rem 0.6rem', borderRadius: '7px', border: '1.5px solid #94a3b8', fontSize: '0.88rem', fontWeight: 800, color: '#0f172a', boxSizing: 'border-box' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#0f172a', marginBottom: '4px' }}>
                To Date <span style={{ color: '#dc2626' }}>*</span>
              </label>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                required
                style={{ width: '100%', padding: '0.48rem 0.6rem', borderRadius: '7px', border: '1.5px solid #94a3b8', fontSize: '0.88rem', fontWeight: 800, color: '#0f172a', boxSizing: 'border-box' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#0f172a', marginBottom: '4px' }}>
                Ward / Department
              </label>
              <select
                value={selectedWard}
                onChange={(e) => setSelectedWard(e.target.value)}
                style={{ width: '100%', padding: '0.5rem 0.6rem', borderRadius: '7px', border: '1.5px solid #94a3b8', fontSize: '0.88rem', fontWeight: 800, color: '#0f172a', backgroundColor: '#ffffff', boxSizing: 'border-box' }}
              >
                <option value="All Wards">All Wards</option>
                {wardOptions.map((w) => <option key={w} value={w}>{w}</option>)}
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#0f172a', marginBottom: '4px' }}>
                Discharge Type
              </label>
              <select
                value={selectedDischargeType}
                onChange={(e) => setSelectedDischargeType(e.target.value)}
                style={{ width: '100%', padding: '0.5rem 0.6rem', borderRadius: '7px', border: '1.5px solid #94a3b8', fontSize: '0.88rem', fontWeight: 800, color: '#0f172a', backgroundColor: '#ffffff', boxSizing: 'border-box' }}
              >
                <option value="All">All</option>
                {dischargeTypeOptions.map((dt) => <option key={dt} value={dt}>{dt}</option>)}
              </select>
            </div>

            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button
                type="submit"
                style={{ background: 'linear-gradient(180deg, #16a34a 0%, #15803d 100%)', color: '#ffffff', border: 'none', borderRadius: '8px', padding: '0.52rem 1.25rem', fontWeight: 900, fontSize: '0.88rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <Search size={15} /> Search
              </button>
              <button
                type="button"
                onClick={handleClear}
                style={{ backgroundColor: '#ffffff', color: '#0f172a', border: '1.5px solid #94a3b8', borderRadius: '8px', padding: '0.5rem 1.05rem', fontWeight: 800, fontSize: '0.88rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
              >
                <RotateCcw size={15} /> Clear
              </button>
            </div>
          </div>
        </form>

        {/* SUMMARY PILLS & EXPORT ACTIONS */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.55rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
            <div style={{ background: 'linear-gradient(90deg, #1d4ed8 0%, #2563eb 100%)', color: '#ffffff', borderRadius: '8px', padding: '0.42rem 0.85rem', display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 900, fontSize: '0.86rem' }}>
              <BedDouble size={15} />
              <span>Discharge List – IP Wise</span>
            </div>

            <div style={{ backgroundColor: '#fef9c3', border: '1.5px solid #facc15', borderRadius: '8px', padding: '0.4rem 0.8rem', display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 900, fontSize: '0.84rem', color: '#0f172a' }}>
              <Calendar size={14} color="#b45309" />
              <span>Period : {formatDMY(appliedFrom)} to {formatDMY(appliedTo)}</span>
            </div>

            <div style={{ backgroundColor: '#e0f2fe', border: '1.5px solid #38bdf8', borderRadius: '8px', padding: '0.4rem 0.8rem', fontWeight: 900, fontSize: '0.84rem', color: '#0f172a' }}>
              Total Records : <span style={{ color: '#dc2626' }}>{counts.total.toLocaleString('en-IN')}</span>
            </div>

            <div style={{ backgroundColor: '#dcfce7', border: '1.5px solid #4ade80', borderRadius: '8px', padding: '0.4rem 0.8rem', fontWeight: 900, fontSize: '0.84rem', color: '#0f172a' }}>
              Discharged : <span style={{ color: '#15803d' }}>{counts.discharged.toLocaleString('en-IN')}</span>
            </div>

            <div style={{ backgroundColor: '#fee2e2', border: '1.5px solid #f87171', borderRadius: '8px', padding: '0.4rem 0.8rem', fontWeight: 900, fontSize: '0.84rem', color: '#0f172a' }}>
              Pending : <span style={{ color: '#dc2626' }}>{counts.pending.toLocaleString('en-IN')}</span>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
            <button type="button" onClick={handleExportExcel} style={{ background: 'linear-gradient(180deg, #16a34a 0%, #15803d 100%)', color: '#ffffff', border: 'none', borderRadius: '7px', padding: '0.44rem 0.9rem', fontWeight: 900, fontSize: '0.84rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
              <FileSpreadsheet size={15} /> Excel
            </button>
            <button type="button" onClick={handleExportPDF} style={{ background: 'linear-gradient(180deg, #dc2626 0%, #b91c1c 100%)', color: '#ffffff', border: 'none', borderRadius: '7px', padding: '0.44rem 0.9rem', fontWeight: 900, fontSize: '0.84rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
              <FileText size={15} /> PDF
            </button>
            <button type="button" onClick={handlePrint} style={{ background: 'linear-gradient(180deg, #7c3aed 0%, #5b21b6 100%)', color: '#ffffff', border: 'none', borderRadius: '7px', padding: '0.44rem 0.9rem', fontWeight: 900, fontSize: '0.84rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
              <Printer size={15} /> Print
            </button>
          </div>
        </div>

        {error && (
          <div style={{ backgroundColor: '#fee2e2', border: '1.5px solid #fca5a5', color: '#991b1b', padding: '0.6rem 0.85rem', borderRadius: '8px', fontWeight: 800, fontSize: '0.86rem' }}>
            {error}
          </div>
        )}

        {/* 7-COLUMN CONTINUOUS IP-WISE TABLE (DESCENDING ORDER, ORIGINAL IP FORMAT) */}
        <div style={{ overflowX: 'auto', border: '1.5px solid #93c5fd', borderRadius: '10px', overflow: 'hidden' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem', minWidth: '880px' }}>
            <thead>
              <tr style={{ background: 'linear-gradient(90deg, #1d4ed8 0%, #1e3a8a 100%)', color: '#ffffff' }}>
                <th style={{ padding: '0.68rem 0.65rem', textAlign: 'center', width: '68px', borderRight: '1px solid #3b82f6', fontWeight: 900 }}>Sl.No.</th>
                <th style={{ padding: '0.68rem 0.75rem', textAlign: 'center', width: '165px', borderRight: '1px solid #3b82f6', fontWeight: 900 }}>IP Number</th>
                <th style={{ padding: '0.68rem 0.75rem', textAlign: 'center', width: '185px', borderRight: '1px solid #3b82f6', fontWeight: 900 }}>Discharge Date</th>
                <th style={{ padding: '0.68rem 0.75rem', textAlign: 'center', width: '125px', borderRight: '1px solid #3b82f6', fontWeight: 900 }}>No. of Days</th>
                <th style={{ padding: '0.68rem 0.9rem', textAlign: 'left', borderRight: '1px solid #3b82f6', fontWeight: 900 }}>Patient Name</th>
                <th style={{ padding: '0.68rem 0.7rem', textAlign: 'center', width: '90px', borderRight: '1px solid #3b82f6', fontWeight: 900 }}>Age</th>
                <th style={{ padding: '0.68rem 0.75rem', textAlign: 'center', width: '150px', fontWeight: 900 }}>MLC / Non-MLC</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} style={{ padding: '2rem', textAlign: 'center', color: '#475569', fontWeight: 700 }}>
                    Loading records...
                  </td>
                </tr>
              ) : pageRows.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ padding: '2rem', textAlign: 'center', color: '#64748b', fontWeight: 700 }}>
                    No records found for the selected criteria.
                  </td>
                </tr>
              ) : (
                pageRows.map((p, idx) => {
                  const slNo = startIdx + idx + 1;
                  const ipDisplay = getIpKey(p) || '—';
                  const disDate = p.dischargeDate || p.documentCompletedDate;
                  const isDischarged = Boolean(disDate);
                  const admDate = p.admissionDate || p.dateOfAdmission || p.createdAt;
                  const days = computeStayDays(admDate, isDischarged ? disDate : getTodayIso());
                  const mlc = isMlcPatient(p);
                  const ageDisplay = p.age !== null && p.age !== undefined && String(p.age).trim() !== '' ? String(p.age) : '—';

                  return (
                    <tr
                      key={p.id || `${ipDisplay}-${idx}`}
                      style={{ backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafc', borderBottom: '1px solid #cbd5e1' }}
                    >
                      <td style={{ padding: '0.58rem 0.65rem', textAlign: 'center', fontWeight: 800, color: '#0f172a', borderRight: '1px solid #e2e8f0' }}>
                        {slNo}
                      </td>
                      <td style={{ padding: '0.58rem 0.75rem', textAlign: 'center', borderRight: '1px solid #e2e8f0', whiteSpace: 'nowrap' }}>
                        {onOpenPatientDetails ? (
                          <button
                            type="button"
                            onClick={() => onOpenPatientDetails(p)}
                            style={{ background: 'none', border: 'none', color: '#1d4ed8', fontWeight: 900, cursor: 'pointer', fontSize: '0.94rem', padding: 0 }}
                          >
                            {ipDisplay}
                          </button>
                        ) : (
                          <span style={{ color: '#1d4ed8', fontWeight: 900, fontSize: '0.94rem' }}>{ipDisplay}</span>
                        )}
                      </td>
                      <td
                        style={{
                          padding: '0.58rem 0.75rem',
                          textAlign: 'center',
                          fontWeight: 900,
                          borderRight: '1px solid #e2e8f0',
                          whiteSpace: 'nowrap',
                          backgroundColor: isDischarged ? '#dcfce7' : '#fee2e2',
                          color: isDischarged ? '#0f172a' : '#b91c1c'
                        }}
                      >
                        {isDischarged ? formatDMY(disDate) : 'Discharge Pending'}
                      </td>
                      <td style={{ padding: '0.58rem 0.75rem', textAlign: 'center', borderRight: '1px solid #e2e8f0' }}>
                        <span style={{ display: 'inline-block', minWidth: '52px', padding: '0.18rem 0.55rem', borderRadius: '6px', backgroundColor: '#fef08a', color: '#0f172a', fontWeight: 900, fontSize: '0.88rem' }}>
                          {days}
                        </span>
                      </td>
                      <td style={{ padding: '0.58rem 0.9rem', fontWeight: 800, color: '#0f172a', borderRight: '1px solid #e2e8f0' }}>
                        {p.patientName || p.name || '—'}
                      </td>
                      <td style={{ padding: '0.58rem 0.7rem', textAlign: 'center', borderRight: '1px solid #e2e8f0' }}>
                        <span style={{ display: 'inline-block', minWidth: '46px', padding: '0.18rem 0.5rem', borderRadius: '6px', backgroundColor: '#e9d5ff', color: '#0f172a', fontWeight: 900, fontSize: '0.86rem' }}>
                          {ageDisplay}
                        </span>
                      </td>
                      <td style={{ padding: '0.58rem 0.75rem', textAlign: 'center' }}>
                        <span
                          style={{
                            display: 'inline-block',
                            minWidth: '92px',
                            padding: '0.2rem 0.65rem',
                            borderRadius: '6px',
                            backgroundColor: mlc ? '#fee2e2' : '#dcfce7',
                            color: mlc ? '#b91c1c' : '#15803d',
                            fontWeight: 900,
                            fontSize: '0.86rem'
                          }}
                        >
                          {mlc ? 'MLC' : 'Non-MLC'}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* FOOTER: SHOWING X TO Y OF N RECORDS + PAGINATION */}
        {filteredSorted.length > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
            <div style={{ backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '7px', padding: '0.38rem 0.8rem', fontSize: '0.84rem', fontWeight: 800, color: '#1e293b' }}>
              Showing {startIdx + 1} to {Math.min(startIdx + rowsPerPage, filteredSorted.length)} of {filteredSorted.length.toLocaleString('en-IN')} Records
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
              <button type="button" disabled={safePage <= 1} onClick={() => setCurrentPage(1)} style={{ padding: '0.35rem 0.55rem', borderRadius: '6px', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', cursor: safePage <= 1 ? 'not-allowed' : 'pointer', opacity: safePage <= 1 ? 0.5 : 1 }}>
                <ChevronsLeft size={15} />
              </button>
              <button type="button" disabled={safePage <= 1} onClick={() => setCurrentPage((p) => Math.max(1, p - 1))} style={{ padding: '0.35rem 0.55rem', borderRadius: '6px', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', cursor: safePage <= 1 ? 'not-allowed' : 'pointer', opacity: safePage <= 1 ? 0.5 : 1 }}>
                <ChevronLeft size={15} />
              </button>
              {paginationItems.map((item, i) => (
                item === '...' ? (
                  <span key={`dots-${i}`} style={{ padding: '0.3rem 0.45rem', fontWeight: 800, color: '#64748b' }}>...</span>
                ) : (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setCurrentPage(item)}
                    style={{
                      minWidth: '34px',
                      padding: '0.35rem 0.6rem',
                      borderRadius: '6px',
                      border: item === safePage ? '1.5px solid #1d4ed8' : '1px solid #cbd5e1',
                      backgroundColor: item === safePage ? '#1d4ed8' : '#ffffff',
                      color: item === safePage ? '#ffffff' : '#0f172a',
                      fontWeight: 900,
                      fontSize: '0.85rem',
                      cursor: 'pointer'
                    }}
                  >
                    {item}
                  </button>
                )
              ))}
              <button type="button" disabled={safePage >= totalPages} onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))} style={{ padding: '0.35rem 0.55rem', borderRadius: '6px', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', cursor: safePage >= totalPages ? 'not-allowed' : 'pointer', opacity: safePage >= totalPages ? 0.5 : 1 }}>
                <ChevronRight size={15} />
              </button>
              <button type="button" disabled={safePage >= totalPages} onClick={() => setCurrentPage(totalPages)} style={{ padding: '0.35rem 0.55rem', borderRadius: '6px', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', cursor: safePage >= totalPages ? 'not-allowed' : 'pointer', opacity: safePage >= totalPages ? 0.5 : 1 }}>
                <ChevronsRight size={15} />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

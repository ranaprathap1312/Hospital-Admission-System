import React, { useState, useEffect, useMemo } from 'react';
import {
  Search, RotateCcw, FileSpreadsheet, FileText, Printer, Calendar,
  BedDouble, ChevronsLeft, ChevronLeft, ChevronRight, ChevronsRight
} from 'lucide-react';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { WARD_MASTER_14, mapToCanonicalWard } from '../../utils/activePatientsHelper';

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
  if (!d) return '—';
  return `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
};

const computeStayDays = (admDateStr, disDateStr) => {
  const adm = parseDateRobust(admDateStr);
  const dis = parseDateRobust(disDateStr);
  if (!adm || !dis) return 1;
  const msPerDay = 24 * 60 * 60 * 1000;
  const utcAdm = Date.UTC(adm.getFullYear(), adm.getMonth(), adm.getDate());
  const utcDis = Date.UTC(dis.getFullYear(), dis.getMonth(), dis.getDate());
  const diff = Math.round((utcDis - utcAdm) / msPerDay);
  return Math.max(1, diff);
};

// Numeric-aware DESCENDING comparison preserving original IP No. string format
const compareIpDescending = (a, b) => {
  const ipA = String(a.ipNo || a.ipNumber || a.patientId || '').trim();
  const ipB = String(b.ipNo || b.ipNumber || b.patientId || '').trim();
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

  const fetchDischarges = async (startStr, endStr) => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${API_BASE_URL}/api/patients/discharge-entries/by-date-range?startDate=${startStr}&endDate=${endStr}`);
      if (!res.ok) throw new Error('Failed to load discharge records.');
      const data = await res.json();
      setRecords(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message || 'Unable to load discharge records.');
      setRecords([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDischarges(appliedFrom, appliedTo);
  }, []);

  const dischargeTypeOptions = useMemo(() => {
    const set = new Set([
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
    return Array.from(set).sort();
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
        if (!p.dischargeDate && !p.documentCompletedDate) return false;
        if (appliedWard !== 'All Wards') {
          const w = mapToCanonicalWard(p.dischargeWard || p.admissionWard || p.wardName || p.ward, p.gender || p.sex) || '';
          const rawW = String(p.dischargeWard || p.admissionWard || p.wardName || p.ward || '').trim();
          if (w !== appliedWard && rawW !== appliedWard) return false;
        }
        if (appliedType !== 'All') {
          const dt = String(p.dischargeType || p.outcome || '').trim().toLowerCase();
          if (!dt.includes(appliedType.toLowerCase())) return false;
        }
        return true;
      })
      .sort(compareIpDescending);
  }, [records, appliedWard, appliedType]);

  const totalPages = Math.max(1, Math.ceil(filteredSorted.length / rowsPerPage));
  const safePage = Math.min(currentPage, totalPages);
  const pageRows = filteredSorted.slice((safePage - 1) * rowsPerPage, safePage * rowsPerPage);

  const handleSearch = (e) => {
    if (e && e.preventDefault) e.preventDefault();
    setAppliedFrom(fromDate);
    setAppliedTo(toDate);
    setAppliedWard(selectedWard);
    setAppliedType(selectedDischargeType);
    setCurrentPage(1);
    fetchDischarges(fromDate, toDate);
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
    fetchDischarges(defFrom, defTo);
  };

  const getRowExportData = () => filteredSorted.map((p, idx) => {
    const disDate = p.dischargeDate || p.documentCompletedDate;
    const admDate = p.admissionDate || p.dateOfAdmission || p.createdAt;
    return {
      'Sl.No.': idx + 1,
      'IP No.': p.ipNo || p.ipNumber || p.patientId || '—',
      'Discharge Date': formatDMY(disDate),
      'No. of Days': computeStayDays(admDate, disDate),
      'Patient Name': p.patientName || p.name || '—'
    };
  });

  const handleExportExcel = () => {
    const rows = getRowExportData();
    if (!rows.length) return;
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Discharge_List_IP_Wise');
    XLSX.writeFile(wb, `GHVDM_Discharge_List_IP_Wise_${appliedFrom}_to_${appliedTo}.xlsx`);
  };

  const handleExportPDF = () => {
    const rows = getRowExportData();
    if (!rows.length) return;
    const doc = new jsPDF('p', 'mm', 'a4');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text('GOVERNMENT HOSPITAL, VIRUDHACHALAM', 105, 13, { align: 'center' });
    doc.setFontSize(10.5);
    doc.text(`Discharge List – IP No. Wise (${formatDMY(appliedFrom)} to ${formatDMY(appliedTo)})`, 105, 20, { align: 'center' });
    autoTable(doc, {
      startY: 25,
      head: [['Sl.No.', 'IP No.', 'Discharge Date', 'No. of Days', 'Patient Name']],
      body: rows.map((r) => [r['Sl.No.'], r['IP No.'], r['Discharge Date'], r['No. of Days'], r['Patient Name']]),
      styles: { fontSize: 9, cellPadding: 2.5 },
      headStyles: { fillColor: [13, 71, 161], textColor: 255, fontStyle: 'bold' },
      columnStyles: {
        0: { halign: 'center', cellWidth: 16 },
        1: { halign: 'center', cellWidth: 36 },
        2: { halign: 'center', cellWidth: 32 },
        3: { halign: 'center', cellWidth: 26 },
        4: { halign: 'left' }
      }
    });
    doc.save(`GHVDM_Discharge_List_IP_Wise_${appliedFrom}_to_${appliedTo}.pdf`);
  };

  const handlePrint = () => {
    const rows = getRowExportData();
    if (!rows.length) return;
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8" /><title>Discharge List – IP No. Wise</title>
      <style>
        @page { size: A4 portrait; margin: 12mm; }
        body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; }
        h2, h4 { text-align: center; margin: 3px 0; }
        .meta { display: flex; justify-content: space-between; font-size: 12px; font-weight: 700; margin: 10px 0; }
        table { width: 100%; border-collapse: collapse; font-size: 12px; }
        th, td { border: 1px solid #334155; padding: 6px 8px; }
        th { background: #0d47a1; color: #ffffff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        thead { display: table-header-group; }
        .center { text-align: center; }
      </style></head><body>
      <h2>GOVERNMENT HOSPITAL, VIRUDHACHALAM</h2>
      <h4>Discharge List – IP No. Wise</h4>
      <div class="meta">
        <span>Period: ${formatDMY(appliedFrom)} to ${formatDMY(appliedTo)}</span>
        <span>Ward: ${appliedWard} | Total Records: ${rows.length}</span>
      </div>
      <table>
        <thead>
          <tr>
            <th class="center" style="width:60px;">Sl.No.</th>
            <th class="center">IP No.</th>
            <th class="center">Discharge Date</th>
            <th class="center">No. of Days</th>
            <th style="text-align:left;">Patient Name</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map((r) => `<tr>
            <td class="center">${r['Sl.No.']}</td>
            <td class="center" style="font-weight:700;">${r['IP No.']}</td>
            <td class="center">${r['Discharge Date']}</td>
            <td class="center" style="font-weight:700;">${r['No. of Days']}</td>
            <td>${r['Patient Name']}</td>
          </tr>`).join('')}
        </tbody>
      </table>
      <script>window.onload = function(){ setTimeout(function(){ window.print(); }, 200); };</script>
      </body></html>`;
    const win = window.open('', '_blank', 'width=950,height=720');
    if (win) { win.document.open(); win.document.write(html); win.document.close(); }
  };

  // Pagination page numbers (window of 5)
  const pageNumbers = useMemo(() => {
    const start = Math.max(1, safePage - 2);
    const end = Math.min(totalPages, start + 4);
    const arr = [];
    for (let i = start; i <= end; i++) arr.push(i);
    return arr;
  }, [safePage, totalPages]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', backgroundColor: '#ffffff', borderRadius: '14px', border: '2px solid #93c5fd', padding: '1rem 1.15rem', boxShadow: '0 6px 20px rgba(15,23,42,0.08)' }}>
      {/* SEARCH / FILTER CRITERIA CARD */}
      <form
        onSubmit={handleSearch}
        style={{ backgroundColor: '#ffffff', borderRadius: '12px', border: '1.5px solid #c084fc', overflow: 'hidden', boxShadow: '0 2px 8px rgba(15,23,42,0.05)' }}
      >
        <div style={{ background: 'linear-gradient(90deg, #ede9fe 0%, #f3e8ff 100%)', padding: '0.5rem 0.9rem', display: 'flex', alignItems: 'center', gap: '7px', fontWeight: 900, fontSize: '0.94rem', color: '#1e1b4b', borderBottom: '1px solid #d8b4fe' }}>
          <span style={{ backgroundColor: '#4338ca', color: '#ffffff', width: '24px', height: '24px', borderRadius: '6px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
            <Search size={14} />
          </span>
          <span>Search / Filter Criteria</span>
        </div>

        <div style={{ padding: '0.85rem 0.95rem', display: 'grid', gridTemplateColumns: '1fr 1fr 1.15fr 1.15fr auto', gap: '0.8rem', alignItems: 'end' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 800, color: '#0f172a', marginBottom: '4px' }}>
              From Date <span style={{ color: '#dc2626' }}>*</span>
            </label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              required
              style={{ width: '100%', padding: '0.5rem 0.65rem', borderRadius: '8px', border: '1.5px solid #c084fc', fontSize: '0.9rem', fontWeight: 800, color: '#0f172a', boxSizing: 'border-box' }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 800, color: '#0f172a', marginBottom: '4px' }}>
              To Date <span style={{ color: '#dc2626' }}>*</span>
            </label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              required
              style={{ width: '100%', padding: '0.5rem 0.65rem', borderRadius: '8px', border: '1.5px solid #c084fc', fontSize: '0.9rem', fontWeight: 800, color: '#0f172a', boxSizing: 'border-box' }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 800, color: '#0f172a', marginBottom: '4px' }}>
              Ward / Department
            </label>
            <select
              value={selectedWard}
              onChange={(e) => setSelectedWard(e.target.value)}
              style={{ width: '100%', padding: '0.52rem 0.65rem', borderRadius: '8px', border: '1.5px solid #cbd5e1', fontSize: '0.9rem', fontWeight: 800, color: '#0f172a', backgroundColor: '#ffffff', boxSizing: 'border-box' }}
            >
              <option value="All Wards">All Wards</option>
              {wardOptions.map((w) => <option key={w} value={w}>{w}</option>)}
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 800, color: '#0f172a', marginBottom: '4px' }}>
              Discharge Type
            </label>
            <select
              value={selectedDischargeType}
              onChange={(e) => setSelectedDischargeType(e.target.value)}
              style={{ width: '100%', padding: '0.52rem 0.65rem', borderRadius: '8px', border: '1.5px solid #cbd5e1', fontSize: '0.9rem', fontWeight: 800, color: '#0f172a', backgroundColor: '#ffffff', boxSizing: 'border-box' }}
            >
              <option value="All">All</option>
              {dischargeTypeOptions.map((dt) => <option key={dt} value={dt}>{dt}</option>)}
            </select>
          </div>

          <div style={{ display: 'flex', gap: '0.55rem' }}>
            <button
              type="submit"
              style={{ background: 'linear-gradient(180deg, #16a34a 0%, #15803d 100%)', color: '#ffffff', border: 'none', borderRadius: '8px', padding: '0.55rem 1.35rem', fontWeight: 900, fontSize: '0.9rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px', boxShadow: '0 3px 8px rgba(21,128,61,0.28)' }}
            >
              <Search size={16} /> Search
            </button>
            <button
              type="button"
              onClick={handleClear}
              style={{ backgroundColor: '#ffffff', color: '#0f172a', border: '1.5px solid #94a3b8', borderRadius: '8px', padding: '0.53rem 1.15rem', fontWeight: 800, fontSize: '0.9rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <RotateCcw size={15} /> Clear
            </button>
          </div>
        </div>
      </form>

      {/* SUMMARY & EXPORT BAR */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.7rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <div style={{ backgroundColor: '#dbeafe', border: '1.5px solid #93c5fd', borderRadius: '8px', padding: '0.45rem 0.9rem', display: 'inline-flex', alignItems: 'center', gap: '8px', fontWeight: 900, fontSize: '0.96rem', color: '#0f2d5c' }}>
            <span style={{ backgroundColor: '#1d4ed8', color: '#ffffff', width: '26px', height: '26px', borderRadius: '6px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
              <BedDouble size={15} />
            </span>
            <span>Discharge List – IP No. Wise</span>
          </div>

          <div style={{ backgroundColor: '#fef9c3', border: '1.5px solid #facc15', borderRadius: '8px', padding: '0.45rem 0.9rem', display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 900, fontSize: '0.88rem', color: '#0f172a' }}>
            <Calendar size={15} color="#b45309" />
            <span>Period : {formatDMY(appliedFrom)} to {formatDMY(appliedTo)}</span>
          </div>

          <div style={{ backgroundColor: '#fce7f3', border: '1.5px solid #f472b6', borderRadius: '8px', padding: '0.45rem 0.9rem', fontWeight: 900, fontSize: '0.9rem', color: '#0f172a' }}>
            Total Records : <span style={{ color: '#dc2626', fontSize: '1.02rem' }}>{filteredSorted.length}</span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={handleExportExcel}
            style={{ background: 'linear-gradient(180deg, #16a34a 0%, #15803d 100%)', color: '#ffffff', border: 'none', borderRadius: '8px', padding: '0.48rem 1rem', fontWeight: 900, fontSize: '0.86rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            <FileSpreadsheet size={16} /> Excel
          </button>
          <button
            type="button"
            onClick={handleExportPDF}
            style={{ background: 'linear-gradient(180deg, #dc2626 0%, #b91c1c 100%)', color: '#ffffff', border: 'none', borderRadius: '8px', padding: '0.48rem 1rem', fontWeight: 900, fontSize: '0.86rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            <FileText size={16} /> PDF
          </button>
          <button
            type="button"
            onClick={handlePrint}
            style={{ background: 'linear-gradient(180deg, #7c3aed 0%, #5b21b6 100%)', color: '#ffffff', border: 'none', borderRadius: '8px', padding: '0.48rem 1rem', fontWeight: 900, fontSize: '0.86rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            <Printer size={16} /> Print
          </button>
        </div>
      </div>

      {error && (
        <div style={{ backgroundColor: '#fee2e2', border: '1.5px solid #fca5a5', color: '#991b1b', padding: '0.65rem 0.9rem', borderRadius: '8px', fontWeight: 800, fontSize: '0.88rem' }}>
          {error}
        </div>
      )}

      {/* 5-COLUMN DISCHARGE LIST TABLE (SORTED IP NO. DESCENDING, ORIGINAL IP FORMAT PRESERVED) */}
      <div style={{ overflowX: 'auto', border: '1.5px solid #93c5fd', borderRadius: '10px', overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.92rem' }}>
          <thead>
            <tr style={{ background: 'linear-gradient(90deg, #1d4ed8 0%, #1e3a8a 100%)', color: '#ffffff' }}>
              <th style={{ padding: '0.72rem 0.8rem', textAlign: 'center', width: '80px', borderRight: '1px solid #3b82f6', fontWeight: 900 }}>Sl.No.</th>
              <th style={{ padding: '0.72rem 0.9rem', textAlign: 'center', width: '210px', borderRight: '1px solid #3b82f6', fontWeight: 900 }}>IP No.</th>
              <th style={{ padding: '0.72rem 0.9rem', textAlign: 'center', width: '190px', borderRight: '1px solid #3b82f6', fontWeight: 900 }}>Discharge Date</th>
              <th style={{ padding: '0.72rem 0.9rem', textAlign: 'center', width: '160px', borderRight: '1px solid #3b82f6', fontWeight: 900 }}>No. of Days</th>
              <th style={{ padding: '0.72rem 1rem', textAlign: 'left', fontWeight: 900 }}>Patient Name</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={5} style={{ padding: '2rem', textAlign: 'center', color: '#475569', fontWeight: 700 }}>
                  Loading discharge records...
                </td>
              </tr>
            ) : pageRows.length === 0 ? (
              <tr>
                <td colSpan={5} style={{ padding: '2rem', textAlign: 'center', color: '#64748b', fontWeight: 700 }}>
                  No discharge records found for the selected criteria.
                </td>
              </tr>
            ) : (
              pageRows.map((p, idx) => {
                const slNo = (safePage - 1) * rowsPerPage + idx + 1;
                const ipDisplay = p.ipNo || p.ipNumber || p.patientId || '—';
                const disDate = p.dischargeDate || p.documentCompletedDate;
                const admDate = p.admissionDate || p.dateOfAdmission || p.createdAt;
                const days = computeStayDays(admDate, disDate);
                return (
                  <tr
                    key={p.id || `${ipDisplay}-${idx}`}
                    style={{ backgroundColor: idx % 2 === 0 ? '#ffffff' : '#eff6ff', borderBottom: '1px solid #cbd5e1' }}
                  >
                    <td style={{ padding: '0.62rem 0.8rem', textAlign: 'center', fontWeight: 800, color: '#0f172a', borderRight: '1px solid #e2e8f0' }}>{slNo}</td>
                    <td style={{ padding: '0.62rem 0.9rem', textAlign: 'center', borderRight: '1px solid #e2e8f0' }}>
                      {onOpenPatientDetails ? (
                        <button
                          type="button"
                          onClick={() => onOpenPatientDetails(p)}
                          style={{ background: 'none', border: 'none', color: '#1d4ed8', fontWeight: 900, textDecoration: 'underline', cursor: 'pointer', fontSize: '0.94rem', padding: 0 }}
                        >
                          {ipDisplay}
                        </button>
                      ) : (
                        <span style={{ color: '#1d4ed8', fontWeight: 900, textDecoration: 'underline', fontSize: '0.94rem' }}>{ipDisplay}</span>
                      )}
                    </td>
                    <td style={{ padding: '0.62rem 0.9rem', textAlign: 'center', fontWeight: 800, color: '#0f172a', borderRight: '1px solid #e2e8f0', whiteSpace: 'nowrap' }}>
                      {formatDMY(disDate)}
                    </td>
                    <td style={{ padding: '0.62rem 0.9rem', textAlign: 'center', borderRight: '1px solid #e2e8f0' }}>
                      <span style={{ display: 'inline-block', minWidth: '58px', padding: '0.2rem 0.6rem', borderRadius: '6px', backgroundColor: '#fef08a', color: '#0f172a', fontWeight: 900, fontSize: '0.9rem' }}>
                        {days}
                      </span>
                    </td>
                    <td style={{ padding: '0.62rem 1rem', fontWeight: 800, color: '#0f172a' }}>
                      {p.patientName || p.name || '—'}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* PAGINATION FOOTER */}
      {filteredSorted.length > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '0.4rem', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.86rem', fontWeight: 800, color: '#334155', marginRight: '0.5rem' }}>
            Page {safePage} of {totalPages}
          </span>
          <button type="button" disabled={safePage <= 1} onClick={() => setCurrentPage(1)} style={{ padding: '0.35rem 0.55rem', borderRadius: '6px', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', cursor: safePage <= 1 ? 'not-allowed' : 'pointer', opacity: safePage <= 1 ? 0.5 : 1 }}>
            <ChevronsLeft size={15} />
          </button>
          <button type="button" disabled={safePage <= 1} onClick={() => setCurrentPage((p) => Math.max(1, p - 1))} style={{ padding: '0.35rem 0.55rem', borderRadius: '6px', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', cursor: safePage <= 1 ? 'not-allowed' : 'pointer', opacity: safePage <= 1 ? 0.5 : 1 }}>
            <ChevronLeft size={15} />
          </button>
          {pageNumbers.map((num) => (
            <button
              key={num}
              type="button"
              onClick={() => setCurrentPage(num)}
              style={{
                minWidth: '34px',
                padding: '0.35rem 0.6rem',
                borderRadius: '6px',
                border: num === safePage ? '1.5px solid #1d4ed8' : '1px solid #cbd5e1',
                backgroundColor: num === safePage ? '#1d4ed8' : '#ffffff',
                color: num === safePage ? '#ffffff' : '#0f172a',
                fontWeight: 900,
                fontSize: '0.86rem',
                cursor: 'pointer'
              }}
            >
              {num}
            </button>
          ))}
          <button type="button" disabled={safePage >= totalPages} onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))} style={{ padding: '0.35rem 0.55rem', borderRadius: '6px', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', cursor: safePage >= totalPages ? 'not-allowed' : 'pointer', opacity: safePage >= totalPages ? 0.5 : 1 }}>
            <ChevronRight size={15} />
          </button>
          <button type="button" disabled={safePage >= totalPages} onClick={() => setCurrentPage(totalPages)} style={{ padding: '0.35rem 0.55rem', borderRadius: '6px', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', cursor: safePage >= totalPages ? 'not-allowed' : 'pointer', opacity: safePage >= totalPages ? 0.5 : 1 }}>
            <ChevronsRight size={15} />
          </button>
        </div>
      )}
    </div>
  );
}

import React, { useState, useMemo } from 'react';
import ExcelJS from 'exceljs';
import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';
import {
  Calculator,
  Download,
  Printer,
  RotateCcw,
  Plus,
  Trash2,
  Home,
  Percent,
  IndianRupee,
  Table2,
  ChevronRight,
  ChevronLeft,
  Save,
  Pencil,
  Calendar,
  CheckCircle2,
  FileText
} from 'lucide-react';
import {
  DEFAULT_HRA_SLABS_2000,
  DEFAULT_HRA_SLABS_2016,
  buildDefaultMonthlyDaRates,
  lookupHraAmount,
  lookupDaRate
} from './arrearRatesData';

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const WORKFLOW_STEPS = [
  { key: 'HRA', step: 1, title: 'HRA TABLE INPUT', subtitle: 'Revised HRA Slabs (2000 & 2016)', icon: Home },
  { key: 'DA', step: 2, title: 'DA TABLE INPUT', subtitle: 'Monthly DA Rates (Jan-2000 – Dec-2026)', icon: Percent },
  { key: 'PAY', step: 3, title: 'PAY INPUT', subtitle: 'Employee, Due Pay & Drawn Pay', icon: IndianRupee },
  { key: 'CALC', step: 4, title: 'MONTH-WISE ARREAR CALCULATION', subtitle: 'Summary, Table & Excel Export', icon: Table2 }
];

const DEFAULT_INPUT_DATA_ROWS = [
  { id: 1, effectDate: '2015-01-01', duePay: 11410, dueOa: 300, dueMa: 600, drawnPay: 7856, drawnOa: 300, drawnMa: 600 },
  { id: 2, effectDate: '2016-01-01', duePay: 35400, dueOa: 400, dueMa: 800, drawnPay: 28000, drawnOa: 300, drawnMa: 600 },
  { id: 3, effectDate: '2019-04-01', duePay: 41100, dueOa: 400, dueMa: 800, drawnPay: 32000, drawnOa: 300, drawnMa: 600 },
  { id: 4, effectDate: '2022-04-01', duePay: 45000, dueOa: 500, dueMa: 1000, drawnPay: 35400, drawnOa: 400, drawnMa: 800 }
];

function isoToDdmmyyyy(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const [y, m, d] = iso.split('-');
  return `${d}-${m}-${y}`;
}

function ddmmyyyyToIso(str) {
  const m = String(str || '').trim().match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/);
  if (!m) return null;
  const [, dd, mm, yyyy] = m;
  const dNum = Number(dd);
  const mNum = Number(mm);
  const yNum = Number(yyyy);
  if (mNum < 1 || mNum > 12 || dNum < 1 || dNum > 31 || yNum < 1900 || yNum > 2100) return null;
  const dt = new Date(Date.UTC(yNum, mNum - 1, dNum));
  if (dt.getUTCFullYear() !== yNum || dt.getUTCMonth() !== mNum - 1 || dt.getUTCDate() !== dNum) return null;
  return `${yyyy}-${mm}-${dd}`;
}

function DdmmyyyyDateInput({ value, onChange, style = {} }) {
  const [text, setText] = useState(() => isoToDdmmyyyy(value));
  const pickerRef = React.useRef(null);

  React.useEffect(() => {
    setText(isoToDdmmyyyy(value));
  }, [value]);

  const handleTextChange = (e) => {
    const val = e.target.value;
    setText(val);
    const iso = ddmmyyyyToIso(val);
    if (iso) {
      onChange(iso);
    }
  };

  const handleBlur = () => {
    const iso = ddmmyyyyToIso(text);
    if (iso) {
      setText(isoToDdmmyyyy(iso));
      onChange(iso);
    } else {
      setText(isoToDdmmyyyy(value));
    }
  };

  return (
    <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', width: '100%', ...style }}>
      <input
        type="text"
        value={text}
        onChange={handleTextChange}
        onBlur={handleBlur}
        placeholder="DD-MM-YYYY"
        maxLength={10}
        style={{
          width: '100%',
          padding: '0.38rem 1.8rem 0.38rem 0.5rem',
          borderRadius: '6px',
          border: '1px solid #cbd5e1',
          fontWeight: 700,
          fontSize: '0.8rem',
          backgroundColor: '#ffffff',
          color: '#0f172a'
        }}
      />
      <button
        type="button"
        onClick={() => {
          if (pickerRef.current?.showPicker) {
            pickerRef.current.showPicker();
          } else {
            pickerRef.current?.click();
          }
        }}
        title="Pick Date"
        style={{
          position: 'absolute',
          right: '4px',
          background: 'none',
          border: 'none',
          color: '#475569',
          cursor: 'pointer',
          padding: '2px',
          display: 'flex',
          alignItems: 'center'
        }}
      >
        <Calendar size={14} />
      </button>
      <input
        ref={pickerRef}
        type="date"
        value={value || ''}
        onChange={(e) => {
          if (e.target.value) onChange(e.target.value);
        }}
        tabIndex={-1}
        style={{ position: 'absolute', opacity: 0, width: 0, height: 0, pointerEvents: 'none' }}
      />
    </div>
  );
}

function formatInr(n) {
  return Number(n || 0).toLocaleString('en-IN');
}

function formatReportAmount(n) {
  const num = Number(n || 0);
  return num.toLocaleString('en-IN');
}

function getMonthDays(year, monthIndexZero) {
  return new Date(year, monthIndexZero + 1, 0).getDate();
}

function generateMonthList(fromIso, toIso) {
  const start = new Date(`${fromIso || '2015-01-01'}T00:00:00Z`);
  const end = new Date(`${toIso || '2026-12-31'}T00:00:00Z`);
  if (isNaN(start.getTime()) || isNaN(end.getTime()) || start > end) return [];

  const list = [];
  let y = start.getUTCFullYear();
  let m = start.getUTCMonth();
  const endY = end.getUTCFullYear();
  const endM = end.getUTCMonth();

  while (y < endY || (y === endY && m <= endM)) {
    const days = getMonthDays(y, m);
    const ym = `${y}-${String(m + 1).padStart(2, '0')}`;
    const midIso = `${ym}-15`;
    list.push({
      slNo: list.length + 1,
      year: y,
      monthIndex: m,
      yearMonth: ym,
      label: `${MONTHS_SHORT[m]}-${String(y).slice(-2)}`,
      midIso,
      monthDays: days,
      claimDays: days
    });
    m += 1;
    if (m > 11) {
      m = 0;
      y += 1;
    }
    if (list.length >= 360) break;
  }
  return list;
}

function findEffectiveInputRow(rows, yearMonth) {
  const sorted = [...(rows || [])]
    .filter((r) => r.effectDate)
    .sort((a, b) => a.effectDate.localeCompare(b.effectDate));
  let active = null;
  for (let i = 0; i < sorted.length; i++) {
    if (sorted[i].effectDate.slice(0, 7) <= yearMonth) {
      active = sorted[i];
    } else {
      break;
    }
  }
  return active;
}

export default function IdaArrearClaimView({ employees = [] }) {
  const [activeStep, setActiveStep] = useState('PAY');

  // Step 1: HRA Table Input
  const [hraSlabs2000, setHraSlabs2000] = useState(DEFAULT_HRA_SLABS_2000);
  const [hraSlabs2016, setHraSlabs2016] = useState(DEFAULT_HRA_SLABS_2016);
  const [hraTestPay, setHraTestPay] = useState(35400);
  const [hraTestDate, setHraTestDate] = useState('2020-01-15');

  // Step 2: DA Table Input
  const [monthlyDaRates, setMonthlyDaRates] = useState(() => buildDefaultMonthlyDaRates());
  const [daYearFilter, setDaYearFilter] = useState('2024');

  // Step 3: Pay Input (Employee + Due Pay + Drawn Pay)
  const [empDetails, setEmpDetails] = useState({
    name: employees[0]?.name || 'Tmt. R. Tamilchelvi',
    designation: employees[0]?.designation || employees[0]?.postName || 'Staff Nurse',
    employeeNo: employees[0]?.employeeNo || '123456',
    payScale: employees[0]?.payScale || '₹ 9,300 – 34,800 + G.P. 4,450',
    department: employees[0]?.department || employees[0]?.office || 'Government Hospital, Virudhachalam',
    claimFrom: '2015-01-01',
    claimTo: '2026-12-31',
    cpsRate: 10,
    refNo: '523/OS/2026',
    refDate: new Date().toISOString().slice(0, 10),
    subject: 'Arrear claim of Pay, DA, HRA, Other Allowance and Medical Allowance for the period from 01-01-2015 to 31-12-2026 (144 Months) – Regarding.'
  });

  const [inputDataRows, setInputDataRows] = useState(DEFAULT_INPUT_DATA_ROWS);
  const [editingDrawnHraId, setEditingDrawnHraId] = useState(null);
  const [saveMessage, setSaveMessage] = useState('');

  const [calcOptions, setCalcOptions] = useState({
    pay: true,
    da: true,
    hra: true,
    other: true,
    medical: true
  });

  const handleSelectMasterEmployee = (empId) => {
    const found = employees.find((e) => String(e.id) === String(empId));
    if (!found) return;
    setSaveMessage('');
    try {
      const savedRaw = localStorage.getItem(`ghvdm_ifhrm_arrear_saved_${found.employeeNo}`);
      if (savedRaw) {
        const saved = JSON.parse(savedRaw);
        if (saved?.empDetails) setEmpDetails(saved.empDetails);
        if (Array.isArray(saved?.inputDataRows)) setInputDataRows(saved.inputDataRows);
        if (saved?.calcOptions) setCalcOptions(saved.calcOptions);
        return;
      }
    } catch {}
    setEmpDetails((p) => ({
      ...p,
      name: found.name || p.name,
      designation: found.postName || found.designation || p.designation,
      employeeNo: found.employeeNo || p.employeeNo,
      payScale: found.payScale || p.payScale,
      department: found.office || found.department || p.department
    }));
  };

  const handleSaveArrearInputs = (isUpdate = false) => {
    try {
      const payload = {
        empDetails,
        inputDataRows,
        calcOptions,
        savedAt: new Date().toISOString()
      };
      localStorage.setItem(`ghvdm_ifhrm_arrear_saved_${empDetails.employeeNo || 'default'}`, JSON.stringify(payload));
      setSaveMessage(
        `${isUpdate ? 'Updated' : 'Saved'} successfully for ${empDetails.name} (${empDetails.employeeNo}) — Ref: ${empDetails.refNo || '—'}`
      );
    } catch {
      setSaveMessage(`${isUpdate ? 'Updated' : 'Saved'} in current session.`);
    }
  };

  // Step 4: Month-wise calculation using HRA Table Input, DA Table Input, and Pay Input
  const calculatedRows = useMemo(() => {
    const months = generateMonthList(empDetails.claimFrom, empDetails.claimTo);
    const cpsPct = Math.max(0, Number(empDetails.cpsRate) || 0) / 100;

    return months.map((m) => {
      const activeRow = findEffectiveInputRow(inputDataRows, m.yearMonth);

      const daRate = lookupDaRate(m.yearMonth, monthlyDaRates);
      const payRate = activeRow ? Number(activeRow.duePay) || 0 : 0;
      const ratio = m.monthDays > 0 ? m.claimDays / m.monthDays : 1;

      const duePay = calcOptions.pay ? Math.round(payRate * ratio) : 0;
      const dueDa = calcOptions.da ? Math.round(duePay * (daRate / 100)) : 0;
      const dueHraSlab = lookupHraAmount(duePay, m.midIso, hraSlabs2000, hraSlabs2016);
      const dueHra = calcOptions.hra ? Math.round(dueHraSlab * ratio) : 0;
      const dueOther = calcOptions.other ? Math.round((activeRow ? Number(activeRow.dueOa) || 0 : 0) * ratio) : 0;
      const dueMed = calcOptions.medical ? Math.round((activeRow ? Number(activeRow.dueMa) || 0 : 0) * ratio) : 0;
      const dueTotal = duePay + dueDa + dueHra + dueOther + dueMed;

      const drawnPayRate = activeRow ? Number(activeRow.drawnPay) || 0 : 0;
      const drawnPay = calcOptions.pay && activeRow ? Math.round(drawnPayRate * ratio) : 0;
      const drawnDa = calcOptions.da && activeRow ? Math.round(drawnPay * (daRate / 100)) : 0;
      const hasCustomDrawnHra = activeRow && activeRow.drawnHraOverride !== undefined && activeRow.drawnHraOverride !== null && activeRow.drawnHraOverride !== '';
      const drawnHraSlab = hasCustomDrawnHra
        ? Number(activeRow.drawnHraOverride) || 0
        : lookupHraAmount(drawnPay, m.midIso, hraSlabs2000, hraSlabs2016);
      const drawnHra = calcOptions.hra && activeRow ? Math.round(drawnHraSlab * ratio) : 0;
      const drawnOther = calcOptions.other && activeRow ? Math.round((Number(activeRow.drawnOa) || 0) * ratio) : 0;
      const drawnMed = calcOptions.medical && activeRow ? Math.round((Number(activeRow.drawnMa) || 0) * ratio) : 0;
      const drawnTotal = drawnPay + drawnDa + drawnHra + drawnOther + drawnMed;

      const diffPay = duePay - drawnPay;
      const diffDa = dueDa - drawnDa;
      const diffHra = dueHra - drawnHra;
      const diffOther = dueOther - drawnOther;
      const diffMed = dueMed - drawnMed;
      const diffTotal = dueTotal - drawnTotal;

      const cpsDed = Math.max(0, Math.round((diffPay + diffDa) * cpsPct));
      const netArrear = diffTotal - cpsDed;

      return {
        ...m,
        daRate,
        payRate,
        duePay,
        dueDa,
        dueHra,
        dueOther,
        dueMed,
        dueTotal,
        drawnPay,
        drawnDa,
        drawnHra,
        drawnOther,
        drawnMed,
        drawnTotal,
        diffPay,
        diffDa,
        diffHra,
        diffOther,
        diffMed,
        diffTotal,
        cpsDed,
        netArrear
      };
    });
  }, [empDetails, inputDataRows, monthlyDaRates, hraSlabs2000, hraSlabs2016, calcOptions]);

  const summary = useMemo(() => {
    const sumField = (k) => calculatedRows.reduce((acc, r) => acc + (Number(r[k]) || 0), 0);
    return {
      duePay: sumField('duePay'),
      drawnPay: sumField('drawnPay'),
      diffPay: sumField('diffPay'),
      dueDa: sumField('dueDa'),
      drawnDa: sumField('drawnDa'),
      diffDa: sumField('diffDa'),
      dueHra: sumField('dueHra'),
      drawnHra: sumField('drawnHra'),
      diffHra: sumField('diffHra'),
      dueOther: sumField('dueOther'),
      drawnOther: sumField('drawnOther'),
      diffOther: sumField('diffOther'),
      dueMed: sumField('dueMed'),
      drawnMed: sumField('drawnMed'),
      diffMed: sumField('diffMed'),
      dueTotal: sumField('dueTotal'),
      drawnTotal: sumField('drawnTotal'),
      diffTotal: sumField('diffTotal'),
      cpsDed: sumField('cpsDed'),
      netArrear: sumField('netArrear')
    };
  }, [calculatedRows]);

  const handleResetAll = () => {
    setHraSlabs2000(DEFAULT_HRA_SLABS_2000);
    setHraSlabs2016(DEFAULT_HRA_SLABS_2016);
    setMonthlyDaRates(buildDefaultMonthlyDaRates());
    setInputDataRows(DEFAULT_INPUT_DATA_ROWS);
    setCalcOptions({ pay: true, da: true, hra: true, other: true, medical: true });
  };

  // A4 Landscape PDF Export: Exactly 2 pages (1 page wide x 2 pages tall)
  // Page 1: Header + Ref No + Subject + Rows 1..72 | Page 2: Header + Rows 73..144 + Total
  // 16pt Bold table & column headings, all 23 columns fitted to 1 page width, zero clipping
  const handleDownloadPdf = async () => {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth(); // 297mm
    const pageHeight = doc.internal.pageSize.getHeight(); // 210mm
    const margin = 4;
    const maxW = pageWidth - margin * 2; // 289mm
    const maxH = pageHeight - margin * 2; // 202mm

    const claimFromStr = isoToDdmmyyyy(empDetails.claimFrom);
    const claimToStr = isoToDdmmyyyy(empDetails.claimTo);
    const refDateStr = isoToDdmmyyyy(empDetails.refDate);
    const genTimestamp = `${isoToDdmmyyyy(new Date().toISOString().slice(0, 10))} ${new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`;

    const midPoint = calculatedRows.length > 1 ? Math.ceil(calculatedRows.length / 2) : calculatedRows.length;
    const pageChunks = [calculatedRows.slice(0, midPoint)];
    if (calculatedRows.length > midPoint) {
      pageChunks.push(calculatedRows.slice(midPoint));
    }
    const totalPages = pageChunks.length;

    const buildPageHtml = (rowsChunk, pageIdx, includeTotal) => {
      const isFirst = pageIdx === 0;
      const rowsHtml = rowsChunk
        .map(
          (r, idx) => `
          <tr style="background:${idx % 2 === 0 ? '#ffffff' : '#f8fafc'};text-align:right;font-weight:700;font-size:16pt;">
            <td style="padding:4px 6px;border:1px solid #94a3b8;text-align:center;">${r.slNo}</td>
            <td style="padding:4px 6px;border:1px solid #94a3b8;text-align:center;white-space:nowrap;">${r.label}</td>
            <td style="padding:4px 6px;border:1px solid #94a3b8;text-align:center;">${r.daRate}%</td>
            <td style="padding:4px 6px;border:1px solid #94a3b8;">${formatReportAmount(r.duePay)}</td>
            <td style="padding:4px 6px;border:1px solid #94a3b8;">${formatReportAmount(r.dueDa)}</td>
            <td style="padding:4px 6px;border:1px solid #94a3b8;">${formatReportAmount(r.dueHra)}</td>
            <td style="padding:4px 6px;border:1px solid #94a3b8;">${formatReportAmount(r.dueOther)}</td>
            <td style="padding:4px 6px;border:1px solid #94a3b8;">${formatReportAmount(r.dueMed)}</td>
            <td style="padding:4px 6px;border:1px solid #94a3b8;">${formatReportAmount(r.dueTotal)}</td>
            <td style="padding:4px 6px;border:1px solid #94a3b8;">${formatReportAmount(r.drawnPay)}</td>
            <td style="padding:4px 6px;border:1px solid #94a3b8;">${formatReportAmount(r.drawnDa)}</td>
            <td style="padding:4px 6px;border:1px solid #94a3b8;">${formatReportAmount(r.drawnHra)}</td>
            <td style="padding:4px 6px;border:1px solid #94a3b8;">${formatReportAmount(r.drawnOther)}</td>
            <td style="padding:4px 6px;border:1px solid #94a3b8;">${formatReportAmount(r.drawnMed)}</td>
            <td style="padding:4px 6px;border:1px solid #94a3b8;">${formatReportAmount(r.drawnTotal)}</td>
            <td style="padding:4px 6px;border:1px solid #94a3b8;color:#dc2626;">${formatReportAmount(r.diffPay)}</td>
            <td style="padding:4px 6px;border:1px solid #94a3b8;color:#dc2626;">${formatReportAmount(r.diffDa)}</td>
            <td style="padding:4px 6px;border:1px solid #94a3b8;color:#dc2626;">${formatReportAmount(r.diffHra)}</td>
            <td style="padding:4px 6px;border:1px solid #94a3b8;color:#dc2626;">${formatReportAmount(r.diffOther)}</td>
            <td style="padding:4px 6px;border:1px solid #94a3b8;color:#dc2626;">${formatReportAmount(r.diffMed)}</td>
            <td style="padding:4px 6px;border:1px solid #94a3b8;color:#dc2626;">${formatReportAmount(r.diffTotal)}</td>
            <td style="padding:4px 6px;border:1px solid #94a3b8;">${formatReportAmount(r.cpsDed)}</td>
            <td style="padding:4px 6px;border:1px solid #94a3b8;color:#dc2626;background:#fff1f2;">${formatReportAmount(r.netArrear)}</td>
          </tr>`
        )
        .join('');

      const totalHtml = includeTotal
        ? `<tr style="background:#dcfce7;text-align:right;font-weight:900;font-size:16pt;">
            <td colspan="3" style="padding:6px 8px;border:2px solid #14532d;text-align:center;">Total</td>
            <td style="padding:6px 6px;border:2px solid #14532d;">${formatReportAmount(summary.duePay)}</td>
            <td style="padding:6px 6px;border:2px solid #14532d;">${formatReportAmount(summary.dueDa)}</td>
            <td style="padding:6px 6px;border:2px solid #14532d;">${formatReportAmount(summary.dueHra)}</td>
            <td style="padding:6px 6px;border:2px solid #14532d;">${formatReportAmount(summary.dueOther)}</td>
            <td style="padding:6px 6px;border:2px solid #14532d;">${formatReportAmount(summary.dueMed)}</td>
            <td style="padding:6px 6px;border:2px solid #14532d;">${formatReportAmount(summary.dueTotal)}</td>
            <td style="padding:6px 6px;border:2px solid #14532d;">${formatReportAmount(summary.drawnPay)}</td>
            <td style="padding:6px 6px;border:2px solid #14532d;">${formatReportAmount(summary.drawnDa)}</td>
            <td style="padding:6px 6px;border:2px solid #14532d;">${formatReportAmount(summary.drawnHra)}</td>
            <td style="padding:6px 6px;border:2px solid #14532d;">${formatReportAmount(summary.drawnOther)}</td>
            <td style="padding:6px 6px;border:2px solid #14532d;">${formatReportAmount(summary.drawnMed)}</td>
            <td style="padding:6px 6px;border:2px solid #14532d;">${formatReportAmount(summary.drawnTotal)}</td>
            <td style="padding:6px 6px;border:2px solid #14532d;color:#dc2626;">${formatReportAmount(summary.diffPay)}</td>
            <td style="padding:6px 6px;border:2px solid #14532d;color:#dc2626;">${formatReportAmount(summary.diffDa)}</td>
            <td style="padding:6px 6px;border:2px solid #14532d;color:#dc2626;">${formatReportAmount(summary.diffHra)}</td>
            <td style="padding:6px 6px;border:2px solid #14532d;color:#dc2626;">${formatReportAmount(summary.diffOther)}</td>
            <td style="padding:6px 6px;border:2px solid #14532d;color:#dc2626;">${formatReportAmount(summary.diffMed)}</td>
            <td style="padding:6px 6px;border:2px solid #14532d;color:#dc2626;">${formatReportAmount(summary.diffTotal)}</td>
            <td style="padding:6px 6px;border:2px solid #14532d;">${formatReportAmount(summary.cpsDed)}</td>
            <td style="padding:6px 6px;border:2px solid #14532d;color:#dc2626;background:#fee2e2;">${formatReportAmount(summary.netArrear)}</td>
          </tr>`
        : '';

      const refSubjectHtml = isFirst
        ? `<div style="display:flex;border:1.5px solid #94a3b8;margin-top:8px;text-align:left;font-size:14pt;font-weight:700;">
            <div style="width:36%;padding:6px 10px;border-right:1.5px solid #94a3b8;">
              <div>Ref. No. : ${empDetails.refNo || '—'}</div>
              <div>Dated &nbsp;&nbsp;: ${refDateStr || '—'}</div>
            </div>
            <div style="width:64%;padding:6px 10px;background:#f8fafc;white-space:pre-line;">
              <strong>Subject :</strong> ${empDetails.subject || '—'}
            </div>
          </div>`
        : '';

      return `
        <div style="width:2100px;background:#ffffff;padding:12px;border:3px solid #14532d;font-family:Arial,sans-serif;color:#0f172a;box-sizing:border-box;">
          <div style="text-align:center;margin-bottom:8px;">
            <div style="font-size:22pt;font-weight:900;">GOVERNMENT HOSPITAL, VIRUDHACHALAM</div>
            <div style="font-size:16pt;font-weight:900;color:#1e3a8a;margin-top:2px;">MONTH-WISE ARREAR CALCULATION (PAY, DA, HRA, OTHER &amp; MEDICAL ALLOWANCE)</div>
            ${refSubjectHtml}
            <div style="font-size:14pt;font-weight:800;margin-top:6px;">
              Employee : ${empDetails.name} (${empDetails.employeeNo}) &nbsp;|&nbsp; Designation : ${empDetails.designation} &nbsp;|&nbsp; CPS : ${empDetails.cpsRate}% &nbsp;|&nbsp; Claim Period : ${claimFromStr} to ${claimToStr} (${calculatedRows.length} Months)
            </div>
          </div>
          <table style="width:100%;border-collapse:collapse;">
            <thead>
              <tr style="background:#0f294a;color:#ffffff;text-align:center;font-size:16pt;font-weight:900;">
                <th rowspan="2" style="padding:6px;border:1px solid #475569;">Sl.<br/>No.</th>
                <th rowspan="2" style="padding:6px;border:1px solid #475569;">Month</th>
                <th rowspan="2" style="padding:6px;border:1px solid #475569;">DA %</th>
                <th colspan="6" style="padding:6px;border:1px solid #475569;background:#fde047;color:#0f172a;">DUE (Entitlement)</th>
                <th colspan="6" style="padding:6px;border:1px solid #475569;background:#1d4ed8;color:#ffffff;">DRAWN (Already Received)</th>
                <th colspan="6" style="padding:6px;border:1px solid #475569;background:#fecaca;color:#991b1b;">DIFFERENCE / ARREAR</th>
                <th rowspan="2" style="padding:6px;border:1px solid #475569;">CPS<br/>Ded.</th>
                <th rowspan="2" style="padding:6px;border:1px solid #475569;background:#fecaca;color:#991b1b;">NET<br/>Arrear</th>
              </tr>
              <tr style="background:#f1f5f9;color:#0f172a;text-align:center;font-size:16pt;font-weight:900;">
                ${['Pay', 'DA', 'HRA', 'OA', 'MA', 'Total', 'Pay', 'DA', 'HRA', 'OA', 'MA', 'Total', 'Pay', 'DA', 'HRA', 'OA', 'MA', 'Total']
                  .map((h, i) => `<th style="padding:5px;border:1px solid #94a3b8;color:${i >= 12 ? '#dc2626' : '#0f172a'};">${h}</th>`)
                  .join('')}
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
              ${totalHtml}
            </tbody>
          </table>
          <div style="display:flex;justify-content:space-between;margin-top:8px;font-size:13pt;font-weight:800;color:#475569;">
            <span>Generated on : ${genTimestamp}</span>
            <span>Page ${pageIdx + 1} of ${totalPages}</span>
          </div>
        </div>`;
    };

    const host = document.createElement('div');
    host.style.position = 'fixed';
    host.style.left = '-99999px';
    host.style.top = '0';
    host.style.zIndex = '-1';
    document.body.appendChild(host);

    try {
      for (let p = 0; p < pageChunks.length; p++) {
        if (p > 0) doc.addPage('a4', 'landscape');
        host.innerHTML = buildPageHtml(pageChunks[p], p, p === pageChunks.length - 1);
        const canvas = await html2canvas(host.firstElementChild, { scale: 1.5, backgroundColor: '#ffffff', useCORS: true });
        const imgData = canvas.toDataURL('image/png');
        const ratio = Math.min(maxW / canvas.width, maxH / canvas.height);
        const renderW = canvas.width * ratio;
        const renderH = canvas.height * ratio;
        const offsetX = margin + (maxW - renderW) / 2;
        const offsetY = margin + (maxH - renderH) / 2;
        doc.addImage(imgData, 'PNG', offsetX, offsetY, renderW, renderH);
      }
      doc.save(`Month_Wise_Arrear_Report_${empDetails.employeeNo || 'Employee'}.pdf`);
    } finally {
      document.body.removeChild(host);
    }
  };

  // Multi-Sheet Print-Ready A4 Landscape Excel Export with Live Formulas & Explicit Zero Display
  const handleDownloadExcel = async () => {
    const wb = new ExcelJS.Workbook();
    const cpsPct = Math.max(0, Number(empDetails.cpsRate) || 0) / 100;
    const zeroBlankNumFmt = '#,##0';

    // 1. Summary Sheet
    const wsSum = wb.addWorksheet('Summary', {
      pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 1 }
    });
    wsSum.addRow([`IDA ARREAR CLAIM – GRAND SUMMARY (${isoToDdmmyyyy(empDetails.claimFrom)} to ${isoToDdmmyyyy(empDetails.claimTo)})`]).font = { bold: true, size: 14, color: { argb: 'FF1E3A8A' } };
    wsSum.addRow([`Employee: ${empDetails.name}`, `Designation: ${empDetails.designation}`, `Employee No: ${empDetails.employeeNo}`, `Department: ${empDetails.department}`]).font = { bold: true, size: 10 };
    wsSum.addRow([]);
    const sumHeader = wsSum.addRow(['Sl. No.', 'Particulars', 'Due Amount (₹)', 'Drawn Amount (₹)', 'Arrear / Difference (₹)']);
    sumHeader.eachCell((c) => {
      c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };
      c.alignment = { horizontal: 'center' };
    });

    const summaryItems = [
      [1, 'Pay Arrear', 'Pay_Arrear'],
      [2, 'DA Arrear', 'DA_Arrear'],
      [3, 'HRA Arrear', 'HRA_Arrear'],
      [4, 'Other Allowances Arrear', 'Other_Allowances_Arrear'],
      [5, 'Medical Allowance Arrear', 'Medical_Allowance_Arrear']
    ];
    const lastMonthRow = calculatedRows.length + 2;
    summaryItems.forEach(([sl, title, sheetName], idx) => {
      const r = wsSum.addRow([
        sl,
        title,
        { formula: `=${sheetName}!C${lastMonthRow}` },
        { formula: `=${sheetName}!D${lastMonthRow}` },
        { formula: `=${sheetName}!E${lastMonthRow}` }
      ]);
      r.getCell(5).font = { bold: true, color: { argb: 'FFDC2626' } };
      r.getCell(3).numFmt = zeroBlankNumFmt;
      r.getCell(4).numFmt = zeroBlankNumFmt;
      r.getCell(5).numFmt = zeroBlankNumFmt;
      if (idx % 2 === 1) {
        r.eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } }; });
      }
    });
    const grandRow = wsSum.addRow([
      '',
      'Grand Total',
      { formula: '=SUM(C5:C9)' },
      { formula: '=SUM(D5:D9)' },
      { formula: '=SUM(E5:E9)' }
    ]);
    grandRow.eachCell((c, col) => {
      c.font = { bold: true, color: { argb: col === 5 ? 'FFDC2626' : 'FF0F172A' } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } };
      if (col >= 3) c.numFmt = zeroBlankNumFmt;
    });
    wsSum.columns = [{ width: 10 }, { width: 30 }, { width: 20 }, { width: 20 }, { width: 24 }];

    // 2. Consolidated DUE / DRAWN / DIFFERENCE Sheet (23 columns, 16pt Bold data, Ref No + Subject header, safe SUM() formulas preventing #VALUE!)
    const wsCon = wb.addWorksheet('Consolidated_Arrear', {
      pageSetup: {
        paperSize: 9,
        orientation: 'landscape',
        pageOrder: 'overThenDown',
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 2,
        printTitlesRow: '6:7',
        printTitlesColumn: 'A:C',
        margins: { left: 0.25, right: 0.25, top: 0.3, bottom: 0.3, header: 0.2, footer: 0.2 }
      }
    });
    wsCon.mergeCells('A1:W1');
    wsCon.getCell('A1').value = 'GOVERNMENT HOSPITAL, VIRUDHACHALAM';
    wsCon.getCell('A1').font = { bold: true, size: 16, color: { argb: 'FF0F172A' } };
    wsCon.getCell('A1').alignment = { horizontal: 'center', vertical: 'middle' };
    wsCon.getRow(1).height = 24;

    wsCon.mergeCells('A2:W2');
    wsCon.getCell('A2').value = 'MONTH-WISE ARREAR CALCULATION (PAY, DA, HRA, OTHER & MEDICAL ALLOWANCE)';
    wsCon.getCell('A2').font = { bold: true, size: 14, color: { argb: 'FF1E3A8A' } };
    wsCon.getCell('A2').alignment = { horizontal: 'center', vertical: 'middle' };
    wsCon.getRow(2).height = 22;

    wsCon.mergeCells('A3:I3');
    wsCon.getCell('A3').value = `Ref. No. : ${empDetails.refNo || '—'}   Dated : ${isoToDdmmyyyy(empDetails.refDate)}`;
    wsCon.getCell('A3').font = { bold: true, size: 12 };
    wsCon.getCell('A3').alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };

    wsCon.mergeCells('J3:W3');
    wsCon.getCell('J3').value = `Subject : ${empDetails.subject || '—'}`;
    wsCon.getCell('J3').font = { bold: true, size: 12 };
    wsCon.getCell('J3').alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
    wsCon.getRow(3).height = 42;

    wsCon.mergeCells('A4:W4');
    wsCon.getCell('A4').value = `Employee : ${empDetails.name} (${empDetails.employeeNo}) | Designation : ${empDetails.designation} | CPS : ${empDetails.cpsRate}% | Claim Period : ${isoToDdmmyyyy(empDetails.claimFrom)} to ${isoToDdmmyyyy(empDetails.claimTo)} (${calculatedRows.length} Months)`;
    wsCon.getCell('A4').font = { bold: true, size: 12 };
    wsCon.getCell('A4').alignment = { horizontal: 'center', vertical: 'middle' };
    wsCon.getRow(4).height = 22;

    const spacerRow = wsCon.addRow([]);
    spacerRow.height = 8;

    const grpRow = wsCon.addRow([
      'Sl. No.', 'Month', 'DA %',
      'DUE (Entitlement)', '', '', '', '', '',
      'DRAWN (Already Received)', '', '', '', '', '',
      'DIFFERENCE / ARREAR', '', '', '', '', '',
      'CPS Ded.', 'NET Arrear'
    ]);
    grpRow.height = 24;

    const subHdr = wsCon.addRow([
      '', '', '',
      'Pay', 'DA', 'HRA', 'OA', 'MA', 'Total',
      'Pay', 'DA', 'HRA', 'OA', 'MA', 'Total',
      'Pay', 'DA', 'HRA', 'OA', 'MA', 'Total',
      '', ''
    ]);
    subHdr.height = 24;

    // Merge AFTER adding subHdr so subHdr stays on Row 7 and data starts on Row 8
    const grpRowNum = grpRow.number;
    const subHdrNum = subHdr.number;
    wsCon.mergeCells(`A${grpRowNum}:A${subHdrNum}`);
    wsCon.mergeCells(`B${grpRowNum}:B${subHdrNum}`);
    wsCon.mergeCells(`C${grpRowNum}:C${subHdrNum}`);
    wsCon.mergeCells(`D${grpRowNum}:I${grpRowNum}`);
    wsCon.mergeCells(`J${grpRowNum}:O${grpRowNum}`);
    wsCon.mergeCells(`P${grpRowNum}:U${grpRowNum}`);
    wsCon.mergeCells(`V${grpRowNum}:V${subHdrNum}`);
    wsCon.mergeCells(`W${grpRowNum}:W${subHdrNum}`);

    [grpRow, subHdr].forEach((r, rIdx) => {
      r.eachCell({ includeEmpty: true }, (c, col) => {
        if (col > 23) return;
        const isDue = col >= 4 && col <= 9;
        const isDrawn = col >= 10 && col <= 15;
        const isDiff = (col >= 16 && col <= 21) || col === 23;
        const isBaseOrCps = col <= 3 || col === 22;
        const isNet = col === 23;
        c.font = {
          bold: true,
          size: 12,
          color: {
            argb: isBaseOrCps
              ? 'FFFFFFFF'
              : isNet
              ? 'FF991B1B'
              : rIdx === 1 && isDiff
              ? 'FFDC2626'
              : rIdx === 0 && (isDue || isDiff)
              ? 'FF0F172A'
              : rIdx === 1
              ? 'FF0F172A'
              : 'FFFFFFFF'
          }
        };
        c.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: {
            argb: rIdx === 1
              ? (col === 23 || col <= 3 || col === 22 ? (col === 23 ? 'FFFECACA' : 'FF0F294A') : 'FFF1F5F9')
              : (isDiff ? 'FFFECACA' : isDrawn ? 'FF1D4ED8' : isDue ? 'FFFEF08A' : 'FF0F294A')
          }
        };
        c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
        c.border = { top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'thin' }, right: { style: 'thin' } };
      });
    });

    const dataStartRow = subHdrNum + 1;
    calculatedRows.forEach((r, idx) => {
      const rowNum = dataStartRow + idx;
      const excelRow = wsCon.addRow([
        Number(r.slNo) || 0,
        r.label,
        `${Number(r.daRate) || 0}%`,
        Number(r.duePay) || 0,
        Number(r.dueDa) || 0,
        Number(r.dueHra) || 0,
        Number(r.dueOther) || 0,
        Number(r.dueMed) || 0,
        { formula: `=SUM(D${rowNum}:H${rowNum})`, result: Number(r.dueTotal) || 0 },
        Number(r.drawnPay) || 0,
        Number(r.drawnDa) || 0,
        Number(r.drawnHra) || 0,
        Number(r.drawnOther) || 0,
        Number(r.drawnMed) || 0,
        { formula: `=SUM(J${rowNum}:N${rowNum})`, result: Number(r.drawnTotal) || 0 },
        { formula: `=SUM(D${rowNum})-SUM(J${rowNum})`, result: Number(r.diffPay) || 0 },
        { formula: `=SUM(E${rowNum})-SUM(K${rowNum})`, result: Number(r.diffDa) || 0 },
        { formula: `=SUM(F${rowNum})-SUM(L${rowNum})`, result: Number(r.diffHra) || 0 },
        { formula: `=SUM(G${rowNum})-SUM(M${rowNum})`, result: Number(r.diffOther) || 0 },
        { formula: `=SUM(H${rowNum})-SUM(N${rowNum})`, result: Number(r.diffMed) || 0 },
        { formula: `=SUM(P${rowNum}:T${rowNum})`, result: Number(r.diffTotal) || 0 },
        { formula: `=ROUND(MAX(0,(SUM(P${rowNum})+SUM(Q${rowNum}))*${cpsPct}),0)`, result: Number(r.cpsDed) || 0 },
        { formula: `=U${rowNum}-V${rowNum}`, result: Number(r.netArrear) || 0 }
      ]);
      excelRow.height = 24;
      excelRow.eachCell((c, col) => {
        c.border = { top: { style: 'thin', color: { argb: 'FFCBD5E1' } }, left: { style: 'thin', color: { argb: 'FFCBD5E1' } }, bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } }, right: { style: 'thin', color: { argb: 'FFCBD5E1' } } };
        c.font = {
          bold: true,
          size: 16,
          color: { argb: (col >= 16 && col <= 21) || col === 23 ? 'FFDC2626' : 'FF0F172A' }
        };
        if (col <= 3) {
          c.alignment = { horizontal: 'center', vertical: 'middle' };
        } else {
          c.numFmt = zeroBlankNumFmt;
          c.alignment = { horizontal: 'right', vertical: 'middle' };
        }
      });
    });

    const lastRow = dataStartRow + calculatedRows.length - 1;
    const totalRowNumber = lastRow + 1;
    wsCon.pageSetup.printArea = `A6:W${totalRowNumber}`;
    const totRow = wsCon.addRow([
      '', 'Total', '',
      { formula: `=SUM(D${dataStartRow}:D${lastRow})` },
      { formula: `=SUM(E${dataStartRow}:E${lastRow})` },
      { formula: `=SUM(F${dataStartRow}:F${lastRow})` },
      { formula: `=SUM(G${dataStartRow}:G${lastRow})` },
      { formula: `=SUM(H${dataStartRow}:H${lastRow})` },
      { formula: `=SUM(I${dataStartRow}:I${lastRow})` },
      { formula: `=SUM(J${dataStartRow}:J${lastRow})` },
      { formula: `=SUM(K${dataStartRow}:K${lastRow})` },
      { formula: `=SUM(L${dataStartRow}:L${lastRow})` },
      { formula: `=SUM(M${dataStartRow}:M${lastRow})` },
      { formula: `=SUM(N${dataStartRow}:N${lastRow})` },
      { formula: `=SUM(O${dataStartRow}:O${lastRow})` },
      { formula: `=SUM(P${dataStartRow}:P${lastRow})` },
      { formula: `=SUM(Q${dataStartRow}:Q${lastRow})` },
      { formula: `=SUM(R${dataStartRow}:R${lastRow})` },
      { formula: `=SUM(S${dataStartRow}:S${lastRow})` },
      { formula: `=SUM(T${dataStartRow}:T${lastRow})` },
      { formula: `=SUM(U${dataStartRow}:U${lastRow})` },
      { formula: `=SUM(V${dataStartRow}:V${lastRow})` },
      { formula: `=SUM(W${dataStartRow}:W${lastRow})` }
    ]);
    totRow.height = 26;
    totRow.eachCell((c, col) => {
      c.font = { bold: true, size: 16, color: { argb: (col >= 16 && col <= 21) || col === 23 ? 'FFDC2626' : 'FF0F172A' } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: col === 23 ? 'FFFEE2E2' : 'FFDCFCE7' } };
      c.border = { top: { style: 'medium' }, left: { style: 'thin' }, bottom: { style: 'medium' }, right: { style: 'thin' } };
      c.alignment = { horizontal: col <= 3 ? 'center' : 'right', vertical: 'middle' };
      if (col >= 4) c.numFmt = zeroBlankNumFmt;
    });
    wsCon.columns.forEach((col, i) => {
      col.width = i === 0 ? 11 : i === 1 ? 15 : i === 2 ? 12 : i === 8 || i === 14 || i === 20 || i === 22 ? 20 : 17;
    });

    // 3-7. Individual Allowance Worksheets
    const allowanceConfigs = [
      { sheet: 'Pay_Arrear', dueKey: 'duePay', drawnKey: 'drawnPay' },
      { sheet: 'DA_Arrear', dueKey: 'dueDa', drawnKey: 'drawnDa' },
      { sheet: 'HRA_Arrear', dueKey: 'dueHra', drawnKey: 'drawnHra' },
      { sheet: 'Other_Allowances_Arrear', dueKey: 'dueOther', drawnKey: 'drawnOther' },
      { sheet: 'Medical_Allowance_Arrear', dueKey: 'dueMed', drawnKey: 'drawnMed' }
    ];

    allowanceConfigs.forEach((cfg) => {
      const ws = wb.addWorksheet(cfg.sheet, {
        pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 }
      });
      const h = ws.addRow(['Sl. No.', 'Month', 'Due Amount (₹)', 'Drawn Amount (₹)', 'Difference / Arrear (₹)']);
      h.eachCell((c) => {
        c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };
      });
      calculatedRows.forEach((r, idx) => {
        const rn = idx + 2;
        const row = ws.addRow([r.slNo, r.label, r[cfg.dueKey], r[cfg.drawnKey], { formula: `=C${rn}-D${rn}` }]);
        row.getCell(5).font = { bold: true, color: { argb: 'FFDC2626' } };
        row.getCell(3).numFmt = zeroBlankNumFmt;
        row.getCell(4).numFmt = zeroBlankNumFmt;
        row.getCell(5).numFmt = zeroBlankNumFmt;
      });
      const endR = calculatedRows.length + 1;
      const sumR = ws.addRow([
        '',
        'Total',
        { formula: `=SUM(C2:C${endR})` },
        { formula: `=SUM(D2:D${endR})` },
        { formula: `=SUM(E2:E${endR})` }
      ]);
      sumR.eachCell((c, col) => {
        c.font = { bold: true, color: { argb: col === 5 ? 'FFDC2626' : 'FF0F172A' } };
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCFCE7' } };
        if (col >= 3) c.numFmt = zeroBlankNumFmt;
      });
      ws.columns = [{ width: 10 }, { width: 14 }, { width: 20 }, { width: 20 }, { width: 24 }];
    });

    const buf = await wb.xlsx.writeBuffer();
    const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `IDA_Arrear_Claim_${empDetails.employeeNo || 'Employee'}.xlsx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const filteredDaRates = useMemo(() => {
    if (daYearFilter === 'ALL') return monthlyDaRates;
    return monthlyDaRates.filter((r) => String(r.year) === String(daYearFilter));
  }, [monthlyDaRates, daYearFilter]);

  const testedHra = lookupHraAmount(hraTestPay, hraTestDate, hraSlabs2000, hraSlabs2016);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
      {/* Top Banner */}
      <div style={{ background: 'linear-gradient(90deg, #0f294a 0%, #1d4ed8 100%)', color: '#ffffff', padding: '0.75rem 1.1rem', borderRadius: '10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem' }}>
        <div>
          <div style={{ fontWeight: 900, fontSize: '1.08rem', letterSpacing: '0.02em' }}>
            IDA ARREAR CLAIM – WORKFLOW &amp; CALCULATION SHEET (JAN 2000 – DEC 2026)
          </div>
          <div style={{ fontSize: '0.75rem', color: '#fde047', fontWeight: 700 }}>
            {empDetails.name} ({empDetails.employeeNo}) • Net Payable Arrear: ₹ {formatInr(summary.netArrear)} ({calculatedRows.length} Months)
          </div>
        </div>
        <div className="no-print" style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button type="button" onClick={handleResetAll} style={{ backgroundColor: '#ffffff', color: '#1e3a8a', border: 'none', borderRadius: '7px', padding: '0.45rem 0.85rem', fontWeight: 900, fontSize: '0.82rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <RotateCcw size={14} /> Reset Defaults
          </button>
          <button type="button" onClick={handleDownloadPdf} style={{ backgroundColor: '#dc2626', color: '#ffffff', border: 'none', borderRadius: '7px', padding: '0.45rem 0.9rem', fontWeight: 900, fontSize: '0.82rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <FileText size={15} /> Download PDF (A4 Landscape)
          </button>
          <button type="button" onClick={handleDownloadExcel} style={{ backgroundColor: '#15803d', color: '#ffffff', border: 'none', borderRadius: '7px', padding: '0.45rem 0.9rem', fontWeight: 900, fontSize: '0.82rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <Download size={15} /> Download Excel
          </button>
          <button type="button" onClick={() => window.print()} style={{ backgroundColor: '#4338ca', color: '#ffffff', border: 'none', borderRadius: '7px', padding: '0.45rem 0.9rem', fontWeight: 900, fontSize: '0.82rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <Printer size={15} /> Print (A4 Landscape)
          </button>
        </div>
      </div>

      {/* 4-Step Workflow Navigation Bar */}
      <div className="no-print" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.65rem' }}>
        {WORKFLOW_STEPS.map((s) => {
          const Icon = s.icon;
          const isActive = activeStep === s.key;
          return (
            <button
              key={s.key}
              type="button"
              onClick={() => setActiveStep(s.key)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.65rem',
                padding: '0.65rem 0.85rem',
                borderRadius: '10px',
                border: isActive ? '2px solid #1d4ed8' : '1.5px solid #cbd5e1',
                backgroundColor: isActive ? '#1e3a8a' : '#ffffff',
                color: isActive ? '#ffffff' : '#0f172a',
                cursor: 'pointer',
                textAlign: 'left',
                boxShadow: isActive ? '0 4px 12px rgba(29, 78, 216, 0.25)' : 'none'
              }}
            >
              <div style={{ width: '34px', height: '34px', borderRadius: '8px', backgroundColor: isActive ? '#3b82f6' : '#eff6ff', color: isActive ? '#ffffff' : '#1d4ed8', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <Icon size={18} />
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '0.7rem', fontWeight: 900, color: isActive ? '#fde047' : '#2563eb' }}>STEP {s.step}</div>
                <div style={{ fontSize: '0.84rem', fontWeight: 900 }}>{s.title}</div>
                <div style={{ fontSize: '0.71rem', fontWeight: 600, color: isActive ? '#cbd5e1' : '#64748b' }}>{s.subtitle}</div>
              </div>
            </button>
          );
        })}
      </div>

      {/* STEP 1: HRA TABLE INPUT */}
      {activeStep === 'HRA' && (
        <div className="no-print" style={{ backgroundColor: '#ffffff', border: '1.5px solid #93c5fd', borderRadius: '12px', padding: '1rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', borderBottom: '1.5px solid #e2e8f0', paddingBottom: '0.65rem' }}>
            <div>
              <div style={{ fontWeight: 900, fontSize: '1rem', color: '#1e3a8a' }}>REVISED RATE OF HOUSE RENT ALLOWANCE (HRA)</div>
              <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#475569' }}>Amount of House Rent Allowance – Rupees per month (Automatically applied based on Pay &amp; Month)</div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', backgroundColor: '#eff6ff', padding: '0.45rem 0.75rem', borderRadius: '8px', border: '1px solid #bfdbfe', fontSize: '0.8rem', fontWeight: 800 }}>
              <span>Test Pay (₹):</span>
              <input type="number" value={hraTestPay} onChange={(e) => setHraTestPay(e.target.value)} style={{ width: '90px', padding: '3px 6px', borderRadius: '5px', border: '1px solid #93c5fd', fontWeight: 800 }} />
              <span>Date:</span>
              <div style={{ width: '138px' }}>
                <DdmmyyyyDateInput value={hraTestDate} onChange={(iso) => setHraTestDate(iso)} />
              </div>
              <span style={{ color: '#15803d', fontWeight: 900 }}>HRA = ₹ {formatInr(testedHra)}</span>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '1rem' }}>
            {/* Table 1: w.e.f 01.01.2000 */}
            <div style={{ border: '1.5px solid #cbd5e1', borderRadius: '10px', overflow: 'hidden' }}>
              <div style={{ backgroundColor: '#1e3a8a', color: '#ffffff', padding: '0.5rem 0.75rem', fontWeight: 900, fontSize: '0.84rem' }}>
                HRA Rate Table — w.e.f 01.01.2000 (Up to Dec 2015)
              </div>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                <thead>
                  <tr style={{ backgroundColor: '#eff6ff', color: '#0f172a' }}>
                    <th style={{ padding: '6px 8px', borderBottom: '1px solid #cbd5e1' }}>Sl.No.</th>
                    <th style={{ padding: '6px 8px', borderBottom: '1px solid #cbd5e1', textAlign: 'left' }}>Pay Range (Pay Band + Grade Pay) ₹</th>
                    <th style={{ padding: '6px 8px', borderBottom: '1px solid #cbd5e1', textAlign: 'right' }}>w.e.f 01.01.2000 (₹)</th>
                  </tr>
                </thead>
                <tbody>
                  {hraSlabs2000.map((s, idx) => (
                    <tr key={s.slNo} style={{ borderBottom: '1px solid #e2e8f0', backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                      <td style={{ padding: '4px 8px', textAlign: 'center', fontWeight: 800 }}>{s.slNo}</td>
                      <td style={{ padding: '4px 8px', fontWeight: 700 }}>{s.label}</td>
                      <td style={{ padding: '4px 8px', textAlign: 'right' }}>
                        <input
                          type="number"
                          value={s.hra}
                          onChange={(e) => setHraSlabs2000((prev) => prev.map((x) => (x.slNo === s.slNo ? { ...x, hra: Number(e.target.value) || 0 } : x)))}
                          style={{ width: '80px', textAlign: 'right', padding: '2px 5px', borderRadius: '4px', border: '1px solid #cbd5e1', fontWeight: 800 }}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Table 2: w.e.f 01.01.2016 */}
            <div style={{ border: '1.5px solid #cbd5e1', borderRadius: '10px', overflow: 'hidden' }}>
              <div style={{ backgroundColor: '#15803d', color: '#ffffff', padding: '0.5rem 0.75rem', fontWeight: 900, fontSize: '0.84rem' }}>
                HRA Rate Table — w.e.f 01.01.2016 (Jan 2016 Onwards)
              </div>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                <thead>
                  <tr style={{ backgroundColor: '#f0fdf4', color: '#0f172a' }}>
                    <th style={{ padding: '6px 8px', borderBottom: '1px solid #cbd5e1' }}>Sl.No.</th>
                    <th style={{ padding: '6px 8px', borderBottom: '1px solid #cbd5e1', textAlign: 'left' }}>Pay Range (Pay Band + Grade Pay) ₹</th>
                    <th style={{ padding: '6px 8px', borderBottom: '1px solid #cbd5e1', textAlign: 'right' }}>w.e.f 01.01.2016 (₹)</th>
                  </tr>
                </thead>
                <tbody>
                  {hraSlabs2016.map((s, idx) => (
                    <tr key={s.slNo} style={{ borderBottom: '1px solid #e2e8f0', backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                      <td style={{ padding: '4px 8px', textAlign: 'center', fontWeight: 800 }}>{s.slNo}</td>
                      <td style={{ padding: '4px 8px', fontWeight: 700 }}>{s.label}</td>
                      <td style={{ padding: '4px 8px', textAlign: 'right' }}>
                        <input
                          type="number"
                          value={s.hra}
                          onChange={(e) => setHraSlabs2016((prev) => prev.map((x) => (x.slNo === s.slNo ? { ...x, hra: Number(e.target.value) || 0 } : x)))}
                          style={{ width: '80px', textAlign: 'right', padding: '2px 5px', borderRadius: '4px', border: '1px solid #cbd5e1', fontWeight: 800 }}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="button" onClick={() => setActiveStep('DA')} style={{ backgroundColor: '#1d4ed8', color: '#ffffff', border: 'none', borderRadius: '8px', padding: '0.5rem 1.15rem', fontWeight: 900, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
              Next: 2. DA TABLE INPUT <ChevronRight size={16} />
            </button>
          </div>
        </div>
      )}

      {/* STEP 2: DA TABLE INPUT */}
      {activeStep === 'DA' && (
        <div className="no-print" style={{ backgroundColor: '#ffffff', border: '1.5px solid #93c5fd', borderRadius: '12px', padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', borderBottom: '1.5px solid #e2e8f0', paddingBottom: '0.65rem' }}>
            <div>
              <div style={{ fontWeight: 900, fontSize: '1rem', color: '#1e3a8a' }}>MONTHLY DA RATES (JAN-2000 TO DEC-2026)</div>
              <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#475569' }}>324 Months Official Dearness Allowance Schedule • Edit any month&apos;s DA % if needed</div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <label style={{ fontSize: '0.82rem', fontWeight: 800 }}>Filter Year:</label>
              <select value={daYearFilter} onChange={(e) => setDaYearFilter(e.target.value)} style={{ padding: '0.35rem 0.65rem', borderRadius: '6px', border: '1px solid #93c5fd', fontWeight: 800 }}>
                <option value="ALL">All Years (2000 – 2026)</option>
                {Array.from({ length: 27 }, (_, i) => 2000 + i).map((yr) => (
                  <option key={yr} value={yr}>{yr}</option>
                ))}
              </select>
              <button type="button" onClick={() => setMonthlyDaRates(buildDefaultMonthlyDaRates())} style={{ padding: '0.35rem 0.75rem', borderRadius: '6px', border: '1px solid #cbd5e1', backgroundColor: '#f1f5f9', fontWeight: 800, fontSize: '0.78rem', cursor: 'pointer' }}>
                Reset DA Table
              </button>
            </div>
          </div>

          <div style={{ maxHeight: '420px', overflowY: 'auto', border: '1px solid #cbd5e1', borderRadius: '8px' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
              <thead style={{ position: 'sticky', top: 0, zIndex: 2 }}>
                <tr style={{ backgroundColor: '#1f4e78', color: '#ffffff' }}>
                  <th style={{ padding: '7px 10px', textAlign: 'center' }}>Sl.No.</th>
                  <th style={{ padding: '7px 10px', textAlign: 'center' }}>Month</th>
                  <th style={{ padding: '7px 10px', textAlign: 'center' }}>DA Rate (%)</th>
                  <th style={{ padding: '7px 10px', textAlign: 'center' }}>Rate W.E.F.</th>
                </tr>
              </thead>
              <tbody>
                {filteredDaRates.map((r, idx) => (
                  <tr key={r.yearMonth} style={{ borderBottom: '1px solid #e2e8f0', backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                    <td style={{ padding: '5px 10px', textAlign: 'center', fontWeight: 800 }}>{r.slNo}</td>
                    <td style={{ padding: '5px 10px', textAlign: 'center', fontWeight: 800 }}>{r.month}</td>
                    <td style={{ padding: '5px 10px', textAlign: 'center' }}>
                      <input
                        type="number"
                        value={r.daRate}
                        onChange={(e) => setMonthlyDaRates((prev) => prev.map((x) => (x.yearMonth === r.yearMonth ? { ...x, daRate: Number(e.target.value) || 0 } : x)))}
                        style={{ width: '75px', textAlign: 'center', padding: '2px 6px', borderRadius: '5px', border: '1px solid #cbd5e1', fontWeight: 900, color: '#1d4ed8' }}
                      />
                      <span style={{ marginLeft: '3px', fontWeight: 800 }}>%</span>
                    </td>
                    <td style={{ padding: '5px 10px', textAlign: 'center', fontWeight: 700, color: '#475569' }}>{r.wef}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <button type="button" onClick={() => setActiveStep('HRA')} style={{ backgroundColor: '#f1f5f9', color: '#0f172a', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '0.5rem 1rem', fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
              <ChevronLeft size={16} /> Back: 1. HRA TABLE INPUT
            </button>
            <button type="button" onClick={() => setActiveStep('PAY')} style={{ backgroundColor: '#1d4ed8', color: '#ffffff', border: 'none', borderRadius: '8px', padding: '0.5rem 1.15rem', fontWeight: 900, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
              Next: 3. PAY INPUT <ChevronRight size={16} />
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: PAY INPUT */}
      {activeStep === 'PAY' && (
        <div className="no-print" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          {/* 0. Reference Number & Subject Entry */}
          <div style={{ backgroundColor: '#ffffff', border: '1.5px solid #93c5fd', borderRadius: '10px', overflow: 'hidden' }}>
            <div style={{ backgroundColor: '#0f294a', color: '#ffffff', padding: '0.5rem 0.85rem', fontWeight: 900, fontSize: '0.86rem' }}>
              A1. REFERENCE NUMBER &amp; SUBJECT ENTRY (குறிப்பு எண் &amp; பொருள்)
            </div>
            <div style={{ padding: '0.85rem', display: 'grid', gridTemplateColumns: 'minmax(260px, 1fr) minmax(360px, 2fr)', gap: '0.85rem', fontSize: '0.82rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                <div>
                  <label style={{ fontWeight: 800, display: 'block', marginBottom: '2px' }}>Reference Number (குறிப்பு எண்)</label>
                  <input
                    type="text"
                    value={empDetails.refNo || ''}
                    onChange={(e) => {
                      setSaveMessage('');
                      setEmpDetails((p) => ({ ...p, refNo: e.target.value }));
                    }}
                    placeholder="e.g. 523/OS/2026"
                    style={{ width: '100%', padding: '0.42rem 0.55rem', borderRadius: '6px', border: '1px solid #cbd5e1', fontWeight: 800 }}
                  />
                </div>
                <div>
                  <label style={{ fontWeight: 800, display: 'block', marginBottom: '2px' }}>Reference Date (நாள் - DD-MM-YYYY)</label>
                  <DdmmyyyyDateInput
                    value={empDetails.refDate}
                    onChange={(iso) => {
                      setSaveMessage('');
                      setEmpDetails((p) => ({ ...p, refDate: iso }));
                    }}
                  />
                </div>
              </div>
              <div>
                <label style={{ fontWeight: 800, display: 'block', marginBottom: '2px' }}>Subject (பொருள் — Up to 3 Lines)</label>
                <textarea
                  rows={3}
                  value={empDetails.subject || ''}
                  onChange={(e) => {
                    setSaveMessage('');
                    setEmpDetails((p) => ({ ...p, subject: e.target.value }));
                  }}
                  placeholder="Enter Subject (up to 3 lines)..."
                  style={{ width: '100%', padding: '0.45rem 0.6rem', borderRadius: '6px', border: '1px solid #cbd5e1', fontWeight: 700, fontSize: '0.82rem', resize: 'vertical', lineHeight: 1.45 }}
                />
              </div>
            </div>
          </div>

          {/* A. Employee Details */}
          <div style={{ backgroundColor: '#ffffff', border: '1.5px solid #93c5fd', borderRadius: '10px', overflow: 'hidden' }}>
            <div style={{ backgroundColor: '#1e3a8a', color: '#ffffff', padding: '0.5rem 0.85rem', fontWeight: 900, fontSize: '0.86rem' }}>
              A. EMPLOYEE DETAILS &amp; CLAIM PERIOD
            </div>
            <div style={{ padding: '0.85rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.65rem', fontSize: '0.8rem' }}>
              {employees.length > 0 && (
                <div>
                  <label style={{ fontWeight: 800, display: 'block', marginBottom: '2px' }}>Select from Employee Master</label>
                  <select onChange={(e) => handleSelectMasterEmployee(e.target.value)} style={{ width: '100%', padding: '0.38rem', borderRadius: '6px', border: '1.5px solid #2563eb', fontWeight: 800 }}>
                    <option value="">-- Select Employee --</option>
                    {employees.map((e) => (
                      <option key={e.id} value={e.id}>{e.employeeNo} — {e.name}</option>
                    ))}
                  </select>
                </div>
              )}
              {[
                ['Employee Name', 'name', 'text'],
                ['Designation', 'designation', 'text'],
                ['Employee No.', 'employeeNo', 'text'],
                ['Pay Scale', 'payScale', 'text'],
                ['Department / Office', 'department', 'text'],
                ['Claim From (DD-MM-YYYY)', 'claimFrom', 'ddmmyyyy'],
                ['Claim To (DD-MM-YYYY)', 'claimTo', 'ddmmyyyy'],
                ['CPS %', 'cpsRate', 'number']
              ].map(([lbl, k, type]) => (
                <div key={k}>
                  <label style={{ fontWeight: 800, display: 'block', marginBottom: '2px' }}>{lbl}</label>
                  {type === 'ddmmyyyy' ? (
                    <DdmmyyyyDateInput
                      value={empDetails[k]}
                      onChange={(iso) => {
                        setSaveMessage('');
                        setEmpDetails((p) => ({ ...p, [k]: iso }));
                      }}
                    />
                  ) : (
                    <input
                      type={type}
                      value={empDetails[k]}
                      onChange={(e) => {
                        setSaveMessage('');
                        setEmpDetails((p) => ({ ...p, [k]: e.target.value }));
                      }}
                      style={{ width: '100%', padding: '0.38rem', borderRadius: '6px', border: '1px solid #cbd5e1', fontWeight: 700 }}
                    />
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* B. Unified Input Data Table */}
          <div style={{ backgroundColor: '#ffffff', border: '1.5px solid #93c5fd', borderRadius: '10px', overflow: 'hidden' }}>
            <div style={{ backgroundColor: '#1e3a8a', color: '#ffffff', padding: '0.55rem 0.9rem', fontWeight: 900, fontSize: '0.92rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
              <span>Input Data (Due &amp; Drawn Pay, OA, MA — HRA &amp; DA Auto-Calculated)</span>
              <button
                type="button"
                onClick={() =>
                  setInputDataRows((p) => [
                    ...p,
                    { id: Date.now(), effectDate: '2026-01-01', duePay: 0, dueOa: 0, dueMa: 0, drawnPay: 0, drawnOa: 0, drawnMa: 0 }
                  ])
                }
                style={{ backgroundColor: '#16a34a', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '4px 10px', fontWeight: 800, fontSize: '0.78rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
              >
                <Plus size={14} /> Add Row
              </button>
            </div>
            <div style={{ overflowX: 'auto', padding: '0.75rem' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem', minWidth: '980px' }}>
                <thead>
                  <tr style={{ backgroundColor: '#cbd5e1', color: '#0f172a', textAlign: 'center', fontWeight: 900 }}>
                    <th rowSpan={2} style={{ padding: '7px 8px', border: '1px solid #475569' }}>Effect Date</th>
                    <th style={{ padding: '5px 8px', border: '1px solid #475569', backgroundColor: '#dbeafe', color: '#1e3a8a' }}>Due</th>
                    <th style={{ padding: '5px 8px', border: '1px solid #475569', backgroundColor: '#dbeafe', color: '#1e3a8a' }}>Due</th>
                    <th style={{ padding: '5px 8px', border: '1px solid #475569', backgroundColor: '#dbeafe', color: '#1e3a8a' }}>Due</th>
                    <th style={{ padding: '5px 8px', border: '1px solid #475569', backgroundColor: '#dbeafe', color: '#1e3a8a' }}>Due</th>
                    <th style={{ padding: '5px 8px', border: '1px solid #475569', backgroundColor: '#dbeafe', color: '#1e3a8a' }}>Due</th>
                    <th style={{ padding: '5px 8px', border: '1px solid #475569', backgroundColor: '#dcfce7', color: '#166534' }}>Drawn</th>
                    <th style={{ padding: '5px 8px', border: '1px solid #475569', backgroundColor: '#dcfce7', color: '#166534' }}>Drawn</th>
                    <th style={{ padding: '5px 8px', border: '1px solid #475569', backgroundColor: '#dcfce7', color: '#166534' }}>Drawn</th>
                    <th style={{ padding: '5px 8px', border: '1px solid #475569', backgroundColor: '#dcfce7', color: '#166534' }}>Drawn</th>
                    <th style={{ padding: '5px 8px', border: '1px solid #475569', backgroundColor: '#dcfce7', color: '#166534' }}>Drawn</th>
                    <th rowSpan={2} style={{ padding: '7px 8px', border: '1px solid #475569' }}>Del</th>
                  </tr>
                  <tr style={{ backgroundColor: '#e2e8f0', color: '#0f172a', textAlign: 'center', fontWeight: 800 }}>
                    <th style={{ padding: '6px', border: '1px solid #475569' }}>Pay</th>
                    <th style={{ padding: '6px', border: '1px solid #475569' }}>OA</th>
                    <th style={{ padding: '6px', border: '1px solid #475569' }}>MA</th>
                    <th style={{ padding: '6px', border: '1px solid #475569' }}>HRA (Auto Calculate)</th>
                    <th style={{ padding: '6px', border: '1px solid #475569' }}>DA (Auto Calculate)</th>
                    <th style={{ padding: '6px', border: '1px solid #475569' }}>Pay</th>
                    <th style={{ padding: '6px', border: '1px solid #475569' }}>OA</th>
                    <th style={{ padding: '6px', border: '1px solid #475569' }}>MA</th>
                    <th style={{ padding: '6px', border: '1px solid #475569' }}>HRA (Auto Calculate)</th>
                    <th style={{ padding: '6px', border: '1px solid #475569' }}>DA (Auto Calculate)</th>
                  </tr>
                </thead>
                <tbody>
                  {inputDataRows.map((row) => {
                    const ym = (row.effectDate || '2015-01-01').slice(0, 7);
                    const midIso = `${ym}-15`;
                    const daRate = lookupDaRate(ym, monthlyDaRates);
                    const dueHraAuto = lookupHraAmount(row.duePay, midIso, hraSlabs2000, hraSlabs2016);
                    const dueDaAuto = Math.round((Number(row.duePay) || 0) * (daRate / 100));
                    const drawnHraAuto = lookupHraAmount(row.drawnPay, midIso, hraSlabs2000, hraSlabs2016);
                    const hasCustomDrawnHra = row.drawnHraOverride !== undefined && row.drawnHraOverride !== null && row.drawnHraOverride !== '';
                    const drawnHraDisplay = hasCustomDrawnHra ? Number(row.drawnHraOverride) || 0 : drawnHraAuto;
                    const isEditingHra = editingDrawnHraId === row.id;
                    const drawnDaAuto = Math.round((Number(row.drawnPay) || 0) * (daRate / 100));

                    return (
                      <tr key={row.id} style={{ borderBottom: '1px solid #cbd5e1', backgroundColor: '#ffffff' }}>
                        <td style={{ padding: '4px 6px', border: '1px solid #cbd5e1', minWidth: '132px' }}>
                          <DdmmyyyyDateInput
                            value={row.effectDate}
                            onChange={(iso) => setInputDataRows((p) => p.map((x) => (x.id === row.id ? { ...x, effectDate: iso } : x)))}
                          />
                        </td>
                        <td style={{ padding: '4px 6px', border: '1px solid #cbd5e1' }}>
                          <input type="number" value={row.duePay} onChange={(e) => setInputDataRows((p) => p.map((x) => (x.id === row.id ? { ...x, duePay: e.target.value } : x)))} style={{ width: '82px', padding: '3px 5px', borderRadius: '4px', border: '1px solid #94a3b8', fontWeight: 800, textAlign: 'right' }} />
                        </td>
                        <td style={{ padding: '4px 6px', border: '1px solid #cbd5e1' }}>
                          <input type="number" value={row.dueOa} onChange={(e) => setInputDataRows((p) => p.map((x) => (x.id === row.id ? { ...x, dueOa: e.target.value } : x)))} style={{ width: '64px', padding: '3px 5px', borderRadius: '4px', border: '1px solid #94a3b8', textAlign: 'right' }} />
                        </td>
                        <td style={{ padding: '4px 6px', border: '1px solid #cbd5e1' }}>
                          <input type="number" value={row.dueMa} onChange={(e) => setInputDataRows((p) => p.map((x) => (x.id === row.id ? { ...x, dueMa: e.target.value } : x)))} style={{ width: '64px', padding: '3px 5px', borderRadius: '4px', border: '1px solid #94a3b8', textAlign: 'right' }} />
                        </td>
                        <td style={{ padding: '4px 8px', border: '1px solid #cbd5e1', textAlign: 'right', backgroundColor: '#eff6ff', fontWeight: 800, color: '#1e3a8a' }}>
                          {formatInr(dueHraAuto)}
                        </td>
                        <td style={{ padding: '4px 8px', border: '1px solid #cbd5e1', textAlign: 'right', backgroundColor: '#eff6ff', fontWeight: 800, color: '#1e3a8a' }}>
                          {formatInr(dueDaAuto)} <span style={{ fontSize: '0.68rem', color: '#475569' }}>({daRate}%)</span>
                        </td>
                        <td style={{ padding: '4px 6px', border: '1px solid #cbd5e1' }}>
                          <input type="number" value={row.drawnPay} onChange={(e) => setInputDataRows((p) => p.map((x) => (x.id === row.id ? { ...x, drawnPay: e.target.value } : x)))} style={{ width: '82px', padding: '3px 5px', borderRadius: '4px', border: '1px solid #94a3b8', fontWeight: 800, textAlign: 'right' }} />
                        </td>
                        <td style={{ padding: '4px 6px', border: '1px solid #cbd5e1' }}>
                          <input type="number" value={row.drawnOa} onChange={(e) => setInputDataRows((p) => p.map((x) => (x.id === row.id ? { ...x, drawnOa: e.target.value } : x)))} style={{ width: '64px', padding: '3px 5px', borderRadius: '4px', border: '1px solid #94a3b8', textAlign: 'right' }} />
                        </td>
                        <td style={{ padding: '4px 6px', border: '1px solid #cbd5e1' }}>
                          <input type="number" value={row.drawnMa} onChange={(e) => setInputDataRows((p) => p.map((x) => (x.id === row.id ? { ...x, drawnMa: e.target.value } : x)))} style={{ width: '64px', padding: '3px 5px', borderRadius: '4px', border: '1px solid #94a3b8', textAlign: 'right' }} />
                        </td>
                        <td style={{ padding: '4px 8px', border: '1px solid #cbd5e1', textAlign: 'right', backgroundColor: '#f0fdf4', fontWeight: 800, color: '#166534' }}>
                          {isEditingHra ? (
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                              <input
                                type="number"
                                value={hasCustomDrawnHra ? row.drawnHraOverride : drawnHraAuto}
                                onChange={(e) =>
                                  setInputDataRows((p) =>
                                    p.map((x) => (x.id === row.id ? { ...x, drawnHraOverride: e.target.value } : x))
                                  )
                                }
                                style={{ width: '72px', padding: '2px 5px', borderRadius: '4px', border: '1.5px solid #16a34a', textAlign: 'right', fontWeight: 800 }}
                              />
                              <button
                                type="button"
                                onClick={() => setEditingDrawnHraId(null)}
                                style={{ backgroundColor: '#16a34a', color: '#ffffff', border: 'none', borderRadius: '4px', padding: '2px 6px', fontSize: '0.7rem', fontWeight: 800, cursor: 'pointer' }}
                              >
                                Done
                              </button>
                              {hasCustomDrawnHra && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setInputDataRows((p) =>
                                      p.map((x) => (x.id === row.id ? { ...x, drawnHraOverride: '' } : x))
                                    );
                                    setEditingDrawnHraId(null);
                                  }}
                                  title="Reset to Auto-Calculated HRA"
                                  style={{ backgroundColor: '#e2e8f0', color: '#0f172a', border: 'none', borderRadius: '4px', padding: '2px 5px', fontSize: '0.68rem', fontWeight: 800, cursor: 'pointer' }}
                                >
                                  Auto
                                </button>
                              )}
                            </div>
                          ) : (
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                              <button
                                type="button"
                                onClick={() => setEditingDrawnHraId(row.id)}
                                style={{
                                  backgroundColor: '#ffffff',
                                  color: '#dc2626',
                                  border: '1px solid #fca5a5',
                                  borderRadius: '4px',
                                  padding: '1px 6px',
                                  fontSize: '0.72rem',
                                  fontWeight: 800,
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '3px'
                                }}
                              >
                                <Pencil size={11} /> Edit
                              </button>
                              <span>{formatInr(drawnHraDisplay)}</span>
                            </div>
                          )}
                        </td>
                        <td style={{ padding: '4px 8px', border: '1px solid #cbd5e1', textAlign: 'right', backgroundColor: '#f0fdf4', fontWeight: 800, color: '#166534' }}>
                          {formatInr(drawnDaAuto)} <span style={{ fontSize: '0.68rem', color: '#475569' }}>({daRate}%)</span>
                        </td>
                        <td style={{ padding: '4px 6px', border: '1px solid #cbd5e1', textAlign: 'center' }}>
                          <button type="button" onClick={() => setInputDataRows((p) => p.filter((x) => x.id !== row.id))} style={{ background: 'none', border: 'none', color: '#dc2626', cursor: 'pointer' }}>
                            <Trash2 size={15} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {saveMessage && (
            <div style={{ padding: '0.55rem 0.9rem', borderRadius: '8px', backgroundColor: '#dcfce7', border: '1px solid #86efac', color: '#166534', fontWeight: 800, fontSize: '0.84rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <CheckCircle2 size={16} />
              <span>{saveMessage}</span>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.55rem' }}>
            <button type="button" onClick={() => setActiveStep('DA')} style={{ backgroundColor: '#f1f5f9', color: '#0f172a', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '0.5rem 1rem', fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
              <ChevronLeft size={16} /> Back: 2. DA TABLE INPUT
            </button>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button type="button" onClick={() => handleSaveArrearInputs(false)} style={{ backgroundColor: '#1d4ed8', color: '#ffffff', border: 'none', borderRadius: '8px', padding: '0.5rem 1.15rem', fontWeight: 900, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                <Save size={15} /> Save
              </button>
              <button type="button" onClick={() => handleSaveArrearInputs(true)} style={{ backgroundColor: '#0f766e', color: '#ffffff', border: 'none', borderRadius: '8px', padding: '0.5rem 1.15rem', fontWeight: 900, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                <Save size={15} /> Update
              </button>
              <button type="button" onClick={() => setActiveStep('CALC')} style={{ backgroundColor: '#15803d', color: '#ffffff', border: 'none', borderRadius: '8px', padding: '0.5rem 1.15rem', fontWeight: 900, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                <Calculator size={15} /> Preview Report <ChevronRight size={15} />
              </button>
              <button type="button" onClick={handleDownloadPdf} style={{ backgroundColor: '#dc2626', color: '#ffffff', border: 'none', borderRadius: '8px', padding: '0.5rem 1rem', fontWeight: 900, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                <FileText size={15} /> Download PDF
              </button>
              <button type="button" onClick={handleDownloadExcel} style={{ backgroundColor: '#15803d', color: '#ffffff', border: 'none', borderRadius: '8px', padding: '0.5rem 1rem', fontWeight: 900, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                <Download size={15} /> Download Excel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* STEP 4: MONTH-WISE ARREAR CALCULATION */}
      {activeStep === 'CALC' && (
        <>
          {/* Summary + Calculation Options */}
          <div style={{ display: 'grid', gridTemplateColumns: '1.6fr 1fr', gap: '0.75rem' }}>
            <div style={{ backgroundColor: '#ffffff', border: '1.5px solid #93c5fd', borderRadius: '10px', overflow: 'hidden' }}>
              <div style={{ backgroundColor: '#1e3a8a', color: '#ffffff', padding: '0.45rem 0.85rem', fontWeight: 900, fontSize: '0.86rem' }}>
                SUMMARY OF ARREAR CLAIM (₹) — ({calculatedRows.length} Months)
              </div>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                <thead>
                  <tr style={{ backgroundColor: '#eff6ff', color: '#0f2d5c' }}>
                    <th style={{ padding: '6px 8px', textAlign: 'center', borderBottom: '1px solid #cbd5e1' }}>Sl.No</th>
                    <th style={{ padding: '6px 8px', textAlign: 'left', borderBottom: '1px solid #cbd5e1' }}>Particulars</th>
                    <th style={{ padding: '6px 8px', textAlign: 'right', borderBottom: '1px solid #cbd5e1' }}>Due Amount (₹)</th>
                    <th style={{ padding: '6px 8px', textAlign: 'right', borderBottom: '1px solid #cbd5e1' }}>Drawn Amount (₹)</th>
                    <th style={{ padding: '6px 8px', textAlign: 'right', borderBottom: '1px solid #cbd5e1', color: '#dc2626' }}>Arrear Amount (₹)</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    [1, 'Pay Arrear', summary.duePay, summary.drawnPay, summary.diffPay],
                    [2, 'DA Arrear', summary.dueDa, summary.drawnDa, summary.diffDa],
                    [3, 'HRA Arrear', summary.dueHra, summary.drawnHra, summary.diffHra],
                    [4, 'Other Allowances Arrear', summary.dueOther, summary.drawnOther, summary.diffOther],
                    [5, 'Medical Allowance Arrear', summary.dueMed, summary.drawnMed, summary.diffMed]
                  ].map(([sl, name, due, drawn, diff]) => (
                    <tr key={sl} style={{ borderBottom: '1px solid #e2e8f0' }}>
                      <td style={{ padding: '5px 8px', textAlign: 'center', fontWeight: 800 }}>{sl}</td>
                      <td style={{ padding: '5px 8px', fontWeight: 800 }}>{name}</td>
                      <td style={{ padding: '5px 8px', textAlign: 'right', fontWeight: 700 }}>{formatInr(due)}</td>
                      <td style={{ padding: '5px 8px', textAlign: 'right', fontWeight: 700 }}>{formatInr(drawn)}</td>
                      <td style={{ padding: '5px 8px', textAlign: 'right', fontWeight: 900, color: '#dc2626' }}>{formatInr(diff)}</td>
                    </tr>
                  ))}
                  <tr style={{ backgroundColor: '#fee2e2', fontWeight: 900 }}>
                    <td colSpan={2} style={{ padding: '6px 8px', textAlign: 'center', color: '#991b1b' }}>Grand Total (Gross Arrear)</td>
                    <td style={{ padding: '6px 8px', textAlign: 'right' }}>{formatInr(summary.dueTotal)}</td>
                    <td style={{ padding: '6px 8px', textAlign: 'right' }}>{formatInr(summary.drawnTotal)}</td>
                    <td style={{ padding: '6px 8px', textAlign: 'right', color: '#dc2626', fontSize: '0.94rem' }}>{formatInr(summary.diffTotal)}</td>
                  </tr>
                  <tr style={{ backgroundColor: '#fef9c3', fontWeight: 900 }}>
                    <td colSpan={4} style={{ padding: '6px 8px', textAlign: 'right', color: '#78350f' }}>
                      Less CPS Deduction ({empDetails.cpsRate}%): {formatInr(summary.cpsDed)} | NET PAYABLE ARREAR:
                    </td>
                    <td style={{ padding: '6px 8px', textAlign: 'right', color: '#dc2626', fontSize: '0.98rem' }}>
                      ₹ {formatInr(summary.netArrear)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="no-print" style={{ backgroundColor: '#ffffff', border: '1.5px solid #93c5fd', borderRadius: '10px', padding: '0.85rem', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '0.65rem' }}>
              <div style={{ fontWeight: 900, fontSize: '0.88rem', color: '#1e3a8a' }}>CALCULATION OPTIONS</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.82rem', fontWeight: 800 }}>
                {[
                  ['pay', 'Pay Arrear'],
                  ['da', 'DA Arrear (from DA Table)'],
                  ['hra', 'HRA Arrear (from HRA Slabs)'],
                  ['other', 'Other Allowances Arrear'],
                  ['medical', 'Medical Allowance Arrear']
                ].map(([k, lbl]) => (
                  <label key={k} style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', cursor: 'pointer' }}>
                    <input type="checkbox" checked={calcOptions[k]} onChange={(e) => setCalcOptions((p) => ({ ...p, [k]: e.target.checked }))} />
                    <span>{lbl}</span>
                  </label>
                ))}
              </div>
              <button type="button" onClick={() => setActiveStep('PAY')} style={{ backgroundColor: '#f1f5f9', color: '#0f172a', border: '1px solid #cbd5e1', borderRadius: '7px', padding: '0.45rem 0.85rem', fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '4px' }}>
                <ChevronLeft size={15} /> Back to Pay Input
              </button>
            </div>
          </div>

          {/* Month-wise Arrear Calculation Report (Excel-Style, Clean, Full Width) */}
          <div style={{ backgroundColor: '#ffffff', border: '2px solid #14532d', borderRadius: '6px', overflow: 'hidden' }}>
            <div style={{ padding: '0.65rem 1rem', textAlign: 'center', borderBottom: '2px solid #14532d', backgroundColor: '#ffffff' }}>
              <div style={{ fontWeight: 900, fontSize: '1.15rem', color: '#0f172a', letterSpacing: '0.4px' }}>
                GOVERNMENT HOSPITAL, VIRUDHACHALAM
              </div>
              <div style={{ fontWeight: 900, fontSize: '0.98rem', color: '#0f172a', marginTop: '2px' }}>
                MONTH-WISE ARREAR CALCULATION (PAY, DA, HRA, OTHER &amp; MEDICAL ALLOWANCE)
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.6fr', border: '1px solid #94a3b8', marginTop: '0.45rem', textAlign: 'left', fontSize: '0.82rem' }}>
                <div style={{ padding: '0.4rem 0.65rem', borderRight: '1px solid #94a3b8', fontWeight: 800 }}>
                  <div>Ref. No. : {empDetails.refNo || '—'}</div>
                  <div style={{ marginTop: '2px' }}>Dated &nbsp;&nbsp;: {isoToDdmmyyyy(empDetails.refDate) || '—'}</div>
                </div>
                <div style={{ padding: '0.4rem 0.65rem', fontWeight: 700, whiteSpace: 'pre-line', backgroundColor: '#f8fafc' }}>
                  <strong>Subject :</strong> {empDetails.subject || '—'}
                </div>
              </div>
              <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#0f172a', marginTop: '6px' }}>
                Employee : <strong>{empDetails.name} ({empDetails.employeeNo})</strong> &nbsp;|&nbsp; Designation : <strong>{empDetails.designation}</strong> &nbsp;|&nbsp; CPS : <strong>{empDetails.cpsRate}%</strong> &nbsp;|&nbsp; Claim Period : <strong>{isoToDdmmyyyy(empDetails.claimFrom)} to {isoToDdmmyyyy(empDetails.claimTo)} ({calculatedRows.length} Months)</strong>
              </div>
            </div>

            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.76rem' }}>
                <thead>
                  <tr style={{ backgroundColor: '#0f294a', color: '#ffffff', textAlign: 'center' }}>
                    <th rowSpan={2} style={{ padding: '6px 5px', border: '1px solid #475569' }}>Sl.<br />No.</th>
                    <th rowSpan={2} style={{ padding: '6px 6px', border: '1px solid #475569' }}>Month</th>
                    <th rowSpan={2} style={{ padding: '6px 5px', border: '1px solid #475569' }}>DA %</th>
                    <th colSpan={6} style={{ padding: '5px', border: '1px solid #475569', backgroundColor: '#fde047', color: '#0f172a', fontWeight: 900 }}>DUE (Entitlement)</th>
                    <th colSpan={6} style={{ padding: '5px', border: '1px solid #475569', backgroundColor: '#1d4ed8', color: '#ffffff', fontWeight: 900 }}>DRAWN (Already Received)</th>
                    <th colSpan={6} style={{ padding: '5px', border: '1px solid #475569', backgroundColor: '#fecaca', color: '#0f172a', fontWeight: 900 }}>DIFFERENCE / ARREAR</th>
                    <th rowSpan={2} style={{ padding: '6px 5px', border: '1px solid #475569', backgroundColor: '#0f294a', color: '#ffffff' }}>CPS<br />Ded.</th>
                    <th rowSpan={2} style={{ padding: '6px 5px', border: '1px solid #475569', backgroundColor: '#fecaca', color: '#991b1b', fontWeight: 900 }}>NET<br />Arrear</th>
                  </tr>
                  <tr style={{ backgroundColor: '#f8fafc', color: '#0f172a', textAlign: 'center', fontWeight: 800 }}>
                    {['Pay', 'DA', 'HRA', 'OA', 'MA', 'Total', 'Pay', 'DA', 'HRA', 'OA', 'MA', 'Total', 'Pay', 'DA', 'HRA', 'OA', 'MA', 'Total'].map((h, i) => (
                      <th key={i} style={{ padding: '4px 5px', border: '1px solid #94a3b8', color: i >= 12 ? '#dc2626' : '#0f172a' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {calculatedRows.map((r, idx) => (
                    <tr key={r.label} style={{ backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafc', textAlign: 'right' }}>
                      <td style={{ padding: '4px 6px', border: '1px solid #cbd5e1', textAlign: 'center', fontWeight: 800 }}>{r.slNo}</td>
                      <td style={{ padding: '4px 6px', border: '1px solid #cbd5e1', textAlign: 'center', fontWeight: 800, whiteSpace: 'nowrap' }}>{r.label}</td>
                      <td style={{ padding: '4px 6px', border: '1px solid #cbd5e1', textAlign: 'center' }}>{r.daRate}%</td>
                      <td style={{ padding: '4px 6px', border: '1px solid #cbd5e1' }}>{formatReportAmount(r.duePay)}</td>
                      <td style={{ padding: '4px 6px', border: '1px solid #cbd5e1' }}>{formatReportAmount(r.dueDa)}</td>
                      <td style={{ padding: '4px 6px', border: '1px solid #cbd5e1' }}>{formatReportAmount(r.dueHra)}</td>
                      <td style={{ padding: '4px 6px', border: '1px solid #cbd5e1' }}>{formatReportAmount(r.dueOther)}</td>
                      <td style={{ padding: '4px 6px', border: '1px solid #cbd5e1' }}>{formatReportAmount(r.dueMed)}</td>
                      <td style={{ padding: '4px 6px', border: '1px solid #cbd5e1', fontWeight: 900 }}>{formatReportAmount(r.dueTotal)}</td>
                      <td style={{ padding: '4px 6px', border: '1px solid #cbd5e1' }}>{formatReportAmount(r.drawnPay)}</td>
                      <td style={{ padding: '4px 6px', border: '1px solid #cbd5e1' }}>{formatReportAmount(r.drawnDa)}</td>
                      <td style={{ padding: '4px 6px', border: '1px solid #cbd5e1' }}>{formatReportAmount(r.drawnHra)}</td>
                      <td style={{ padding: '4px 6px', border: '1px solid #cbd5e1' }}>{formatReportAmount(r.drawnOther)}</td>
                      <td style={{ padding: '4px 6px', border: '1px solid #cbd5e1' }}>{formatReportAmount(r.drawnMed)}</td>
                      <td style={{ padding: '4px 6px', border: '1px solid #cbd5e1', fontWeight: 900 }}>{formatReportAmount(r.drawnTotal)}</td>
                      <td style={{ padding: '4px 6px', border: '1px solid #cbd5e1', color: '#dc2626', fontWeight: 800 }}>{formatReportAmount(r.diffPay)}</td>
                      <td style={{ padding: '4px 6px', border: '1px solid #cbd5e1', color: '#dc2626', fontWeight: 800 }}>{formatReportAmount(r.diffDa)}</td>
                      <td style={{ padding: '4px 6px', border: '1px solid #cbd5e1', color: '#dc2626', fontWeight: 800 }}>{formatReportAmount(r.diffHra)}</td>
                      <td style={{ padding: '4px 6px', border: '1px solid #cbd5e1', color: '#dc2626', fontWeight: 800 }}>{formatReportAmount(r.diffOther)}</td>
                      <td style={{ padding: '4px 6px', border: '1px solid #cbd5e1', color: '#dc2626', fontWeight: 800 }}>{formatReportAmount(r.diffMed)}</td>
                      <td style={{ padding: '4px 6px', border: '1px solid #cbd5e1', color: '#dc2626', fontWeight: 900 }}>{formatReportAmount(r.diffTotal)}</td>
                      <td style={{ padding: '4px 6px', border: '1px solid #cbd5e1', fontWeight: 800 }}>{formatReportAmount(r.cpsDed)}</td>
                      <td style={{ padding: '4px 6px', border: '1px solid #cbd5e1', color: '#dc2626', fontWeight: 900, backgroundColor: '#fff1f2' }}>{formatReportAmount(r.netArrear)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr style={{ backgroundColor: '#dcfce7', fontWeight: 900, textAlign: 'right' }}>
                    <td colSpan={3} style={{ padding: '6px 8px', border: '1.5px solid #14532d', textAlign: 'center', fontSize: '0.84rem' }}>Total</td>
                    <td style={{ padding: '6px 6px', border: '1.5px solid #14532d' }}>{formatReportAmount(summary.duePay)}</td>
                    <td style={{ padding: '6px 6px', border: '1.5px solid #14532d' }}>{formatReportAmount(summary.dueDa)}</td>
                    <td style={{ padding: '6px 6px', border: '1.5px solid #14532d' }}>{formatReportAmount(summary.dueHra)}</td>
                    <td style={{ padding: '6px 6px', border: '1.5px solid #14532d' }}>{formatReportAmount(summary.dueOther)}</td>
                    <td style={{ padding: '6px 6px', border: '1.5px solid #14532d' }}>{formatReportAmount(summary.dueMed)}</td>
                    <td style={{ padding: '6px 6px', border: '1.5px solid #14532d' }}>{formatReportAmount(summary.dueTotal)}</td>
                    <td style={{ padding: '6px 6px', border: '1.5px solid #14532d' }}>{formatReportAmount(summary.drawnPay)}</td>
                    <td style={{ padding: '6px 6px', border: '1.5px solid #14532d' }}>{formatReportAmount(summary.drawnDa)}</td>
                    <td style={{ padding: '6px 6px', border: '1.5px solid #14532d' }}>{formatReportAmount(summary.drawnHra)}</td>
                    <td style={{ padding: '6px 6px', border: '1.5px solid #14532d' }}>{formatReportAmount(summary.drawnOther)}</td>
                    <td style={{ padding: '6px 6px', border: '1.5px solid #14532d' }}>{formatReportAmount(summary.drawnMed)}</td>
                    <td style={{ padding: '6px 6px', border: '1.5px solid #14532d' }}>{formatReportAmount(summary.drawnTotal)}</td>
                    <td style={{ padding: '6px 6px', border: '1.5px solid #14532d', color: '#dc2626' }}>{formatReportAmount(summary.diffPay)}</td>
                    <td style={{ padding: '6px 6px', border: '1.5px solid #14532d', color: '#dc2626' }}>{formatReportAmount(summary.diffDa)}</td>
                    <td style={{ padding: '6px 6px', border: '1.5px solid #14532d', color: '#dc2626' }}>{formatReportAmount(summary.diffHra)}</td>
                    <td style={{ padding: '6px 6px', border: '1.5px solid #14532d', color: '#dc2626' }}>{formatReportAmount(summary.diffOther)}</td>
                    <td style={{ padding: '6px 6px', border: '1.5px solid #14532d', color: '#dc2626' }}>{formatReportAmount(summary.diffMed)}</td>
                    <td style={{ padding: '6px 6px', border: '1.5px solid #14532d', color: '#dc2626' }}>{formatReportAmount(summary.diffTotal)}</td>
                    <td style={{ padding: '6px 6px', border: '1.5px solid #14532d' }}>{formatReportAmount(summary.cpsDed)}</td>
                    <td style={{ padding: '6px 6px', border: '1.5px solid #14532d', color: '#dc2626', backgroundColor: '#fee2e2', fontSize: '0.86rem' }}>{formatReportAmount(summary.netArrear)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

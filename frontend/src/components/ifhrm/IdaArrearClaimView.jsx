import React, { useState, useMemo } from 'react';
import ExcelJS from 'exceljs';
import { Calculator, Download, Printer, RotateCcw, Plus, Trash2 } from 'lucide-react';

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const DEFAULT_PAY_REVISIONS = [
  { id: 1, from: '2015-01-01', to: '2016-03-31', payRate: 11410, label: '₹ 9,300 – 34,800 + G.P. 4,450' },
  { id: 2, from: '2016-04-01', to: '2019-03-31', payRate: 12900, label: '₹ 9,900 – 37,100 + G.P. 4,600' },
  { id: 3, from: '2019-04-01', to: '2022-03-31', payRate: 15200, label: '₹ 11,100 – 41,900 + G.P. 4,800' },
  { id: 4, from: '2022-04-01', to: '2026-12-31', payRate: 17850, label: '₹ 12,100 – 45,700 + G.P. 5,000' }
];

const DEFAULT_DA_RATES = [
  { id: 1, from: '2015-01-01', to: '2015-06-30', rate: 100 },
  { id: 2, from: '2015-07-01', to: '2016-12-31', rate: 107 },
  { id: 3, from: '2017-01-01', to: '2017-12-31', rate: 112 },
  { id: 4, from: '2018-01-01', to: '2018-12-31', rate: 118 },
  { id: 5, from: '2019-01-01', to: '2020-12-31', rate: 124 },
  { id: 6, from: '2021-01-01', to: '2021-12-31', rate: 132 },
  { id: 7, from: '2022-01-01', to: '2023-12-31', rate: 142 },
  { id: 8, from: '2024-01-01', to: '2026-12-31', rate: 150 }
];

const DEFAULT_HRA_RATES = [
  { id: 1, from: '2015-01-01', to: '2019-03-31', rate: 6.0 },
  { id: 2, from: '2019-04-01', to: '2022-03-31', rate: 7.0 },
  { id: 3, from: '2022-04-01', to: '2026-12-31', rate: 8.0 }
];

const DEFAULT_OTHER_ALLOWANCES = [
  { id: 1, from: '2015-01-01', to: '2019-03-31', amount: 300 },
  { id: 2, from: '2019-04-01', to: '2022-03-31', amount: 400 },
  { id: 3, from: '2022-04-01', to: '2026-12-31', amount: 500 }
];

const DEFAULT_MEDICAL_ALLOWANCES = [
  { id: 1, from: '2015-01-01', to: '2019-03-31', amount: 600 },
  { id: 2, from: '2019-04-01', to: '2022-03-31', amount: 800 },
  { id: 3, from: '2022-04-01', to: '2026-12-31', amount: 1000 }
];

function formatInr(n) {
  return Number(n || 0).toLocaleString('en-IN');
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
    const midIso = `${y}-${String(m + 1).padStart(2, '0')}-15`;
    list.push({
      slNo: list.length + 1,
      year: y,
      monthIndex: m,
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

function findMatchingValue(rows, midIso, field, fallback = 0) {
  const found = (rows || []).find((r) => midIso >= (r.from || '') && midIso <= (r.to || '9999-12-31'));
  return found ? Number(found[field]) || 0 : fallback;
}

export default function IdaArrearClaimView({ employees = [] }) {
  const [empDetails, setEmpDetails] = useState({
    name: 'Tmt. R. Tamilchelvi',
    designation: 'Staff Nurse',
    employeeNo: '123456',
    payScale: '₹ 9,300 – 34,800 + G.P. 4,450',
    department: 'Health & Family Welfare',
    claimFrom: '2015-01-01',
    claimTo: '2026-12-31',
    cpsRate: 10
  });

  const [payRevisions, setPayRevisions] = useState(DEFAULT_PAY_REVISIONS);
  const [daRates, setDaRates] = useState(DEFAULT_DA_RATES);
  const [hraRates, setHraRates] = useState(DEFAULT_HRA_RATES);
  const [otherAllowances, setOtherAllowances] = useState(DEFAULT_OTHER_ALLOWANCES);
  const [medicalAllowances, setMedicalAllowances] = useState(DEFAULT_MEDICAL_ALLOWANCES);

  const [drawnInput, setDrawnInput] = useState({
    from: '2015-01-01',
    to: '2026-12-31',
    pay: 7856,
    da: 7856,
    hra: 640,
    other: 300,
    medical: 600
  });

  const [calcOptions, setCalcOptions] = useState({
    pay: true,
    da: true,
    hra: true,
    other: true,
    medical: true
  });

  const [calcVersion, setCalcVersion] = useState(1);

  const handleSelectMasterEmployee = (empId) => {
    const found = employees.find((e) => String(e.id) === String(empId));
    if (!found) return;
    setEmpDetails((p) => ({
      ...p,
      name: found.name || p.name,
      designation: found.designation || p.designation,
      employeeNo: found.employeeNo || p.employeeNo,
      payScale: found.payScale || p.payScale,
      department: found.department || p.department
    }));
  };

  const calculatedRows = useMemo(() => {
    const months = generateMonthList(empDetails.claimFrom, empDetails.claimTo);
    const cpsPct = Math.max(0, Number(empDetails.cpsRate) || 0) / 100;

    return months.map((m) => {
      const payRate = findMatchingValue(payRevisions, m.midIso, 'payRate', 0);
      const daRate = findMatchingValue(daRates, m.midIso, 'rate', 0);
      const hraRate = findMatchingValue(hraRates, m.midIso, 'rate', 0);
      const otherDueAmt = findMatchingValue(otherAllowances, m.midIso, 'amount', 0);
      const medDueAmt = findMatchingValue(medicalAllowances, m.midIso, 'amount', 0);

      const ratio = m.monthDays > 0 ? m.claimDays / m.monthDays : 1;
      const duePay = calcOptions.pay ? Math.round(payRate * ratio) : 0;
      const dueDa = calcOptions.da ? Math.round(duePay * (daRate / 100)) : 0;
      const dueHra = calcOptions.hra ? Math.round(duePay * (hraRate / 100)) : 0;
      const dueOther = calcOptions.other ? Math.round(otherDueAmt * ratio) : 0;
      const dueMed = calcOptions.medical ? Math.round(medDueAmt * ratio) : 0;
      const dueTotal = duePay + dueDa + dueHra + dueOther + dueMed;

      const inDrawnRange = m.midIso >= (drawnInput.from || '') && m.midIso <= (drawnInput.to || '9999-12-31');
      const drawnPay = inDrawnRange && calcOptions.pay ? Number(drawnInput.pay) || 0 : 0;
      const drawnDa = inDrawnRange && calcOptions.da ? Number(drawnInput.da) || 0 : 0;
      const drawnHra = inDrawnRange && calcOptions.hra ? Number(drawnInput.hra) || 0 : 0;
      const drawnOther = inDrawnRange && calcOptions.other ? Number(drawnInput.other) || 0 : 0;
      const drawnMed = inDrawnRange && calcOptions.medical ? Number(drawnInput.medical) || 0 : 0;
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
        hraRate,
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
  }, [empDetails, payRevisions, daRates, hraRates, otherAllowances, medicalAllowances, drawnInput, calcOptions, calcVersion]);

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

  const handleReset = () => {
    setPayRevisions(DEFAULT_PAY_REVISIONS);
    setDaRates(DEFAULT_DA_RATES);
    setHraRates(DEFAULT_HRA_RATES);
    setOtherAllowances(DEFAULT_OTHER_ALLOWANCES);
    setMedicalAllowances(DEFAULT_MEDICAL_ALLOWANCES);
    setDrawnInput({ from: '2015-01-01', to: '2026-12-31', pay: 7856, da: 7856, hra: 640, other: 300, medical: 600 });
    setCalcOptions({ pay: true, da: true, hra: true, other: true, medical: true });
    setCalcVersion((v) => v + 1);
  };

  // Multi-Sheet Print-Ready A4 Landscape Excel Export with Live Formulas
  const handleDownloadExcel = async () => {
    const wb = new ExcelJS.Workbook();
    const cpsPct = Math.max(0, Number(empDetails.cpsRate) || 0) / 100;

    // 1. Summary Sheet
    const wsSum = wb.addWorksheet('Summary', {
      pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 1 }
    });
    wsSum.addRow(['IDA ARREAR CLAIM – GRAND SUMMARY (JAN 2015 – DEC 2026)']).font = { bold: true, size: 14, color: { argb: 'FF1E3A8A' } };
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
      r.getCell(3).numFmt = '#,##0';
      r.getCell(4).numFmt = '#,##0';
      r.getCell(5).numFmt = '#,##0';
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
      if (col >= 3) c.numFmt = '#,##0';
    });
    wsSum.columns = [{ width: 10 }, { width: 30 }, { width: 20 }, { width: 20 }, { width: 24 }];

    // 2. Consolidated DUE / DRAWN / DIFFERENCE Sheet
    const wsCon = wb.addWorksheet('Consolidated_Arrear', {
      pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 }
    });
    wsCon.addRow([
      'Sl. No.', 'Month', 'DA Rate %', 'Claim Days', 'Month Days', 'Pay Rate',
      'Due Pay', 'Due DA', 'Due HRA', 'Due Other', 'Due Med.', 'Due Total',
      'Drawn Pay', 'Drawn DA', 'Drawn HRA', 'Drawn Other', 'Drawn Med.', 'Drawn Total',
      'Diff Pay', 'Diff DA', 'Diff HRA', 'Diff Other', 'Diff Med.', 'Diff Total',
      'CPS Ded.', 'NET Arrear'
    ]).eachCell((c, col) => {
      c.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 9 };
      c.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: col >= 19 ? 'FF991B1B' : col >= 13 ? 'FF1D4ED8' : 'FF1E3A8A' }
      };
      c.alignment = { horizontal: 'center', wrapText: true };
    });

    calculatedRows.forEach((r, idx) => {
      const rowNum = idx + 2;
      const excelRow = wsCon.addRow([
        r.slNo, r.label, r.daRate, r.claimDays, r.monthDays, r.payRate,
        r.duePay, r.dueDa, r.dueHra, r.dueOther, r.dueMed, { formula: `=SUM(G${rowNum}:K${rowNum})` },
        r.drawnPay, r.drawnDa, r.drawnHra, r.drawnOther, r.drawnMed, { formula: `=SUM(M${rowNum}:Q${rowNum})` },
        { formula: `=G${rowNum}-M${rowNum}` },
        { formula: `=H${rowNum}-N${rowNum}` },
        { formula: `=I${rowNum}-O${rowNum}` },
        { formula: `=J${rowNum}-P${rowNum}` },
        { formula: `=K${rowNum}-Q${rowNum}` },
        { formula: `=L${rowNum}-R${rowNum}` },
        { formula: `=ROUND(MAX(0,(S${rowNum}+T${rowNum})*${cpsPct}),0)` },
        { formula: `=X${rowNum}-Y${rowNum}` }
      ]);
      for (let c = 19; c <= 26; c++) {
        excelRow.getCell(c).font = { bold: c === 24 || c === 26, color: { argb: 'FFDC2626' }, size: 9 };
      }
      for (let c = 6; c <= 26; c++) {
        excelRow.getCell(c).numFmt = '#,##0';
      }
    });

    const lastRow = calculatedRows.length + 1;
    const totRow = wsCon.addRow([
      '', 'GRAND TOTAL', '', '', '', '',
      { formula: `=SUM(G2:G${lastRow})` },
      { formula: `=SUM(H2:H${lastRow})` },
      { formula: `=SUM(I2:I${lastRow})` },
      { formula: `=SUM(J2:J${lastRow})` },
      { formula: `=SUM(K2:K${lastRow})` },
      { formula: `=SUM(L2:L${lastRow})` },
      { formula: `=SUM(M2:M${lastRow})` },
      { formula: `=SUM(N2:N${lastRow})` },
      { formula: `=SUM(O2:O${lastRow})` },
      { formula: `=SUM(P2:P${lastRow})` },
      { formula: `=SUM(Q2:Q${lastRow})` },
      { formula: `=SUM(R2:R${lastRow})` },
      { formula: `=SUM(S2:S${lastRow})` },
      { formula: `=SUM(T2:T${lastRow})` },
      { formula: `=SUM(U2:U${lastRow})` },
      { formula: `=SUM(V2:V${lastRow})` },
      { formula: `=SUM(W2:W${lastRow})` },
      { formula: `=SUM(X2:X${lastRow})` },
      { formula: `=SUM(Y2:Y${lastRow})` },
      { formula: `=SUM(Z2:Z${lastRow})` }
    ]);
    totRow.eachCell((c, col) => {
      c.font = { bold: true, color: { argb: col >= 19 ? 'FFDC2626' : 'FF0F172A' } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF08A' } };
      if (col >= 7) c.numFmt = '#,##0';
    });
    wsCon.columns.forEach((col, i) => { col.width = i === 1 ? 10 : i === 0 ? 7 : 11; });

    // 3-7. Individual Allowance Worksheets (Pay, DA, HRA, Other Allowances, Medical Allowance)
    const allowanceConfigs = [
      { sheet: 'Pay_Arrear', title: 'PAY ARREAR (JAN 2015 – DEC 2026)', dueKey: 'duePay', drawnKey: 'drawnPay' },
      { sheet: 'DA_Arrear', title: 'DA ARREAR (JAN 2015 – DEC 2026)', dueKey: 'dueDa', drawnKey: 'drawnDa' },
      { sheet: 'HRA_Arrear', title: 'HRA ARREAR (JAN 2015 – DEC 2026)', dueKey: 'dueHra', drawnKey: 'drawnHra' },
      { sheet: 'Other_Allowances_Arrear', title: 'OTHER ALLOWANCES ARREAR (JAN 2015 – DEC 2026)', dueKey: 'dueOther', drawnKey: 'drawnOther' },
      { sheet: 'Medical_Allowance_Arrear', title: 'MEDICAL ALLOWANCE ARREAR (JAN 2015 – DEC 2026)', dueKey: 'dueMed', drawnKey: 'drawnMed' }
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
        row.getCell(3).numFmt = '#,##0';
        row.getCell(4).numFmt = '#,##0';
        row.getCell(5).numFmt = '#,##0';
      });
      const endR = calculatedRows.length + 1;
      const sumR = ws.addRow([
        '',
        'GRAND TOTAL',
        { formula: `=SUM(C2:C${endR})` },
        { formula: `=SUM(D2:D${endR})` },
        { formula: `=SUM(E2:E${endR})` }
      ]);
      sumR.eachCell((c, col) => {
        c.font = { bold: true, color: { argb: col === 5 ? 'FFDC2626' : 'FF0F172A' } };
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF08A' } };
        if (col >= 3) c.numFmt = '#,##0';
      });
      ws.columns = [{ width: 10 }, { width: 14 }, { width: 20 }, { width: 20 }, { width: 24 }];
    });

    const buf = await wb.xlsx.writeBuffer();
    const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `IDA_Arrear_Claim_${empDetails.employeeNo || 'Employee'}_2015_2026.xlsx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
      {/* Header */}
      <div style={{ background: 'linear-gradient(90deg, #0f294a 0%, #1d4ed8 100%)', color: '#ffffff', padding: '0.75rem 1.1rem', borderRadius: '10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem' }}>
        <div style={{ fontWeight: 900, fontSize: '1.1rem', letterSpacing: '0.02em' }}>
          IDA ARREAR CLAIM – INPUT &amp; CALCULATION SHEET (JAN 2015 – DEC 2026)
        </div>
        <div className="no-print" style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button type="button" onClick={handleDownloadExcel} style={{ backgroundColor: '#15803d', color: '#ffffff', border: 'none', borderRadius: '7px', padding: '0.45rem 0.9rem', fontWeight: 900, fontSize: '0.82rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <Download size={15} /> Download Multi-Sheet Excel
          </button>
          <button type="button" onClick={() => window.print()} style={{ backgroundColor: '#4338ca', color: '#ffffff', border: 'none', borderRadius: '7px', padding: '0.45rem 0.9rem', fontWeight: 900, fontSize: '0.82rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <Printer size={15} /> Print (A4 Landscape)
          </button>
        </div>
      </div>

      {/* Top 3 Panels: A. Employee Details | B. Revision History | C. Input Drawn */}
      <div className="no-print" style={{ display: 'grid', gridTemplateColumns: '1fr 1.25fr 1fr', gap: '0.75rem' }}>
        {/* A. Employee Details */}
        <div style={{ backgroundColor: '#ffffff', border: '1.5px solid #93c5fd', borderRadius: '10px', overflow: 'hidden' }}>
          <div style={{ backgroundColor: '#1e3a8a', color: '#ffffff', padding: '0.45rem 0.75rem', fontWeight: 900, fontSize: '0.84rem' }}>
            A. EMPLOYEE DETAILS
          </div>
          <div style={{ padding: '0.65rem', display: 'flex', flexDirection: 'column', gap: '0.4rem', fontSize: '0.78rem' }}>
            {employees.length > 0 && (
              <select onChange={(e) => handleSelectMasterEmployee(e.target.value)} defaultValue="" style={{ padding: '0.32rem', borderRadius: '6px', border: '1px solid #93c5fd', fontWeight: 700, backgroundColor: '#eff6ff' }}>
                <option value="">-- Load from Employee Master --</option>
                {employees.map((em) => <option key={em.id} value={em.id}>{em.employeeNo} - {em.name}</option>)}
              </select>
            )}
            {[
              ['Name', 'name', 'text'],
              ['Designation', 'designation', 'text'],
              ['Employee No.', 'employeeNo', 'text'],
              ['Pay Scale', 'payScale', 'text'],
              ['Department', 'department', 'text'],
              ['Claim From', 'claimFrom', 'date'],
              ['Claim To', 'claimTo', 'date'],
              ['CPS %', 'cpsRate', 'number']
            ].map(([lbl, key, type]) => (
              <div key={key} style={{ display: 'grid', gridTemplateColumns: '105px 1fr', alignItems: 'center', gap: '0.4rem' }}>
                <label style={{ fontWeight: 800, color: '#0f172a' }}>{lbl}:</label>
                <input
                  type={type}
                  value={empDetails[key]}
                  onChange={(e) => setEmpDetails((p) => ({ ...p, [key]: e.target.value }))}
                  style={{ padding: '0.28rem 0.45rem', border: '1px solid #cbd5e1', borderRadius: '5px', fontWeight: 700, fontSize: '0.78rem', backgroundColor: '#fefce8' }}
                />
              </div>
            ))}
          </div>
        </div>

        {/* B. Revision / Change History */}
        <div style={{ backgroundColor: '#ffffff', border: '1.5px solid #93c5fd', borderRadius: '10px', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
          <div style={{ backgroundColor: '#1e3a8a', color: '#ffffff', padding: '0.45rem 0.75rem', fontWeight: 900, fontSize: '0.84rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>B. REVISION / CHANGE HISTORY (PAY / IDA RATE)</span>
            <button type="button" onClick={() => setPayRevisions((p) => [...p, { id: Date.now(), from: '2026-01-01', to: '2026-12-31', payRate: 17850, label: '' }])} style={{ backgroundColor: '#16a34a', color: '#ffffff', border: 'none', borderRadius: '4px', padding: '2px 7px', fontWeight: 800, fontSize: '0.72rem', cursor: 'pointer' }}>
              <Plus size={12} />
            </button>
          </div>
          <div style={{ padding: '0.5rem', overflowY: 'auto', flex: 1 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.74rem' }}>
              <thead>
                <tr style={{ backgroundColor: '#eff6ff', color: '#0f2d5c' }}>
                  <th style={{ padding: '4px' }}>From</th>
                  <th style={{ padding: '4px' }}>To</th>
                  <th style={{ padding: '4px' }}>Pay Rate (₹)</th>
                  <th style={{ padding: '4px' }}>Del</th>
                </tr>
              </thead>
              <tbody>
                {payRevisions.map((r) => (
                  <tr key={r.id}>
                    <td style={{ padding: '2px' }}><input type="date" value={r.from} onChange={(e) => setPayRevisions((p) => p.map((x) => x.id === r.id ? { ...x, from: e.target.value } : x))} style={{ width: '100%', fontSize: '0.72rem', padding: '2px' }} /></td>
                    <td style={{ padding: '2px' }}><input type="date" value={r.to} onChange={(e) => setPayRevisions((p) => p.map((x) => x.id === r.id ? { ...x, to: e.target.value } : x))} style={{ width: '100%', fontSize: '0.72rem', padding: '2px' }} /></td>
                    <td style={{ padding: '2px' }}><input type="number" value={r.payRate} onChange={(e) => setPayRevisions((p) => p.map((x) => x.id === r.id ? { ...x, payRate: e.target.value } : x))} style={{ width: '85px', fontSize: '0.74rem', padding: '2px', fontWeight: 800 }} /></td>
                    <td style={{ padding: '2px', textAlign: 'center' }}><button type="button" onClick={() => setPayRevisions((p) => p.filter((x) => x.id !== r.id))} style={{ background: 'none', border: 'none', color: '#dc2626', cursor: 'pointer' }}><Trash2 size={13} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* C. Input - Drawn (Actual Received) */}
        <div style={{ backgroundColor: '#ffffff', border: '1.5px solid #93c5fd', borderRadius: '10px', overflow: 'hidden' }}>
          <div style={{ backgroundColor: '#1e3a8a', color: '#ffffff', padding: '0.45rem 0.75rem', fontWeight: 900, fontSize: '0.84rem' }}>
            C. INPUT – DRAWN (ACTUAL RECEIVED)
          </div>
          <div style={{ padding: '0.65rem', display: 'flex', flexDirection: 'column', gap: '0.42rem', fontSize: '0.78rem' }}>
            {[
              ['Drawn From', 'from', 'date'],
              ['Drawn To', 'to', 'date'],
              ['Pay (Monthly)', 'pay', 'number'],
              ['DA (Monthly)', 'da', 'number'],
              ['HRA (Monthly)', 'hra', 'number'],
              ['Other Allow.', 'other', 'number'],
              ['Medical Allow.', 'medical', 'number']
            ].map(([lbl, key, type]) => (
              <div key={key} style={{ display: 'grid', gridTemplateColumns: '110px 1fr', alignItems: 'center', gap: '0.4rem' }}>
                <label style={{ fontWeight: 800, color: '#0f172a' }}>{lbl}:</label>
                <input
                  type={type}
                  value={drawnInput[key]}
                  onChange={(e) => setDrawnInput((p) => ({ ...p, [key]: e.target.value }))}
                  style={{ padding: '0.28rem 0.45rem', border: '1px solid #cbd5e1', borderRadius: '5px', fontWeight: 800, fontSize: '0.78rem', backgroundColor: '#eff6ff' }}
                />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Rate Tables D, E, F, G */}
      <div className="no-print" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '0.65rem' }}>
        {[
          { title: 'D. DA RATE TABLE (%)', rows: daRates, setter: setDaRates, field: 'rate', defVal: 150 },
          { title: 'E. HRA RATE TABLE (%)', rows: hraRates, setter: setHraRates, field: 'rate', defVal: 8 },
          { title: 'F. OTHER ALLOWANCE (₹)', rows: otherAllowances, setter: setOtherAllowances, field: 'amount', defVal: 500 },
          { title: 'G. MEDICAL ALLOWANCE (₹)', rows: medicalAllowances, setter: setMedicalAllowances, field: 'amount', defVal: 1000 }
        ].map((tbl) => (
          <div key={tbl.title} style={{ backgroundColor: '#ffffff', border: '1.5px solid #93c5fd', borderRadius: '10px', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
            <div style={{ backgroundColor: '#1e3a8a', color: '#ffffff', padding: '0.38rem 0.65rem', fontWeight: 900, fontSize: '0.78rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>{tbl.title}</span>
              <button type="button" onClick={() => tbl.setter((p) => [...p, { id: Date.now(), from: '2024-01-01', to: '2026-12-31', [tbl.field]: tbl.defVal }])} style={{ backgroundColor: '#16a34a', color: '#ffffff', border: 'none', borderRadius: '4px', padding: '1px 6px', fontWeight: 800, cursor: 'pointer' }}>+</button>
            </div>
            <div style={{ padding: '0.4rem', maxHeight: '165px', overflowY: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.7rem' }}>
                <tbody>
                  {tbl.rows.map((r) => (
                    <tr key={r.id}>
                      <td><input type="date" value={r.from} onChange={(e) => tbl.setter((p) => p.map((x) => x.id === r.id ? { ...x, from: e.target.value } : x))} style={{ width: '92px', fontSize: '0.68rem' }} /></td>
                      <td><input type="date" value={r.to} onChange={(e) => tbl.setter((p) => p.map((x) => x.id === r.id ? { ...x, to: e.target.value } : x))} style={{ width: '92px', fontSize: '0.68rem' }} /></td>
                      <td><input type="number" value={r[tbl.field]} onChange={(e) => tbl.setter((p) => p.map((x) => x.id === r.id ? { ...x, [tbl.field]: e.target.value } : x))} style={{ width: '48px', fontSize: '0.7rem', fontWeight: 800 }} /></td>
                      <td><button type="button" onClick={() => tbl.setter((p) => p.filter((x) => x.id !== r.id))} style={{ background: 'none', border: 'none', color: '#dc2626', cursor: 'pointer' }}>×</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </div>

      {/* Summary + Calculation Options */}
      <div style={{ display: 'grid', gridTemplateColumns: '1.6fr 1fr', gap: '0.85rem' }}>
        <div style={{ backgroundColor: '#ffffff', border: '2px solid #1e3a8a', borderRadius: '10px', overflow: 'hidden' }}>
          <div style={{ backgroundColor: '#1e3a8a', color: '#ffffff', padding: '0.45rem 0.75rem', fontWeight: 900, fontSize: '0.88rem' }}>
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
              ['da', 'DA Arrear'],
              ['hra', 'HRA Arrear'],
              ['other', 'Other Allowances Arrear'],
              ['medical', 'Medical Allowance Arrear']
            ].map(([k, lbl]) => (
              <label key={k} style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', cursor: 'pointer' }}>
                <input type="checkbox" checked={calcOptions[k]} onChange={(e) => setCalcOptions((p) => ({ ...p, [k]: e.target.checked }))} />
                <span>{lbl}</span>
              </label>
            ))}
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button type="button" onClick={() => setCalcVersion((v) => v + 1)} style={{ flex: 1, backgroundColor: '#15803d', color: '#ffffff', border: 'none', borderRadius: '7px', padding: '0.5rem', fontWeight: 900, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '4px' }}>
              <Calculator size={15} /> Calculate
            </button>
            <button type="button" onClick={handleReset} style={{ backgroundColor: '#2563eb', color: '#ffffff', border: 'none', borderRadius: '7px', padding: '0.5rem 0.85rem', fontWeight: 900, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              <RotateCcw size={15} /> Reset
            </button>
          </div>
        </div>
      </div>

      {/* Month-wise Arrear Calculation Table (Jan-15 to Dec-26) */}
      <div style={{ backgroundColor: '#ffffff', border: '2px solid #1e3a8a', borderRadius: '10px', overflow: 'hidden' }}>
        <div style={{ backgroundColor: '#0f294a', color: '#ffffff', padding: '0.55rem 0.9rem', fontWeight: 900, fontSize: '0.9rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>MONTH-WISE ARREAR CALCULATION (PAY, DA, HRA, OTHER &amp; MEDICAL ALLOWANCE)</span>
          <span style={{ fontSize: '0.76rem' }}>{calculatedRows.length} Months</span>
        </div>
        <div style={{ overflowX: 'auto', maxHeight: '420px', overflowY: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.72rem', minWidth: '1400px' }}>
            <thead style={{ position: 'sticky', top: 0, zIndex: 4 }}>
              <tr style={{ backgroundColor: '#1e3a8a', color: '#ffffff', textAlign: 'center' }}>
                <th rowSpan={2} style={{ padding: '4px', border: '1px solid #3b82f6' }}>Sl.</th>
                <th rowSpan={2} style={{ padding: '4px', border: '1px solid #3b82f6' }}>Month</th>
                <th rowSpan={2} style={{ padding: '4px', border: '1px solid #3b82f6' }}>DA %</th>
                <th rowSpan={2} style={{ padding: '4px', border: '1px solid #3b82f6' }}>Days</th>
                <th rowSpan={2} style={{ padding: '4px', border: '1px solid #3b82f6' }}>Pay Rate</th>
                <th colSpan={6} style={{ padding: '4px', border: '1px solid #3b82f6', backgroundColor: '#fef08a', color: '#0f172a' }}>DUE (Entitlement)</th>
                <th colSpan={6} style={{ padding: '4px', border: '1px solid #3b82f6', backgroundColor: '#2563eb' }}>DRAWN (Already Received)</th>
                <th colSpan={6} style={{ padding: '4px', border: '1px solid #3b82f6', backgroundColor: '#fecaca', color: '#991b1b' }}>DIFFERENCE / ARREAR</th>
                <th rowSpan={2} style={{ padding: '4px', border: '1px solid #3b82f6', backgroundColor: '#ffffff', color: '#0f172a' }}>CPS Ded.</th>
                <th rowSpan={2} style={{ padding: '4px', border: '1px solid #3b82f6', backgroundColor: '#fecaca', color: '#991b1b' }}>NET Arrear</th>
              </tr>
              <tr style={{ backgroundColor: '#eff6ff', color: '#0f172a', textAlign: 'center', fontWeight: 900 }}>
                {['Pay', 'DA', 'HRA', 'Other', 'Med.', 'Total', 'Pay', 'DA', 'HRA', 'Other', 'Med.', 'Total', 'Pay', 'DA', 'HRA', 'Other', 'Med.', 'Total'].map((h, i) => (
                  <th key={i} style={{ padding: '3px 4px', border: '1px solid #cbd5e1', color: i >= 12 ? '#dc2626' : '#0f172a' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {calculatedRows.map((r, idx) => (
                <tr key={r.label} style={{ backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafc', textAlign: 'right' }}>
                  <td style={{ padding: '3px 5px', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 800 }}>{r.slNo}</td>
                  <td style={{ padding: '3px 5px', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 800, whiteSpace: 'nowrap' }}>{r.label}</td>
                  <td style={{ padding: '3px 5px', border: '1px solid #e2e8f0', textAlign: 'center' }}>{r.daRate}%</td>
                  <td style={{ padding: '3px 5px', border: '1px solid #e2e8f0', textAlign: 'center' }}>{r.claimDays}/{r.monthDays}</td>
                  <td style={{ padding: '3px 5px', border: '1px solid #e2e8f0', fontWeight: 700 }}>{formatInr(r.payRate)}</td>
                  <td style={{ padding: '3px 5px', border: '1px solid #e2e8f0' }}>{formatInr(r.duePay)}</td>
                  <td style={{ padding: '3px 5px', border: '1px solid #e2e8f0' }}>{formatInr(r.dueDa)}</td>
                  <td style={{ padding: '3px 5px', border: '1px solid #e2e8f0' }}>{formatInr(r.dueHra)}</td>
                  <td style={{ padding: '3px 5px', border: '1px solid #e2e8f0' }}>{formatInr(r.dueOther)}</td>
                  <td style={{ padding: '3px 5px', border: '1px solid #e2e8f0' }}>{formatInr(r.dueMed)}</td>
                  <td style={{ padding: '3px 5px', border: '1px solid #e2e8f0', fontWeight: 900 }}>{formatInr(r.dueTotal)}</td>
                  <td style={{ padding: '3px 5px', border: '1px solid #e2e8f0' }}>{formatInr(r.drawnPay)}</td>
                  <td style={{ padding: '3px 5px', border: '1px solid #e2e8f0' }}>{formatInr(r.drawnDa)}</td>
                  <td style={{ padding: '3px 5px', border: '1px solid #e2e8f0' }}>{formatInr(r.drawnHra)}</td>
                  <td style={{ padding: '3px 5px', border: '1px solid #e2e8f0' }}>{formatInr(r.drawnOther)}</td>
                  <td style={{ padding: '3px 5px', border: '1px solid #e2e8f0' }}>{formatInr(r.drawnMed)}</td>
                  <td style={{ padding: '3px 5px', border: '1px solid #e2e8f0', fontWeight: 900 }}>{formatInr(r.drawnTotal)}</td>
                  <td style={{ padding: '3px 5px', border: '1px solid #e2e8f0', color: '#dc2626', fontWeight: 800 }}>{formatInr(r.diffPay)}</td>
                  <td style={{ padding: '3px 5px', border: '1px solid #e2e8f0', color: '#dc2626', fontWeight: 800 }}>{formatInr(r.diffDa)}</td>
                  <td style={{ padding: '3px 5px', border: '1px solid #e2e8f0', color: '#dc2626', fontWeight: 800 }}>{formatInr(r.diffHra)}</td>
                  <td style={{ padding: '3px 5px', border: '1px solid #e2e8f0', color: '#dc2626', fontWeight: 800 }}>{formatInr(r.diffOther)}</td>
                  <td style={{ padding: '3px 5px', border: '1px solid #e2e8f0', color: '#dc2626', fontWeight: 800 }}>{formatInr(r.diffMed)}</td>
                  <td style={{ padding: '3px 5px', border: '1px solid #e2e8f0', color: '#dc2626', fontWeight: 900 }}>{formatInr(r.diffTotal)}</td>
                  <td style={{ padding: '3px 5px', border: '1px solid #e2e8f0', fontWeight: 800 }}>{formatInr(r.cpsDed)}</td>
                  <td style={{ padding: '3px 5px', border: '1px solid #e2e8f0', color: '#dc2626', fontWeight: 900 }}>{formatInr(r.netArrear)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

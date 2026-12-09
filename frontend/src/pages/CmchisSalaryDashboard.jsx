import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users, Edit3, TrendingUp, Landmark, FileText, BarChart3,
  Plus, Save, Trash2, RotateCcw, Home, LogOut, Calendar,
  CheckCircle2, Lock, Unlock, Printer, FileSpreadsheet, FileDown,
  Copy, ShieldCheck, AlertTriangle, RefreshCw, Search, Settings
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import tnLogo from '../../asserts/tn_logo.jpg';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'https://api.ghvdm.org';

const MONTHS = [
  { num: 1, name: 'Jan', full: 'January' },
  { num: 2, name: 'Feb', full: 'February' },
  { num: 3, name: 'Mar', full: 'March' },
  { num: 4, name: 'Apr', full: 'April' },
  { num: 5, name: 'May', full: 'May' },
  { num: 6, name: 'Jun', full: 'June' },
  { num: 7, name: 'Jul', full: 'July' },
  { num: 8, name: 'Aug', full: 'August' },
  { num: 9, name: 'Sep', full: 'September' },
  { num: 10, name: 'Oct', full: 'October' },
  { num: 11, name: 'Nov', full: 'November' },
  { num: 12, name: 'Dec', full: 'December' }
];

const DESIGNATIONS = [
  'Staff Nurse',
  'Lab Technician',
  'Pharmacist',
  'Data Entry Operator',
  'Dialysis Technician',
  'Radiographer',
  'OT Technician',
  'Hospital Worker',
  'Sanitary Worker',
  'Security Guard',
  'Medical Officer (Contract)',
  'Counsellor',
  'Other'
];

const getDaysInMonth = (month, year) => new Date(year, month, 0).getDate();

const fmtMoney = (val) => {
  const n = Number(val) || 0;
  return n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

const computeSalaryClient = (basic, pct, workingDays, calDays, mode) => {
  const b = Number(basic) || 0;
  const p = Number(pct) || 0;
  const w = Number(workingDays) || 0;
  const d = Number(calDays) || 30;
  const effPct = mode === 'ADDITIONAL_PERCENT' && p < 100 ? 100 + p : p;
  return Math.round(((b * effPct * w) / (100 * d)) * 100) / 100;
};

const CmchisSalaryDashboard = () => {
  const navigate = useNavigate();

  // Auth Guard
  useEffect(() => {
    if (!localStorage.getItem('cmchisSalaryToken')) {
      navigate('/cmchis-salary-login', { replace: true });
    }
  }, [navigate]);

  const now = new Date();
  const [activeTab, setActiveTab] = useState('SALARY_INPUT');
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());

  const [employees, setEmployees] = useState([]);
  const [monthDetails, setMonthDetails] = useState([]);
  const [prevMonthDetails, setPrevMonthDetails] = useState([]);
  const [monthStatus, setMonthStatus] = useState('DRAFT');
  const [percentageMode, setPercentageMode] = useState('RATE_PERCENT');
  const [approval, setApproval] = useState({ preparedBy: '', verifiedBy: '', approvedBy: '', reopenReason: '', lockedAt: '' });
  const [allMonths, setAllMonths] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState({ type: '', text: '' });

  // Employee Master Form
  const [empEditId, setEmpEditId] = useState(null);
  const [empSearch, setEmpSearch] = useState('');
  const [empForm, setEmpForm] = useState({
    employeeCode: '',
    employeeName: '',
    designation: 'Staff Nurse',
    aadhaarLast4: '',
    bankAccountNo: '',
    ifscCode: '',
    bankName: '',
    basicMonthlyRate: '',
    salaryPercentage: '100',
    status: 'ACTIVE'
  });

  // Salary Input / Partial Entry Form (matches Screenshot 1)
  const [salForm, setSalForm] = useState({
    entryId: null,
    employeeCode: '',
    employeeName: '',
    aadhaarNo: '',
    designation: 'Staff Nurse',
    bankAccountNo: '',
    ifscCode: '',
    bankName: '',
    basicMonthlyRate: '',
    pctChoice: '100',
    otherPct: '',
    workingDays: String(getDaysInMonth(now.getMonth() + 1, now.getFullYear()))
  });

  const [reopenReasonInput, setReopenReasonInput] = useState('');

  const showToast = (type, text) => {
    setToast({ type, text });
    setTimeout(() => setToast({ type: '', text: '' }), 3800);
  };

  const totalCalendarDays = useMemo(() => getDaysInMonth(selectedMonth, selectedYear), [selectedMonth, selectedYear]);
  const currentMonthLabel = useMemo(() => {
    const m = MONTHS.find((x) => x.num === selectedMonth);
    return `${m ? m.name : selectedMonth}-${selectedYear}`;
  }, [selectedMonth, selectedYear]);
  const prevMonthLabel = useMemo(() => {
    const pm = selectedMonth === 1 ? 12 : selectedMonth - 1;
    const py = selectedMonth === 1 ? selectedYear - 1 : selectedYear;
    const m = MONTHS.find((x) => x.num === pm);
    return `${m ? m.name : pm}-${py}`;
  }, [selectedMonth, selectedYear]);

  const fetchEmployees = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/cmchis-salary/employees`);
      if (res.ok) setEmployees(await res.json());
    } catch {}
  };

  const fetchMonthData = async (m = selectedMonth, y = selectedYear) => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/cmchis-salary/month?month=${m}&year=${y}`);
      if (res.ok) {
        const data = await res.json();
        setMonthDetails(Array.isArray(data.details) ? data.details : []);
        setPrevMonthDetails(Array.isArray(data.prevDetails) ? data.prevDetails : []);
        setMonthStatus(data.status || 'DRAFT');
        setPercentageMode(data.percentageMode || 'RATE_PERCENT');
        setApproval(data.approval || { preparedBy: '', verifiedBy: '', approvedBy: '', reopenReason: '', lockedAt: '' });
      }
    } catch {} finally {
      setLoading(false);
    }
  };

  const fetchHistoryAndAudit = async () => {
    try {
      const [mRes, aRes] = await Promise.all([
        fetch(`${API_BASE_URL}/api/cmchis-salary/months`),
        fetch(`${API_BASE_URL}/api/cmchis-salary/audit-log`)
      ]);
      if (mRes.ok) setAllMonths(await mRes.json());
      if (aRes.ok) setAuditLogs(await aRes.json());
    } catch {}
  };

  useEffect(() => {
    fetchEmployees();
    fetchHistoryAndAudit();
  }, []);

  useEffect(() => {
    fetchMonthData(selectedMonth, selectedYear);
    setSalForm((prev) => ({ ...prev, workingDays: String(getDaysInMonth(selectedMonth, selectedYear)) }));
  }, [selectedMonth, selectedYear]);

  // Live auto-calculated salary for Salary Input Form
  const activePctValue = salForm.pctChoice === 'OTHER' ? (Number(salForm.otherPct) || 0) : Number(salForm.pctChoice);
  const autoCalculatedSalary = useMemo(
    () => computeSalaryClient(salForm.basicMonthlyRate, activePctValue, salForm.workingDays, totalCalendarDays, percentageMode),
    [salForm.basicMonthlyRate, activePctValue, salForm.workingDays, totalCalendarDays, percentageMode]
  );

  // Comparison rows (Previous Month Vs Current Month — Screenshot 1)
  const comparisonRows = useMemo(() => {
    const prevByCode = new Map(prevMonthDetails.map((p) => [String(p.employeeCode).toUpperCase(), p]));
    return monthDetails.map((curr, idx) => {
      const prev = prevByCode.get(String(curr.employeeCode).toUpperCase());
      const prevAmt = prev ? Number(prev.payableSalary) || 0 : 0;
      const currAmt = Number(curr.payableSalary) || 0;
      return {
        ...curr,
        slNo: idx + 1,
        isNew: !prev,
        prevSalary: prevAmt,
        currSalary: currAmt,
        diff: Math.round((currAmt - prevAmt) * 100) / 100
      };
    });
  }, [monthDetails, prevMonthDetails]);

  const totals = useMemo(() => {
    const totalPrev = comparisonRows.reduce((s, r) => s + r.prevSalary, 0);
    const totalCurr = comparisonRows.reduce((s, r) => s + r.currSalary, 0);
    return {
      count: comparisonRows.length,
      totalPrev,
      totalCurr,
      totalDiff: Math.round((totalCurr - totalPrev) * 100) / 100
    };
  }, [comparisonRows]);

  // ==================== HANDLERS ====================

  const handleSaveEmployee = async (e) => {
    e.preventDefault();
    try {
      const url = empEditId ? `${API_BASE_URL}/api/cmchis-salary/employees/${empEditId}` : `${API_BASE_URL}/api/cmchis-salary/employees`;
      const res = await fetch(url, {
        method: empEditId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(empForm)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast('error', data.error || 'Failed to save employee.');
        return;
      }
      showToast('success', empEditId ? '✓ Employee updated in Master!' : '✓ New Employee added to Master!');
      setEmpEditId(null);
      setEmpForm({ employeeCode: '', employeeName: '', designation: 'Staff Nurse', aadhaarLast4: '', bankAccountNo: '', ifscCode: '', bankName: '', basicMonthlyRate: '', salaryPercentage: '100', status: 'ACTIVE' });
      fetchEmployees();
      fetchHistoryAndAudit();
    } catch {
      showToast('error', 'Error saving employee.');
    }
  };

  const handleDeleteEmployee = async (emp) => {
    if (!window.confirm(`Delete employee "${emp.employeeName}" (${emp.employeeCode})?`)) return;
    await fetch(`${API_BASE_URL}/api/cmchis-salary/employees/${emp.id}`, { method: 'DELETE' });
    showToast('success', 'Employee deleted.');
    fetchEmployees();
    fetchHistoryAndAudit();
  };

  const handleLookupEmployeeByCode = (codeRaw) => {
    const clean = codeRaw.trim().toUpperCase();
    const found = employees.find((e) => String(e.employeeCode).toUpperCase() === clean);
    if (found) {
      const pctNum = Number(found.salaryPercentage) || 100;
      setSalForm((prev) => ({
        ...prev,
        employeeCode: found.employeeCode,
        employeeName: found.employeeName,
        designation: found.designation || 'Staff Nurse',
        aadhaarNo: found.aadhaarLast4 || '',
        bankAccountNo: found.bankAccountNo || '',
        ifscCode: found.ifscCode || '',
        bankName: found.bankName || '',
        basicMonthlyRate: String(found.basicMonthlyRate || ''),
        pctChoice: pctNum === 100 ? '100' : pctNum === 15 ? '15' : 'OTHER',
        otherPct: pctNum !== 100 && pctNum !== 15 ? String(pctNum) : ''
      }));
    }
  };

  const handleSaveSalaryEntry = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (monthStatus === 'LOCKED') {
      showToast('error', '🔒 This month is LOCKED. Use Authorised Reopen in Verification tab.');
      return;
    }
    try {
      const res = await fetch(`${API_BASE_URL}/api/cmchis-salary/month/entry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          month: selectedMonth,
          year: selectedYear,
          employeeCode: salForm.employeeCode,
          employeeName: salForm.employeeName,
          aadhaarLast4: salForm.aadhaarNo,
          designation: salForm.designation,
          bankAccountNo: salForm.bankAccountNo,
          ifscCode: salForm.ifscCode,
          bankName: salForm.bankName,
          basicMonthlyRate: Number(salForm.basicMonthlyRate) || 0,
          salaryPercentage: activePctValue,
          workingDays: Number(salForm.workingDays) || 0
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast('error', data.error || 'Failed to save salary entry.');
        return;
      }
      showToast('success', `✓ Saved Salary for ${salForm.employeeName} — ₹${fmtMoney(data.entry?.payableSalary)}`);
      fetchMonthData(selectedMonth, selectedYear);
      fetchEmployees();
      fetchHistoryAndAudit();
    } catch {
      showToast('error', 'Error saving salary entry.');
    }
  };

  const handleResetSalForm = () => {
    setSalForm({
      entryId: null,
      employeeCode: '',
      employeeName: '',
      aadhaarNo: '',
      designation: 'Staff Nurse',
      bankAccountNo: '',
      ifscCode: '',
      bankName: '',
      basicMonthlyRate: '',
      pctChoice: '100',
      otherPct: '',
      workingDays: String(totalCalendarDays)
    });
  };

  const handleGenerateMonth = async (copyFromPrevious = false) => {
    if (monthStatus === 'LOCKED') {
      showToast('error', '🔒 Month is LOCKED.');
      return;
    }
    try {
      const res = await fetch(`${API_BASE_URL}/api/cmchis-salary/month/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ month: selectedMonth, year: selectedYear, copyFromPrevious })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast('error', data.error || 'Generation failed.');
        return;
      }
      showToast('success', `✓ Generated ${data.inserted || 0} employee salary records for ${currentMonthLabel}!`);
      fetchMonthData(selectedMonth, selectedYear);
      fetchHistoryAndAudit();
    } catch {
      showToast('error', 'Error generating monthly salary.');
    }
  };

  const handleDeleteSalaryRow = async (row) => {
    if (monthStatus === 'LOCKED') {
      showToast('error', '🔒 Month is LOCKED.');
      return;
    }
    if (!window.confirm(`Remove ${row.employeeName} from ${currentMonthLabel} salary?`)) return;
    await fetch(`${API_BASE_URL}/api/cmchis-salary/month/entry/${row.id}`, { method: 'DELETE' });
    showToast('success', 'Entry removed.');
    fetchMonthData(selectedMonth, selectedYear);
    fetchHistoryAndAudit();
  };

  const handleWorkflowAction = async (action) => {
    if (action === 'REOPEN' && !reopenReasonInput.trim()) {
      showToast('error', 'Please enter an official reason to reopen a locked salary month.');
      return;
    }
    try {
      const res = await fetch(`${API_BASE_URL}/api/cmchis-salary/month/workflow`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          month: selectedMonth,
          year: selectedYear,
          action,
          preparedBy: approval.preparedBy,
          verifiedBy: approval.verifiedBy,
          approvedBy: approval.approvedBy,
          reopenReason: reopenReasonInput.trim()
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast('error', data.error || 'Workflow update failed.');
        return;
      }
      showToast('success', `✓ Salary Month status updated to: ${data.status}`);
      setReopenReasonInput('');
      fetchMonthData(selectedMonth, selectedYear);
      fetchHistoryAndAudit();
    } catch {
      showToast('error', 'Workflow error.');
    }
  };

  const handleChangePercentageMode = async (newMode) => {
    setPercentageMode(newMode);
    await fetch(`${API_BASE_URL}/api/cmchis-salary/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ percentageMode: newMode, defaultPercentage: 100 })
    });
    showToast('success', `15% Mode updated to: ${newMode === 'ADDITIONAL_PERCENT' ? 'Additional (+15%)' : 'Percentage of Basic (15%)'}`);
  };

  // ==================== EXPORTS & PRINT ====================

  const handleExportBankExcel = () => {
    if (monthDetails.length === 0) return showToast('error', 'No salary records to export.');
    const rows = monthDetails.map((r, i) => ({
      'Sl.No': i + 1,
      'Employee Name': r.employeeName,
      'Bank Account Number': String(r.bankAccountNo || ''),
      'IFSC Code': r.ifscCode || '',
      'Credit Amount (₹)': Number(r.payableSalary) || 0
    }));
    rows.push({ 'Sl.No': '', 'Employee Name': 'TOTAL', 'Bank Account Number': `Employees: ${monthDetails.length}`, 'IFSC Code': '', 'Credit Amount (₹)': totals.totalCurr });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Bank_Statement');
    XLSX.writeFile(wb, `GHVDM_CMCHIS_Bank_Statement_${currentMonthLabel}.xlsx`);
  };

  const handleExportBankPDF = () => {
    if (monthDetails.length === 0) return showToast('error', 'No salary records to export.');
    const doc = new jsPDF('l', 'mm', 'a4');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text('GOVERNMENT HOSPITAL, VIRUDHACHALAM', 148.5, 12, { align: 'center' });
    doc.setFontSize(10);
    doc.text('CUDDALORE DISTRICT', 148.5, 17, { align: 'center' });
    doc.setFontSize(12);
    doc.text(`CMCHIS CONTRACT STAFF SALARY - BANK PAYMENT STATEMENT (${currentMonthLabel})`, 148.5, 23, { align: 'center' });
    autoTable(doc, {
      startY: 27,
      showHead: 'everyPage',
      head: [['Sl.No', 'Employee Name', 'Bank Account Number', 'IFSC Code', 'Credit Amount (Rs.)']],
      body: [
        ...monthDetails.map((r, i) => [i + 1, r.employeeName, String(r.bankAccountNo || ''), r.ifscCode || '', fmtMoney(r.payableSalary)]),
        ['', 'TOTAL', `Total Employees: ${monthDetails.length}`, '', fmtMoney(totals.totalCurr)]
      ],
      styles: { fontSize: 9.5, cellPadding: 2.5, textColor: [0, 0, 0] },
      headStyles: { fillColor: [7, 27, 68], textColor: [255, 255, 255], fontStyle: 'bold' }
    });
    const y = (doc.lastAutoTable?.finalY || 140) + 14;
    doc.setFontSize(9.5);
    doc.text(`Prepared By: ${approval.preparedBy || '________________'}`, 16, y);
    doc.text(`Verified By: ${approval.verifiedBy || '________________'}`, 105, y);
    doc.text(`Approved By: ${approval.approvedBy || '________________'}`, 198, y);
    doc.save(`GHVDM_CMCHIS_Bank_Statement_${currentMonthLabel}.pdf`);
  };

  const handlePrintBankStatement = () => {
    if (monthDetails.length === 0) return showToast('error', 'No salary records to print.');
    const rowsHtml = monthDetails.map((r, i) => `
      <tr>
        <td style="text-align:center;font-weight:700;">${i + 1}</td>
        <td style="font-weight:700;">${r.employeeName || ''}</td>
        <td style="font-family:monospace;font-weight:700;text-align:center;">${r.bankAccountNo || ''}</td>
        <td style="font-family:monospace;font-weight:700;text-align:center;">${r.ifscCode || ''}</td>
        <td style="text-align:right;font-weight:800;">₹ ${fmtMoney(r.payableSalary)}</td>
      </tr>
    `).join('');

    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"/><title>CMCHIS Bank Payment Statement - ${currentMonthLabel}</title>
      <style>
        @page { size: A4 landscape; margin: 10mm; }
        body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 0; }
        h1, h2, h3 { margin: 2px 0; text-align: center; }
        table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 11pt; }
        thead { display: table-header-group; }
        th { background: #071b44; color: #fff; padding: 7px 8px; border: 1px solid #334155; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        td { padding: 6px 8px; border: 1px solid #64748b; }
        tr { break-inside: avoid; page-break-inside: avoid; }
        .tot-row td { background: #fef9c3; font-weight: 900; font-size: 11.5pt; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        .sigs { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; margin-top: 38px; text-align: center; font-weight: 800; font-size: 10pt; }
      </style></head><body>
      <h1>GOVERNMENT HOSPITAL, VIRUDHACHALAM</h1>
      <h3>CUDDALORE DISTRICT</h3>
      <h2 style="margin-top:6px;text-decoration:underline;">CMCHIS CONTRACT STAFF SALARY STATEMENT — BANK PAYMENT LIST</h2>
      <div style="text-align:center;font-weight:800;margin-top:4px;">Salary Month: ${currentMonthLabel} &nbsp;|&nbsp; Total Employees: ${monthDetails.length} &nbsp;|&nbsp; Total Salary Amount: ₹ ${fmtMoney(totals.totalCurr)}</div>
      <table>
        <thead>
          <tr>
            <th style="width:55px;">Sl.No</th>
            <th>Employee Name</th>
            <th>Bank Account No.</th>
            <th>IFSC Code</th>
            <th style="width:160px;">Credit Amount (₹)</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
          <tr class="tot-row">
            <td colspan="2" style="text-align:right;">Total Employees: ${monthDetails.length}</td>
            <td colspan="2" style="text-align:right;">Total Salary Amount :</td>
            <td style="text-align:right;">₹ ${fmtMoney(totals.totalCurr)}</td>
          </tr>
        </tbody>
      </table>
      <div class="sigs">
        <div>Prepared By<br/><br/>${approval.preparedBy || '________________'}</div>
        <div>Verified By<br/><br/>${approval.verifiedBy || '________________'}</div>
        <div>Approved By<br/><br/>${approval.approvedBy || '________________'}</div>
        <div>Hospital Superintendent<br/><br/>Signature &amp; Seal</div>
      </div>
      <script>window.onload = function(){ setTimeout(function(){ window.print(); }, 200); };</script>
      </body></html>`;
    const win = window.open('', '_blank', 'width=1100,height=760');
    if (win) { win.document.open(); win.document.write(html); win.document.close(); }
  };

  const handlePrintAnnexureI = () => {
    if (monthDetails.length === 0) return showToast('error', 'No salary records to print.');
    const rowsHtml = monthDetails.map((r, i) => `
      <tr>
        <td style="text-align:center;font-weight:700;">${i + 1}</td>
        <td><strong>${r.employeeName}</strong><br/><span style="font-size:9pt;color:#334155;">${r.designation || ''} • A/C: ${r.bankAccountNo || ''} • IFSC: ${r.ifscCode || ''}</span></td>
        <td style="text-align:center;font-weight:700;">${r.workingDays}</td>
        <td style="text-align:center;">${r.totalCalendarDays}</td>
        <td style="text-align:right;">${fmtMoney(r.basicMonthlyRate)}</td>
        <td style="text-align:center;font-weight:700;">${r.salaryPercentage}%</td>
        <td style="text-align:right;">${fmtMoney(r.totalRate)}</td>
        <td style="text-align:right;font-weight:900;">${fmtMoney(r.payableSalary)}</td>
      </tr>
    `).join('');
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"/><title>Annexure-I CMCHIS Salary - ${currentMonthLabel}</title>
      <style>
        @page { size: A4 landscape; margin: 10mm; }
        body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 0; }
        h1, h2, h3 { margin: 2px 0; text-align: center; }
        table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 10pt; }
        thead { display: table-header-group; }
        th { background: #071b44; color: #fff; padding: 6px; border: 1px solid #334155; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        td { padding: 5px 7px; border: 1px solid #64748b; }
        tr { break-inside: avoid; }
        .tot td { background: #fef9c3; font-weight: 900; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      </style></head><body>
      <h1>GOVERNMENT HOSPITAL, VIRUDHACHALAM — CUDDALORE DISTRICT</h1>
      <h2>ANNEXURE-I : CMCHIS CONTRACT PAY SALARY STATEMENT (${currentMonthLabel})</h2>
      <table>
        <thead><tr>
          <th>Sl.No</th><th>Name &amp; Bank Account Details</th><th>Working Days</th><th>Month Days</th>
          <th>Basic Pay (₹)</th><th>Percentage</th><th>Total Rate (₹)</th><th>Claimed Amount (₹)</th>
        </tr></thead>
        <tbody>
          ${rowsHtml}
          <tr class="tot">
            <td colspan="7" style="text-align:right;">GRAND TOTAL (${monthDetails.length} Staff) :</td>
            <td style="text-align:right;">₹ ${fmtMoney(totals.totalCurr)}</td>
          </tr>
        </tbody>
      </table>
      <script>window.onload = function(){ setTimeout(function(){ window.print(); }, 200); };</script>
      </body></html>`;
    const win = window.open('', '_blank', 'width=1100,height=760');
    if (win) { win.document.open(); win.document.write(html); win.document.close(); }
  };

  const handleLogout = () => {
    localStorage.removeItem('cmchisSalaryToken');
    localStorage.removeItem('cmchisSalaryEmail');
    localStorage.removeItem('cmchisSalaryName');
    navigate('/cmchis-salary-login', { replace: true });
  };

  const inputStyle = {
    width: '100%',
    padding: '0.48rem 0.7rem',
    borderRadius: '0.45rem',
    border: '1.5px solid #94a3b8',
    fontSize: '0.88rem',
    fontWeight: 700,
    color: '#0f172a',
    backgroundColor: '#ffffff',
    boxSizing: 'border-box'
  };

  const filteredEmployees = employees.filter((e) => {
    const q = empSearch.trim().toLowerCase();
    if (!q) return true;
    return `${e.employeeCode} ${e.employeeName} ${e.designation} ${e.bankAccountNo} ${e.ifscCode}`.toLowerCase().includes(q);
  });

  const statusBadgeColor =
    monthStatus === 'LOCKED' ? { bg: '#dcfce7', color: '#166534', border: '#4ade80' }
      : monthStatus === 'APPROVED' ? { bg: '#dbeafe', color: '#1e40af', border: '#60a5fa' }
        : monthStatus === 'VERIFIED' ? { bg: '#fef9c3', color: '#854d0e', border: '#facc15' }
          : { bg: '#f1f5f9', color: '#334155', border: '#cbd5e1' };

  return (
    <div style={{ minHeight: '100vh', backgroundColor: '#eef2f7', fontFamily: "'Segoe UI', Roboto, Arial, sans-serif", color: '#0f172a', display: 'flex', flexDirection: 'column' }}>
      {toast.text && (
        <div style={{ position: 'fixed', top: '16px', right: '20px', zIndex: 99999, backgroundColor: toast.type === 'error' ? '#dc2626' : '#15803d', color: '#ffffff', padding: '0.7rem 1.2rem', borderRadius: '0.55rem', fontWeight: 800, fontSize: '0.88rem', boxShadow: '0 10px 25px rgba(0,0,0,0.3)' }}>
          {toast.text}
        </div>
      )}

      {/* TOP HOSPITAL HEADER (Matches Screenshot 1) */}
      <header style={{ background: 'linear-gradient(90deg, #071b44 0%, #0f3b7a 55%, #1d4ed8 100%)', color: '#ffffff', padding: '0.55rem 1.25rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem', boxShadow: '0 4px 12px rgba(0,0,0,0.22)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <img src={tnLogo} alt="TN Logo" style={{ width: '48px', height: '48px', borderRadius: '50%', border: '2px solid #facc15', backgroundColor: '#ffffff', padding: '2px' }} />
          <div>
            <div style={{ fontWeight: 900, fontSize: '1.02rem', lineHeight: 1.2 }}>அரசு மருத்துவமனை, விருத்தாசலம்</div>
            <div style={{ fontSize: '0.78rem', color: '#bfdbfe', fontWeight: 700 }}>Government Hospital, Virudhachalam — Cuddalore District</div>
          </div>
        </div>

        <div style={{ backgroundColor: 'rgba(255,255,255,0.12)', border: '1.5px solid rgba(250,204,21,0.65)', borderRadius: '0.6rem', padding: '0.35rem 1rem', textAlign: 'center' }}>
          <div style={{ fontWeight: 900, fontSize: '0.96rem', color: '#facc15' }}>CMCHIS பணியாளர் ஊதிய மேலாண்மை</div>
          <div style={{ fontSize: '0.76rem', color: '#e0f2fe', fontWeight: 700 }}>CMCHIS Staff Salary Management</div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', backgroundColor: 'rgba(255,255,255,0.15)', padding: '0.3rem 0.55rem', borderRadius: '0.5rem' }}>
            <Calendar size={16} color="#facc15" />
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(Number(e.target.value))}
              style={{ padding: '0.28rem 0.45rem', borderRadius: '0.35rem', border: 'none', fontWeight: 800, fontSize: '0.84rem', color: '#0f172a', cursor: 'pointer' }}
            >
              {MONTHS.map((m) => <option key={m.num} value={m.num}>{m.name}</option>)}
            </select>
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              style={{ padding: '0.28rem 0.45rem', borderRadius: '0.35rem', border: 'none', fontWeight: 800, fontSize: '0.84rem', color: '#0f172a', cursor: 'pointer' }}
            >
              {[2025, 2026, 2027, 2028, 2029, 2030].map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </div>

          <button type="button" onClick={() => navigate('/departments')} style={{ backgroundColor: '#1e3a8a', color: '#ffffff', border: '1px solid #93c5fd', borderRadius: '0.45rem', padding: '0.42rem 0.75rem', fontWeight: 800, fontSize: '0.8rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <Home size={15} /> Home
          </button>
          <button type="button" onClick={handleLogout} style={{ backgroundColor: '#dc2626', color: '#ffffff', border: 'none', borderRadius: '0.45rem', padding: '0.42rem 0.75rem', fontWeight: 800, fontSize: '0.8rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <LogOut size={15} /> Logout
          </button>
        </div>
      </header>

      {/* TOP NAVIGATION TABS (Matches Screenshot 1 + Full 10 Menu Items) */}
      <nav style={{ backgroundColor: '#ffffff', borderBottom: '2px solid #cbd5e1', padding: '0.5rem 1.25rem', display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
          {[
            { key: 'EMPLOYEES', label: 'பணியாளர் பதிவேடு', sub: 'Employee Master', icon: Users },
            { key: 'SALARY_INPUT', label: 'ஊதிய பதிவு & ஒப்பீடு', sub: 'Salary Input / Partial', icon: Edit3 },
            { key: 'ANNEXURE', label: 'ஊதியக் கணக்கீடு', sub: 'Annexure-I Statement', icon: TrendingUp },
            { key: 'VERIFICATION', label: 'சரிபார்ப்பு & ஒப்புதல்', sub: 'Verify / Approve / Lock', icon: ShieldCheck },
            { key: 'BANK_STATEMENT', label: 'வங்கிப் பட்டியல்', sub: 'Bank Statement', icon: Landmark },
            { key: 'REGISTER_REPORTS', label: 'மாதாந்திர பதிவேடு', sub: 'Previous Months & Audit', icon: BarChart3 }
          ].map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setActiveTab(t.key)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '7px',
                  padding: '0.42rem 0.85rem',
                  borderRadius: '0.55rem',
                  border: active ? '2px solid #1d4ed8' : '1.5px solid #cbd5e1',
                  background: active ? 'linear-gradient(180deg, #2563eb 0%, #1d4ed8 100%)' : '#f8fafc',
                  color: active ? '#ffffff' : '#0f294a',
                  cursor: 'pointer',
                  textAlign: 'left'
                }}
              >
                <Icon size={17} />
                <div style={{ lineHeight: 1.15 }}>
                  <div style={{ fontSize: '0.8rem', fontWeight: 900 }}>{t.label}</div>
                  <div style={{ fontSize: '0.68rem', opacity: active ? 0.92 : 0.75, fontWeight: 700 }}>{t.sub}</div>
                </div>
              </button>
            );
          })}
        </div>

        <span style={{ padding: '0.28rem 0.75rem', borderRadius: '999px', backgroundColor: statusBadgeColor.bg, color: statusBadgeColor.color, border: `1.5px solid ${statusBadgeColor.border}`, fontWeight: 900, fontSize: '0.78rem' }}>
          {currentMonthLabel} ({totalCalendarDays} Days) • Status: {monthStatus}
        </span>
      </nav>

      {/* MAIN CONTENT */}
      <main style={{ flex: 1, padding: '1rem 1.25rem', maxWidth: '1560px', width: '100%', margin: '0 auto', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: '1rem' }}>

        {/* TAB 1: EMPLOYEE MASTER */}
        {activeTab === 'EMPLOYEES' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <form onSubmit={handleSaveEmployee} style={{ backgroundColor: '#ffffff', borderRadius: '0.8rem', border: '2px solid #93c5fd', overflow: 'hidden' }}>
              <div style={{ background: 'linear-gradient(90deg, #0f3b7a 0%, #1d4ed8 100%)', color: '#ffffff', padding: '0.65rem 1.1rem', fontWeight: 900, fontSize: '0.96rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>பணியாளர் நிரந்தரப் பதிவேடு / Employee Master ({employees.length})</span>
                {empEditId && (
                  <button type="button" onClick={() => { setEmpEditId(null); setEmpForm({ employeeCode: '', employeeName: '', designation: 'Staff Nurse', aadhaarLast4: '', bankAccountNo: '', ifscCode: '', bankName: '', basicMonthlyRate: '', salaryPercentage: '100', status: 'ACTIVE' }); }} style={{ backgroundColor: '#ffffff', color: '#dc2626', border: 'none', borderRadius: '5px', padding: '3px 10px', fontWeight: 800, fontSize: '0.78rem', cursor: 'pointer' }}>
                    Cancel Edit
                  </button>
                )}
              </div>
              <div style={{ padding: '1rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.75rem' }}>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0f294a' }}>Aadhaar Last 4 Digits (Helper)</label>
                  <input type="text" maxLength={4} value={empForm.aadhaarLast4} onChange={(e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 4); setEmpForm((p) => ({ ...p, aadhaarLast4: v, employeeCode: p.employeeCode || v })); }} placeholder="e.g. 1098" style={inputStyle} />
                </div>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0f294a' }}>Employee Code (Unique) *</label>
                  <input type="text" required value={empForm.employeeCode} onChange={(e) => setEmpForm((p) => ({ ...p, employeeCode: e.target.value.toUpperCase() }))} placeholder="e.g. 1098 / EMP01" style={inputStyle} />
                </div>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0f294a' }}>Employee Name / பணியாளர் பெயர் *</label>
                  <input type="text" required value={empForm.employeeName} onChange={(e) => setEmpForm((p) => ({ ...p, employeeName: e.target.value }))} placeholder="Full Name" style={inputStyle} />
                </div>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0f294a' }}>Designation / பதவி *</label>
                  <select value={empForm.designation} onChange={(e) => setEmpForm((p) => ({ ...p, designation: e.target.value }))} style={inputStyle}>
                    {DESIGNATIONS.map((d) => <option key={d} value={d}>{d}</option>)}
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0f294a' }}>Bank Account Number *</label>
                  <input type="text" required value={empForm.bankAccountNo} onChange={(e) => setEmpForm((p) => ({ ...p, bankAccountNo: e.target.value }))} placeholder="Bank A/C No." style={inputStyle} />
                </div>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0f294a' }}>IFSC Code *</label>
                  <input type="text" required value={empForm.ifscCode} onChange={(e) => setEmpForm((p) => ({ ...p, ifscCode: e.target.value.toUpperCase() }))} placeholder="e.g. IOBA0001088" style={inputStyle} />
                </div>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0f294a' }}>Bank Name</label>
                  <input type="text" value={empForm.bankName} onChange={(e) => setEmpForm((p) => ({ ...p, bankName: e.target.value }))} placeholder="e.g. Indian Overseas Bank" style={inputStyle} />
                </div>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0f294a' }}>Basic Monthly Rate (₹) *</label>
                  <input type="number" step="0.01" required value={empForm.basicMonthlyRate} onChange={(e) => setEmpForm((p) => ({ ...p, basicMonthlyRate: e.target.value }))} placeholder="e.g. 18900" style={inputStyle} />
                </div>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0f294a' }}>Salary Percentage (%) *</label>
                  <input type="number" step="0.01" required value={empForm.salaryPercentage} onChange={(e) => setEmpForm((p) => ({ ...p, salaryPercentage: e.target.value }))} placeholder="100 or 15" style={inputStyle} />
                </div>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0f294a' }}>Employee Status</label>
                  <select value={empForm.status} onChange={(e) => setEmpForm((p) => ({ ...p, status: e.target.value }))} style={inputStyle}>
                    <option value="ACTIVE">Active</option>
                    <option value="INACTIVE">Inactive</option>
                  </select>
                </div>
                <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                  <button type="submit" style={{ width: '100%', padding: '0.55rem 1rem', borderRadius: '0.45rem', border: 'none', backgroundColor: '#16a34a', color: '#ffffff', fontWeight: 900, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
                    <Save size={16} /> {empEditId ? 'Update Employee' : 'Add Employee'}
                  </button>
                </div>
              </div>
            </form>

            <div style={{ backgroundColor: '#ffffff', borderRadius: '0.8rem', border: '1.5px solid #cbd5e1', overflow: 'hidden' }}>
              <div style={{ padding: '0.65rem 1rem', backgroundColor: '#f8fafc', borderBottom: '1px solid #cbd5e1', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                <span style={{ fontWeight: 900, color: '#0f294a' }}>Registered CMCHIS Employees ({filteredEmployees.length})</span>
                <div style={{ position: 'relative', width: '280px' }}>
                  <Search size={15} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: '#64748b' }} />
                  <input type="text" value={empSearch} onChange={(e) => setEmpSearch(e.target.value)} placeholder="Search Code / Name / Bank..." style={{ ...inputStyle, paddingLeft: '2rem' }} />
                </div>
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.83rem' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#071b44', color: '#ffffff' }}>
                      <th style={{ padding: '0.55rem', border: '1px solid #334155' }}>Sl.No</th>
                      <th style={{ padding: '0.55rem', border: '1px solid #334155' }}>Emp. Code</th>
                      <th style={{ padding: '0.55rem', border: '1px solid #334155', textAlign: 'left' }}>Employee Name</th>
                      <th style={{ padding: '0.55rem', border: '1px solid #334155', textAlign: 'left' }}>Designation</th>
                      <th style={{ padding: '0.55rem', border: '1px solid #334155' }}>Bank Account No.</th>
                      <th style={{ padding: '0.55rem', border: '1px solid #334155' }}>IFSC Code</th>
                      <th style={{ padding: '0.55rem', border: '1px solid #334155' }}>Bank Name</th>
                      <th style={{ padding: '0.55rem', border: '1px solid #334155', textAlign: 'right' }}>Basic Rate (₹)</th>
                      <th style={{ padding: '0.55rem', border: '1px solid #334155' }}>%</th>
                      <th style={{ padding: '0.55rem', border: '1px solid #334155' }}>Status</th>
                      <th style={{ padding: '0.55rem', border: '1px solid #334155' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredEmployees.length === 0 ? (
                      <tr><td colSpan={11} style={{ padding: '1.5rem', textAlign: 'center', color: '#64748b', fontWeight: 700 }}>No employees registered yet. Add your CMCHIS staff above.</td></tr>
                    ) : filteredEmployees.map((emp, idx) => (
                      <tr key={emp.id} style={{ backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                        <td style={{ padding: '0.48rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 700 }}>{idx + 1}</td>
                        <td style={{ padding: '0.48rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 900, fontFamily: 'monospace', color: '#1d4ed8' }}>{emp.employeeCode}</td>
                        <td style={{ padding: '0.48rem', border: '1px solid #e2e8f0', fontWeight: 800 }}>{emp.employeeName}</td>
                        <td style={{ padding: '0.48rem', border: '1px solid #e2e8f0', fontWeight: 600 }}>{emp.designation}</td>
                        <td style={{ padding: '0.48rem', border: '1px solid #e2e8f0', textAlign: 'center', fontFamily: 'monospace', fontWeight: 700 }}>{emp.bankAccountNo}</td>
                        <td style={{ padding: '0.48rem', border: '1px solid #e2e8f0', textAlign: 'center', fontFamily: 'monospace', fontWeight: 700 }}>{emp.ifscCode}</td>
                        <td style={{ padding: '0.48rem', border: '1px solid #e2e8f0' }}>{emp.bankName || '—'}</td>
                        <td style={{ padding: '0.48rem', border: '1px solid #e2e8f0', textAlign: 'right', fontWeight: 800 }}>{fmtMoney(emp.basicMonthlyRate)}</td>
                        <td style={{ padding: '0.48rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 800 }}>{emp.salaryPercentage}%</td>
                        <td style={{ padding: '0.48rem', border: '1px solid #e2e8f0', textAlign: 'center' }}>
                          <span style={{ padding: '2px 8px', borderRadius: '999px', fontSize: '0.72rem', fontWeight: 800, backgroundColor: emp.status === 'ACTIVE' ? '#dcfce7' : '#fee2e2', color: emp.status === 'ACTIVE' ? '#166534' : '#991b1b' }}>
                            {emp.status}
                          </span>
                        </td>
                        <td style={{ padding: '0.42rem', border: '1px solid #e2e8f0', textAlign: 'center', whiteSpace: 'nowrap' }}>
                          <button type="button" onClick={() => { setEmpEditId(emp.id); setEmpForm({ employeeCode: emp.employeeCode, employeeName: emp.employeeName, designation: emp.designation, aadhaarLast4: emp.aadhaarLast4 || '', bankAccountNo: emp.bankAccountNo, ifscCode: emp.ifscCode, bankName: emp.bankName || '', basicMonthlyRate: String(emp.basicMonthlyRate), salaryPercentage: String(emp.salaryPercentage), status: emp.status }); window.scrollTo({ top: 0, behavior: 'smooth' }); }} style={{ backgroundColor: '#16a34a', color: '#ffffff', border: 'none', borderRadius: '4px', padding: '3px 8px', fontWeight: 800, fontSize: '0.75rem', cursor: 'pointer', marginRight: '4px' }}>Edit</button>
                          <button type="button" onClick={() => handleDeleteEmployee(emp)} style={{ backgroundColor: '#dc2626', color: '#ffffff', border: 'none', borderRadius: '4px', padding: '3px 8px', fontWeight: 800, fontSize: '0.75rem', cursor: 'pointer' }}>Delete</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: SALARY INPUT + PARTIAL SALARY + COMPARISON TABLE (Matches Screenshot 1) */}
        {activeTab === 'SALARY_INPUT' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {/* Quick Month Action & 15% Settings Strip */}
            <div style={{ backgroundColor: '#ffffff', borderRadius: '0.7rem', border: '1.5px solid #93c5fd', padding: '0.65rem 1rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.65rem' }}>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                <button type="button" disabled={monthStatus === 'LOCKED'} onClick={() => handleGenerateMonth(false)} style={{ padding: '0.45rem 0.9rem', borderRadius: '0.45rem', border: 'none', backgroundColor: monthStatus === 'LOCKED' ? '#94a3b8' : '#1d4ed8', color: '#ffffff', fontWeight: 800, fontSize: '0.82rem', cursor: monthStatus === 'LOCKED' ? 'not-allowed' : 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <Plus size={15} /> Generate {currentMonthLabel} (All Active Staff)
                </button>
                <button type="button" disabled={monthStatus === 'LOCKED'} onClick={() => handleGenerateMonth(true)} style={{ padding: '0.45rem 0.9rem', borderRadius: '0.45rem', border: '1.5px solid #0284c7', backgroundColor: '#e0f2fe', color: '#0369a1', fontWeight: 800, fontSize: '0.82rem', cursor: monthStatus === 'LOCKED' ? 'not-allowed' : 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <Copy size={15} /> Copy from {prevMonthLabel}
                </button>
              </div>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.8rem', fontWeight: 800, color: '#334155' }}>
                <Settings size={15} color="#1d4ed8" />
                <span>15% Mode:</span>
                <select value={percentageMode} onChange={(e) => handleChangePercentageMode(e.target.value)} style={{ padding: '0.28rem 0.5rem', borderRadius: '0.35rem', border: '1.5px solid #93c5fd', fontWeight: 800, fontSize: '0.78rem' }}>
                  <option value="RATE_PERCENT">15% of Basic Pay (Basic × 15%)</option>
                  <option value="ADDITIONAL_PERCENT">Additional +15% (Basic × 115%)</option>
                </select>
              </div>
            </div>

            {/* Employee Salary Input Form (Screenshot 1 Design) */}
            <form onSubmit={handleSaveSalaryEntry} style={{ backgroundColor: '#ffffff', borderRadius: '0.8rem', border: '2px solid #2563eb', overflow: 'hidden', boxShadow: '0 4px 14px rgba(15,41,74,0.1)' }}>
              <div style={{ background: 'linear-gradient(90deg, #0f3b7a 0%, #1d4ed8 100%)', color: '#ffffff', padding: '0.55rem 1.1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                <span style={{ fontWeight: 900, fontSize: '0.96rem' }}>பணியாளர் ஊதிய பதிவீடு / Employee Salary &amp; Partial Days Input Form</span>
                <span style={{ color: '#fef08a', fontWeight: 800, fontSize: '0.82rem' }}>* புதிய பணியாளர் சேர்க்க / Partial Working Days திருத்தம்</span>
              </div>

              <div style={{ padding: '0.95rem 1.1rem', display: 'grid', gridTemplateColumns: '1fr 175px', gap: '1rem', alignItems: 'start' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  {/* Row 1 */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.75rem' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#0f294a', marginBottom: '3px' }}>பணியாளர் குறியீடு / Employee Code * (Auto-Fetch)</label>
                      <input type="text" list="cmchis-emp-codes" required value={salForm.employeeCode} onChange={(e) => { setSalForm((p) => ({ ...p, employeeCode: e.target.value.toUpperCase() })); handleLookupEmployeeByCode(e.target.value); }} placeholder="Type Code (e.g. 1098)" style={inputStyle} />
                      <datalist id="cmchis-emp-codes">
                        {employees.map((e) => <option key={e.id} value={e.employeeCode}>{e.employeeName} ({e.designation})</option>)}
                      </datalist>
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#0f294a', marginBottom: '3px' }}>பணியாளர் பெயர் / Employee Name *</label>
                      <input type="text" required value={salForm.employeeName} onChange={(e) => setSalForm((p) => ({ ...p, employeeName: e.target.value }))} placeholder="Employee Name" style={inputStyle} />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#0f294a', marginBottom: '3px' }}>ஆதார் கடைசி 4 இலக்கம் / Aadhaar Last 4</label>
                      <input type="text" maxLength={4} value={salForm.aadhaarNo} onChange={(e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 4); setSalForm((p) => ({ ...p, aadhaarNo: v, employeeCode: p.employeeCode || v })); }} placeholder="Last 4 digits" style={inputStyle} />
                    </div>
                  </div>

                  {/* Row 2 */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.75rem' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#0f294a', marginBottom: '3px' }}>பதவி / Designation *</label>
                      <select value={salForm.designation} onChange={(e) => setSalForm((p) => ({ ...p, designation: e.target.value }))} style={inputStyle}>
                        {DESIGNATIONS.map((d) => <option key={d} value={d}>{d}</option>)}
                      </select>
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#0f294a', marginBottom: '3px' }}>வங்கிக் கணக்கு எண் / Bank Account No. *</label>
                      <input type="text" required value={salForm.bankAccountNo} onChange={(e) => setSalForm((p) => ({ ...p, bankAccountNo: e.target.value }))} placeholder="Bank Account No." style={inputStyle} />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#0f294a', marginBottom: '3px' }}>IFSC குறியீடு / IFSC Code *</label>
                      <input type="text" required value={salForm.ifscCode} onChange={(e) => setSalForm((p) => ({ ...p, ifscCode: e.target.value.toUpperCase() }))} placeholder="e.g. IOBA0001088" style={inputStyle} />
                    </div>
                  </div>

                  {/* Row 3: Basic Rate + Percentage (100% / 15% / Other) */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '0.75rem', alignItems: 'center' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#0f294a', marginBottom: '3px' }}>அடிப்படை ஊதிய விகிதம் / Basic Rate (Monthly) *</label>
                      <input type="number" step="0.01" required value={salForm.basicMonthlyRate} onChange={(e) => setSalForm((p) => ({ ...p, basicMonthlyRate: e.target.value }))} placeholder="18900" style={{ ...inputStyle, backgroundColor: '#f1f5f9', fontWeight: 900 }} />
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', flexWrap: 'wrap', paddingTop: '14px' }}>
                      <span style={{ fontSize: '0.82rem', fontWeight: 800, color: '#0f294a' }}>சதவிகிதம் / Percentage :</span>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontWeight: 800, cursor: 'pointer' }}>
                        <input type="radio" name="salPct" checked={salForm.pctChoice === '100'} onChange={() => setSalForm((p) => ({ ...p, pctChoice: '100' }))} /> 100%
                      </label>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontWeight: 800, cursor: 'pointer' }}>
                        <input type="radio" name="salPct" checked={salForm.pctChoice === '15'} onChange={() => setSalForm((p) => ({ ...p, pctChoice: '15' }))} /> 15%
                      </label>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontWeight: 800, cursor: 'pointer' }}>
                        <input type="radio" name="salPct" checked={salForm.pctChoice === 'OTHER'} onChange={() => setSalForm((p) => ({ ...p, pctChoice: 'OTHER' }))} /> மற்றவை / Other
                        <input type="number" step="0.01" value={salForm.otherPct} onFocus={() => setSalForm((p) => ({ ...p, pctChoice: 'OTHER' }))} onChange={(e) => setSalForm((p) => ({ ...p, pctChoice: 'OTHER', otherPct: e.target.value }))} placeholder="%" style={{ width: '72px', padding: '0.3rem 0.45rem', borderRadius: '5px', border: '1.5px solid #94a3b8', fontWeight: 800, textAlign: 'center' }} /> %
                      </label>
                    </div>
                  </div>

                  {/* Row 4: Working Days + Total Days in Month + Auto Calculated Salary */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.75rem', alignItems: 'end' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#0f294a', marginBottom: '3px' }}>இம்மாத பணிநாட்கள் / Working Days *</label>
                      <input type="number" min="0" max={totalCalendarDays} step="0.5" required value={salForm.workingDays} onChange={(e) => setSalForm((p) => ({ ...p, workingDays: e.target.value }))} style={{ ...inputStyle, border: '2px solid #2563eb', textAlign: 'center', fontSize: '1rem', fontWeight: 900 }} />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#0f294a', marginBottom: '3px' }}>மாதத்தின் மொத்த நாட்கள் / Total Days</label>
                      <input type="text" readOnly value={totalCalendarDays} style={{ ...inputStyle, backgroundColor: '#e2e8f0', textAlign: 'center', fontSize: '1rem', fontWeight: 900 }} />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#166534', marginBottom: '3px' }}>இந்த மாத ஊதியம் (Auto Calculated)</label>
                      <div style={{ padding: '0.48rem 0.75rem', borderRadius: '0.45rem', border: '2px solid #16a34a', backgroundColor: '#dcfce7', color: '#14532d', fontSize: '1.15rem', fontWeight: 900, textAlign: 'center' }}>
                        ₹ {fmtMoney(autoCalculatedSalary)}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right Action Stack (Screenshot 1: New / Save / Reset) */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  <button type="button" onClick={handleResetSalForm} style={{ padding: '0.55rem 0.75rem', borderRadius: '0.45rem', border: 'none', backgroundColor: '#16a34a', color: '#ffffff', fontWeight: 900, fontSize: '0.84rem', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
                    <Plus size={16} /> புதிய பணியாளர் / New
                  </button>
                  <button type="submit" disabled={monthStatus === 'LOCKED'} style={{ padding: '0.6rem 0.75rem', borderRadius: '0.45rem', border: 'none', backgroundColor: monthStatus === 'LOCKED' ? '#94a3b8' : '#1d4ed8', color: '#ffffff', fontWeight: 900, fontSize: '0.86rem', cursor: monthStatus === 'LOCKED' ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
                    <Save size={16} /> சேமிக்க / Save
                  </button>
                  <button type="button" onClick={handleResetSalForm} style={{ padding: '0.5rem 0.75rem', borderRadius: '0.45rem', border: '1.5px solid #94a3b8', backgroundColor: '#f8fafc', color: '#0f172a', fontWeight: 800, fontSize: '0.82rem', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
                    <RotateCcw size={15} /> ரீசெட் / Reset
                  </button>
                </div>
              </div>
            </form>

            {/* Salary Comparison Table (Previous Month Vs Current Month — Matches Screenshot 1) */}
            <div style={{ backgroundColor: '#ffffff', borderRadius: '0.8rem', border: '2px solid #7e22ce', overflow: 'hidden' }}>
              <div style={{ background: 'linear-gradient(90deg, #4c1d95 0%, #6d28d9 100%)', color: '#ffffff', padding: '0.6rem 1.1rem', fontWeight: 900, fontSize: '0.94rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                <span>ஊதிய ஒப்பீட்டு அட்டவணை (கடந்த மாதம் Vs நடப்பு மாதம்) / Salary Comparison ({prevMonthLabel} Vs {currentMonthLabel})</span>
                <span style={{ fontSize: '0.8rem', backgroundColor: 'rgba(255,255,255,0.18)', padding: '2px 10px', borderRadius: '999px' }}>Staff: {comparisonRows.length}</span>
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#f1f5f9', color: '#0f294a' }}>
                      <th style={{ padding: '0.55rem 0.45rem', border: '1px solid #cbd5e1' }}>Sl.No.</th>
                      <th style={{ padding: '0.55rem 0.6rem', border: '1px solid #cbd5e1', textAlign: 'left' }}>பணியாளர் பெயர் / Employee Name</th>
                      <th style={{ padding: '0.55rem 0.5rem', border: '1px solid #cbd5e1' }}>Emp. Code</th>
                      <th style={{ padding: '0.55rem 0.5rem', border: '1px solid #cbd5e1' }}>Bank Account No.</th>
                      <th style={{ padding: '0.55rem 0.5rem', border: '1px solid #cbd5e1' }}>IFSC Code</th>
                      <th style={{ padding: '0.55rem 0.5rem', border: '1px solid #cbd5e1' }}>Days</th>
                      <th style={{ padding: '0.55rem 0.5rem', border: '1px solid #cbd5e1', textAlign: 'right' }}>Basic Rate</th>
                      <th style={{ padding: '0.55rem 0.5rem', border: '1px solid #cbd5e1', textAlign: 'right' }}>கடந்த மாதம் ({prevMonthLabel})</th>
                      <th style={{ padding: '0.55rem 0.5rem', border: '1px solid #cbd5e1', textAlign: 'right' }}>நடப்பு மாதம் ({currentMonthLabel})</th>
                      <th style={{ padding: '0.55rem 0.5rem', border: '1px solid #cbd5e1', textAlign: 'right' }}>வித்தியாசம் / Difference (₹)</th>
                      <th style={{ padding: '0.55rem 0.45rem', border: '1px solid #cbd5e1' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      <tr><td colSpan={11} style={{ padding: '1.5rem', textAlign: 'center', fontWeight: 700 }}>Loading {currentMonthLabel} salary data...</td></tr>
                    ) : comparisonRows.length === 0 ? (
                      <tr><td colSpan={11} style={{ padding: '1.5rem', textAlign: 'center', color: '#64748b', fontWeight: 700 }}>No salary entries for {currentMonthLabel}. Click "Generate" above or add an employee using the form.</td></tr>
                    ) : (
                      <>
                        {comparisonRows.map((row, idx) => (
                          <tr key={row.id || idx} style={{ backgroundColor: row.isNew ? '#f0fdf4' : idx % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                            <td style={{ padding: '0.48rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 800 }}>{row.slNo}</td>
                            <td style={{ padding: '0.48rem 0.6rem', border: '1px solid #e2e8f0', fontWeight: 800 }}>
                              {row.isNew && <span style={{ backgroundColor: '#16a34a', color: '#ffffff', fontSize: '0.68rem', fontWeight: 900, padding: '1px 6px', borderRadius: '4px', marginRight: '6px' }}>NEW</span>}
                              {row.employeeName}
                              {row.isPartial && <span style={{ marginLeft: '6px', backgroundColor: '#fef08a', color: '#854d0e', fontSize: '0.68rem', fontWeight: 800, padding: '1px 5px', borderRadius: '4px' }}>Partial</span>}
                            </td>
                            <td style={{ padding: '0.48rem', border: '1px solid #e2e8f0', textAlign: 'center', fontFamily: 'monospace', fontWeight: 800 }}>{row.employeeCode}</td>
                            <td style={{ padding: '0.48rem', border: '1px solid #e2e8f0', textAlign: 'center', fontFamily: 'monospace', fontWeight: 700 }}>{row.bankAccountNo}</td>
                            <td style={{ padding: '0.48rem', border: '1px solid #e2e8f0', textAlign: 'center', fontFamily: 'monospace', fontWeight: 700 }}>{row.ifscCode}</td>
                            <td style={{ padding: '0.48rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 800 }}>{row.workingDays}/{row.totalCalendarDays}</td>
                            <td style={{ padding: '0.48rem', border: '1px solid #e2e8f0', textAlign: 'right', fontWeight: 700 }}>{fmtMoney(row.basicMonthlyRate)}</td>
                            <td style={{ padding: '0.48rem', border: '1px solid #e2e8f0', textAlign: 'right', fontWeight: 700 }}>{fmtMoney(row.prevSalary)}</td>
                            <td style={{ padding: '0.48rem', border: '1px solid #e2e8f0', textAlign: 'right', fontWeight: 900, color: '#0f294a' }}>{fmtMoney(row.currSalary)}</td>
                            <td style={{ padding: '0.48rem', border: '1px solid #e2e8f0', textAlign: 'right', fontWeight: 900, color: row.diff > 0 ? '#15803d' : row.diff < 0 ? '#dc2626' : '#475569' }}>
                              {row.diff > 0 ? `+${fmtMoney(row.diff)} ▲` : row.diff < 0 ? `${fmtMoney(row.diff)} ▼` : '0.00'}
                            </td>
                            <td style={{ padding: '0.4rem', border: '1px solid #e2e8f0', textAlign: 'center', whiteSpace: 'nowrap' }}>
                              <button
                                type="button"
                                disabled={monthStatus === 'LOCKED'}
                                onClick={() => {
                                  const pNum = Number(row.salaryPercentage) || 100;
                                  setSalForm({
                                    entryId: row.id,
                                    employeeCode: row.employeeCode,
                                    employeeName: row.employeeName,
                                    aadhaarNo: '',
                                    designation: row.designation || 'Staff Nurse',
                                    bankAccountNo: row.bankAccountNo || '',
                                    ifscCode: row.ifscCode || '',
                                    bankName: row.bankName || '',
                                    basicMonthlyRate: String(row.basicMonthlyRate),
                                    pctChoice: pNum === 100 ? '100' : pNum === 15 ? '15' : 'OTHER',
                                    otherPct: pNum !== 100 && pNum !== 15 ? String(pNum) : '',
                                    workingDays: String(row.workingDays)
                                  });
                                  window.scrollTo({ top: 0, behavior: 'smooth' });
                                }}
                                style={{ backgroundColor: '#2563eb', color: '#ffffff', border: 'none', borderRadius: '4px', padding: '3px 8px', fontWeight: 800, fontSize: '0.74rem', cursor: monthStatus === 'LOCKED' ? 'not-allowed' : 'pointer', marginRight: '4px' }}
                              >
                                Edit
                              </button>
                              <button type="button" disabled={monthStatus === 'LOCKED'} onClick={() => handleDeleteSalaryRow(row)} style={{ backgroundColor: '#dc2626', color: '#ffffff', border: 'none', borderRadius: '4px', padding: '3px 8px', fontWeight: 800, fontSize: '0.74rem', cursor: monthStatus === 'LOCKED' ? 'not-allowed' : 'pointer' }}>
                                Del
                              </button>
                            </td>
                          </tr>
                        ))}
                        <tr style={{ backgroundColor: '#fef9c3', fontWeight: 900, fontSize: '0.94rem' }}>
                          <td colSpan={7} style={{ padding: '0.6rem 0.8rem', border: '1px solid #ca8a04', textAlign: 'right' }}>மொத்தம் / Total ({totals.count} Staff) :</td>
                          <td style={{ padding: '0.6rem 0.5rem', border: '1px solid #ca8a04', textAlign: 'right' }}>{fmtMoney(totals.totalPrev)}</td>
                          <td style={{ padding: '0.6rem 0.5rem', border: '1px solid #ca8a04', textAlign: 'right', color: '#0f294a' }}>{fmtMoney(totals.totalCurr)}</td>
                          <td style={{ padding: '0.6rem 0.5rem', border: '1px solid #ca8a04', textAlign: 'right', color: totals.totalDiff >= 0 ? '#15803d' : '#dc2626' }}>
                            {totals.totalDiff > 0 ? `+${fmtMoney(totals.totalDiff)}` : fmtMoney(totals.totalDiff)}
                          </td>
                          <td style={{ border: '1px solid #ca8a04' }} />
                        </tr>
                      </>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: SALARY CALCULATION (ANNEXURE-I CONTRACT PAY STATEMENT — NO DEDUCTIONS) */}
        {activeTab === 'ANNEXURE' && (
          <div style={{ backgroundColor: '#ffffff', borderRadius: '0.8rem', border: '2px solid #93c5fd', overflow: 'hidden' }}>
            <div style={{ background: 'linear-gradient(90deg, #071b44 0%, #1d4ed8 100%)', color: '#ffffff', padding: '0.75rem 1.15rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div>
                <div style={{ fontWeight: 900, fontSize: '1rem' }}>ANNEXURE-I — CMCHIS Contract Pay Salary Calculation ({currentMonthLabel})</div>
                <div style={{ fontSize: '0.76rem', color: '#bfdbfe', fontWeight: 700 }}>Pure Contract Pay (No PF, No DA, No HRA, No Allowances, No Deductions)</div>
              </div>
              <button type="button" onClick={handlePrintAnnexureI} style={{ padding: '0.48rem 1rem', borderRadius: '0.45rem', border: 'none', backgroundColor: '#facc15', color: '#071b44', fontWeight: 900, fontSize: '0.84rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <Printer size={16} /> Print Annexure-I
              </button>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                <thead>
                  <tr style={{ backgroundColor: '#e0e7ff', color: '#0f294a' }}>
                    <th style={{ padding: '0.6rem', border: '1px solid #94a3b8' }}>Sl.No</th>
                    <th style={{ padding: '0.6rem', border: '1px solid #94a3b8', textAlign: 'left' }}>Name &amp; Bank Account Details</th>
                    <th style={{ padding: '0.6rem', border: '1px solid #94a3b8' }}>Working Days</th>
                    <th style={{ padding: '0.6rem', border: '1px solid #94a3b8' }}>Month Days</th>
                    <th style={{ padding: '0.6rem', border: '1px solid #94a3b8', textAlign: 'right' }}>Basic Pay (₹)</th>
                    <th style={{ padding: '0.6rem', border: '1px solid #94a3b8' }}>Percentage</th>
                    <th style={{ padding: '0.6rem', border: '1px solid #94a3b8', textAlign: 'right' }}>Total Rate (₹)</th>
                    <th style={{ padding: '0.6rem', border: '1px solid #94a3b8', textAlign: 'right' }}>Claimed Amount (₹)</th>
                  </tr>
                </thead>
                <tbody>
                  {monthDetails.length === 0 ? (
                    <tr><td colSpan={8} style={{ padding: '1.5rem', textAlign: 'center', color: '#64748b', fontWeight: 700 }}>No records for {currentMonthLabel}.</td></tr>
                  ) : (
                    <>
                      {monthDetails.map((r, i) => (
                        <tr key={r.id || i} style={{ backgroundColor: i % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                          <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', textAlign: 'center', fontWeight: 800 }}>{i + 1}</td>
                          <td style={{ padding: '0.5rem 0.7rem', border: '1px solid #cbd5e1' }}>
                            <div style={{ fontWeight: 900, color: '#0f294a' }}>{r.employeeName} <span style={{ fontSize: '0.75rem', color: '#1d4ed8' }}>({r.employeeCode})</span></div>
                            <div style={{ fontSize: '0.75rem', color: '#475569', fontWeight: 700 }}>{r.designation} • A/C: {r.bankAccountNo} • IFSC: {r.ifscCode}</div>
                          </td>
                          <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', textAlign: 'center', fontWeight: 800 }}>{r.workingDays}</td>
                          <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', textAlign: 'center', fontWeight: 700 }}>{r.totalCalendarDays}</td>
                          <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', textAlign: 'right', fontWeight: 700 }}>{fmtMoney(r.basicMonthlyRate)}</td>
                          <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', textAlign: 'center', fontWeight: 800 }}>{r.salaryPercentage}%</td>
                          <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', textAlign: 'right', fontWeight: 700 }}>{fmtMoney(r.totalRate)}</td>
                          <td style={{ padding: '0.5rem', border: '1px solid #cbd5e1', textAlign: 'right', fontWeight: 900, color: '#166534' }}>₹ {fmtMoney(r.payableSalary)}</td>
                        </tr>
                      ))}
                      <tr style={{ backgroundColor: '#fef9c3', fontWeight: 900 }}>
                        <td colSpan={7} style={{ padding: '0.6rem 0.8rem', border: '1px solid #ca8a04', textAlign: 'right' }}>TOTAL CLAIMED AMOUNT ({monthDetails.length} Employees) :</td>
                        <td style={{ padding: '0.6rem 0.7rem', border: '1px solid #ca8a04', textAlign: 'right', fontSize: '1rem' }}>₹ {fmtMoney(totals.totalCurr)}</td>
                      </tr>
                    </>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 4: VERIFICATION, APPROVAL & SAVE/LOCK WORKFLOW */}
        {activeTab === 'VERIFICATION' && (
          <div style={{ backgroundColor: '#ffffff', borderRadius: '0.8rem', border: '2px solid #93c5fd', padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 900, color: '#0f294a' }}>
              Salary Verification, Approval &amp; Final Lock — {currentMonthLabel}
            </h2>

            {/* 4-Stage Status Bar */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.65rem' }}>
              {[
                { key: 'DRAFT', label: '1. Salary Generated (Draft)' },
                { key: 'VERIFIED', label: '2. Verified (சரிபார்க்கப்பட்டது)' },
                { key: 'APPROVED', label: '3. Officer Approved (ஒப்புதல்)' },
                { key: 'LOCKED', label: '4. Final Saved & Locked 🔒' }
              ].map((s, idx) => {
                const order = { DRAFT: 0, VERIFIED: 1, APPROVED: 2, LOCKED: 3 };
                const reached = (order[monthStatus] ?? 0) >= idx;
                return (
                  <div key={s.key} style={{ padding: '0.7rem', borderRadius: '0.55rem', border: reached ? '2px solid #16a34a' : '1.5px solid #cbd5e1', backgroundColor: reached ? '#dcfce7' : '#f8fafc', color: reached ? '#166534' : '#64748b', fontWeight: 900, fontSize: '0.84rem', textAlign: 'center' }}>
                    {reached ? '✓ ' : ''}{s.label}
                  </div>
                );
              })}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.85rem' }}>
              <div>
                <label style={{ fontSize: '0.8rem', fontWeight: 800, color: '#0f294a' }}>Prepared By</label>
                <input type="text" value={approval.preparedBy} onChange={(e) => setApproval((p) => ({ ...p, preparedBy: e.target.value }))} placeholder="Clerk / Assistant Name" style={inputStyle} />
              </div>
              <div>
                <label style={{ fontSize: '0.8rem', fontWeight: 800, color: '#0f294a' }}>Verified By</label>
                <input type="text" value={approval.verifiedBy} onChange={(e) => setApproval((p) => ({ ...p, verifiedBy: e.target.value }))} placeholder="Verifying Officer Name" style={inputStyle} />
              </div>
              <div>
                <label style={{ fontSize: '0.8rem', fontWeight: 800, color: '#0f294a' }}>Approved By</label>
                <input type="text" value={approval.approvedBy} onChange={(e) => setApproval((p) => ({ ...p, approvedBy: e.target.value }))} placeholder="Hospital Superintendent / JAO" style={inputStyle} />
              </div>
            </div>

            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
              <button type="button" disabled={monthStatus === 'LOCKED' || monthDetails.length === 0} onClick={() => handleWorkflowAction('VERIFY')} style={{ padding: '0.6rem 1.25rem', borderRadius: '0.5rem', border: 'none', backgroundColor: '#eab308', color: '#0f172a', fontWeight: 900, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <CheckCircle2 size={17} /> Step 5: Mark Verified
              </button>
              <button type="button" disabled={monthStatus === 'LOCKED' || monthDetails.length === 0} onClick={() => handleWorkflowAction('APPROVE')} style={{ padding: '0.6rem 1.25rem', borderRadius: '0.5rem', border: 'none', backgroundColor: '#2563eb', color: '#ffffff', fontWeight: 900, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <ShieldCheck size={17} /> Step 6: Officer Approve
              </button>
              <button type="button" disabled={monthStatus === 'LOCKED' || monthDetails.length === 0} onClick={() => handleWorkflowAction('LOCK')} style={{ padding: '0.6rem 1.35rem', borderRadius: '0.5rem', border: 'none', backgroundColor: '#15803d', color: '#ffffff', fontWeight: 900, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <Lock size={17} /> Step 7: Final Save &amp; Lock
              </button>
            </div>

            {monthStatus === 'LOCKED' && (
              <div style={{ marginTop: '0.5rem', padding: '0.9rem 1rem', borderRadius: '0.6rem', backgroundColor: '#fef2f2', border: '1.5px solid #fca5a5', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                <div style={{ fontWeight: 900, color: '#991b1b', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <AlertTriangle size={17} /> Authorised Reopen / Correction (Logged to Audit Trail)
                </div>
                <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
                  <input type="text" value={reopenReasonInput} onChange={(e) => setReopenReasonInput(e.target.value)} placeholder="Enter mandatory official reason to reopen..." style={{ ...inputStyle, flex: 1 }} />
                  <button type="button" onClick={() => handleWorkflowAction('REOPEN')} style={{ padding: '0.5rem 1.1rem', borderRadius: '0.45rem', border: 'none', backgroundColor: '#dc2626', color: '#ffffff', fontWeight: 900, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <Unlock size={15} /> Reopen Month
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 5: BANK PAYMENT STATEMENT */}
        {activeTab === 'BANK_STATEMENT' && (
          <div style={{ backgroundColor: '#ffffff', borderRadius: '0.8rem', border: '2px solid #93c5fd', overflow: 'hidden' }}>
            <div style={{ background: 'linear-gradient(90deg, #071b44 0%, #0f3b7a 100%)', color: '#ffffff', padding: '0.75rem 1.15rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem' }}>
              <div>
                <div style={{ fontWeight: 900, fontSize: '1.02rem' }}>வங்கிப் பட்டியல் / Bank Payment Statement — {currentMonthLabel}</div>
                <div style={{ fontSize: '0.76rem', color: '#bfdbfe', fontWeight: 700 }}>Total Employees: {monthDetails.length} • Total Credit Amount: ₹ {fmtMoney(totals.totalCurr)}</div>
              </div>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button type="button" onClick={handleExportBankExcel} style={{ padding: '0.46rem 0.9rem', borderRadius: '0.45rem', border: 'none', backgroundColor: '#15803d', color: '#ffffff', fontWeight: 800, fontSize: '0.82rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                  <FileSpreadsheet size={15} /> Excel
                </button>
                <button type="button" onClick={handleExportBankPDF} style={{ padding: '0.46rem 0.9rem', borderRadius: '0.45rem', border: 'none', backgroundColor: '#dc2626', color: '#ffffff', fontWeight: 800, fontSize: '0.82rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                  <FileDown size={15} /> PDF
                </button>
                <button type="button" onClick={handlePrintBankStatement} style={{ padding: '0.46rem 1rem', borderRadius: '0.45rem', border: 'none', backgroundColor: '#facc15', color: '#071b44', fontWeight: 900, fontSize: '0.84rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                  <Printer size={15} /> Print Preview (A4 Landscape)
                </button>
              </div>
            </div>

            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
                <thead>
                  <tr style={{ backgroundColor: '#e0e7ff', color: '#0f294a' }}>
                    <th style={{ padding: '0.6rem', border: '1px solid #94a3b8', width: '70px' }}>Sl.No</th>
                    <th style={{ padding: '0.6rem', border: '1px solid #94a3b8', textAlign: 'left' }}>Employee Name</th>
                    <th style={{ padding: '0.6rem', border: '1px solid #94a3b8' }}>Bank Account Number</th>
                    <th style={{ padding: '0.6rem', border: '1px solid #94a3b8' }}>IFSC Code</th>
                    <th style={{ padding: '0.6rem', border: '1px solid #94a3b8', textAlign: 'right' }}>Credit Amount (₹)</th>
                  </tr>
                </thead>
                <tbody>
                  {monthDetails.length === 0 ? (
                    <tr><td colSpan={5} style={{ padding: '1.5rem', textAlign: 'center', color: '#64748b', fontWeight: 700 }}>No salary records generated for {currentMonthLabel}.</td></tr>
                  ) : (
                    <>
                      {monthDetails.map((r, i) => (
                        <tr key={r.id || i} style={{ backgroundColor: i % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                          <td style={{ padding: '0.52rem', border: '1px solid #cbd5e1', textAlign: 'center', fontWeight: 800 }}>{i + 1}</td>
                          <td style={{ padding: '0.52rem 0.75rem', border: '1px solid #cbd5e1', fontWeight: 800 }}>{r.employeeName}</td>
                          <td style={{ padding: '0.52rem', border: '1px solid #cbd5e1', textAlign: 'center', fontFamily: 'monospace', fontWeight: 800, fontSize: '0.92rem' }}>{r.bankAccountNo}</td>
                          <td style={{ padding: '0.52rem', border: '1px solid #cbd5e1', textAlign: 'center', fontFamily: 'monospace', fontWeight: 800 }}>{r.ifscCode}</td>
                          <td style={{ padding: '0.52rem 0.75rem', border: '1px solid #cbd5e1', textAlign: 'right', fontWeight: 900, color: '#166534' }}>₹ {fmtMoney(r.payableSalary)}</td>
                        </tr>
                      ))}
                      <tr style={{ backgroundColor: '#fef9c3', fontWeight: 900, fontSize: '0.96rem' }}>
                        <td colSpan={4} style={{ padding: '0.65rem 0.85rem', border: '1px solid #ca8a04', textAlign: 'right' }}>
                          TOTAL CREDIT AMOUNT ({monthDetails.length} Employees) :
                        </td>
                        <td style={{ padding: '0.65rem 0.75rem', border: '1px solid #ca8a04', textAlign: 'right' }}>
                          ₹ {fmtMoney(totals.totalCurr)}
                        </td>
                      </tr>
                    </>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 6: PREVIOUS MONTHS REGISTER & AUDIT LOG */}
        {activeTab === 'REGISTER_REPORTS' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(460px, 1fr))', gap: '1rem' }}>
            <div style={{ backgroundColor: '#ffffff', borderRadius: '0.8rem', border: '1.5px solid #93c5fd', overflow: 'hidden' }}>
              <div style={{ backgroundColor: '#071b44', color: '#ffffff', padding: '0.65rem 1rem', fontWeight: 900, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>Monthly Salary Register &amp; Previous Months ({allMonths.length})</span>
                <button type="button" onClick={fetchHistoryAndAudit} style={{ backgroundColor: 'rgba(255,255,255,0.18)', color: '#ffffff', border: 'none', borderRadius: '5px', padding: '3px 9px', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                  <RefreshCw size={13} /> Refresh
                </button>
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.83rem' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#e0e7ff', color: '#0f294a' }}>
                      <th style={{ padding: '0.5rem', border: '1px solid #cbd5e1' }}>Period</th>
                      <th style={{ padding: '0.5rem', border: '1px solid #cbd5e1' }}>Staff</th>
                      <th style={{ padding: '0.5rem', border: '1px solid #cbd5e1', textAlign: 'right' }}>Total Salary (₹)</th>
                      <th style={{ padding: '0.5rem', border: '1px solid #cbd5e1' }}>Status</th>
                      <th style={{ padding: '0.5rem', border: '1px solid #cbd5e1' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {allMonths.length === 0 ? (
                      <tr><td colSpan={5} style={{ padding: '1.2rem', textAlign: 'center', color: '#64748b', fontWeight: 700 }}>No monthly registers saved yet.</td></tr>
                    ) : allMonths.map((m) => (
                      <tr key={m.id}>
                        <td style={{ padding: '0.48rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 800 }}>{m.periodLabel}</td>
                        <td style={{ padding: '0.48rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 700 }}>{m.totalEmployees}</td>
                        <td style={{ padding: '0.48rem', border: '1px solid #e2e8f0', textAlign: 'right', fontWeight: 800 }}>₹ {fmtMoney(m.totalAmount)}</td>
                        <td style={{ padding: '0.48rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 800 }}>{m.status}</td>
                        <td style={{ padding: '0.48rem', border: '1px solid #e2e8f0', textAlign: 'center' }}>
                          <button type="button" onClick={() => { setSelectedMonth(m.salaryMonth); setSelectedYear(m.salaryYear); setActiveTab('BANK_STATEMENT'); }} style={{ backgroundColor: '#1d4ed8', color: '#ffffff', border: 'none', borderRadius: '4px', padding: '3px 9px', fontWeight: 800, fontSize: '0.75rem', cursor: 'pointer' }}>
                            Open
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div style={{ backgroundColor: '#ffffff', borderRadius: '0.8rem', border: '1.5px solid #cbd5e1', overflow: 'hidden' }}>
              <div style={{ backgroundColor: '#1e293b', color: '#ffffff', padding: '0.65rem 1rem', fontWeight: 900 }}>
                CMCHIS Salary Audit Log ({auditLogs.length})
              </div>
              <div style={{ overflowX: 'auto', maxHeight: '460px', overflowY: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#f1f5f9', color: '#0f294a', position: 'sticky', top: 0 }}>
                      <th style={{ padding: '0.45rem', border: '1px solid #cbd5e1' }}>Action</th>
                      <th style={{ padding: '0.45rem', border: '1px solid #cbd5e1' }}>Period</th>
                      <th style={{ padding: '0.45rem', border: '1px solid #cbd5e1' }}>Emp</th>
                      <th style={{ padding: '0.45rem', border: '1px solid #cbd5e1', textAlign: 'left' }}>Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {auditLogs.length === 0 ? (
                      <tr><td colSpan={4} style={{ padding: '1.2rem', textAlign: 'center', color: '#64748b' }}>No audit entries yet.</td></tr>
                    ) : auditLogs.map((a) => (
                      <tr key={a.id}>
                        <td style={{ padding: '0.4rem', border: '1px solid #e2e8f0', fontWeight: 800, color: '#1d4ed8', whiteSpace: 'nowrap' }}>{a.action}</td>
                        <td style={{ padding: '0.4rem', border: '1px solid #e2e8f0', textAlign: 'center', whiteSpace: 'nowrap' }}>{a.salaryPeriod}</td>
                        <td style={{ padding: '0.4rem', border: '1px solid #e2e8f0', textAlign: 'center', fontFamily: 'monospace' }}>{a.employeeCode}</td>
                        <td style={{ padding: '0.4rem', border: '1px solid #e2e8f0' }}>{a.details}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default CmchisSalaryDashboard;

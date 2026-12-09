import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users, Edit3, TrendingUp, Landmark, BarChart3,
  Plus, Save, RotateCcw, Home, LogOut, Calendar,
  CheckCircle2, Lock, Unlock, Printer, FileSpreadsheet, FileDown,
  Copy, ShieldCheck, AlertTriangle, RefreshCw, Search, Settings, CalendarDays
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
  'Manager',
  'Account Assistant',
  'Staff Nurse',
  'Dialysis Technician',
  'Multi Purpose Worker',
  'Data Entry Operator',
  'Lab Technician',
  'Pharmacist',
  'Radiographer',
  'OT Technician',
  'Hospital Worker',
  'Sanitary Worker',
  'Security Guard',
  'Medical Officer (Contract)',
  'Counsellor',
  'Other'
];

const BLOOD_GROUPS = ['', 'A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'];
const LEAVE_TYPES = [
  'Casual Leave (with Pay)',
  'Casual Leave (without Pay)',
  'Medical Leave'
];

const getDaysInMonth = (month, year) => new Date(year, month, 0).getDate();

const fmtMoney = (val) => {
  const n = Number(val) || 0;
  return n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

const fmtDateDmy = (iso) => {
  if (!iso) return '';
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(iso);
};

// Indian Numbering System converter for Cheque Amount in Words
const numberToIndianWords = (amount) => {
  const num = Math.round(Number(amount) || 0);
  if (num === 0) return 'Zero Only';
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const twoDigits = (n) => (n < 20 ? ones[n] : `${tens[Math.floor(n / 10)]}${n % 10 ? ' ' + ones[n % 10] : ''}`);
  const threeDigits = (n) => {
    const h = Math.floor(n / 100);
    const r = n % 100;
    return `${h ? ones[h] + ' Hundred' + (r ? ' ' : '') : ''}${r ? twoDigits(r) : ''}`;
  };
  let n = num;
  const parts = [];
  if (n >= 10000000) { parts.push(`${twoDigits(Math.floor(n / 10000000))} Crore`); n %= 10000000; }
  if (n >= 100000) { parts.push(`${twoDigits(Math.floor(n / 100000))} Lakh`); n %= 100000; }
  if (n >= 1000) { parts.push(`${twoDigits(Math.floor(n / 1000))} Thousand`); n %= 1000; }
  if (n > 0) parts.push(threeDigits(n));
  return `${parts.join(' ').trim()} Only`;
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

  useEffect(() => {
    if (!localStorage.getItem('cmchisSalaryToken')) {
      navigate('/cmchis-salary-login', { replace: true });
    }
  }, [navigate]);

  const now = new Date();
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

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
  const [leaves, setLeaves] = useState([]);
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
    status: 'ACTIVE',
    fatherName: '',
    motherName: '',
    address: '',
    bloodGroup: '',
    dob: '',
    dateOfJoining: '',
    maritalStatus: 'Married',
    mobileNumber: ''
  });

  // Salary Input / Partial Entry Form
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

  // NEFT & Cheque State
  const [neftBank, setNeftBank] = useState({
    chequeDate: todayIso,
    bankName: 'Indian Overseas Bank',
    branch: 'Virudhachalam',
    accountNo: '108801000002345',
    ifscCode: 'IOBA0001088'
  });
  const [neftExcludedIds, setNeftExcludedIds] = useState({});

  // Leave Entry Form
  const [leaveForm, setLeaveForm] = useState({
    employeeCode: '',
    employeeName: '',
    leaveType: 'Casual Leave (with Pay)',
    fromDate: todayIso,
    toDate: todayIso,
    noOfDays: 1,
    status: 'Approved',
    remarks: ''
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
      const [mRes, aRes, lRes] = await Promise.all([
        fetch(`${API_BASE_URL}/api/cmchis-salary/months`),
        fetch(`${API_BASE_URL}/api/cmchis-salary/audit-log`),
        fetch(`${API_BASE_URL}/api/cmchis-salary/leaves`)
      ]);
      if (mRes.ok) setAllMonths(await mRes.json());
      if (aRes.ok) setAuditLogs(await aRes.json());
      if (lRes.ok) setLeaves(await lRes.json());
    } catch {}
  };

  useEffect(() => {
    fetchEmployees();
    fetchHistoryAndAudit();
  }, []);

  useEffect(() => {
    fetchMonthData(selectedMonth, selectedYear);
    setSalForm((prev) => ({ ...prev, workingDays: String(getDaysInMonth(selectedMonth, selectedYear)) }));
    setNeftExcludedIds({});
  }, [selectedMonth, selectedYear]);

  const activePctValue = salForm.pctChoice === 'OTHER' ? (Number(salForm.otherPct) || 0) : Number(salForm.pctChoice);
  const autoCalculatedSalary = useMemo(
    () => computeSalaryClient(salForm.basicMonthlyRate, activePctValue, salForm.workingDays, totalCalendarDays, percentageMode),
    [salForm.basicMonthlyRate, activePctValue, salForm.workingDays, totalCalendarDays, percentageMode]
  );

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

  const neftSelectedRows = useMemo(
    () => monthDetails.filter((r) => !neftExcludedIds[r.id]),
    [monthDetails, neftExcludedIds]
  );
  const neftTotalAmount = useMemo(
    () => neftSelectedRows.reduce((s, r) => s + (Number(r.payableSalary) || 0), 0),
    [neftSelectedRows]
  );

  // ==================== HANDLERS ====================

  const resetEmpForm = () => {
    setEmpEditId(null);
    setEmpForm({
      employeeCode: '', employeeName: '', designation: 'Staff Nurse', aadhaarLast4: '',
      bankAccountNo: '', ifscCode: '', bankName: '', basicMonthlyRate: '', salaryPercentage: '100',
      status: 'ACTIVE', fatherName: '', motherName: '', address: '', bloodGroup: '',
      dob: '', dateOfJoining: '', maritalStatus: 'Married', mobileNumber: ''
    });
  };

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
      if (!res.ok) return showToast('error', data.error || 'Failed to save employee.');
      showToast('success', empEditId ? 'Employee updated in Master.' : 'New employee added to Master.');
      resetEmpForm();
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
    if (monthStatus === 'LOCKED') return showToast('error', 'This month is LOCKED. Use Authorised Reopen in Verification tab.');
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
      if (!res.ok) return showToast('error', data.error || 'Failed to save salary entry.');
      showToast('success', `Saved Salary for ${salForm.employeeName} — Rs. ${fmtMoney(data.entry?.payableSalary)}`);
      fetchMonthData(selectedMonth, selectedYear);
      fetchEmployees();
      fetchHistoryAndAudit();
    } catch {
      showToast('error', 'Error saving salary entry.');
    }
  };

  const handleResetSalForm = () => {
    setSalForm({
      entryId: null, employeeCode: '', employeeName: '', aadhaarNo: '', designation: 'Staff Nurse',
      bankAccountNo: '', ifscCode: '', bankName: '', basicMonthlyRate: '',
      pctChoice: '100', otherPct: '', workingDays: String(totalCalendarDays)
    });
  };

  const handleGenerateMonth = async (copyFromPrevious = false) => {
    if (monthStatus === 'LOCKED') return showToast('error', 'Month is LOCKED.');
    try {
      const res = await fetch(`${API_BASE_URL}/api/cmchis-salary/month/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ month: selectedMonth, year: selectedYear, copyFromPrevious })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return showToast('error', data.error || 'Generation failed.');
      showToast('success', `Generated ${data.inserted || 0} employee salary records for ${currentMonthLabel}.`);
      fetchMonthData(selectedMonth, selectedYear);
      fetchHistoryAndAudit();
    } catch {
      showToast('error', 'Error generating monthly salary.');
    }
  };

  const handleDeleteSalaryRow = async (row) => {
    if (monthStatus === 'LOCKED') return showToast('error', 'Month is LOCKED.');
    if (!window.confirm(`Remove ${row.employeeName} from ${currentMonthLabel} salary?`)) return;
    await fetch(`${API_BASE_URL}/api/cmchis-salary/month/entry/${row.id}`, { method: 'DELETE' });
    showToast('success', 'Entry removed.');
    fetchMonthData(selectedMonth, selectedYear);
    fetchHistoryAndAudit();
  };

  const handleWorkflowAction = async (action) => {
    if (action === 'REOPEN' && !reopenReasonInput.trim()) {
      return showToast('error', 'Please enter an official reason to reopen a locked salary month.');
    }
    try {
      const res = await fetch(`${API_BASE_URL}/api/cmchis-salary/month/workflow`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          month: selectedMonth, year: selectedYear, action,
          preparedBy: approval.preparedBy, verifiedBy: approval.verifiedBy,
          approvedBy: approval.approvedBy, reopenReason: reopenReasonInput.trim()
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return showToast('error', data.error || 'Workflow update failed.');
      showToast('success', `Salary Month status updated to: ${data.status}`);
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

  // Leave Handlers
  const computeLeaveDays = (from, to) => {
    if (!from || !to) return 1;
    const d1 = new Date(from);
    const d2 = new Date(to);
    const diff = Math.round((d2 - d1) / (1000 * 60 * 60 * 24)) + 1;
    return diff > 0 ? diff : 1;
  };

  const handleSaveLeave = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch(`${API_BASE_URL}/api/cmchis-salary/leaves`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(leaveForm)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return showToast('error', data.error || 'Failed to save leave entry.');
      showToast('success', `Leave saved for ${leaveForm.employeeName} (${leaveForm.noOfDays} days).`);
      setLeaveForm({ employeeCode: '', employeeName: '', leaveType: 'Casual Leave (with Pay)', fromDate: todayIso, toDate: todayIso, noOfDays: 1, status: 'Approved', remarks: '' });
      fetchHistoryAndAudit();
    } catch {
      showToast('error', 'Error saving leave.');
    }
  };

  const handleDeleteLeave = async (id) => {
    if (!window.confirm('Delete this leave record?')) return;
    await fetch(`${API_BASE_URL}/api/cmchis-salary/leaves/${id}`, { method: 'DELETE' });
    showToast('success', 'Leave record deleted.');
    fetchHistoryAndAudit();
  };

  // ==================== EXPORTS & PRINT ====================

  const handleExportBankExcel = (rowsToUse = monthDetails) => {
    if (rowsToUse.length === 0) return showToast('error', 'No salary records to export.');
    const totalAmt = rowsToUse.reduce((s, r) => s + (Number(r.payableSalary) || 0), 0);
    const rows = rowsToUse.map((r, i) => ({
      'Sl.No': i + 1,
      'Beneficiary Name': r.employeeName,
      'IFSC Code': r.ifscCode || '',
      'Bank Account Number': String(r.bankAccountNo || ''),
      'Amount (Rs.)': Number(r.payableSalary) || 0
    }));
    rows.push({ 'Sl.No': '', 'Beneficiary Name': 'TOTAL', 'IFSC Code': '', 'Bank Account Number': `Employees: ${rowsToUse.length}`, 'Amount (Rs.)': totalAmt });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Bank_NEFT_Statement');
    XLSX.writeFile(wb, `GHVDM_CMCHIS_Bank_Statement_${currentMonthLabel}.xlsx`);
  };

  const handleExportBankPDF = (rowsToUse = monthDetails) => {
    if (rowsToUse.length === 0) return showToast('error', 'No salary records to export.');
    const totalAmt = rowsToUse.reduce((s, r) => s + (Number(r.payableSalary) || 0), 0);
    const doc = new jsPDF('l', 'mm', 'a4');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text('GOVERNMENT HOSPITAL, VIRUDHACHALAM', 148.5, 12, { align: 'center' });
    doc.setFontSize(10);
    doc.text('CUDDALORE DISTRICT', 148.5, 17, { align: 'center' });
    doc.setFontSize(12);
    doc.text(`CMCHIS CONTRACT STAFF SALARY - BANK / NEFT STATEMENT (${currentMonthLabel})`, 148.5, 23, { align: 'center' });
    autoTable(doc, {
      startY: 27,
      showHead: 'everyPage',
      head: [['Sl.No', 'Beneficiary Name', 'IFSC Code', 'Bank Account Number', 'Credit Amount (Rs.)']],
      body: [
        ...rowsToUse.map((r, i) => [i + 1, r.employeeName, r.ifscCode || '', String(r.bankAccountNo || ''), fmtMoney(r.payableSalary)]),
        ['', 'TOTAL', '', `Total Employees: ${rowsToUse.length}`, fmtMoney(totalAmt)]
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

  const handlePrintNeftChallan = () => {
    if (neftSelectedRows.length === 0) return showToast('error', 'Select at least one employee for NEFT Challan.');
    const rowsHtml = neftSelectedRows.map((r, i) => `
      <tr>
        <td style="text-align:center;font-weight:700;">${i + 1}</td>
        <td style="font-weight:700;">${r.employeeName || ''}</td>
        <td style="font-family:monospace;font-weight:700;text-align:center;">${r.ifscCode || ''}</td>
        <td style="font-family:monospace;font-weight:700;text-align:center;">${r.bankAccountNo || ''}</td>
        <td style="text-align:right;font-weight:800;">₹ ${fmtMoney(r.payableSalary)}</td>
      </tr>
    `).join('');
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"/><title>NEFT Challan - ${currentMonthLabel}</title>
      <style>
        @page { size: A4 landscape; margin: 10mm; }
        body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 0; }
        h1, h2, h3 { margin: 2px 0; text-align: center; }
        .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 24px; margin: 10px 0; padding: 8px 12px; border: 1.5px solid #334155; background: #f8fafc; font-size: 10.5pt; }
        table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 10.5pt; }
        thead { display: table-header-group; }
        th { background: #071b44; color: #fff; padding: 7px 8px; border: 1px solid #334155; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        td { padding: 6px 8px; border: 1px solid #64748b; }
        tr { break-inside: avoid; }
        .tot-row td { background: #fce7f3; color: #831843; font-weight: 900; font-size: 11.5pt; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        .sigs { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; margin-top: 34px; text-align: center; font-weight: 800; font-size: 10pt; }
      </style></head><body>
      <h1>GOVERNMENT HOSPITAL, VIRUDHACHALAM</h1>
      <h3>CUDDALORE DISTRICT</h3>
      <h2 style="margin-top:4px;background:#fef08a;padding:4px 10px;display:inline-block;border:1px solid #ca8a04;">CMCHIS CONTRACT STAFF SALARY — NEFT / RTGS CHALLAN</h2>
      <div class="meta">
        <div><strong>Paying Bank :</strong> ${neftBank.bankName}, ${neftBank.branch}</div>
        <div><strong>IFSC Code :</strong> ${neftBank.ifscCode}</div>
        <div><strong>Bank A/C No. :</strong> ${neftBank.accountNo}</div>
        <div><strong>Salary Month :</strong> ${currentMonthLabel} &nbsp;|&nbsp; <strong>Value Date :</strong> ${fmtDateDmy(neftBank.chequeDate)}</div>
      </div>
      <table>
        <thead><tr>
          <th style="width:55px;">Sl.No.</th><th>Beneficiary Name</th><th>IFSC Code</th><th>Bank Account No.</th><th style="width:160px;">Amount (₹)</th>
        </tr></thead>
        <tbody>
          ${rowsHtml}
          <tr class="tot-row">
            <td colspan="2">Total Employees : ${neftSelectedRows.length}</td>
            <td colspan="2" style="text-align:right;">Total Amount :</td>
            <td style="text-align:right;">₹ ${fmtMoney(neftTotalAmount)}</td>
          </tr>
        </tbody>
      </table>
      <div style="margin-top:8px;font-weight:800;font-size:10.5pt;">Rupees in Words: ${numberToIndianWords(neftTotalAmount)}</div>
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

  const handlePrintCheque = () => {
    if (neftTotalAmount <= 0) return showToast('error', 'No payable amount for Cheque print.');
    const dmyDigits = fmtDateDmy(neftBank.chequeDate).replace(/\D/g, '').padEnd(8, ' ').split('');
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"/><title>Cheque Print (Yourself) - ${currentMonthLabel}</title>
      <style>
        @page { size: A4 landscape; margin: 12mm; }
        body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; display: flex; justify-content: center; padding-top: 24px; }
        .cheque { width: 205mm; height: 92mm; border: 2px solid #1e3a8a; border-radius: 8px; padding: 14px 20px; box-sizing: border-box; background: linear-gradient(135deg, #f8fafc 0%, #eff6ff 100%); position: relative; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        .top { display: flex; justify-content: space-between; align-items: flex-start; }
        .bank-title { font-size: 16pt; font-weight: 900; color: #1e3a8a; }
        .bank-sub { font-size: 9.5pt; color: #334155; font-weight: 700; }
        .date-row { display: flex; align-items: center; gap: 3px; }
        .dbox { width: 22px; height: 26px; border: 1.5px solid #1e3a8a; text-align: center; line-height: 26px; font-weight: 900; font-size: 12pt; background: #fff; }
        .pay-line { margin-top: 18px; font-size: 12pt; border-bottom: 1.5px solid #64748b; padding-bottom: 4px; display: flex; justify-content: space-between; }
        .words-row { margin-top: 14px; display: flex; justify-content: space-between; align-items: center; gap: 14px; }
        .words { flex: 1; font-size: 11.5pt; font-weight: 800; border-bottom: 1.5px solid #64748b; padding-bottom: 4px; }
        .amt-box { border: 2px solid #0f172a; padding: 6px 14px; font-size: 14pt; font-weight: 900; background: #fff; min-width: 150px; text-align: right; }
        .footer { position: absolute; bottom: 14px; left: 20px; right: 20px; display: flex; justify-content: space-between; align-items: flex-end; }
        .micr { font-family: monospace; font-size: 11pt; letter-spacing: 2px; font-weight: 800; color: #334155; }
      </style></head><body>
      <div class="cheque">
        <div class="top">
          <div>
            <div class="bank-title">${neftBank.bankName}</div>
            <div class="bank-sub">${neftBank.branch} Branch &nbsp;|&nbsp; IFSC: ${neftBank.ifscCode}</div>
          </div>
          <div class="date-row">
            <span style="font-weight:800;font-size:10pt;margin-right:4px;">Date:</span>
            ${dmyDigits.map((ch) => `<div class="dbox">${ch}</div>`).join('')}
          </div>
        </div>
        <div class="pay-line">
          <span><strong>Pay :</strong> &nbsp;&nbsp; <strong style="font-size:13pt;">Yourself</strong></span>
          <span style="font-size:9.5pt;color:#475569;">Or Bearer</span>
        </div>
        <div class="words-row">
          <div class="words"><strong>Rupees :</strong> &nbsp; ${numberToIndianWords(neftTotalAmount)}</div>
          <div class="amt-box">₹ ${fmtMoney(neftTotalAmount)}</div>
        </div>
        <div class="footer">
          <div class="micr">A/C No.: ${neftBank.accountNo}</div>
          <div style="text-align:center;font-weight:800;font-size:9.5pt;">For Government Hospital, Virudhachalam<br/><br/>Authorised Signatory</div>
        </div>
      </div>
      <script>window.onload = function(){ setTimeout(function(){ window.print(); }, 200); };</script>
      </body></html>`;
    const win = window.open('', '_blank', 'width=1020,height=620');
    if (win) { win.document.open(); win.document.write(html); win.document.close(); }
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
        tr { break-inside: avoid; }
        .tot-row td { background: #fef9c3; font-weight: 900; font-size: 11.5pt; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        .sigs { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; margin-top: 38px; text-align: center; font-weight: 800; font-size: 10pt; }
      </style></head><body>
      <h1>GOVERNMENT HOSPITAL, VIRUDHACHALAM</h1>
      <h3>CUDDALORE DISTRICT</h3>
      <h2 style="margin-top:6px;text-decoration:underline;">CMCHIS CONTRACT STAFF SALARY STATEMENT — BANK PAYMENT LIST</h2>
      <div style="text-align:center;font-weight:800;margin-top:4px;">Salary Month: ${currentMonthLabel} &nbsp;|&nbsp; Total Employees: ${monthDetails.length} &nbsp;|&nbsp; Total Salary Amount: ₹ ${fmtMoney(totals.totalCurr)}</div>
      <table>
        <thead><tr>
          <th style="width:55px;">Sl.No</th><th>Employee Name</th><th>Bank Account No.</th><th>IFSC Code</th><th style="width:160px;">Credit Amount (₹)</th>
        </tr></thead>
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
        h1, h2 { margin: 2px 0; text-align: center; }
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

  const buildSingleSalarySlipHtml = (r, idx) => {
    const mObj = MONTHS.find((x) => x.num === selectedMonth);
    const shortMonth = `${mObj ? mObj.name : selectedMonth}-${String(selectedYear).slice(-2)}`;
    const fyStart = selectedMonth >= 4 ? selectedYear : selectedYear - 1;
    const fyEnd = String(fyStart + 1).slice(-2);
    const slipNo = `CMCHIS/${fyStart}-${fyEnd}/${String(idx + 1).padStart(3, '0')}`;
    const oldPay = Number(r.basicMonthlyRate) || 0;
    const totalPay = Number(r.totalRate) || oldPay;
    const incrementPay = Math.max(0, Math.round((totalPay - oldPay) * 100) / 100);
    const netPay = Number(r.payableSalary) || 0;
    const logoUrl = tnLogo;

    return `
      <div class="slip-card">
        <div class="slip-hdr">
          <div class="logo-col">
            <img src="${logoUrl}" alt="TN Logo" class="tn-logo" />
          </div>
          <div class="title-col">
            <div class="hosp-title">GOVERNMENT HOSPITAL, VRIDHACHALAM</div>
            <div class="dist-title">CUDDALORE DISTRICT</div>
            <div class="scheme-pill">CHIEF MINISTER'S COMPREHENSIVE HEALTH INSURANCE SCHEME (CMCHIS)</div>
            <div class="sub-pill">TEMPORARY / CONTRACT STAFF – SALARY SLIP</div>
          </div>
          <div class="cmchis-col">
            <svg width="68" height="58" viewBox="0 0 80 68" xmlns="http://www.w3.org/2000/svg">
              <path d="M10 30 C10 12, 70 12, 70 30 Z" fill="#15803d"/>
              <line x1="40" y1="6" x2="40" y2="14" stroke="#15803d" stroke-width="3" stroke-linecap="round"/>
              <circle cx="28" cy="36" r="5" fill="#16a34a"/>
              <path d="M20 52 C20 44, 36 44, 36 52 Z" fill="#16a34a"/>
              <circle cx="42" cy="33" r="6" fill="#0f3b7a"/>
              <path d="M33 52 C33 42, 51 42, 51 52 Z" fill="#0f3b7a"/>
              <path d="M56 38 C52 34, 46 39, 50 45 L56 52 L62 45 C66 39, 60 34, 56 38 Z" fill="#dc2626"/>
              <rect x="54.8" y="40.5" width="2.4" height="7" fill="#fff"/>
              <rect x="52.5" y="42.8" width="7" height="2.4" fill="#fff"/>
            </svg>
            <div class="cmchis-txt">CMCHIS</div>
          </div>
        </div>

        <div class="divider-blue"></div>

        <div class="meta-bar">
          <div><span class="meta-lbl">PAY BILL MONTH</span> : <span class="meta-red">${shortMonth}</span></div>
          <div><span class="meta-lbl">SALARY SLIP NO.</span> : <span class="meta-red">${slipNo}</span></div>
        </div>

        <div class="emp-grid">
          <div class="emp-left">
            <div><span class="ek">Employee Name</span><span>:</span><span class="ev-blue">${r.employeeName || ''}</span></div>
            <div><span class="ek">Designation</span><span>:</span><span class="ev-dark">${r.designation || ''}</span></div>
            <div><span class="ek">Bank Account No.</span><span>:</span><span class="ev-blue">${r.bankAccountNo || ''}</span></div>
            <div><span class="ek">IFSC Code</span><span>:</span><span class="ev-blue">${r.ifscCode || ''}</span></div>
          </div>
          <div class="emp-right">
            <div><span class="ek2">No. of Working Days</span><span>:</span><span class="ev-blue">${r.workingDays}</span></div>
            <div><span class="ek2">Total Days in Month</span><span>:</span><span class="ev-blue">${r.totalCalendarDays}</span></div>
          </div>
        </div>

        <table class="pay-table">
          <thead>
            <tr>
              <th style="text-align:center;">Particulars</th>
              <th style="width:230px;text-align:center;">Amount (₹)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Old Pay</td>
              <td class="amt">${fmtMoney(oldPay)}</td>
            </tr>
            <tr>
              <td>Increment / Additional Pay</td>
              <td class="amt">${fmtMoney(incrementPay)}</td>
            </tr>
            <tr>
              <td>Total Pay</td>
              <td class="amt">${fmtMoney(totalPay)}</td>
            </tr>
            <tr class="net-row">
              <td>Claimed Amount / Net Pay</td>
              <td class="amt net-amt">${fmtMoney(netPay)}</td>
            </tr>
          </tbody>
        </table>

        <div class="words-bar">
          <strong>Rupees in words :</strong> &nbsp; <em>Rupees ${numberToIndianWords(netPay)}.</em>
        </div>

        <div class="sig-row">
          <div class="sig-box"><div class="sig-line"></div><div>Prepared by</div></div>
          <div class="sig-box"><div class="sig-line"></div><div>Verified by</div></div>
          <div class="sig-box"><div class="sig-line"></div><div>Chief Civil Surgeon &amp;<br/>Medical Officer</div></div>
          <div class="sig-box"><div class="sig-line"></div><div>Employee Signature</div></div>
        </div>
      </div>
    `;
  };

  const openSalarySlipPrintWindow = (rowsWithIdx) => {
    if (!rowsWithIdx || rowsWithIdx.length === 0) return showToast('error', 'No salary records available for Salary Slip.');
    const cardsHtml = rowsWithIdx.map(({ row, idx }) => buildSingleSalarySlipHtml(row, idx)).join('');
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"/><title>CMCHIS Salary Slip - ${currentMonthLabel}</title>
      <style>
        @page { size: A4 portrait; margin: 10mm; }
        * { box-sizing: border-box; }
        body { margin: 0; padding: 12px; font-family: 'Segoe UI', Arial, Helvetica, sans-serif; color: #0f172a; background: #ffffff; }
        .slip-card { width: 100%; max-width: 820px; margin: 0 auto 18px; border: 2.5px solid #0a2472; border-radius: 10px; padding: 14px 18px 16px; background: #ffffff; break-inside: avoid; page-break-inside: avoid; }
        .slip-hdr { display: grid; grid-template-columns: 82px 1fr 82px; align-items: center; gap: 10px; }
        .tn-logo { width: 74px; height: 74px; object-fit: contain; }
        .title-col { text-align: center; }
        .hosp-title { font-size: 16pt; font-weight: 900; color: #071b44; letter-spacing: 0.3px; }
        .dist-title { font-size: 11.5pt; font-weight: 900; color: #071b44; margin-bottom: 4px; }
        .scheme-pill { display: inline-block; background: #0b3b75; color: #ffffff; padding: 3px 14px; border-radius: 999px; font-size: 8.8pt; font-weight: 900; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        .sub-pill { display: inline-block; margin-top: 4px; background: #99dbf5; color: #071b44; padding: 3px 22px; border-radius: 8px; font-size: 10pt; font-weight: 900; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        .cmchis-col { text-align: center; }
        .cmchis-txt { font-size: 10pt; font-weight: 900; color: #071b44; margin-top: -4px; }
        .divider-blue { height: 2.5px; background: #0284c7; margin: 8px 0 10px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        .meta-bar { display: flex; justify-content: space-between; font-size: 10.5pt; font-weight: 900; margin-bottom: 8px; }
        .meta-lbl { color: #0f172a; }
        .meta-red { color: #b91c1c; }
        .emp-grid { display: grid; grid-template-columns: 1.35fr 1fr; gap: 12px; margin-bottom: 10px; font-size: 10pt; }
        .emp-left > div { display: grid; grid-template-columns: 140px 14px 1fr; padding: 2px 0; font-weight: 800; }
        .emp-right { border-left: 1.5px solid #64748b; padding-left: 14px; display: flex; flex-direction: column; justify-content: center; gap: 4px; }
        .emp-right > div { display: grid; grid-template-columns: 155px 14px 1fr; font-weight: 800; }
        .ev-blue { color: #0f2d7a; font-weight: 900; }
        .ev-dark { color: #0f172a; font-weight: 900; }
        .pay-table { width: 100%; border-collapse: collapse; margin-top: 6px; font-size: 10.5pt; }
        .pay-table th { background: #0b3b75; color: #ffffff; padding: 6px 10px; border: 1.5px solid #0f172a; font-weight: 900; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        .pay-table td { padding: 6px 14px; border: 1.5px solid #0f172a; font-weight: 800; }
        .pay-table td.amt { text-align: right; font-weight: 900; }
        .pay-table tr.net-row td { background: #bce3f7; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        .pay-table td.net-amt { color: #071b44; font-size: 12pt; }
        .words-bar { margin-top: 10px; background: #d6eef9; border-radius: 7px; padding: 7px 14px; font-size: 10pt; color: #071b44; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        .words-bar em { font-weight: 900; color: #0f2d7a; }
        .sig-row { display: grid; grid-template-columns: repeat(4, 1fr); margin-top: 32px; text-align: center; font-size: 9.2pt; font-weight: 800; }
        .sig-box { padding: 0 10px; border-right: 1.5px solid #475569; }
        .sig-box:last-child { border-right: none; }
        .sig-line { border-top: 1.5px solid #0f172a; margin-bottom: 5px; }
        @media print { body { padding: 0; } }
      </style></head><body>
      ${cardsHtml}
      <script>window.onload = function(){ setTimeout(function(){ window.print(); }, 220); };</script>
      </body></html>`;
    const win = window.open('', '_blank', 'width=940,height=740');
    if (win) { win.document.open(); win.document.write(html); win.document.close(); }
  };

  const handlePrintSalarySlip = (row, idx) => openSalarySlipPrintWindow([{ row, idx }]);
  const handlePrintAllSalarySlips = () => openSalarySlipPrintWindow(monthDetails.map((row, idx) => ({ row, idx })));

  const handleLogout = () => {
    localStorage.removeItem('cmchisSalaryToken');
    localStorage.removeItem('cmchisSalaryEmail');
    localStorage.removeItem('cmchisSalaryName');
    navigate('/cmchis-salary-login', { replace: true });
  };

  const inputStyle = {
    width: '100%',
    padding: '0.46rem 0.68rem',
    borderRadius: '0.45rem',
    border: '1.5px solid #94a3b8',
    fontSize: '0.86rem',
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

  const chequeDateDigits = fmtDateDmy(neftBank.chequeDate).replace(/\D/g, '').padEnd(8, ' ').split('');

  return (
    <div style={{ minHeight: '100vh', backgroundColor: '#eef2f7', fontFamily: "'Segoe UI', Roboto, Arial, sans-serif", color: '#0f172a', display: 'flex', flexDirection: 'column' }}>
      {toast.text && (
        <div style={{ position: 'fixed', top: '16px', right: '20px', zIndex: 99999, backgroundColor: toast.type === 'error' ? '#dc2626' : '#15803d', color: '#ffffff', padding: '0.7rem 1.2rem', borderRadius: '0.55rem', fontWeight: 800, fontSize: '0.88rem', boxShadow: '0 10px 25px rgba(0,0,0,0.3)' }}>
          {toast.text}
        </div>
      )}

      {/* TOP HOSPITAL HEADER (100% English Only) */}
      <header style={{ background: 'linear-gradient(90deg, #071b44 0%, #0f3b7a 55%, #1d4ed8 100%)', color: '#ffffff', padding: '0.55rem 1.25rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem', boxShadow: '0 4px 12px rgba(0,0,0,0.22)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <img src={tnLogo} alt="TN Logo" style={{ width: '46px', height: '46px', borderRadius: '50%', border: '2px solid #facc15', backgroundColor: '#ffffff', padding: '2px' }} />
          <div>
            <div style={{ fontWeight: 900, fontSize: '1.02rem', lineHeight: 1.2 }}>Government Hospital, Virudhachalam</div>
            <div style={{ fontSize: '0.78rem', color: '#bfdbfe', fontWeight: 700 }}>Cuddalore District</div>
          </div>
        </div>

        <div style={{ backgroundColor: 'rgba(255,255,255,0.12)', border: '1.5px solid rgba(250,204,21,0.65)', borderRadius: '0.6rem', padding: '0.35rem 1.1rem', textAlign: 'center' }}>
          <div style={{ fontWeight: 900, fontSize: '0.98rem', color: '#facc15' }}>CMCHIS Staff Salary Management</div>
          <div style={{ fontSize: '0.72rem', color: '#e0f2fe', fontWeight: 700 }}>Contract Staff Payroll, NEFT, Cheque &amp; Leave System</div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', backgroundColor: 'rgba(255,255,255,0.15)', padding: '0.3rem 0.55rem', borderRadius: '0.5rem' }}>
            <Calendar size={16} color="#facc15" />
            <span style={{ fontSize: '0.75rem', fontWeight: 800, color: '#e0f2fe' }}>Salary Month:</span>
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

      {/* TOP NAVIGATION TABS (100% English Only) */}
      <nav style={{ backgroundColor: '#ffffff', borderBottom: '2px solid #cbd5e1', padding: '0.5rem 1.25rem', display: 'flex', gap: '0.45rem', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
          {[
            { key: 'EMPLOYEES', label: 'Employee Master', icon: Users },
            { key: 'LEAVE_ENTRY', label: 'Leave Entry', icon: CalendarDays },
            { key: 'SALARY_INPUT', label: 'Salary Input', icon: Edit3 },
            { key: 'ANNEXURE', label: 'Annexure-I', icon: TrendingUp },
            { key: 'VERIFICATION', label: 'Verification & Lock', icon: ShieldCheck },
            { key: 'NEFT_CHEQUE', label: 'NEFT & Cheque', icon: Landmark },
            { key: 'BANK_STATEMENT', label: 'Bank Statement', icon: Printer },
            { key: 'REGISTER_REPORTS', label: 'Monthly Register & Reports', icon: BarChart3 }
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
                  gap: '6px',
                  padding: '0.46rem 0.85rem',
                  borderRadius: '0.5rem',
                  border: active ? '2px solid #1d4ed8' : '1.5px solid #cbd5e1',
                  background: active ? 'linear-gradient(180deg, #2563eb 0%, #1d4ed8 100%)' : '#f8fafc',
                  color: active ? '#ffffff' : '#0f294a',
                  cursor: 'pointer',
                  fontSize: '0.82rem',
                  fontWeight: 800
                }}
              >
                <Icon size={16} />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        <span style={{ padding: '0.28rem 0.75rem', borderRadius: '999px', backgroundColor: statusBadgeColor.bg, color: statusBadgeColor.color, border: `1.5px solid ${statusBadgeColor.border}`, fontWeight: 900, fontSize: '0.78rem' }}>
          {currentMonthLabel} ({totalCalendarDays} Days) • {monthStatus}
        </span>
      </nav>

      {/* MAIN CONTENT */}
      <main style={{ flex: 1, padding: '1rem 1.25rem', maxWidth: '1580px', width: '100%', margin: '0 auto', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: '1rem' }}>

        {/* TAB 1: EMPLOYEE MASTER (With Full Profile Fields) */}
        {activeTab === 'EMPLOYEES' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <form onSubmit={handleSaveEmployee} style={{ backgroundColor: '#ffffff', borderRadius: '0.8rem', border: '2px solid #93c5fd', overflow: 'hidden' }}>
              <div style={{ background: 'linear-gradient(90deg, #0f3b7a 0%, #1d4ed8 100%)', color: '#ffffff', padding: '0.6rem 1.1rem', fontWeight: 900, fontSize: '0.96rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>Employee Profile &amp; Permanent Master ({employees.length})</span>
                {empEditId && (
                  <button type="button" onClick={resetEmpForm} style={{ backgroundColor: '#ffffff', color: '#dc2626', border: 'none', borderRadius: '5px', padding: '3px 10px', fontWeight: 800, fontSize: '0.78rem', cursor: 'pointer' }}>
                    Cancel Edit
                  </button>
                )}
              </div>
              <div style={{ padding: '1rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.7rem' }}>
                <div>
                  <label style={{ fontSize: '0.76rem', fontWeight: 800, color: '#0f294a' }}>Aadhaar Last 4 Digits</label>
                  <input type="text" maxLength={4} value={empForm.aadhaarLast4} onChange={(e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 4); setEmpForm((p) => ({ ...p, aadhaarLast4: v, employeeCode: p.employeeCode || v })); }} placeholder="e.g. 1098" style={inputStyle} />
                </div>
                <div>
                  <label style={{ fontSize: '0.76rem', fontWeight: 800, color: '#0f294a' }}>Employee Code (Unique) *</label>
                  <input type="text" required value={empForm.employeeCode} onChange={(e) => setEmpForm((p) => ({ ...p, employeeCode: e.target.value.toUpperCase() }))} placeholder="e.g. EMP0108" style={inputStyle} />
                </div>
                <div>
                  <label style={{ fontSize: '0.76rem', fontWeight: 800, color: '#0f294a' }}>Employee Name *</label>
                  <input type="text" required value={empForm.employeeName} onChange={(e) => setEmpForm((p) => ({ ...p, employeeName: e.target.value }))} placeholder="Full Name" style={inputStyle} />
                </div>
                <div>
                  <label style={{ fontSize: '0.76rem', fontWeight: 800, color: '#0f294a' }}>Designation *</label>
                  <select value={empForm.designation} onChange={(e) => setEmpForm((p) => ({ ...p, designation: e.target.value }))} style={inputStyle}>
                    {DESIGNATIONS.map((d) => <option key={d} value={d}>{d}</option>)}
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: '0.76rem', fontWeight: 800, color: '#0f294a' }}>Father's Name</label>
                  <input type="text" value={empForm.fatherName} onChange={(e) => setEmpForm((p) => ({ ...p, fatherName: e.target.value }))} placeholder="Father's Name" style={inputStyle} />
                </div>
                <div>
                  <label style={{ fontSize: '0.76rem', fontWeight: 800, color: '#0f294a' }}>Mother's Name</label>
                  <input type="text" value={empForm.motherName} onChange={(e) => setEmpForm((p) => ({ ...p, motherName: e.target.value }))} placeholder="Mother's Name" style={inputStyle} />
                </div>
                <div>
                  <label style={{ fontSize: '0.76rem', fontWeight: 800, color: '#0f294a' }}>Blood Group</label>
                  <select value={empForm.bloodGroup} onChange={(e) => setEmpForm((p) => ({ ...p, bloodGroup: e.target.value }))} style={inputStyle}>
                    {BLOOD_GROUPS.map((b) => <option key={b} value={b}>{b || 'Select'}</option>)}
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: '0.76rem', fontWeight: 800, color: '#0f294a' }}>Date of Birth</label>
                  <input type="date" value={empForm.dob} onChange={(e) => setEmpForm((p) => ({ ...p, dob: e.target.value }))} style={inputStyle} />
                </div>
                <div>
                  <label style={{ fontSize: '0.76rem', fontWeight: 800, color: '#0f294a' }}>Date of Joining</label>
                  <input type="date" value={empForm.dateOfJoining} onChange={(e) => setEmpForm((p) => ({ ...p, dateOfJoining: e.target.value }))} style={inputStyle} />
                </div>
                <div>
                  <label style={{ fontSize: '0.76rem', fontWeight: 800, color: '#0f294a' }}>Marital Status</label>
                  <select value={empForm.maritalStatus} onChange={(e) => setEmpForm((p) => ({ ...p, maritalStatus: e.target.value }))} style={inputStyle}>
                    <option value="Married">Married</option>
                    <option value="Unmarried">Unmarried</option>
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: '0.76rem', fontWeight: 800, color: '#0f294a' }}>Mobile Number</label>
                  <input type="text" value={empForm.mobileNumber} onChange={(e) => setEmpForm((p) => ({ ...p, mobileNumber: e.target.value }))} placeholder="10-digit Mobile" style={inputStyle} />
                </div>
                <div>
                  <label style={{ fontSize: '0.76rem', fontWeight: 800, color: '#0f294a' }}>Address</label>
                  <input type="text" value={empForm.address} onChange={(e) => setEmpForm((p) => ({ ...p, address: e.target.value }))} placeholder="Full Address" style={inputStyle} />
                </div>
                <div>
                  <label style={{ fontSize: '0.76rem', fontWeight: 800, color: '#0f294a' }}>Bank Account Number *</label>
                  <input type="text" required value={empForm.bankAccountNo} onChange={(e) => setEmpForm((p) => ({ ...p, bankAccountNo: e.target.value }))} placeholder="Bank A/C No." style={inputStyle} />
                </div>
                <div>
                  <label style={{ fontSize: '0.76rem', fontWeight: 800, color: '#0f294a' }}>IFSC Code *</label>
                  <input type="text" required value={empForm.ifscCode} onChange={(e) => setEmpForm((p) => ({ ...p, ifscCode: e.target.value.toUpperCase() }))} placeholder="e.g. IOBA0001088" style={inputStyle} />
                </div>
                <div>
                  <label style={{ fontSize: '0.76rem', fontWeight: 800, color: '#0f294a' }}>Bank Name</label>
                  <input type="text" value={empForm.bankName} onChange={(e) => setEmpForm((p) => ({ ...p, bankName: e.target.value }))} placeholder="e.g. Indian Overseas Bank" style={inputStyle} />
                </div>
                <div>
                  <label style={{ fontSize: '0.76rem', fontWeight: 800, color: '#0f294a' }}>Basic Monthly Rate (₹) *</label>
                  <input type="number" step="0.01" required value={empForm.basicMonthlyRate} onChange={(e) => setEmpForm((p) => ({ ...p, basicMonthlyRate: e.target.value }))} placeholder="e.g. 18900" style={inputStyle} />
                </div>
                <div>
                  <label style={{ fontSize: '0.76rem', fontWeight: 800, color: '#0f294a' }}>Salary Percentage (%) *</label>
                  <input type="number" step="0.01" required value={empForm.salaryPercentage} onChange={(e) => setEmpForm((p) => ({ ...p, salaryPercentage: e.target.value }))} placeholder="100 or 15" style={inputStyle} />
                </div>
                <div>
                  <label style={{ fontSize: '0.76rem', fontWeight: 800, color: '#0f294a' }}>Employee Status</label>
                  <select value={empForm.status} onChange={(e) => setEmpForm((p) => ({ ...p, status: e.target.value }))} style={inputStyle}>
                    <option value="ACTIVE">Active</option>
                    <option value="INACTIVE">Inactive</option>
                  </select>
                </div>
                <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                  <button type="submit" style={{ width: '100%', padding: '0.52rem 1rem', borderRadius: '0.45rem', border: 'none', backgroundColor: '#16a34a', color: '#ffffff', fontWeight: 900, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
                    <Save size={16} /> {empEditId ? 'Update Employee' : 'Save Employee'}
                  </button>
                </div>
              </div>
            </form>

            <div style={{ backgroundColor: '#ffffff', borderRadius: '0.8rem', border: '1.5px solid #cbd5e1', overflow: 'hidden' }}>
              <div style={{ padding: '0.6rem 1rem', backgroundColor: '#f8fafc', borderBottom: '1px solid #cbd5e1', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                <span style={{ fontWeight: 900, color: '#0f294a' }}>Registered CMCHIS Employees ({filteredEmployees.length})</span>
                <div style={{ position: 'relative', width: '280px' }}>
                  <Search size={15} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: '#64748b' }} />
                  <input type="text" value={empSearch} onChange={(e) => setEmpSearch(e.target.value)} placeholder="Search Code / Name / Bank..." style={{ ...inputStyle, paddingLeft: '2rem' }} />
                </div>
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#071b44', color: '#ffffff' }}>
                      <th style={{ padding: '0.52rem', border: '1px solid #334155' }}>Sl.No</th>
                      <th style={{ padding: '0.52rem', border: '1px solid #334155' }}>Emp. Code</th>
                      <th style={{ padding: '0.52rem', border: '1px solid #334155', textAlign: 'left' }}>Employee Name</th>
                      <th style={{ padding: '0.52rem', border: '1px solid #334155', textAlign: 'left' }}>Designation</th>
                      <th style={{ padding: '0.52rem', border: '1px solid #334155' }}>Mobile</th>
                      <th style={{ padding: '0.52rem', border: '1px solid #334155' }}>Bank Account No.</th>
                      <th style={{ padding: '0.52rem', border: '1px solid #334155' }}>IFSC Code</th>
                      <th style={{ padding: '0.52rem', border: '1px solid #334155', textAlign: 'right' }}>Basic Rate (₹)</th>
                      <th style={{ padding: '0.52rem', border: '1px solid #334155' }}>%</th>
                      <th style={{ padding: '0.52rem', border: '1px solid #334155' }}>Status</th>
                      <th style={{ padding: '0.52rem', border: '1px solid #334155' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredEmployees.length === 0 ? (
                      <tr><td colSpan={11} style={{ padding: '1.5rem', textAlign: 'center', color: '#64748b', fontWeight: 700 }}>No employees registered yet. Add CMCHIS staff above.</td></tr>
                    ) : filteredEmployees.map((emp, idx) => (
                      <tr key={emp.id} style={{ backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                        <td style={{ padding: '0.45rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 700 }}>{idx + 1}</td>
                        <td style={{ padding: '0.45rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 900, fontFamily: 'monospace', color: '#1d4ed8' }}>{emp.employeeCode}</td>
                        <td style={{ padding: '0.45rem', border: '1px solid #e2e8f0', fontWeight: 800 }}>{emp.employeeName}</td>
                        <td style={{ padding: '0.45rem', border: '1px solid #e2e8f0', fontWeight: 600 }}>{emp.designation}</td>
                        <td style={{ padding: '0.45rem', border: '1px solid #e2e8f0', textAlign: 'center' }}>{emp.mobileNumber || '—'}</td>
                        <td style={{ padding: '0.45rem', border: '1px solid #e2e8f0', textAlign: 'center', fontFamily: 'monospace', fontWeight: 700 }}>{emp.bankAccountNo}</td>
                        <td style={{ padding: '0.45rem', border: '1px solid #e2e8f0', textAlign: 'center', fontFamily: 'monospace', fontWeight: 700 }}>{emp.ifscCode}</td>
                        <td style={{ padding: '0.45rem', border: '1px solid #e2e8f0', textAlign: 'right', fontWeight: 800 }}>{fmtMoney(emp.basicMonthlyRate)}</td>
                        <td style={{ padding: '0.45rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 800 }}>{emp.salaryPercentage}%</td>
                        <td style={{ padding: '0.45rem', border: '1px solid #e2e8f0', textAlign: 'center' }}>
                          <span style={{ padding: '2px 8px', borderRadius: '999px', fontSize: '0.72rem', fontWeight: 800, backgroundColor: emp.status === 'ACTIVE' ? '#dcfce7' : '#fee2e2', color: emp.status === 'ACTIVE' ? '#166534' : '#991b1b' }}>
                            {emp.status}
                          </span>
                        </td>
                        <td style={{ padding: '0.4rem', border: '1px solid #e2e8f0', textAlign: 'center', whiteSpace: 'nowrap' }}>
                          <button type="button" onClick={() => { setEmpEditId(emp.id); setEmpForm({ employeeCode: emp.employeeCode, employeeName: emp.employeeName, designation: emp.designation, aadhaarLast4: emp.aadhaarLast4 || '', bankAccountNo: emp.bankAccountNo, ifscCode: emp.ifscCode, bankName: emp.bankName || '', basicMonthlyRate: String(emp.basicMonthlyRate), salaryPercentage: String(emp.salaryPercentage), status: emp.status, fatherName: emp.fatherName || '', motherName: emp.motherName || '', address: emp.address || '', bloodGroup: emp.bloodGroup || '', dob: emp.dob || '', dateOfJoining: emp.dateOfJoining || '', maritalStatus: emp.maritalStatus || 'Married', mobileNumber: emp.mobileNumber || '' }); window.scrollTo({ top: 0, behavior: 'smooth' }); }} style={{ backgroundColor: '#16a34a', color: '#ffffff', border: 'none', borderRadius: '4px', padding: '3px 8px', fontWeight: 800, fontSize: '0.74rem', cursor: 'pointer', marginRight: '4px' }}>Edit</button>
                          <button type="button" onClick={() => handleDeleteEmployee(emp)} style={{ backgroundColor: '#dc2626', color: '#ffffff', border: 'none', borderRadius: '4px', padding: '3px 8px', fontWeight: 800, fontSize: '0.74rem', cursor: 'pointer' }}>Delete</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: LEAVE ENTRY & LEAVE HISTORY (100% English) */}
        {activeTab === 'LEAVE_ENTRY' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <form onSubmit={handleSaveLeave} style={{ backgroundColor: '#ffffff', borderRadius: '0.8rem', border: '2px solid #2563eb', overflow: 'hidden' }}>
              <div style={{ background: 'linear-gradient(90deg, #0f3b7a 0%, #1d4ed8 100%)', color: '#ffffff', padding: '0.6rem 1.1rem', fontWeight: 900, fontSize: '0.96rem' }}>
                Leave Entry
              </div>
              <div style={{ padding: '1rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.75rem' }}>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0f294a' }}>Emp. No. / Barcode Scan *</label>
                  <input
                    type="text"
                    list="cmchis-leave-emp-codes"
                    required
                    value={leaveForm.employeeCode}
                    onChange={(e) => {
                      const code = e.target.value.toUpperCase();
                      const match = employees.find((x) => String(x.employeeCode).toUpperCase() === code.trim());
                      setLeaveForm((p) => ({ ...p, employeeCode: code, employeeName: match ? match.employeeName : p.employeeName }));
                    }}
                    placeholder="Enter Emp. Code"
                    style={inputStyle}
                  />
                  <datalist id="cmchis-leave-emp-codes">
                    {employees.map((e) => <option key={e.id} value={e.employeeCode}>{e.employeeName}</option>)}
                  </datalist>
                </div>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0f294a' }}>Employee Name *</label>
                  <input type="text" required value={leaveForm.employeeName} onChange={(e) => setLeaveForm((p) => ({ ...p, employeeName: e.target.value }))} placeholder="Employee Name" style={inputStyle} />
                </div>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0f294a' }}>Leave Type *</label>
                  <select value={leaveForm.leaveType} onChange={(e) => setLeaveForm((p) => ({ ...p, leaveType: e.target.value }))} style={inputStyle}>
                    {LEAVE_TYPES.map((lt) => <option key={lt} value={lt}>{lt}</option>)}
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0f294a' }}>From Date *</label>
                  <input type="date" required value={leaveForm.fromDate} onChange={(e) => { const f = e.target.value; setLeaveForm((p) => ({ ...p, fromDate: f, noOfDays: computeLeaveDays(f, p.toDate) })); }} style={inputStyle} />
                </div>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0f294a' }}>To Date *</label>
                  <input type="date" required value={leaveForm.toDate} onChange={(e) => { const t = e.target.value; setLeaveForm((p) => ({ ...p, toDate: t, noOfDays: computeLeaveDays(p.fromDate, t) })); }} style={inputStyle} />
                </div>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0f294a' }}>No. of Days</label>
                  <input type="number" min="1" value={leaveForm.noOfDays} onChange={(e) => setLeaveForm((p) => ({ ...p, noOfDays: Number(e.target.value) || 1 }))} style={{ ...inputStyle, textAlign: 'center', fontWeight: 900 }} />
                </div>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0f294a' }}>Status</label>
                  <select value={leaveForm.status} onChange={(e) => setLeaveForm((p) => ({ ...p, status: e.target.value }))} style={inputStyle}>
                    <option value="Approved">Approved</option>
                    <option value="Pending">Pending</option>
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0f294a' }}>Remarks</label>
                  <input type="text" value={leaveForm.remarks} onChange={(e) => setLeaveForm((p) => ({ ...p, remarks: e.target.value }))} placeholder="Reason / Remarks" style={inputStyle} />
                </div>
              </div>
              <div style={{ padding: '0 1rem 1rem', display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
                <button type="submit" style={{ padding: '0.52rem 1.4rem', borderRadius: '0.45rem', border: 'none', backgroundColor: '#16a34a', color: '#ffffff', fontWeight: 900, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <Save size={16} /> Save
                </button>
                <button type="button" onClick={() => setLeaveForm({ employeeCode: '', employeeName: '', leaveType: 'Casual Leave (with Pay)', fromDate: todayIso, toDate: todayIso, noOfDays: 1, status: 'Approved', remarks: '' })} style={{ padding: '0.52rem 1.2rem', borderRadius: '0.45rem', border: 'none', backgroundColor: '#f59e0b', color: '#ffffff', fontWeight: 900, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <RotateCcw size={15} /> Clear
                </button>
              </div>
            </form>

            <div style={{ backgroundColor: '#ffffff', borderRadius: '0.8rem', border: '1.5px solid #cbd5e1', overflow: 'hidden' }}>
              <div style={{ backgroundColor: '#071b44', color: '#ffffff', padding: '0.6rem 1rem', fontWeight: 900 }}>
                Leave Details (History) — {leaves.length} Records
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#e0e7ff', color: '#0f294a' }}>
                      <th style={{ padding: '0.52rem', border: '1px solid #cbd5e1' }}>Sl.No.</th>
                      <th style={{ padding: '0.52rem', border: '1px solid #cbd5e1' }}>Emp. Code</th>
                      <th style={{ padding: '0.52rem', border: '1px solid #cbd5e1', textAlign: 'left' }}>Employee Name</th>
                      <th style={{ padding: '0.52rem', border: '1px solid #cbd5e1' }}>Leave Period</th>
                      <th style={{ padding: '0.52rem', border: '1px solid #cbd5e1', textAlign: 'left' }}>Leave Type</th>
                      <th style={{ padding: '0.52rem', border: '1px solid #cbd5e1' }}>Days</th>
                      <th style={{ padding: '0.52rem', border: '1px solid #cbd5e1' }}>Status</th>
                      <th style={{ padding: '0.52rem', border: '1px solid #cbd5e1', textAlign: 'left' }}>Remarks</th>
                      <th style={{ padding: '0.52rem', border: '1px solid #cbd5e1' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {leaves.length === 0 ? (
                      <tr><td colSpan={9} style={{ padding: '1.4rem', textAlign: 'center', color: '#64748b', fontWeight: 700 }}>No leave entries recorded yet.</td></tr>
                    ) : leaves.map((l, idx) => (
                      <tr key={l.id} style={{ backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                        <td style={{ padding: '0.48rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 700 }}>{idx + 1}</td>
                        <td style={{ padding: '0.48rem', border: '1px solid #e2e8f0', textAlign: 'center', fontFamily: 'monospace', fontWeight: 800, color: '#1d4ed8' }}>{l.employeeCode}</td>
                        <td style={{ padding: '0.48rem', border: '1px solid #e2e8f0', fontWeight: 800 }}>{l.employeeName}</td>
                        <td style={{ padding: '0.48rem', border: '1px solid #e2e8f0', textAlign: 'center', whiteSpace: 'nowrap', fontWeight: 700 }}>{fmtDateDmy(l.fromDate)} - {fmtDateDmy(l.toDate)}</td>
                        <td style={{ padding: '0.48rem', border: '1px solid #e2e8f0', fontWeight: 700 }}>{l.leaveType}</td>
                        <td style={{ padding: '0.48rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 800 }}>{l.noOfDays}</td>
                        <td style={{ padding: '0.48rem', border: '1px solid #e2e8f0', textAlign: 'center' }}>
                          <span style={{ padding: '2px 10px', borderRadius: '999px', fontSize: '0.75rem', fontWeight: 800, backgroundColor: l.status === 'Approved' ? '#dcfce7' : '#fef9c3', color: l.status === 'Approved' ? '#166534' : '#854d0e' }}>
                            {l.status}
                          </span>
                        </td>
                        <td style={{ padding: '0.48rem', border: '1px solid #e2e8f0' }}>{l.remarks || '—'}</td>
                        <td style={{ padding: '0.42rem', border: '1px solid #e2e8f0', textAlign: 'center' }}>
                          <button type="button" onClick={() => handleDeleteLeave(l.id)} style={{ backgroundColor: '#dc2626', color: '#ffffff', border: 'none', borderRadius: '4px', padding: '3px 8px', fontWeight: 800, fontSize: '0.74rem', cursor: 'pointer' }}>Delete</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: SALARY INPUT + PARTIAL SALARY + COMPARISON TABLE (100% English) */}
        {activeTab === 'SALARY_INPUT' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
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

            <form onSubmit={handleSaveSalaryEntry} style={{ backgroundColor: '#ffffff', borderRadius: '0.8rem', border: '2px solid #2563eb', overflow: 'hidden', boxShadow: '0 4px 14px rgba(15,41,74,0.1)' }}>
              <div style={{ background: 'linear-gradient(90deg, #0f3b7a 0%, #1d4ed8 100%)', color: '#ffffff', padding: '0.55rem 1.1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                <span style={{ fontWeight: 900, fontSize: '0.96rem' }}>Employee Salary &amp; Partial Days Input Form</span>
                <span style={{ color: '#fef08a', fontWeight: 800, fontSize: '0.82rem' }}>* Add New Employee / Partial Working Days Entry</span>
              </div>

              <div style={{ padding: '0.95rem 1.1rem', display: 'grid', gridTemplateColumns: '1fr 165px', gap: '1rem', alignItems: 'start' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.75rem' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#0f294a', marginBottom: '3px' }}>Employee Code * (Auto-Fetch)</label>
                      <input type="text" list="cmchis-emp-codes" required value={salForm.employeeCode} onChange={(e) => { setSalForm((p) => ({ ...p, employeeCode: e.target.value.toUpperCase() })); handleLookupEmployeeByCode(e.target.value); }} placeholder="Type Code (e.g. 1098)" style={inputStyle} />
                      <datalist id="cmchis-emp-codes">
                        {employees.map((e) => <option key={e.id} value={e.employeeCode}>{e.employeeName} ({e.designation})</option>)}
                      </datalist>
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#0f294a', marginBottom: '3px' }}>Employee Name *</label>
                      <input type="text" required value={salForm.employeeName} onChange={(e) => setSalForm((p) => ({ ...p, employeeName: e.target.value }))} placeholder="Employee Name" style={inputStyle} />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#0f294a', marginBottom: '3px' }}>Aadhaar Last 4 Digits</label>
                      <input type="text" maxLength={4} value={salForm.aadhaarNo} onChange={(e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 4); setSalForm((p) => ({ ...p, aadhaarNo: v, employeeCode: p.employeeCode || v })); }} placeholder="Last 4 digits" style={inputStyle} />
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.75rem' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#0f294a', marginBottom: '3px' }}>Designation *</label>
                      <select value={salForm.designation} onChange={(e) => setSalForm((p) => ({ ...p, designation: e.target.value }))} style={inputStyle}>
                        {DESIGNATIONS.map((d) => <option key={d} value={d}>{d}</option>)}
                      </select>
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#0f294a', marginBottom: '3px' }}>Bank Account No. *</label>
                      <input type="text" required value={salForm.bankAccountNo} onChange={(e) => setSalForm((p) => ({ ...p, bankAccountNo: e.target.value }))} placeholder="Bank Account No." style={inputStyle} />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#0f294a', marginBottom: '3px' }}>IFSC Code *</label>
                      <input type="text" required value={salForm.ifscCode} onChange={(e) => setSalForm((p) => ({ ...p, ifscCode: e.target.value.toUpperCase() }))} placeholder="e.g. IOBA0001088" style={inputStyle} />
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '0.75rem', alignItems: 'center' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#0f294a', marginBottom: '3px' }}>Basic Rate (Monthly) *</label>
                      <input type="number" step="0.01" required value={salForm.basicMonthlyRate} onChange={(e) => setSalForm((p) => ({ ...p, basicMonthlyRate: e.target.value }))} placeholder="18900" style={{ ...inputStyle, backgroundColor: '#f1f5f9', fontWeight: 900 }} />
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', flexWrap: 'wrap', paddingTop: '14px' }}>
                      <span style={{ fontSize: '0.82rem', fontWeight: 800, color: '#0f294a' }}>Percentage :</span>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontWeight: 800, cursor: 'pointer' }}>
                        <input type="radio" name="salPct" checked={salForm.pctChoice === '100'} onChange={() => setSalForm((p) => ({ ...p, pctChoice: '100' }))} /> 100%
                      </label>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontWeight: 800, cursor: 'pointer' }}>
                        <input type="radio" name="salPct" checked={salForm.pctChoice === '15'} onChange={() => setSalForm((p) => ({ ...p, pctChoice: '15' }))} /> 15%
                      </label>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontWeight: 800, cursor: 'pointer' }}>
                        <input type="radio" name="salPct" checked={salForm.pctChoice === 'OTHER'} onChange={() => setSalForm((p) => ({ ...p, pctChoice: 'OTHER' }))} /> Other
                        <input type="number" step="0.01" value={salForm.otherPct} onFocus={() => setSalForm((p) => ({ ...p, pctChoice: 'OTHER' }))} onChange={(e) => setSalForm((p) => ({ ...p, pctChoice: 'OTHER', otherPct: e.target.value }))} placeholder="%" style={{ width: '72px', padding: '0.3rem 0.45rem', borderRadius: '5px', border: '1.5px solid #94a3b8', fontWeight: 800, textAlign: 'center' }} /> %
                      </label>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.75rem', alignItems: 'end' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#0f294a', marginBottom: '3px' }}>Working Days (This Month) *</label>
                      <input type="number" min="0" max={totalCalendarDays} step="0.5" required value={salForm.workingDays} onChange={(e) => setSalForm((p) => ({ ...p, workingDays: e.target.value }))} style={{ ...inputStyle, border: '2px solid #2563eb', textAlign: 'center', fontSize: '1rem', fontWeight: 900 }} />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#0f294a', marginBottom: '3px' }}>Total Days in Month</label>
                      <input type="text" readOnly value={totalCalendarDays} style={{ ...inputStyle, backgroundColor: '#e2e8f0', textAlign: 'center', fontSize: '1rem', fontWeight: 900 }} />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#166534', marginBottom: '3px' }}>This Month Salary (Auto Calculated)</label>
                      <div style={{ padding: '0.48rem 0.75rem', borderRadius: '0.45rem', border: '2px solid #16a34a', backgroundColor: '#dcfce7', color: '#14532d', fontSize: '1.15rem', fontWeight: 900, textAlign: 'center' }}>
                        ₹ {fmtMoney(autoCalculatedSalary)}
                      </div>
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  <button type="button" onClick={handleResetSalForm} style={{ padding: '0.55rem 0.75rem', borderRadius: '0.45rem', border: 'none', backgroundColor: '#16a34a', color: '#ffffff', fontWeight: 900, fontSize: '0.84rem', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
                    <Plus size={16} /> New Employee
                  </button>
                  <button type="submit" disabled={monthStatus === 'LOCKED'} style={{ padding: '0.6rem 0.75rem', borderRadius: '0.45rem', border: 'none', backgroundColor: monthStatus === 'LOCKED' ? '#94a3b8' : '#1d4ed8', color: '#ffffff', fontWeight: 900, fontSize: '0.86rem', cursor: monthStatus === 'LOCKED' ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
                    <Save size={16} /> Save
                  </button>
                  <button type="button" onClick={handleResetSalForm} style={{ padding: '0.5rem 0.75rem', borderRadius: '0.45rem', border: '1.5px solid #94a3b8', backgroundColor: '#f8fafc', color: '#0f172a', fontWeight: 800, fontSize: '0.82rem', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
                    <RotateCcw size={15} /> Reset
                  </button>
                </div>
              </div>
            </form>

            {/* Salary Comparison Table (Previous Month Vs Current Month — 100% English) */}
            <div style={{ backgroundColor: '#ffffff', borderRadius: '0.8rem', border: '2px solid #7e22ce', overflow: 'hidden' }}>
              <div style={{ background: 'linear-gradient(90deg, #4c1d95 0%, #6d28d9 100%)', color: '#ffffff', padding: '0.6rem 1.1rem', fontWeight: 900, fontSize: '0.94rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                <span>Salary Comparison (Previous Month {prevMonthLabel} Vs Current Month {currentMonthLabel})</span>
                <span style={{ fontSize: '0.8rem', backgroundColor: 'rgba(255,255,255,0.18)', padding: '2px 10px', borderRadius: '999px' }}>Staff: {comparisonRows.length}</span>
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#f1f5f9', color: '#0f294a' }}>
                      <th style={{ padding: '0.55rem 0.45rem', border: '1px solid #cbd5e1' }}>Sl.No.</th>
                      <th style={{ padding: '0.55rem 0.6rem', border: '1px solid #cbd5e1', textAlign: 'left' }}>Employee Name</th>
                      <th style={{ padding: '0.55rem 0.5rem', border: '1px solid #cbd5e1' }}>Emp. Code</th>
                      <th style={{ padding: '0.55rem 0.5rem', border: '1px solid #cbd5e1' }}>Bank Account No.</th>
                      <th style={{ padding: '0.55rem 0.5rem', border: '1px solid #cbd5e1' }}>IFSC Code</th>
                      <th style={{ padding: '0.55rem 0.5rem', border: '1px solid #cbd5e1' }}>Days</th>
                      <th style={{ padding: '0.55rem 0.5rem', border: '1px solid #cbd5e1', textAlign: 'right' }}>Basic Rate</th>
                      <th style={{ padding: '0.55rem 0.5rem', border: '1px solid #cbd5e1', textAlign: 'right' }}>Previous ({prevMonthLabel})</th>
                      <th style={{ padding: '0.55rem 0.5rem', border: '1px solid #cbd5e1', textAlign: 'right' }}>Current ({currentMonthLabel})</th>
                      <th style={{ padding: '0.55rem 0.5rem', border: '1px solid #cbd5e1', textAlign: 'right' }}>Difference (₹)</th>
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
                                onClick={() => handlePrintSalarySlip(row, idx)}
                                style={{ backgroundColor: '#facc15', color: '#071b44', border: '1px solid #ca8a04', borderRadius: '4px', padding: '3px 7px', fontWeight: 900, fontSize: '0.74rem', cursor: 'pointer', marginRight: '4px' }}
                                title="Print Salary Slip"
                              >
                                Slip
                              </button>
                              <button
                                type="button"
                                disabled={monthStatus === 'LOCKED'}
                                onClick={() => {
                                  const pNum = Number(row.salaryPercentage) || 100;
                                  setSalForm({
                                    entryId: row.id, employeeCode: row.employeeCode, employeeName: row.employeeName,
                                    aadhaarNo: '', designation: row.designation || 'Staff Nurse',
                                    bankAccountNo: row.bankAccountNo || '', ifscCode: row.ifscCode || '', bankName: row.bankName || '',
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
                                Delete
                              </button>
                            </td>
                          </tr>
                        ))}
                        <tr style={{ backgroundColor: '#fef9c3', fontWeight: 900, fontSize: '0.94rem' }}>
                          <td colSpan={7} style={{ padding: '0.6rem 0.8rem', border: '1px solid #ca8a04', textAlign: 'right' }}>Total ({totals.count} Staff) :</td>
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

        {/* TAB 4: NEFT & CHEQUE (Matches Screenshot 1 — 100% English Only) */}
        {activeTab === 'NEFT_CHEQUE' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(520px, 1fr))', gap: '1rem', alignItems: 'start' }}>
              {/* LEFT: NEFT Payment Preparation + Employee-Wise Checklist */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                <div style={{ backgroundColor: '#ffffff', borderRadius: '0.8rem', border: '2px solid #2563eb', overflow: 'hidden' }}>
                  <div style={{ background: 'linear-gradient(90deg, #0f3b7a 0%, #1d4ed8 100%)', color: '#ffffff', padding: '0.55rem 1rem', fontWeight: 900, fontSize: '0.94rem' }}>
                    NEFT Payment Preparation
                  </div>
                  <div style={{ padding: '0.85rem 1rem', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem' }}>
                    <div>
                      <label style={{ fontSize: '0.76rem', fontWeight: 800, color: '#0f294a' }}>Salary Month *</label>
                      <input type="text" readOnly value={currentMonthLabel} style={{ ...inputStyle, backgroundColor: '#f1f5f9' }} />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.76rem', fontWeight: 800, color: '#0f294a' }}>Cheque Date *</label>
                      <input type="date" value={neftBank.chequeDate} onChange={(e) => setNeftBank((p) => ({ ...p, chequeDate: e.target.value }))} style={inputStyle} />
                    </div>
                    <div style={{ gridColumn: '1 / -1', fontSize: '0.78rem', fontWeight: 900, color: '#1e3a8a', borderBottom: '1px solid #cbd5e1', paddingBottom: '3px', marginTop: '2px' }}>
                      Paying Bank (Hospital)
                    </div>
                    <div>
                      <label style={{ fontSize: '0.76rem', fontWeight: 800, color: '#0f294a' }}>Bank Name *</label>
                      <input type="text" value={neftBank.bankName} onChange={(e) => setNeftBank((p) => ({ ...p, bankName: e.target.value }))} style={inputStyle} />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.76rem', fontWeight: 800, color: '#0f294a' }}>Branch *</label>
                      <input type="text" value={neftBank.branch} onChange={(e) => setNeftBank((p) => ({ ...p, branch: e.target.value }))} style={inputStyle} />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.76rem', fontWeight: 800, color: '#0f294a' }}>Bank A/C No. *</label>
                      <input type="text" value={neftBank.accountNo} onChange={(e) => setNeftBank((p) => ({ ...p, accountNo: e.target.value }))} style={inputStyle} />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.76rem', fontWeight: 800, color: '#0f294a' }}>IFSC Code *</label>
                      <input type="text" value={neftBank.ifscCode} onChange={(e) => setNeftBank((p) => ({ ...p, ifscCode: e.target.value.toUpperCase() }))} style={inputStyle} />
                    </div>
                  </div>
                </div>

                {/* Employee-Wise Salary Checklist */}
                <div style={{ backgroundColor: '#ffffff', borderRadius: '0.8rem', border: '2px solid #2563eb', overflow: 'hidden' }}>
                  <div style={{ background: 'linear-gradient(90deg, #0f3b7a 0%, #1d4ed8 100%)', color: '#ffffff', padding: '0.55rem 1rem', fontWeight: 900, fontSize: '0.94rem' }}>
                    Salary Details – Employee Wise
                  </div>
                  <div style={{ overflowX: 'auto', maxHeight: '360px', overflowY: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.81rem' }}>
                      <thead style={{ position: 'sticky', top: 0 }}>
                        <tr style={{ backgroundColor: '#e0e7ff', color: '#0f294a' }}>
                          <th style={{ padding: '0.45rem', border: '1px solid #cbd5e1' }}>Sl.No.</th>
                          <th style={{ padding: '0.45rem', border: '1px solid #cbd5e1', textAlign: 'left' }}>Beneficiary Name</th>
                          <th style={{ padding: '0.45rem', border: '1px solid #cbd5e1' }}>IFSC Code</th>
                          <th style={{ padding: '0.45rem', border: '1px solid #cbd5e1' }}>Bank Account No.</th>
                          <th style={{ padding: '0.45rem', border: '1px solid #cbd5e1', textAlign: 'right' }}>Amount (₹)</th>
                          <th style={{ padding: '0.45rem', border: '1px solid #cbd5e1' }}>Include</th>
                        </tr>
                      </thead>
                      <tbody>
                        {monthDetails.length === 0 ? (
                          <tr><td colSpan={6} style={{ padding: '1.2rem', textAlign: 'center', color: '#64748b', fontWeight: 700 }}>No salary records for {currentMonthLabel}.</td></tr>
                        ) : monthDetails.map((r, i) => {
                          const checked = !neftExcludedIds[r.id];
                          return (
                            <tr key={r.id || i} style={{ backgroundColor: checked ? (i % 2 === 0 ? '#ffffff' : '#f8fafc') : '#f1f5f9', opacity: checked ? 1 : 0.55 }}>
                              <td style={{ padding: '0.4rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 700 }}>{i + 1}</td>
                              <td style={{ padding: '0.4rem 0.55rem', border: '1px solid #e2e8f0', fontWeight: 800 }}>{r.employeeName}</td>
                              <td style={{ padding: '0.4rem', border: '1px solid #e2e8f0', textAlign: 'center', fontFamily: 'monospace', fontWeight: 700 }}>{r.ifscCode}</td>
                              <td style={{ padding: '0.4rem', border: '1px solid #e2e8f0', textAlign: 'center', fontFamily: 'monospace', fontWeight: 700 }}>{r.bankAccountNo}</td>
                              <td style={{ padding: '0.4rem 0.55rem', border: '1px solid #e2e8f0', textAlign: 'right', fontWeight: 800 }}>{fmtMoney(r.payableSalary)}</td>
                              <td style={{ padding: '0.4rem', border: '1px solid #e2e8f0', textAlign: 'center' }}>
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => setNeftExcludedIds((prev) => ({ ...prev, [r.id]: !prev[r.id] }))}
                                  style={{ width: '16px', height: '16px', cursor: 'pointer' }}
                                />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <div style={{ padding: '0.55rem 0.9rem', backgroundColor: '#fef9c3', borderTop: '1.5px solid #eab308', display: 'flex', justifyContent: 'space-between', fontWeight: 900, fontSize: '0.9rem' }}>
                    <span>Total Employees: {neftSelectedRows.length}</span>
                    <span style={{ color: '#b91c1c' }}>Total Amount: ₹ {fmtMoney(neftTotalAmount)}</span>
                  </div>
                </div>
              </div>

              {/* RIGHT: Live NEFT Challan Print Preview + Cheque Print (Yourself) */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                {/* Live NEFT Challan Preview */}
                <div style={{ backgroundColor: '#ffffff', borderRadius: '0.8rem', border: '2px solid #2563eb', overflow: 'hidden' }}>
                  <div style={{ background: 'linear-gradient(90deg, #0f3b7a 0%, #1d4ed8 100%)', color: '#ffffff', padding: '0.55rem 1rem', fontWeight: 900, fontSize: '0.94rem' }}>
                    NEFT Challan (Print Preview)
                  </div>
                  <div style={{ padding: '0.85rem 1rem', fontSize: '0.78rem' }}>
                    <div style={{ textAlign: 'center', fontWeight: 900, fontSize: '0.94rem', color: '#071b44' }}>GOVERNMENT HOSPITAL, VIRUDHACHALAM</div>
                    <div style={{ textAlign: 'center', fontWeight: 700, color: '#334155' }}>CUDDALORE DISTRICT</div>
                    <div style={{ textAlign: 'center', margin: '4px 0 8px' }}>
                      <span style={{ backgroundColor: '#fef08a', color: '#071b44', padding: '2px 10px', borderRadius: '4px', fontWeight: 900, fontSize: '0.8rem' }}>
                        CMCHIS CONTRACT STAFF SALARY – NEFT CHALLAN
                      </span>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '3px 12px', backgroundColor: '#f8fafc', padding: '6px 8px', borderRadius: '5px', border: '1px solid #cbd5e1', marginBottom: '8px' }}>
                      <div><strong>Paying Bank:</strong> {neftBank.bankName}, {neftBank.branch}</div>
                      <div><strong>IFSC Code:</strong> {neftBank.ifscCode}</div>
                      <div><strong>A/C No.:</strong> {neftBank.accountNo}</div>
                      <div><strong>Value Date:</strong> {fmtDateDmy(neftBank.chequeDate)}</div>
                    </div>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.76rem' }}>
                      <thead>
                        <tr style={{ backgroundColor: '#e2e8f0' }}>
                          <th style={{ padding: '4px', border: '1px solid #94a3b8' }}>Sl.No.</th>
                          <th style={{ padding: '4px', border: '1px solid #94a3b8', textAlign: 'left' }}>Beneficiary Name</th>
                          <th style={{ padding: '4px', border: '1px solid #94a3b8' }}>IFSC Code</th>
                          <th style={{ padding: '4px', border: '1px solid #94a3b8' }}>Bank Account No.</th>
                          <th style={{ padding: '4px', border: '1px solid #94a3b8', textAlign: 'right' }}>Amount (₹)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {neftSelectedRows.slice(0, 5).map((r, i) => (
                          <tr key={r.id || i}>
                            <td style={{ padding: '3px 4px', border: '1px solid #cbd5e1', textAlign: 'center' }}>{i + 1}</td>
                            <td style={{ padding: '3px 5px', border: '1px solid #cbd5e1', fontWeight: 700 }}>{r.employeeName}</td>
                            <td style={{ padding: '3px 4px', border: '1px solid #cbd5e1', textAlign: 'center', fontFamily: 'monospace' }}>{r.ifscCode}</td>
                            <td style={{ padding: '3px 4px', border: '1px solid #cbd5e1', textAlign: 'center', fontFamily: 'monospace' }}>{r.bankAccountNo}</td>
                            <td style={{ padding: '3px 5px', border: '1px solid #cbd5e1', textAlign: 'right', fontWeight: 800 }}>{fmtMoney(r.payableSalary)}</td>
                          </tr>
                        ))}
                        {neftSelectedRows.length > 5 && (
                          <tr><td colSpan={5} style={{ padding: '3px', border: '1px solid #cbd5e1', textAlign: 'center', color: '#64748b' }}>... +{neftSelectedRows.length - 5} more employees ...</td></tr>
                        )}
                        <tr style={{ backgroundColor: '#fce7f3', fontWeight: 900, color: '#831843' }}>
                          <td colSpan={4} style={{ padding: '5px 8px', border: '1px solid #f472b6', textAlign: 'right' }}>Total Amount</td>
                          <td style={{ padding: '5px 8px', border: '1px solid #f472b6', textAlign: 'right' }}>₹ {fmtMoney(neftTotalAmount)}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Live Cheque Print (Yourself) Preview */}
                <div style={{ backgroundColor: '#ffffff', borderRadius: '0.8rem', border: '2px solid #7e22ce', overflow: 'hidden' }}>
                  <div style={{ background: 'linear-gradient(90deg, #581c87 0%, #7e22ce 100%)', color: '#ffffff', padding: '0.55rem 1rem', fontWeight: 900, fontSize: '0.94rem' }}>
                    Cheque Print (Yourself)
                  </div>
                  <div style={{ padding: '1rem', background: 'linear-gradient(135deg, #f8fafc 0%, #eff6ff 100%)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '12px' }}>
                      <div>
                        <div style={{ fontWeight: 900, fontSize: '1.05rem', color: '#1e3a8a' }}>{neftBank.bankName}</div>
                        <div style={{ fontSize: '0.76rem', color: '#334155', fontWeight: 700 }}>{neftBank.branch} Branch • {neftBank.ifscCode}</div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '3px' }}>
                        <span style={{ fontSize: '0.78rem', fontWeight: 800, marginRight: '4px' }}>Date:</span>
                        {chequeDateDigits.map((d, idx) => (
                          <span key={idx} style={{ width: '22px', height: '24px', border: '1.5px solid #1e3a8a', backgroundColor: '#ffffff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, fontSize: '0.82rem' }}>{d}</span>
                        ))}
                      </div>
                    </div>
                    <div style={{ borderBottom: '1.5px solid #64748b', paddingBottom: '5px', marginBottom: '10px', display: 'flex', justifyContent: 'space-between', fontSize: '0.9rem' }}>
                      <span><strong>Pay:</strong> &nbsp; <strong style={{ fontSize: '1rem', color: '#0f172a' }}>Yourself</strong></span>
                      <span style={{ fontSize: '0.78rem', color: '#475569' }}>Or Bearer</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                      <div style={{ flex: 1, borderBottom: '1.5px solid #64748b', paddingBottom: '5px', fontSize: '0.88rem', fontWeight: 800 }}>
                        <strong>Rupees:</strong> &nbsp; {numberToIndianWords(neftTotalAmount)}
                      </div>
                      <div style={{ border: '2px solid #0f172a', backgroundColor: '#ffffff', padding: '6px 14px', fontWeight: 900, fontSize: '1.08rem', minWidth: '140px', textAlign: 'right' }}>
                        ₹ {fmtMoney(neftTotalAmount)}
                      </div>
                    </div>
                    <div style={{ marginTop: '12px', fontFamily: 'monospace', fontSize: '0.8rem', fontWeight: 800, color: '#475569' }}>
                      A/C No.: {neftBank.accountNo}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom NEFT & Cheque Action Bar (100% English) */}
            <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap', justifyContent: 'center', backgroundColor: '#ffffff', padding: '0.75rem 1rem', borderRadius: '0.75rem', border: '1.5px solid #cbd5e1' }}>
              <button type="button" onClick={handlePrintNeftChallan} style={{ padding: '0.55rem 1.2rem', borderRadius: '0.5rem', border: 'none', backgroundColor: '#7e22ce', color: '#ffffff', fontWeight: 900, fontSize: '0.86rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <Printer size={16} /> Print NEFT Challan
              </button>
              <button type="button" onClick={handlePrintCheque} style={{ padding: '0.55rem 1.2rem', borderRadius: '0.5rem', border: 'none', backgroundColor: '#6d28d9', color: '#ffffff', fontWeight: 900, fontSize: '0.86rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <Printer size={16} /> Print Cheque
              </button>
              <button type="button" onClick={() => handleExportBankExcel(neftSelectedRows)} style={{ padding: '0.55rem 1.2rem', borderRadius: '0.5rem', border: 'none', backgroundColor: '#15803d', color: '#ffffff', fontWeight: 900, fontSize: '0.86rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <FileSpreadsheet size={16} /> Export Excel
              </button>
              <button type="button" onClick={() => handleExportBankPDF(neftSelectedRows)} style={{ padding: '0.55rem 1.2rem', borderRadius: '0.5rem', border: 'none', backgroundColor: '#dc2626', color: '#ffffff', fontWeight: 900, fontSize: '0.86rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <FileDown size={16} /> Download PDF
              </button>
            </div>
          </div>
        )}

        {/* TAB 5: ANNEXURE-I CONTRACT PAY STATEMENT */}
        {activeTab === 'ANNEXURE' && (
          <div style={{ backgroundColor: '#ffffff', borderRadius: '0.8rem', border: '2px solid #93c5fd', overflow: 'hidden' }}>
            <div style={{ background: 'linear-gradient(90deg, #071b44 0%, #1d4ed8 100%)', color: '#ffffff', padding: '0.75rem 1.15rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div>
                <div style={{ fontWeight: 900, fontSize: '1rem' }}>ANNEXURE-I — CMCHIS Contract Pay Salary Calculation ({currentMonthLabel})</div>
                <div style={{ fontSize: '0.76rem', color: '#bfdbfe', fontWeight: 700 }}>Pure Contract Pay (No PF, No DA, No HRA, No Allowances, No Deductions)</div>
              </div>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button type="button" onClick={handlePrintAllSalarySlips} style={{ padding: '0.48rem 1rem', borderRadius: '0.45rem', border: 'none', backgroundColor: '#16a34a', color: '#ffffff', fontWeight: 900, fontSize: '0.84rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <Printer size={16} /> Print All Salary Slips
                </button>
                <button type="button" onClick={handlePrintAnnexureI} style={{ padding: '0.48rem 1rem', borderRadius: '0.45rem', border: 'none', backgroundColor: '#facc15', color: '#071b44', fontWeight: 900, fontSize: '0.84rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <Printer size={16} /> Print Annexure-I
                </button>
              </div>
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

        {/* TAB 6: VERIFICATION, APPROVAL & SAVE/LOCK WORKFLOW */}
        {activeTab === 'VERIFICATION' && (
          <div style={{ backgroundColor: '#ffffff', borderRadius: '0.8rem', border: '2px solid #93c5fd', padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 900, color: '#0f294a' }}>
              Salary Verification, Approval &amp; Final Lock — {currentMonthLabel}
            </h2>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.65rem' }}>
              {[
                { key: 'DRAFT', label: '1. Salary Generated (Draft)' },
                { key: 'VERIFIED', label: '2. Verified' },
                { key: 'APPROVED', label: '3. Officer Approved' },
                { key: 'LOCKED', label: '4. Final Saved & Locked' }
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
                <input type="text" value={approval.preparedBy} onChange={(e) => setApproval((p) => ({ ...p, preparedBy: e.target.value }))} placeholder="Assistant Name" style={inputStyle} />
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
                <CheckCircle2 size={17} /> Mark Verified
              </button>
              <button type="button" disabled={monthStatus === 'LOCKED' || monthDetails.length === 0} onClick={() => handleWorkflowAction('APPROVE')} style={{ padding: '0.6rem 1.25rem', borderRadius: '0.5rem', border: 'none', backgroundColor: '#2563eb', color: '#ffffff', fontWeight: 900, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <ShieldCheck size={17} /> Officer Approve
              </button>
              <button type="button" disabled={monthStatus === 'LOCKED' || monthDetails.length === 0} onClick={() => handleWorkflowAction('LOCK')} style={{ padding: '0.6rem 1.35rem', borderRadius: '0.5rem', border: 'none', backgroundColor: '#15803d', color: '#ffffff', fontWeight: 900, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <Lock size={17} /> Final Save &amp; Lock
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

        {/* TAB 7: BANK PAYMENT STATEMENT */}
        {activeTab === 'BANK_STATEMENT' && (
          <div style={{ backgroundColor: '#ffffff', borderRadius: '0.8rem', border: '2px solid #93c5fd', overflow: 'hidden' }}>
            <div style={{ background: 'linear-gradient(90deg, #071b44 0%, #0f3b7a 100%)', color: '#ffffff', padding: '0.75rem 1.15rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem' }}>
              <div>
                <div style={{ fontWeight: 900, fontSize: '1.02rem' }}>Bank Payment Statement — {currentMonthLabel}</div>
                <div style={{ fontSize: '0.76rem', color: '#bfdbfe', fontWeight: 700 }}>Total Employees: {monthDetails.length} • Total Credit Amount: ₹ {fmtMoney(totals.totalCurr)}</div>
              </div>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button type="button" onClick={() => handleExportBankExcel(monthDetails)} style={{ padding: '0.46rem 0.9rem', borderRadius: '0.45rem', border: 'none', backgroundColor: '#15803d', color: '#ffffff', fontWeight: 800, fontSize: '0.82rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                  <FileSpreadsheet size={15} /> Export Excel
                </button>
                <button type="button" onClick={() => handleExportBankPDF(monthDetails)} style={{ padding: '0.46rem 0.9rem', borderRadius: '0.45rem', border: 'none', backgroundColor: '#dc2626', color: '#ffffff', fontWeight: 800, fontSize: '0.82rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                  <FileDown size={15} /> Download PDF
                </button>
                <button type="button" onClick={handlePrintAllSalarySlips} style={{ padding: '0.46rem 0.95rem', borderRadius: '0.45rem', border: 'none', backgroundColor: '#0284c7', color: '#ffffff', fontWeight: 900, fontSize: '0.82rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                  <Printer size={15} /> Print Salary Slips
                </button>
                <button type="button" onClick={handlePrintBankStatement} style={{ padding: '0.46rem 1rem', borderRadius: '0.45rem', border: 'none', backgroundColor: '#facc15', color: '#071b44', fontWeight: 900, fontSize: '0.84rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                  <Printer size={15} /> Print Statement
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

        {/* TAB 8: MONTHLY REGISTER & AUDIT LOG */}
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

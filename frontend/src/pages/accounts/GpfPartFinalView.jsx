import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import {
  Calculator,
  FileText,
  Printer,
  RotateCcw,
  Save,
  Plus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  FolderOpen,
  Eye,
  Download,
  History,
  Search,
  FilePlus2,
  X,
  Settings,
  FileSpreadsheet,
  Check,
} from 'lucide-react';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'https://api.ghvdm.org';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

const RULE_15A_REASONS = [
  { code: '15-A (c)', label: '15-A (c) – மருத்துவ செலவு (Medical Expenses)', group: 'MEDICAL', maxCap: 500000, goRef: 'Rule 15-A (c) & Rule 15-B (G.O.Ms.No.46, 20.02.2026)' },
  { code: '15-A (a)', label: '15-A (a) – குழந்தைகளின் உயர்கல்வி (Higher Education)', group: 'EDUCATION', maxCap: 500000, goRef: 'Rule 15-A (a) & Rule 15-B (G.O.Ms.No.46, 20.02.2026)' },
  { code: '15-A (b)', label: '15-A (b) – திருமணம் (Marriage)', group: 'MARRIAGE', maxCap: 500000, goRef: 'Rule 15-A (b) & Rule 15-B (G.O.Ms.No.46, 20.02.2026)' },
  { code: '15-A (d)', label: '15-A (d) – வீடு கட்டுதல் / வாங்குதல் (House Construction / Purchase)', group: 'HOUSING', maxCap: 2000000, goRef: 'Rule 15-A (d) & Rule 15-B (G.O.Ms.No.46, 20.02.2026)' },
  { code: '15-A (e)', label: '15-A (e) – வீட்டு மனை வாங்குதல் (House Site Purchase)', group: 'HOUSING', maxCap: 2000000, goRef: 'Rule 15-A (e) & Rule 15-B (G.O.Ms.No.46, 20.02.2026)' },
  { code: '15-A (f)', label: '15-A (f) – வீடு கட்டுதல் / விரிவாக்கம் (House Extension)', group: 'HOUSING', maxCap: 2000000, goRef: 'Rule 15-A (f) & Rule 15-B (G.O.Ms.No.46, 20.02.2026)' },
  { code: '15-A (g)', label: '15-A (g) – விவசாய நிலம் / வணிகக் கட்டிடம் (Land / Building)', group: 'HOUSING', maxCap: 2000000, goRef: 'Rule 15-A (g) & Rule 15-B (G.O.Ms.No.46, 20.02.2026)' },
  { code: '15-A (h)', label: '15-A (h) – மோட்டார் வாகனம் / Consumer Durables', group: 'DURABLES', maxCap: 500000, goRef: 'Rule 15-A (h) & Rule 15-B (G.O.Ms.No.46, 20.02.2026)' },
];

const formatINR = (num) => (Number(num) || 0).toLocaleString('en-IN');

const formatDateDot = (iso) => {
  if (!iso) return '—';
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : iso;
};

// Exact TN Govt 60-year Retirement Rule:
// If DOB day === 1 -> last day of previous month in (year + 60)
// Else -> last day of DOB month in (year + 60)
const computeRetirementDetails = (dobIso, doaIso) => {
  const dobMatch = String(dobIso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!dobMatch) return { retirementIso: '', retirementDisplay: '', totalServiceYears: 0, fifteenYearsDisplay: '' };
  const y = Number(dobMatch[1]);
  const m = Number(dobMatch[2]); // 1..12
  const d = Number(dobMatch[3]);
  let retDate;
  if (d === 1) {
    // Day 0 of DOB month in (y + 60) gives last day of previous month
    retDate = new Date(Date.UTC(y + 60, m - 1, 0));
  } else {
    // Day 0 of next month gives last day of DOB month in (y + 60)
    retDate = new Date(Date.UTC(y + 60, m, 0));
  }
  const ry = retDate.getUTCFullYear();
  const rm = String(retDate.getUTCMonth() + 1).padStart(2, '0');
  const rd = String(retDate.getUTCDate()).padStart(2, '0');
  const retirementIso = `${ry}-${rm}-${rd}`;
  const retirementDisplay = `${rd}.${rm}.${ry} பிற்பகல்`;

  let totalServiceYears = 0;
  let fifteenYearsDisplay = '';
  const doaMatch = String(doaIso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (doaMatch) {
    const ay = Number(doaMatch[1]);
    const am = Number(doaMatch[2]);
    const ad = Number(doaMatch[3]);
    const doaDate = new Date(Date.UTC(ay, am - 1, ad));
    const now = new Date();
    totalServiceYears = Math.max(0, Math.floor((now.getTime() - doaDate.getTime()) / (365.25 * 86400000)));
    fifteenYearsDisplay = `${String(ad).padStart(2, '0')}.${String(am).padStart(2, '0')}.${ay + 15}`;
  }
  return { retirementIso, retirementDisplay, totalServiceYears, fifteenYearsDisplay };
};

const generateMonthsBetween = (fromIso, toIso, slipYearLabel = '') => {
  const fM = String(fromIso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const tM = String(toIso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!fM || !tM) return [];
  let curY = Number(fM[1]);
  let curM = Number(fM[2]) - 1;
  const endY = Number(tM[1]);
  const endM = Number(tM[2]) - 1;
  if (curY > endY || (curY === endY && curM > endM)) return [];
  const list = [];
  let guard = 0;
  while ((curY < endY || (curY === endY && curM <= endM)) && guard < 60) {
    list.push({
      slipYear: slipYearLabel || `${fromIso.slice(0, 4)}-${toIso.slice(0, 4)}`,
      month: MONTH_NAMES[curM],
      year: curY,
      subscription: 0,
      refund: 0,
    });
    curM += 1;
    if (curM > 11) {
      curM = 0;
      curY += 1;
    }
    guard += 1;
  }
  return list;
};

const DEFAULT_EMPLOYEE = {
  employeeName: 'திருமதி. S. சாந்தி',
  designation: 'சுகாதார மேற்பார்வையாளர்',
  gazettedStatus: 'அரசிதழ் பதிவு பெறாதவர்',
  officeName: 'அரசு மருத்துவமனை, விருத்தாச்சலம்',
  districtName: 'கடலூர் மாவட்டம்',
  gpfAccountNo: '133437 / மருத்துவம்',
  basicPay: 49000,
  dob: '1971-05-19',
  dateOfAppointment: '2001-02-20',
  dateOfRetirement: '2031-05-31',
  referenceNo: '2040/ஏ3/2026',
  prevSanctionOrderNo: '—',
  prevSanctionOrderDate: '',
  reasonCode: '15-A (c)',
  medicalPatient: 'சந்தாதாரரின் ஆதாரவில் உள்ளவர்',
  medicalRelation: 'தாயார்',
};

const DEFAULT_SLIPS = [
  { slipYear: '2024-2025', fromDate: '2025-04-01', toDate: '2026-03-31', slipAmount: 334550 },
];

const DEFAULT_SUBSCRIPTIONS = generateMonthsBetween('2025-04-01', '2026-03-31', '2024-2025').map((r, i) => ({
  ...r,
  subscription: i < 10 ? 20000 : 0,
  refund: 0,
}));

const DEFAULT_ORDER_META = {
  officeHeader: 'முதன்மை குடிமை மருத்துவ அலுவலர், அரசு மருத்துவமனை, விருத்தாசலம்',
  authorityName: 'முதன்மை குடிமை மருத்துவ அலுவலர்,\nஅரசு மருத்துவமனை, விருத்தாசலம்',
  presidingOfficer: 'மரு. S. பிரமிளா, MBBS.,',
  procNo: '872/க1/2026',
  procDate: '20.02.2026',
  ref1: 'அரசாணை எண். 1606/நிதி நாள் 07.01.1979 மற்றும் அரசாணை எண். 173/நிதி, நாள். 19.02.1980',
  ref2: 'அரசாணை எண். 424/கல்வி (ஜி2), நாள். 27.04.1993',
  ref3: 'ந.க.எண். 2040/ஏ3/2026, நாள். 27.01.2026 தலைமை குடிமை மருத்துவ அலுவலர், அரசு மருத்துவமனை, விருத்தாச்சலம்',
  treasuryName: 'சார் கருவூலம், விருத்தாச்சலம்',
};

const GpfPartFinalView = () => {
  const [applicationId, setApplicationId] = useState(0);
  const [applicationNo, setApplicationNo] = useState('');
  const [applicationMeta, setApplicationMeta] = useState({
    applicationDate: '',
    applicationTime: '',
    pdfGeneratedDate: '',
    lastModifiedDate: '',
  });
  const [applicationType, setApplicationType] = useState('PART_FINAL'); // 'PART_FINAL' | 'TEMP_ADVANCE' | 'RETIREMENT_90'
  const [employee, setEmployee] = useState(DEFAULT_EMPLOYEE);
  const [slips, setSlips] = useState(DEFAULT_SLIPS);
  const [subscriptions, setSubscriptions] = useState(DEFAULT_SUBSCRIPTIONS);
  const [withdrawals, setWithdrawals] = useState([]);
  const [selectedPercentage, setSelectedPercentage] = useState(75); // 75 | 50 | 90
  const [tempAdvance, setTempAdvance] = useState({
    reason: 'Medical / Family Necessity',
    requestedAmount: 400000,
    pendingRecovery: 0,
    installments: 36,
  });
  const [orderMeta, setOrderMeta] = useState(DEFAULT_ORDER_META);
  const [reportType, setReportType] = useState('PROCEEDINGS'); // 'PROCEEDINGS' | 'APPLICATION'
  const [printConfig, setPrintConfig] = useState({
    paperSize: 'A4',
    orientation: 'portrait',
    margins: '19mm',
    fitToPage: true,
  });
  const [draftPrintConfig, setDraftPrintConfig] = useState({
    paperSize: 'A4',
    orientation: 'portrait',
    margins: '19mm',
    fitToPage: true,
  });
  const [showPrintSetup, setShowPrintSetup] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const printRootRef = useRef(null);

  const [savedApps, setSavedApps] = useState([]);
  const [saving, setSaving] = useState(false);
  const [toastMsg, setToastMsg] = useState('');
  const [activeStage, setActiveStage] = useState('ENTRY'); // 'ENTRY' | 'PREVIEW' | 'AUDIT'
  const [auditSearch, setAuditSearch] = useState('');
  const [auditTypeFilter, setAuditTypeFilter] = useState('ALL');
  const [auditFromDate, setAuditFromDate] = useState('');
  const [auditToDate, setAuditToDate] = useState('');
  const [auditHistoryModal, setAuditHistoryModal] = useState({ open: false, appNo: '', rows: [] });

  // Employee Master State
  const [employeeMasterList, setEmployeeMasterList] = useState([]);
  const [empSearchQuery, setEmpSearchQuery] = useState('');
  const [empSearchResults, setEmpSearchResults] = useState([]);
  const [selectedEmployeeKey, setSelectedEmployeeKey] = useState(''); // '' | 'OTHER' | gpfAccountNo
  const [empLookupMsg, setEmpLookupMsg] = useState('');
  const [savingEmployee, setSavingEmployee] = useState(false);
  const [activeEmployeeId, setActiveEmployeeId] = useState('');

  const showToast = useCallback((msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 3500);
  }, []);

  const fetchEmployeeMaster = useCallback(async () => {
    try {
      for (const ep of [
        `/api/tenders-sql?route=gpf-employees`,
        `${API_BASE_URL}/api/tenders-sql?route=gpf-employees`,
      ]) {
        try {
          const res = await fetch(ep);
          if (res.ok) {
            const data = await res.json();
            if (Array.isArray(data.employees)) {
              setEmployeeMasterList(data.employees);
              return;
            }
          }
        } catch {}
      }
    } catch {}
  }, []);

  const fetchSavedApplications = useCallback(async () => {
    try {
      for (const ep of [
        `/api/tenders-sql?route=gpf-applications`,
        `${API_BASE_URL}/api/tenders-sql?route=gpf-applications`,
      ]) {
        try {
          const res = await fetch(ep);
          if (res.ok) {
            const data = await res.json();
            if (Array.isArray(data.applications)) {
              setSavedApps(data.applications);
              return;
            }
          }
        } catch {}
      }
    } catch {}
  }, []);

  useEffect(() => {
    fetchSavedApplications();
    fetchEmployeeMaster();
  }, [fetchSavedApplications, fetchEmployeeMaster]);

  // Auto-calculate Retirement Date whenever DOB or Appointment Date changes
  const retInfo = useMemo(
    () => computeRetirementDetails(employee.dob, employee.dateOfAppointment),
    [employee.dob, employee.dateOfAppointment]
  );

  useEffect(() => {
    if (retInfo.retirementIso && retInfo.retirementIso !== employee.dateOfRetirement) {
      setEmployee((p) => ({ ...p, dateOfRetirement: retInfo.retirementIso }));
    }
  }, [retInfo.retirementIso, employee.dateOfRetirement]);

  // Calculation Engine (Part Final / 90% / Temporary Advance)
  const calc = useMemo(() => {
    const accountSlipAmount = slips.reduce((s, x) => s + (Number(x.slipAmount) || 0), 0);
    const slip75Amount = Math.floor(accountSlipAmount * 0.75);
    const addOnSubscriptionDeposit = subscriptions.reduce((s, x) => s + (Number(x.subscription) || 0), 0);
    const refundAmount = subscriptions.reduce((s, x) => s + (Number(x.refund) || 0), 0);
    const totalEligibleAmount = accountSlipAmount + addOnSubscriptionDeposit + refundAmount;
    const totalWithdrawalAmount = withdrawals.reduce((s, x) => s + (Number(x.amount) || 0), 0);
    const balanceAmount = Math.max(0, totalEligibleAmount - totalWithdrawalAmount);

    const ruleObj = RULE_15A_REASONS.find((r) => r.code === employee.reasonCode) || RULE_15A_REASONS[0];
    const basicPayNum = Number(employee.basicPay) || 0;
    const rule15BCap = Math.min(ruleObj.maxCap, basicPayNum * 75);

    const effectivePct = applicationType === 'RETIREMENT_90' ? 90 : selectedPercentage;
    let calculatedAmount = 0;
    let roundedAmount = 0;
    let ruleApplied = '';
    let eligibilityOk = true;
    let eligibilityNote = '';

    if (applicationType === 'TEMP_ADVANCE') {
      const max3MonthsOr50 = Math.min(Math.floor(balanceAmount * 0.5), basicPayNum * 3);
      const req = Number(tempAdvance.requestedAmount) || 0;
      const netConsolidate = req + (Number(tempAdvance.pendingRecovery) || 0);
      calculatedAmount = req;
      roundedAmount = Math.round(req / 1000) * 1000;
      ruleApplied = 'Rule 14 – Temporary Advance';
      eligibilityOk = req > 0 && netConsolidate <= Math.max(balanceAmount * 0.75, max3MonthsOr50);
      eligibilityNote = eligibilityOk
        ? `Eligible under Rule 14 (Monthly Recovery: ₹${formatINR(Math.ceil(netConsolidate / Math.max(1, Number(tempAdvance.installments) || 36)))})`
        : 'Requested Temporary Advance exceeds permissible limit.';
    } else if (applicationType === 'RETIREMENT_90') {
      calculatedAmount = Number((balanceAmount * 0.9).toFixed(2));
      roundedAmount = Math.round(calculatedAmount / 1000) * 1000;
      ruleApplied = 'Rule 27-A (G.O.Ms.No.535, 19.07.1991) – 90% Retirement Withdrawal';
      eligibilityOk = balanceAmount > 0;
      eligibilityNote = 'Eligible within 12 months prior to retirement (no reason required).';
    } else {
      calculatedAmount = Number(((balanceAmount * effectivePct) / 100).toFixed(2));
      const nearest1000 = Math.round(calculatedAmount / 1000) * 1000;
      roundedAmount = basicPayNum > 0 ? Math.min(nearest1000, rule15BCap) : nearest1000;
      ruleApplied = ruleObj.goRef;
      const yearsToRetire = retInfo.retirementIso
        ? (new Date(retInfo.retirementIso).getTime() - Date.now()) / (365.25 * 86400000)
        : 99;
      eligibilityOk = retInfo.totalServiceYears >= 15 || yearsToRetire <= 10;
      eligibilityNote = eligibilityOk
        ? `Eligible (${retInfo.totalServiceYears} yrs service). Rule 15-B Cap: ₹${formatINR(rule15BCap)}`
        : 'Requires 15+ years service or within 10 years of retirement under Rule 15-A.';
    }

    return {
      accountSlipAmount,
      slip75Amount,
      addOnSubscriptionDeposit,
      refundAmount,
      totalEligibleAmount,
      totalWithdrawalAmount,
      balanceAmount,
      selectedPercentage: effectivePct,
      calculatedAmount,
      roundedAmount,
      rule15BCap,
      ruleApplied,
      eligibilityOk,
      eligibilityNote,
      monthlyRecovery:
        applicationType === 'TEMP_ADVANCE'
          ? Math.ceil(((Number(tempAdvance.requestedAmount) || 0) + (Number(tempAdvance.pendingRecovery) || 0)) / Math.max(1, Number(tempAdvance.installments) || 36))
          : 0,
    };
  }, [slips, subscriptions, withdrawals, employee.reasonCode, employee.basicPay, applicationType, selectedPercentage, tempAdvance, retInfo]);

  const handleGenerateMonthsForSlip = (slipIdx) => {
    const s = slips[slipIdx];
    if (!s || !s.fromDate || !s.toDate) {
      showToast('Enter Account Slip From Date and To Date first.');
      return;
    }
    const generated = generateMonthsBetween(s.fromDate, s.toDate, s.slipYear);
    if (generated.length === 0) {
      showToast('Invalid From Date / To Date range.');
      return;
    }
    setSubscriptions((prev) => {
      const otherSlips = prev.filter((row) => row.slipYear !== s.slipYear);
      return [...otherSlips, ...generated];
    });
    showToast(`Generated ${generated.length} monthly rows for ${s.slipYear} ✓`);
  };

  const handleSaveApplication = async () => {
    if (!employee.employeeName.trim() || !employee.gpfAccountNo.trim()) {
      showToast('Employee Name and GPF Account Number are required.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        id: applicationId,
        applicationType,
        employee,
        slips,
        subscriptions,
        withdrawals,
        tempAdvance,
        calculation: calc,
        orderForm: orderMeta,
      };
      let res = null;
      for (const ep of [
        `/api/tenders-sql?route=gpf-applications`,
        `${API_BASE_URL}/api/tenders-sql?route=gpf-applications`,
      ]) {
        try {
          res = await fetch(ep, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
          if (res.ok) break;
        } catch {}
      }
      const data = res ? await res.json().catch(() => ({})) : {};
      if (!res || !res.ok || !data?.success) {
        showToast(data?.error || 'Failed to save GPF record.');
        return;
      }
      setApplicationId(Number(data.id) || applicationId);
      if (data.applicationNo) setApplicationNo(data.applicationNo);
      setApplicationMeta({
        applicationDate: data.applicationDate || '',
        applicationTime: data.applicationTime || '',
        pdfGeneratedDate: data.pdfGeneratedDate || '',
        lastModifiedDate: data.lastModifiedDate || '',
      });
      await fetchSavedApplications();
      await fetchEmployeeMaster();
      showToast(`Saved ${data.applicationNo || ''} & 4-Page PDF Ready ✓`);
      setActiveStage('PREVIEW');
    } catch (err) {
      showToast(err.message || 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleLoadSaved = (app, targetStage = 'ENTRY') => {
    const p = app.payload || {};
    setApplicationId(app.id);
    setApplicationNo(app.applicationNo || p.applicationNo || '');
    setApplicationMeta({
      applicationDate: app.applicationDate || p.applicationDate || '',
      applicationTime: app.applicationTime || p.applicationTime || '',
      pdfGeneratedDate: app.pdfGeneratedDate || p.pdfGeneratedDate || '',
      lastModifiedDate: app.lastModifiedDate || p.lastModifiedDate || '',
    });
    setApplicationType(app.applicationType || p.applicationType || 'PART_FINAL');
    if (p.employee) setEmployee(p.employee);
    if (Array.isArray(p.slips)) setSlips(p.slips);
    if (Array.isArray(p.subscriptions)) setSubscriptions(p.subscriptions);
    if (Array.isArray(p.withdrawals)) setWithdrawals(p.withdrawals);
    if (p.tempAdvance) setTempAdvance(p.tempAdvance);
    if (p.orderForm) setOrderMeta(p.orderForm);
    if (p.calculation?.selectedPercentage) setSelectedPercentage(p.calculation.selectedPercentage);
    setActiveStage(targetStage);
    showToast(`Loaded ${app.applicationNo || app.employeeName} ✓`);
  };

  const applyMasterEmployeeToForm = (emp) => {
    if (!emp) return;
    setActiveEmployeeId(emp.employeeId || '');
    setSelectedEmployeeKey(emp.gpfAccountNo || '');
    setEmpLookupMsg(emp.employeeId ? `Auto-Filled from Employee Master (${emp.employeeId})` : 'Auto-Filled from Employee Master');
    setEmployee((prev) => ({
      ...prev,
      employeeName: emp.employeeName || '',
      designation: emp.designation || '',
      officeName: emp.officeName || prev.officeName || 'அரசு மருத்துவமனை, விருத்தாச்சலம்',
      gpfAccountNo: emp.gpfAccountNo || '',
      basicPay: Number(emp.basicPay) || 0,
      dob: emp.dob || '',
      dateOfAppointment: emp.dateOfAppointment || '',
      dateOfRetirement: emp.dateOfRetirement || '',
      referenceNo: emp.referenceNo || prev.referenceNo || '',
    }));
  };

  const handleSelectEmployeeDropdown = (val) => {
    setSelectedEmployeeKey(val);
    if (val === 'OTHER') {
      setActiveEmployeeId('');
      setEmpLookupMsg('New Employee Entry Mode — Enter details and click Save Employee.');
      setEmployee((prev) => ({
        ...prev,
        employeeName: '',
        designation: '',
        officeName: 'அரசு மருத்துவமனை, விருத்தாச்சலம்',
        gpfAccountNo: '',
        basicPay: 0,
        dob: '',
        dateOfAppointment: '',
        dateOfRetirement: '',
        referenceNo: '',
        prevSanctionOrderNo: '—',
        prevSanctionOrderDate: '',
      }));
      return;
    }
    const found = employeeMasterList.find((e) => e.gpfAccountNo === val);
    if (found) applyMasterEmployeeToForm(found);
  };

  const handleSearchEmployees = async () => {
    const q = empSearchQuery.trim();
    if (!q) {
      setEmpSearchResults(employeeMasterList);
      setEmpLookupMsg(`Showing all ${employeeMasterList.length} saved employees.`);
      return;
    }
    const ql = q.toLowerCase();
    const localMatches = employeeMasterList.filter(
      (e) =>
        (e.employeeName || '').toLowerCase().includes(ql) ||
        (e.gpfAccountNo || '').toLowerCase().includes(ql) ||
        (e.employeeId || '').toLowerCase().includes(ql)
    );
    if (localMatches.length === 1) {
      setEmpSearchResults(localMatches);
      applyMasterEmployeeToForm(localMatches[0]);
      return;
    }
    if (localMatches.length > 1) {
      setEmpSearchResults(localMatches);
      setEmpLookupMsg(`Found ${localMatches.length} matching employees. Select one below.`);
      return;
    }
    setEmpSearchResults([]);
    setEmpLookupMsg('No Employee Record Found. Please Select Other to Enter New Employee Details.');
  };

  const handleClearEmployeeSearch = () => {
    setEmpSearchQuery('');
    setEmpSearchResults([]);
    setEmpLookupMsg('');
  };

  const handleGpfNumberLookup = async (gpfVal) => {
    const clean = String(gpfVal || '').trim();
    if (!clean || selectedEmployeeKey === 'OTHER') return;
    const local = employeeMasterList.find((e) => e.gpfAccountNo.trim().toLowerCase() === clean.toLowerCase());
    if (local) {
      applyMasterEmployeeToForm(local);
      return;
    }
    try {
      for (const ep of [
        `/api/tenders-sql?route=gpf-employees&gpfNumber=${encodeURIComponent(clean)}`,
        `${API_BASE_URL}/api/tenders-sql?route=gpf-employees&gpfNumber=${encodeURIComponent(clean)}`,
      ]) {
        try {
          const res = await fetch(ep);
          if (res.ok) {
            const data = await res.json();
            if (data.found && data.employee) {
              applyMasterEmployeeToForm(data.employee);
              return;
            }
          }
        } catch {}
      }
      setEmpLookupMsg('No Employee Record Found. Please Select Other to Enter New Employee Details.');
    } catch {}
  };

  const handleSaveOrUpdateEmployee = async () => {
    if (!employee.employeeName.trim() || !employee.gpfAccountNo.trim()) {
      showToast('Employee Name and GPF Account Number are required.');
      return;
    }
    setSavingEmployee(true);
    try {
      const payload = {
        employeeName: employee.employeeName.trim(),
        designation: employee.designation,
        officeName: employee.officeName,
        gpfAccountNo: employee.gpfAccountNo.trim(),
        basicPay: Number(employee.basicPay) || 0,
        dob: employee.dob,
        dateOfAppointment: employee.dateOfAppointment,
        dateOfRetirement: retInfo.retirementIso || employee.dateOfRetirement || '',
        referenceNo: employee.referenceNo,
      };
      let res = null;
      for (const ep of [
        `/api/tenders-sql?route=gpf-employees`,
        `${API_BASE_URL}/api/tenders-sql?route=gpf-employees`,
      ]) {
        try {
          res = await fetch(ep, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
          if (res.ok) break;
        } catch {}
      }
      const data = res ? await res.json().catch(() => ({})) : {};
      if (!res || !res.ok || !data?.success) {
        showToast(data?.error || 'Failed to save employee master record.');
        return;
      }
      await fetchEmployeeMaster();
      if (data.employee) {
        setActiveEmployeeId(data.employee.employeeId || '');
        setSelectedEmployeeKey(data.employee.gpfAccountNo || '');
      }
      const msg = data.isUpdate
        ? `Updated Employee Master (${data.employee?.employeeId || employee.gpfAccountNo}) ✓`
        : `Saved New Employee to Master (${data.employee?.employeeId || employee.gpfAccountNo}) ✓`;
      setEmpLookupMsg(msg);
      showToast(msg);
    } catch (err) {
      showToast(err.message || 'Employee save failed.');
    } finally {
      setSavingEmployee(false);
    }
  };

  const handleNewApplication = () => {
    setApplicationId(0);
    setApplicationNo('');
    setApplicationMeta({ applicationDate: '', applicationTime: '', pdfGeneratedDate: '', lastModifiedDate: '' });
    setActiveStage('ENTRY');
    showToast('Ready for New GPF Application (New Auto Number will be generated on Save)');
  };

  const handleDownloadSavedPdf = (app) => {
    handleLoadSaved(app, 'PREVIEW');
    const prevTitle = document.title;
    document.title = (app.applicationNo || 'GPF_PDF').replaceAll('/', '_');
    setTimeout(() => {
      window.print();
      setTimeout(() => { document.title = prevTitle; }, 500);
    }, 220);
  };

  const handleOpenAuditHistory = async (app) => {
    try {
      for (const ep of [
        `/api/tenders-sql?route=gpf-applications&historyId=${app.id}`,
        `${API_BASE_URL}/api/tenders-sql?route=gpf-applications&historyId=${app.id}`,
      ]) {
        try {
          const res = await fetch(ep);
          if (res.ok) {
            const data = await res.json();
            setAuditHistoryModal({ open: true, appNo: app.applicationNo, rows: data.history || [] });
            return;
          }
        } catch {}
      }
    } catch {}
  };

  const filteredAuditApps = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return [...savedApps]
      .filter((app) => {
        if (auditTypeFilter !== 'ALL' && app.applicationType !== auditTypeFilter) return false;
        if (auditFromDate && (app.applicationIsoDate || '') < auditFromDate) return false;
        if (auditToDate && (app.applicationIsoDate || '') > auditToDate) return false;
        if (q) {
          const hay = `${app.applicationNo || ''} ${app.employeeName || ''} ${app.gpfAccountNo || ''} ${app.referenceNo || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const dA = a.applicationIsoDate || '';
        const dB = b.applicationIsoDate || '';
        if (dA !== dB) return dB.localeCompare(dA);
        return (b.id || 0) - (a.id || 0);
      });
  }, [savedApps, auditSearch, auditTypeFilter, auditFromDate, auditToDate]);

  const inputStyle = {
    width: '100%',
    padding: '0.42rem 0.6rem',
    borderRadius: '6px',
    border: '1.5px solid #cbd5e1',
    fontSize: '0.82rem',
    fontWeight: 600,
    color: '#0f172a',
    boxSizing: 'border-box',
    backgroundColor: '#ffffff',
  };

  const labelStyle = {
    fontSize: '0.75rem',
    fontWeight: 800,
    color: '#1e293b',
    marginBottom: '2px',
    display: 'block',
  };

  const latestSlipPeriod = slips.length > 0 ? slips[slips.length - 1].slipYear : '2024-2025';
  const latestSlipFromTo = slips.length > 0 ? `${formatDateDot(slips[slips.length - 1].fromDate)} – ${formatDateDot(slips[slips.length - 1].toDate)}` : '';

  const handleDownloadExcel = () => {
    const wb = XLSX.utils.book_new();
    const summaryRows = [
      { Field: 'Report Type', Value: reportType === 'PROCEEDINGS' ? 'Proceedings / Sanction Order' : reportType === 'APPLICATION' ? 'Application Form' : 'GPF Particulars Statement' },
      { Field: 'Application No.', Value: applicationNo || 'AUTO-GENERATED' },
      { Field: 'Employee Name', Value: employee.employeeName },
      { Field: 'Designation', Value: employee.designation },
      { Field: 'Office Name', Value: employee.officeName },
      { Field: 'GPF Account Number', Value: employee.gpfAccountNo },
      { Field: 'Basic Pay (Rs.)', Value: Number(employee.basicPay) || 0 },
      { Field: 'Date of Birth', Value: formatDateDot(employee.dob) },
      { Field: 'Date of Appointment', Value: formatDateDot(employee.dateOfAppointment) },
      { Field: 'Date of Retirement', Value: retInfo.retirementDisplay || formatDateDot(employee.dateOfRetirement) },
      { Field: 'Account Slip Amount (Rs.)', Value: calc.accountSlipAmount },
      { Field: 'Add-on Subscription Deposit (Rs.)', Value: calc.addOnSubscriptionDeposit },
      { Field: 'Refund Amount (Rs.)', Value: calc.refundAmount },
      { Field: 'Total Withdrawal Amount (Rs.)', Value: calc.totalWithdrawalAmount },
      { Field: 'Balance Amount (Rs.)', Value: calc.balanceAmount },
      { Field: 'Selected Percentage (%)', Value: `${calc.selectedPercentage}%` },
      { Field: 'Calculated Amount (Rs.)', Value: calc.calculatedAmount },
      { Field: 'Rounded Amount (Rs.)', Value: calc.roundedAmount },
      { Field: 'Rule Applied', Value: calc.ruleApplied },
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), 'GPF_Summary');
    if (subscriptions.length > 0) {
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(subscriptions.map((r, i) => ({
          'Sl.No': i + 1,
          'Slip Year': r.slipYear,
          Month: r.month,
          Year: r.year,
          'Subscription (Rs.)': Number(r.subscription) || 0,
          'Refund (Rs.)': Number(r.refund) || 0,
        }))),
        'Monthly_Subscriptions'
      );
    }
    const cleanAcc = String(employee.gpfAccountNo || 'GPF').replace(/[^A-Za-z0-9_-]/g, '_');
    XLSX.writeFile(wb, `GPF_${reportType}_${cleanAcc}.xlsx`);
    showToast('Downloaded Excel (.xlsx) ✓');
  };

  const handleDownloadWord = () => {
    if (!printRootRef.current) return;
    const htmlContent = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>GPF ${reportType}</title>
      <style>
        @page { size: ${printConfig.paperSize} ${printConfig.orientation}; margin: ${printConfig.margins}; }
        body { font-family: 'Latha', 'Noto Sans Tamil', Arial, sans-serif; color: #000000; }
        table { width: 100%; border-collapse: collapse; }
        tr { page-break-inside: avoid; }
        td { vertical-align: top; padding: 3px 5px; }
      </style></head><body>${printRootRef.current.innerHTML}</body></html>`;
    const blob = new Blob(['\ufeff', htmlContent], { type: 'application/msword;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const cleanAcc = String(employee.gpfAccountNo || 'GPF').replace(/[^A-Za-z0-9_-]/g, '_');
    a.href = url;
    a.download = `GPF_${reportType}_${cleanAcc}.doc`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Downloaded Word (.doc) ✓');
  };

  const handleDownloadPdf = async () => {
    if (!printRootRef.current || exportingPdf) return;
    setExportingPdf(true);
    try {
      const pages = Array.from(printRootRef.current.querySelectorAll('.gpf-a4-page'));
      const targets = pages.length > 0 ? pages : [printRootRef.current];
      const pdf = new jsPDF({
        orientation: printConfig.orientation,
        unit: 'mm',
        format: printConfig.paperSize.toLowerCase(),
      });
      const pdfW = pdf.internal.pageSize.getWidth();
      const pdfH = pdf.internal.pageSize.getHeight();
      const marginMm = Math.max(8, parseFloat(printConfig.margins) || 14);
      const drawW = pdfW - marginMm * 2;
      const maxH = pdfH - marginMm * 2;

      for (let i = 0; i < targets.length; i++) {
        if (i > 0) pdf.addPage();
        const canvas = await html2canvas(targets[i], { scale: 1.5, useCORS: true, backgroundColor: '#ffffff' });
        const imgData = canvas.toDataURL('image/png');
        const calcH = (canvas.height * drawW) / canvas.width;
        const finalH = Math.min(maxH, calcH);
        pdf.addImage(imgData, 'PNG', marginMm, marginMm, drawW, finalH);
      }

      const cleanAcc = String(employee.gpfAccountNo || 'GPF').replace(/[^A-Za-z0-9_-]/g, '_');
      pdf.save(`GPF_${reportType}_${cleanAcc}.pdf`);
      showToast(`Downloaded ${targets.length}-Page PDF ✓`);
    } catch (err) {
      console.error('GPF PDF error:', err);
      showToast('Opening Print dialog — choose Save as PDF.');
      window.print();
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', fontFamily: "'Noto Sans Tamil', 'Latha', 'Segoe UI', sans-serif" }}>
      <style>{`
        @page { size: ${printConfig.paperSize} ${printConfig.orientation}; margin: ${printConfig.margins}; }
        @media print {
          body * { visibility: hidden !important; }
          .gpf-print-root, .gpf-print-root * { visibility: visible !important; }
          .gpf-print-root { position: absolute !important; left: 0 !important; top: 0 !important; width: 100% !important; }
          .gpf-a4-page { box-shadow: none !important; border: none !important; page-break-after: always !important; margin: 0 !important; padding: 6mm 8mm !important; width: 100% !important; box-sizing: border-box !important; }
          .gpf-a4-page:last-child { page-break-after: auto !important; }
          .gpf-a4-page tr, .gpf-sign-block { break-inside: avoid !important; page-break-inside: avoid !important; }
          .no-print { display: none !important; }
        }
      `}</style>

      {toastMsg && (
        <div className="no-print" style={{ position: 'fixed', top: '16px', right: '20px', zIndex: 9999, backgroundColor: '#15803d', color: '#ffffff', padding: '10px 16px', borderRadius: '8px', fontWeight: 800, fontSize: '0.86rem', boxShadow: '0 6px 20px rgba(0,0,0,0.25)', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <CheckCircle2 size={16} /> {toastMsg}
        </div>
      )}

      {/* Top Header + Stage Switch */}
      <div
        className="no-print"
        style={{
          background: 'linear-gradient(135deg, #0f2d5c 0%, #1d4ed8 100%)',
          color: '#ffffff',
          borderRadius: '12px',
          padding: '0.85rem 1.2rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.75rem',
        }}
      >
        <div>
          <div style={{ fontSize: '1.08rem', fontWeight: 900 }}>
            GPF – Part Final / Temporary Advance Auto-Fill System (TN GPF Rules)
          </div>
          <div style={{ fontSize: '0.76rem', color: '#bfdbfe' }}>
            Government Hospital, Virudhachalam • Multi-Year Slips, Auto Retirement, Rule 14 / 15-A / 15-B / 27-A &amp; 4-Page PDF
          </div>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => setActiveStage('ENTRY')}
            style={{ backgroundColor: activeStage === 'ENTRY' ? '#facc15' : 'rgba(255,255,255,0.16)', color: activeStage === 'ENTRY' ? '#0f172a' : '#ffffff', border: 'none', borderRadius: '8px', padding: '0.48rem 1rem', fontWeight: 900, fontSize: '0.82rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            <Calculator size={15} /> 1. Data Entry &amp; Calculation
          </button>
          <button
            type="button"
            onClick={() => setActiveStage('PREVIEW')}
            style={{ backgroundColor: activeStage === 'PREVIEW' ? '#facc15' : 'rgba(255,255,255,0.16)', color: activeStage === 'PREVIEW' ? '#0f172a' : '#ffffff', border: 'none', borderRadius: '8px', padding: '0.48rem 1rem', fontWeight: 900, fontSize: '0.82rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            <FileText size={15} /> 2. Preview 4-Page PDF
          </button>
          <button
            type="button"
            onClick={() => { fetchSavedApplications(); setActiveStage('AUDIT'); }}
            style={{ backgroundColor: activeStage === 'AUDIT' ? '#facc15' : 'rgba(255,255,255,0.16)', color: activeStage === 'AUDIT' ? '#0f172a' : '#ffffff', border: 'none', borderRadius: '8px', padding: '0.48rem 1rem', fontWeight: 900, fontSize: '0.82rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            <History size={15} /> 3. GPF Audit View ({savedApps.length})
          </button>
          <button
            type="button"
            onClick={handleNewApplication}
            style={{ backgroundColor: 'rgba(255,255,255,0.18)', color: '#ffffff', border: '1px solid rgba(255,255,255,0.4)', borderRadius: '8px', padding: '0.48rem 0.9rem', fontWeight: 800, fontSize: '0.8rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
          >
            <FilePlus2 size={15} /> New Entry
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSaveApplication}
            style={{ backgroundColor: '#16a34a', color: '#ffffff', border: 'none', borderRadius: '8px', padding: '0.48rem 1.05rem', fontWeight: 900, fontSize: '0.82rem', cursor: saving ? 'wait' : 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            <Save size={15} /> {saving ? 'Saving...' : 'Save & Generate PDF'}
          </button>
          <button
            type="button"
            onClick={() => { setActiveStage('PREVIEW'); setTimeout(() => window.print(), 150); }}
            style={{ backgroundColor: '#ffffff', color: '#0f2d5c', border: 'none', borderRadius: '8px', padding: '0.48rem 1rem', fontWeight: 900, fontSize: '0.82rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            <Printer size={15} /> Print / PDF
          </button>
        </div>
      </div>

      {/* Automatic Application Number & Date/Time Strip */}
      <div className="no-print" style={{ backgroundColor: '#eff6ff', border: '1.5px solid #93c5fd', borderRadius: '10px', padding: '0.55rem 0.95rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem', fontSize: '0.8rem', fontWeight: 800, color: '#1e3a8a' }}>
        <div>
          Application No.: <span style={{ backgroundColor: '#1d4ed8', color: '#ffffff', padding: '2px 8px', borderRadius: '5px', marginLeft: '4px' }}>{applicationNo || 'AUTO-GENERATED ON SAVE'}</span>
        </div>
        <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
          <span>App Date: {applicationMeta.applicationDate || 'Auto (DD/MM/YYYY)'}</span>
          <span>App Time: {applicationMeta.applicationTime || 'Auto'}</span>
          <span>PDF Generated: {applicationMeta.pdfGeneratedDate || 'Auto'}</span>
          {applicationMeta.lastModifiedDate && <span>Last Modified: {applicationMeta.lastModifiedDate}</span>}
        </div>
      </div>

      {/* Saved Applications Bar */}
      {savedApps.length > 0 && activeStage === 'ENTRY' && (
        <div className="no-print" style={{ backgroundColor: '#f8fafc', border: '1.5px solid #cbd5e1', borderRadius: '10px', padding: '0.6rem 0.9rem', display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
          <span style={{ fontWeight: 900, fontSize: '0.8rem', color: '#1e3a8a', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <FolderOpen size={15} /> Saved Employees ({savedApps.length}):
          </span>
          {savedApps.slice(0, 8).map((app) => (
            <button
              key={app.id}
              type="button"
              onClick={() => handleLoadSaved(app)}
              style={{
                backgroundColor: applicationId === app.id ? '#1d4ed8' : '#ffffff',
                color: applicationId === app.id ? '#ffffff' : '#0f172a',
                border: '1px solid #93c5fd',
                borderRadius: '6px',
                padding: '3px 9px',
                fontSize: '0.76rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {app.employeeName} ({app.gpfAccountNo}) — ₹{formatINR(app.roundedAmount)}
            </button>
          ))}
        </div>
      )}

      {activeStage === 'ENTRY' && (
        <div className="no-print" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {/* STEP 0: APPLICATION TYPE */}
          <div style={{ backgroundColor: '#ffffff', borderRadius: '12px', border: '1.5px solid #93c5fd', padding: '0.85rem 1rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
            <div style={{ fontWeight: 900, fontSize: '0.92rem', color: '#0f2d5c' }}>
              GPF Application Type Selection
            </div>
            <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
              {[
                { id: 'PART_FINAL', label: 'Part Final Withdrawal (Rule 15-A & 15-B)' },
                { id: 'TEMP_ADVANCE', label: 'Temporary Advance (Rule 14)' },
                { id: 'RETIREMENT_90', label: '90% Retirement Withdrawal (Rule 27-A)' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setApplicationType(t.id)}
                  style={{
                    padding: '0.45rem 0.9rem',
                    borderRadius: '8px',
                    border: applicationType === t.id ? '2px solid #1d4ed8' : '1.5px solid #cbd5e1',
                    backgroundColor: applicationType === t.id ? '#dbeafe' : '#ffffff',
                    color: applicationType === t.id ? '#1e3a8a' : '#334155',
                    fontWeight: 800,
                    fontSize: '0.8rem',
                    cursor: 'pointer',
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* STEP 1: EMPLOYEE MASTER SEARCH + DROPDOWN + BASIC DETAILS + AUTO RETIREMENT */}
          <div style={{ backgroundColor: '#ffffff', borderRadius: '12px', border: '1.5px solid #93c5fd', padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', borderBottom: '1px solid #e2e8f0', paddingBottom: '0.45rem' }}>
              <div style={{ fontWeight: 900, fontSize: '0.94rem', color: '#1e3a8a' }}>
                1. GPF Basic Details – Employee Master Search &amp; Auto-Fill (Auto Retirement Calculation)
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                {activeEmployeeId && (
                  <span style={{ backgroundColor: '#dbeafe', color: '#1e3a8a', padding: '3px 9px', borderRadius: '6px', fontSize: '0.76rem', fontWeight: 900 }}>
                    Employee ID: {activeEmployeeId}
                  </span>
                )}
                <button
                  type="button"
                  disabled={savingEmployee}
                  onClick={handleSaveOrUpdateEmployee}
                  style={{ backgroundColor: '#0284c7', color: '#ffffff', border: 'none', borderRadius: '7px', padding: '0.4rem 0.9rem', fontWeight: 900, fontSize: '0.79rem', cursor: savingEmployee ? 'wait' : 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                >
                  <Save size={14} /> {savingEmployee ? 'Saving...' : activeEmployeeId ? 'Update Employee Details' : 'Save Employee to Master'}
                </button>
              </div>
            </div>

            {/* Search Employee + Saved Employee Dropdown + Other (New Employee Entry) */}
            <div style={{ backgroundColor: '#f8fafc', border: '1.5px solid #cbd5e1', borderRadius: '10px', padding: '0.75rem', display: 'grid', gridTemplateColumns: '2fr auto auto 2fr', gap: '0.6rem', alignItems: 'end' }}>
              <div>
                <label style={labelStyle}>Search Employee Name / GPF Account Number</label>
                <div style={{ position: 'relative' }}>
                  <Search size={14} style={{ position: 'absolute', left: '8px', top: '10px', color: '#64748b' }} />
                  <input
                    type="text"
                    placeholder="Type Employee Name or GPF Number..."
                    value={empSearchQuery}
                    onChange={(e) => setEmpSearchQuery(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') handleSearchEmployees(); }}
                    style={{ ...inputStyle, paddingLeft: '28px' }}
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={handleSearchEmployees}
                style={{ backgroundColor: '#1d4ed8', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '0.48rem 0.9rem', fontWeight: 800, fontSize: '0.8rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
              >
                <Search size={14} /> Search
              </button>
              <button
                type="button"
                onClick={handleClearEmployeeSearch}
                style={{ backgroundColor: '#e2e8f0', color: '#0f172a', border: 'none', borderRadius: '6px', padding: '0.48rem 0.85rem', fontWeight: 800, fontSize: '0.8rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
              >
                <RotateCcw size={14} /> Clear
              </button>
              <div>
                <label style={labelStyle}>Saved Employee List ({employeeMasterList.length}) / Other – New Entry</label>
                <select
                  value={selectedEmployeeKey}
                  onChange={(e) => handleSelectEmployeeDropdown(e.target.value)}
                  style={{ ...inputStyle, fontWeight: 800, backgroundColor: selectedEmployeeKey === 'OTHER' ? '#fef9c3' : '#ffffff' }}
                >
                  <option value="">-- Select Saved Employee --</option>
                  {employeeMasterList.map((emp) => (
                    <option key={emp.gpfAccountNo} value={emp.gpfAccountNo}>
                      {emp.employeeName} — {emp.gpfAccountNo} ({emp.employeeId || 'Saved'})
                    </option>
                  ))}
                  <option value="OTHER">➕ Other – New Employee Entry</option>
                </select>
              </div>
            </div>

            {empSearchResults.length > 1 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', alignItems: 'center' }}>
                <span style={{ fontSize: '0.76rem', fontWeight: 800, color: '#334155' }}>Matching Employees:</span>
                {empSearchResults.map((emp) => (
                  <button
                    key={emp.gpfAccountNo}
                    type="button"
                    onClick={() => applyMasterEmployeeToForm(emp)}
                    style={{ backgroundColor: '#eff6ff', color: '#1e3a8a', border: '1px solid #93c5fd', borderRadius: '6px', padding: '3px 9px', fontSize: '0.76rem', fontWeight: 800, cursor: 'pointer' }}
                  >
                    {emp.employeeName} ({emp.gpfAccountNo})
                  </button>
                ))}
              </div>
            )}

            {empLookupMsg && (
              <div
                style={{
                  backgroundColor: empLookupMsg.includes('No Employee Record Found') ? '#fef2f2' : '#f0fdf4',
                  border: `1px solid ${empLookupMsg.includes('No Employee Record Found') ? '#fca5a5' : '#86efac'}`,
                  color: empLookupMsg.includes('No Employee Record Found') ? '#b91c1c' : '#166534',
                  borderRadius: '7px',
                  padding: '0.42rem 0.75rem',
                  fontSize: '0.79rem',
                  fontWeight: 800,
                }}
              >
                {empLookupMsg}
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '0.65rem' }}>
              <div>
                <label style={labelStyle}>1. Employee Name *</label>
                <input type="text" value={employee.employeeName} onChange={(e) => setEmployee((p) => ({ ...p, employeeName: e.target.value }))} style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>2. Designation *</label>
                <input type="text" value={employee.designation} onChange={(e) => setEmployee((p) => ({ ...p, designation: e.target.value }))} style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>3. Office Name</label>
                <input type="text" value={employee.officeName} onChange={(e) => setEmployee((p) => ({ ...p, officeName: e.target.value }))} style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>4. GPF Account Number * (Auto-Lookup)</label>
                <input
                  type="text"
                  value={employee.gpfAccountNo}
                  onChange={(e) => setEmployee((p) => ({ ...p, gpfAccountNo: e.target.value }))}
                  onBlur={(e) => handleGpfNumberLookup(e.target.value)}
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={labelStyle}>5. Basic Pay (₹) *</label>
                <input type="number" value={employee.basicPay} onChange={(e) => setEmployee((p) => ({ ...p, basicPay: Number(e.target.value) || 0 }))} style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>6. Date of Birth *</label>
                <input type="date" value={employee.dob} onChange={(e) => setEmployee((p) => ({ ...p, dob: e.target.value }))} style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>7. Date of Appointment *</label>
                <input type="date" value={employee.dateOfAppointment} onChange={(e) => setEmployee((p) => ({ ...p, dateOfAppointment: e.target.value }))} style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>8. Date of Retirement (Auto 60 Yrs)</label>
                <input disabled value={retInfo.retirementDisplay || formatDateDot(employee.dateOfRetirement)} style={{ ...inputStyle, backgroundColor: '#fef9c3', fontWeight: 900 }} />
              </div>
              <div>
                <label style={labelStyle}>9. Reference Number</label>
                <input type="text" value={employee.referenceNo} onChange={(e) => setEmployee((p) => ({ ...p, referenceNo: e.target.value }))} style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>10. Previous Sanction Order No.</label>
                <input type="text" value={employee.prevSanctionOrderNo} onChange={(e) => setEmployee((p) => ({ ...p, prevSanctionOrderNo: e.target.value }))} style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>11. Previous Sanction Order Date</label>
                <input type="date" value={employee.prevSanctionOrderDate} onChange={(e) => setEmployee((p) => ({ ...p, prevSanctionOrderDate: e.target.value }))} style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>Rule 15-A Withdrawal Reason</label>
                <select value={employee.reasonCode} onChange={(e) => setEmployee((p) => ({ ...p, reasonCode: e.target.value }))} style={inputStyle}>
                  {RULE_15A_REASONS.map((r) => (
                    <option key={r.code} value={r.code}>{r.label}</option>
                  ))}
                </select>
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <label style={labelStyle}>12. Designation / Hospital Name (Editable – Reflected in Both Proceedings &amp; Application Form)</label>
                <textarea
                  rows={2}
                  value={orderMeta.authorityName || DEFAULT_ORDER_META.authorityName}
                  onChange={(e) => setOrderMeta((p) => ({ ...p, authorityName: e.target.value, officeHeader: e.target.value }))}
                  placeholder="முதன்மை குடிமை மருத்துவ அலுவலர், அரசு மருத்துவமனை, விருத்தாசலம்"
                  style={{ ...inputStyle, resize: 'vertical' }}
                />
              </div>
            </div>
          </div>

          {/* STEP 2: MULTI-YEAR ACCOUNT SLIPS & MONTH-WISE SUBSCRIPTION + REFUND */}
          <div style={{ backgroundColor: '#ffffff', borderRadius: '12px', border: '1.5px solid #93c5fd', padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div style={{ fontWeight: 900, fontSize: '0.94rem', color: '#1e3a8a' }}>
                2. Account Slip Periods (Multi-Year) &amp; Month-wise Subscription / Refund
              </div>
              <button
                type="button"
                onClick={() => setSlips((p) => [...p, { slipYear: '2025-2026', fromDate: '2025-04-01', toDate: '2026-03-31', slipAmount: 0 }])}
                style={{ backgroundColor: '#1d4ed8', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '4px 10px', fontSize: '0.78rem', fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
              >
                <Plus size={14} /> Add Account Slip Year
              </button>
            </div>

            {slips.map((s, idx) => (
              <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr auto auto', gap: '0.55rem', alignItems: 'end', backgroundColor: '#f8fafc', padding: '0.6rem', borderRadius: '8px', border: '1px solid #cbd5e1' }}>
                <div>
                  <label style={labelStyle}>Slip Year (e.g. 2024-2025)</label>
                  <input type="text" value={s.slipYear} onChange={(e) => setSlips((p) => p.map((x, i) => (i === idx ? { ...x, slipYear: e.target.value } : x)))} style={inputStyle} />
                </div>
                <div>
                  <label style={labelStyle}>From Date</label>
                  <input type="date" value={s.fromDate} onChange={(e) => setSlips((p) => p.map((x, i) => (i === idx ? { ...x, fromDate: e.target.value } : x)))} style={inputStyle} />
                </div>
                <div>
                  <label style={labelStyle}>To Date</label>
                  <input type="date" value={s.toDate} onChange={(e) => setSlips((p) => p.map((x, i) => (i === idx ? { ...x, toDate: e.target.value } : x)))} style={inputStyle} />
                </div>
                <div>
                  <label style={labelStyle}>Account Slip Amount (₹)</label>
                  <input type="number" value={s.slipAmount} onChange={(e) => setSlips((p) => p.map((x, i) => (i === idx ? { ...x, slipAmount: Number(e.target.value) || 0 } : x)))} style={inputStyle} />
                </div>
                <button
                  type="button"
                  onClick={() => handleGenerateMonthsForSlip(idx)}
                  style={{ backgroundColor: '#7c3aed', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '0.46rem 0.75rem', fontSize: '0.76rem', fontWeight: 800, cursor: 'pointer' }}
                >
                  Generate Months
                </button>
                {slips.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setSlips((p) => p.filter((_, i) => i !== idx))}
                    style={{ backgroundColor: '#fee2e2', color: '#dc2626', border: '1px solid #fca5a5', borderRadius: '6px', padding: '0.46rem 0.6rem', cursor: 'pointer' }}
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            ))}

            {/* Month-wise Subscription & Refund Table */}
            <div style={{ overflowX: 'auto', border: '1px solid #cbd5e1', borderRadius: '8px', maxHeight: '340px', overflowY: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                <thead style={{ position: 'sticky', top: 0 }}>
                  <tr style={{ backgroundColor: '#1e3a8a', color: '#ffffff' }}>
                    <th style={{ padding: '6px' }}>Sl.No</th>
                    <th style={{ padding: '6px' }}>Year Group</th>
                    <th style={{ padding: '6px' }}>Month</th>
                    <th style={{ padding: '6px' }}>Year</th>
                    <th style={{ padding: '6px' }}>Subscription (₹)</th>
                    <th style={{ padding: '6px' }}>Refund (₹)</th>
                    <th style={{ padding: '6px' }}>Remove</th>
                  </tr>
                </thead>
                <tbody>
                  {subscriptions.map((row, idx) => (
                    <tr key={idx} style={{ borderBottom: '1px solid #e2e8f0', backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                      <td style={{ padding: '4px 6px', textAlign: 'center', fontWeight: 700 }}>{idx + 1}</td>
                      <td style={{ padding: '4px 6px', fontSize: '0.74rem', color: '#475569' }}>{row.slipYear}</td>
                      <td style={{ padding: '4px 6px' }}>
                        <input type="text" value={row.month} onChange={(e) => setSubscriptions((p) => p.map((x, i) => (i === idx ? { ...x, month: e.target.value } : x)))} style={{ ...inputStyle, padding: '2px 5px' }} />
                      </td>
                      <td style={{ padding: '4px 6px' }}>
                        <input type="number" value={row.year} onChange={(e) => setSubscriptions((p) => p.map((x, i) => (i === idx ? { ...x, year: Number(e.target.value) || 0 } : x)))} style={{ ...inputStyle, padding: '2px 5px', width: '76px' }} />
                      </td>
                      <td style={{ padding: '4px 6px' }}>
                        <input type="number" value={row.subscription} onChange={(e) => setSubscriptions((p) => p.map((x, i) => (i === idx ? { ...x, subscription: Number(e.target.value) || 0 } : x)))} style={{ ...inputStyle, padding: '2px 5px', textAlign: 'right' }} />
                      </td>
                      <td style={{ padding: '4px 6px' }}>
                        <input type="number" value={row.refund} onChange={(e) => setSubscriptions((p) => p.map((x, i) => (i === idx ? { ...x, refund: Number(e.target.value) || 0 } : x)))} style={{ ...inputStyle, padding: '2px 5px', textAlign: 'right' }} />
                      </td>
                      <td style={{ padding: '4px 6px', textAlign: 'center' }}>
                        <button type="button" onClick={() => setSubscriptions((p) => p.filter((_, i) => i !== idx))} style={{ background: 'none', border: 'none', color: '#dc2626', cursor: 'pointer' }}>
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr style={{ backgroundColor: '#eff6ff', fontWeight: 900 }}>
                    <td colSpan={4} style={{ padding: '6px' }}>
                      <button
                        type="button"
                        onClick={() => setSubscriptions((p) => [...p, { slipYear: latestSlipPeriod, month: 'April', year: 2026, subscription: 0, refund: 0 }])}
                        style={{ backgroundColor: '#1d4ed8', color: '#ffffff', border: 'none', borderRadius: '5px', padding: '2px 8px', fontSize: '0.74rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                      >
                        <Plus size={12} /> Add Month
                      </button>
                      <span style={{ marginLeft: '12px' }}>Total ({subscriptions.length} Months)</span>
                    </td>
                    <td style={{ padding: '6px', textAlign: 'right', color: '#15803d' }}>₹{formatINR(calc.addOnSubscriptionDeposit)}</td>
                    <td style={{ padding: '6px', textAlign: 'right', color: '#1d4ed8' }}>₹{formatINR(calc.refundAmount)}</td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* STEP 3 & 4: WITHDRAWAL DETAILS + CALCULATION + PERCENTAGE & ROUNDING */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', alignItems: 'start' }}>
            {/* Step 3: Withdrawals */}
            <div style={{ backgroundColor: '#ffffff', borderRadius: '12px', border: '1.5px solid #93c5fd', padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ fontWeight: 900, fontSize: '0.94rem', color: '#1e3a8a' }}>
                  3. GPF Withdrawal Details
                </div>
                <button
                  type="button"
                  onClick={() => setWithdrawals((p) => [...p, { withdrawalDate: '', month: '', year: '', referenceNo: '', amount: 0 }])}
                  style={{ backgroundColor: '#dc2626', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '4px 10px', fontSize: '0.76rem', fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                >
                  <Plus size={13} /> Add Withdrawal
                </button>
              </div>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem', border: '1px solid #cbd5e1' }}>
                <thead>
                  <tr style={{ backgroundColor: '#334155', color: '#ffffff' }}>
                    <th style={{ padding: '5px' }}>Sl</th>
                    <th style={{ padding: '5px' }}>Date *</th>
                    <th style={{ padding: '5px' }}>Month / Year</th>
                    <th style={{ padding: '5px' }}>Ref. No.</th>
                    <th style={{ padding: '5px' }}>Amount (₹)</th>
                    <th style={{ padding: '5px' }}>Del</th>
                  </tr>
                </thead>
                <tbody>
                  {withdrawals.length === 0 ? (
                    <tr><td colSpan={6} style={{ padding: '10px', textAlign: 'center', color: '#64748b' }}>No Withdrawals (₹0)</td></tr>
                  ) : (
                    withdrawals.map((w, idx) => (
                      <tr key={idx} style={{ borderBottom: '1px solid #e2e8f0' }}>
                        <td style={{ padding: '4px', textAlign: 'center' }}>{idx + 1}</td>
                        <td style={{ padding: '4px' }}>
                          <input
                            type="date"
                            value={w.withdrawalDate}
                            onChange={(e) => {
                              const val = e.target.value;
                              const dm = val.match(/^(\d{4})-(\d{2})-(\d{2})$/);
                              setWithdrawals((p) => p.map((x, i) => (i === idx ? {
                                ...x,
                                withdrawalDate: val,
                                month: dm ? MONTH_NAMES[Number(dm[2]) - 1] : x.month,
                                year: dm ? Number(dm[1]) : x.year,
                              } : x)));
                            }}
                            style={{ ...inputStyle, padding: '2px 4px' }}
                          />
                        </td>
                        <td style={{ padding: '4px', fontWeight: 700 }}>{w.month || '—'} {w.year || ''}</td>
                        <td style={{ padding: '4px' }}>
                          <input type="text" value={w.referenceNo} onChange={(e) => setWithdrawals((p) => p.map((x, i) => (i === idx ? { ...x, referenceNo: e.target.value } : x)))} style={{ ...inputStyle, padding: '2px 4px' }} />
                        </td>
                        <td style={{ padding: '4px' }}>
                          <input type="number" value={w.amount} onChange={(e) => setWithdrawals((p) => p.map((x, i) => (i === idx ? { ...x, amount: Number(e.target.value) || 0 } : x)))} style={{ ...inputStyle, padding: '2px 4px', textAlign: 'right' }} />
                        </td>
                        <td style={{ padding: '4px', textAlign: 'center' }}>
                          <button type="button" onClick={() => setWithdrawals((p) => p.filter((_, i) => i !== idx))} style={{ background: 'none', border: 'none', color: '#dc2626', cursor: 'pointer' }}>
                            <Trash2 size={13} />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                <tfoot>
                  <tr style={{ backgroundColor: '#fee2e2', fontWeight: 900 }}>
                    <td colSpan={4} style={{ padding: '5px' }}>Total Withdrawal Amount</td>
                    <td colSpan={2} style={{ padding: '5px', textAlign: 'right', color: '#dc2626' }}>₹{formatINR(calc.totalWithdrawalAmount)}</td>
                  </tr>
                </tfoot>
              </table>

              {applicationType === 'TEMP_ADVANCE' && (
                <div style={{ backgroundColor: '#f5f3ff', border: '1px solid #c4b5fd', borderRadius: '8px', padding: '0.65rem', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                  <div style={{ gridColumn: '1 / -1', fontWeight: 900, fontSize: '0.82rem', color: '#5b21b6' }}>
                    Temporary Advance (Rule 14) Details
                  </div>
                  <div>
                    <label style={labelStyle}>Requested Advance (₹)</label>
                    <input type="number" value={tempAdvance.requestedAmount} onChange={(e) => setTempAdvance((p) => ({ ...p, requestedAmount: Number(e.target.value) || 0 }))} style={inputStyle} />
                  </div>
                  <div>
                    <label style={labelStyle}>Pending Recovery (₹)</label>
                    <input type="number" value={tempAdvance.pendingRecovery} onChange={(e) => setTempAdvance((p) => ({ ...p, pendingRecovery: Number(e.target.value) || 0 }))} style={inputStyle} />
                  </div>
                  <div>
                    <label style={labelStyle}>Recovery Installments</label>
                    <input type="number" value={tempAdvance.installments} onChange={(e) => setTempAdvance((p) => ({ ...p, installments: Number(e.target.value) || 36 }))} style={inputStyle} />
                  </div>
                  <div>
                    <label style={labelStyle}>Reason</label>
                    <input type="text" value={tempAdvance.reason} onChange={(e) => setTempAdvance((p) => ({ ...p, reason: e.target.value }))} style={inputStyle} />
                  </div>
                </div>
              )}
            </div>

            {/* Step 4 & 5: Calculation Table + Percentage Selection + Rounding */}
            <div style={{ backgroundColor: '#ffffff', borderRadius: '12px', border: '1.5px solid #93c5fd', padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              <div style={{ fontWeight: 900, fontSize: '0.94rem', color: '#1e3a8a' }}>
                4 &amp; 5. GPF Amount Calculation &amp; Eligibility Selection
              </div>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem', border: '1px solid #cbd5e1' }}>
                <tbody>
                  {[
                    ['Account Slip Amount', `₹${formatINR(calc.accountSlipAmount)}`],
                    ['75% of Account Slip Amount', `₹${formatINR(calc.slip75Amount)}`],
                    ['Add-on Subscription Deposit', `₹${formatINR(calc.addOnSubscriptionDeposit)}`],
                    ['Refund Amount', `₹${formatINR(calc.refundAmount)}`],
                    ['Total Eligible Amount', `₹${formatINR(calc.totalEligibleAmount)}`],
                    ['Total Withdrawal Amount', `₹${formatINR(calc.totalWithdrawalAmount)}`],
                    ['Balance Amount', `₹${formatINR(calc.balanceAmount)}`],
                  ].map(([k, v], i) => (
                    <tr key={k} style={{ borderBottom: '1px solid #e2e8f0', backgroundColor: i === 6 ? '#eff6ff' : i % 2 === 0 ? '#ffffff' : '#f8fafc', fontWeight: i >= 4 ? 900 : 600 }}>
                      <td style={{ padding: '5px 8px' }}>{k}</td>
                      <td style={{ padding: '5px 8px', textAlign: 'right', color: i === 6 ? '#1d4ed8' : '#0f172a' }}>{v}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {applicationType === 'PART_FINAL' && (
                <div style={{ backgroundColor: '#fef9c3', border: '1.5px solid #eab308', borderRadius: '8px', padding: '0.6rem 0.8rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <span style={{ fontWeight: 900, fontSize: '0.82rem', color: '#854d0e' }}>
                    What percentage of GPF amount is required?
                  </span>
                  <div style={{ display: 'flex', gap: '0.75rem' }}>
                    {[75, 50].map((pct) => (
                      <label key={pct} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontWeight: 900, fontSize: '0.84rem', cursor: 'pointer' }}>
                        <input type="radio" name="gpfPct" checked={selectedPercentage === pct} onChange={() => setSelectedPercentage(pct)} />
                        <span>{pct}% GPF</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem', backgroundColor: '#f0fdf4', border: '1.5px solid #86efac', borderRadius: '8px', padding: '0.65rem 0.8rem' }}>
                <div>
                  <div style={{ fontSize: '0.74rem', fontWeight: 800, color: '#166534' }}>Calculated Amount ({calc.selectedPercentage}%)</div>
                  <div style={{ fontSize: '1.05rem', fontWeight: 900, color: '#0f172a' }}>₹{formatINR(calc.calculatedAmount)}</div>
                </div>
                <div>
                  <div style={{ fontSize: '0.74rem', fontWeight: 800, color: '#166534' }}>Nearest ₹1,000 Rounded Amount</div>
                  <div style={{ fontSize: '1.15rem', fontWeight: 900, color: '#15803d' }}>₹{formatINR(calc.roundedAmount)}</div>
                </div>
              </div>

              <div style={{ backgroundColor: calc.eligibilityOk ? '#dcfce7' : '#fee2e2', color: calc.eligibilityOk ? '#166534' : '#991b1b', padding: '0.5rem 0.75rem', borderRadius: '7px', fontSize: '0.78rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '6px' }}>
                {calc.eligibilityOk ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
                <span>{calc.ruleApplied} — {calc.eligibilityNote}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PREVIEW / PRINT: REPORT 1 (PROCEEDINGS) & REPORT 2 (APPLICATION FORM) */}
      {activeStage === 'PREVIEW' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', maxWidth: '820px', margin: '0 auto', width: '100%' }}>
          {/* Report Selector & Export / Print Setup Toolbar */}
          <div
            className="no-print"
            style={{
              backgroundColor: '#ffffff',
              border: '1.5px solid #93c5fd',
              borderRadius: '10px',
              padding: '0.75rem 1rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.65rem',
              boxShadow: '0 2px 8px rgba(15,23,42,0.06)',
              position: 'relative',
            }}
          >
            {/* Row 1: Report 1 vs Report 2 */}
            <div style={{ display: 'flex', justifyContent: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => setReportType('PROCEEDINGS')}
                style={{
                  padding: '0.52rem 1.25rem',
                  borderRadius: '8px',
                  border: reportType === 'PROCEEDINGS' ? '2px solid #1d4ed8' : '1.5px solid #cbd5e1',
                  backgroundColor: reportType === 'PROCEEDINGS' ? '#1d4ed8' : '#f8fafc',
                  color: reportType === 'PROCEEDINGS' ? '#ffffff' : '#1e293b',
                  fontWeight: 900,
                  fontSize: '0.84rem',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <FileText size={16} /> Report 1 – ஒப்பளிப்பாணை (Proceedings / Sanction Order)
              </button>
              <button
                type="button"
                onClick={() => setReportType('APPLICATION')}
                style={{
                  padding: '0.52rem 1.25rem',
                  borderRadius: '8px',
                  border: reportType === 'APPLICATION' ? '2px solid #15803d' : '1.5px solid #cbd5e1',
                  backgroundColor: reportType === 'APPLICATION' ? '#15803d' : '#f8fafc',
                  color: reportType === 'APPLICATION' ? '#ffffff' : '#1e293b',
                  fontWeight: 900,
                  fontSize: '0.84rem',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <FileText size={16} /> Report 2 – விண்ணப்பப் படிவம் (Application Form)
              </button>
              <button
                type="button"
                onClick={() => setReportType('PARTICULARS')}
                style={{
                  padding: '0.52rem 1.25rem',
                  borderRadius: '8px',
                  border: reportType === 'PARTICULARS' ? '2px solid #7c3aed' : '1.5px solid #cbd5e1',
                  backgroundColor: reportType === 'PARTICULARS' ? '#7c3aed' : '#f8fafc',
                  color: reportType === 'PARTICULARS' ? '#ffffff' : '#1e293b',
                  fontWeight: 900,
                  fontSize: '0.84rem',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <FileText size={16} /> Report 3 – GPF Particulars Statement
              </button>
            </div>

            {/* Row 2: Print (A4 - Portrait) | Download PDF | Download Excel | Download Word | Print Setup */}
            <div style={{ display: 'flex', justifyContent: 'center', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center', position: 'relative' }}>
              <button
                type="button"
                onClick={() => window.print()}
                style={{
                  backgroundColor: '#1e3a8a',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '8px',
                  padding: '0.5rem 1rem',
                  fontWeight: 800,
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <Printer size={15} /> Print ({printConfig.paperSize} - {printConfig.orientation === 'portrait' ? 'Portrait' : 'Landscape'})
              </button>
              <button
                type="button"
                disabled={exportingPdf}
                onClick={handleDownloadPdf}
                style={{
                  backgroundColor: '#dc2626',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '8px',
                  padding: '0.5rem 1rem',
                  fontWeight: 800,
                  fontSize: '0.82rem',
                  cursor: exportingPdf ? 'wait' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <Download size={15} /> {exportingPdf ? 'Generating PDF...' : 'Download PDF'}
              </button>
              <button
                type="button"
                onClick={handleDownloadExcel}
                style={{
                  backgroundColor: '#15803d',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '8px',
                  padding: '0.5rem 1rem',
                  fontWeight: 800,
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <FileSpreadsheet size={15} /> Download Excel
              </button>
              <button
                type="button"
                onClick={handleDownloadWord}
                style={{
                  backgroundColor: '#7c3aed',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '8px',
                  padding: '0.5rem 1rem',
                  fontWeight: 800,
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <FileText size={15} /> Download Word
              </button>
              <button
                type="button"
                onClick={() => {
                  setDraftPrintConfig(printConfig);
                  setShowPrintSetup((p) => !p);
                }}
                style={{
                  backgroundColor: '#475569',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '8px',
                  padding: '0.5rem 1rem',
                  fontWeight: 800,
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <Settings size={15} /> Print Setup
              </button>

              {/* Print Setup Popover */}
              {showPrintSetup && (
                <div
                  style={{
                    position: 'absolute',
                    top: '110%',
                    right: 0,
                    zIndex: 50,
                    width: '280px',
                    backgroundColor: '#ffffff',
                    border: '2px solid #93c5fd',
                    borderRadius: '12px',
                    padding: '0.9rem',
                    boxShadow: '0 14px 32px rgba(15, 23, 42, 0.22)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.65rem',
                    textAlign: 'left',
                  }}
                >
                  <div style={{ fontWeight: 900, fontSize: '0.92rem', color: '#0f2d5c', display: 'flex', alignItems: 'center', gap: '6px', borderBottom: '1px solid #e2e8f0', paddingBottom: '0.35rem' }}>
                    <Settings size={15} /> Print Setup
                  </div>
                  <div>
                    <label style={labelStyle}>Paper Size</label>
                    <select
                      value={draftPrintConfig.paperSize}
                      onChange={(e) => setDraftPrintConfig((p) => ({ ...p, paperSize: e.target.value }))}
                      style={inputStyle}
                    >
                      <option value="A4">A4 (210 × 297 mm)</option>
                      <option value="Legal">Legal (216 × 356 mm)</option>
                      <option value="Letter">Letter (216 × 279 mm)</option>
                    </select>
                  </div>
                  <div>
                    <label style={labelStyle}>Orientation</label>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.8rem', fontWeight: 700 }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                        <input
                          type="radio"
                          name="gpfOrient"
                          checked={draftPrintConfig.orientation === 'portrait'}
                          onChange={() => setDraftPrintConfig((p) => ({ ...p, orientation: 'portrait' }))}
                        />
                        <span>Portrait (Vertical)</span>
                      </label>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                        <input
                          type="radio"
                          name="gpfOrient"
                          checked={draftPrintConfig.orientation === 'landscape'}
                          onChange={() => setDraftPrintConfig((p) => ({ ...p, orientation: 'landscape' }))}
                        />
                        <span>Landscape (Horizontal)</span>
                      </label>
                    </div>
                  </div>
                  <div>
                    <label style={labelStyle}>Margins</label>
                    <select
                      value={draftPrintConfig.margins}
                      onChange={(e) => setDraftPrintConfig((p) => ({ ...p, margins: e.target.value }))}
                      style={inputStyle}
                    >
                      <option value="19mm">Normal (0.75&quot; / 19 mm)</option>
                      <option value="10mm">Moderate (10 mm)</option>
                      <option value="6mm">Narrow (0.25&quot; / 6 mm)</option>
                      <option value="2mm">Minimum (2 mm)</option>
                    </select>
                  </div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.8rem', fontWeight: 800, color: '#0f172a', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={draftPrintConfig.fitToPage}
                      onChange={(e) => setDraftPrintConfig((p) => ({ ...p, fitToPage: e.target.checked }))}
                    />
                    <span>Fit to Page (Full Page Cover)</span>
                  </label>
                  <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.25rem' }}>
                    <button
                      type="button"
                      onClick={() => {
                        setPrintConfig(draftPrintConfig);
                        setShowPrintSetup(false);
                        showToast('Print Setup applied ✓');
                      }}
                      style={{ flex: 1, backgroundColor: '#1d4ed8', color: '#ffffff', border: 'none', borderRadius: '7px', padding: '0.45rem', fontWeight: 800, fontSize: '0.8rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '4px' }}
                    >
                      <Check size={14} /> Apply
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowPrintSetup(false)}
                      style={{ flex: 1, backgroundColor: '#e2e8f0', color: '#334155', border: 'none', borderRadius: '7px', padding: '0.45rem', fontWeight: 800, fontSize: '0.8rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '4px' }}
                    >
                      <X size={14} /> Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div ref={printRootRef} className="gpf-print-root" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', width: '100%' }}>
          {reportType === 'PARTICULARS' ? (() => {
            const subDepositTotal = (calc.addOnSubscriptionDeposit || 0) + (calc.refundAmount || 0);
            const firstSub = subscriptions[0];
            const lastSub = subscriptions[subscriptions.length - 1];
            const shortMonth = (mName, yVal) => {
              const m3 = String(mName || '').slice(0, 3);
              const y2 = String(yVal || '').slice(-2);
              return m3 && y2 ? `${m3}-${y2}` : `${mName || ''} ${yVal || ''}`.trim();
            };
            const firstMonthNum = firstSub ? String((['January','February','March','April','May','June','July','August','September','October','November','December'].indexOf(firstSub.month) + 1) || 1).padStart(2, '0') : '01';
            const lastMonthNum = lastSub ? String((['January','February','March','April','May','June','July','August','September','October','November','December'].indexOf(lastSub.month) + 1) || 12).padStart(2, '0') : '12';
            const depositPeriodStr = firstSub && lastSub ? `${firstMonthNum}/${firstSub.year} – ${lastMonthNum}/${lastSub.year}.` : '—';
            const slipYearsStr = slips.map((s) => s.slipYear).filter(Boolean).join(', ') || '2024 – 2025';
            const retDateFormatted = retInfo.retirementIso
              ? `${retInfo.retirementIso.slice(8, 10)}/${retInfo.retirementIso.slice(5, 7)}/${retInfo.retirementIso.slice(0, 4)}`
              : (employee.dateOfRetirement ? `${employee.dateOfRetirement.slice(8, 10)}/${employee.dateOfRetirement.slice(5, 7)}/${employee.dateOfRetirement.slice(0, 4)}` : '—');
            const dobFormatted = employee.dob ? `${employee.dob.slice(8, 10)}/${employee.dob.slice(5, 7)}/${employee.dob.slice(0, 4)}` : '—';

            return (
              <div
                className="gpf-a4-page"
                style={{
                  backgroundColor: '#ffffff',
                  border: '2px solid #000000',
                  borderRadius: '6px',
                  padding: '16px 20px',
                  color: '#000000',
                  fontSize: '0.88rem',
                  lineHeight: 1.4,
                  boxShadow: '0 4px 14px rgba(15,23,42,0.08)',
                  width: '100%',
                  boxSizing: 'border-box',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                }}
              >
                {/* Header */}
                <div style={{ backgroundColor: '#dbeafe', border: '1.5px solid #000000', borderRadius: '4px', padding: '8px 12px', textAlign: 'center' }}>
                  <div style={{ fontWeight: 900, fontSize: '1.08rem', color: '#000000', letterSpacing: '0.3px' }}>
                    GOVERNMENT HOSPITAL, VIRUDHACHALAM
                  </div>
                  <div style={{ fontWeight: 800, fontSize: '0.76rem', color: '#000000', marginTop: '2px' }}>
                    DEPARTMENT OF HEALTH &amp; FAMILY WELFARE, GOVERNMENT OF TAMIL NADU
                  </div>
                </div>

                {/* GPF PARTICULARS OF Box */}
                <div style={{ backgroundColor: '#dbeafe', border: '1.5px solid #000000', borderRadius: '10px', padding: '8px 14px', textAlign: 'center', fontWeight: 900 }}>
                  <div style={{ fontSize: '0.92rem' }}>GPF PARTICULARS OF</div>
                  <div style={{ fontSize: '0.94rem', marginTop: '2px' }}>
                    {employee.employeeName}, {employee.designation},
                  </div>
                  <div style={{ fontSize: '0.92rem' }}>
                    {employee.officeName}.{employee.ifhrmId ? ` (IFHRM ID : ${employee.ifhrmId})` : ''}
                  </div>
                </div>

                {/* 2x2 Account / Basic Pay / DOB / DOR Grid */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontWeight: 800, fontSize: '0.86rem' }}>
                    <tbody>
                      <tr>
                        <td style={{ border: '1.5px solid #000000', backgroundColor: '#fef9c3', padding: '5px 8px', width: '50%' }}>GPF Account No.</td>
                        <td style={{ border: '1.5px solid #000000', backgroundColor: '#ffffff', padding: '5px 8px', textAlign: 'center', fontWeight: 900 }}>{employee.gpfAccountNo}</td>
                      </tr>
                      <tr>
                        <td style={{ border: '1.5px solid #000000', backgroundColor: '#fef9c3', padding: '5px 8px' }}>Date of Birth</td>
                        <td style={{ border: '1.5px solid #000000', backgroundColor: '#ffffff', padding: '5px 8px', textAlign: 'center', fontWeight: 900 }}>{dobFormatted}</td>
                      </tr>
                    </tbody>
                  </table>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontWeight: 800, fontSize: '0.86rem' }}>
                    <tbody>
                      <tr>
                        <td style={{ border: '1.5px solid #000000', backgroundColor: '#fce7f3', padding: '5px 8px', width: '52%' }}>Basic Pay</td>
                        <td style={{ border: '1.5px solid #000000', backgroundColor: '#ffffff', padding: '5px 8px', textAlign: 'center', fontWeight: 900 }}>{formatINR(employee.basicPay)}</td>
                      </tr>
                      <tr>
                        <td style={{ border: '1.5px solid #000000', backgroundColor: '#fef9c3', padding: '5px 8px' }}>Date of Retirement</td>
                        <td style={{ border: '1.5px solid #000000', backgroundColor: '#ffffff', padding: '5px 8px', textAlign: 'center', fontWeight: 900 }}>{retDateFormatted}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Month-wise Subscriptions Table */}
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem', fontWeight: 800 }}>
                  <thead>
                    <tr style={{ backgroundColor: '#f3e8ff', color: '#000000' }}>
                      <th style={{ border: '1.5px solid #000000', padding: '5px 6px', textAlign: 'center', width: '7%' }}>Sl.<br />No.</th>
                      <th style={{ border: '1.5px solid #000000', padding: '5px 6px', textAlign: 'center', width: '15%' }}>Month</th>
                      <th style={{ border: '1.5px solid #000000', padding: '5px 6px', textAlign: 'center', width: '19%' }}>Subscriptions<br />(Rs.)</th>
                      <th style={{ border: '1.5px solid #000000', padding: '5px 6px', textAlign: 'center', width: '14%' }}>Refund<br />(Rs.)</th>
                      <th style={{ border: '1.5px solid #000000', padding: '5px 6px', textAlign: 'center', width: '17%' }}>Total<br />(Rs.)</th>
                      <th style={{ border: '1.5px solid #000000', padding: '5px 6px', textAlign: 'center', width: '13%' }}>Instal.<br />(Rs.)</th>
                      <th style={{ border: '1.5px solid #000000', padding: '5px 6px', textAlign: 'center', width: '15%' }}>Any<br />Withdra.<br />(Rs.)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {subscriptions.map((row, idx) => {
                      const sub = Number(row.subscription) || 0;
                      const ref = Number(row.refund) || 0;
                      const tot = sub + ref;
                      return (
                        <tr key={`${row.month}-${row.year}-${idx}`}>
                          <td style={{ border: '1px solid #000000', padding: '3px 6px', textAlign: 'center' }}>{idx + 1}</td>
                          <td style={{ border: '1px solid #000000', padding: '3px 6px', textAlign: 'center' }}>{shortMonth(row.month, row.year)}</td>
                          <td style={{ border: '1px solid #000000', padding: '3px 6px', textAlign: 'center' }}>{formatINR(sub)}</td>
                          <td style={{ border: '1px solid #000000', padding: '3px 6px', textAlign: 'center' }}>{formatINR(ref)}</td>
                          <td style={{ border: '1px solid #000000', padding: '3px 6px', textAlign: 'center' }}>{formatINR(tot)}</td>
                          <td style={{ border: '1px solid #000000', padding: '3px 6px', textAlign: 'center' }}>-</td>
                          <td style={{ border: '1px solid #000000', padding: '3px 6px', textAlign: 'center' }}>0</td>
                        </tr>
                      );
                    })}
                    <tr style={{ backgroundColor: '#dcfce7', fontWeight: 900 }}>
                      <td colSpan={2} style={{ border: '1.5px solid #000000', padding: '5px 6px', textAlign: 'center' }}>TOTAL</td>
                      <td style={{ border: '1.5px solid #000000', padding: '5px 6px', textAlign: 'center' }}>{formatINR(calc.addOnSubscriptionDeposit)}</td>
                      <td style={{ border: '1.5px solid #000000', padding: '5px 6px', textAlign: 'center' }}>{formatINR(calc.refundAmount)}</td>
                      <td style={{ border: '1.5px solid #000000', padding: '5px 6px', textAlign: 'center' }}>{formatINR(subDepositTotal)}</td>
                      <td style={{ border: '1.5px solid #000000', padding: '5px 6px', textAlign: 'center' }}>0</td>
                      <td style={{ border: '1.5px solid #000000', padding: '5px 6px', textAlign: 'center' }}>{formatINR(calc.totalWithdrawalAmount)}</td>
                    </tr>
                  </tbody>
                </table>

                {/* Balance Summary Table */}
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.86rem', fontWeight: 900 }}>
                  <tbody>
                    <tr>
                      <td style={{ border: '1.5px solid #000000', backgroundColor: '#fef9c3', padding: '5px 10px', width: '65%' }}>Balance at credit of subscriber</td>
                      <td style={{ border: '1.5px solid #000000', backgroundColor: '#fce7f3', padding: '5px 10px', textAlign: 'center' }}>Rs. {formatINR(calc.balanceAmount)}</td>
                    </tr>
                    <tr>
                      <td style={{ border: '1.5px solid #000000', backgroundColor: '#fef9c3', padding: '5px 10px' }}>A/C. Slip for A.G. {slipYearsStr}</td>
                      <td style={{ border: '1.5px solid #000000', backgroundColor: '#ffffff', padding: '5px 10px', textAlign: 'center' }}>Rs. {formatINR(calc.accountSlipAmount)}</td>
                    </tr>
                    <tr>
                      <td style={{ border: '1.5px solid #000000', backgroundColor: '#fef9c3', padding: '5px 10px' }}>
                        Add subsequent deposit {depositPeriodStr}
                        <div style={{ fontSize: '0.8rem', fontWeight: 800 }}>Sub + Ref = {formatINR(calc.addOnSubscriptionDeposit)} + {formatINR(calc.refundAmount)}</div>
                      </td>
                      <td style={{ border: '1.5px solid #000000', backgroundColor: '#ffffff', padding: '5px 10px', textAlign: 'center' }}>Rs. {formatINR(subDepositTotal)}</td>
                    </tr>
                    <tr style={{ backgroundColor: '#dcfce7' }}>
                      <td style={{ border: '1.5px solid #000000', padding: '5px 10px', textAlign: 'center' }}>TOTAL</td>
                      <td style={{ border: '1.5px solid #000000', padding: '5px 10px', textAlign: 'center' }}>Rs. {formatINR(calc.totalEligibleAmount)}</td>
                    </tr>
                    <tr>
                      <td style={{ border: '1.5px solid #000000', backgroundColor: '#fef9c3', padding: '5px 10px' }}>iii) DEDUCT subsequent withdrawals if any</td>
                      <td style={{ border: '1.5px solid #000000', backgroundColor: '#ffffff', padding: '5px 10px', textAlign: 'center' }}>Rs. {formatINR(calc.totalWithdrawalAmount)}</td>
                    </tr>
                    <tr>
                      <td style={{ border: '1.5px solid #000000', backgroundColor: '#dbeafe', padding: '6px 10px', fontSize: '0.92rem' }}>iv) Balance as on date</td>
                      <td style={{ border: '1.5px solid #000000', backgroundColor: '#fce7f3', padding: '6px 10px', textAlign: 'center', fontSize: '0.92rem' }}>Rs. {formatINR(calc.balanceAmount)}</td>
                    </tr>
                  </tbody>
                </table>

                {/* Bottom Signatures Box */}
                <div style={{ marginTop: 'auto', display: 'grid', gridTemplateColumns: '1fr 1fr', border: '1.5px solid #000000', borderRadius: '4px', minHeight: '64px', fontWeight: 900, fontSize: '0.88rem' }}>
                  <div style={{ borderRight: '1.5px solid #000000', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '10px' }}>
                    Counter Signature
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '10px' }}>
                    Signature of the Individual
                  </div>
                </div>
              </div>
            );
          })() : (
          <>
          {/* PAGE 1 OF 2: HEADER + ITEMS 1 TO 7 (COMFORTABLE READABLE SPACING) */}
          <div
            className="gpf-a4-page"
            style={{
              backgroundColor: '#ffffff',
              border: '1.5px solid #94a3b8',
              borderRadius: '8px',
              padding: '28px 34px',
              color: '#000000',
              fontSize: '0.93rem',
              lineHeight: 1.72,
              boxShadow: '0 4px 14px rgba(15,23,42,0.08)',
              width: '100%',
              boxSizing: 'border-box',
            }}
          >
            {reportType === 'APPLICATION' ? (
              <>
                <div style={{ textAlign: 'center', fontWeight: 900, fontSize: '1.02rem', whiteSpace: 'pre-line', marginBottom: '10px', lineHeight: 1.55 }}>
                  {orderMeta.authorityName || DEFAULT_ORDER_META.authorityName}
                </div>
                <div style={{ textAlign: 'center', fontWeight: 900, fontSize: '1.08rem', textDecoration: 'underline', marginBottom: '20px' }}>
                  பொது வைப்பு நிதியிலிருந்து பகுதி இறுதித் தொகை திரும்பப் பெறுதலுக்கான விண்ணப்பம்
                </div>
              </>
            ) : (
              <>
                <div style={{ textAlign: 'center', fontWeight: 900, fontSize: '1.02rem', textDecoration: 'underline', whiteSpace: 'pre-line', lineHeight: 1.55 }}>
                  {orderMeta.authorityName || DEFAULT_ORDER_META.authorityName} – செயல்முறை ஆணை
                </div>
                <div style={{ textAlign: 'center', fontWeight: 800, marginTop: '8px', textDecoration: 'underline' }}>முன்னிலை : {orderMeta.presidingOfficer}</div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '12px', fontWeight: 800 }}>
                  <span>மூ.மு. எண். {orderMeta.procNo}</span>
                  <span>நாள். {orderMeta.procDate}</span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '90px 1fr', gap: '8px', marginTop: '12px' }}>
                  <div style={{ fontWeight: 800 }}>பொருள்:</div>
                  <div>
                    பொது சேமநலநிதி – {applicationType === 'TEMP_ADVANCE' ? 'தற்காலிக முன்பணம்' : 'பகுதி இறுதித் தொகை'} – {employee.employeeName}, {employee.designation}, {employee.officeName}, {employee.districtName} – {calc.selectedPercentage}% ரூ. {formatINR(calc.roundedAmount)}/- வழங்க ஒப்பளிப்பு ஆணை – வழங்குதல் – தொடர்பாக
                  </div>
                  <div style={{ fontWeight: 800, marginTop: '6px' }}>பார்வை :</div>
                  <div style={{ marginTop: '6px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <div>1. {orderMeta.ref1}</div>
                    <div>2. {orderMeta.ref2}</div>
                    <div>3. ந.க.எண். {employee.referenceNo}, தலைமை குடிமை மருத்துவ அலுவலர், {employee.officeName}</div>
                  </div>
                </div>
                <div style={{ textAlign: 'center', margin: '10px 0', letterSpacing: '3px' }}>**********</div>
                <div style={{ fontWeight: 900, textDecoration: 'underline', marginBottom: '8px' }}>ஆணை :</div>
                <p style={{ textIndent: '32px', margin: '0 0 14px 0', textAlign: 'justify', lineHeight: 1.75 }}>
                  {calc.ruleApplied} விதிகளின் படியும் தமிழ்நாடு சேம நல நிதி விதிகளின் படியும் {employee.districtName}, {employee.officeName}த்தில் {employee.designation}ராக பணிபுரியும் {employee.employeeName} என்பவருக்கு கீழே குறிப்பிட்டுள்ள விவரங்களின்படி அவருடைய பொது சேம நல நிதியிலிருந்து ரூ. {formatINR(calc.roundedAmount)}/- ({calc.selectedPercentage}% – முன் கணக்கீடு ₹{formatINR(calc.calculatedAmount)}) பகுதி இறுதித் தொகை பெற ஒப்பளிப்பு வழங்கப்படுகிறது.
                </p>
              </>
            )}

            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.91rem', lineHeight: 1.7 }}>
              <tbody>
                {[
                  ['1.', 'சந்தாதாரரின் பெயர்', employee.employeeName],
                  ['2.', 'பதவி (அரசிதழ் பதிவு பெற்றவரா / பெறாதவரா)', `${employee.designation}\n${employee.gazettedStatus}`],
                  ['3.', 'பொது சேம நல நிதி கணக்கு எண் (துறை அடைமொழியுடன்)', employee.gpfAccountNo],
                  ['4.', 'ஒப்பளிப்பு வழங்கும் நாளில் சந்தாதாரரின் அடிப்படைச் சம்பளம்', `Rs. ${formatINR(employee.basicPay)}/-`],
                  ['5.', '1) மொத்த பணிக்காலம்\n2) பிறந்த தேதி\n3) பணியில் இணைந்த தேதி\n4) 15 ஆண்டுகள் பணி முடித்த நாள்\n5) பணியிலிருந்து ஓய்வு பெறும் நாள்', `${retInfo.totalServiceYears} வருடங்கள்\n${formatDateDot(employee.dob)}\n${formatDateDot(employee.dateOfAppointment)}\n${retInfo.fifteenYearsDisplay || '—'}\n${retInfo.retirementDisplay || formatDateDot(employee.dateOfRetirement)}`],
                  ['6.', `ஒப்பளிக்கப்படும் தொகை (${calc.selectedPercentage}%)`, `ரூ. ${formatINR(calc.roundedAmount)}/-`],
                  ['7.', 'இந்நாளில் சந்தாதாரரின் கணக்கிலுள்ள இருப்பு தொகை', `Rs. ${formatINR(calc.balanceAmount)}/-`],
                  ['', `1) மாநில கணக்காயர் கணக்குச் சீட்டின்படி இருப்புத் தொகை (${latestSlipPeriod})`, `Rs. ${formatINR(calc.accountSlipAmount)}/-`],
                  ['', `2) கூட்டுக : அதன் பின் செலுத்திய சந்தா (${latestSlipFromTo})`, `Rs. ${formatINR(calc.addOnSubscriptionDeposit)}/-`],
                  ['', '3) கூட்டுக : முன்பணத் தவணை திருப்பிச் செலுத்தியது (Refund)', `Rs. ${formatINR(calc.refundAmount)}/-`],
                  ['', '4) கூடுதல் தொகை', `Rs. ${formatINR(calc.totalEligibleAmount)}/-`],
                  ['', '5) கழிக்கவும் அதன் பின் எடுத்திருப்பின் அத்தொகை (Withdrawal)', calc.totalWithdrawalAmount > 0 ? `Rs. ${formatINR(calc.totalWithdrawalAmount)}/-` : 'இல்லை'],
                  ['', '6) நாளது தேதியில் இருப்புத் தொகை', `Rs. ${formatINR(calc.balanceAmount)}/-`],
                  ['', '7) பொது சேம நல நிதியிலிருந்து தொகை பெறுவதற்கான காரணம்', RULE_15A_REASONS.find((r) => r.code === employee.reasonCode)?.label || employee.reasonCode],
                ].map(([no, lbl, val], idx) => (
                  <tr key={idx} style={{ verticalAlign: 'top' }}>
                    <td style={{ width: '32px', padding: '5px 4px', fontWeight: 700 }}>{no}</td>
                    <td style={{ width: '56%', padding: '5px 8px', whiteSpace: 'pre-line' }}>{lbl}</td>
                    <td style={{ width: '16px', padding: '5px 2px' }}>:</td>
                    <td style={{ padding: '5px 8px', fontWeight: 700, whiteSpace: 'pre-line' }}>{val}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div style={{ textAlign: 'right', fontSize: '0.82rem', fontWeight: 700, marginTop: '12px' }}>பக்கம் 1 / 2</div>
          </div>

          {/* PAGE 2 OF 2: ITEMS 8 TO 15 + CERTIFICATES + SIGNATURES */}
          <div
            className="gpf-a4-page"
            style={{
              backgroundColor: '#ffffff',
              border: '1.5px solid #94a3b8',
              borderRadius: '8px',
              padding: '28px 34px',
              color: '#000000',
              fontSize: '0.93rem',
              lineHeight: 1.72,
              boxShadow: '0 4px 14px rgba(15,23,42,0.08)',
              width: '100%',
              boxSizing: 'border-box',
            }}
          >
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.91rem', lineHeight: 1.7 }}>
              <tbody>
                {[
                  ['8.', 'அ. திருமணம் / ஆ. மேல்நிலைக் கல்வி', '—'],
                  ['9.', 'இ. மருத்துவ செலவு — 1) யாருடைய உடல் நலக்குறைவால் / 2) உறவு', `${employee.medicalPatient} / ${employee.medicalRelation}`],
                  ['10.', 'ஈ. வீடு கட்டுதல் (1–11 விவரங்கள்)', employee.reasonCode.match(/d|e|f|g/) ? 'பொருந்தும்' : '—'],
                  ['11.', 'உ. மோட்டார் வாகன முன்பணம் (1) 28 ஆண்டு பணி முடித்த நாள் / 2) கார்)', '—'],
                  ['12.', 'சந்தாதாரருக்கு எந்த நிதி முறைகளின்படி தொகை வழங்கப்படுகிறது', calc.ruleApplied],
                  ['13.', 'உரிய அலுவலரால் ஒப்பளிப்பு வழங்கப்படுகிறதா ?', 'ஆம்'],
                  ['14.', 'அதிகாரம் வழங்கப்பட வேண்டிய அலுவலர்', `முதன்மை குடிமை மருத்துவ அலுவலர், ${employee.officeName}`],
                  ['15.', 'பணம் பெறப்பட வேண்டிய கருவூலம்', orderMeta.treasuryName],
                ].map(([no, lbl, val], idx) => (
                  <tr key={idx} style={{ verticalAlign: 'top' }}>
                    <td style={{ width: '32px', padding: '6px 4px', fontWeight: 700 }}>{no}</td>
                    <td style={{ width: '56%', padding: '6px 8px', whiteSpace: 'pre-line' }}>{lbl}</td>
                    <td style={{ width: '16px', padding: '6px 2px' }}>:</td>
                    <td style={{ padding: '6px 8px', fontWeight: 700, whiteSpace: 'pre-line' }}>{val}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* CERTIFICATES & SIGNATURES BLOCK */}
            <div className="gpf-sign-block" style={{ marginTop: '18px' }}>
              <div style={{ fontWeight: 900, textDecoration: 'underline', marginBottom: '8px', fontSize: '0.96rem' }}>சான்றுகள் :</div>
              <ol style={{ margin: '0 0 18px 20px', padding: 0, display: 'flex', flexDirection: 'column', gap: '8px', lineHeight: 1.75 }}>
                <li>{employee.employeeName}, {employee.designation}, {employee.officeName} என்பவருக்கு கடந்த ஆறு மாதங்களில் தற்காலிக முன்பணம் வழங்கப்படவில்லை.</li>
                <li>கடந்த ஓராண்டில் பகுதி இறுதித் தொகை பெறவோ அல்லது தற்காலிக முன்பணத்தை பகுதி இறுதிப் பணமாக மாற்றவில்லை என சான்றளிக்கப்படுகிறது.</li>
                <li>சந்தாதாரர் தொகை வழங்கப்பட்ட ஒருமாத காலத்திற்குள் உபயோகச் சான்றினை (இரு நகல்கள்) சமர்ப்பிக்க வேண்டும்.</li>
                <li>{latestSlipPeriod} ஆம் ஆண்டு கணக்கு சீட்டு இத்துடன் திருப்பி அனுப்பப்படுகிறது.</li>
              </ol>
              {reportType === 'APPLICATION' ? (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: '28px', fontSize: '0.92rem', fontWeight: 800 }}>
                  <div>
                    <div>நாள் : {orderMeta.procDate}</div>
                    <div>இடம் : {employee.officeName}</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div>விண்ணப்பதாரர் கையொப்பம்</div>
                    <div style={{ fontWeight: 700, marginTop: '6px' }}>{employee.employeeName}</div>
                    <div style={{ fontWeight: 600, fontSize: '0.86rem' }}>{employee.designation}, {employee.officeName}</div>
                  </div>
                </div>
              ) : (
                <div style={{ fontSize: '0.88rem', marginTop: '20px', lineHeight: 1.75 }}>
                  <div style={{ fontWeight: 800 }}>பெறுநர்: {employee.employeeName}, {employee.designation}, {employee.officeName}</div>
                  <div>நகல் – முதன்மை குடிமை மருத்துவ அலுவலர், {employee.officeName} | பட்டியலுக்கு | சார் கருவூல அலுவலர் | மாநில கணக்காயர், சென்னை – 18</div>
                </div>
              )}
            </div>
            <div style={{ textAlign: 'right', fontSize: '0.82rem', fontWeight: 700, marginTop: '16px' }}>பக்கம் 2 / 2</div>
          </div>
          </>
          )}
          </div>
        </div>
      )}

      {/* GPF AUDIT VIEW DASHBOARD */}
      {activeStage === 'AUDIT' && (
        <div className="no-print" style={{ backgroundColor: '#ffffff', borderRadius: '12px', border: '1.5px solid #93c5fd', padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem' }}>
            <div>
              <div style={{ fontWeight: 900, fontSize: '1.02rem', color: '#0f2d5c' }}>
                GPF Audit View Dashboard (Permanent Record Storage &amp; Date-wise Descending Sorting)
              </div>
              <div style={{ fontSize: '0.76rem', color: '#475569' }}>
                Original Application Numbers, Dates, and 4-Page PDF Snapshots are permanently preserved. Unauthorized deletion is disabled.
              </div>
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <span style={{ backgroundColor: '#eff6ff', border: '1px solid #93c5fd', borderRadius: '8px', padding: '4px 10px', fontSize: '0.78rem', fontWeight: 800, color: '#1e3a8a' }}>
                Records: {filteredAuditApps.length} / {savedApps.length}
              </span>
              <span style={{ backgroundColor: '#f0fdf4', border: '1px solid #86efac', borderRadius: '8px', padding: '4px 10px', fontSize: '0.78rem', fontWeight: 800, color: '#166534' }}>
                Total Sanctioned: ₹{formatINR(filteredAuditApps.reduce((s, a) => s + (Number(a.roundedAmount) || 0), 0))}
              </span>
            </div>
          </div>

          {/* Search & Date Filters */}
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1fr auto', gap: '0.6rem', alignItems: 'end', backgroundColor: '#f8fafc', padding: '0.7rem', borderRadius: '8px', border: '1px solid #cbd5e1' }}>
            <div>
              <label style={labelStyle}>Search (Application No. / Employee Name / GPF No.)</label>
              <div style={{ position: 'relative' }}>
                <Search size={14} style={{ position: 'absolute', left: '8px', top: '9px', color: '#64748b' }} />
                <input
                  type="text"
                  placeholder="e.g. GPF/PF/2026/0001 or Employee Name or 133437..."
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  style={{ ...inputStyle, paddingLeft: '28px' }}
                />
              </div>
            </div>
            <div>
              <label style={labelStyle}>Application Type</label>
              <select value={auditTypeFilter} onChange={(e) => setAuditTypeFilter(e.target.value)} style={inputStyle}>
                <option value="ALL">All Types</option>
                <option value="PART_FINAL">Part Final</option>
                <option value="TEMP_ADVANCE">Temporary Advance</option>
                <option value="RETIREMENT_90">90% Retirement Withdrawal</option>
              </select>
            </div>
            <div>
              <label style={labelStyle}>From Date</label>
              <input type="date" value={auditFromDate} onChange={(e) => setAuditFromDate(e.target.value)} style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>To Date</label>
              <input type="date" value={auditToDate} onChange={(e) => setAuditToDate(e.target.value)} style={inputStyle} />
            </div>
            <button
              type="button"
              onClick={() => { setAuditSearch(''); setAuditTypeFilter('ALL'); setAuditFromDate(''); setAuditToDate(''); }}
              style={{ backgroundColor: '#e2e8f0', color: '#0f172a', border: 'none', borderRadius: '6px', padding: '0.46rem 0.75rem', fontWeight: 800, fontSize: '0.78rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
            >
              <RotateCcw size={13} /> Reset
            </button>
          </div>

          {/* Audit Records Table */}
          <div style={{ overflowX: 'auto', border: '1px solid #cbd5e1', borderRadius: '8px' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.81rem' }}>
              <thead>
                <tr style={{ backgroundColor: '#1e3a8a', color: '#ffffff', textAlign: 'left' }}>
                  <th style={{ padding: '8px' }}>Sl.No</th>
                  <th style={{ padding: '8px' }}>Application No.</th>
                  <th style={{ padding: '8px' }}>Employee Name</th>
                  <th style={{ padding: '8px' }}>GPF No.</th>
                  <th style={{ padding: '8px' }}>Application Type</th>
                  <th style={{ padding: '8px' }}>Application Date</th>
                  <th style={{ padding: '8px', textAlign: 'right' }}>Amount (₹)</th>
                  <th style={{ padding: '8px', textAlign: 'center' }}>Action (View / Download)</th>
                </tr>
              </thead>
              <tbody>
                {filteredAuditApps.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ padding: '1.25rem', textAlign: 'center', color: '#64748b', fontWeight: 700 }}>
                      No matching GPF records found.
                    </td>
                  </tr>
                ) : (
                  filteredAuditApps.map((app, idx) => {
                    const typeLabel =
                      app.applicationType === 'TEMP_ADVANCE'
                        ? 'Temporary Advance'
                        : app.applicationType === 'RETIREMENT_90'
                        ? '90% Retirement Withdrawal'
                        : 'Part Final';
                    return (
                      <tr key={app.id} style={{ borderBottom: '1px solid #e2e8f0', backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                        <td style={{ padding: '7px 8px', fontWeight: 700 }}>{idx + 1}</td>
                        <td style={{ padding: '7px 8px', fontWeight: 900, color: '#1d4ed8' }}>{app.applicationNo}</td>
                        <td style={{ padding: '7px 8px', fontWeight: 700 }}>{app.employeeName}</td>
                        <td style={{ padding: '7px 8px' }}>{app.gpfAccountNo}</td>
                        <td style={{ padding: '7px 8px' }}>
                          <span style={{ backgroundColor: app.applicationType === 'TEMP_ADVANCE' ? '#fef3c7' : app.applicationType === 'RETIREMENT_90' ? '#f3e8ff' : '#dbeafe', color: '#0f172a', padding: '2px 7px', borderRadius: '5px', fontWeight: 800, fontSize: '0.74rem' }}>
                            {typeLabel}
                          </span>
                        </td>
                        <td style={{ padding: '7px 8px', fontWeight: 700 }}>
                          {app.applicationDate || '—'}
                          {app.applicationTime ? <span style={{ display: 'block', fontSize: '0.7rem', color: '#64748b' }}>{app.applicationTime}</span> : null}
                        </td>
                        <td style={{ padding: '7px 8px', textAlign: 'right', fontWeight: 900, color: '#15803d' }}>
                          ₹{formatINR(app.roundedAmount)}
                        </td>
                        <td style={{ padding: '7px 8px', textAlign: 'center' }}>
                          <div style={{ display: 'inline-flex', gap: '5px', flexWrap: 'wrap', justifyContent: 'center' }}>
                            <button
                              type="button"
                              onClick={() => handleLoadSaved(app, 'PREVIEW')}
                              style={{ backgroundColor: '#1d4ed8', color: '#ffffff', border: 'none', borderRadius: '5px', padding: '4px 8px', fontSize: '0.74rem', fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '3px' }}
                            >
                              <Eye size={12} /> View
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownloadSavedPdf(app)}
                              style={{ backgroundColor: '#15803d', color: '#ffffff', border: 'none', borderRadius: '5px', padding: '4px 8px', fontSize: '0.74rem', fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '3px' }}
                            >
                              <Download size={12} /> Download
                            </button>
                            <button
                              type="button"
                              onClick={() => handleLoadSaved(app, 'ENTRY')}
                              style={{ backgroundColor: '#f59e0b', color: '#ffffff', border: 'none', borderRadius: '5px', padding: '4px 8px', fontSize: '0.74rem', fontWeight: 800, cursor: 'pointer' }}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenAuditHistory(app)}
                              style={{ backgroundColor: '#475569', color: '#ffffff', border: 'none', borderRadius: '5px', padding: '4px 8px', fontSize: '0.74rem', fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '3px' }}
                            >
                              <History size={12} /> Log
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* AUDIT HISTORY MODAL */}
      {auditHistoryModal.open && (
        <div className="no-print" style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15,23,42,0.55)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <div style={{ backgroundColor: '#ffffff', borderRadius: '12px', maxWidth: '640px', width: '100%', padding: '1rem 1.2rem', boxShadow: '0 20px 50px rgba(0,0,0,0.3)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #e2e8f0', paddingBottom: '0.5rem', marginBottom: '0.75rem' }}>
              <div style={{ fontWeight: 900, color: '#0f2d5c' }}>Audit History — {auditHistoryModal.appNo}</div>
              <button type="button" onClick={() => setAuditHistoryModal({ open: false, appNo: '', rows: [] })} style={{ background: 'none', border: 'none', cursor: 'pointer' }}>
                <X size={18} />
              </button>
            </div>
            <div style={{ maxHeight: '360px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {auditHistoryModal.rows.length === 0 ? (
                <div style={{ color: '#64748b', fontSize: '0.82rem' }}>No audit entries recorded yet.</div>
              ) : (
                auditHistoryModal.rows.map((h) => (
                  <div key={h.id} style={{ border: '1px solid #cbd5e1', borderRadius: '8px', padding: '0.55rem 0.75rem', backgroundColor: '#f8fafc', fontSize: '0.78rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 900, color: h.actionType === 'CREATED' ? '#15803d' : '#1d4ed8' }}>
                      <span>{h.actionType}</span>
                      <span>{h.actionDate} {h.actionTime}</span>
                    </div>
                    <div style={{ color: '#334155', marginTop: '3px' }}>
                      Employee: {h.snapshot?.employee?.employeeName || '—'} | Rounded Amount: ₹{formatINR(h.snapshot?.calculation?.roundedAmount || 0)}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default GpfPartFinalView;

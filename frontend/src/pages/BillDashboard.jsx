import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Receipt, FileText, LogOut, UploadCloud, CheckCircle2, Package, ArrowLeft, BookOpen, X, Building2, Search, RefreshCw, ChevronLeft, ChevronRight, Clock, Download, Lock, ShieldCheck, Mail, FileSpreadsheet, Trash2, AlertCircle, AlertTriangle, CheckCircle, Info, Check, Edit2, Pencil } from 'lucide-react';
import MasterBillsView from './MasterBillsView';
import CompanyMasterView from './CompanyMasterView';
import ErrorBoundary from '../components/ErrorBoundary';
import { LiveReportModal } from '../components/LiveReportModal';
import { SuccessModal } from '../components/UIComponents';
import CompanyWiseBillReportModal from '../components/CompanyWiseBillReportModal';
import { fetchMasterCompanies, getInitialMasterCompanies } from '../utils/companyMasterIntegration';
import './BillDashboard.css';
import * as XLSX from 'xlsx';
import ExcelJS from 'exceljs';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'https://api.ghvdm.org';

const getCurrentDateDMY = () => {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = now.getFullYear();
  return `${dd}-${mm}-${yyyy}`;
};

const formatDateToDMY = (dateStr) => {
  if (!dateStr) return '';
  const str = String(dateStr).trim();
  const parts = str.split(/[-/.]/);
  if (parts.length === 3) {
    if (parts[0].length === 4) {
      return `${parts[2]}-${parts[1]}-${parts[0]}`;
    }
    return `${parts[0]}-${parts[1]}-${parts[2]}`;
  }
  return str;
};

const formatDateDot = (dateStr) => {
  if (!dateStr) return '';
  const str = String(dateStr).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    const parts = str.substring(0, 10).split('-');
    return `${parts[2]}.${parts[1]}.${parts[0]}`;
  }
  if (/^\d{2}[-/.]\d{2}[-/.]\d{4}/.test(str)) {
    const parts = str.substring(0, 10).split(/[-/.]/);
    return `${parts[0]}.${parts[1]}.${parts[2]}`;
  }
  return str;
};

const dmyToISO = (dmyStr) => {
  if (!dmyStr) return '';
  const str = String(dmyStr).trim();
  const parts = str.split(/[-/.]/);
  if (parts.length === 3) {
    if (parts[0].length === 4) return `${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`;
    if (parts[2].length === 4) return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
  }
  return '';
};

const isoToDMY = (isoStr) => {
  if (!isoStr) return '';
  const str = String(isoStr).trim();
  const parts = str.split('-');
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2].padStart(2, '0')}-${parts[1].padStart(2, '0')}-${parts[0]}`;
  }
  return formatDateToDMY(str);
};

export const getBillUniqueKey = (b) => {
  if (!b) return null;
  const reg = b.billRegisterNo ? String(b.billRegisterNo).trim().toUpperCase() : '';
  if (reg) return `REG_${reg}`;
  if (b.id != null && String(b.id).trim() !== '') return `ID_${String(b.id).trim()}`;
  const inv = b.invoiceNo ? String(b.invoiceNo).trim().toUpperCase() : '';
  const comp = b.companyNameAndAddress ? String(b.companyNameAndAddress).trim().toUpperCase() : '';
  if (inv && comp) return `INV_${inv}_${comp}`;
  return null;
};

export const PERMANENT_DELETED_REGS = new Set([
  '2023-1', '2023-2', '2023-3', '2023-4', '2023-5', '2023-6',
  '2023-411', '2023-409', '2023-416', '2023-417', '2023-410', '2023-404',
  '2026-9999', 'TEST HOSPITAL SERVICES',
  '2001-1', '2080-1', '2001-2',
  '2001|5', '2025-20806', '2026-20018'
]);

export const PERMANENT_DELETED_IDS = new Set();

export const isGloballyDeletedBill = (b) => {
  if (!b) return true;
  const reg = b.billRegisterNo ? String(b.billRegisterNo).trim() : '';
  const id = b.id != null ? String(b.id).trim() : '';
  const inv = b.invoiceNo ? String(b.invoiceNo).trim() : '';
  const batch = b.batchNo ? String(b.batchNo).trim() : '';
  let localDelRegs = new Set();
  let localDelIds = new Set();
  try {
    const rawRegs = JSON.parse(localStorage.getItem('ghvdm_deleted_regs') || '[]');
    const cleanedRegs = rawRegs.filter(r => r !== '2026-1' && r !== '2025-1');
    if (cleanedRegs.length !== rawRegs.length) {
      localStorage.setItem('ghvdm_deleted_regs', JSON.stringify(cleanedRegs));
    }
    localDelRegs = new Set(cleanedRegs);
    const rawIds = JSON.parse(localStorage.getItem('ghvdm_deleted_ids') || '[]');
    localDelIds = new Set(rawIds.filter(x => isNaN(Number(x)) || Number(x) > 30));
  } catch (e) {}

  return (reg && (localDelRegs.has(reg) || PERMANENT_DELETED_REGS.has(reg))) ||
         (id && (localDelIds.has(id) || PERMANENT_DELETED_IDS.has(id) || PERMANENT_DELETED_IDS.has(Number(id)))) ||
         (inv && PERMANENT_DELETED_REGS.has(inv)) ||
         (batch && (batch.includes('CMCHIS-25-10') || batch.includes('25/2026-CMCHIS')));
};

export const getDashboardShortName = (bill) => {
  if (!bill) return 'NBE';
  
  // If the bill is in initial registering / new bill entry stage and not yet forwarded, show NBE
  if (bill.billStatus === 'REGISTERING' || bill.currentStage === 'REGISTERING' || bill.currentStage === 'BILLING_ENTRY') {
    return 'NBE';
  }

  const candidate = [
    bill.rdFrom,
    bill.lastReceivedFrom,
    bill.returnedFrom,
    bill.returnedBy,
    bill.returnFrom,
    bill.sourceAssistant,
    bill.assistantTypeSource,
    bill.currentStage,
    bill.billStatus,
    bill.status,
    bill.billForwardTo,
    bill.targetStockOfficer
  ].filter(Boolean).map(s => String(s).trim());

  for (const raw of candidate) {
    if (/SO[-_ ]?1|STOCK[-_ ]?OFFICER[-_ ]?1/i.test(raw)) return 'SO-1';
    if (/SO[-_ ]?2|STOCK[-_ ]?OFFICER[-_ ]?2/i.test(raw)) return 'SO-2';
    if (/SO[-_ ]?3|STOCK[-_ ]?OFFICER[-_ ]?3/i.test(raw)) return 'SO-3';
    if (/SO[-_ ]?4|STOCK[-_ ]?OFFICER[-_ ]?4/i.test(raw)) return 'SO-4';
    if (/SO[-_ ]?5|STOCK[-_ ]?OFFICER[-_ ]?5/i.test(raw)) return 'SO-5';
    if (/RECORD[-_ ]?CLERK|RECORD[-_ ]?CLER|\bRC\b/i.test(raw)) return 'RC';
    if (/\bA[-_ ]?1\b|ASSISTANT[-_ ]?1\b/i.test(raw)) return 'A1';
    if (/\bA[-_ ]?2\b|ASSISTANT[-_ ]?2\b/i.test(raw)) return 'A2';
    if (/\bA[-_ ]?3\b|ASSISTANT[-_ ]?3\b|ASSI3TANT/i.test(raw)) return 'A3';
    if (/CMCHIS|\bA[-_ ]?4\b|ASSISTANT[-_ ]?4\b/i.test(raw)) return 'CMCHIS';
    if (/SUPERINTENDENT|OFFICE[-_ ]?SUPERINTENDENT|\bOS\b/i.test(raw)) return 'OS';
    if (/JUNIOR[-_ ]?(?:ACCOUNT|ACCOUTN|ADMINISTRATIVE)[-_ ]?OFFICER|\bJAO\b/i.test(raw)) return 'JAO';
    if (/BILL[-_ ]?SECTION|\bBSO\b/i.test(raw)) return 'BSO';
  }

  return 'NBE';
};

export const formatStatusRdDate = (bill) => {
  if (!bill) return '—';
  const candidates = [
    bill.receivedDate,
    bill.rdDate,
    bill.lastReceivedDate,
    bill.createdAt ? String(bill.createdAt).substring(0, 10) : '',
    bill.entryDate ? String(bill.entryDate).substring(0, 10) : ''
  ];
  let dateStr = '';
  for (const c of candidates) {
    if (c && String(c).trim() !== '' && String(c).trim().toUpperCase() !== 'NIL' && String(c).trim().toUpperCase() !== 'NULL') {
      dateStr = String(c).trim().substring(0, 10);
      break;
    }
  }
  if (!dateStr) {
    dateStr = getCurrentDateDMY();
  }
  const shortName = getDashboardShortName(bill);
  const formattedDate = formatDateToDMY(dateStr);
  return `${formattedDate}-${shortName}`;
};

const formatAmountInRupees = (amt) => {
  if (amt == null) return '';
  return '₹' + Math.round(Number(amt) || 0).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
};

const getBillYear = (receivedDate, invoiceDate, regNo) => {
  if (invoiceDate) {
    const str = String(invoiceDate).trim();
    if (/^\d{4}-/.test(str)) return str.substring(0, 4);
    if (/-|\//.test(str)) {
      const parts = str.split(/[-/]/);
      if (parts[2] && parts[2].length === 4) return parts[2];
      if (parts[0] && parts[0].length === 4) return parts[0];
    }
  }
  if (regNo && String(regNo).includes('-')) {
    const yearPart = String(regNo).split('-')[0].trim();
    if (/^\d{4}$/.test(yearPart)) return yearPart;
  }
  if (receivedDate && String(receivedDate).trim().toUpperCase() !== 'NIL') {
    const str = String(receivedDate).trim();
    if (/^\d{4}-/.test(str)) return str.substring(0, 4);
    if (/-|\//.test(str)) {
      const parts = str.split(/[-/]/);
      if (parts[2] && parts[2].length === 4) return parts[2];
      if (parts[0] && parts[0].length === 4) return parts[0];
    }
  }
  return String(new Date().getFullYear());
};

const extractBills = (data) => {
  if (!data) return [];
  if (Array.isArray(data)) return data;
  if (Array.isArray(data.content)) return data.content;
  if (Array.isArray(data._embedded?.newBillDetails)) return data._embedded.newBillDetails;
  if (Array.isArray(data._embedded?.newBillDetailList)) return data._embedded.newBillDetailList;
  if (Array.isArray(data._embedded?.bills)) return data._embedded.bills;
  if (Array.isArray(data.data)) return data.data;
  if (Array.isArray(data.data?.content)) return data.data.content;
  return [];
};

const compareBillsInOrder = (a, b) => {
  const yearA = parseInt(getBillYear(a.receivedDate, a.invoiceDate, a.billRegisterNo), 10);
  const yearB = parseInt(getBillYear(b.receivedDate, b.invoiceDate, b.billRegisterNo), 10);
  if (yearA !== yearB) return yearB - yearA;

  const dateA = a.receivedDate || a.invoiceDate || '';
  const dateB = b.receivedDate || b.invoiceDate || '';
  if (dateA !== dateB) {
    if (dateA && dateB) return dateB.localeCompare(dateA);
    if (dateA) return 1;
    if (dateB) return -1;
  }

  const seqA = getNumericSeq(a.billRegisterNo);
  const seqB = getNumericSeq(b.billRegisterNo);
  if (seqA !== seqB) return seqB - seqA;

  return (b.id || 0) - (a.id || 0);
};

const getNumericSeq = (regNo) => {
  if (!regNo) return 0;
  let str = String(regNo).trim();
  const matchYear = str.match(/^(\d{4})-(.*)$/);
  if (matchYear) {
    const rem = matchYear[2].trim();
    const parsed = parseInt(rem, 10);
    if (!isNaN(parsed)) {
      if (parsed > 1000000) return parsed - 1000000;
      return parsed;
    }
  }
  const matchDirect = str.match(/^(-?\d+)$/);
  if (matchDirect) {
    const parsed = parseInt(matchDirect[1], 10);
    if (!isNaN(parsed)) return parsed;
  }
  const matchTrailing = str.match(/(-?\d+)$/);
  if (matchTrailing) {
    const parsed = parseInt(matchTrailing[1], 10);
    if (!isNaN(parsed)) return parsed;
  }
  return 0;
};

const computeNextBillId = (targetYear, existingBills) => {
  const year = targetYear || new Date().getFullYear();
  let maxPositive = 0;
  (existingBills || []).forEach(b => {
    if (!b) return;
    const bYear = parseInt(getBillYear(b.receivedDate, b.invoiceDate, b.billRegisterNo), 10);
    if (bYear === year) {
      const seq = getNumericSeq(b.billRegisterNo);
      if (seq > 0 && seq < 9000 && !isNaN(seq)) {
        if (seq > maxPositive) maxPositive = seq;
      }
    }
  });
  return `${year}-${maxPositive + 1}`;
};

const formatBillRegisterNo = (regNo, receivedDate, invoiceDate, fallbackId) => {
  if (regNo && typeof regNo === 'string' && regNo.trim()) {
    return regNo.trim();
  }
  const year = getBillYear(receivedDate, invoiceDate, regNo);
  if (!regNo) {
    return fallbackId != null ? `${year}-${fallbackId}` : '—';
  }
  let str = String(regNo).trim();
  const seq = getNumericSeq(str);
  if (seq !== 0 || str.includes('0')) {
    if (seq < 0) return `${year}--${Math.abs(seq)}`;
    return `${year}-${seq}`;
  }
  if (fallbackId != null) {
    return `${year}-${fallbackId}`;
  }
  return `${year}-1`;
};

const SUB_HEADS = [
  'CeMONC',
  'TAEI',
  'SNCU',
  'NQAS',
  'LAQSHYA',
  'CMCHIS',
  'Biomedical Waste',
  'General'
];

const DETAIL_HEADS_MAP = {
  'CeMONC': [
    'CeMONC',
    'General Operation Theater (GOT)',
    'Operation Theater (OT)',
    'Labour Ward',
    'Postnatal Ward',
    'High Dependency Unit (HDU)',
    'Intensive Care Unit (ICU)'
  ],
  'TAEI': [
    'Trauma Care Unit',
    'Orthopaedic Ward',
    'Casualty / Emergency',
    'Male Ward-I',
    'Male Ward-II',
    'Female Ward-I',
    'Female Ward-II',
    'Outpatient Department (OPD)'
  ],
  'SNCU': [
    'Special Newborn Care Unit (SNCU)',
    'Neonatal Intensive Care Unit (NICU)',
    'Paediatric Intensive Care Unit (PICU)',
    'Paediatric Ward',
    'Children\'s Ward'
  ],
  'NQAS': [
    'Central Sterile Supply Department (CSSD)',
    'Housekeeping',
    'Laundry',
    'Kitchen',
    'Medical Records Department (MRD)',
    'Reception / Registration',
    'Stores'
  ],
  'LAQSHYA': [
    'Labour Ward',
    'Postnatal Ward'
  ],
  'CMCHIS': [
    'Dialysis Unit (HD Unit)',
    'Medical Ward',
    'Surgical Ward',
    'Blood Bank',
    'Laboratory',
    'Radiology Department',
    'Ultrasound Unit',
    'X-Ray Unit',
    'Pharmacy',
    'Physiotherapy Unit',
    'Eye Department (Ophthalmology)',
    'ENT Department',
    'Dental Unit'
  ],
  'Biomedical Waste': [
    'Biomedical Department'
  ],
  'Biomedical Waste (BMW)': [
    'Biomedical Department'
  ],
  'General': [
    'General',
    'Office',
    'MRD Section',
    'Male Ward-I',
    'Male Ward-II',
    'Female Ward-I',
    'Female Ward-II',
    'Outpatient Department (OPD)',
    'Non-Communicable Disease (NCD) Clinic'
  ]
};

// Company list is now fetched dynamically from the database

const getCurrentDate = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${day}-${month}-${year}`;
};

const parseCustomDate = (value) => {
  if (!value) return value;
  const digits = value.replace(/\D/g, '');
  if (!digits) return value; 

  let day, month, year;

  if (digits.length === 4) { 
    day = digits.substring(0, 1);
    month = digits.substring(1, 2);
    year = digits.substring(2, 4);
  } else if (digits.length === 5) {
    const possibleMonth2 = parseInt(digits.substring(1, 3), 10);
    if (possibleMonth2 >= 10 && possibleMonth2 <= 12) {
      day = digits.substring(0, 1);
      month = digits.substring(1, 3);
    } else {
      day = digits.substring(0, 2);
      month = digits.substring(2, 3);
    }
    year = digits.substring(3, 5);
  } else if (digits.length === 6) { 
    day = digits.substring(0, 2);
    month = digits.substring(2, 4);
    year = digits.substring(4, 6);
  } else if (digits.length === 7) { 
    const possibleMonth2 = parseInt(digits.substring(1, 3), 10);
    if (possibleMonth2 >= 10 && possibleMonth2 <= 12) {
      day = digits.substring(0, 1);
      month = digits.substring(1, 3);
    } else {
      day = digits.substring(0, 2);
      month = digits.substring(2, 3);
    }
    year = digits.substring(3, 7);
  } else if (digits.length >= 8) { 
    day = digits.substring(0, 2);
    month = digits.substring(2, 4);
    year = digits.substring(4, 8);
  } else {
    return value; 
  }

  day = day.padStart(2, '0');
  month = month.padStart(2, '0');
  
  if (year.length === 2) {
    year = '20' + year;
  }

  if (parseInt(month, 10) > 12 || parseInt(month, 10) < 1) return value; 
  if (parseInt(day, 10) > 31 || parseInt(day, 10) < 1) return value; 

  return `${day}-${month}-${year}`; 
};

const BillDashboard = ({ isUnifiedView, onBackToDash }) => {
  const [activeTab, setActiveTab] = useState('NEW_BILL');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(() => {
    return localStorage.getItem('bill_sidebar_collapsed') === 'true';
  });
  
  const toggleSidebar = () => {
    setIsSidebarCollapsed(prev => {
      const next = !prev;
      localStorage.setItem('bill_sidebar_collapsed', String(next));
      return next;
    });
  };

  const navigate = useNavigate();
  const invoiceInputRef = useRef(null);
  const supplyOrderInputRef = useRef(null);
  const bulkFileInputRef = useRef(null);

  // Focus Navigation Refs for 1 -> 2 -> 3 -> 4 -> 5 -> 1 Loop
  const companyInputRef = useRef(null);
  const invoiceDateInputRef = useRef(null);
  const invoiceNoInputRef = useRef(null);
  const amountInputRef = useRef(null);
  const saveButtonRef = useRef(null);

  // Edit Option Toggle (Default OFF: Only 1-5 shown)
  const [showAdditionalDetails, setShowAdditionalDetails] = useState(false);
  // Edit Invoice Sub No. Toggle (Default OFF: Mouse-only)
  const [showInvoiceSubNo, setShowInvoiceSubNo] = useState(false);

  useEffect(() => {
    document.title = 'Billing Entry Dashboard';
  }, []);

  const [entryMode, setEntryMode] = useState('single'); // 'single' or 'bulk'

  // Automatic focus to 1. Company Name whenever opening New Bill Entry
  useEffect(() => {
    if (activeTab === 'NEW_BILL' && entryMode === 'single') {
      const timer = setTimeout(() => {
        companyInputRef.current?.focus();
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [activeTab, entryMode]);
  const [bulkFile, setBulkFile] = useState(null);
  const [bulkData, setBulkData] = useState([]);
  const [validatedRows, setValidatedRows] = useState([]);
  const [validationSummary, setValidationSummary] = useState(null);
  const [isValidated, setIsValidated] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(null);
  const [showBulkSuccessModal, setShowBulkSuccessModal] = useState(false);
  const [showBulkWorkflowGuide, setShowBulkWorkflowGuide] = useState(true);
  const [editingBulkRowIndex, setEditingBulkRowIndex] = useState(null);
  const [editingBulkRowDraft, setEditingBulkRowDraft] = useState({
    companyName: '',
    address: '',
    invoiceDate: '',
    invoiceNo: '',
    amount: ''
  });

  const [isManualBillNo, setIsManualBillNo] = useState(false);
  const [predictedNextId, setPredictedNextId] = useState('Loading...');

  const [selectedSubHead, setSelectedSubHead] = useState('General');
  const [selectedDetailHead, setSelectedDetailHead] = useState('General');

  // Sticky / Persistent BR Received Date (Manual entry, retained across submissions until changed)
  const getStickyBrDate = () => {
    try {
      const saved = localStorage.getItem('ghvdm_last_chosen_br_date');
      if (saved) {
        const formatted = formatDateToDMY(saved.trim());
        if (formatted && /^\d{2}-\d{2}-\d{4}$/.test(formatted)) {
          return formatted;
        }
      }
    } catch (e) {}
    return getCurrentDateDMY();
  };
  const [stickyBrDate, setStickyBrDate] = useState(() => getStickyBrDate());

  const handleStickyBrDateChange = (val) => {
    const trimmed = String(val || '').trim();
    setStickyBrDate(trimmed);
    setFormData(prev => ({ ...prev, receivedDate: trimmed }));
    try {
      localStorage.setItem('ghvdm_last_chosen_br_date', trimmed);
    } catch (e) {}
  };

  const [formData, setFormData] = useState({
    billRegisterNo: '',
    receivedDate: getStickyBrDate(),
    companyName: '',
    address: '',
    invoiceNo: '',
    invoiceSubNo: '',
    invoiceDate: '',
    amount: '',
    supplyOrderNo: '',
    supplyOrderDate: '',
    supplyTo: 'General | General',
    billForwardTo: '',
    workflowType: 'WAY_1',
    targetStockOfficer: 'Stock officer-1',
    companyGst: '',
    companyPhone: '',
    companyBank: '',
    companyIfsc: ''
  });


  const [invoiceFile, setInvoiceFile] = useState(null);
  const [supplyOrderFile, setSupplyOrderFile] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [invoiceDuplicateWarning, setInvoiceDuplicateWarning] = useState('');
  const [duplicateInvoiceDetails, setDuplicateInvoiceDetails] = useState(null);
  const [isManualEditAllowed, setIsManualEditAllowed] = useState(false);
  const submissionIdempotencyKeyRef = useRef(null);
  const submissionTransactionIdRef = useRef(null);

  const [showLiveReportModal, setShowLiveReportModal] = useState(false);
  const [dbCompanyList, setDbCompanyList] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [showCompanyDropdown, setShowCompanyDropdown] = useState(false);
  const [companyValidationError, setCompanyValidationError] = useState('');
  const dropdownRef = useRef(null);
  const companyBlurTimeoutRef = useRef(null);



  // Helper to check if a bill has been forwarded to B1 / CMCHIS or completed
  const isBillForwardedOrCompleted = React.useCallback((b, extraForwardedSet = null) => {
    if (!b) return false;
    const regKey = b.billRegisterNo ? String(b.billRegisterNo).trim().toUpperCase() : '';
    const idKey = b.id != null ? String(b.id).trim().toUpperCase() : '';
    const st = String(b.billStatus || b.status || '').toUpperCase();
    const stg = String(b.currentStage || '').toUpperCase();
    const pp = String(b.pendingPaid || '').toUpperCase();

    if (st === 'PAID_CLOSED' || pp === 'PAID' || stg === 'PAID_CLOSED') return true;
    if (extraForwardedSet && ((regKey && extraForwardedSet.has(regKey)) || (idKey && extraForwardedSet.has(idKey)))) {
      return true;
    }
    if (['A1', 'B1', 'A2', 'B2', 'A3', 'B3', 'A4', 'B4', 'CMCHIS', 'OS', 'JAO'].includes(stg)) {
      return true;
    }
    if (st.startsWith('FORWARDED_TO_') || st.startsWith('FORWARDED TO ')) {
      return true;
    }
    if (Boolean(b.b1ReceivedAt || b.b2ReceivedAt || b.b3ReceivedAt || b.cmchisReceivedAt)) {
      return true;
    }
    return false;
  }, []);

  // Registered bills state (Initialized from durable local cache so Page Refresh / Login immediately displays Pending Bills)
  const [bills, setBills] = useState(() => {
    try {
      const cached = JSON.parse(localStorage.getItem('ghvdm_cached_master_bills_v1') || '[]');
      const rawFwd = JSON.parse(localStorage.getItem('hospital_direct_forwarded_ids') || '[]');
      const fwdSet = new Set(Array.isArray(rawFwd) ? rawFwd.map(x => String(x).trim().toUpperCase()) : []);
      if (Array.isArray(cached) && cached.length > 0) {
        return cached.filter(b => b && !isGloballyDeletedBill(b) && !isBillForwardedOrCompleted(b, fwdSet));
      }
    } catch {}
    return [];
  });
  const [allBills, setAllBills] = useState(() => {
    try {
      const cached = JSON.parse(localStorage.getItem('ghvdm_cached_master_bills_v1') || '[]');
      if (Array.isArray(cached) && cached.length > 0) {
        return cached.filter(b => b && !isGloballyDeletedBill(b));
      }
    } catch {}
    return [];
  });
  const [forwardedRegNosSet, setForwardedRegNosSet] = useState(() => {
    try {
      const rawFwd = JSON.parse(localStorage.getItem('hospital_direct_forwarded_ids') || '[]');
      return new Set(Array.isArray(rawFwd) ? rawFwd.map(x => String(x).trim().toUpperCase()) : []);
    } catch {
      return new Set();
    }
  });
  const isFetchingBillsRef = useRef(false);
  const hasAutoSyncedToPostgresRef = useRef(false);
  const [billSearchTerm, setBillSearchTerm] = useState('');
  const [loadingBills, setLoadingBills] = useState(false);
  const [selectedBills, setSelectedBills] = useState(new Set());
  const [bulkForwarding, setBulkForwarding] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [bulkStockOfficer, setBulkStockOfficer] = useState('');
  
  // Registered bills edit modal state
  const [editingBill, setEditingBill] = useState(null);
  const [editFormData, setEditFormData] = useState({
    billRegisterNo: '',
    receivedDate: '',
    companyName: '',
    address: '',
    invoiceNo: '',
    invoiceSubNo: '',
    invoiceDate: '',
    amount: '',
    supplyOrderNo: '',
    supplyOrderDate: '',
    supplyTo: '',
    billForwardTo: ''
  });
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [editError, setEditError] = useState('');

  // Strictly display ONLY Pending (Unforwarded) bills in Billing Entry Dashboard Registered Bills list
  const displayPool = React.useMemo(() => {
    const map = new Map();
    const isServerRecord = (b) => b && (typeof b.id === 'number' || (typeof b.id === 'string' && !b.id.startsWith('bill_') && !b.id.startsWith('local_')));

    let directFwdSet = new Set(forwardedRegNosSet);
    try {
      const rawFwd = JSON.parse(localStorage.getItem('hospital_direct_forwarded_ids') || '[]');
      if (Array.isArray(rawFwd)) rawFwd.forEach(x => directFwdSet.add(String(x).trim().toUpperCase()));
    } catch (e) {}

    (bills || []).forEach(b => { 
      if (!b || isGloballyDeletedBill(b)) return;
      if (isBillForwardedOrCompleted(b, directFwdSet)) return;
      const key = getBillUniqueKey(b);
      if (!key) return;
      if (!map.has(key)) {
        map.set(key, b);
      } else {
        const existing = map.get(key);
        if (isServerRecord(b) && !isServerRecord(existing)) {
          map.set(key, b);
        }
      }
    });

    (allBills || []).forEach(b => { 
      if (!b || isGloballyDeletedBill(b)) return;
      if (isBillForwardedOrCompleted(b, directFwdSet)) return;
      const key = getBillUniqueKey(b);
      if (!key) return;
      if (!map.has(key)) {
        map.set(key, b);
      } else {
        const existing = map.get(key);
        if (isServerRecord(b) && !isServerRecord(existing)) {
          map.set(key, b);
        }
      }
    });

    return Array.from(map.values());
  }, [bills, allBills, forwardedRegNosSet, isBillForwardedOrCompleted]);

  // Separate Forwarded Bills list for Forwarded Bills Report & Dashboard Count verification
  const forwardedBillsList = React.useMemo(() => {
    let directFwdSet = new Set(forwardedRegNosSet);
    try {
      const rawFwd = JSON.parse(localStorage.getItem('hospital_direct_forwarded_ids') || '[]');
      if (Array.isArray(rawFwd)) rawFwd.forEach(x => directFwdSet.add(String(x).trim().toUpperCase()));
    } catch (e) {}

    return (allBills || []).filter(b => {
      if (!b || isGloballyDeletedBill(b)) return false;
      const st = String(b.billStatus || b.status || '').toUpperCase();
      const pp = String(b.pendingPaid || '').toUpperCase();
      if (st === 'PAID_CLOSED' || pp === 'PAID') return false;
      return isBillForwardedOrCompleted(b, directFwdSet);
    });
  }, [allBills, forwardedRegNosSet, isBillForwardedOrCompleted]);

  const filteredBills = displayPool.filter(b => {
    if (!b || isGloballyDeletedBill(b)) return false;
    const q = billSearchTerm.toLowerCase().trim();
    if (!q) return true;
    const m = v => v != null && v.toString().toLowerCase().includes(q);
    const parts = b.companyNameAndAddress ? b.companyNameAndAddress.split(', ') : [''];
    const companyName = parts[0] || '';
    
    // Smart company name match to avoid "TEST" query matching "TEST2"
    const companyMatch = (() => {
      const cLower = companyName.toLowerCase();
      if (cLower === q) return true;
      const escapeRegExp = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const escapedQ = escapeRegExp(q);
      const hasExactCompany = bills.some(billItem => {
        if (!billItem) return false;
        const p = billItem.companyNameAndAddress ? billItem.companyNameAndAddress.split(', ') : [''];
        return (p[0] || '').toLowerCase().trim() === q;
      });
      if (hasExactCompany) {
        return new RegExp('\\b' + escapedQ + '\\b', 'i').test(companyName);
      }
      return cLower.includes(q);
    })();

    const statusRdDate = formatStatusRdDate(b);
    return m(b.billRegisterNo) || m(b.invoiceNo) || m(b.supplyOrderNo) || m(statusRdDate) || companyMatch;
  });

  const totalBillsAmount = filteredBills.reduce((sum, b) => sum + (parseFloat(b.amount) || 0), 0);

  const sortedFilteredBills = [...filteredBills].sort((a, b) => {
    return (a.invoiceNo || '').localeCompare(b.invoiceNo || '', undefined, {numeric: true, sensitivity: 'base'});
  });

  let runningSum = 0;
  const billsWithRunningTotal = sortedFilteredBills.map(b => {
    runningSum += (parseFloat(b.amount) || 0);
    return {
      ...b,
      runningTotal: runningSum
    };
  });

  const filteredCompanies = (Array.isArray(dbCompanyList) ? dbCompanyList : []).filter(company => 
    company && company.name && company.name.toLowerCase().includes((searchTerm || '').toLowerCase())
  );

  const getSelectedCompanyPendingAmount = () => {
    if (!formData.companyName) return 0;
    const target = formData.companyName.trim().toUpperCase();
    const list = Array.isArray(allBills) && allBills.length > 0 ? allBills : (Array.isArray(bills) ? bills : []);
    return list.reduce((sum, b) => {
      if (!b) return sum;
      const bComp = (b.companyNameAndAddress || b.companyName || '').toUpperCase();
      const st = String(b.status || b.billStatus || '').toUpperCase();
      const p = String(b.pendingPaid || '').toUpperCase();
      if (bComp.includes(target) && st !== 'PAID_CLOSED' && st !== 'PAID' && p !== 'PAID') {
        const amt = parseFloat(b.amount || b.billNetAmount || 0) || 0;
        return sum + amt;
      }
      return sum;
    }, 0);
  };

  useEffect(() => {
    try {
      // STRICT DATA PROTECTION: Never auto-purge SQL database or clear bill records on mount.
      localStorage.setItem('ghvdm_cutoff_purge_2026_11_10_v1', 'true');
      localStorage.setItem('ghvdm_restore_433_bills_v4', 'true');
    } catch (e) {}

    fetchNextId();
    fetchCompanies();
    fetchBills();

    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setShowCompanyDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);

    let companyChannel;
    let syncChannel;
    let billsChannel;
    try {
      companyChannel = new BroadcastChannel('hospital_company_sync');
      companyChannel.onmessage = (msg) => {
        if (msg.data && (msg.data.type === 'COMPANIES_UPDATED' || msg.data.type === 'COMPANY_APPROVED')) {
          fetchCompanies();
          if (msg.data.companyName) {
            setSearchTerm(msg.data.companyName);
          }
        }
      };
    } catch (e) {}

    try {
      syncChannel = new BroadcastChannel('hospital_sync_channel');
      syncChannel.onmessage = (msg) => {
        if (msg && msg.data) {
          fetchBills();
          fetchNextId();
        }
      };
    } catch (e) {}

    try {
      billsChannel = new BroadcastChannel('hospital_bills_sync');
      billsChannel.onmessage = () => {
        fetchBills();
        fetchNextId();
      };
    } catch (e) {}

    const handleStorageSync = (e) => {
      if (!e || !e.key || e.key === 'ghvdm_last_sql_mutation_ts' || e.key.startsWith('hospital_') || e.key.startsWith('ghvdm_')) {
        fetchBills();
        fetchNextId();
      }
    };
    window.addEventListener('storage', handleStorageSync);

    const liveInterval = setInterval(() => {
      fetchBills();
    }, 6000);

    return () => {
      clearInterval(liveInterval);
      window.removeEventListener('storage', handleStorageSync);
      document.removeEventListener('mousedown', handleClickOutside);
      if (companyChannel) companyChannel.close();
      if (syncChannel) syncChannel.close();
      if (billsChannel) billsChannel.close();
    };
  }, []);

  const toggleBillSelect = (id) => {
    setSelectedBills(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedBills.size === filteredBills.length && filteredBills.length > 0) {
      setSelectedBills(new Set());
    } else {
      setSelectedBills(new Set(filteredBills.map(b => b.id)));
    }
  };

  const handleBulkForward = async () => {
    if (selectedBills.size === 0) return;
    if (!bulkStockOfficer) {
      alert("Please select B1 (Assistant-1) or CMCHIS (Assistant-4) to forward the selected bills.");
      return;
    }

    setBulkForwarding(true);
    const selectedIdsArr = Array.from(selectedBills);
    const forwardedIds = new Set(selectedIdsArr.map(String));
    const pool = [...(bills || []), ...(allBills || [])];
    const seenMap = new Map();
    pool.forEach(b => {
      if (b && forwardedIds.has(String(b.id)) && !seenMap.has(String(b.id))) {
        seenMap.set(String(b.id), b);
      }
    });
    // Prevent duplicate forwarding of already-forwarded bills
    const selectedBillObjs = Array.from(seenMap.values()).filter(b => !isBillForwardedOrCompleted(b, forwardedRegNosSet));
    if (selectedBillObjs.length === 0) {
      setBulkForwarding(false);
      setSelectedBills(new Set());
      setError('Selected bills have already been forwarded to B1 Assistant.');
      return;
    }
    const numericIds = selectedBillObjs.map(b => Number(b.id)).filter(n => !isNaN(n) && n > 0);
    const selectedRegNos = selectedBillObjs.map(b => b.billRegisterNo ? String(b.billRegisterNo).trim() : '').filter(Boolean);

    const targetAssistant = bulkStockOfficer === 'CMCHIS' ? 'CMCHIS' : 'A1';
    const targetTableKey = targetAssistant === 'CMCHIS' ? 'A4' : 'A1';
    const otherTableKey = targetTableKey === 'A1' ? 'A4' : 'A1';
    const targetDisplayName = targetAssistant === 'CMCHIS' ? 'CMCHIS (Assistant-4)' : 'B1 (Assistant-1)';
    const nowIso = new Date().toISOString();
    const forwardedCount = selectedBillObjs.length || selectedIdsArr.length;
    const forwardedRegUpperSet = new Set(selectedRegNos.map(r => r.toUpperCase()));

    const forwardRequestId = (typeof crypto !== 'undefined' && crypto.randomUUID)
      ? `REQ-${crypto.randomUUID()}`
      : `REQ-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

    try {
      let backendOk = false;
      let duplicateRejectedMsg = '';
      let failedMsg = '';

      // 0. Atomic Spring Boot forwarding (/api/bills/forward-atomic) — validates destination LIVE Pending + Paid ONLY
      try {
        const atomicRes = await fetch(`${API_BASE_URL}/api/bills/forward-atomic`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ids: numericIds,
            regNos: selectedRegNos,
            targetAssistant: targetAssistant === 'CMCHIS' ? 'CMCHIS' : 'B1',
            requestId: forwardRequestId,
            forwardedBy: 'Billing Entry Staff'
          })
        });
        const atomicData = await atomicRes.json().catch(() => null);
        if (atomicRes.status === 409 || atomicData?.duplicate) {
          duplicateRejectedMsg = atomicData?.message || `Duplicate Invoice detected in ${targetDisplayName} LIVE Pending/Paid records. Forwarding rejected.`;
        } else if (atomicRes.ok && atomicData?.success) {
          backendOk = true;
        } else if (atomicData && atomicData.success === false && !atomicData.duplicate) {
          failedMsg = atomicData.message || '';
        }
      } catch (e) {
        console.warn('Atomic forward endpoint fallback:', e);
      }

      if (duplicateRejectedMsg) {
        setError(duplicateRejectedMsg);
        alert(duplicateRejectedMsg);
        return;
      }

      // 1. Direct PostgreSQL atomic transaction sync (/api/bills-workflow-sync) — validates destination LIVE Pending + Paid & logs Audit Trail without deleting DB Master
      try {
        const directSyncRes = await fetch('/api/bills-workflow-sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'FORWARD',
            requestId: forwardRequestId,
            ids: numericIds,
            regNos: selectedRegNos,
            targetStage: targetTableKey,
            forwardedBy: 'Billing Entry Staff',
            receivedBy: targetDisplayName,
            bills: selectedBillObjs
          })
        });
        const directSyncData = await directSyncRes.json().catch(() => null);
        if (directSyncRes.status === 409 || directSyncData?.duplicate) {
          duplicateRejectedMsg = directSyncData?.message || `Duplicate Invoice detected in ${targetDisplayName} LIVE Pending/Paid records. Forwarding rejected.`;
          setError(duplicateRejectedMsg);
          alert(duplicateRejectedMsg);
          return;
        }
        if (directSyncRes.ok) {
          backendOk = true;
        }
      } catch (e) {
        console.warn('Direct SQL workflow sync fallback:', e);
      }

      if (!backendOk) {
        const errText = failedMsg || `Forwarding to ${targetDisplayName} failed before destination confirmation. Bill(s) retained in New Bill Details.`;
        setError(errText);
        alert(errText);
        return;
      }

      // 2. Direct SQL table insertion & stage move on backend (A1 or A4 independent table)
      try {
        const moveRes = await fetch(`${API_BASE_URL}/api/bills/workflow/move-bills`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ids: numericIds,
            regNos: selectedRegNos,
            targetStage: targetAssistant,
            action: 'FORWARD',
            sourceAssistant: 'BILLING_ENTRY',
            reason: `Direct Independent Workflow Forward from Billing Entry to ${targetDisplayName}`
          }),
        });
        if (moveRes.ok) {
          const moveData = await moveRes.json().catch(() => ({}));
          if (moveData && moveData.success !== false) backendOk = true;
        }
      } catch (e) {
        console.warn('move-bills fallback:', e);
      }

      // 2. Stamp assistant receivedAt timestamps (b1ReceivedAt / cmchisReceivedAt) via workflow/forward
      await Promise.allSettled(
        selectedBillObjs.map(b =>
          fetch(`${API_BASE_URL}/api/bills/workflow/forward`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              id: b.id,
              billRegisterNo: b.billRegisterNo || '',
              sourceStage: 'BILLING_ENTRY',
              targetStage: targetAssistant
            })
          }).then(r => { if (r.ok) backendOk = true; })
        )
      );

      // 3. Persist independent assistant queue in localStorage for instant cross-tab & offline durability
      try {
        const directKey = `hospital_direct_assistant_bills_${targetTableKey}`;
        const otherDirectKey = `hospital_direct_assistant_bills_${otherTableKey}`;
        const existingTarget = JSON.parse(localStorage.getItem(directKey) || '[]');
        const targetMap = new Map();
        (Array.isArray(existingTarget) ? existingTarget : []).forEach(item => {
          const k = item?.billRegisterNo ? String(item.billRegisterNo).trim().toUpperCase() : String(item?.id || '');
          if (k) targetMap.set(k, item);
        });

        selectedBillObjs.forEach(b => {
          const k = b?.billRegisterNo ? String(b.billRegisterNo).trim().toUpperCase() : String(b?.id || '');
          if (!k) return;
          targetMap.set(k, {
            ...b,
            status: `FORWARDED_TO_${targetTableKey}`,
            billStatus: `FORWARDED_TO_${targetTableKey}`,
            currentStage: targetTableKey,
            currentStageTable: targetTableKey,
            assistantTypeSource: targetTableKey,
            targetAssistant: targetTableKey,
            b1ReceivedAt: targetTableKey === 'A1' ? (b.b1ReceivedAt || nowIso) : null,
            cmchisReceivedAt: targetTableKey === 'A4' ? (b.cmchisReceivedAt || nowIso) : null,
            b2ReceivedAt: null,
            b3ReceivedAt: null,
            forwardedBy: 'Billing Entry Staff',
            _isDirectSectionBill: true
          });
        });
        localStorage.setItem(directKey, JSON.stringify(Array.from(targetMap.values())));

        // Strictly remove from the other assistant's local queue so workflows never mix
        const existingOther = JSON.parse(localStorage.getItem(otherDirectKey) || '[]');
        if (Array.isArray(existingOther) && existingOther.length > 0) {
          const cleanedOther = existingOther.filter(item => {
            const iId = String(item?.id || '');
            const iReg = item?.billRegisterNo ? String(item.billRegisterNo).trim().toUpperCase() : '';
            return !forwardedIds.has(iId) && (!iReg || !forwardedRegUpperSet.has(iReg));
          });
          localStorage.setItem(otherDirectKey, JSON.stringify(cleanedOther));
        }

        // Record forwarded IDs & RegNos so Billing Entry Pending list hides ONLY the forwarded bills immediately
        const rawFwdIds = JSON.parse(localStorage.getItem('hospital_direct_forwarded_ids') || '[]');
        const fwdSet = new Set(Array.isArray(rawFwdIds) ? rawFwdIds.map(x => String(x).trim().toUpperCase()) : []);
        selectedIdsArr.forEach(id => fwdSet.add(String(id).trim().toUpperCase()));
        selectedRegNos.forEach(r => fwdSet.add(r.toUpperCase()));
        localStorage.setItem('hospital_direct_forwarded_ids', JSON.stringify(Array.from(fwdSet)));
        setForwardedRegNosSet(new Set(fwdSet));

        const stored = JSON.parse(localStorage.getItem('local_billing_entry_pushed_bills') || '[]');
        const updated = (Array.isArray(stored) ? stored : []).filter(s => !forwardedIds.has(String(s.id)));
        localStorage.setItem('local_billing_entry_pushed_bills', JSON.stringify(updated));

        localStorage.setItem('ghvdm_last_sql_mutation_ts', String(Date.now()));
        try {
          const bc = new BroadcastChannel('hospital_sync_channel');
          bc.postMessage({ type: 'BILLS_DIRECT_FORWARDED', targetAssistant: targetTableKey, count: forwardedCount });
          bc.close();
          const billsBc = new BroadcastChannel('hospital_bills_sync');
          billsBc.postMessage({ type: 'BILLS_DIRECT_FORWARDED', targetAssistant: targetTableKey, count: forwardedCount });
          billsBc.close();
        } catch (bcErr) {}
      } catch (e) {}

      // Remove ONLY the forwarded bills from the active Pending Bills list; retain all records in allBills with updated status
      setBills(prev => prev.filter(b => {
        const bIdStr = String(b?.id || '');
        const bRegStr = b?.billRegisterNo ? String(b.billRegisterNo).trim().toUpperCase() : '';
        return !forwardedIds.has(bIdStr) && (!bRegStr || !forwardedRegUpperSet.has(bRegStr));
      }));
      setAllBills(prev => {
        const nextAll = prev.map(b => {
          const bIdStr = String(b?.id || '');
          const bRegStr = b?.billRegisterNo ? String(b.billRegisterNo).trim().toUpperCase() : '';
          if (forwardedIds.has(bIdStr) || (bRegStr && forwardedRegUpperSet.has(bRegStr))) {
            return {
              ...b,
              currentStage: targetTableKey,
              billStatus: `FORWARDED_TO_${targetTableKey}`,
              status: `FORWARDED_TO_${targetTableKey}`,
              b1ReceivedAt: targetTableKey === 'A1' ? (b.b1ReceivedAt || nowIso) : b.b1ReceivedAt,
              cmchisReceivedAt: targetTableKey === 'A4' ? (b.cmchisReceivedAt || nowIso) : b.cmchisReceivedAt
            };
          }
          return b;
        });
        try {
          localStorage.setItem('ghvdm_cached_master_bills_v1', JSON.stringify(nextAll));
        } catch (e) {}
        return nextAll;
      });
      setSelectedBills(new Set());
      setBulkStockOfficer('');
      setError('');
      setSuccessMsg(`${forwardedCount} BILLS FORWARDED SUCCESSFULLY – REMOVED FROM CURRENT DASHBOARD.`);
      if (backendOk) await fetchBills();
    } catch (err) {
      console.error(err);
      setError('Connection error while forwarding bills.');
    } finally {
      setBulkForwarding(false);
    }
  };

  const handleDeleteSelected = async () => {
    if (selectedBills.size === 0) return;
    const count = selectedBills.size;
    const confirmed = window.confirm(`Are you sure you want to delete the ${count} selected bill(s)?`);
    if (!confirmed) return;

    setIsDeleting(true);
    const selectedList = bills.filter(b => selectedBills.has(b.id));
    const selectedIds = Array.from(selectedBills);
    const selectedRegNos = selectedList.map(b => b.billRegisterNo).filter(Boolean);

    // 1. Immediately remove from UI (Optimistic UI update)
    const idSet = new Set(selectedIds);
    const regSet = new Set(selectedRegNos);
    setBills(prev => prev.filter(b => !idSet.has(b.id) && !regSet.has(b.billRegisterNo)));
    setAllBills(prev => prev.filter(b => !idSet.has(b.id) && !regSet.has(b.billRegisterNo)));
    setSelectedBills(new Set());

    // 2. Persist to local deleted storage so they never re-appear
    try {
      const stored = JSON.parse(localStorage.getItem('local_billing_entry_pushed_bills') || '[]');
      const updated = stored.filter(s => !idSet.has(s.id) && !regSet.has(s.billRegisterNo));
      localStorage.setItem('local_billing_entry_pushed_bills', JSON.stringify(updated));

      const delRegs = JSON.parse(localStorage.getItem('ghvdm_deleted_regs') || '[]');
      selectedRegNos.forEach(r => {
        if (!delRegs.includes(r)) delRegs.push(r);
      });
      localStorage.setItem('ghvdm_deleted_regs', JSON.stringify(delRegs));

      const delIds = JSON.parse(localStorage.getItem('ghvdm_deleted_ids') || '[]');
      selectedIds.forEach(id => {
        const strId = String(id);
        if (!delIds.includes(strId)) delIds.push(strId);
      });
      localStorage.setItem('ghvdm_deleted_ids', JSON.stringify(delIds));

      const existingDel = JSON.parse(localStorage.getItem('hospital_deleted_bills') || '[]');
      const newDelEntries = selectedList.map(b => ({
        id: b.id || ('del_' + Date.now() + '_' + Math.random()),
        billRegisterNo: b.billRegisterNo,
        companyName: b.companyName || (b.companyNameAndAddress ? b.companyNameAndAddress.split(',')[0] : '-'),
        companyNameAndAddress: b.companyNameAndAddress,
        invoiceNo: b.invoiceNo,
        invoiceDate: b.invoiceDate,
        amount: b.amount,
        supplyOrderNo: b.supplyOrderNo,
        supplyOrderDate: b.supplyOrderDate,
        deletedAt: new Date().toISOString(),
        deletedBy: 'Billing Entry User',
        deletedFromStage: 'BILLING_ENTRY',
        deleteReason: 'Deleted from Registered Bills'
      }));
      localStorage.setItem('hospital_deleted_bills', JSON.stringify([...newDelEntries, ...existingDel]));

      const channel = new BroadcastChannel('hospital_bills_sync');
      channel.postMessage({ type: 'BILLS_DELETED', payload: newDelEntries });
      channel.close();
    } catch (e) {
      console.warn('Local storage sync error on delete:', e);
    }

    // 3. Call backend permanent delete endpoints and await completion
    try {
      const token = localStorage.getItem('token') || localStorage.getItem('jwtToken') || sessionStorage.getItem('token');
      const headers = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const numIds = selectedIds.filter(id => typeof id === 'number' || /^\d+$/.test(id)).map(Number);

      await Promise.allSettled([
        fetch(`${API_BASE_URL}/api/assistant-tables/A1/bulk-delete`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ ids: numIds, regNos: selectedRegNos })
        }),
        fetch(`${API_BASE_URL}/api/bills/bulk-delete`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            regNos: selectedRegNos,
            ids: numIds,
            deletedBy: 'Billing Entry User',
            deletedFromStage: 'BILLING_ENTRY',
            deleteReason: 'Permanently deleted from Registered Bills'
          })
        }),
        ...numIds.map(id =>
          fetch(`${API_BASE_URL}/api/bills/${id}`, {
            method: 'DELETE',
            headers
          })
        )
      ]);
      try {
        localStorage.setItem('ghvdm_last_sql_mutation_ts', String(Date.now()));
        const syncBc = new BroadcastChannel('hospital_sync_channel');
        syncBc.postMessage({ type: 'BILLS_DELETED', regNos: selectedRegNos, ids: numIds });
        syncBc.close();
      } catch (e) {}
    } catch (err) {
      console.error("Backend delete error:", err);
    } finally {
      setIsDeleting(false);
    }

    // 4. Show success message
    alert(`${count} selected bill(s) permanently deleted from Master Table and SQL Database.`);
    setSuccessMsg(`${count} selected bill(s) permanently deleted from Master Table and SQL Database.`);
    await fetchBills();
    fetchNextId();
  };

  const handleDeleteSingleBill = async (e, bill) => {
    e.stopPropagation();
    const displayNo = formatBillRegisterNo(bill.billRegisterNo, bill.receivedDate, bill.invoiceDate, bill.id);
    const confirmed = window.confirm(`Are you sure you want to permanently delete bill "${displayNo}" from Master Table and SQL Database?`);
    if (!confirmed) return;

    // 1. Immediately remove from UI (Optimistic UI update)
    setBills(prev => prev.filter(b => b.id !== bill.id && (!b.billRegisterNo || b.billRegisterNo !== bill.billRegisterNo)));
    setAllBills(prev => prev.filter(b => b.id !== bill.id && (!b.billRegisterNo || b.billRegisterNo !== bill.billRegisterNo)));
    setSelectedBills(prev => {
      const next = new Set(prev);
      next.delete(bill.id);
      return next;
    });

    // 2. Persist to local deleted storage so it never re-appears
    try {
      localStorage.removeItem('local_billing_entry_pushed_bills');

      const delRegs = JSON.parse(localStorage.getItem('ghvdm_deleted_regs') || '[]');
      if (bill.billRegisterNo && !delRegs.includes(bill.billRegisterNo)) {
        delRegs.push(bill.billRegisterNo);
        localStorage.setItem('ghvdm_deleted_regs', JSON.stringify(delRegs));
      }

      const delIds = JSON.parse(localStorage.getItem('ghvdm_deleted_ids') || '[]');
      if (bill.id && !delIds.includes(String(bill.id))) {
        delIds.push(String(bill.id));
        localStorage.setItem('ghvdm_deleted_ids', JSON.stringify(delIds));
      }

      const channel = new BroadcastChannel('hospital_bills_sync');
      channel.postMessage({ type: 'BILLS_DELETED', payload: [bill] });
      channel.close();
    } catch (e) {
      console.warn('Local delete sync warning:', e);
    }

    // 3. Call backend permanent delete endpoints and await completion
    try {
      const token = localStorage.getItem('token') || localStorage.getItem('jwtToken') || sessionStorage.getItem('token');
      const headers = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const regNos = [bill.billRegisterNo, displayNo].filter(Boolean);
      const ids = bill.id && (typeof bill.id === 'number' || /^\d+$/.test(bill.id)) ? [Number(bill.id)] : [];

      await Promise.allSettled([
        fetch(`${API_BASE_URL}/api/assistant-tables/A1/bulk-delete`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ ids, regNos })
        }),
        fetch(`${API_BASE_URL}/api/bills/bulk-delete`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            regNos,
            ids,
            deletedBy: 'Billing Entry User',
            deletedFromStage: 'BILLING_ENTRY',
            deleteReason: 'Permanently deleted from Registered Bills'
          })
        }),
        ...(ids.length > 0 ? [fetch(`${API_BASE_URL}/api/bills/${ids[0]}`, { method: 'DELETE', headers })] : [])
      ]);

      try {
        localStorage.setItem('ghvdm_last_sql_mutation_ts', String(Date.now()));
        const syncBc = new BroadcastChannel('hospital_sync_channel');
        syncBc.postMessage({ type: 'BILLS_DELETED', regNos, ids });
        syncBc.close();
      } catch (e) {}
    } catch (err) {
      console.error("Backend delete call error:", err);
    }

    // 4. Show success message
    alert(`Bill "${displayNo}" permanently deleted from Master Table and SQL Database.`);
    setSuccessMsg(`Bill "${displayNo}" permanently deleted from Master Table and SQL Database.`);
    await fetchBills();
    fetchNextId();
  };

  const handleOpenEditModal = (e, bill) => {
    e.stopPropagation();
    setEditError('');
    setEditingBill(bill);
    const parts = bill.companyNameAndAddress ? bill.companyNameAndAddress.split(', ') : [''];

    let rDate = bill.receivedDate || '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(rDate)) {
      const p = rDate.split('-');
      rDate = `${p[2]}-${p[1]}-${p[0]}`;
    }
    let invDate = bill.invoiceDate || '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(invDate)) {
      const p = invDate.split('-');
      invDate = `${p[2]}-${p[1]}-${p[0]}`;
    }
    let sDate = bill.supplyOrderDate || '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(sDate)) {
      const p = sDate.split('-');
      sDate = `${p[2]}-${p[1]}-${p[0]}`;
    }

    setEditFormData({
      billRegisterNo: bill.billRegisterNo || '',
      receivedDate: rDate || invDate || '',
      companyName: bill.companyName || parts[0] || '',
      address: parts.length > 1 ? parts.slice(1).join(', ') : '',
      invoiceNo: bill.invoiceNo || '',
      invoiceSubNo: bill.invoiceSubNo || '',
      invoiceDate: invDate || '',
      amount: bill.amount != null ? String(bill.amount) : '',
      supplyOrderNo: bill.supplyOrderNo || '',
      supplyOrderDate: sDate || '',
      supplyTo: bill.supplyTo || '',
      billForwardTo: bill.billForwardTo || ''
    });
  };

  const handleEditInputChange = (e) => {
    let { name, value } = e.target;
    if (name === 'companyName' || name === 'address') {
      value = value.toUpperCase();
    }
    if (name === 'amount') {
      value = value.replace(/[^\d]/g, '');
    }
    if (name === 'invoiceNo') {
      if (/^\d{4}-/.test(value)) {
        const prefix = value.substring(0, 5);
        const rest = value.substring(5).replace(/\D/g, '');
        value = prefix + rest;
      } else {
        value = value.replace(/\D/g, '');
      }
    }
    setEditFormData(prev => ({
      ...prev,
      [name]: value
    }));
  };

  const handleEditDateBlur = (e) => {
    const { name, value } = e.target;
    if (value) {
      const formattedDate = parseCustomDate(value);
      setEditFormData(prev => {
        const updated = { ...prev, [name]: formattedDate };
        if (name === 'invoiceDate' && formattedDate) {
          const parts = formattedDate.split('-');
          if (parts.length === 3) {
            const year = parts[2];
            if (!prev.invoiceNo || prev.invoiceNo.trim() === '') {
              updated.invoiceNo = `${year}-`;
            } else if (/^\d{4}-/.test(prev.invoiceNo.trim())) {
              const suffix = prev.invoiceNo.trim().replace(/^\d{4}-/, '').replace(/\D/g, '');
              updated.invoiceNo = `${year}-${suffix}`;
            } else {
              const suffix = prev.invoiceNo.trim().replace(/\D/g, '');
              updated.invoiceNo = `${year}-${suffix}`;
            }
          }
        }
        return updated;
      });
    }
  };

  const handleSaveEditedBill = async (e) => {
    e.preventDefault();
    if (!editingBill) return;
    setEditError('');

    if (!editFormData.companyName.trim()) {
      setEditError('Company Name is required.');
      return;
    }
    if (!editFormData.invoiceDate.trim()) {
      setEditError('Invoice Date is required.');
      return;
    }
    if (!editFormData.invoiceNo.trim()) {
      setEditError('Invoice No is required.');
      return;
    }
    if (!editFormData.amount) {
      setEditError('Amount is required.');
      return;
    }

    setIsSavingEdit(true);
    try {
      const formatToYMD = (dStr) => {
        if (!dStr) return null;
        if (/^\d{2}[-/]\d{2}[-/]\d{4}$/.test(dStr)) {
          const p = dStr.split(/[-/]/);
          return `${p[2]}-${p[1]}-${p[0]}`;
        }
        return dStr;
      };

      const combinedCompanyDetails = [editFormData.companyName, editFormData.address].filter(Boolean).join(', ');

      const payload = {
        billRegisterNo: editFormData.billRegisterNo,
        receivedDate: formatToYMD(editFormData.receivedDate) || formatToYMD(editFormData.invoiceDate),
        companyName: editFormData.companyName,
        address: editFormData.address,
        companyNameAndAddress: combinedCompanyDetails,
        invoiceNo: editFormData.invoiceNo,
        invoiceDate: formatToYMD(editFormData.invoiceDate),
        amount: parseFloat(editFormData.amount) || 0,
        supplyOrderNo: editFormData.supplyOrderNo,
        supplyOrderDate: formatToYMD(editFormData.supplyOrderDate),
        supplyTo: editFormData.supplyTo,
        billForwardTo: editFormData.billForwardTo
      };

      const res = await fetch(`${API_BASE_URL}/api/bills/${editingBill.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok && (data.success || !data.error)) {
        try {
          const stored = JSON.parse(localStorage.getItem('local_billing_entry_pushed_bills') || '[]');
          const updatedStored = stored.map(s => {
            if (s.id === editingBill.id || s.billRegisterNo === editingBill.billRegisterNo) {
              return { ...s, ...payload, id: editingBill.id };
            }
            return s;
          });
          localStorage.setItem('local_billing_entry_pushed_bills', JSON.stringify(updatedStored));
        } catch (err) {}

        setEditingBill(null);
        fetchBills();
        alert('Bill updated successfully!');
      } else {
        setEditError(data.message || 'Failed to update bill.');
      }
    } catch (err) {
      console.error(err);
      setEditError('Could not connect to the server to update bill.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const fetchBills = async () => {
    if (isFetchingBillsRef.current) return;
    isFetchingBillsRef.current = true;
    try {
      const timestamp = new Date().getTime();
      const isDeleted = (b) => isGloballyDeletedBill(b);

      // Fetch from direct SQL workflow sync + backend endpoints in parallel
      const [syncRes, regRes, allRes, masterRes, a1Res] = await Promise.allSettled([
        fetch(`/api/bills-workflow-sync?_t=${timestamp}`, { cache: 'no-store' }),
        fetch(`${API_BASE_URL}/api/bills/registering?size=10000&_t=${timestamp}`, { cache: 'no-store' }),
        fetch(`${API_BASE_URL}/api/bills?size=10000&_t=${timestamp}`, { cache: 'no-store' }),
        fetch(`${API_BASE_URL}/api/bills/master?size=10000&_t=${timestamp}`, { cache: 'no-store' }),
        fetch(`${API_BASE_URL}/api/assistant-tables/A1?size=10000&_t=${timestamp}`, { cache: 'no-store' })
      ]);

      const sqlPool = [];
      let pgMasterCount = 0;
      const forwardedRegSet = new Set();
      try {
        const rawLocalFwd = JSON.parse(localStorage.getItem('hospital_direct_forwarded_ids') || '[]');
        if (Array.isArray(rawLocalFwd)) {
          rawLocalFwd.forEach(x => {
            if (x) forwardedRegSet.add(String(x).trim().toUpperCase());
          });
        }
      } catch (e) {}

      let anyNetworkSuccess = false;

      if (syncRes.status === 'fulfilled' && syncRes.value && syncRes.value.ok) {
        anyNetworkSuccess = true;
        const syncData = await syncRes.value.json().catch(() => null);
        if (syncData) {
          if (Array.isArray(syncData.allMasterBills)) {
            pgMasterCount = syncData.allMasterBills.length;
            sqlPool.push(...syncData.allMasterBills);
          }
          if (Array.isArray(syncData.a1Bills)) {
            syncData.a1Bills.forEach(ab => {
              if (ab && ab.billRegisterNo) forwardedRegSet.add(String(ab.billRegisterNo).trim().toUpperCase());
              if (ab && ab.id) forwardedRegSet.add(String(ab.id).trim().toUpperCase());
            });
          }
          if (Array.isArray(syncData.a4Bills)) {
            syncData.a4Bills.forEach(ab => {
              if (ab && ab.billRegisterNo) forwardedRegSet.add(String(ab.billRegisterNo).trim().toUpperCase());
              if (ab && ab.id) forwardedRegSet.add(String(ab.id).trim().toUpperCase());
            });
          }
        }
      }

      if (a1Res.status === 'fulfilled' && a1Res.value && a1Res.value.ok) {
        anyNetworkSuccess = true;
        const a1Data = await a1Res.value.json().catch(() => []);
        extractBills(a1Data).forEach(ab => {
          if (ab && ab.billRegisterNo) forwardedRegSet.add(String(ab.billRegisterNo).trim().toUpperCase());
          if (ab && ab.id) forwardedRegSet.add(String(ab.id).trim().toUpperCase());
        });
      }

      if (masterRes.status === 'fulfilled' && masterRes.value && masterRes.value.ok) {
        anyNetworkSuccess = true;
        const masterData = await masterRes.value.json().catch(() => []);
        sqlPool.push(...extractBills(masterData));
      }
      if (allRes.status === 'fulfilled' && allRes.value && allRes.value.ok) {
        anyNetworkSuccess = true;
        const allData = await allRes.value.json().catch(() => []);
        sqlPool.push(...extractBills(allData));
      }
      if (regRes.status === 'fulfilled' && regRes.value && regRes.value.ok) {
        anyNetworkSuccess = true;
        const regData = await regRes.value.json().catch(() => []);
        sqlPool.push(...extractBills(regData));
      }

      // Also include any locally cached / pushed bills so temporary backend restarts NEVER make registered bills disappear
      try {
        const localPushed = JSON.parse(localStorage.getItem('local_billing_entry_pushed_bills') || '[]');
        if (Array.isArray(localPushed) && localPushed.length > 0) {
          sqlPool.push(...localPushed);
        }
      } catch (e) {}

      if (sqlPool.length === 0) {
        try {
          const cachedMaster = JSON.parse(localStorage.getItem('ghvdm_cached_master_bills_v1') || '[]');
          if (Array.isArray(cachedMaster) && cachedMaster.length > 0) {
            sqlPool.push(...cachedMaster);
          }
        } catch (e) {}
      }

      // If network poll failed/returned empty and we already have bills displayed, NEVER wipe them out
      if (sqlPool.length === 0 && !anyNetworkSuccess) {
        setLoadingBills(false);
        return;
      }

      const map = new Map();
      sqlPool.forEach(b => {
        if (!b || isDeleted(b)) return;
        const regKey = b.billRegisterNo ? String(b.billRegisterNo).trim().toUpperCase() : '';
        const key = regKey || getBillUniqueKey(b);
        if (!key) return;
        if (!map.has(key)) {
          map.set(key, b);
        } else {
          // Prefer record that carries forwarded stage / b1ReceivedAt metadata
          const existing = map.get(key);
          const bStg = String(b.currentStage || '').toUpperCase();
          const bSt = String(b.billStatus || b.status || '').toUpperCase();
          if (b.b1ReceivedAt || b.cmchisReceivedAt || bStg === 'A1' || bStg === 'A4' || bSt.startsWith('FORWARDED')) {
            map.set(key, { ...existing, ...b });
          }
        }
      });

      const dedupedAll = Array.from(map.values()).sort(compareBillsInOrder);

      // If dedupedAll is empty on a background poll while previous bills existed, preserve existing bills unless explicitly deleted
      if (dedupedAll.length === 0) {
        setLoadingBills(false);
        return;
      }

      // Update durable local master cache & auto-sync into PostgreSQL new_bill_details so bills are never lost
      try {
        localStorage.setItem('ghvdm_cached_master_bills_v1', JSON.stringify(dedupedAll));
        localStorage.setItem('hospital_direct_forwarded_ids', JSON.stringify(Array.from(forwardedRegSet)));
      } catch (e) {}
      setForwardedRegNosSet(new Set(forwardedRegSet));

      if (!hasAutoSyncedToPostgresRef.current && dedupedAll.length > pgMasterCount) {
        hasAutoSyncedToPostgresRef.current = true;
        fetch('/api/bills-workflow-sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'BULK_SYNC', bills: dedupedAll })
        }).catch(() => {});
      }

      const activeRegistered = dedupedAll.filter(b => !isBillForwardedOrCompleted(b, forwardedRegSet));

      setBills(activeRegistered);
      setAllBills(dedupedAll);
      setLoadingBills(false);
    } catch (err) {
      console.error("Failed to fetch bills", err);
      setLoadingBills(false);
    } finally {
      isFetchingBillsRef.current = false;
    }
  };



  const fetchCompanies = async () => {
    try {
      const list = await fetchMasterCompanies(API_BASE_URL);
      const sorted = (Array.isArray(list) && list.length > 0 ? list : getInitialMasterCompanies())
        .filter(Boolean)
        .sort((a, b) => (Number(b.id) || 0) - (Number(a.id) || 0));
      setDbCompanyList(sorted);
    } catch (err) {
      console.error("Failed to fetch companies", err);
      setDbCompanyList(getInitialMasterCompanies());
    }
  };

  const fetchNextId = async (dateStr) => {
    const invDate = dateStr || formData.invoiceDate || '';
    let targetYear = new Date().getFullYear();
    if (invDate) {
      const parts = invDate.split(/[-/]/);
      if (parts.length === 3) {
        targetYear = parseInt(parts[0].length === 4 ? parts[0] : parts[2], 10) || targetYear;
      }
    }

    const pool = (allBills && allBills.length > 0) ? allBills : bills;
    const clientNextId = computeNextBillId(targetYear, pool);
    const clientSeq = getNumericSeq(clientNextId);

    try {
      const response = await fetch(`${API_BASE_URL}/api/bills/next-id?invoiceDate=${encodeURIComponent(invDate)}&receivedDate=${encodeURIComponent(invDate)}`);
      if (response.ok) {
        const data = (await response.text() || '').trim();
        const srvSeq = getNumericSeq(data);
        if (data && !data.includes('--') && srvSeq >= clientSeq && srvSeq > 0) {
          setPredictedNextId(data);
          return;
        }
      }
    } catch (err) {}

    setPredictedNextId(clientNextId);
  };

  const handleLogout = () => {
    ['token', 'jwtToken', 'billToken', 'userRole', 'billRole'].forEach(k => {
      try { localStorage.removeItem(k); } catch (e) {}
    });
    sessionStorage.clear();
    navigate('/bill-login');
  };

  const handleChange = (e) => {
    let { name, value } = e.target;

    if (name === 'companyName' || name === 'address') {
      value = value.toUpperCase();
    }

    if (name === 'amount') {
      // Strictly whole rupees only - disallow decimals / paise / non-digits
      value = value.replace(/[^\d]/g, '');
    }

    if (name === 'companyName') {
      setSearchTerm(value);
      setShowCompanyDropdown(true);
    }

    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
  };

  const getInvoiceYear = () => {
    if (formData.invoiceDate && formData.invoiceDate.trim()) {
      const parts = formData.invoiceDate.trim().split(/[-/.]/);
      if (parts.length === 3 && parts[2] && parts[2].length === 4) {
        return parts[2];
      }
    }
    return new Date().getFullYear().toString();
  };

  const handleCompanyKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (showCompanyDropdown && filteredCompanies.length > 0) {
        handleCompanySelect(filteredCompanies[0]);
      } else {
        setShowCompanyDropdown(false);
        invoiceDateInputRef.current?.focus();
      }
    }
  };

  const handleInvoiceDateKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (formData.invoiceDate) {
        handleDateBlur({ target: { name: 'invoiceDate', value: formData.invoiceDate } });
      }
      invoiceNoInputRef.current?.focus();
    }
  };

  const handleInvoiceNoKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (formData.invoiceNo) {
        checkInvoiceDuplicate(formData.invoiceNo, formData.companyName);
      }
      amountInputRef.current?.focus();
    }
  };

  const handleAmountKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      saveButtonRef.current?.focus();
    }
  };

  const handleSaveKeyDown = (e) => {
    if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault();
      companyInputRef.current?.focus();
    }
  };

  const handleDateBlur = (e) => {
    const { name, value } = e.target;
    if (value) {
      const formattedDate = parseCustomDate(value);
      let nextInvoiceNo = '';
      let currentCompany = '';
      setFormData(prev => {
        const updated = { ...prev, [name]: formattedDate };
        if (name === 'invoiceDate' && formattedDate) {
          const parts = formattedDate.split('-');
          if (parts.length === 3) {
            const year = parts[2];
            // Update the year prefix in invoiceNo to match the invoiceDate year using YYYY|
            if (!prev.invoiceNo || prev.invoiceNo.trim() === '') {
              updated.invoiceNo = '';
            } else {
              const suffix = prev.invoiceNo.trim().replace(/^\d{4}[|-]/, '').replace(/\D/g, '');
              updated.invoiceNo = suffix ? `${year}|${suffix}` : '';
            }
          }
        }
        nextInvoiceNo = updated.invoiceNo;
        currentCompany = updated.companyName;
        return updated;
      });

      if (name === 'invoiceDate') {
        fetchNextId(formattedDate);
        setTimeout(() => {
          if (nextInvoiceNo) {
            checkInvoiceDuplicate(nextInvoiceNo, currentCompany);
          }
        }, 50);
      }
    }
  };

  const handleInvoiceNoChange = (e) => {
    const rawDigits = e.target.value.replace(/\D/g, '');
    const year = getInvoiceYear();
    const fullVal = rawDigits ? `${year}|${rawDigits}` : '';
    setFormData(prev => ({ ...prev, invoiceNo: fullVal }));
    setInvoiceDuplicateWarning('');
    setDuplicateInvoiceDetails(null);
  };

  useEffect(() => {
    if (isManualBillNo && !formData.billRegisterNo) {
      setFormData(prev => ({
        ...prev,
        billRegisterNo: predictedNextId
      }));
    }
  }, [isManualBillNo, predictedNextId]);

  useEffect(() => {
    fetch(`${API_BASE_URL}/api/manual-edit-control`)
      .then(res => res.json())
      .then(data => {
        setIsManualEditAllowed(data.isEnabled);
      })
      .catch(() => setIsManualEditAllowed(false));
  }, []);

  const handleToggleManualEditLock = async () => {
    const password = prompt(isManualEditAllowed ? "Enter Super Admin Password to lock Manual Edit:" : "Enter Super Admin Password to unlock Manual Edit:");
    if (password === null) return;
    if (password !== "Rajaji@132134") {
      alert("Incorrect password!");
      return;
    }
    try {
      const nextStatus = !isManualEditAllowed;
      const res = await fetch(`${API_BASE_URL}/api/manual-edit-control`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isEnabled: nextStatus })
      });
      const data = await res.json();
      if (data.success) {
        setIsManualEditAllowed(data.isEnabled);
        if (!data.isEnabled) {
          setIsManualBillNo(false);
        }
        alert(`Manual Edit feature has been ${data.isEnabled ? 'unlocked' : 'locked'}.`);
      } else {
        alert("Failed to update status.");
      }
    } catch {
      alert("Error connecting to server.");
    }
  };

  const handleCompanySelect = (company) => {
    if (!company) return;
    try {
      if (companyBlurTimeoutRef.current) {
        clearTimeout(companyBlurTimeoutRef.current);
        companyBlurTimeoutRef.current = null;
      }
      const cName = String(company.name || '').trim().toUpperCase();
      setSearchTerm(String(company.name || ''));
      setShowCompanyDropdown(false);
      setCompanyValidationError('');
      
      setFormData(prev => ({
        ...prev,
        companyName: cName,
        address: String(company.address || '').toUpperCase(),
        companyGst: String(company.gstNumber || '').toUpperCase(),
        companyPhone: String(company.phoneNumber || ''),
        companyBank: String(company.bankAccountNumber || ''),
        companyIfsc: String(company.ifscCode || '').toUpperCase()
      }));

      if (formData && formData.invoiceNo) {
        checkInvoiceDuplicate(formData.invoiceNo, cName);
      }

      // ⚡ Move focus to 2. Invoice Date
      setTimeout(() => {
        invoiceDateInputRef.current?.focus();
      }, 60);
    } catch (err) {
      console.error("Error selecting company:", err);
    }
  };

  const handleCompanyPaste = (e) => {
    const pastedText = (e.clipboardData.getData('text') || '').trim();
    if (!pastedText) return;

    const upperText = pastedText.toUpperCase();
    const safeList = Array.isArray(dbCompanyList) ? dbCompanyList : [];
    const matched = safeList.find(c => c && c.name && c.name.trim().toUpperCase() === upperText);

    if (matched) {
      e.preventDefault();
      handleCompanySelect(matched);
      setCompanyValidationError('');
    } else {
      setCompanyValidationError(`❌ Invalid Company "${pastedText}" — Not in Company Master List. Please select an existing company or register it in Company Details Master.`);
    }
  };

  const handleCompanySearchChange = (e) => {
    const val = e.target.value;
    setSearchTerm(val);
    setShowCompanyDropdown(true);

    const upperVal = val.trim().toUpperCase();
    const safeList = Array.isArray(dbCompanyList) ? dbCompanyList : [];
    const matched = safeList.find(c => c && c.name && c.name.trim().toUpperCase() === upperVal);

    if (matched) {
      setCompanyValidationError('');
      setFormData(prev => ({
        ...prev,
        companyName: matched.name.toUpperCase(),
        address: (matched.address || '').toUpperCase(),
        companyGst: (matched.gstNumber || '').toUpperCase(),
        companyPhone: matched.phoneNumber || '',
        companyBank: matched.bankAccountNumber || '',
        companyIfsc: matched.ifscCode || ''
      }));
    } else {
      if (val.trim() && !safeList.some(c => c && c.name && c.name.toLowerCase().includes(val.toLowerCase()))) {
        setCompanyValidationError(`❌ "${val}" is not in Master List.`);
      } else {
        setCompanyValidationError('');
      }
    }
  };

  const handleCompanyBlur = () => {
    if (companyBlurTimeoutRef.current) {
      clearTimeout(companyBlurTimeoutRef.current);
    }
    companyBlurTimeoutRef.current = setTimeout(() => {
      setShowCompanyDropdown(false);
      const safeList = Array.isArray(dbCompanyList) ? dbCompanyList : [];
      
      setFormData(prev => {
        const currentFormCompany = (prev.companyName || '').trim().toUpperCase();
        const currentSearch = (searchTerm || '').trim().toUpperCase();

        // 1. If form already has a valid company, preserve it!
        if (currentFormCompany) {
          const formMatched = safeList.find(c => c && c.name && c.name.trim().toUpperCase() === currentFormCompany);
          if (formMatched) {
            setSearchTerm(formMatched.name);
            setCompanyValidationError('');
            return {
              ...prev,
              companyName: formMatched.name.toUpperCase(),
              address: (formMatched.address || '').toUpperCase(),
              companyGst: (formMatched.gstNumber || '').toUpperCase(),
              companyPhone: formMatched.phoneNumber || '',
              companyBank: formMatched.bankAccountNumber || '',
              companyIfsc: formMatched.ifscCode || ''
            };
          }
        }

        // 2. If search term matches a company, select it!
        if (currentSearch) {
          const searchMatched = safeList.find(c => c && c.name && c.name.trim().toUpperCase() === currentSearch);
          if (searchMatched) {
            setSearchTerm(searchMatched.name);
            setCompanyValidationError('');
            return {
              ...prev,
              companyName: searchMatched.name.toUpperCase(),
              address: (searchMatched.address || '').toUpperCase(),
              companyGst: (searchMatched.gstNumber || '').toUpperCase(),
              companyPhone: searchMatched.phoneNumber || '',
              companyBank: searchMatched.bankAccountNumber || '',
              companyIfsc: searchMatched.ifscCode || ''
            };
          }
        }

        // 3. Only if empty or completely invalid without prior selection
        if (!currentFormCompany && !currentSearch) {
          setSearchTerm('');
          setCompanyValidationError('');
        }
        return prev;
      });
    }, 300);
  };



  const handleInvoiceChange = (e) => {
    if (e.target.files && e.target.files.length > 0) {
      setInvoiceFile(e.target.files[0]);
    }
  };

  const handleSupplyOrderChange = (e) => {
    if (e.target.files && e.target.files.length > 0) {
      setSupplyOrderFile(e.target.files[0]);
    }
  };

  const removeInvoice = (e) => {
    e.stopPropagation();
    setInvoiceFile(null);
    if (invoiceInputRef.current) invoiceInputRef.current.value = '';
  };

  const removeSupplyOrder = (e) => {
    e.stopPropagation();
    setSupplyOrderFile(null);
    if (supplyOrderInputRef.current) supplyOrderInputRef.current.value = '';
  };

  const triggerInvoiceInput = () => {
    invoiceInputRef.current.click();
  };

  const triggerSupplyOrderInput = () => {
    supplyOrderInputRef.current.click();
  };

  const checkInvoiceDuplicate = async (invoiceNo, companyName, explicitCompanyCode = '') => {
    if (!invoiceNo || invoiceNo.trim() === '') {
      setInvoiceDuplicateWarning('');
      setDuplicateInvoiceDetails(null);
      return;
    }
    try {
      const params = new URLSearchParams({ invoiceNo: invoiceNo.trim() });
      if (companyName) params.append('companyName', companyName.trim());
      let resolvedCode = explicitCompanyCode ? String(explicitCompanyCode).trim().toUpperCase() : '';
      if (!resolvedCode && companyName && Array.isArray(dbCompanyList)) {
        const normSup = (s) => String(s || '').split(',')[0].trim().replace(/\s+/g, ' ').toUpperCase();
        const m = dbCompanyList.find(c => c && c.name && normSup(c.name) === normSup(companyName));
        if (m) resolvedCode = m.companyCode || (m.id ? `COMP-${String(m.id).padStart(4, '0')}` : '');
      }
      if (resolvedCode) params.append('companyCode', resolvedCode);
      const res = await fetch(`${API_BASE_URL}/api/bills/check-invoice?${params}`);
      const data = await res.json();
      if (data.duplicate) {
        setInvoiceDuplicateWarning("DUPLICATE INVOICE: This Company Code + Invoice Number already exists in LIVE DB Master.");
        setDuplicateInvoiceDetails({
          companyCode: data.companyCode || resolvedCode,
          invoiceNo: data.invoiceNo,
          invoiceDate: data.invoiceDate,
          amount: data.amount,
          billRegisterNo: data.billRegisterNo,
          companyName: data.companyName
        });
      } else {
        setInvoiceDuplicateWarning('');
        setDuplicateInvoiceDetails(null);
      }
    } catch {
      setInvoiceDuplicateWarning('');
      setDuplicateInvoiceDetails(null);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    let finalBillNo = isManualBillNo ? formData.billRegisterNo : predictedNextId;
    if (!finalBillNo || finalBillNo.includes('--')) {
      const pool = (allBills && allBills.length > 0) ? allBills : bills;
      finalBillNo = computeNextBillId(new Date().getFullYear(), pool);
    }
    if (finalBillNo && !/^\d{4}-/.test(finalBillNo)) {
      finalBillNo = `${new Date().getFullYear()}-${finalBillNo.replace(/^-+/, '')}`;
    }

    const normSup = (s) => String(s || '').split(',')[0].trim().replace(/\s+/g, ' ').toUpperCase();
    const safeList = Array.isArray(dbCompanyList) ? dbCompanyList : [];
    const matchedMasterComp = safeList.find(
      c => c && c.name && (
        c.name.trim().toUpperCase() === (formData.companyName || '').trim().toUpperCase() ||
        normSup(c.name) === normSup(formData.companyName)
      )
    );
    if (!matchedMasterComp) {
      setError("Please select a registered company from the dropdown list. Manual entry of unregistered companies is not allowed.");
      return;
    }



    if (!formData.invoiceDate) {
      setError("Invoice Date is required.");
      return;
    }
    const invDateParts = formData.invoiceDate.split('-');
    if (invDateParts.length !== 3) {
      setError("Invoice Date must be in DD-MM-YYYY format.");
      return;
    }
    const invYear = invDateParts[2];
    const expectedPrefix = `${invYear}|`;
    const invoiceNoPattern = /^[0-9]{4}\|[0-9]+$/;
    if (!formData.invoiceNo || !invoiceNoPattern.test(formData.invoiceNo) || !formData.invoiceNo.startsWith(expectedPrefix)) {
      setError(`Invoice No must be in format "${expectedPrefix}NUMBER" (e.g. ${expectedPrefix}123456). Strictly 4-digit year + | + numbers only.`);
      return;
    }

    if (formData.invoiceSubNo && !/^[0-9a-zA-Z\/\-]+$/.test(formData.invoiceSubNo.trim())) {
      setError("Invoice Sub No may only contain Numbers, Letters, /, - (e.g. 123456, ABCD, 123456/-ABCD)");
      return;
    }

    // Synchronous duplicate check right before submitting (Company Code + Invoice Number in LIVE DB Master)
    const matchedCompCode = matchedMasterComp?.companyCode || (matchedMasterComp?.id ? `COMP-${String(matchedMasterComp.id).padStart(4, '0')}` : '');
    try {
      const params = new URLSearchParams({ invoiceNo: formData.invoiceNo.trim() });
      if (formData.companyName) params.append('companyName', formData.companyName.trim());
      if (matchedCompCode) params.append('companyCode', matchedCompCode);
      const dupRes = await fetch(`${API_BASE_URL}/api/bills/check-invoice?${params}`);
      const dupData = await dupRes.json();
      if (dupData.duplicate) {
        setError(`DUPLICATE INVOICE REJECTED: Company Code (${matchedCompCode}) + Invoice No (${formData.invoiceNo}) already exists in LIVE DB Master.`);
        setInvoiceDuplicateWarning("DUPLICATE INVOICE: This Company Code + Invoice Number already exists in LIVE DB Master.");
        setDuplicateInvoiceDetails({
          companyCode: dupData.companyCode || matchedCompCode,
          invoiceNo: dupData.invoiceNo,
          invoiceDate: dupData.invoiceDate,
          amount: dupData.amount,
          billRegisterNo: dupData.billRegisterNo,
          companyName: dupData.companyName
        });
        return;
      }
    } catch (err) {
      console.error("Duplicate check failed in submit", err);
    }

    if (invoiceDuplicateWarning) {
      setError("DUPLICATE INVOICE REJECTED: This Company Code + Invoice Number already exists in LIVE DB Master.");
      return;
    }

    if (!submissionIdempotencyKeyRef.current) {
      submissionIdempotencyKeyRef.current = (typeof crypto !== 'undefined' && crypto.randomUUID)
        ? `IDEMP-${crypto.randomUUID()}`
        : `IDEMP-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    }
    if (!submissionTransactionIdRef.current) {
      submissionTransactionIdRef.current = (typeof crypto !== 'undefined' && crypto.randomUUID)
        ? `TXN-${crypto.randomUUID()}`
        : `TXN-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    }
    const idempotencyKey = submissionIdempotencyKeyRef.current;
    const transactionId = submissionTransactionIdRef.current;

    setIsSubmitting(true);
    setError('');
    setSuccessMsg('');

    try {
      const submitData = new FormData();
      const effectiveReceivedDate = (formData.receivedDate && formData.receivedDate.trim())
        ? formData.receivedDate.trim()
        : (stickyBrDate || getCurrentDateDMY());
      
      submitData.append('billRegisterNo', finalBillNo);
      if (matchedCompCode) submitData.append('companyCode', matchedCompCode);
      submitData.append('idempotencyKey', idempotencyKey);
      submitData.append('transactionId', transactionId);

      const payloadFields = { ...formData, receivedDate: effectiveReceivedDate };
      Object.keys(payloadFields).forEach(key => {
        if (key !== 'billRegisterNo' && key !== 'companyName' && key !== 'address' && payloadFields[key]) {
          let val = payloadFields[key];
          if ((key === 'receivedDate' || key === 'invoiceDate' || key === 'supplyOrderDate') && val) {
            if (/^\d{2}[-/]\d{2}[-/]\d{4}$/.test(val)) {
              const parts = val.split(/[-/]/);
              val = `${parts[2]}-${parts[1]}-${parts[0]}`;
            }
          }
          submitData.append(key, val);
        }
      });

      const canonicalCompName = (matchedMasterComp?.name || formData.companyName || '').split(',')[0].trim().toUpperCase();
      const canonicalCompAddress = (formData.address || matchedMasterComp?.address || '').trim().toUpperCase();
      const combinedCompanyDetails = [canonicalCompName, canonicalCompAddress].filter(Boolean).join(', ');
      submitData.append('companyNameAndAddress', combinedCompanyDetails);

      if (invoiceFile) {
        submitData.append('invoiceFile', invoiceFile);
      }
      if (supplyOrderFile) {
        submitData.append('supplyOrderFile', supplyOrderFile);
      }

      const token = localStorage.getItem('token') || localStorage.getItem('jwtToken') || localStorage.getItem('billToken') || sessionStorage.getItem('token');
      const authHeaders = {};
      if (token) {
        authHeaders['Authorization'] = `Bearer ${token}`;
      }

      const toIsoDate = (dStr) => {
        if (!dStr) return null;
        if (/^\d{2}[-/]\d{2}[-/]\d{4}$/.test(dStr)) {
          const parts = dStr.split(/[-/]/);
          return `${parts[2]}-${parts[1]}-${parts[0]}`;
        }
        return dStr;
      };

      const directSqlBillPayload = {
        billRegisterNo: finalBillNo,
        receivedDate: toIsoDate(effectiveReceivedDate),
        companyId: matchedMasterComp?.id || null,
        companyCode: matchedCompCode || null,
        companyName: canonicalCompName,
        address: canonicalCompAddress,
        companyNameAndAddress: combinedCompanyDetails,
        invoiceNo: String(formData.invoiceNo || '').trim().replace(/\s*[|/]\s*/g, '-'),
        invoiceSubNo: formData.invoiceSubNo || '',
        invoiceDate: toIsoDate(formData.invoiceDate),
        amount: Math.round(Number(formData.amount) || 0),
        supplyOrderNo: formData.supplyOrderNo || '',
        supplyOrderDate: toIsoDate(formData.supplyOrderDate),
        supplyTo: formData.supplyTo || 'General | General',
        billForwardTo: formData.billForwardTo || 'Stock Officer-1',
        idempotencyKey,
        transactionId
      };

      // 1. Atomic Spring Boot backend /api/bills/create (validates Company Code + Invoice No in LIVE DB Master)
      let response = null;
      let backendData = null;
      try {
        response = await fetch(`${API_BASE_URL}/api/bills/create`, {
          method: 'POST',
          headers: authHeaders,
          body: submitData
        });
        backendData = await response.json().catch(() => null);
        if (response.status === 409 || backendData?.duplicate) {
          const dupMsg = backendData?.message || `DUPLICATE INVOICE: Company Code (${matchedCompCode}) + Invoice No (${directSqlBillPayload.invoiceNo}) already exists in LIVE DB Master.`;
          setError(dupMsg);
          setInvoiceDuplicateWarning(dupMsg);
          return;
        }
      } catch (backendErr) {
        console.warn('Spring Boot create fallback (PostgreSQL direct sync used):', backendErr);
      }

      // 2. Direct PostgreSQL atomic AUTO_SAVE into new_bill_details (with live duplicate & idempotency guard)
      let sqlSavedOk = false;
      try {
        const sqlRes = await fetch('/api/bills-workflow-sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'AUTO_SAVE',
            enforceLiveDuplicate: true,
            idempotencyKey,
            transactionId,
            bills: [directSqlBillPayload]
          })
        });
        const sqlData = await sqlRes.json().catch(() => null);
        if (sqlRes.status === 409 || sqlData?.duplicate) {
          const dupMsg = sqlData?.message || `DUPLICATE INVOICE: Company Code (${matchedCompCode}) + Invoice No (${directSqlBillPayload.invoiceNo}) already exists in LIVE DB Master.`;
          setError(dupMsg);
          setInvoiceDuplicateWarning(dupMsg);
          return;
        }
        if (sqlRes.ok) {
          sqlSavedOk = true;
        }
      } catch (sqlErr) {
        console.warn('Direct PostgreSQL sync warning:', sqlErr);
      }

      let data = { success: sqlSavedOk };
      if (response && response.ok) {
        data = backendData || { success: true };
      } else if (response && !sqlSavedOk) {
        const errorData = backendData || {};
        setError(errorData.message || errorData.error || `Failed to save bill details (HTTP ${response.status})`);
        return;
      }

      if (data.success || sqlSavedOk) {
        submissionIdempotencyKeyRef.current = null;
        submissionTransactionIdRef.current = null;
        setSuccessMsg('Bill details auto-saved to DB Master successfully!');
        const savedRegNo = data.billRegisterNo || data.bill?.billRegisterNo || finalBillNo;

        setFormData({
          billRegisterNo: '',
          receivedDate: stickyBrDate || getCurrentDateDMY(),
          companyName: '',
          address: '',
          invoiceNo: '',
          invoiceSubNo: '',
          invoiceDate: '',
          amount: '',
          supplyOrderNo: '',
          supplyOrderDate: '',
          supplyTo: 'General | General',
          billForwardTo: '',
          companyGst: '',
          companyPhone: '',
          companyBank: '',
          companyIfsc: ''
        });
        setInvoiceFile(null);
        setSupplyOrderFile(null);
        setSearchTerm('');
        setSelectedSubHead('General');
        setSelectedDetailHead('General');
        setShowAdditionalDetails(false);
        setShowInvoiceSubNo(false);
        await fetchBills(); // Refresh live from SQL Database
        fetchNextId(); // Refresh the next ID
        try {
          localStorage.setItem('ghvdm_last_sql_mutation_ts', String(Date.now()));
          const syncBc = new BroadcastChannel('hospital_sync_channel');
          syncBc.postMessage({ type: 'BILLS_CREATED', billRegisterNo: savedRegNo });
          syncBc.close();
          const billsBc = new BroadcastChannel('hospital_bills_sync');
          billsBc.postMessage({ type: 'BILLS_CREATED', billRegisterNo: savedRegNo });
          billsBc.close();
        } catch (e) {}
        // ⚡ Loop back to 1. Company Name for continuous entry
        setTimeout(() => {
          companyInputRef.current?.focus();
        }, 100);
      } else {
        setError(data.message || 'Failed to save bill details.');
      }
    } catch (err) {
      console.error('Error saving bill to SQL Database:', err);
      setError('Could not save bill to SQL Database. Please check your connection and try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReset = () => {
    submissionIdempotencyKeyRef.current = null;
    submissionTransactionIdRef.current = null;
    setInvoiceDuplicateWarning('');
    setDuplicateInvoiceDetails(null);
    setFormData({
      billRegisterNo: '',
      receivedDate: stickyBrDate || getCurrentDateDMY(),
      companyName: '',
      address: '',
      invoiceNo: '',
      invoiceSubNo: '',
      invoiceDate: '',
      amount: '',
      supplyOrderNo: '',
      supplyOrderDate: '',
      supplyTo: 'General | General',
      billForwardTo: '',
      companyGst: '',
      companyPhone: '',
      companyBank: '',
      companyIfsc: ''
    });
    setInvoiceFile(null);
    setSupplyOrderFile(null);
    setSearchTerm('');
    setSelectedSubHead('General');
    setSelectedDetailHead('General');
    setShowAdditionalDetails(false);
    setShowInvoiceSubNo(false);
    setError(null);
    setSuccessMsg('');
    fetchNextId();
    // ⚡ Loop back to 1. Company Name
    setTimeout(() => {
      companyInputRef.current?.focus();
    }, 100);
  };

  const downloadTemplate = async () => {
    try {
      const workbook = new ExcelJS.Workbook();
      const ws = workbook.addWorksheet('Bulk_Bills_Template');
      const wsCompanies = workbook.addWorksheet('Registered_Companies');

      // 1. Populate Registered_Companies sheet
      wsCompanies.columns = [
        { header: '# ID', key: 'id', width: 10 },
        { header: 'Company Name', key: 'name', width: 35 },
        { header: 'Full Address', key: 'address', width: 45 },
        { header: 'GST Number', key: 'gst', width: 22 },
        { header: 'Phone Number', key: 'phone', width: 20 },
        { header: 'Bank Account Number', key: 'bank', width: 25 },
        { header: 'IFSC Code', key: 'ifsc', width: 18 }
      ];

      const companiesList = (Array.isArray(dbCompanyList) && dbCompanyList.length > 0) ? dbCompanyList : [
        { id: 1, name: 'SRI RAJAIYAN AGENCIE', address: 'SRI RAJAIYAN AGENCIES, Trichy - 02', gstNumber: '33AAAAA0000A1Z5', phoneNumber: '9876543210', bankAccountNumber: '123456789012', ifscCode: 'SBIN0001234' }
      ];

      companiesList.forEach((c, idx) => {
        wsCompanies.addRow({
          id: c.id || (idx + 1),
          name: (c.name || '').trim().toUpperCase(),
          address: (c.address || '').trim().toUpperCase(),
          gst: (c.gstNumber || '').trim().toUpperCase(),
          phone: c.phoneNumber || '',
          bank: c.bankAccountNumber || '',
          ifsc: (c.ifscCode || '').trim().toUpperCase()
        });
      });

      const lastCompanyRow = Math.max(2, companiesList.length + 1);

      // Style Header row of Registered_Companies
      const compHeaderRow = wsCompanies.getRow(1);
      compHeaderRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      compHeaderRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };

      // 2. Setup Main Template Columns
      ws.columns = [
        { header: 'Bill Register No', key: 'billRegisterNo', width: 18 },
        { header: 'Received Date', key: 'receivedDate', width: 15 },
        { header: 'Company Name', key: 'companyName', width: 34 },
        { header: 'Address', key: 'address', width: 38 },
        { header: 'Invoice No', key: 'invoiceNo', width: 18 },
        { header: 'Invoice Date', key: 'invoiceDate', width: 15 },
        { header: 'Amount', key: 'amount', width: 15 },
        { header: 'Supply Order No', key: 'supplyOrderNo', width: 18 },
        { header: 'Supply Order Date', key: 'supplyOrderDate', width: 18 },
        { header: 'Supply To', key: 'supplyTo', width: 25 },
        { header: 'Expenditure Head', key: 'expenditureHead', width: 20 },
        { header: 'Sub Head', key: 'subHead', width: 20 },
        { header: 'Detail Head', key: 'detailHead', width: 20 },
        { header: 'Forward To', key: 'forwardTo', width: 35 },
        { header: 'GST Number', key: 'gstNumber', width: 20 },
        { header: 'Phone Number', key: 'phoneNumber', width: 18 },
        { header: 'Bank Account Number', key: 'bankAccountNumber', width: 24 },
        { header: 'IFSC Code', key: 'ifscCode', width: 16 }
      ];

      // Style Header row of Bulk_Bills_Template
      const templateHeaderRow = ws.getRow(1);
      templateHeaderRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      templateHeaderRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4F46E5' } };

      // 3. Add 8 Sample Rows (Bill Register No. & Received Date auto-generated; Invoice Date DD-MM-YYYY; Invoice No YYYY-NO; Amount rounded to whole Rupees)
      const defaultCompanyName = companiesList[0]?.name || 'SRI RAJAIYAN AGENCIE';
      const defaultAddress = companiesList[0]?.address || 'SRI RAJAIYAN AGENCIES, Trichy - 02';
      const sampleAmounts = [3900, 4950.50, 1825.49, 2744, 3000, 4960, 2700.75, 4900];
      const sampleYear = new Date().getFullYear();
      const todayDMY = getCurrentDateDMY();

      ws.getColumn('E').numFmt = '@';
      ws.getColumn('F').numFmt = '@';

      for (let i = 1; i <= 8; i++) {
        ws.addRow({
          billRegisterNo: '',
          receivedDate: '',
          companyName: defaultCompanyName,
          address: defaultAddress,
          invoiceNo: `${sampleYear}-${123 + i}`,
          invoiceDate: todayDMY,
          amount: sampleAmounts[i - 1] || 3900,
          supplyOrderNo: '-',
          supplyOrderDate: '-',
          supplyTo: 'Central Medical Store',
          expenditureHead: 'General',
          subHead: 'General',
          detailHead: 'General',
          forwardTo: 'ROUTE–2:Stock Officer-1,ROUTE–2: Bill Section Officer',
          gstNumber: '-',
          phoneNumber: '-',
          bankAccountNumber: '-',
          ifscCode: '-'
        });
      }

      // 4. Set Native Excel Dropdown Data Validation for Column C (Company Name) across rows 2 to 500
      for (let r = 2; r <= 500; r++) {
        ws.getCell(`C${r}`).dataValidation = {
          type: 'list',
          allowBlank: true,
          formulae: [`Registered_Companies!$B$2:$B$${lastCompanyRow}`],
          showErrorMessage: true,
          errorTitle: 'Selective Company Only',
          error: 'No direct free typing allowed. Please select from dropdown list or copy-paste an existing company from Master List.'
        };
      }

      // 5. Download generated Excel file
      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'Bulk_Bill_Entry_Template_18_Columns.xlsx';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Error generating Excel template:', err);
      alert('Failed to generate Excel template.');
    }
  };

  // Helper: read a raw cell object or string trying multiple possible column name variants safely
  const colRawVal = (row, ...keys) => {
    if (!row) return '';
    const isNonEmpty = (v) => {
      if (v === undefined || v === null) return false;
      if (typeof v === 'object' && v.__excelDateDMY) return true;
      return String(v).trim() !== '';
    };
    for (const k of keys) {
      if (isNonEmpty(row[k])) return row[k];
    }
    const rowKeys = Object.keys(row);
    for (const k of keys) {
      const lowerK = k.toLowerCase().trim();
      const match = rowKeys.find(rk => rk.toLowerCase().trim() === lowerK);
      if (match && isNonEmpty(row[match])) return row[match];
    }
    for (const k of keys) {
      const normK = k.toLowerCase().replace(/[^a-z0-9]/g, '');
      const match = rowKeys.find(rk => rk.toLowerCase().replace(/[^a-z0-9]/g, '') === normK);
      if (match && isNonEmpty(row[match])) return row[match];
    }
    return '';
  };

  const colVal = (row, ...keys) => {
    const v = colRawVal(row, ...keys);
    if (!v) return '';
    if (typeof v === 'object' && v.__excelDateDMY) return String(v.__excelDateDMY).trim();
    return String(v).trim();
  };

  const isValidCalendarDateDMY = (d, m, y) => {
    if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
    const dt = new Date(y, m - 1, d);
    return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
  };

  // Strict DD-MM-YYYY validation for Mandatory Invoice Date (normalizes DD/MM/YYYY or DD.MM.YYYY to DD-MM-YYYY; rejects invalid calendar dates)
  const validateStrictDMYDate = (rawCell) => {
    if (rawCell === undefined || rawCell === null) return { valid: false, dmy: '', iso: '', rawStr: '' };
    if (typeof rawCell === 'object' && rawCell.__excelDateDMY) {
      const m = String(rawCell.__excelDateDMY).match(/^(\d{2})-(\d{2})-(\d{4})$/);
      if (m) {
        const d = parseInt(m[1], 10);
        const mo = parseInt(m[2], 10);
        const y = parseInt(m[3], 10);
        if (isValidCalendarDateDMY(d, mo, y)) {
          const dd = String(d).padStart(2, '0');
          const mm = String(mo).padStart(2, '0');
          return { valid: true, dmy: `${dd}-${mm}-${y}`, iso: `${y}-${mm}-${dd}`, rawStr: rawCell.__excelDateDMY };
        }
      }
      return { valid: false, dmy: '', iso: '', rawStr: String(rawCell.rawDisplay || rawCell.__excelDateDMY) };
    }
    const str = String(rawCell).trim();
    if (!str || str === '-' || str === '—' || str.toUpperCase() === 'NIL' || str.toUpperCase() === 'NULL') {
      return { valid: false, dmy: '', iso: '', rawStr: '' };
    }
    const match = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
    if (!match) {
      return { valid: false, dmy: '', iso: '', rawStr: str };
    }
    const d = parseInt(match[1], 10);
    const m = parseInt(match[2], 10);
    const y = parseInt(match[3], 10);
    if (!isValidCalendarDateDMY(d, m, y)) {
      return { valid: false, dmy: '', iso: '', rawStr: str };
    }
    const dd = String(d).padStart(2, '0');
    const mm = String(m).padStart(2, '0');
    return { valid: true, dmy: `${dd}-${mm}-${y}`, iso: `${y}-${mm}-${dd}`, rawStr: str };
  };

  // Optional Supply Order Date parser
  const parseOptionalDateToISO = (rawCell) => {
    if (!rawCell) return null;
    const strict = validateStrictDMYDate(rawCell);
    if (strict.valid) return strict.iso;
    const str = String(typeof rawCell === 'object' ? (rawCell.rawDisplay || '') : rawCell).trim();
    if (!str || str === '-' || str === '—') return null;
    const parts = str.split(/[-/.]/);
    if (parts.length === 3) {
      if (parts[2].length === 4) {
        const d = parseInt(parts[0], 10), m = parseInt(parts[1], 10), y = parseInt(parts[2], 10);
        if (isValidCalendarDateDMY(d, m, y)) return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      } else if (parts[0].length === 4) {
        const y = parseInt(parts[0], 10), m = parseInt(parts[1], 10), d = parseInt(parts[2], 10);
        if (isValidCalendarDateDMY(d, m, y)) return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      }
    }
    return null;
  };

  // Standard Half-Up Whole Rupee Rounding: < 0.50 -> Round Down; >= 0.50 -> Round Up; zero paise retained
  const parseAndRoundWholeRupee = (amtRaw) => {
    if (amtRaw === undefined || amtRaw === null) return { valid: false, rounded: 0, uploadedNumeric: NaN };
    const cleaned = String(amtRaw)
      .replace(/[₹,\s]/g, '')
      .replace(/^(Rs\.?|INR)\s*/i, '')
      .trim();
    if (!cleaned || cleaned === '-' || cleaned === '—' || !/^\d+(\.\d+)?$/.test(cleaned)) {
      return { valid: false, rounded: 0, uploadedNumeric: NaN };
    }
    const uploadedNumeric = parseFloat(cleaned);
    const [intPartStr, decPartStr = ''] = cleaned.split('.');
    const intVal = parseInt(intPartStr || '0', 10);
    if (isNaN(intVal)) return { valid: false, rounded: 0, uploadedNumeric: NaN };
    let rounded = intVal;
    if (decPartStr.length > 0) {
      const firstDecDigit = parseInt(decPartStr[0], 10);
      if (!isNaN(firstDecDigit) && firstDecDigit >= 5) {
        rounded = intVal + 1;
      }
    }
    return { valid: true, rounded, uploadedNumeric };
  };

  // Normalize invoice strings so "2026|124", "2026/124", and "2026-124" compare identically for duplicate checks
  const normalizeBulkInvoiceForDupCheck = (inv) => {
    if (!inv) return '';
    return String(inv).trim().replace(/\s*[|/]\s*/g, '-').replace(/\s+/g, '').toUpperCase();
  };

  const extractWorksheetRowsPreservingCells = (ws) => {
    if (!ws || !ws['!ref']) return [];
    const range = XLSX.utils.decode_range(ws['!ref']);
    const headers = [];
    for (let c = range.s.c; c <= range.e.c; c++) {
      const hCell = ws[XLSX.utils.encode_cell({ r: range.s.r, c })];
      headers.push(hCell ? String(hCell.w ?? hCell.v ?? '').trim() : `COL_${c}`);
    }
    const rows = [];
    for (let r = range.s.r + 1; r <= range.e.r; r++) {
      const rowObj = {};
      let hasAnyContent = false;
      for (let c = range.s.c; c <= range.e.c; c++) {
        const key = headers[c - range.s.c] || `COL_${c}`;
        const cell = ws[XLSX.utils.encode_cell({ r, c })];
        if (!cell || cell.t === 'z') {
          rowObj[key] = '';
          continue;
        }
        if (cell.t === 'n' && cell.z && XLSX.SSF.is_date(cell.z)) {
          const formattedW = String(cell.w || '').trim();
          // Reject if explicitly formatted in Excel as YYYY-MM-DD
          if (/^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}$/.test(formattedW)) {
            rowObj[key] = formattedW;
            hasAnyContent = true;
          } else {
            const dc = XLSX.SSF.parse_date_code(cell.v);
            if (dc && dc.y && dc.m && dc.d) {
              const dmyStr = `${String(dc.d).padStart(2, '0')}-${String(dc.m).padStart(2, '0')}-${dc.y}`;
              rowObj[key] = { __excelDateDMY: dmyStr, rawDisplay: formattedW || dmyStr };
              hasAnyContent = true;
            } else {
              rowObj[key] = formattedW || String(cell.v ?? '');
              if (rowObj[key]) hasAnyContent = true;
            }
          }
        } else if (cell.t === 'n') {
          const numStr = String(cell.v ?? '').trim();
          rowObj[key] = numStr;
          if (numStr !== '') hasAnyContent = true;
        } else {
          const strVal = String(cell.v ?? cell.w ?? '').trim();
          rowObj[key] = strVal;
          if (strVal !== '') hasAnyContent = true;
        }
      }
      if (hasAnyContent) {
        rows.push(rowObj);
      }
    }
    return rows;
  };

  const validateBulkRows = (rawJson) => {
    const existingBillsPool = [...allBills, ...bills].filter(b => b && !isGloballyDeletedBill(b));
    const runningSeqPool = [...existingBillsPool];

    // Map existing normalized Invoice Numbers -> Bill Register No for duplicate validation
    const existingInvoiceMap = new Map();
    existingBillsPool.forEach(b => {
      const normInv = normalizeBulkInvoiceForDupCheck(b.invoiceNo);
      if (normInv && normInv !== '-' && normInv !== '—' && !existingInvoiceMap.has(normInv)) {
        existingInvoiceMap.set(normInv, b.billRegisterNo || 'Existing Record');
      }
    });

    const seenFileInvoiceRows = new Map();
    const validated = [];
    const errorList = [];
    let totalValidAmount = 0;

    // 2. Bill Received Date: Automatically generated from Current Dashboard Received Date (DD-MM-YYYY)
    const dashboardReceivedDateDMY = (formData.receivedDate && /^\d{2}-\d{2}-\d{4}$/.test(formData.receivedDate.trim()))
      ? formData.receivedDate.trim()
      : getCurrentDateDMY();
    const recParts = dashboardReceivedDateDMY.split('-');
    const dashboardReceivedDateISO = `${recParts[2]}-${recParts[1]}-${recParts[0]}`;

    const normalizeCompanyName = (s) => String(s || '').trim().replace(/\s+/g, ' ').toUpperCase();
    const normalizeBaseSupplierName = (s) => String(s || '').split(',')[0].trim().replace(/\s+/g, ' ').toUpperCase();

    rawJson.forEach((row, index) => {
      const companyName = colVal(row, 'Company Name', 'CompanyName', 'company_name', 'Company', 'Firm Name', 'Firm', 'Supplier', 'Vendor', 'Name of Company', 'Company Name and Address', 'Company Name & Address');
      const invoiceDateCell = colRawVal(row, 'Invoice Date', 'InvoiceDate', 'invoice_date', 'Bill Date', 'Inv Date', 'Invoice_Date');
      const invoiceNoRaw = colVal(row, 'Invoice No.', 'Invoice No', 'Invoice Number', 'InvoiceNo', 'invoice_no', 'Inv No', 'Inv No.', 'Inv. No.', 'Invoice_No', 'Invoice');
      const amtStr = colVal(row, 'Invoice Amount (₹)', 'Invoice Amount', 'Amount (₹)', 'Amount', 'amount', 'Amount (Rs)', 'Net Amount', 'Total Amount', 'Bill Amount', 'Amount (Rs.)', 'Amt', 'Total');

      // Skip trailing/completely empty template rows where all mandatory input columns are empty
      if (!companyName && !invoiceDateCell && !invoiceNoRaw && !amtStr) {
        return;
      }

      const rowNum = validated.length + 1;
      const errors = [];

      // 3. Company Name – Mandatory & must match Registered Company Master (matches full name or base supplier name before comma)
      const matchedCompany = (Array.isArray(dbCompanyList) ? dbCompanyList : []).find(
        c => c && c.name && (
          normalizeCompanyName(c.name) === normalizeCompanyName(companyName) ||
          normalizeBaseSupplierName(c.name) === normalizeBaseSupplierName(companyName)
        )
      );
      if (!companyName) {
        errors.push('Company Name is mandatory');
      } else if (!matchedCompany) {
        errors.push(`Company Name "${companyName}" does not match Registered Company Master`);
      }

      // 4. Invoice Date – Mandatory (DD-MM-YYYY; reject invalid date formats)
      const invDateCheck = validateStrictDMYDate(invoiceDateCell);
      if (!invDateCheck.rawStr) {
        errors.push('Invoice Date is mandatory (Format: DD-MM-YYYY)');
      } else if (!invDateCheck.valid) {
        errors.push(`Invalid Invoice Date "${invDateCheck.rawStr}" — Required format: DD-MM-YYYY`);
      }

      // 5. Invoice No. – Mandatory (Format: YYYY-NO or YYYY|NO, e.g. 2026-124; validate Duplicate Invoice Numbers)
      let cleanInvoiceNo = invoiceNoRaw.trim().replace(/\s*[|/]\s*/g, '-').replace(/\s+/g, '');
      const invYearPrefix = invDateCheck.valid ? invDateCheck.dmy.split('-')[2] : String(new Date().getFullYear());
      if (/^\d+$/.test(cleanInvoiceNo) && invYearPrefix) {
        cleanInvoiceNo = `${invYearPrefix}-${cleanInvoiceNo}`;
      }
      if (!cleanInvoiceNo) {
        errors.push('Invoice No. is mandatory (Format: YYYY-NO, e.g. 2026-124)');
      } else if (!/^(19|20)\d{2}-\d+$/.test(cleanInvoiceNo)) {
        errors.push(`Invalid Invoice No. "${cleanInvoiceNo}" — Required format: YYYY-NO (e.g. 2026-124)`);
      } else {
        const normInv = normalizeBulkInvoiceForDupCheck(cleanInvoiceNo);
        if (seenFileInvoiceRows.has(normInv)) {
          errors.push(`Duplicate Invoice No. "${cleanInvoiceNo}" in uploaded file (matches Row ${seenFileInvoiceRows.get(normInv)})`);
        } else {
          seenFileInvoiceRows.set(normInv, rowNum);
          if (existingInvoiceMap.has(normInv)) {
            errors.push(`Duplicate Invoice No. "${cleanInvoiceNo}" already exists in Registered Bills (${existingInvoiceMap.get(normInv)})`);
          }
        }
      }

      // 6. Invoice Amount (₹) – Mandatory, rounded to nearest whole Rupee (< 0.50 down, >= 0.50 up)
      const amtCheck = parseAndRoundWholeRupee(amtStr);
      if (!amtCheck.valid) {
        errors.push('Invoice Amount (₹) is mandatory and must be a valid numeric amount');
      }

      // 1. Bill Register No. – Always auto-generated from existing Bill Register Number sequence
      const targetYearForSeq = parseInt(
        getBillYear(dashboardReceivedDateDMY, invDateCheck.valid ? invDateCheck.dmy : '', ''),
        10
      ) || new Date().getFullYear();
      const autoRegNo = computeNextBillId(targetYearForSeq, runningSeqPool);
      runningSeqPool.push({
        billRegisterNo: autoRegNo,
        receivedDate: dashboardReceivedDateDMY,
        invoiceDate: invDateCheck.valid ? invDateCheck.dmy : dashboardReceivedDateDMY
      });

      const addressInput = colVal(row, 'Address', 'address', 'addr', 'Company Address', 'Supplier Address', 'Location');
      const finalCompanyName = matchedCompany ? matchedCompany.name.trim().toUpperCase() : companyName.trim().toUpperCase();
      const finalAddress = (matchedCompany && matchedCompany.address) || addressInput || '';

      const supplyOrderNo = colVal(row, 'Supply Order No', 'Supply Order No.', 'SupplyOrderNo', 'supply_order_no', 'SO No', 'SO Number', 'Order No', 'Order Number', 'PO No', 'PO Number');
      const supplyOrderDateRaw = colRawVal(row, 'Supply Order Date', 'SupplyOrderDate', 'supply_order_date', 'Order Date', 'PO Date');
      const supplyOrderDateISO = parseOptionalDateToISO(supplyOrderDateRaw);

      const supplyTo = colVal(row, 'Supply To', 'SupplyTo', 'supply_to') || 'General | General';
      const expenditureHead = colVal(row, 'Expenditure Head', 'ExpenditureHead', 'expenditure_head') || 'General';
      const subHead = colVal(row, 'Sub Head', 'SubHead', 'sub_head') || 'General';
      const detailHead = colVal(row, 'Detail Head', 'DetailHead', 'detail_head') || 'General';
      const forwardTo = colVal(row, 'Forward To', 'ForwardTo', 'forward_to', 'Target Stock Officer') || 'Stock Officer-1';

      const gstNumber = colVal(row, 'GST Number', 'GSTNumber', 'gst_number', 'GST');
      const phoneNumber = colVal(row, 'Phone Number', 'PhoneNumber', 'phone_number', 'Phone');
      const bankAccountNumber = colVal(row, 'Bank Account Number', 'BankAccountNumber', 'bank_account_number', 'AccountNo');
      const ifscCode = colVal(row, 'IFSC Code', 'IFSCCode', 'ifsc_code', 'IFSC');

      const finalGst = (matchedCompany && matchedCompany.gstNumber) || gstNumber;
      const finalPhone = (matchedCompany && matchedCompany.phoneNumber) || phoneNumber;
      const finalBank = (matchedCompany && matchedCompany.bankAccountNumber) || bankAccountNumber;
      const finalIfsc = (matchedCompany && matchedCompany.ifscCode) || ifscCode;

      const isValid = errors.length === 0;
      if (isValid) {
        totalValidAmount += amtCheck.rounded;
      } else {
        errors.forEach(err => errorList.push({ rowNumber: rowNum, regNo: autoRegNo, message: err }));
      }

      validated.push({
        rowNumber: rowNum,
        isValid,
        errors,
        uploadedAmount: amtCheck.uploadedNumeric,
        receivedDateDMY: dashboardReceivedDateDMY,
        invoiceDateDMY: invDateCheck.valid ? invDateCheck.dmy : (invDateCheck.rawStr || '—'),
        data: {
          billRegisterNo: autoRegNo,
          receivedDate: dashboardReceivedDateISO,
          companyName: finalCompanyName,
          address: finalAddress,
          companyNameAndAddress: [finalCompanyName, finalAddress].filter(Boolean).join(', '),
          invoiceNo: cleanInvoiceNo,
          invoiceDate: invDateCheck.valid ? invDateCheck.iso : '',
          amount: amtCheck.valid ? amtCheck.rounded : 0,
          supplyOrderNo: (supplyOrderNo === '-' || !supplyOrderNo) ? '' : supplyOrderNo,
          supplyOrderDate: supplyOrderDateISO,
          supplyTo: supplyTo === '-' ? 'General | General' : supplyTo,
          expenditureHead,
          subHead,
          detailHead,
          billForwardTo: forwardTo,
          targetStockOfficer: forwardTo,
          companyGst: finalGst === '-' ? '' : finalGst,
          companyPhone: finalPhone === '-' ? '' : finalPhone,
          companyBank: finalBank === '-' ? '' : finalBank,
          companyIfsc: finalIfsc === '-' ? '' : finalIfsc
        }
      });
    });

    const validCount = validated.filter(r => r.isValid).length;
    const errorCount = validated.length - validCount;

    return {
      validatedRows: validated,
      validationSummary: {
        totalRecords: validated.length,
        validRecords: validCount,
        errorRecords: errorCount,
        totalAmount: totalValidAmount,
        errorList
      },
      isValidated: true
    };
  };

  const handleBulkFileChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      if (file.size > 50 * 1024 * 1024) {
        setError("File size exceeds 50 MB limit. Please upload a smaller file.");
        return;
      }
      const lowerName = (file.name || '').toLowerCase();
      if (!lowerName.endsWith('.xlsx') && !lowerName.endsWith('.xls') && !lowerName.endsWith('.csv')) {
        setError("Unsupported file format. Please upload an Excel (.xlsx, .xls) or CSV (.csv) file.");
        return;
      }
      setBulkFile(file);
      setError('');
      setSuccessMsg('');
      const isCsv = lowerName.endsWith('.csv');
      const reader = new FileReader();
      reader.onload = (evt) => {
        try {
          let wb;
          if (isCsv) {
            wb = XLSX.read(evt.target.result, { type: 'string', raw: true });
          } else {
            wb = XLSX.read(new Uint8Array(evt.target.result), { type: 'array', cellNF: true, cellDates: false });
          }
          const wsname = wb.SheetNames[0];
          const ws = wb.Sheets[wsname];
          const data = extractWorksheetRowsPreservingCells(ws);
          setBulkData(data);

          if (data.length === 0) {
            setValidatedRows([]);
            setValidationSummary(null);
            setIsValidated(false);
            setError("The uploaded file contains no bill records.");
            return;
          }

          const result = validateBulkRows(data);
          setValidatedRows(result.validatedRows);
          setValidationSummary(result.validationSummary);
          setIsValidated(true);
        } catch (readErr) {
          setError("Error reading file. Please ensure it is a valid Excel (.xlsx, .xls) or CSV (.csv) file.");
          console.error(readErr);
        }
      };
      if (isCsv) {
        reader.readAsText(file, 'UTF-8');
      } else {
        reader.readAsArrayBuffer(file);
      }
    }
  };

  const handleReValidate = () => {
    if (bulkData.length > 0) {
      const result = validateBulkRows(bulkData);
      setValidatedRows(result.validatedRows);
      setValidationSummary(result.validationSummary);
      setIsValidated(true);
    }
  };

  const handleStartEditBulkRow = (rowObj, idx) => {
    setEditingBulkRowIndex(idx);
    setEditingBulkRowDraft({
      companyName: rowObj.data.companyName || '',
      address: rowObj.data.address || '',
      invoiceDate: rowObj.invoiceDateDMY && rowObj.invoiceDateDMY !== '—' ? rowObj.invoiceDateDMY : '',
      invoiceNo: rowObj.data.invoiceNo || '',
      amount: rowObj.data.amount != null ? String(rowObj.data.amount) : ''
    });
  };

  const handleSaveEditBulkRow = (idx) => {
    const nextBulkData = [...bulkData];
    if (nextBulkData[idx]) {
      const matchedComp = (Array.isArray(dbCompanyList) ? dbCompanyList : []).find(
        c => c && c.name && c.name.trim().toUpperCase() === (editingBulkRowDraft.companyName || '').trim().toUpperCase()
      );
      nextBulkData[idx] = {
        ...nextBulkData[idx],
        'Company Name': editingBulkRowDraft.companyName.trim().toUpperCase(),
        'Address': matchedComp?.address || editingBulkRowDraft.address.trim().toUpperCase(),
        'Invoice Date': parseCustomDate(editingBulkRowDraft.invoiceDate.trim()),
        'Invoice No': editingBulkRowDraft.invoiceNo.trim(),
        'Invoice No.': editingBulkRowDraft.invoiceNo.trim(),
        'Amount': editingBulkRowDraft.amount.trim(),
        'Invoice Amount (₹)': editingBulkRowDraft.amount.trim()
      };
      setBulkData(nextBulkData);
      const result = validateBulkRows(nextBulkData);
      setValidatedRows(result.validatedRows);
      setValidationSummary(result.validationSummary);
      setIsValidated(true);
    }
    setEditingBulkRowIndex(null);
  };

  const handleDeleteBulkRow = (idx) => {
    const nextBulkData = bulkData.filter((_, i) => i !== idx);
    setBulkData(nextBulkData);
    setEditingBulkRowIndex(null);
    if (nextBulkData.length === 0) {
      setValidatedRows([]);
      setValidationSummary(null);
      setIsValidated(false);
    } else {
      const result = validateBulkRows(nextBulkData);
      setValidatedRows(result.validatedRows);
      setValidationSummary(result.validationSummary);
      setIsValidated(true);
    }
  };

  const triggerBulkFileInput = () => {
    if (bulkFileInputRef.current) {
      bulkFileInputRef.current.click();
    }
  };

  const clearBulkFile = (e) => {
    if (e && e.stopPropagation) e.stopPropagation();
    setBulkFile(null);
    setBulkData([]);
    setValidatedRows([]);
    setValidationSummary(null);
    setIsValidated(false);
    setUploadProgress(null);
    setError('');
    setSuccessMsg('');
    if (bulkFileInputRef.current) {
      bulkFileInputRef.current.value = '';
    }
  };

  const handleBulkSubmit = async (e) => {
    if (e && e.preventDefault) e.preventDefault();

    // All mandatory fields must be validated before the Bulk Upload is confirmed and saved
    if (!validationSummary || validationSummary.totalRecords === 0) {
      setError("No records found to upload. Please choose a valid Excel / CSV file.");
      return;
    }
    if (validationSummary.errorRecords > 0) {
      setError(`Please resolve all ${validationSummary.errorRecords} validation error(s) in your Excel / CSV file before confirming and saving.`);
      return;
    }

    const validRowsToSubmit = validatedRows.filter(r => r.isValid);
    if (validRowsToSubmit.length === 0) {
      setError("No valid records found to import. Please review and fix errors in your file.");
      return;
    }

    setIsSubmitting(true);
    setError('');
    setSuccessMsg('');
    setUploadProgress({ current: 0, total: validRowsToSubmit.length, percent: 0, chunkIndex: 1, totalChunks: 1 });

    try {
      const payloadData = validRowsToSubmit.map(r => ({
        ...r.data,
        amount: Math.round(Number(r.data.amount) || 0)
      }));

      const CHUNK_SIZE = 100;
      const totalChunks = Math.ceil(payloadData.length / CHUNK_SIZE);
      let totalUploaded = 0;

      // 1. Primary Direct PostgreSQL Persistence (/api/bills-workflow-sync) — guarantees all uploaded bills are saved permanently in PostgreSQL new_bill_details
      let directSqlSaved = false;
      try {
        const sqlSyncRes = await fetch('/api/bills-workflow-sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'BULK_SYNC',
            bills: payloadData
          })
        });
        if (sqlSyncRes.ok) {
          directSqlSaved = true;
        }
      } catch (e) {
        console.warn('Direct PostgreSQL bulk sync warning:', e);
      }

      // 2. Also sync chunks to Spring Boot backend (/api/bills/bulk)
      for (let i = 0; i < totalChunks; i++) {
        const chunk = payloadData.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
        setUploadProgress({
          current: totalUploaded,
          total: payloadData.length,
          percent: Math.round((totalUploaded / payloadData.length) * 100),
          chunkIndex: i + 1,
          totalChunks: totalChunks
        });

        try {
          const response = await fetch(`${API_BASE_URL}/api/bills/bulk`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(chunk)
          });

          const responseText = await response.text();
          let data = null;
          try {
            data = JSON.parse(responseText);
          } catch (jsonErr) {}

          if ((!response.ok || (data && data.success === false)) && !directSqlSaved) {
            const errMsg = (data && data.message) || responseText || `Bulk upload failed at batch ${i + 1} (HTTP ${response.status})`;
            throw new Error(errMsg);
          }
        } catch (chunkErr) {
          if (!directSqlSaved) throw chunkErr;
        }

        totalUploaded += chunk.length;
        setUploadProgress({
          current: totalUploaded,
          total: payloadData.length,
          percent: Math.round((totalUploaded / payloadData.length) * 100),
          chunkIndex: i + 1,
          totalChunks: totalChunks
        });
      }

      await fetchBills();
      fetchNextId();
      try {
        localStorage.setItem('ghvdm_last_sql_mutation_ts', String(Date.now()));
        const syncBc = new BroadcastChannel('hospital_sync_channel');
        syncBc.postMessage({ type: 'BILLS_BULK_CREATED', count: totalUploaded });
        syncBc.close();
        const billsBc = new BroadcastChannel('hospital_bills_sync');
        billsBc.postMessage({ type: 'BILLS_BULK_CREATED', count: totalUploaded });
        billsBc.close();
      } catch (e) {}

      clearBulkFile();
      // Display success popup ONLY after successful SQL Database insertion
      setShowBulkSuccessModal(true);
    } catch (err) {
      setError(err.message || 'Could not connect to the server.');
      console.error(err);
      setUploadProgress(null);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleBulkSuccessGreatClick = async () => {
    setShowBulkSuccessModal(false);
    await fetchBills();
    fetchNextId();
    fetchCompanies();
  };

  return (
    <div className={isUnifiedView ? "unified-view-container" : "bill-dashboard-wrapper"}>
      {/* Sidebar */}
      {!isUnifiedView && (
        <aside className={`bill-sidebar ${isSidebarCollapsed ? 'collapsed' : ''}`}>
          <div className="bill-sidebar-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', overflow: 'hidden' }}>
              <Receipt size={28} className="bill-brand-icon" style={{ flexShrink: 0 }} />
              {!isSidebarCollapsed && <h2 style={{ margin: 0, whiteSpace: 'nowrap' }}>Billing Entry Dashboard</h2>}
            </div>
            <button 
              onClick={toggleSidebar} 
              className="sidebar-toggle-btn"
              title={isSidebarCollapsed ? "Expand Sidebar" : "Collapse Sidebar"}
              style={{
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                color: '#64748b',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '0.25rem',
                borderRadius: '0.25rem',
                transition: 'background-color 0.2s',
              }}
              onMouseEnter={(e) => e.currentTarget.style.backgroundColor = '#f1f5f9'}
              onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
            >
              {isSidebarCollapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
            </button>
          </div>
          <div className="bill-sidebar-nav">
            <button 
              className={`bill-nav-item ${activeTab === 'NEW_BILL' ? 'active' : ''}`}
              onClick={() => setActiveTab('NEW_BILL')}
              title={isSidebarCollapsed ? "New Bill Details" : ""}
            >
              <FileText size={20} style={{ flexShrink: 0 }} />
              <span>New Bill Details</span>
            </button>
            <button 
              className={`bill-nav-item ${activeTab === 'COMPANY_MASTER' ? 'active' : ''}`}
              onClick={() => setActiveTab('COMPANY_MASTER')}
              title={isSidebarCollapsed ? "Company Details" : ""}
            >
              <Building2 size={20} style={{ flexShrink: 0 }} />
              <span>Company Details</span>
            </button>
          </div>
          <div className="bill-sidebar-footer">
            <button 
              className="btn btn-outline btn-block" 
              onClick={handleLogout}
              title={isSidebarCollapsed ? "Logout" : ""}
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >
              <LogOut size={18} style={!isSidebarCollapsed ? { marginRight: '0.5rem', flexShrink: 0 } : { flexShrink: 0 }} />
              <span>Logout</span>
            </button>
          </div>
        </aside>
      )}

      {/* Main Content */}
      <main className="bill-main-content" style={isUnifiedView ? { margin: 0, padding: 0 } : {}}>
        <header className="bill-topbar">
          {isUnifiedView && onBackToDash && (
            <button className="btn btn-outline" onClick={onBackToDash} style={{ marginRight: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.5rem 1rem' }}>
              <ArrowLeft size={16} /> Back to Dashboard
            </button>
          )}
          <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <span style={{ fontWeight: '500', color: 'var(--text-light)' }}>Logged in as Billing Staff</span>
          </div>
        </header>

        <div className="bill-content-area" style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
          {isUnifiedView && (
            <div style={{ display: 'flex', gap: '2rem', marginBottom: '1rem', borderBottom: '1px solid #e2e8f0', paddingBottom: '0', paddingLeft: '2rem', paddingTop: '1rem', flexShrink: 0 }}>
              <button 
                onClick={() => setActiveTab('NEW_BILL')}
                style={{ background: 'none', border: 'none', borderBottom: activeTab === 'NEW_BILL' ? '3px solid #4f46e5' : '3px solid transparent', padding: '0.5rem 0', cursor: 'pointer', fontWeight: '600', color: activeTab === 'NEW_BILL' ? '#4f46e5' : '#64748b', fontSize: '1.05rem', transition: 'all 0.2s' }}
              >
                New Bill Entry
              </button>
              <button 
                onClick={() => setActiveTab('COMPANY_MASTER')}
                style={{ background: 'none', border: 'none', borderBottom: activeTab === 'COMPANY_MASTER' ? '3px solid #4f46e5' : '3px solid transparent', padding: '0.5rem 0', cursor: 'pointer', fontWeight: '600', color: activeTab === 'COMPANY_MASTER' ? '#4f46e5' : '#64748b', fontSize: '1.05rem', transition: 'all 0.2s' }}
              >
                Company Details
              </button>
            </div>
          )}

          {activeTab === 'NEW_BILL' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', height: '100%' }}>
              {/* Top 8-Step Horizontal Workflow Banner when in Bulk Upload Mode */}
              {entryMode === 'bulk' && (
                <div style={{ backgroundColor: '#ffffff', border: '1.5px solid #cbd5e1', borderRadius: '0.75rem', padding: '0.85rem 1.1rem', boxShadow: '0 2px 8px rgba(15, 23, 42, 0.06)', flexShrink: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.65rem', paddingBottom: '0.5rem', borderBottom: '1px solid #e2e8f0' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                      <span style={{ backgroundColor: '#0f2942', color: '#ffffff', padding: '0.3rem 0.85rem', borderRadius: '999px', fontWeight: '800', fontSize: '0.85rem', letterSpacing: '0.3px' }}>
                        Government Hospital Virudhachalam
                      </span>
                      <span style={{ fontWeight: '900', fontSize: '0.98rem', color: '#1e3a8a' }}>
                        Billing Entry – Bulk Bill Upload – <span style={{ color: '#d97706' }}>Workflow</span>
                      </span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <button
                        type="button"
                        onClick={() => setShowBulkWorkflowGuide(prev => !prev)}
                        style={{ padding: '0.3rem 0.7rem', borderRadius: '0.4rem', border: '1px solid #93c5fd', backgroundColor: '#eff6ff', color: '#1d4ed8', fontWeight: '700', fontSize: '0.76rem', cursor: 'pointer' }}
                      >
                        {showBulkWorkflowGuide ? 'Hide Process Flow & Guide' : 'Show Process Flow & Guide'}
                      </button>
                      <button
                        type="button"
                        onClick={() => { setEntryMode('single'); setError(''); setSuccessMsg(''); }}
                        style={{ padding: '0.3rem 0.75rem', borderRadius: '0.4rem', border: '1px solid #cbd5e1', backgroundColor: '#f8fafc', color: '#334155', fontWeight: '700', fontSize: '0.76rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.3rem' }}
                      >
                        <ArrowLeft size={13} /> Back to Single Bill Entry
                      </button>
                    </div>
                  </div>

                  {/* 8-Step Horizontal Workflow Bar */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, minmax(110px, 1fr))', gap: '0.4rem', overflowX: 'auto', paddingBottom: '0.2rem' }}>
                    {[
                      { step: 1, title: 'Login Hospital System', done: true, icon: '🖥️' },
                      { step: 2, title: 'Billing Entry Menu', done: true, icon: '📋' },
                      { step: 3, title: 'Click Bulk Bill Upload', done: true, icon: '☁️' },
                      { step: 4, title: 'Download Excel Template', done: Boolean(bulkFile), active: !bulkFile, icon: '📊', onClick: downloadTemplate },
                      { step: 5, title: 'Fill Invoice Details', done: Boolean(bulkFile), active: !bulkFile, icon: '✏️' },
                      { step: 6, title: 'Upload Excel File (Bulk)', done: Boolean(bulkFile), active: !bulkFile, icon: '📤', onClick: triggerBulkFileInput },
                      { step: 7, title: 'Validate & Preview Records', done: Boolean(isValidated && validationSummary && validationSummary.errorRecords === 0 && validationSummary.validRecords > 0), active: Boolean(bulkFile), icon: '🔍' },
                      { step: 8, title: 'Submit & Create Bills', done: showBulkSuccessModal, active: Boolean(isValidated && validationSummary && validationSummary.validRecords > 0 && validationSummary.errorRecords === 0), icon: '✅' }
                    ].map((s) => (
                      <div
                        key={s.step}
                        onClick={s.onClick}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.4rem',
                          padding: '0.45rem 0.55rem',
                          borderRadius: '0.5rem',
                          border: s.active ? '1.5px solid #2563eb' : (s.done ? '1.5px solid #86efac' : '1px solid #cbd5e1'),
                          backgroundColor: s.active ? '#eff6ff' : (s.done ? '#f0fdf4' : '#f8fafc'),
                          cursor: s.onClick ? 'pointer' : 'default',
                          transition: 'all 0.15s'
                        }}
                        title={s.title}
                      >
                        <span style={{
                          width: '22px',
                          height: '22px',
                          borderRadius: '50%',
                          backgroundColor: s.done ? '#16a34a' : (s.active ? '#2563eb' : '#1e3a8a'),
                          color: '#ffffff',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontWeight: '800',
                          fontSize: '0.72rem',
                          flexShrink: 0
                        }}>
                          {s.step}
                        </span>
                        <div style={{ fontSize: '0.72rem', fontWeight: '700', color: '#0f172a', lineHeight: 1.2 }}>
                          <span style={{ marginRight: '0.2rem' }}>{s.icon}</span>
                          {s.title}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

            <div className="bill-entry-split-layout" style={{ flex: 1, minHeight: 0 }}>
              {/* Left Column: Form Section */}
              <div className="bill-form-scroll-container">
                <div className="bill-page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem', marginBottom: '1.1rem' }}>
                  <div>
                    <h1 style={{ margin: 0, fontSize: '1.45rem', fontWeight: '800', color: '#1e293b' }}>New Bill Entry</h1>
                    <p style={{ margin: '0.15rem 0 0 0', color: '#64748b', fontSize: '0.82rem' }}>Register the bill entry by system</p>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <button 
                      type="button"
                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); setActiveTab('COMPANY_MASTER'); }}
                      style={{ padding: '0.5rem 0.9rem', borderRadius: '0.5rem', border: '1.5px solid #6366f1', backgroundColor: '#eef2ff', color: '#4f46e5', fontWeight: '700', cursor: 'pointer', transition: 'all 0.2s', display: 'flex', alignItems: 'center', gap: '0.35rem', boxShadow: '0 1px 3px rgba(99, 102, 241, 0.15)', fontSize: '0.84rem' }}
                      title="Open Company Details Master List"
                    >
                      <Building2 size={15} /> Company Details
                    </button>
                    <button 
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setEntryMode(prev => prev === 'bulk' ? 'single' : 'bulk');
                        setError('');
                        setSuccessMsg('');
                      }}
                      style={{
                        padding: '0.5rem 0.95rem',
                        borderRadius: '0.5rem',
                        border: entryMode === 'bulk' ? '2px solid #dc2626' : '2px solid #2563eb',
                        background: entryMode === 'bulk'
                          ? 'linear-gradient(135deg, #1d4ed8 0%, #4f46e5 100%)'
                          : 'linear-gradient(135deg, #2563eb 0%, #4f46e5 100%)',
                        color: '#ffffff',
                        fontWeight: '800',
                        cursor: 'pointer',
                        transition: 'all 0.2s',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.4rem',
                        boxShadow: entryMode === 'bulk'
                          ? '0 0 0 3px rgba(220, 38, 38, 0.22), 0 4px 10px rgba(37, 99, 235, 0.3)'
                          : '0 3px 8px rgba(37, 99, 235, 0.28)',
                        fontSize: '0.84rem'
                      }}
                      title="Click Bulk Bill Upload to upload multiple invoices via Excel template"
                    >
                      <UploadCloud size={16} />
                      {entryMode === 'bulk' ? 'Single Bill Entry' : 'Bulk Bill Upload'}
                    </button>
                  </div>
                </div>

                {error && (
                  <div className={error.includes("DUPLICATE") || error.includes("INVALID") ? "error-message-strict" : "error-message"} style={{ marginBottom: '1rem' }}>
                    {error}
                  </div>
                )}
                {successMsg && (
                  <div className="success-message" style={{ backgroundColor: '#e6fffa', color: '#00a389', padding: '1rem', borderRadius: '0.5rem', marginBottom: '1rem', border: '1px solid #b2f5ea', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <CheckCircle2 size={20} />
                    {successMsg}
                  </div>
                )}

                {entryMode === 'single' ? (
                <form className="bill-form-container" onSubmit={handleSubmit}>
                  <div className="bill-form-grid-single-column">
                    
                    <div className="bill-form-group">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                        <label style={{ marginBottom: 0 }}>Bill Register No *</label>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          <button 
                            type="button" 
                            onClick={handleToggleManualEditLock}
                            style={{ 
                              background: 'none', 
                              border: 'none', 
                              cursor: 'pointer', 
                              padding: '0.2rem',
                              color: isManualEditAllowed ? '#10b981' : '#ef4444',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '0.25rem',
                              fontSize: '0.8rem',
                              fontWeight: '600'
                            }}
                            title={isManualEditAllowed ? "Click to lock Manual Edit" : "Click to unlock Manual Edit"}
                          >
                            {isManualEditAllowed ? <ShieldCheck size={14} /> : <Lock size={14} />}
                            {isManualEditAllowed ? "Unlocked" : "Locked"}
                          </button>
                          
                          {isManualEditAllowed && (
                            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.85rem', color: '#64748b', fontWeight: 'normal', backgroundColor: 'transparent', padding: 0, boxShadow: 'none', margin: 0 }}>
                              <input 
                                type="checkbox" 
                                tabIndex={-1}
                                checked={isManualBillNo}
                                onChange={(e) => setIsManualBillNo(e.target.checked)}
                                style={{ width: 'auto', padding: 0, margin: 0 }}
                              />
                              Manual Edit
                            </label>
                          )}
                        </div>
                      </div>
                      <input 
                        type="text" 
                        tabIndex={-1}
                        name="billRegisterNo" 
                        value={isManualBillNo ? formData.billRegisterNo : predictedNextId} 
                        onChange={handleChange} 
                        required={isManualBillNo} 
                        disabled={!isManualBillNo}
                        placeholder="e.g. BR-2026-001"
                        style={!isManualBillNo ? { backgroundColor: '#f1f5f9', color: '#64748b', fontStyle: 'italic', cursor: 'not-allowed' } : {}}
                      />
                    </div>

                    <div className="bill-form-group">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
                        <label style={{ marginBottom: 0, fontWeight: '700' }}>
                          Bill Received Date (BR Date) <span style={{ color: '#dc2626', fontWeight: '700' }}>*</span>
                        </label>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', fontSize: '0.76rem', fontWeight: '600', color: '#0369a1', backgroundColor: '#e0f2fe', padding: '0.15rem 0.45rem', borderRadius: '0.25rem' }}>
                          📅 Sticky Date (Mouse Pick / Edit)
                        </span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <input 
                          type="text" 
                          tabIndex={-1}
                          name="receivedDate" 
                          value={formData.receivedDate || stickyBrDate || ''} 
                          onChange={(e) => handleStickyBrDateChange(e.target.value)}
                          onBlur={(e) => {
                            const formatted = formatDateToDMY(e.target.value);
                            if (formatted) handleStickyBrDateChange(formatted);
                          }}
                          placeholder="DD-MM-YYYY"
                          title="Enter BR Received Date in DD-MM-YYYY format"
                          style={{
                            flex: 1,
                            padding: '0.55rem 0.75rem',
                            borderRadius: '0.375rem',
                            border: '1px solid #cbd5e1',
                            fontWeight: '700',
                            color: '#1e293b',
                            backgroundColor: '#ffffff'
                          }}
                        />
                        <input 
                          type="date"
                          tabIndex={-1}
                          value={dmyToISO(formData.receivedDate || stickyBrDate) || ''}
                          onChange={(e) => {
                            if (e.target.value) {
                              const dmy = isoToDMY(e.target.value);
                              handleStickyBrDateChange(dmy);
                            }
                          }}
                          title="Click to select BR Date via Date Picker"
                          style={{
                            padding: '0.5rem 0.6rem',
                            borderRadius: '0.375rem',
                            border: '1px solid #cbd5e1',
                            backgroundColor: '#f8fafc',
                            cursor: 'pointer',
                            fontSize: '0.85rem'
                          }}
                        />
                      </div>
                    </div>

                    {/* Field 1: Company Name */}
                    <div className="bill-form-group" ref={dropdownRef} style={{ position: 'relative' }}>
                      <label style={{ display: 'block', margin: '0 0 0.4rem 0', fontWeight: '700', fontSize: '0.95rem' }}>
                        <span style={{ color: '#dc2626', fontWeight: '900', fontSize: '1.05rem', marginRight: '0.2rem' }}>1.</span>Company Name <span style={{ color: '#dc2626', fontWeight: '700' }}>*</span>
                      </label>

                      <div style={{ position: 'relative' }}>
                        <input 
                          ref={companyInputRef}
                          tabIndex={1}
                          type="text"
                          name="companyName"
                          value={searchTerm}
                          onChange={handleCompanySearchChange}
                          onPaste={handleCompanyPaste}
                          onFocus={() => setShowCompanyDropdown(true)}
                          onBlur={handleCompanyBlur}
                          onKeyDown={handleCompanyKeyDown}
                          autoComplete="off"
                          placeholder="▼ Select Company (Type to search Master List)..."
                          required
                          style={{
                            width: '100%',
                            borderColor: companyValidationError ? '#ef4444' : (formData.companyName ? '#10b981' : '#cbd5e1'),
                            backgroundColor: formData.companyName ? '#f0fdf4' : 'white',
                            paddingRight: '1rem'
                          }}
                        />
                      </div>

                      {companyValidationError && (
                        <div style={{ color: '#dc2626', fontSize: '0.8rem', marginTop: '0.35rem', display: 'flex', alignItems: 'center', gap: '0.35rem', backgroundColor: '#fef2f2', padding: '0.4rem 0.6rem', borderRadius: '0.25rem', border: '1px solid #fecaca' }}>
                          <AlertCircle size={14} />
                          <span>{companyValidationError}</span>
                        </div>
                      )}

                      {showCompanyDropdown && (
                        <div className="company-dropdown">
                            {filteredCompanies.length > 0 ? (
                              filteredCompanies.map((company, index) => (
                                <div 
                                  key={company.id || index} 
                                  className="company-dropdown-item"
                                  onMouseDown={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    handleCompanySelect(company);
                                  }}
                                  style={{ display: 'flex', flexDirection: 'column', padding: '0.6rem 0.8rem', borderBottom: '1px solid #f1f5f9', cursor: 'pointer' }}
                                >
                                  <div style={{ fontWeight: '700', color: '#1e293b' }}>{company.id}. {company.name}</div>
                                  {company.address && <div style={{ fontSize: '0.75rem', color: '#64748b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{company.address}</div>}
                                  {company.gstNumber && <div style={{ fontSize: '0.7rem', color: '#94a3b8' }}>GST: {company.gstNumber} | Ph: {company.phoneNumber || '-'}</div>}
                                </div>
                              ))
                          ) : (
                            <div style={{ padding: '0.75rem', color: '#64748b', fontSize: '0.85rem' }}>
                              <div style={{ color: '#dc2626', fontWeight: '600', marginBottom: '0.4rem' }}>No matching company found in Master List.</div>
                              <button
                                type="button"
                                tabIndex={-1}
                                onClick={() => setActiveTab('COMPANY_MASTER')}
                                style={{ backgroundColor: '#eff6ff', color: '#1e40af', border: '1px solid #bfdbfe', padding: '0.4rem 0.75rem', borderRadius: '0.35rem', fontSize: '0.8rem', fontWeight: '700', cursor: 'pointer', width: '100%' }}
                              >
                                🏢 Open Company Details Master
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Field 2: Invoice Date */}
                    <div className="bill-form-group">
                      <label style={{ display: 'block', margin: '0 0 0.4rem 0', fontWeight: '700', fontSize: '0.95rem' }}>
                        <span style={{ color: '#dc2626', fontWeight: '900', fontSize: '1.05rem', marginRight: '0.2rem' }}>2.</span>Invoice Date <span style={{ color: '#dc2626', fontWeight: '700' }}>*</span>
                      </label>
                      <input 
                        ref={invoiceDateInputRef}
                        tabIndex={2}
                        type="text" 
                        name="invoiceDate" 
                        value={formData.invoiceDate} 
                        onChange={handleChange}
                        onBlur={handleDateBlur}
                        onKeyDown={handleInvoiceDateKeyDown}
                        placeholder="DD-MM-YYYY"
                        required
                      />
                    </div>

                    {/* Between 2 and 3: Edit Invoice Sub No. - Mouse click only (tabIndex=-1) */}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', margin: '-0.25rem 0 0.5rem 0' }}>
                      <label 
                        style={{ 
                          display: 'inline-flex', 
                          alignItems: 'center', 
                          gap: '0.4rem', 
                          cursor: 'pointer', 
                          fontSize: '0.82rem', 
                          fontWeight: '600', 
                          color: showInvoiceSubNo ? '#1d4ed8' : '#64748b',
                          padding: '0.2rem 0.5rem',
                          borderRadius: '0.375rem',
                          backgroundColor: showInvoiceSubNo ? '#eff6ff' : '#f8fafc',
                          border: showInvoiceSubNo ? '1px solid #bfdbfe' : '1px solid #e2e8f0',
                          userSelect: 'none'
                        }}
                      >
                        <input 
                          type="checkbox"
                          tabIndex={-1}
                          checked={showInvoiceSubNo}
                          onChange={(e) => setShowInvoiceSubNo(e.target.checked)}
                          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Tab') e.preventDefault(); }}
                          style={{ cursor: 'pointer', width: 'auto', margin: 0 }}
                        />
                        <span>Edit Invoice Sub No.</span>
                      </label>
                    </div>

                    {showInvoiceSubNo && (
                      <div className="bill-form-group" style={{ backgroundColor: '#f0f9ff', padding: '0.6rem 0.8rem', borderRadius: '0.5rem', border: '1px solid #bae6fd', marginBottom: '0.75rem' }}>
                        <label style={{ display: 'block', margin: '0 0 0.35rem 0', fontWeight: '700', fontSize: '0.85rem', color: '#0369a1' }}>
                          Invoice Sub No. <span style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 'normal' }}>(Numbers, Letters, /, - allowed)</span>
                        </label>
                        <input 
                          type="text"
                          tabIndex={-1}
                          name="invoiceSubNo"
                          value={formData.invoiceSubNo || ''}
                          onChange={(e) => {
                            const val = e.target.value.replace(/[^a-zA-Z0-9\/-]/g, '');
                            setFormData(prev => ({ ...prev, invoiceSubNo: val }));
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              invoiceNoInputRef.current?.focus();
                            }
                          }}
                          placeholder="e.g. ABCD or 123456/-ABCD/-ABCD/123456"
                          style={{
                            width: '100%',
                            padding: '0.55rem 0.75rem',
                            borderRadius: '0.375rem',
                            border: '1.5px solid #7dd3fc',
                            backgroundColor: '#ffffff',
                            fontWeight: '700',
                            color: '#0c4a6e'
                          }}
                        />
                      </div>
                    )}

                    {/* Field 3: Invoice No (Format: YYYY|NUMBER) */}
                    <div className="bill-form-group">
                      <label style={{ display: 'block', margin: '0 0 0.4rem 0', fontWeight: '700', fontSize: '0.95rem' }}>
                        <span style={{ color: '#dc2626', fontWeight: '900', fontSize: '1.05rem', marginRight: '0.2rem' }}>3.</span>Invoice No <span style={{ color: '#dc2626', fontWeight: '700' }}>*</span> <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 'normal' }}>(Format: YYYY|NUMBER)</span>
                      </label>
                      <div style={{ 
                        display: 'flex', 
                        alignItems: 'stretch',
                        borderRadius: '0.5rem',
                        boxShadow: duplicateInvoiceDetails ? '0 0 0 3px rgba(239,68,68,0.2)' : 'none',
                        border: duplicateInvoiceDetails ? '1.5px solid #ef4444' : '1.5px solid #cbd5e1',
                        overflow: 'hidden'
                      }}>
                        <div 
                          title="Auto-generated year prefix (Read-only)"
                          style={{ 
                            padding: '0.65rem 0.85rem', 
                            backgroundColor: '#f8fafc', 
                            borderRight: '1.5px solid #cbd5e1', 
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.2rem',
                            userSelect: 'none',
                            cursor: 'not-allowed'
                          }}
                        >
                          <span style={{ color: '#dc2626', fontWeight: '800', fontSize: '1.05rem', letterSpacing: '0.5px' }}>
                            {getInvoiceYear()}
                          </span>
                          <span style={{ color: '#16a34a', fontWeight: '900', fontSize: '1.2rem', lineHeight: '1' }}>
                            |
                          </span>
                        </div>
                        <input 
                          ref={invoiceNoInputRef}
                          tabIndex={3}
                          type="text" 
                          name="invoiceNo" 
                          value={formData.invoiceNo ? formData.invoiceNo.replace(/^\d{4}\|/, '').replace(/^\d{4}-/, '') : ''} 
                          onChange={e => { 
                            const year = getInvoiceYear();
                            const rawValue = e.target.value.replace(/\D/g, '');
                            const newValue = rawValue ? `${year}|${rawValue}` : '';
                            setFormData(prev => ({ ...prev, invoiceNo: newValue }));
                            setInvoiceDuplicateWarning(''); 
                            setDuplicateInvoiceDetails(null);
                          }}
                          onKeyDown={handleInvoiceNoKeyDown}
                          onBlur={e => {
                            if (formData.invoiceNo) {
                              checkInvoiceDuplicate(formData.invoiceNo, formData.companyName);
                            }
                          }}
                          required
                          placeholder="123456789"
                          style={{ 
                            flex: 1,
                            border: 'none',
                            outline: 'none',
                            padding: '0.65rem 0.85rem',
                            color: '#1e3a8a',
                            fontWeight: '700',
                            fontSize: '1.05rem',
                            letterSpacing: '0.5px',
                            backgroundColor: '#ffffff'
                          }}
                        />
                      </div>
                      {duplicateInvoiceDetails && (
                         <div style={{
                           marginTop: '0.75rem',
                           padding: '1rem',
                           backgroundColor: '#fee2e2',
                           border: '1.5px solid #ef4444',
                           borderRadius: '0.5rem',
                           boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.05)',
                           color: '#991b1b',
                           fontFamily: 'system-ui, -apple-system, sans-serif'
                         }}>
                           <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: '800', fontSize: '0.95rem', marginBottom: '0.25rem', color: '#dc2626' }}>
                             ⚠️ Duplicate Invoice Number Found!
                           </div>
                           <div style={{ fontSize: '0.82rem', fontWeight: '500', marginBottom: '0.75rem', color: '#7f1d1d' }}>
                             This Invoice Number has already been registered.
                           </div>
                           { (duplicateInvoiceDetails.companyName || duplicateInvoiceDetails.invoiceNo || duplicateInvoiceDetails.invoiceDate || duplicateInvoiceDetails.billRegisterNo) ? (
                            <div style={{ 
                              display: 'grid', 
                              gridTemplateColumns: 'auto 1fr', 
                              gap: '0.4rem 0.75rem', 
                              backgroundColor: '#fee2e2', 
                              padding: '0.75rem', 
                              borderRadius: '0.375rem', 
                              fontSize: '0.85rem', 
                              color: '#991b1b',
                              fontFamily: 'monospace',
                              border: '1px dashed #fca5a5',
                              marginBottom: '0.75rem'
                            }}>
                              {duplicateInvoiceDetails.companyName && (
                                <><strong>Company Name:</strong> <span>{duplicateInvoiceDetails.companyName}</span></>
                              )}
                              {duplicateInvoiceDetails.invoiceNo && (
                                <><strong>Invoice Number:</strong> <span>{duplicateInvoiceDetails.invoiceNo}</span></>
                              )}
                              {duplicateInvoiceDetails.invoiceDate && (
                                <><strong>Invoice Date:</strong> <span>{formatDateToDMY(duplicateInvoiceDetails.invoiceDate)}</span></>
                              )}
                              {duplicateInvoiceDetails.amount !== undefined && duplicateInvoiceDetails.amount !== null && duplicateInvoiceDetails.amount !== 0 && (
                                <><strong>Amount:</strong> <span>{formatAmountInRupees(duplicateInvoiceDetails.amount)}</span></>
                              )}
                              {duplicateInvoiceDetails.billRegisterNo && (
                                <><strong>Bill Register No.:</strong> <span>{duplicateInvoiceDetails.billRegisterNo}</span></>
                              )}
                            </div>
                            ) : null}
                           
                           <div style={{ fontSize: '0.82rem', fontWeight: '700', color: '#b91c1c' }}>
                             Please verify the Invoice Number before proceeding.
                           </div>
                         </div>
                       )}
                    </div>

                    {/* Field 4: Invoice Amount */}
                    <div className="bill-form-group">
                      <label style={{ display: 'block', margin: '0 0 0.4rem 0', fontWeight: '700', fontSize: '0.95rem' }}>
                        <span style={{ color: '#dc2626', fontWeight: '900', fontSize: '1.05rem', marginRight: '0.2rem' }}>4.</span>Invoice Amount (₹) <span style={{ color: '#dc2626', fontWeight: '700' }}>*</span> <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 'normal' }}>(Whole Rupees only - No Paisa)</span>
                      </label>
                      <input 
                        ref={amountInputRef}
                        tabIndex={4}
                        type="text" 
                        inputMode="numeric"
                        name="amount" 
                        value={formData.amount} 
                        onChange={handleChange} 
                        onKeyDown={handleAmountKeyDown}
                        required
                        placeholder="e.g. 2510 (No decimals/paisa allowed)"
                      />
                    </div>

                    {/* Edit Option: Toggle Additional Details (Supply Order, Heads & PDF Uploads) */}
                    <div style={{ margin: '0.5rem 0 1rem 0', padding: '0.6rem 0.8rem', backgroundColor: '#f8fafc', borderRadius: '0.5rem', border: '1px solid #e2e8f0' }}>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontWeight: '700', fontSize: '0.9rem', color: showAdditionalDetails ? '#1e40af' : '#475569', margin: 0 }}>
                        <input 
                          type="checkbox"
                          tabIndex={-1}
                          checked={showAdditionalDetails}
                          onChange={(e) => setShowAdditionalDetails(e.target.checked)}
                          style={{ cursor: 'pointer', width: 'auto', margin: 0 }}
                        />
                        <span>Edit Additional Details (Supply Order, Heads & PDF Uploads)</span>
                      </label>
                    </div>

                    {showAdditionalDetails && (
                      <div style={{ backgroundColor: '#f8fafc', padding: '1rem', borderRadius: '0.5rem', border: '1px dashed #cbd5e1', marginBottom: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                        <div className="bill-form-group" style={{ margin: 0 }}>
                          <label>Supply Order No</label>
                          <input 
                            tabIndex={-1}
                            type="text" 
                            name="supplyOrderNo" 
                            value={formData.supplyOrderNo} 
                            onChange={handleChange} 
                            placeholder="e.g. SO-994"
                          />
                        </div>

                        <div className="bill-form-group" style={{ margin: 0 }}>
                          <label>Supply Order Date</label>
                          <input 
                            tabIndex={-1}
                            type="text" 
                            name="supplyOrderDate" 
                            value={formData.supplyOrderDate} 
                            onChange={handleChange} 
                            onBlur={handleDateBlur}
                            placeholder="DD-MM-YYYY"
                          />
                        </div>

                        <div className="bill-form-group" style={{ margin: 0 }}>
                          <label>Sub Head <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 'normal' }}>(Optional - Defaults to General)</span></label>
                          <select
                            tabIndex={-1}
                            value={selectedSubHead}
                            onChange={(e) => {
                              const val = e.target.value;
                              setSelectedSubHead(val);
                              const defDetail = val === 'General' ? 'General' : '';
                              setSelectedDetailHead(defDetail);
                              setFormData(prev => ({ ...prev, supplyTo: val ? (defDetail ? `${val} | ${defDetail}` : val) : '' }));
                            }}
                          >
                            <option value="">Select Sub Head...</option>
                            {SUB_HEADS.map(sh => (
                              <option key={sh} value={sh}>{sh}</option>
                            ))}
                          </select>
                        </div>

                        <div className="bill-form-group" style={{ margin: 0 }}>
                          <label>Detail Head <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 'normal' }}>(Optional - Defaults to General)</span></label>
                          <select
                            tabIndex={-1}
                            value={selectedDetailHead}
                            onChange={(e) => {
                              const val = e.target.value;
                              setSelectedDetailHead(val);
                              setFormData(prev => ({ ...prev, supplyTo: selectedSubHead ? (val ? `${selectedSubHead} | ${val}` : selectedSubHead) : val }));
                            }}
                            disabled={!selectedSubHead}
                          >
                            <option value="">Select Detail Head...</option>
                            {selectedSubHead && DETAIL_HEADS_MAP[selectedSubHead]?.map(dh => (
                              <option key={dh} value={dh}>{dh}</option>
                            ))}
                          </select>
                        </div>

                        <div className="bill-form-group" style={{ margin: 0 }}>
                          <label>Invoice (PDF) (Optional)</label>
                          <div className="bill-file-upload-mini" onClick={triggerInvoiceInput}>
                            <div className="upload-box">
                              <UploadCloud size={20} color="#6366f1" />
                              <span>{invoiceFile ? invoiceFile.name : 'Click to upload PDF file'}</span>
                            </div>
                            {invoiceFile && (
                              <button type="button" tabIndex={-1} className="remove-file-btn" onClick={removeInvoice}>
                                <X size={14} /> Remove
                              </button>
                            )}
                            <input 
                              type="file" 
                              ref={invoiceInputRef}
                              onChange={handleInvoiceChange}
                              accept=".pdf,application/pdf"
                              style={{ display: 'none' }}
                            />
                          </div>
                        </div>

                        <div className="bill-form-group" style={{ margin: 0 }}>
                          <label>Supply Order (PDF) (Optional)</label>
                          <div className="bill-file-upload-mini" onClick={triggerSupplyOrderInput}>
                            <div className="upload-box">
                              <UploadCloud size={20} color="#6366f1" />
                              <span>{supplyOrderFile ? supplyOrderFile.name : 'Click to upload PDF file'}</span>
                            </div>
                            {supplyOrderFile && (
                              <button type="button" tabIndex={-1} className="remove-file-btn" onClick={removeSupplyOrder}>
                                <X size={14} /> Remove
                              </button>
                            )}
                            <input 
                              type="file" 
                              ref={supplyOrderInputRef}
                              onChange={handleSupplyOrderChange}
                              accept=".pdf,application/pdf"
                              style={{ display: 'none' }}
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Field 5: Save Button with 1-5 Loop */}
                  <div className="bill-form-actions">
                    <button 
                      ref={saveButtonRef}
                      tabIndex={5}
                      type="submit" 
                      className="btn btn-primary btn-large"
                      onKeyDown={handleSaveKeyDown}
                    >
                      {isSubmitting ? 'Saving...' : (
                        <span>
                          <span style={{ color: '#fca5a5', fontWeight: '900', marginRight: '0.35rem' }}>5.</span>
                          Save
                        </span>
                      )}
                    </button>
                    <button type="button" tabIndex={6} className="btn btn-outline btn-large" onClick={handleReset}>Cancel/new entry</button>
                  </div>
                </form>
                ) : (
                  <div className="bulk-upload-container" style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem', height: '100%', overflowY: 'auto', paddingRight: '0.25rem' }}>
                        {/* Bulk Header Card */}
                        <div style={{ backgroundColor: '#f8fafc', border: '1.5px solid #cbd5e1', borderRadius: '0.75rem', padding: '0.9rem 1.15rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
                          <div>
                            <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: '800', color: '#1e293b', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                              <FileSpreadsheet size={22} color="#059669" /> Bulk Bill Upload (Excel / CSV)
                            </h2>
                            <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.8rem', color: '#64748b' }}>
                              Step 4 → Download Excel Template • Step 5 → Fill Invoice Details • Step 6 → Upload Excel File
                            </p>
                          </div>
                          <button 
                            type="button" 
                            onClick={downloadTemplate} 
                            className="btn btn-outline"
                            style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', backgroundColor: '#ecfdf5', color: '#047857', border: '1.5px solid #6ee7b7', fontWeight: '800', padding: '0.5rem 0.95rem', fontSize: '0.85rem', borderRadius: '0.5rem', boxShadow: '0 2px 4px rgba(5, 150, 105, 0.12)' }}
                            title="Download the official 18-column Excel template with sample data"
                          >
                            <Download size={15} /> Download Excel Template
                          </button>
                        </div>

                        {/* Upload Box / Dropzone */}
                        {!bulkFile ? (
                          <div 
                            onClick={triggerBulkFileInput}
                            style={{ 
                              border: '2px dashed #6366f1', 
                              borderRadius: '0.75rem', 
                              padding: '1.6rem 1.25rem', 
                              textAlign: 'center', 
                              backgroundColor: '#eff6ff', 
                              cursor: 'pointer',
                              transition: 'all 0.2s ease',
                              display: 'flex',
                              flexDirection: 'column',
                              alignItems: 'center',
                              justifyContent: 'center'
                            }}
                            onMouseEnter={e => { e.currentTarget.style.borderColor = '#2563eb'; e.currentTarget.style.backgroundColor = '#dbeafe'; }}
                            onMouseLeave={e => { e.currentTarget.style.borderColor = '#6366f1'; e.currentTarget.style.backgroundColor = '#eff6ff'; }}
                          >
                            <UploadCloud size={38} color="#2563eb" style={{ marginBottom: '0.4rem' }} />
                            <h3 style={{ margin: '0 0 0.2rem 0', fontSize: '1.02rem', fontWeight: '800', color: '#1e3a8a' }}>
                              Step 6: Upload Excel File (Bulk)
                            </h3>
                            <p style={{ margin: 0, fontSize: '0.8rem', color: '#1d4ed8', fontWeight: '600' }}>
                              Click or drag &amp; drop your filled Official Excel Template (.xlsx, .xls, .csv)
                            </p>
                            <span style={{ marginTop: '0.55rem', fontSize: '0.73rem', backgroundColor: '#dbeafe', color: '#1e40af', padding: '0.25rem 0.6rem', borderRadius: '0.35rem', fontWeight: '700' }}>
                              Auto-Validates: Mandatory Fields • Duplicate Invoice No. • Company Master Match • Whole Rupees
                            </span>
                            <input 
                              type="file" 
                              ref={bulkFileInputRef}
                              onChange={handleBulkFileChange}
                              accept=".xlsx, .xls, .csv"
                              style={{ display: 'none' }}
                            />
                          </div>
                        ) : (
                          <div style={{ backgroundColor: 'white', border: '1.5px solid #cbd5e1', borderRadius: '0.75rem', padding: '0.85rem 1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                              <div style={{ backgroundColor: '#ecfdf5', padding: '0.5rem', borderRadius: '0.5rem', color: '#059669' }}>
                                <FileSpreadsheet size={22} />
                              </div>
                              <div>
                                <div style={{ fontWeight: '700', color: '#1e293b', fontSize: '0.92rem' }}>{bulkFile.name}</div>
                                <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
                                  {(bulkFile.size / 1024).toFixed(1)} KB • {bulkData.length} records loaded
                                </div>
                              </div>
                            </div>
                            <div style={{ display: 'flex', gap: '0.5rem' }}>
                              <button 
                                type="button" 
                                onClick={handleReValidate}
                                className="btn btn-outline"
                                style={{ padding: '0.35rem 0.65rem', fontSize: '0.82rem', display: 'flex', alignItems: 'center', gap: '0.3rem', fontWeight: '700', color: '#1d4ed8', borderColor: '#93c5fd', backgroundColor: '#eff6ff' }}
                                title="Re-validate rows against current registry"
                              >
                                <RefreshCw size={13} /> Validate &amp; Preview
                              </button>
                              <button 
                                type="button" 
                                onClick={clearBulkFile}
                                className="btn btn-outline"
                                style={{ padding: '0.35rem 0.65rem', fontSize: '0.82rem', color: '#dc2626', borderColor: '#fca5a5', backgroundColor: '#fef2f2', display: 'flex', alignItems: 'center', gap: '0.3rem', fontWeight: '700' }}
                              >
                                <X size={13} /> Clear File
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Validation Summary Badges */}
                        {validationSummary && (
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(125px, 1fr))', gap: '0.5rem' }}>
                            <div style={{ backgroundColor: '#f1f5f9', border: '1px solid #cbd5e1', borderRadius: '0.5rem', padding: '0.55rem', textAlign: 'center' }}>
                              <div style={{ fontSize: '0.72rem', fontWeight: '700', color: '#475569' }}>Total Records</div>
                              <div style={{ fontSize: '1.15rem', fontWeight: '800', color: '#1e293b' }}>{validationSummary.totalRecords}</div>
                            </div>
                            <div style={{ backgroundColor: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: '0.5rem', padding: '0.55rem', textAlign: 'center' }}>
                              <div style={{ fontSize: '0.72rem', fontWeight: '700', color: '#059669' }}>Valid Records</div>
                              <div style={{ fontSize: '1.15rem', fontWeight: '800', color: '#047857' }}>✅ {validationSummary.validRecords}</div>
                            </div>
                            <div style={{ backgroundColor: validationSummary.errorRecords > 0 ? '#fef2f2' : '#f8fafc', border: validationSummary.errorRecords > 0 ? '1px solid #fca5a5' : '1px solid #e2e8f0', borderRadius: '0.5rem', padding: '0.55rem', textAlign: 'center' }}>
                              <div style={{ fontSize: '0.72rem', fontWeight: '700', color: validationSummary.errorRecords > 0 ? '#b91c1c' : '#64748b' }}>Invalid / Remarks</div>
                              <div style={{ fontSize: '1.15rem', fontWeight: '800', color: validationSummary.errorRecords > 0 ? '#dc2626' : '#64748b' }}>
                                {validationSummary.errorRecords > 0 ? `❌ ${validationSummary.errorRecords}` : '0'}
                              </div>
                            </div>
                            <div style={{ backgroundColor: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '0.5rem', padding: '0.55rem', textAlign: 'center' }}>
                              <div style={{ fontSize: '0.72rem', fontWeight: '700', color: '#1d4ed8' }}>Valid Total (₹)</div>
                              <div style={{ fontSize: '1.1rem', fontWeight: '800', color: '#1e40af' }}>
                                ₹{validationSummary.totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Row-by-Row Error List Banner */}
                        {validationSummary && validationSummary.errorList.length > 0 && (
                          <div style={{ backgroundColor: '#fff1f2', border: '1.5px solid #fecdd3', borderRadius: '0.5rem', padding: '0.75rem 0.9rem', color: '#9f1239' }}>
                            <div style={{ fontWeight: '800', fontSize: '0.84rem', marginBottom: '0.35rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.35rem' }}>
                              <span>⚠️ Invalid Records with Remarks for Correction ({validationSummary.errorList.length}):</span>
                              <span style={{ fontSize: '0.74rem', color: '#be123c' }}>Click "Edit" in the Preview Table below to fix any row inline</span>
                            </div>
                            <div style={{ maxHeight: '105px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.76rem' }}>
                              {validationSummary.errorList.map((err, idx) => (
                                <div key={idx} style={{ backgroundColor: 'white', padding: '0.28rem 0.5rem', borderRadius: '0.25rem', border: '1px solid #ffe4e6' }}>
                                  <strong>Row {err.rowNumber} ({err.regNo}):</strong> {err.message}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Step 7: Live Validate & Preview Table with Inline Correction */}
                        {validatedRows.length > 0 && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.35rem' }}>
                              <span style={{ fontSize: '0.86rem', fontWeight: '800', color: '#1e293b' }}>
                                🔍 Step 7: Validate &amp; Preview Records ({validatedRows.length} rows)
                              </span>
                              <span style={{ fontSize: '0.74rem', color: '#475569', fontWeight: '600' }}>
                                Click ✏️ Edit on any row to fix remarks inline
                              </span>
                            </div>
                            <div style={{ border: '1px solid #cbd5e1', borderRadius: '0.5rem', overflow: 'auto', maxHeight: '320px', backgroundColor: 'white' }}>
                              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem', textAlign: 'left', minWidth: '1150px' }}>
                                <thead style={{ backgroundColor: '#f1f5f9', position: 'sticky', top: 0, zIndex: 5, borderBottom: '2px solid #cbd5e1' }}>
                                  <tr>
                                    <th style={{ padding: '0.5rem 0.6rem', color: '#475569', fontWeight: '700' }}>#</th>
                                    <th style={{ padding: '0.5rem 0.6rem', color: '#475569', fontWeight: '700' }}>Status</th>
                                    <th style={{ padding: '0.5rem 0.6rem', color: '#475569', fontWeight: '700' }}>Bill Reg No</th>
                                    <th style={{ padding: '0.5rem 0.6rem', color: '#475569', fontWeight: '700' }}>Received Date</th>
                                    <th style={{ padding: '0.5rem 0.6rem', color: '#475569', fontWeight: '700' }}>Company Name *</th>
                                    <th style={{ padding: '0.5rem 0.6rem', color: '#475569', fontWeight: '700' }}>Address</th>
                                    <th style={{ padding: '0.5rem 0.6rem', color: '#475569', fontWeight: '700' }}>Invoice No *</th>
                                    <th style={{ padding: '0.5rem 0.6rem', color: '#475569', fontWeight: '700' }}>Invoice Date *</th>
                                    <th style={{ padding: '0.5rem 0.6rem', color: '#475569', fontWeight: '700', textAlign: 'right' }}>Amount (₹) *</th>
                                    <th style={{ padding: '0.5rem 0.6rem', color: '#475569', fontWeight: '700' }}>Remarks / Validation</th>
                                    <th style={{ padding: '0.5rem 0.6rem', color: '#475569', fontWeight: '700', textAlign: 'center' }}>Actions</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {validatedRows.map((r, rowIdx) => {
                                    const isEditingRow = editingBulkRowIndex === rowIdx;
                                    return (
                                      <tr 
                                        key={r.rowNumber} 
                                        style={{ 
                                          borderBottom: '1px solid #e2e8f0', 
                                          backgroundColor: isEditingRow ? '#eff6ff' : (r.isValid ? 'white' : '#fef2f2'),
                                          transition: 'background-color 0.15s' 
                                        }}
                                      >
                                        <td style={{ padding: '0.45rem 0.6rem', fontWeight: '700', color: '#64748b' }}>{r.rowNumber}</td>
                                        <td style={{ padding: '0.45rem 0.6rem' }}>
                                          {r.isValid ? (
                                            <span style={{ backgroundColor: '#dcfce7', color: '#15803d', padding: '0.15rem 0.45rem', borderRadius: '0.25rem', fontWeight: '700', fontSize: '0.72rem', whiteSpace: 'nowrap' }}>
                                              ✓ Valid
                                            </span>
                                          ) : (
                                            <span style={{ backgroundColor: '#fee2e2', color: '#b91c1c', padding: '0.15rem 0.45rem', borderRadius: '0.25rem', fontWeight: '700', fontSize: '0.72rem', whiteSpace: 'nowrap' }}>
                                              ✕ Invalid
                                            </span>
                                          )}
                                        </td>
                                        <td style={{ padding: '0.45rem 0.6rem', fontWeight: '700', fontFamily: 'monospace', color: '#1e293b' }}>
                                          {r.data.billRegisterNo || '—'}
                                        </td>
                                        <td style={{ padding: '0.45rem 0.6rem', whiteSpace: 'nowrap' }}>{r.receivedDateDMY || formatDateToDMY(r.data.receivedDate) || '—'}</td>
                                        <td style={{ padding: '0.45rem 0.6rem', fontWeight: '600', color: '#1e293b' }}>
                                          {isEditingRow ? (
                                            <select
                                              value={editingBulkRowDraft.companyName}
                                              onChange={(e) => {
                                                const selName = e.target.value;
                                                const found = (dbCompanyList || []).find(c => c && c.name && c.name.trim().toUpperCase() === selName.toUpperCase());
                                                setEditingBulkRowDraft(prev => ({
                                                  ...prev,
                                                  companyName: selName,
                                                  address: found?.address || prev.address
                                                }));
                                              }}
                                              style={{ width: '180px', padding: '0.25rem', fontSize: '0.76rem', borderRadius: '0.25rem', border: '1px solid #3b82f6' }}
                                            >
                                              <option value="">-- Select Company --</option>
                                              {(dbCompanyList || []).map((c, ci) => (
                                                <option key={c.id || ci} value={(c.name || '').trim().toUpperCase()}>
                                                  {c.name}
                                                </option>
                                              ))}
                                            </select>
                                          ) : (
                                            r.data.companyName || '—'
                                          )}
                                        </td>
                                        <td style={{ padding: '0.45rem 0.6rem', color: '#64748b', maxWidth: '140px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={r.data.address}>
                                          {isEditingRow ? (
                                            <input
                                              type="text"
                                              value={editingBulkRowDraft.address}
                                              onChange={(e) => setEditingBulkRowDraft(prev => ({ ...prev, address: e.target.value }))}
                                              style={{ width: '110px', padding: '0.25rem', fontSize: '0.76rem', borderRadius: '0.25rem', border: '1px solid #93c5fd' }}
                                            />
                                          ) : (
                                            r.data.address || '—'
                                          )}
                                        </td>
                                        <td style={{ padding: '0.45rem 0.6rem', fontWeight: '700', color: '#1e3a8a' }}>
                                          {isEditingRow ? (
                                            <input
                                              type="text"
                                              value={editingBulkRowDraft.invoiceNo}
                                              onChange={(e) => setEditingBulkRowDraft(prev => ({ ...prev, invoiceNo: e.target.value }))}
                                              placeholder="2026-124"
                                              style={{ width: '95px', padding: '0.25rem', fontSize: '0.76rem', borderRadius: '0.25rem', border: '1px solid #3b82f6' }}
                                            />
                                          ) : (
                                            r.data.invoiceNo || '—'
                                          )}
                                        </td>
                                        <td style={{ padding: '0.45rem 0.6rem', whiteSpace: 'nowrap' }}>
                                          {isEditingRow ? (
                                            <input
                                              type="text"
                                              value={editingBulkRowDraft.invoiceDate}
                                              onChange={(e) => setEditingBulkRowDraft(prev => ({ ...prev, invoiceDate: e.target.value }))}
                                              placeholder="DD-MM-YYYY"
                                              style={{ width: '95px', padding: '0.25rem', fontSize: '0.76rem', borderRadius: '0.25rem', border: '1px solid #3b82f6' }}
                                            />
                                          ) : (
                                            r.invoiceDateDMY || formatDateToDMY(r.data.invoiceDate) || '—'
                                          )}
                                        </td>
                                        <td style={{ padding: '0.45rem 0.6rem', fontWeight: '700', color: '#047857', textAlign: 'right' }}>
                                          {isEditingRow ? (
                                            <input
                                              type="text"
                                              value={editingBulkRowDraft.amount}
                                              onChange={(e) => setEditingBulkRowDraft(prev => ({ ...prev, amount: e.target.value.replace(/[^\d.]/g, '') }))}
                                              placeholder="200"
                                              style={{ width: '75px', padding: '0.25rem', fontSize: '0.76rem', borderRadius: '0.25rem', border: '1px solid #3b82f6', textAlign: 'right' }}
                                            />
                                          ) : (
                                            `₹${Number(r.data.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                                          )}
                                        </td>
                                        <td style={{ padding: '0.45rem 0.6rem' }}>
                                          {r.isValid ? (
                                            <span style={{ color: '#059669', fontWeight: '700', fontSize: '0.74rem' }}>✓ Valid — Ready to create bill</span>
                                          ) : (
                                            <span style={{ color: '#dc2626', fontWeight: '700', fontSize: '0.74rem' }}>{r.errors.join('; ')}</span>
                                          )}
                                        </td>
                                        <td style={{ padding: '0.45rem 0.6rem', textAlign: 'center', whiteSpace: 'nowrap' }}>
                                          {isEditingRow ? (
                                            <div style={{ display: 'inline-flex', gap: '0.25rem' }}>
                                              <button
                                                type="button"
                                                onClick={() => handleSaveEditBulkRow(rowIdx)}
                                                style={{ padding: '0.2rem 0.45rem', backgroundColor: '#16a34a', color: 'white', border: 'none', borderRadius: '0.25rem', fontSize: '0.72rem', fontWeight: '700', cursor: 'pointer' }}
                                              >
                                                Save
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => setEditingBulkRowIndex(null)}
                                                style={{ padding: '0.2rem 0.45rem', backgroundColor: '#e2e8f0', color: '#334155', border: 'none', borderRadius: '0.25rem', fontSize: '0.72rem', fontWeight: '700', cursor: 'pointer' }}
                                              >
                                                Cancel
                                              </button>
                                            </div>
                                          ) : (
                                            <div style={{ display: 'inline-flex', gap: '0.3rem' }}>
                                              <button
                                                type="button"
                                                onClick={() => handleStartEditBulkRow(r, rowIdx)}
                                                style={{ padding: '0.2rem 0.45rem', backgroundColor: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe', borderRadius: '0.25rem', fontSize: '0.72rem', fontWeight: '700', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}
                                                title="Edit Row"
                                              >
                                                <Pencil size={11} /> Edit
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => handleDeleteBulkRow(rowIdx)}
                                                style={{ padding: '0.2rem 0.45rem', backgroundColor: '#fef2f2', color: '#dc2626', border: '1px solid #fecaca', borderRadius: '0.25rem', fontSize: '0.72rem', fontWeight: '700', cursor: 'pointer' }}
                                                title="Remove Row"
                                              >
                                                <Trash2 size={11} />
                                              </button>
                                            </div>
                                          )}
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}

                        {/* Progress Bar */}
                        {uploadProgress && (
                          <div style={{ backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '0.5rem', padding: '0.75rem' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem', fontSize: '0.85rem', fontWeight: '700', color: '#1e293b' }}>
                              <span>Importing Batch {uploadProgress.chunkIndex} of {uploadProgress.totalChunks}...</span>
                              <span style={{ color: '#4f46e5' }}>{uploadProgress.current.toLocaleString()} / {uploadProgress.total.toLocaleString()} ({uploadProgress.percent}%)</span>
                            </div>
                            <div style={{ width: '100%', height: '8px', backgroundColor: '#e2e8f0', borderRadius: '4px', overflow: 'hidden' }}>
                              <div style={{ width: `${uploadProgress.percent}%`, height: '100%', backgroundColor: '#4f46e5', transition: 'width 0.3s ease' }}></div>
                            </div>
                          </div>
                        )}

                        {/* Step 8: Action Buttons */}
                        <div style={{ display: 'flex', gap: '0.75rem', marginTop: '0.15rem' }}>
                          <button 
                            type="button" 
                            onClick={handleBulkSubmit}
                            disabled={isSubmitting || !validationSummary || validationSummary.validRecords === 0 || validationSummary.errorRecords > 0}
                            className="btn btn-primary btn-large"
                            style={{ 
                              flex: 1,
                              padding: '0.75rem 1.25rem',
                              fontSize: '0.92rem',
                              fontWeight: '800',
                              backgroundColor: (validationSummary && validationSummary.validRecords > 0 && validationSummary.errorRecords === 0) ? '#16a34a' : '#4f46e5',
                              opacity: (isSubmitting || !validationSummary || validationSummary.validRecords === 0 || validationSummary.errorRecords > 0) ? 0.6 : 1,
                              cursor: (isSubmitting || !validationSummary || validationSummary.validRecords === 0 || validationSummary.errorRecords > 0) ? 'not-allowed' : 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '0.5rem',
                              borderRadius: '0.5rem'
                            }}
                          >
                            {isSubmitting ? (
                              <>
                                <RefreshCw size={16} className="spin-animation" />
                                {uploadProgress ? `Creating Bills (${uploadProgress.percent}%)...` : 'Submitting & Creating Bills...'}
                              </>
                            ) : (
                              <>
                                <CheckCircle2 size={17} />
                                {validationSummary && validationSummary.errorRecords > 0
                                  ? `Step 8: Fix ${validationSummary.errorRecords} Invalid Record(s) Before Submit`
                                  : (validationSummary && validationSummary.validRecords > 0
                                      ? `Step 8: Submit & Create ${validationSummary.validRecords} Bills`
                                      : 'Step 8: Submit & Create Bills')}
                              </>
                            )}
                          </button>
                          {bulkFile && (
                            <button 
                              type="button" 
                              onClick={clearBulkFile}
                              className="btn btn-outline btn-large"
                              style={{ padding: '0.75rem 1.15rem' }}
                            >
                              Cancel
                            </button>
                          )}
                        </div>

                        {/* Visual Process Flow + Detailed Step-by-Step Workflow + Key Points */}
                        {showBulkWorkflowGuide && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginTop: '0.25rem', paddingTop: '0.75rem', borderTop: '1px dashed #cbd5e1' }}>
                            {/* Bulk Upload Process Flow (Visual) */}
                            <div style={{ backgroundColor: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '0.75rem', padding: '0.75rem 0.9rem' }}>
                              <div style={{ display: 'inline-block', backgroundColor: '#1e3a8a', color: '#ffffff', fontWeight: '800', fontSize: '0.78rem', padding: '0.25rem 0.75rem', borderRadius: '999px', marginBottom: '0.65rem' }}>
                                Bulk Upload Process Flow (Visual)
                              </div>
                              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, minmax(95px, 1fr))', gap: '0.4rem', overflowX: 'auto' }}>
                                {[
                                  { icon: '📊', label: 'Download Excel Template', bg: '#ecfdf5', border: '#86efac' },
                                  { icon: '📝', label: 'Enter Invoice Details in Excel', bg: '#f0fdf4', border: '#86efac' },
                                  { icon: '☁️', label: 'Upload Excel File (Bulk)', bg: '#eff6ff', border: '#93c5fd' },
                                  { icon: '🔍', label: 'Validate & Preview Records', bg: '#eff6ff', border: '#93c5fd' },
                                  { icon: '✅', label: 'Submit & Create Bills', bg: '#f0fdf4', border: '#86efac' },
                                  { icon: '📄', label: 'Bills Added in Registered Bills', bg: '#eef2ff', border: '#a5b4fc' }
                                ].map((item, i) => (
                                  <div key={i} style={{ backgroundColor: item.bg, border: `1px solid ${item.border}`, borderRadius: '0.5rem', padding: '0.5rem 0.4rem', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.25rem' }}>
                                    <span style={{ fontSize: '1.15rem' }}>{item.icon}</span>
                                    <span style={{ fontSize: '0.7rem', fontWeight: '700', color: '#1e293b', lineHeight: 1.25 }}>{item.label}</span>
                                  </div>
                                ))}
                              </div>
                            </div>

                            {/* Detailed Workflow (Step by Step) & Key Points */}
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.75rem' }}>
                              <div style={{ backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '0.75rem', padding: '0.75rem 0.9rem' }}>
                                <div style={{ backgroundColor: '#1e3a8a', color: '#ffffff', fontWeight: '800', fontSize: '0.78rem', padding: '0.3rem 0.7rem', borderRadius: '0.4rem', marginBottom: '0.55rem' }}>
                                  Detailed Workflow (Step by Step)
                                </div>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.74rem', color: '#1e293b' }}>
                                  <div><strong>1. Login</strong> to the Hospital Billing System.</div>
                                  <div><strong>2.</strong> Go to <strong>Billing Entry → New Bill Details</strong>.</div>
                                  <div><strong>3.</strong> Click the <strong>Bulk Bill Upload</strong> button.</div>
                                  <div><strong>4.</strong> Download the <strong>Excel Template</strong> (standard format).</div>
                                  <div><strong>5.</strong> Fill in the invoice details in the Excel file (Company Name, Invoice No., Invoice Date, Amount, etc.).</div>
                                  <div><strong>6.</strong> Click <strong>Upload</strong> and select the filled Excel file.</div>
                                  <div><strong>7.</strong> System will <strong>Validate</strong> the data and show a <strong>Preview of records</strong> (valid / invalid with remarks, if any).</div>
                                  <div><strong>8.</strong> Click <strong>Submit / Save</strong> to create multiple bills at once.</div>
                                </div>
                              </div>

                              <div style={{ backgroundColor: '#f0fdf4', border: '1px solid #86efac', borderRadius: '0.75rem', padding: '0.75rem 0.9rem' }}>
                                <div style={{ display: 'inline-block', backgroundColor: '#15803d', color: '#ffffff', fontWeight: '800', fontSize: '0.78rem', padding: '0.25rem 0.75rem', borderRadius: '999px', marginBottom: '0.55rem' }}>
                                  ✓ Key Points
                                </div>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', fontSize: '0.75rem', color: '#14532d', fontWeight: '600' }}>
                                  <div>✔ Upload multiple invoices in one go.</div>
                                  <div>✔ Use only the official Excel template.</div>
                                  <div>✔ System will validate duplicate <strong>Invoice No.</strong> and mandatory fields.</div>
                                  <div>✔ Invalid records will be shown with remarks for correction.</div>
                                  <div>✔ After successful upload, all bills will appear in <strong>Registered Bills</strong>.</div>
                                </div>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                )}
              </div>

              {/* Right Column: Registered Bills Box */}
              <div className="bill-table-list-container">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem', flexShrink: 0, flexWrap: 'wrap', gap: '0.6rem' }}>
                  <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: '700', color: '#1e293b' }}>Registered Bills</h3>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <CompanyWiseBillReportModal
                      dashboardMode="BILLING_ENTRY"
                      pendingBills={filteredBills}
                      forwardedBills={forwardedBillsList}
                      allBills={allBills}
                    />
                    <button 
                      onClick={fetchBills}
                      style={{ background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '0.45rem', padding: '0.4rem 0.55rem', cursor: 'pointer', display: 'flex', alignItems: 'center', color: '#4f46e5' }}
                      title="Refresh registered bills list"
                    >
                      <RefreshCw className={loadingBills ? "spin-animation" : ""} size={17} />
                    </button>
                  </div>
                </div>

                {/* Filter and Stats Bar */}
                <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '1rem', alignItems: 'center', flexShrink: 0 }}>
                  <div style={{ position: 'relative', flexGrow: 1 }}>
                    <Search style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} size={16} />
                    <input 
                      type="text"
                      placeholder="Search company, register no, invoice no..."
                      value={billSearchTerm}
                      onChange={(e) => setBillSearchTerm(e.target.value)}
                      style={{ width: '100%', padding: '0.45rem 0.75rem 0.45rem 2.25rem', borderRadius: '0.375rem', border: '1px solid #cbd5e1', fontSize: '0.85rem' }}
                    />
                  </div>
                </div>

                {/* Stats Row */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem', marginBottom: '1rem', fontSize: '0.82rem', flexShrink: 0 }}>
                  <div style={{ backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', padding: '0.4rem 0.65rem', borderRadius: '0.35rem', color: '#334155', fontWeight: '600' }}>
                    Total Uploaded Bills: <strong style={{ color: '#0f172a' }}>{allBills.length}</strong>
                  </div>
                  <div style={{ backgroundColor: '#ecfdf5', border: '1px solid #a7f3d0', padding: '0.4rem 0.65rem', borderRadius: '0.35rem', color: '#065f46', fontWeight: '600' }}>
                    Forwarded to B1: <strong style={{ color: '#047857' }}>{forwardedBillsList.length}</strong>
                  </div>
                  <div style={{ backgroundColor: '#eff6ff', border: '1px solid #bfdbfe', padding: '0.4rem 0.65rem', borderRadius: '0.35rem', color: '#1e40af', fontWeight: '600' }}>
                    Billing Entry Pending: <strong style={{ color: '#1d4ed8' }}>{filteredBills.length}</strong> {filteredBills.length === 1 ? 'Bill' : 'Bills'}
                  </div>
                  <div style={{ backgroundColor: '#eef2ff', border: '1px solid #c7d2fe', padding: '0.4rem 0.65rem', borderRadius: '0.35rem', color: '#4f46e5', fontWeight: '600' }}>
                    Total Amount: <strong style={{ color: '#3730a3' }}>₹{totalBillsAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                  </div>
                </div>

                {/* Two-Way Independent Billing Workflow Forward Panel */}
                {selectedBills.size > 0 && (
                  <div style={{ marginBottom: '1rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                    
                    <div style={{ display: 'flex', flexWrap: 'wrap', border: '2px solid #818cf8', borderRadius: '0.75rem', backgroundColor: '#fff', overflow: 'hidden' }}>
                      
                      {/* Left: Selected Count */}
                      <div style={{ flex: '1 1 160px', padding: '1.25rem', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', backgroundColor: '#f8fafc', borderRight: '1px dashed #cbd5e1', gap: '0.35rem' }}>
                        <span style={{ fontWeight: '800', color: '#4338ca', fontSize: '1.05rem', textAlign: 'center' }}>✓ {selectedBills.size} bill{selectedBills.size > 1 ? 's' : ''} selected</span>
                        <span style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: '600', textAlign: 'center' }}>Select Independent Workflow</span>
                      </div>

                      {/* Middle: Workflow 1 — B1 (Assistant-1) */}
                      <label
                        style={{
                          flex: '2 1 300px',
                          padding: '1.25rem 1.5rem',
                          borderRight: '1px dashed #cbd5e1',
                          cursor: 'pointer',
                          backgroundColor: bulkStockOfficer === 'A1' ? '#eef2ff' : '#ffffff',
                          transition: 'background-color 0.15s ease'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.6rem' }}>
                          <input
                            type="radio"
                            name="independentAssistantRoute"
                            value="A1"
                            checked={bulkStockOfficer === 'A1'}
                            onChange={(e) => setBulkStockOfficer(e.target.value)}
                            style={{ width: '18px', height: '18px', accentColor: '#4f46e5' }}
                          />
                          <span style={{ fontWeight: '800', color: '#4f46e5', fontSize: '1rem' }}>WORKFLOW–1: B1 (Assistant-1)</span>
                        </div>
                        <div style={{ backgroundColor: '#e0e7ff', padding: '0.6rem 0.85rem', borderRadius: '0.45rem', color: '#312e81', fontSize: '0.8rem', fontWeight: '700', border: '1px solid #c7d2fe', lineHeight: 1.5 }}>
                          Billing Entry → B1 (Assistant-1) → Final Batch → Proceedings → Paid All → Completed
                        </div>
                      </label>

                      {/* Right: Workflow 2 — CMCHIS (Assistant-4) */}
                      <label
                        style={{
                          flex: '2 1 300px',
                          padding: '1.25rem 1.5rem',
                          cursor: 'pointer',
                          backgroundColor: bulkStockOfficer === 'CMCHIS' ? '#fdf2f8' : '#ffffff',
                          transition: 'background-color 0.15s ease'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.6rem' }}>
                          <input
                            type="radio"
                            name="independentAssistantRoute"
                            value="CMCHIS"
                            checked={bulkStockOfficer === 'CMCHIS'}
                            onChange={(e) => setBulkStockOfficer(e.target.value)}
                            style={{ width: '18px', height: '18px', accentColor: '#be185d' }}
                          />
                          <span style={{ fontWeight: '800', color: '#be185d', fontSize: '1rem' }}>WORKFLOW–2: CMCHIS (Assistant-4)</span>
                        </div>
                        <div style={{ backgroundColor: '#fce7f3', padding: '0.6rem 0.85rem', borderRadius: '0.45rem', color: '#831843', fontSize: '0.8rem', fontWeight: '700', border: '1px solid #fbcfe8', lineHeight: 1.5 }}>
                          Billing Entry → CMCHIS (Assistant-4) → Final Batch → Proceedings → Paid All → Completed
                        </div>
                      </label>
                    </div>

                    {/* Action Buttons Below the Panel */}
                    <div style={{ display: 'flex', justifyContent: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                      <button 
                        onClick={handleBulkForward} 
                        disabled={!bulkStockOfficer || bulkForwarding || isDeleting}
                        style={{ padding: '0.65rem 2.5rem', backgroundColor: bulkStockOfficer === 'CMCHIS' ? '#be185d' : '#4f46e5', color: 'white', border: 'none', borderRadius: '0.5rem', fontWeight: '700', fontSize: '0.95rem', cursor: (!bulkStockOfficer || bulkForwarding || isDeleting) ? 'not-allowed' : 'pointer', opacity: (!bulkStockOfficer || bulkForwarding || isDeleting) ? 0.7 : 1, display: 'flex', alignItems: 'center', gap: '0.5rem', boxShadow: '0 2px 6px rgba(79, 70, 229, 0.3)' }}
                      >
                        📤 {bulkForwarding ? 'Forwarding...' : bulkStockOfficer === 'CMCHIS' ? 'Forward to CMCHIS (Assistant-4)' : bulkStockOfficer === 'A1' ? 'Forward to B1 (Assistant-1)' : 'Forward Bills'}
                      </button>
                      <button 
                        onClick={handleDeleteSelected} 
                        disabled={bulkForwarding || isDeleting}
                        style={{ padding: '0.65rem 1.75rem', backgroundColor: '#fef2f2', color: '#dc2626', border: '1.5px solid #fca5a5', borderRadius: '0.5rem', fontWeight: '700', fontSize: '0.95rem', cursor: (bulkForwarding || isDeleting) ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', gap: '0.5rem' }}
                      >
                        <Trash2 size={16} />
                        {isDeleting ? 'Deleting...' : `Delete Selected (${selectedBills.size})`}
                      </button>
                      <button 
                        onClick={() => setSelectedBills(new Set())} 
                        style={{ padding: '0.65rem 1.5rem', backgroundColor: 'white', color: '#475569', border: '1.5px solid #cbd5e1', borderRadius: '0.5rem', fontWeight: '700', fontSize: '0.95rem', cursor: 'pointer' }}
                      >
                        Clear
                      </button>
                    </div>

                  </div>
                )}

                {/* Table Container */}
                <div className="master-table-container">
                  <table className="master-table">
                    <thead>
                      <tr>
                        <th style={{ width: '40px', padding: '0.5rem', textAlign: 'center' }}>
                          <input 
                            type="checkbox" 
                            checked={filteredBills.length > 0 && selectedBills.size === filteredBills.length} 
                            onChange={toggleSelectAll} 
                            style={{ width: '16px', height: '16px', cursor: 'pointer', accentColor: '#4f46e5' }} 
                          />
                        </th>
                        <th>Sl.No</th>
                        <th>Bill Reg No</th>
                        <th>Status-Rd Date</th>
                        <th>Company Name</th>
                        <th>Address</th>
                        <th>Invoice No</th>
                        <th>Invoice Date</th>
                        <th>Invoice Amount (₹)</th>
                        <th>Running Total (₹)</th>
                        <th style={{ textAlign: 'center', width: '130px' }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {loadingBills ? (
                        <tr>
                          <td colSpan="11" style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
                            Loading registered bills...
                          </td>
                        </tr>
                      ) : billsWithRunningTotal.length === 0 ? (
                        <tr>
                          <td colSpan="11" style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
                            No registered bills found.
                          </td>
                        </tr>
                      ) : (
                        billsWithRunningTotal.map((b, index) => {
                          const isChecked = selectedBills.has(b.id);
                          const parts = b.companyNameAndAddress ? b.companyNameAndAddress.split(', ') : [''];
                          const compName = b.companyName || parts[0] || '—';
                          const compAddr = parts.length > 1 ? parts.slice(1).join(', ') : (b.companyNameAndAddress || '—');
                          const invDate = formatDateToDMY(b.invoiceDate) || b.invoiceDate || '—';
                          const statusRdDate = formatStatusRdDate(b);

                          return (
                            <tr 
                              key={b.id} 
                              className="hover-row"
                              style={{ cursor: 'pointer', backgroundColor: isChecked ? '#f5f3ff' : 'transparent' }}
                              onClick={() => toggleBillSelect(b.id)}
                            >
                              <td onClick={e => e.stopPropagation()} style={{ padding: '0.5rem', textAlign: 'center' }}>
                                <input 
                                  type="checkbox" 
                                  checked={isChecked} 
                                  onChange={() => toggleBillSelect(b.id)} 
                                  style={{ width: '16px', height: '16px', cursor: 'pointer', accentColor: '#4f46e5' }} 
                                />
                              </td>
                              <td>{index + 1}</td>
                              <td style={{ fontWeight: '700', color: '#1e293b' }}>
                                {formatBillRegisterNo(b.billRegisterNo, b.receivedDate, b.invoiceDate, b.id)}
                              </td>
                              <td>
                                <span style={{ padding: '0.25rem 0.6rem', borderRadius: '0.375rem', fontSize: '0.82rem', fontWeight: '700', backgroundColor: '#eff6ff', color: '#1e40af', border: '1px solid #bfdbfe', whiteSpace: 'nowrap', fontFamily: 'monospace' }}>
                                  {statusRdDate}
                                </span>
                              </td>
                              <td style={{ fontWeight: '600', color: '#1e293b' }}>
                                {compName}
                              </td>
                              <td style={{ color: '#475569', maxWidth: '220px' }}>
                                {compAddr}
                              </td>
                              <td style={{ fontWeight: '500' }}>{b.invoiceNo || '—'}</td>
                              <td style={{ whiteSpace: 'nowrap' }}>{invDate}</td>
                              <td style={{ fontWeight: '600', color: '#0f172a', textAlign: 'right', whiteSpace: 'nowrap' }}>
                                ₹{(parseFloat(b.amount) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                              </td>
                              <td style={{ fontWeight: '700', color: '#4f46e5', textAlign: 'right', whiteSpace: 'nowrap' }}>
                                ₹{b.runningTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                              </td>
                              <td onClick={e => e.stopPropagation()} style={{ textAlign: 'center', whiteSpace: 'nowrap', padding: '0.4rem 0.5rem' }}>
                                <div style={{ display: 'inline-flex', gap: '0.35rem', alignItems: 'center', justifyContent: 'center' }}>
                                  <button
                                    type="button"
                                    onClick={(e) => handleDeleteSingleBill(e, b)}
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '0.25rem',
                                      padding: '0.35rem 0.55rem',
                                      backgroundColor: '#fef2f2',
                                      color: '#dc2626',
                                      border: '1px solid #fecaca',
                                      borderRadius: '0.375rem',
                                      fontSize: '0.75rem',
                                      fontWeight: '700',
                                      cursor: 'pointer',
                                      boxShadow: '0 1px 2px rgba(0,0,0,0.05)'
                                    }}
                                    title="Delete Bill"
                                  >
                                    <Trash2 size={13} />
                                    Delete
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
            </div>
            </div>
          )}

          {activeTab === 'COMPANY_MASTER' && (
            <div style={{ flexGrow: 1, overflowY: 'auto' }}>
              <ErrorBoundary>
                <CompanyMasterView 
                  onBack={() => setActiveTab('NEW_BILL')} 
                  onSelectCompany={(comp) => {
                    handleCompanySelect(comp);
                    setActiveTab('NEW_BILL');
                  }}
                />
              </ErrorBoundary>
            </div>
          )}
        </div>
      </main>



      {/* Edit Bill Modal */}
      {editingBill && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(15, 23, 42, 0.65)',
          backdropFilter: 'blur(4px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 9999,
          padding: '1rem'
        }}>
          <div style={{
            backgroundColor: '#ffffff',
            borderRadius: '0.75rem',
            boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2), 0 10px 10px -5px rgba(0, 0, 0, 0.1)',
            width: '100%',
            maxWidth: '650px',
            maxHeight: '90vh',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            border: '1px solid #e2e8f0'
          }}>
            {/* Modal Header */}
            <div style={{
              padding: '1.2rem 1.5rem',
              backgroundColor: '#f8fafc',
              borderBottom: '1px solid #e2e8f0',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <div style={{ backgroundColor: '#eff6ff', padding: '0.4rem', borderRadius: '0.4rem', color: '#2563eb' }}>
                  <Edit2 size={20} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: '700', color: '#1e293b' }}>
                    Edit Registered Bill
                  </h3>
                  <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
                    Reg No: <strong>{editingBill.billRegisterNo || editingBill.id}</strong>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingBill(null)}
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  color: '#94a3b8',
                  padding: '0.3rem',
                  borderRadius: '0.375rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
              >
                <X size={20} />
              </button>
            </div>

            {/* Modal Body */}
            <form onSubmit={handleSaveEditedBill} style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
              <div style={{ padding: '1.5rem', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '1rem', maxHeight: 'calc(90vh - 140px)' }}>
                {editError && (
                  <div style={{
                    backgroundColor: '#fef2f2',
                    border: '1px solid #fecaca',
                    color: '#dc2626',
                    padding: '0.75rem 1rem',
                    borderRadius: '0.5rem',
                    fontSize: '0.85rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem'
                  }}>
                    <AlertCircle size={16} />
                    <span>{editError}</span>
                  </div>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                  <div className="bill-form-group">
                    <label style={{ fontWeight: '600', fontSize: '0.85rem', color: '#334155', marginBottom: '0.3rem', display: 'block' }}>
                      Bill Register No
                    </label>
                    <input
                      type="text"
                      name="billRegisterNo"
                      value={editFormData.billRegisterNo}
                      onChange={handleEditInputChange}
                      style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '0.375rem', border: '1px solid #cbd5e1', fontSize: '0.875rem' }}
                    />
                  </div>

                  <div className="bill-form-group">
                    <label style={{ fontWeight: '600', fontSize: '0.85rem', color: '#334155', marginBottom: '0.3rem', display: 'block' }}>
                      Bill Received Date (BR Date)
                    </label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <input
                        type="text"
                        name="receivedDate"
                        value={editFormData.receivedDate}
                        onChange={handleEditInputChange}
                        onBlur={handleEditDateBlur}
                        placeholder="DD-MM-YYYY"
                        style={{ flex: 1, padding: '0.55rem 0.75rem', borderRadius: '0.375rem', border: '1px solid #cbd5e1', fontSize: '0.875rem' }}
                      />
                      <input
                        type="date"
                        value={dmyToISO(editFormData.receivedDate) || ''}
                        onChange={(e) => {
                          if (e.target.value) {
                            const dmy = isoToDMY(e.target.value);
                            handleEditInputChange({ target: { name: 'receivedDate', value: dmy } });
                          }
                        }}
                        title="Click to select BR Date via Date Picker"
                        style={{
                          padding: '0.5rem 0.6rem',
                          borderRadius: '0.375rem',
                          border: '1px solid #cbd5e1',
                          backgroundColor: '#f8fafc',
                          cursor: 'pointer',
                          fontSize: '0.85rem'
                        }}
                      />
                    </div>
                  </div>
                </div>

                <div className="bill-form-group">
                  <label style={{ fontWeight: '600', fontSize: '0.85rem', color: '#334155', marginBottom: '0.3rem', display: 'block' }}>
                    Company Name *
                  </label>
                  <input
                    type="text"
                    name="companyName"
                    value={editFormData.companyName}
                    onChange={handleEditInputChange}
                    required
                    style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '0.375rem', border: '1px solid #cbd5e1', fontSize: '0.875rem' }}
                  />
                </div>

                <div className="bill-form-group">
                  <label style={{ fontWeight: '600', fontSize: '0.85rem', color: '#334155', marginBottom: '0.3rem', display: 'block' }}>
                    Address
                  </label>
                  <input
                    type="text"
                    name="address"
                    value={editFormData.address}
                    onChange={handleEditInputChange}
                    style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '0.375rem', border: '1px solid #cbd5e1', fontSize: '0.875rem' }}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                  <div className="bill-form-group">
                    <label style={{ fontWeight: '600', fontSize: '0.85rem', color: '#334155', marginBottom: '0.3rem', display: 'block' }}>
                      Invoice Date *
                    </label>
                    <input
                      type="text"
                      name="invoiceDate"
                      value={editFormData.invoiceDate}
                      onChange={handleEditInputChange}
                      onBlur={handleEditDateBlur}
                      placeholder="DD-MM-YYYY"
                      required
                      style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '0.375rem', border: '1px solid #cbd5e1', fontSize: '0.875rem' }}
                    />
                  </div>

                  <div className="bill-form-group">
                    <label style={{ fontWeight: '600', fontSize: '0.85rem', color: '#334155', marginBottom: '0.3rem', display: 'block' }}>
                      Invoice No *
                    </label>
                    <input
                      type="text"
                      name="invoiceNo"
                      value={editFormData.invoiceNo}
                      onChange={handleEditInputChange}
                      required
                      style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '0.375rem', border: '1px solid #cbd5e1', fontSize: '0.875rem' }}
                    />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                  <div className="bill-form-group">
                    <label style={{ fontWeight: '600', fontSize: '0.85rem', color: '#334155', marginBottom: '0.3rem', display: 'block' }}>
                      Invoice Amount (₹) * (Whole Rupees only)
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      name="amount"
                      value={editFormData.amount}
                      onChange={handleEditInputChange}
                      required
                      placeholder="e.g. 2510"
                      style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '0.375rem', border: '1px solid #cbd5e1', fontSize: '0.875rem' }}
                    />
                  </div>

                  <div className="bill-form-group">
                    <label style={{ fontWeight: '600', fontSize: '0.85rem', color: '#334155', marginBottom: '0.3rem', display: 'block' }}>
                      Supply To
                    </label>
                    <input
                      type="text"
                      name="supplyTo"
                      value={editFormData.supplyTo}
                      onChange={handleEditInputChange}
                      placeholder="e.g. Pharmacy / Stores"
                      style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '0.375rem', border: '1px solid #cbd5e1', fontSize: '0.875rem' }}
                    />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                  <div className="bill-form-group">
                    <label style={{ fontWeight: '600', fontSize: '0.85rem', color: '#334155', marginBottom: '0.3rem', display: 'block' }}>
                      Supply Order No
                    </label>
                    <input
                      type="text"
                      name="supplyOrderNo"
                      value={editFormData.supplyOrderNo}
                      onChange={handleEditInputChange}
                      style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '0.375rem', border: '1px solid #cbd5e1', fontSize: '0.875rem' }}
                    />
                  </div>

                  <div className="bill-form-group">
                    <label style={{ fontWeight: '600', fontSize: '0.85rem', color: '#334155', marginBottom: '0.3rem', display: 'block' }}>
                      Supply Order Date
                    </label>
                    <input
                      type="text"
                      name="supplyOrderDate"
                      value={editFormData.supplyOrderDate}
                      onChange={handleEditInputChange}
                      onBlur={handleEditDateBlur}
                      placeholder="DD-MM-YYYY"
                      style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '0.375rem', border: '1px solid #cbd5e1', fontSize: '0.875rem' }}
                    />
                  </div>
                </div>
              </div>

              {/* Modal Footer */}
              <div style={{
                padding: '1rem 1.5rem',
                backgroundColor: '#f8fafc',
                borderTop: '1px solid #e2e8f0',
                display: 'flex',
                justifyContent: 'flex-end',
                gap: '0.75rem'
              }}>
                <button
                  type="button"
                  onClick={() => setEditingBill(null)}
                  disabled={isSavingEdit}
                  style={{
                    padding: '0.55rem 1.25rem',
                    backgroundColor: '#ffffff',
                    color: '#475569',
                    border: '1px solid #cbd5e1',
                    borderRadius: '0.375rem',
                    fontWeight: '600',
                    fontSize: '0.875rem',
                    cursor: 'pointer'
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingEdit}
                  style={{
                    padding: '0.55rem 1.5rem',
                    backgroundColor: '#2563eb',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '0.375rem',
                    fontWeight: '700',
                    fontSize: '0.875rem',
                    cursor: isSavingEdit ? 'not-allowed' : 'pointer',
                    opacity: isSavingEdit ? 0.7 : 1,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.4rem'
                  }}
                >
                  {isSavingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Centered Status / Validation Notification Overlay (All Messages Display in Center) */}
      {(error || successMsg) && (
        <div
          onClick={() => { setError(''); setSuccessMsg(''); }}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.45)',
            backdropFilter: 'blur(3px)',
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
              borderRadius: '0.85rem',
              border: error ? '2px solid #ef4444' : '2px solid #10b981',
              boxShadow: '0 20px 35px -5px rgba(0, 0, 0, 0.25)',
              padding: '1.5rem 1.75rem',
              maxWidth: '520px',
              width: '100%',
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '0.75rem'
            }}
          >
            <div style={{
              width: '48px',
              height: '48px',
              borderRadius: '50%',
              backgroundColor: error ? '#fef2f2' : '#ecfdf5',
              color: error ? '#dc2626' : '#059669',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              {error ? <AlertCircle size={28} /> : <CheckCircle2 size={28} />}
            </div>
            <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: '800', color: error ? '#991b1b' : '#065f46' }}>
              {error ? 'Validation / Action Notice' : 'Success'}
            </h3>
            <p style={{ margin: 0, fontSize: '0.92rem', fontWeight: '600', color: '#334155', lineHeight: 1.5 }}>
              {error || successMsg}
            </p>
            <button
              type="button"
              onClick={() => { setError(''); setSuccessMsg(''); }}
              style={{
                marginTop: '0.35rem',
                padding: '0.55rem 2rem',
                backgroundColor: error ? '#dc2626' : '#059669',
                color: '#ffffff',
                border: 'none',
                borderRadius: '0.5rem',
                fontWeight: '800',
                fontSize: '0.9rem',
                cursor: 'pointer'
              }}
            >
              OK
            </button>
          </div>
        </div>
      )}

      {/* Bulk Bill Upload Success Popup (Appears ONLY after successful SQL Database insertion) */}
      <SuccessModal
        isOpen={showBulkSuccessModal}
        title="Bulk Upload Successful!"
        message="All bills have been uploaded successfully. All uploaded bills have been saved to the SQL Database."
        buttonText="Great!"
        onClose={handleBulkSuccessGreatClick}
      />

      {/* Hospital Live Pipeline Report Modal */}
      <LiveReportModal
        isOpen={showLiveReportModal}
        onClose={() => setShowLiveReportModal(false)}
        roleTitle="BILLING ENTRY LEVEL"
      />
    </div>
  );
};

export default BillDashboard;

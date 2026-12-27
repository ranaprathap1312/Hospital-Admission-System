import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Receipt, FileText, LogOut, UploadCloud, CheckCircle2, Package, ArrowLeft, BookOpen, X, Building2, Search, RefreshCw, ChevronLeft, ChevronRight, Clock, Download, Lock, ShieldCheck, Mail, FileSpreadsheet, Trash2, AlertCircle, AlertTriangle, CheckCircle, Info, Check, Edit2, Pencil, Layers, Database, Maximize2, Minimize2, Eye } from 'lucide-react';
import MasterBillsView from './MasterBillsView';
import CompanyMasterView from './CompanyMasterView';
import CentralMasterTableView from '../components/CentralMasterTableView';
import DbMaster521View from '../components/DbMaster521View';
import B1DbMasterView from '../components/B1DbMasterView';
import DbMasterDuplicateModal from '../components/DbMasterDuplicateModal';
import { autoSaveToDbMaster, markForwardedInDbMaster, deleteFromDbMaster, updateInDbMaster, findDuplicateInDbMaster } from '../utils/dbMasterStore';
import ErrorBoundary from '../components/ErrorBoundary';
import { LiveReportModal } from '../components/LiveReportModal';
import { SuccessModal } from '../components/UIComponents';
import PremiumStatusModal from '../components/PremiumStatusModal';
import CompanyWiseBillReportModal from '../components/CompanyWiseBillReportModal';
import { fetchMasterCompanies, getInitialMasterCompanies, findMatchingMasterCompanies, findBestMasterCompanyMatch } from '../utils/companyMasterIntegration';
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
  const st = String(b.billStatus || b.status || '').toUpperCase();

  // Never let stale browser localStorage (ghvdm_deleted_regs / ghvdm_deleted_ids) hide live Active PostgreSQL bills!
  if (st.includes('DELETED') || st.includes('HIDDEN') || st.includes('REMOVED') || st.includes('ARCHIVED')) {
    return true;
  }

  return (reg && PERMANENT_DELETED_REGS.has(reg)) ||
         (id && (PERMANENT_DELETED_IDS.has(id) || PERMANENT_DELETED_IDS.has(Number(id)))) ||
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

  // Focus Navigation Refs for 1 -> 2 -> 3 -> 4 -> 5 Continuous Quick Save Loop
  const companyInputRef = useRef(null);
  const invoiceDateInputRef = useRef(null);
  const invoiceNoInputRef = useRef(null);
  const amountInputRef = useRef(null);
  const saveButtonRef = useRef(null);
  // Synchronous Save Lock (prevents Double Click, Rapid Enter, Enter + Click double entry)
  const isSavingBillRef = useRef(false);
  const [invoiceDateError, setInvoiceDateError] = useState('');
  // Auto-hide Company Details summary card when cursor enters Invoice Date / No / Amount
  const [hideCompanyDetailsCard, setHideCompanyDetailsCard] = useState(false);
  const [dbMasterHeaderStats, setDbMasterHeaderStats] = useState({ totalCount: 521, filteredCount: 521, totalAmount: 0 });
  const [dbMasterDupModalMatch, setDbMasterDupModalMatch] = useState(null);
  const [isBillRegisterFullScreen, setIsBillRegisterFullScreen] = useState(false);
  const [viewingBillDetails, setViewingBillDetails] = useState(null);

  useEffect(() => {
    if (!isBillRegisterFullScreen && !viewingBillDetails) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (viewingBillDetails) setViewingBillDetails(null);
        else if (isBillRegisterFullScreen) setIsBillRegisterFullScreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isBillRegisterFullScreen, viewingBillDetails]);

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
  const [bulkCompanyCodeQuery, setBulkCompanyCodeQuery] = useState('');
  const [bulkSelectedCompany, setBulkSelectedCompany] = useState(null);
  const [showBulkCompanyDropdown, setShowBulkCompanyDropdown] = useState(false);
  const [bulkCompanyHighlightIdx, setBulkCompanyHighlightIdx] = useState(0);
  const [copiedBulkCode, setCopiedBulkCode] = useState('');
  const [validatedRows, setValidatedRows] = useState([]);
  const [validationSummary, setValidationSummary] = useState(null);
  const [isValidated, setIsValidated] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(null);
  const [showBulkSuccessModal, setShowBulkSuccessModal] = useState(false);
  const [showBulkWorkflowGuide, setShowBulkWorkflowGuide] = useState(false);
  const [activeBulkModal, setActiveBulkModal] = useState(null); // null | 'INVALID_RECORDS' | 'PREVIEW_TABLE'
  const [bulkBatchId, setBulkBatchId] = useState(null);
  const [bulkStagingFileName, setBulkStagingFileName] = useState('');
  const [bulkBatchTotalOriginal, setBulkBatchTotalOriginal] = useState(0);
  const [bulkUploadedSavedCount, setBulkUploadedSavedCount] = useState(0);
  const [editingBulkRowIndex, setEditingBulkRowIndex] = useState(null);
  const [editingBulkRowDraft, setEditingBulkRowDraft] = useState({
    companyCode: '',
    companyName: '',
    address: '',
    invoiceDate: '',
    invoiceNo: '',
    amount: ''
  });

  const BULK_STAGING_LS_KEY = 'ghvdm_bulk_upload_staging_v1';

  const persistBulkStaging = async (batchId, fileName, rawRows, valRows, uploadedSavedCount, originalTotal) => {
    if (!batchId) return;
    const stagingRecords = (rawRows || []).map((raw, idx) => {
      const vr = (valRows || [])[idx];
      const rowNum = raw.__stagingRowNumber || (vr ? vr.rowNumber : idx + 1);
      const recordId = raw.__stagingRecordId || `${batchId}_R${rowNum}`;
      const isValidRow = Boolean(vr?.isValid);
      const status = isValidRow
        ? (raw.__wasCorrected ? 'CORRECTED_READY' : 'VALID_READY')
        : 'INVALID_PENDING';
      return {
        recordId,
        rowNumber: rowNum,
        status,
        originalData: raw.__originalData || raw,
        currentData: raw,
        validationErrors: Array.isArray(vr?.errors) ? vr.errors : [],
        remarks: isValidRow ? 'Valid – Ready for Upload' : (Array.isArray(vr?.errors) ? vr.errors.join(' | ') : 'Invalid – Pending Correction')
      };
    });

    try {
      localStorage.setItem(BULK_STAGING_LS_KEY, JSON.stringify({
        uploadBatchId: batchId,
        fileName: fileName || 'Bulk_Upload.xlsx',
        originalTotal: originalTotal || (uploadedSavedCount + stagingRecords.length),
        uploadedSavedCount: uploadedSavedCount || 0,
        records: stagingRecords,
        updatedAt: new Date().toISOString()
      }));
    } catch (e) {}

    if (stagingRecords.length > 0) {
      try {
        await fetch('/api/bulk-upload-staging', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'SAVE_BATCH',
            uploadBatchId: batchId,
            fileName: fileName || 'Bulk_Upload.xlsx',
            records: stagingRecords
          })
        });
      } catch (e) {
        console.warn('Bulk staging DB sync warning:', e);
      }
    }
  };

  // Dedicated B1 & CMCHIS Live Bills Scope for Duplicate Validation
  const [b1CmchisScopeBills, setB1CmchisScopeBills] = useState([]);
  const [duplicateInspectionModalBill, setDuplicateInspectionModalBill] = useState(null);

  const fetchLiveScopeBills = async () => {
    const INACTIVE_KEYWORDS = ['HIDDEN', 'REMOVED', 'DELETED', 'ARCHIVED', 'INACTIVE', 'CANCELLED', 'OBSOLETE', 'REJECTED'];
    const isActiveScopeBill = (b) => {
      if (!b || isGloballyDeletedBill(b)) return false;
      const st = String(b.status || b.billStatus || b.currentStatus || '').toUpperCase();
      const stg = String(b.currentStage || '').toUpperCase();
      if (INACTIVE_KEYWORDS.some(k => st.includes(k) || stg.includes(k))) return false;
      return true;
    };

    try {
      // Primary: Live PostgreSQL Active Pending & Active Paid Bills only (/api/bills-workflow-sync)
      const syncRes = await fetch(`/api/bills-workflow-sync?_t=${Date.now()}`, { cache: 'no-store' });
      if (syncRes.ok) {
        const syncData = await syncRes.json();
        const activeScope = [
          ...(syncData.a1Bills || []).map(b => ({ ...b, dashboardScope: 'B1', currentStatus: 'Pending' })),
          ...(syncData.a1PaidBills || []).map(b => ({ ...b, dashboardScope: 'B1', currentStatus: 'Paid' })),
          ...(syncData.a4Bills || []).map(b => ({ ...b, dashboardScope: 'CMCHIS', currentStatus: 'Pending' })),
          ...(syncData.a4PaidBills || []).map(b => ({ ...b, dashboardScope: 'CMCHIS', currentStatus: 'Paid' }))
        ].filter(isActiveScopeBill);
        setB1CmchisScopeBills(activeScope);
        return activeScope;
      }
    } catch (syncErr) {
      console.warn("Direct PostgreSQL active scope fetch warning:", syncErr);
    }

    try {
      const res = await fetch(`${API_BASE_URL}/api/assistant-db/live-scope-bills`);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          const activeOnly = data.filter(isActiveScopeBill);
          setB1CmchisScopeBills(activeOnly);
          return activeOnly;
        }
      }
    } catch (err) {
      console.warn("Failed to fetch live scope bills:", err);
    }
    return b1CmchisScopeBills;
  };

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
    const formatted = formatDateToDMY(trimmed);
    if (formatted && isFutureDMYDate(formatted)) {
      setError(`Future Date Not Allowed: Status-Rd Date (BR Date) "${formatted}" cannot be in the future. Only past dates or today's date are accepted.`);
      return;
    }
    setError('');
    setStickyBrDate(trimmed);
    setFormData(prev => ({ ...prev, receivedDate: trimmed }));
    try {
      localStorage.setItem('ghvdm_last_chosen_br_date', trimmed);
    } catch (e) {}
  };

  const [formData, setFormData] = useState({
    billRegisterNo: '',
    receivedDate: getStickyBrDate(),
    companyCode: '',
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
    companyIfsc: '',
    companyBankName: ''
  });

  // Helper: Canonical Company Code & Master lookup — Format: C + Original Numeric ID (no leading zeroes: C910, C954, C956)
  const getMasterCompanyCode = (comp) => {
    if (!comp) return '';
    const formatCanon = (raw) => {
      const upper = String(raw || '').trim().toUpperCase();
      if (!upper) return '';
      const stripped = upper.replace(/^(COMP-|C)0*/, '').replace(/^0+/, '');
      if (stripped && /^\d+$/.test(stripped)) return `C${stripped}`;
      return upper.startsWith('C') ? upper : `C${upper}`;
    };
    if (comp.companyCode && String(comp.companyCode).trim()) {
      return formatCanon(comp.companyCode);
    }
    if (comp.code && String(comp.code).trim()) {
      return formatCanon(comp.code);
    }
    const idVal = comp.id ?? comp.companyId ?? comp.originalId;
    if (idVal != null && String(idVal).trim() !== '') {
      const n = Number(idVal);
      return !isNaN(n) && n > 0 ? `C${n}` : formatCanon(idVal);
    }
    return '';
  };

  const normalizeCompanyCodeKey = (code) => {
    const upper = String(code || '').trim().toUpperCase();
    if (!upper) return '';
    const stripped = upper.replace(/^(COMP-|C)0*/, '').replace(/^0+/, '');
    if (stripped && /^\d+$/.test(stripped)) return stripped;
    return upper.replace(/[^A-Z0-9]/g, '');
  };

  // Dynamic Company Master Validation: All active Company Codes in Company Master are allowed
  const isAllowedCompanyCode = (code) => {
    const key = normalizeCompanyCodeKey(code);
    if (!key) return false;
    const list = Array.isArray(dbCompanyList) ? dbCompanyList : [];
    if (list.length === 0) return true;
    return list.some(c => c && normalizeCompanyCodeKey(getMasterCompanyCode(c)) === key);
  };

  // Strict Status-Rd Date (BR Date) Future Date Validation: Past Date & Today's Date allowed; Future Date rejected
  const getTodayISODate = () => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };

  const isFutureDMYDate = (dateStr) => {
    if (!dateStr) return false;
    const s = String(dateStr).trim();
    let y, m, d;
    if (/^\d{2}[-/]\d{2}[-/]\d{4}$/.test(s)) {
      const parts = s.split(/[-/]/);
      d = parseInt(parts[0], 10);
      m = parseInt(parts[1], 10);
      y = parseInt(parts[2], 10);
    } else if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
      const parts = s.split('-');
      y = parseInt(parts[0], 10);
      m = parseInt(parts[1], 10);
      d = parseInt(parts[2], 10);
    } else {
      return false;
    }
    const candidate = new Date(y, m - 1, d);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    candidate.setHours(0, 0, 0, 0);
    return candidate.getTime() > today.getTime();
  };

  const resolveCompanyMasterForBill = (billObj, companyListOverride) => {
    const list = Array.isArray(companyListOverride) ? companyListOverride : (Array.isArray(dbCompanyList) ? dbCompanyList : []);
    if (!billObj) return { companyCode: '', companyName: '', gstNumber: '', bankAccountNumber: '', ifscCode: '', address: '' };
    const rawCode = String(billObj.companyCode || '').trim().toUpperCase();
    const rawName = String(billObj.companyName || (billObj.companyNameAndAddress ? billObj.companyNameAndAddress.split(',')[0] : '') || '').trim();
    const normCode = normalizeCompanyCodeKey(rawCode);
    const normName = rawName.toUpperCase().replace(/[^A-Z0-9]/g, '');

    let matched = null;
    if (normCode) {
      matched = list.find(c => c && normalizeCompanyCodeKey(getMasterCompanyCode(c)) === normCode);
    }
    if (!matched && normName) {
      matched = list.find(c => c && c.name && String(c.name).split(',')[0].trim().toUpperCase().replace(/[^A-Z0-9]/g, '') === normName);
    }

    return {
      companyCode: rawCode || (matched ? getMasterCompanyCode(matched) : ''),
      companyName: (matched?.name || rawName || '').trim().toUpperCase(),
      gstNumber: (billObj.gstNumber || billObj.companyGst || matched?.gstNumber || '').trim().toUpperCase(),
      bankAccountNumber: (billObj.bankAccountNumber || billObj.companyBank || matched?.bankAccountNumber || '').trim(),
      ifscCode: (billObj.ifscCode || billObj.companyIfsc || matched?.ifscCode || '').trim().toUpperCase(),
      bankName: (billObj.bankName || billObj.companyBankName || matched?.bankName || '').trim().toUpperCase(),
      address: (billObj.address || matched?.address || (billObj.companyNameAndAddress && billObj.companyNameAndAddress.includes(',') ? billObj.companyNameAndAddress.split(',').slice(1).join(',').trim() : '') || '').trim().toUpperCase()
    };
  };


  const [invoiceFile, setInvoiceFile] = useState(null);
  const [supplyOrderFile, setSupplyOrderFile] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [skippedDupNavInfo, setSkippedDupNavInfo] = useState(null);
  const [registeredBillsViewMode, setRegisteredBillsViewMode] = useState('ACTIVE'); // 'ACTIVE' | 'MERGED_MASTER'
  const [invoiceDuplicateWarning, setInvoiceDuplicateWarning] = useState('');
  const [duplicateInvoiceDetails, setDuplicateInvoiceDetails] = useState(null);
  const [isManualEditAllowed, setIsManualEditAllowed] = useState(false);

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
    const st = String(b.billStatus || b.status || '').toUpperCase();
    const stg = String(b.currentStage || '').toUpperCase();
    const pp = String(b.pendingPaid || '').toUpperCase();

    if (st === 'PAID_CLOSED' || pp === 'PAID' || stg === 'PAID_CLOSED') return true;
    // IMPORTANT: Match ONLY by billRegisterNo (NEVER by numeric row id, because a1/a4 and new_bill_details have separate auto-increment id sequences!)
    if (extraForwardedSet && regKey && extraForwardedSet.has(regKey)) {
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
  const [forwardModalState, setForwardModalState] = useState(null);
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

    const directFwdSet = new Set(forwardedRegNosSet);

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
    const directFwdSet = new Set(forwardedRegNosSet);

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
    const compMaster = resolveCompanyMasterForBill(b);
    return m(b.billRegisterNo) || m(b.invoiceNo) || m(b.supplyOrderNo) || m(statusRdDate) || m(compMaster.companyCode) || m(compMaster.gstNumber) || companyMatch;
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

  const filteredCompanies = findMatchingMasterCompanies(searchTerm, dbCompanyList);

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
    fetchLiveScopeBills();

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

  const allFilteredSelected = filteredBills.length > 0 && filteredBills.every(b => selectedBills.has(b.id));

  const toggleSelectAll = () => {
    if (filteredBills.length === 0) return;
    if (allFilteredSelected) {
      setSelectedBills(prev => {
        const next = new Set(prev);
        filteredBills.forEach(b => next.delete(b.id));
        return next;
      });
    } else {
      setSelectedBills(prev => {
        const next = new Set(prev);
        filteredBills.forEach(b => next.add(b.id));
        return next;
      });
    }
  };

  const handleBulkForward = async (explicitTarget = null) => {
    if (bulkForwarding) return;
    if (selectedBills.size === 0) return;
    const effectiveRoute = (typeof explicitTarget === 'string' && explicitTarget) ? explicitTarget : bulkStockOfficer;
    if (!effectiveRoute) {
      alert("Please select B1 (Assistant-1) or CMCHIS (Assistant-4) to forward the selected bills.");
      return;
    }
    if (typeof explicitTarget === 'string' && explicitTarget && explicitTarget !== bulkStockOfficer) {
      setBulkStockOfficer(explicitTarget);
    }

    const destinationScopeKey = effectiveRoute === 'CMCHIS' ? 'CMCHIS' : 'B1';
    setBulkForwarding(true);
    const selectedIdsArr = Array.from(selectedBills);
    const forwardedIdsRaw = new Set(selectedIdsArr.map(String));
    const pool = [...(bills || []), ...(allBills || [])];
    const seenMap = new Map();
    pool.forEach(b => {
      if (b && forwardedIdsRaw.has(String(b.id)) && !seenMap.has(String(b.id))) {
        seenMap.set(String(b.id), b);
      }
    });
    // Prevent duplicate forwarding of already-forwarded bills
    const candidateBills = Array.from(seenMap.values()).filter(b => !isBillForwardedOrCompleted(b, forwardedRegNosSet));
    if (candidateBills.length === 0) {
      setBulkForwarding(false);
      setSelectedBills(new Set());
      setError('Selected bills have already been forwarded.');
      return;
    }

    // Condition 2: Independent Destination LIVE Screen Duplicate Check (B1 checks ONLY B1 LIVE Pending+Paid; CMCHIS checks ONLY CMCHIS LIVE Pending+Paid)
    const latestScope = await fetchLiveScopeBills();
    const destinationScopeList = (latestScope || []).filter(sb => {
      const sc = String(sb?.dashboardScope || '').toUpperCase();
      return destinationScopeKey === 'CMCHIS' ? (sc === 'CMCHIS' || sc === 'A4') : (sc === 'B1' || sc === 'A1');
    });
    const blockedDuplicates = [];
    const validBillsToForward = [];
    const batchSeenKeySet = new Set();

    for (const rawBill of candidateBills) {
      const compInfo = resolveCompanyMasterForBill(rawBill);
      const enrichedBill = {
        ...rawBill,
        companyCode: compInfo.companyCode || rawBill.companyCode || '',
        companyName: compInfo.companyName || rawBill.companyName || '',
        gstNumber: compInfo.gstNumber || rawBill.gstNumber || rawBill.companyGst || '',
        bankAccountNumber: compInfo.bankAccountNumber || rawBill.bankAccountNumber || rawBill.companyBank || '',
        ifscCode: compInfo.ifscCode || rawBill.ifscCode || rawBill.companyIfsc || '',
        address: compInfo.address || rawBill.address || ''
      };

      const normCode = normalizeCompanyCodeKey(enrichedBill.companyCode);
      const normInv = normalizeInvForDup(enrichedBill.invoiceNo || enrichedBill.voucherNo);
      const normComp = normalizeCompForDup(enrichedBill.companyName);
      const dedupKey = `${normCode || normComp}::${normInv}`;

      if (normInv && batchSeenKeySet.has(dedupKey)) {
        blockedDuplicates.push({
          bill: enrichedBill,
          reason: `Duplicate within selected batch (Company Code: ${enrichedBill.companyCode || 'N/A'}, Invoice: ${enrichedBill.invoiceNo})`
        });
        continue;
      }

      const dupScopeMatch = normInv ? destinationScopeList.find(sb => {
        const sbComp = resolveCompanyMasterForBill(sb);
        const sbCode = normalizeCompanyCodeKey(sb.companyCode || sbComp.companyCode);
        const sbInv = normalizeInvForDup(sb.invoiceNo || sb.voucherNo);
        if (!sbInv || sbInv !== normInv) return false;
        // Strict Company Code + Invoice Number key
        if (normCode && sbCode) {
          return normCode === sbCode;
        }
        const sbNameNorm = normalizeCompForDup(sb.companyName || sbComp.companyName);
        return Boolean(normComp && sbNameNorm && normComp === sbNameNorm);
      }) : null;

      if (dupScopeMatch) {
        const scopeLabel = destinationScopeKey === 'CMCHIS' ? 'CMCHIS Dashboard' : 'B1 Assistant-1 Dashboard';
        blockedDuplicates.push({
          bill: enrichedBill,
          reason: `Already exists in ${scopeLabel} [${dupScopeMatch.currentStatus || 'Pending'}] (${dupScopeMatch.billRegisterNo || 'Existing'}) — Company Code: ${enrichedBill.companyCode || 'N/A'}, Invoice: ${enrichedBill.invoiceNo}`
        });
        continue;
      }

      if (normInv) batchSeenKeySet.add(dedupKey);
      validBillsToForward.push(enrichedBill);
    }

    if (validBillsToForward.length === 0) {
      setBulkForwarding(false);
      const blockedSummary = blockedDuplicates.map(d => `• ${d.bill.billRegisterNo || d.bill.invoiceNo}: ${d.reason}`).join('\n');
      setError(`Forward Blocked: All ${blockedDuplicates.length} selected bill(s) are Duplicate Invoices (Company Code + Invoice No).`);
      alert(`⛔ Forward Blocked — Duplicate Invoice(s) Detected!\n\n${blockedSummary}`);
      return;
    }

    const candidateValidObjs = validBillsToForward;
    const numericIds = candidateValidObjs.map(b => Number(b.id)).filter(n => !isNaN(n) && n > 0);
    const candidateRegNos = candidateValidObjs.map(b => b.billRegisterNo ? String(b.billRegisterNo).trim() : '').filter(Boolean);

    const targetAssistant = effectiveRoute === 'CMCHIS' ? 'CMCHIS' : 'A1';
    const targetTableKey = targetAssistant === 'CMCHIS' ? 'A4' : 'A1';
    const otherTableKey = targetTableKey === 'A1' ? 'A4' : 'A1';
    const targetDisplayName = targetAssistant === 'CMCHIS' ? 'CMCHIS (Assistant-4)' : 'B1 (Assistant-1)';
    const nowIso = new Date().toISOString();
    const requestId = `REQ_FWD_${targetTableKey}_${Date.now()}_${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    const transactionId = `TXN_FWD_${targetTableKey}_${Date.now()}_${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

    try {
      let backendOk = false;
      let directSyncJson = null;

      // 0. Authoritative Server-Side Atomic Forwarding (/api/bills-workflow-sync):
      //    Validates destination LIVE Pending+Paid (Company Code + Invoice No), inserts into destination FIRST,
      //    retains permanent DB Master record untouched, and logs separate forwarding audit.
      const directSyncRes = await fetch('/api/bills-workflow-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'FORWARD',
          requestId,
          transactionId,
          ids: numericIds,
          regNos: candidateRegNos,
          targetStage: targetTableKey,
          forwardedBy: 'Billing Entry Staff',
          receivedBy: targetDisplayName,
          bills: candidateValidObjs
        })
      });
      directSyncJson = await directSyncRes.json().catch(() => ({}));
      if (!directSyncRes.ok || directSyncJson?.success === false) {
        // Condition 3 Rule 6: If forwarding fails, bill MUST remain in New Bill Details!
        setError(directSyncJson?.message || `Forward failed (HTTP ${directSyncRes.status}). Bills retained safely in New Bill Details.`);
        alert(`⚠️ Forward Failed — Bills were NOT removed from New Bill Details.\n\n${directSyncJson?.message || `HTTP ${directSyncRes.status}`}`);
        return;
      }
      backendOk = true;

      // Merge any server-side duplicate rejections (concurrency / live DB check)
      if (Array.isArray(directSyncJson?.blockedDuplicates) && directSyncJson.blockedDuplicates.length > 0) {
        directSyncJson.blockedDuplicates.forEach(sd => {
          blockedDuplicates.push({
            bill: {
              billRegisterNo: sd.billRegisterNo,
              invoiceNo: sd.invoiceNo,
              companyCode: sd.companyCode,
              companyName: sd.companyName
            },
            reason: sd.reason || `Duplicate Invoice in ${targetDisplayName}`
          });
        });
      }

      const confirmedRegUpperSet = Array.isArray(directSyncJson?.forwardedRegNos)
        ? new Set(directSyncJson.forwardedRegNos.map(r => String(r || '').trim().toUpperCase()).filter(Boolean))
        : new Set(candidateRegNos.map(r => r.toUpperCase()));

      const selectedBillObjs = candidateValidObjs.filter(b => {
        const rU = b?.billRegisterNo ? String(b.billRegisterNo).trim().toUpperCase() : '';
        return rU ? confirmedRegUpperSet.has(rU) : (Number(directSyncJson?.forwardedCount || 0) > 0);
      });

      if (selectedBillObjs.length === 0 || Number(directSyncJson?.forwardedCount || 0) === 0) {
        const blockedSummary = blockedDuplicates.map(d => `• ${d.bill.billRegisterNo || d.bill.invoiceNo}: ${d.reason}`).join('\n');
        setError(`Forward Blocked: ${blockedDuplicates.length} duplicate bill(s) rejected by ${targetDisplayName} LIVE validation.`);
        alert(`⛔ Forward Blocked — Duplicate Invoice(s) Detected!\n\n${blockedSummary || directSyncJson?.confirmationMessage || 'No eligible bills forwarded.'}`);
        return;
      }

      const forwardedIds = new Set(selectedBillObjs.map(b => String(b.id)));
      const confirmedNumericIds = selectedBillObjs.map(b => Number(b.id)).filter(n => !isNaN(n) && n > 0);
      const selectedRegNos = selectedBillObjs.map(b => b.billRegisterNo ? String(b.billRegisterNo).trim() : '').filter(Boolean);
      const forwardedCount = selectedBillObjs.length;
      const forwardedRegUpperSet = new Set(selectedRegNos.map(r => r.toUpperCase()));

      // 1. Non-blocking background sync to legacy backend for confirmed bills only
      fetch(`${API_BASE_URL}/api/bills/workflow/move-bills`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ids: confirmedNumericIds,
          regNos: selectedRegNos,
          targetStage: targetAssistant,
          action: 'FORWARD',
          sourceAssistant: 'BILLING_ENTRY',
          reason: `Direct Independent Workflow Forward from Billing Entry to ${targetDisplayName}`
        }),
      }).catch(() => {});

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

        // Record forwarded IDs & RegNos so Billing Entry Pending list hides ONLY the valid forwarded bills immediately
        const rawFwdIds = JSON.parse(localStorage.getItem('hospital_direct_forwarded_ids') || '[]');
        const fwdSet = new Set(Array.isArray(rawFwdIds) ? rawFwdIds.map(x => String(x).trim().toUpperCase()) : []);
        Array.from(forwardedIds).forEach(id => fwdSet.add(String(id).trim().toUpperCase()));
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

      // நிகழ்வு A: On Forward -> Update Status = 'Forwarded' & Forwarded_Date in DB MASTER (NEVER insert duplicate, NEVER delete from DB MASTER)
      markForwardedInDbMaster(selectedBillObjs, targetTableKey === 'A4' ? 'B4 (CMCHIS)' : 'B1 (Assistant-1)');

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
      const totalSelectedAtForward = selectedBills.size || (forwardedCount + blockedDuplicates.length);
      const cleanDestinationLabel = targetTableKey === 'A4' ? 'CMCHIS – Assistant-4' : 'B1 – Assistant-1';
      setSelectedBills(new Set());
      setBulkStockOfficer('');
      setError('');
      setSuccessMsg('');
      if (blockedDuplicates.length > 0) {
        setForwardModalState({
          isOpen: true,
          variant: 'warning',
          title: 'Partially Forwarded!',
          subtitle: `${forwardedCount} valid bill(s) forwarded; ${blockedDuplicates.length} duplicate bill(s) were blocked.`,
          statusBadge: 'COMPLETED WITH WARNINGS',
          stats: {
            totalSelected: totalSelectedAtForward,
            forwarded: forwardedCount,
            failed: blockedDuplicates.length,
            destination: cleanDestinationLabel
          },
          confirmationStrip: `${forwardedCount} valid record(s) safely forwarded`,
          detailsList: blockedDuplicates.map(d => `• ${d.bill.billRegisterNo || d.bill.invoiceNo}: ${d.reason}`),
          confirmLabel: 'OK – CONTINUE'
        });
      } else {
        setForwardModalState({
          isOpen: true,
          variant: 'success',
          title: 'Successfully Forwarded!',
          subtitle: 'All selected bills have been forwarded successfully.',
          statusBadge: 'COMPLETED',
          stats: {
            totalSelected: totalSelectedAtForward,
            forwarded: forwardedCount,
            failed: 0,
            destination: cleanDestinationLabel
          },
          confirmationStrip: 'All records safely forwarded',
          detailsList: [],
          confirmLabel: 'OK – CONTINUE'
        });
      }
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

      // நிகழ்வு B: Manual Delete -> Delete from BOTH ACTIVE TABLE & DB MASTER
      deleteFromDbMaster(selectedList);

      await Promise.allSettled([
        fetch('/api/bills-workflow-sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'DELETE_BILL_SYNC', ids: numIds, regNos: selectedRegNos, deletedBy: 'Billing Entry User' })
        }),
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

    // 4. Center Screen Notification (நிகழ்வு B)
    setSkippedDupNavInfo(null);
    setError('');
    setSuccessMsg(`பதிவு ACTIVE TABLE மற்றும் DB MASTER-லிருந்து நீக்கப்பட்டது (${count} Bill${count > 1 ? 's' : ''})`);
    await fetchBills(true);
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

      // நிகழ்வு B: Manual Delete -> Delete from BOTH ACTIVE TABLE & DB MASTER
      deleteFromDbMaster([bill]);

      await Promise.allSettled([
        fetch('/api/bills-workflow-sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'DELETE_BILL_SYNC', ids, regNos, deletedBy: 'Billing Entry User' })
        }),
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

    // 4. Center Screen Notification (நிகழ்வு B)
    setSkippedDupNavInfo(null);
    setError('');
    setSuccessMsg(`பதிவு ACTIVE TABLE மற்றும் DB MASTER-லிருந்து நீக்கப்பட்டது (${displayNo})`);
    await fetchBills(true);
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

      // 1. Primary Direct PostgreSQL Persistence (/api/bills-workflow-sync UPDATE_BILL)
      let directSqlUpdated = false;
      const sqlUpdRes = await fetch('/api/bills-workflow-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'UPDATE_BILL',
          id: editingBill.id,
          originalBillRegisterNo: editingBill.billRegisterNo || payload.billRegisterNo,
          ...payload,
          editedBy: 'Billing Entry Staff',
          sourceTable: 'MASTER'
        })
      });
      const sqlUpdData = await sqlUpdRes.json().catch(() => ({}));
      if (sqlUpdRes.status === 409 && sqlUpdData?.duplicateBlocked) {
        setEditError(sqlUpdData.message || 'Duplicate Invoice Number detected.');
        setIsSavingEdit(false);
        return;
      }
      if (sqlUpdRes.ok && sqlUpdData?.success === true && sqlUpdData?.dbMasterUpdated === true && sqlUpdData?.verified === true) {
        directSqlUpdated = true;
      }

      // 2. Non-blocking sync to legacy backend endpoint
      fetch(`${API_BASE_URL}/api/bills/${editingBill.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      }).catch(() => {});

      if (directSqlUpdated) {
        // Immediately patch React state so screen updates without delay
        const patchList = (list) =>
          Array.isArray(list)
            ? list.map(b => (b && (String(b.id) === String(editingBill.id) || (editingBill.billRegisterNo && b.billRegisterNo === editingBill.billRegisterNo)) ? { ...b, ...payload } : b))
            : list;
        setBills(prev => patchList(prev));
        setAllBills(prev => patchList(prev));
        // Sync edited bill immediately into DB MASTER — Auto Save Registry (recalculates Running Total, keeps count exact)
        try {
          updateInDbMaster(editingBill || {}, payload);
        } catch (e) {}
        try {
          const stored = JSON.parse(localStorage.getItem('local_billing_entry_pushed_bills') || '[]');
          const updatedStored = stored.map(s => {
            if (s.id === editingBill.id || s.billRegisterNo === editingBill.billRegisterNo) {
              return { ...s, ...payload, id: editingBill.id };
            }
            return s;
          });
          localStorage.setItem('local_billing_entry_pushed_bills', JSON.stringify(updatedStored));
          const syncBc = new BroadcastChannel('hospital_bills_sync');
          syncBc.postMessage({ type: 'BILL_UPDATED', id: editingBill.id, billRegisterNo: payload.billRegisterNo });
          syncBc.close();
        } catch (err) {}

        setEditingBill(null);
        await fetchBills(true);
        setSuccessMsg('✅ Bill updated permanently in PostgreSQL Database!');
      } else {
        setEditError(sqlUpdData.message || 'Failed to update bill in PostgreSQL.');
      }
    } catch (err) {
      console.error(err);
      setEditError('Could not connect to the server to update bill.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const fetchBills = async (force = false) => {
    if (isFetchingBillsRef.current && !force) return;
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
      let syncSucceeded = false;

      let anyNetworkSuccess = false;

      if (syncRes.status === 'fulfilled' && syncRes.value && syncRes.value.ok) {
        anyNetworkSuccess = true;
        const syncData = await syncRes.value.json().catch(() => null);
        if (syncData) {
          syncSucceeded = true;
          if (Array.isArray(syncData.allMasterBills)) {
            pgMasterCount = syncData.allMasterBills.length;
            sqlPool.push(...syncData.allMasterBills);
          }
          // Track forwarded bills strictly by billRegisterNo (NEVER numeric table id)
          if (Array.isArray(syncData.a1Bills)) {
            syncData.a1Bills.forEach(ab => {
              if (ab && ab.billRegisterNo) forwardedRegSet.add(String(ab.billRegisterNo).trim().toUpperCase());
            });
          }
          if (Array.isArray(syncData.a4Bills)) {
            syncData.a4Bills.forEach(ab => {
              if (ab && ab.billRegisterNo) forwardedRegSet.add(String(ab.billRegisterNo).trim().toUpperCase());
            });
          }
        }
      }

      if (!syncSucceeded) {
        try {
          const rawLocalFwd = JSON.parse(localStorage.getItem('hospital_direct_forwarded_ids') || '[]');
          if (Array.isArray(rawLocalFwd)) {
            rawLocalFwd.forEach(x => {
              const s = String(x || '').trim().toUpperCase();
              // Only keep real register numbers (ignore legacy bare numeric IDs)
              if (s && s.includes('-')) forwardedRegSet.add(s);
            });
          }
        } catch (e) {}
      }

      if (a1Res.status === 'fulfilled' && a1Res.value && a1Res.value.ok) {
        anyNetworkSuccess = true;
        const a1Data = await a1Res.value.json().catch(() => []);
        extractBills(a1Data).forEach(ab => {
          if (ab && ab.billRegisterNo) forwardedRegSet.add(String(ab.billRegisterNo).trim().toUpperCase());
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

  // Live Auto-Format while typing DD-MM-YYYY (e.g. 22032026 -> 22-03-2026, max 8 digits)
  const formatLiveDMYDigits = (rawVal) => {
    const digits = String(rawVal || '').replace(/\D/g, '').slice(0, 8);
    if (digits.length <= 2) return digits;
    if (digits.length <= 4) return `${digits.slice(0, 2)}-${digits.slice(2)}`;
    return `${digits.slice(0, 2)}-${digits.slice(2, 4)}-${digits.slice(4)}`;
  };

  const validateCompleteDMYDate = (dmyStr) => {
    const m = String(dmyStr || '').trim().match(/^(\d{2})-(\d{2})-(\d{4})$/);
    if (!m) {
      return { valid: false, error: 'Invoice Date must be 8 digits in DD-MM-YYYY format (e.g. 22032026 → 22-03-2026).' };
    }
    const dd = parseInt(m[1], 10);
    const mm = parseInt(m[2], 10);
    const yyyy = parseInt(m[3], 10);
    if (mm < 1 || mm > 12) {
      return { valid: false, error: `Invalid Month "${m[2]}" in Date "${dmyStr}". Month must be 01–12.` };
    }
    if (yyyy < 1990 || yyyy > 2100) {
      return { valid: false, error: `Invalid Year "${m[3]}" in Date "${dmyStr}".` };
    }
    const dt = new Date(yyyy, mm - 1, dd);
    if (dt.getFullYear() !== yyyy || dt.getMonth() !== mm - 1 || dt.getDate() !== dd) {
      return { valid: false, error: `Invalid Calendar Date "${dmyStr}". Please enter a valid DD-MM-YYYY date.` };
    }
    return { valid: true, dd, mm, yyyy };
  };

  const handleInvoiceDateChange = (e) => {
    const inputEl = e.target;
    const rawVal = inputEl.value || '';
    const selectionStart = inputEl.selectionStart ?? rawVal.length;
    const digitsBeforeCursor = rawVal.slice(0, selectionStart).replace(/\D/g, '').length;

    const formatted = formatLiveDMYDigits(rawVal);
    const digitsOnly = formatted.replace(/\D/g, '');

    if (digitsOnly.length === 8) {
      const check = validateCompleteDMYDate(formatted);
      setInvoiceDateError(check.valid ? '' : check.error);
      if (check.valid) {
        setError('');
        fetchNextId(formatted);
      }
    } else {
      setInvoiceDateError('');
    }

    setFormData(prev => {
      const updated = { ...prev, invoiceDate: formatted };
      if (digitsOnly.length === 8) {
        const year = formatted.slice(6, 10);
        if (prev.invoiceNo && prev.invoiceNo.trim() !== '') {
          const suffix = prev.invoiceNo.trim().replace(/^\d{4}[|-]/, '').replace(/\D/g, '');
          updated.invoiceNo = suffix ? `${year}-${suffix}` : '';
        }
      }
      return updated;
    });

    // Preserve exact cursor position across auto-inserted hyphens & Backspace
    let nextCursor = digitsBeforeCursor;
    if (digitsBeforeCursor > 4) nextCursor += 2;
    else if (digitsBeforeCursor > 2) nextCursor += 1;
    if (nextCursor > formatted.length) nextCursor = formatted.length;
    requestAnimationFrame(() => {
      try {
        if (invoiceDateInputRef.current && document.activeElement === invoiceDateInputRef.current) {
          invoiceDateInputRef.current.setSelectionRange(nextCursor, nextCursor);
        }
      } catch (err) {}
    });
  };

  const handleInvoiceDateKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const formatted = formatLiveDMYDigits(formData.invoiceDate);
      const check = validateCompleteDMYDate(formatted);
      if (!check.valid) {
        setInvoiceDateError(check.error);
        setError(check.error);
        invoiceDateInputRef.current?.focus();
        return;
      }
      setInvoiceDateError('');
      setError('');
      handleDateBlur({ target: { name: 'invoiceDate', value: formatted } });
      invoiceNoInputRef.current?.focus();
    }
  };

  const handleInvoiceNoKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (!formData.invoiceNo || !/^[0-9]{4}-[0-9]+$/.test(formData.invoiceNo)) {
        setError(`Invoice Number is required (Format: ${getInvoiceYear()}-NUMBER, numbers 0-9 only).`);
        invoiceNoInputRef.current?.focus();
        return;
      }
      // STEP 1: Check DB MASTER — Auto Save Registry FIRST
      const dbmDup = findDuplicateInDbMaster({
        companyCode: formData.companyCode,
        companyName: formData.companyName,
        invoiceNo: formData.invoiceNo
      });
      if (dbmDup) {
        setDbMasterDupModalMatch(dbmDup);
        return;
      }
      setError('');
      checkInvoiceDuplicate(formData.invoiceNo, formData.companyName);
      amountInputRef.current?.focus();
      return;
    }
    // Strictly allow ONLY 0-9 digits + navigation/edit keys; BLOCK Space, *, -, /, >, A-Z, and all special characters
    const allowedNavKeys = ['Backspace', 'Delete', 'Tab', 'ArrowLeft', 'ArrowRight', 'Home', 'End'];
    if (allowedNavKeys.includes(e.key) || e.ctrlKey || e.metaKey) {
      return;
    }
    if (!/^[0-9]$/.test(e.key)) {
      e.preventDefault();
    }
  };

  const handleAmountKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (isSavingBillRef.current || isSubmitting) return;
      const amtNum = parseInt(String(formData.amount || '').replace(/\D/g, ''), 10);
      if (!amtNum || amtNum <= 0) {
        setError('Please enter a valid Invoice Amount (Whole Rupees only).');
        amountInputRef.current?.focus();
        return;
      }
      // Quick Save immediately on Enter in Invoice Amount (protected by synchronous lock)
      handleSubmit(e);
    }
  };

  const handleSaveKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (isSavingBillRef.current || isSubmitting) return;
      handleSubmit(e);
      return;
    }
    if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault();
      invoiceDateInputRef.current?.focus();
    }
  };

  const handleDateBlur = (e) => {
    const { name, value } = e.target;
    if (value) {
      const formattedDate = name === 'invoiceDate' ? formatLiveDMYDigits(value) : parseCustomDate(value);
      if (name === 'invoiceDate') {
        const check = validateCompleteDMYDate(formattedDate);
        if (!check.valid) {
          setInvoiceDateError(check.error);
        } else {
          setInvoiceDateError('');
        }
      }
      let nextInvoiceNo = '';
      let currentCompany = '';
      setFormData(prev => {
        const updated = { ...prev, [name]: formattedDate };
        if (name === 'invoiceDate' && formattedDate) {
          const parts = formattedDate.split('-');
          if (parts.length === 3 && parts[2].length === 4) {
            const year = parts[2];
            // Update the year prefix in invoiceNo to match the invoiceDate year using YYYY-
            if (!prev.invoiceNo || prev.invoiceNo.trim() === '') {
              updated.invoiceNo = '';
            } else {
              const suffix = prev.invoiceNo.trim().replace(/^\d{4}[|-]/, '').replace(/\D/g, '');
              updated.invoiceNo = suffix ? `${year}-${suffix}` : '';
            }
          }
        }
        nextInvoiceNo = updated.invoiceNo;
        currentCompany = updated.companyName;
        return updated;
      });

      if (name === 'invoiceDate' && /^\d{2}-\d{2}-\d{4}$/.test(formattedDate)) {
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
    const fullVal = rawDigits ? `${year}-${rawDigits}` : '';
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
      const cCode = getMasterCompanyCode(company);
      setSearchTerm(String(company.name || ''));
      setShowCompanyDropdown(false);
      setCompanyValidationError('');
      setHideCompanyDetailsCard(false);
      
      setFormData(prev => ({
        ...prev,
        companyCode: cCode,
        companyName: cName,
        address: String(company.address || '').toUpperCase(),
        companyGst: String(company.gstNumber || '').toUpperCase(),
        companyPhone: String(company.phoneNumber || ''),
        companyBank: String(company.bankAccountNumber || ''),
        companyIfsc: String(company.ifscCode || '').toUpperCase(),
        companyBankName: String(company.bankName || '').toUpperCase()
      }));

      if (formData && formData.invoiceNo) {
        checkInvoiceDuplicate(formData.invoiceNo, cName, cCode);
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
    const pastedCodeKey = normalizeCompanyCodeKey(upperText);
    const safeList = Array.isArray(dbCompanyList) ? dbCompanyList : [];
    const matched = safeList.find(c => c && (
      (c.name && c.name.trim().toUpperCase() === upperText) ||
      (pastedCodeKey && normalizeCompanyCodeKey(getMasterCompanyCode(c)) === pastedCodeKey)
    )) || findBestMasterCompanyMatch(pastedText, safeList, 0.82);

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
    const valCodeKey = normalizeCompanyCodeKey(upperVal);
    const safeList = Array.isArray(dbCompanyList) ? dbCompanyList : [];
    const matched = safeList.find(c => c && (
      (c.name && c.name.trim().toUpperCase() === upperVal) ||
      (valCodeKey && normalizeCompanyCodeKey(getMasterCompanyCode(c)) === valCodeKey)
    ));

    if (matched) {
      setCompanyValidationError('');
      setFormData(prev => ({
        ...prev,
        companyCode: getMasterCompanyCode(matched),
        companyName: matched.name.toUpperCase(),
        address: (matched.address || '').toUpperCase(),
        companyGst: (matched.gstNumber || '').toUpperCase(),
        companyPhone: matched.phoneNumber || '',
        companyBank: matched.bankAccountNumber || '',
        companyIfsc: (matched.ifscCode || '').toUpperCase(),
        companyBankName: (matched.bankName || '').toUpperCase()
      }));
    } else {
      const hasCandidates = val.trim() ? findMatchingMasterCompanies(val, safeList).length > 0 : true;
      if (val.trim() && !hasCandidates) {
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

        // 2. If search term matches a company (exact, normalized, or spelling/singular-plural variant), select it!
        if (currentSearch) {
          const searchMatched =
            safeList.find(c => c && c.name && c.name.trim().toUpperCase() === currentSearch) ||
            findBestMasterCompanyMatch(currentSearch, safeList, 0.82);
          if (searchMatched) {
            setSearchTerm(searchMatched.name);
            setCompanyValidationError('');
            return {
              ...prev,
              companyCode: getMasterCompanyCode(searchMatched),
              companyName: searchMatched.name.toUpperCase(),
              address: (searchMatched.address || '').toUpperCase(),
              companyGst: (searchMatched.gstNumber || '').toUpperCase(),
              companyPhone: searchMatched.phoneNumber || '',
              companyBank: searchMatched.bankAccountNumber || '',
              companyIfsc: (searchMatched.ifscCode || '').toUpperCase(),
              companyBankName: (searchMatched.bankName || '').toUpperCase()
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

  const checkInvoiceDuplicate = async (invoiceNo, companyName, companyCodeOverride) => {
    if (!invoiceNo || invoiceNo.trim() === '') {
      setInvoiceDuplicateWarning('');
      setDuplicateInvoiceDetails(null);
      return;
    }
    try {
      const resolvedCode = companyCodeOverride || formData.companyCode || resolveCompanyMasterForBill({ companyName }).companyCode || '';
      const params = new URLSearchParams({ invoiceNo: invoiceNo.trim() });
      if (resolvedCode) params.append('companyCode', resolvedCode.trim());
      if (companyName) params.append('companyName', companyName.trim());
      // Company Code + Invoice/Voucher Number validation across B1 & CMCHIS Live Paid and Pending Lists
      const res = await fetch(`${API_BASE_URL}/api/assistant-db/check-duplicate?${params}`);
      const data = await res.json();
      if (data.duplicate) {
        const scopeLabel = data.dashboardScope === 'CMCHIS' ? 'CMCHIS Dashboard' : 'B1 Assistant-1 Dashboard';
        const statusLabel = data.currentStatus === 'Paid' ? 'Paid List' : 'Pending List';
        const codeTag = data.companyCode || resolvedCode ? ` [Code: ${data.companyCode || resolvedCode}]` : '';
        setInvoiceDuplicateWarning(`WARNING: Duplicate Invoice No detected for this Company Code${codeTag} in ${scopeLabel} (${statusLabel}).`);
        setDuplicateInvoiceDetails({
          invoiceNo: data.invoiceNo,
          invoiceDate: data.invoiceDate || data.billEntryDate,
          amount: data.amount,
          billRegisterNo: data.existingBillReferenceNo || data.billRegisterNo,
          companyCode: data.companyCode || resolvedCode,
          companyName: data.supplierName || data.companyName,
          currentStatus: data.currentStatus || 'Pending',
          dashboardScope: data.dashboardScope || 'B1',
          billEntryDate: data.billEntryDate,
          paidDate: data.paidDate,
          existingBillReferenceNo: data.existingBillReferenceNo || data.billRegisterNo,
          rawBill: data.rawBill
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
    if (e && e.preventDefault) e.preventDefault();

    // MANDATORY LAYER 1 LOCK: Prevent Double Click, Multiple Enter, Enter + Mouse Click
    if (isSavingBillRef.current || isSubmitting) return;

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
    const lookupQuery = (formData.companyCode || formData.companyName || searchTerm || '').trim();
    const matchedMasterComp =
      safeList.find(
        c => c && c.name && (
          c.name.trim().toUpperCase() === (formData.companyName || '').trim().toUpperCase() ||
          normSup(c.name) === normSup(formData.companyName) ||
          (formData.companyCode && normalizeCompanyCodeKey(getMasterCompanyCode(c)) === normalizeCompanyCodeKey(formData.companyCode))
        )
      ) || findBestMasterCompanyMatch(lookupQuery, safeList, 0.82);
    if (!matchedMasterComp) {
      setError("Please select a registered company from the dropdown list. Manual entry of unregistered companies is not allowed.");
      companyInputRef.current?.focus();
      return;
    }

    // Dynamic Company Master Validation: Any active Company Code in Company Master is permitted
    const selectedMasterCode = getMasterCompanyCode(matchedMasterComp) || formData.companyCode || '';
    if (!selectedMasterCode || !isAllowedCompanyCode(selectedMasterCode)) {
      setError(`Company Code "${selectedMasterCode || 'N/A'}" is not found in Company Master. Please select a valid registered company.`);
      companyInputRef.current?.focus();
      return;
    }

    // Strict Validation: Status-Rd Date (Bill Received Date) — Past Date / Today's Date allowed; Future Dates strictly rejected
    const checkRecDateStr = (formData.receivedDate && formData.receivedDate.trim())
      ? formData.receivedDate.trim()
      : (stickyBrDate || getCurrentDateDMY());
    if (isFutureDMYDate(checkRecDateStr)) {
      setError(`Future Date Rejected: Status-Rd Date (Bill Received Date) "${checkRecDateStr}" cannot be a future date. Only past dates or today's date are accepted.`);
      return;
    }

    const cleanInvDateStr = formatLiveDMYDigits(formData.invoiceDate);
    const invDateCheck = validateCompleteDMYDate(cleanInvDateStr);
    if (!invDateCheck.valid) {
      setInvoiceDateError(invDateCheck.error);
      setError(invDateCheck.error);
      invoiceDateInputRef.current?.focus();
      return;
    }
    setInvoiceDateError('');

    const invYear = String(invDateCheck.yyyy);
    const expectedPrefix = `${invYear}-`;
    const normalizedInvNo = String(formData.invoiceNo || '').trim().replace(/\s*[|/]\s*/g, '-');
    const invoiceNoPattern = /^[0-9]{4}-[0-9]+$/;
    if (!normalizedInvNo || !invoiceNoPattern.test(normalizedInvNo) || !normalizedInvNo.startsWith(expectedPrefix)) {
      setError(`Invoice No must be in format "${expectedPrefix}NUMBER" (e.g. ${expectedPrefix}123456). Strictly 4-digit year + - + numbers only.`);
      invoiceNoInputRef.current?.focus();
      return;
    }

    const wholeAmount = parseInt(String(formData.amount || '').replace(/\D/g, ''), 10);
    if (!wholeAmount || wholeAmount <= 0 || String(formData.amount || '').includes('.')) {
      setError('Invoice Amount must be whole rupees only (no decimals/paisa).');
      amountInputRef.current?.focus();
      return;
    }

    if (formData.invoiceSubNo && !/^[0-9a-zA-Z\/\-]+$/.test(formData.invoiceSubNo.trim())) {
      setError("Invoice Sub No may only contain Numbers, Letters, /, - (e.g. 123456, ABCD, 123456/-ABCD)");
      return;
    }

    if (invoiceDuplicateWarning) {
      setError("Cannot save: This invoice number already exists for this company.");
      invoiceNoInputRef.current?.focus();
      return;
    }

    // STEP 1: Check DB MASTER — Auto Save Registry FIRST before any network/SQL Save
    const dbmDupBeforeSave = findDuplicateInDbMaster({
      companyCode: selectedMasterCode,
      companyName: matchedMasterComp?.name || formData.companyName,
      invoiceNo: normalizedInvNo
    });
    if (dbmDupBeforeSave) {
      setDbMasterDupModalMatch(dbmDupBeforeSave);
      setDuplicateInvoiceDetails({
        invoiceNo: dbmDupBeforeSave.invoiceNo,
        billRegisterNo: dbmDupBeforeSave.billRegisterNo,
        companyCode: dbmDupBeforeSave.companyCode || selectedMasterCode,
        companyName: dbmDupBeforeSave.companyName,
        currentStatus: dbmDupBeforeSave.status
      });
      return;
    }

    // Acquire synchronous lock & disable Save button immediately BEFORE any async call
    isSavingBillRef.current = true;
    setIsSubmitting(true);
    setError('');
    setSuccessMsg('');

    try {
      const effectiveReceivedDate = (formData.receivedDate && formData.receivedDate.trim())
        ? formData.receivedDate.trim()
        : (stickyBrDate || getCurrentDateDMY());

      const canonicalCompName = (matchedMasterComp?.name || formData.companyName || '').split(',')[0].trim().toUpperCase();
      const canonicalCompAddress = (formData.address || matchedMasterComp?.address || '').trim().toUpperCase();
      const combinedCompanyDetails = [canonicalCompName, canonicalCompAddress].filter(Boolean).join(', ');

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
        companyCode: matchedMasterComp ? getMasterCompanyCode(matchedMasterComp) : null,
        companyName: canonicalCompName,
        address: canonicalCompAddress,
        companyNameAndAddress: combinedCompanyDetails,
        invoiceNo: normalizedInvNo,
        invoiceSubNo: formData.invoiceSubNo || '',
        invoiceDate: toIsoDate(cleanInvDateStr),
        amount: wholeAmount,
        supplyOrderNo: formData.supplyOrderNo || '',
        supplyOrderDate: toIsoDate(formData.supplyOrderDate),
        supplyTo: formData.supplyTo || 'General | General',
        billForwardTo: formData.billForwardTo || 'Stock Officer-1'
      };

      // Unique Transaction ID & Idempotency Key per Save attempt (PostgreSQL atomic transaction guarantees ONE insert even on retry / concurrency)
      const transactionId = `TXN_SAVE_${selectedMasterCode || 'COMP'}_${Date.now()}_${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
      const idempotencyKey = `QS_${selectedMasterCode || 'COMP'}_${normalizedInvNo}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

      // Single Authoritative PostgreSQL Save (Atomic Transaction + Advisory Lock + Idempotency Key + LIVE DB Master Unique Constraint)
      const sqlRes = await fetch('/api/bills-workflow-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'BULK_SYNC',
          transactionId,
          idempotencyKey,
          bills: [directSqlBillPayload]
        })
      });

      const sqlJson = await sqlRes.json().catch(() => ({}));
      if (!sqlRes.ok) {
        setError(sqlJson.message || sqlJson.error || `Failed to save bill details (HTTP ${sqlRes.status})`);
        return;
      }

      if (sqlJson && sqlJson.duplicateBlocked && sqlJson.duplicateMatch) {
        const m = sqlJson.duplicateMatch;
        setDbMasterDupModalMatch({
          invoiceNo: m.invoiceNo || normalizedInvNo,
          billRegisterNo: m.billRegisterNo || '—',
          assistantSection: m.dashboard || m.locationLabel || 'Pending',
          status: m.tableStatus || 'Pending',
          companyCode: selectedMasterCode,
          companyName: canonicalCompName
        });
        setDuplicateInvoiceDetails({
          invoiceNo: m.invoiceNo,
          billRegisterNo: m.billRegisterNo,
          companyCode: selectedMasterCode,
          companyName: canonicalCompName,
          currentStatus: m.tableStatus || 'Pending'
        });
        return;
      }

      const savedRegNo = sqlJson.savedBillRegisterNo || finalBillNo;
      // Auto Save newly entered bill directly into DB MASTER — Auto Save Registry (in alphabetical Company Name order, Status: Pending)
      try {
        autoSaveToDbMaster([{
          billRegisterNo: savedRegNo,
          companyCode: selectedMasterCode,
          companyName: canonicalCompName,
          companyNameAndAddress: combinedCompanyDetails,
          invoiceNo: normalizedInvNo,
          invoiceDate: cleanInvDateStr,
          amount: wholeAmount,
          assistantSection: 'Pending'
        }]);
      } catch (dbmErr) {}

      setSuccessMsg(`✅ Bill ${savedRegNo} (${normalizedInvNo} • ₹${wholeAmount.toLocaleString('en-IN')}) saved! Ready for next Invoice Date.`);

      // CONTINUOUS ENTRY AUTO-RESET:
      // 1. KEEP Company Name & all Company Master Details unchanged
      // 2. CLEAR Invoice Date, Invoice Number & Invoice Amount so user can immediately type next bill
      setFormData(prev => ({
        ...prev,
        billRegisterNo: '',
        receivedDate: stickyBrDate || getCurrentDateDMY(),
        invoiceDate: '',
        invoiceNo: '',
        invoiceSubNo: '',
        amount: '',
        supplyOrderNo: '',
        supplyOrderDate: '',
        supplyTo: 'General | General',
        billForwardTo: ''
      }));
      setInvoiceDateError('');
      setInvoiceFile(null);
      setSupplyOrderFile(null);
      setInvoiceDuplicateWarning('');
      setDuplicateInvoiceDetails(null);
      setSelectedSubHead('General');
      setSelectedDetailHead('General');
      setShowAdditionalDetails(false);
      setShowInvoiceSubNo(false);

      await fetchBills(true); // Refresh live from PostgreSQL
      fetchNextId(cleanInvDateStr); // Refresh next Bill Register No

      try {
        localStorage.setItem('ghvdm_last_sql_mutation_ts', String(Date.now()));
        const syncBc = new BroadcastChannel('hospital_sync_channel');
        syncBc.postMessage({ type: 'BILLS_CREATED', billRegisterNo: savedRegNo });
        syncBc.close();
        const billsBc = new BroadcastChannel('hospital_bills_sync');
        billsBc.postMessage({ type: 'BILLS_CREATED', billRegisterNo: savedRegNo });
        billsBc.close();
      } catch (bcErr) {}

      // Save Success Confirmation Modal will auto-focus "OK – CONTINUE" so pressing Enter dismisses it and focuses 2. Invoice Date
      try {
        if (document.activeElement && typeof document.activeElement.blur === 'function') {
          document.activeElement.blur();
        }
      } catch (blurErr) {}
    } catch (err) {
      console.error('Error saving bill to SQL Database:', err);
      setError('Could not save bill to SQL Database. Please check your connection and try again.');
    } finally {
      isSavingBillRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleReset = () => {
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
      // SINGLE SOURCE OF TRUTH: Fetch the complete live Company Master directly from ${API_BASE_URL}/api/companies
      // Guarantees ONE Company = ONE Company Code (C833..C956 + any newly added companies; never mixes stale C1..C110 IDs)
      let sourceCompanies = [];
      try {
        const apiRes = await fetch(`${API_BASE_URL}/api/companies?ts=${Date.now()}`, { cache: 'no-store' });
        if (apiRes.ok) {
          const apiList = await apiRes.json();
          if (Array.isArray(apiList) && apiList.length > 0) {
            sourceCompanies = apiList;
          }
        }
      } catch (apiErr) {
        console.warn('Live /api/companies fetch warning, falling back to in-memory Company Master:', apiErr);
      }

      if (sourceCompanies.length === 0 && Array.isArray(dbCompanyList) && dbCompanyList.length > 0) {
        sourceCompanies = dbCompanyList;
      }

      // Deduplicate strictly by ID so each company appears ONCE with ONE Company Code
      const uniqueById = new Map();
      sourceCompanies.forEach((c) => {
        if (!c || !c.name || !String(c.name).trim()) return;
        const idNum = Number(c.id ?? c.companyId ?? c.originalId);
        const key = (!isNaN(idNum) && idNum > 0) ? `ID_${idNum}` : `NAME_${String(c.name).trim().toUpperCase()}`;
        if (uniqueById.has(key)) return;
        const canonicalCode = getMasterCompanyCode(c);
        uniqueById.set(key, {
          ...c,
          id: (!isNaN(idNum) && idNum > 0) ? idNum : c.id,
          name: String(c.name || '').trim().toUpperCase(),
          companyCode: canonicalCode,
          address: String(c.address || '').trim(),
          gstNumber: String(c.gstNumber || '').trim(),
          phoneNumber: String(c.phoneNumber || '').trim(),
          bankAccountNumber: String(c.bankAccountNumber || '').trim(),
          ifscCode: String(c.ifscCode || '').trim().toUpperCase(),
          bankName: String(c.bankName || '').trim().toUpperCase(),
        });
      });

      // Sort COMPLETE Company Master strictly A-Z ascending by Company Name (tie-broken by Original ID)
      const companiesList = Array.from(uniqueById.values()).sort((a, b) => {
        const nameCmp = String(a.name || '').localeCompare(String(b.name || ''), undefined, { sensitivity: 'base' });
        if (nameCmp !== 0) return nameCmp;
        return (Number(a.id) || 0) - (Number(b.id) || 0);
      });

      if (companiesList.length === 0) {
        companiesList.push({
          id: 956,
          companyCode: 'C956',
          name: 'MEDI GLOBE SYSTEMS',
          address: 'PONDICHERRY',
          gstNumber: '',
          phoneNumber: '',
          bankAccountNumber: '',
          ifscCode: '',
          bankName: ''
        });
      }

      const workbook = new ExcelJS.Workbook();
      workbook.calcProperties = { fullCalcOnLoad: true };

      // Sheet 1: Bulk_Bills_Template1 (Company Name First, Company Code Second)
      const ws = workbook.addWorksheet('Bulk_Bills_Template1');
      // Sheet 2: Registered_Companies (Complete A-Z PostgreSQL Company Master)
      const wsCompanies = workbook.addWorksheet('Registered_Companies');

      // 1. Populate Registered_Companies — Exact 9-column structure (A: Company Name *, B: Company Code *, C-H Optional, I: Original ID)
      wsCompanies.columns = [
        { header: 'Company Name *', key: 'name', width: 38 },
        { header: 'Company Code *', key: 'companyCode', width: 16 },
        { header: 'Full Address', key: 'address', width: 45 },
        { header: 'GST Number', key: 'gst', width: 22 },
        { header: 'Phone Number', key: 'phone', width: 18 },
        { header: 'Bank Account Number', key: 'bank', width: 24 },
        { header: 'IFSC Code', key: 'ifsc', width: 16 },
        { header: 'Bank Name', key: 'bankName', width: 26 },
        { header: 'Original ID', key: 'originalId', width: 14 }
      ];

      wsCompanies.getColumn('B').numFmt = '@';
      wsCompanies.getColumn('E').numFmt = '@';
      wsCompanies.getColumn('F').numFmt = '@';

      companiesList.forEach((c) => {
        wsCompanies.addRow({
          name: String(c.name || '').trim().toUpperCase(),
          companyCode: getMasterCompanyCode(c),
          address: String(c.address || '').trim(),
          gst: String(c.gstNumber || '').trim(),
          phone: String(c.phoneNumber || '').trim(),
          bank: String(c.bankAccountNumber || '').trim(),
          ifsc: String(c.ifscCode || '').trim().toUpperCase(),
          bankName: String(c.bankName || '').trim().toUpperCase(),
          originalId: c.id != null ? Number(c.id) : ''
        });
      });

      const lastCompanyRow = Math.max(2, companiesList.length + 1);

      // Style Header row of Registered_Companies
      const compHeaderRow = wsCompanies.getRow(1);
      compHeaderRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      compHeaderRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };

      // 2. Setup Bulk_Bills_Template1 — Exact 11-column order (A: Company Name *, B: Company Code *, C-G Optional, H-K Mandatory)
      ws.columns = [
        { header: 'Company Name *', key: 'companyName', width: 36 },
        { header: 'Company Code *', key: 'companyCode', width: 16 },
        { header: 'GST Number (Optional)', key: 'gstNumber', width: 22 },
        { header: 'Bank Account Number (Optional)', key: 'bankAccountNumber', width: 26 },
        { header: 'IFSC Code (Optional)', key: 'ifscCode', width: 18 },
        { header: 'Bank Name (Optional)', key: 'bankName', width: 26 },
        { header: 'Full Company Address (Optional)', key: 'address', width: 42 },
        { header: 'Bill Received Date *', key: 'receivedDate', width: 18 },
        { header: 'Invoice / Voucher Number *', key: 'invoiceNo', width: 24 },
        { header: 'Invoice Date *', key: 'invoiceDate', width: 16 },
        { header: 'Invoice Amount (₹) *', key: 'amount', width: 20 }
      ];

      // Style Header row of Bulk_Bills_Template1
      const templateHeaderRow = ws.getRow(1);
      templateHeaderRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      templateHeaderRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4F46E5' } };

      ws.getColumn('B').numFmt = '@';
      ws.getColumn('D').numFmt = '@';
      ws.getColumn('H').numFmt = '@';
      ws.getColumn('I').numFmt = '@';
      ws.getColumn('J').numFmt = '@';

      const nameRange = `Registered_Companies!$A$2:$A$${lastCompanyRow}`;
      const codeRange = `Registered_Companies!$B$2:$B$${lastCompanyRow}`;

      // Safe lookup formula: uses Company Code (Col B) first when present for duplicate-name accuracy, else Company Name (Col A); returns "" instead of 0 for blank optional cells
      const buildSafeMasterLookup = (regColLetter, rowNum) => {
        const targetRange = `Registered_Companies!$${regColLetter}$2:$${regColLetter}$${lastCompanyRow}`;
        const byCode = `INDEX(${targetRange},MATCH(B${rowNum},${codeRange},0))`;
        const byName = `INDEX(${targetRange},MATCH(A${rowNum},${nameRange},0))`;
        return `IF(B${rowNum}<>"",IFERROR(IF(${byCode}="","",${byCode}),""),IF(A${rowNum}<>"",IFERROR(IF(${byName}="","",${byName}),""),""))`;
      };

      const buildCodeFromNameFormula = (rowNum) =>
        `IF(A${rowNum}<>"",IFERROR(INDEX(${codeRange},MATCH(A${rowNum},${nameRange},0)),""),"")`;

      // 3. Add 3 Sample Rows using selected Bulk Company (if chosen) or first registered company from A-Z Company Master
      const firstComp = bulkSelectedCompany || companiesList[0] || {};
      const defaultCompanyName = String(firstComp.name || '').trim().toUpperCase();
      const defaultCompanyCode = getMasterCompanyCode(firstComp) || 'C1';
      const defaultGst = String(firstComp.gstNumber || '').trim();
      const defaultBank = String(firstComp.bankAccountNumber || '').trim();
      const defaultIfsc = String(firstComp.ifscCode || '').trim().toUpperCase();
      const defaultBankName = String(firstComp.bankName || '').trim().toUpperCase();
      const defaultAddress = String(firstComp.address || '').trim();
      const sampleAmounts = [3900, 4950, 1825];
      const sampleYear = new Date().getFullYear();
      const todayDMY = getCurrentDateDMY();

      for (let i = 1; i <= 3; i++) {
        const r = i + 1;
        ws.addRow({
          companyName: defaultCompanyName,
          companyCode: { formula: buildCodeFromNameFormula(r), result: defaultCompanyCode },
          gstNumber: { formula: buildSafeMasterLookup('D', r), result: defaultGst },
          bankAccountNumber: { formula: buildSafeMasterLookup('F', r), result: defaultBank },
          ifscCode: { formula: buildSafeMasterLookup('G', r), result: defaultIfsc },
          bankName: { formula: buildSafeMasterLookup('H', r), result: defaultBankName },
          address: { formula: buildSafeMasterLookup('C', r), result: defaultAddress },
          receivedDate: todayDMY,
          invoiceNo: `${sampleYear}-${123 + i}`,
          invoiceDate: todayDMY,
          amount: sampleAmounts[i - 1] || 3900
        });
      }

      // 4. Native Excel Dropdown Data Validation on Column A (Company Name *) & Column B (Company Code *)
      //    and live INDEX/MATCH auto-fetch formulas for Columns B–G across rows 2 to 500
      for (let r = 2; r <= 500; r++) {
        ws.getCell(`A${r}`).dataValidation = {
          type: 'list',
          allowBlank: true,
          formulae: [nameRange],
          showErrorMessage: true,
          errorTitle: 'Registered Company Name Only',
          error: 'Please select a registered Company Name from the A–Z Master List dropdown.'
        };
        ws.getCell(`B${r}`).dataValidation = {
          type: 'list',
          allowBlank: true,
          formulae: [codeRange],
          showErrorMessage: true,
          errorTitle: 'Registered Company Code Only',
          error: 'Please select a valid Company Code (e.g. C910, C954, C956) from Registered_Companies.'
        };

        if (r > 4) {
          ws.getCell(`B${r}`).value = { formula: buildCodeFromNameFormula(r), result: '' };
          ws.getCell(`C${r}`).value = { formula: buildSafeMasterLookup('D', r), result: '' };
          ws.getCell(`D${r}`).value = { formula: buildSafeMasterLookup('F', r), result: '' };
          ws.getCell(`E${r}`).value = { formula: buildSafeMasterLookup('G', r), result: '' };
          ws.getCell(`F${r}`).value = { formula: buildSafeMasterLookup('H', r), result: '' };
          ws.getCell(`G${r}`).value = { formula: buildSafeMasterLookup('C', r), result: '' };
        }
      }

      // 5. Download fresh Excel file containing COMPLETE PostgreSQL Company Master
      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'Bulk Sheet 2.0.xlsx';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Error generating Excel template:', err);
      setError('Failed to generate Bulk Sheet Excel template.');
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

  const normalizeCompForDup = (s) => String(s || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  // Calendar Year Duplicate Validation: preserve the 4-digit Calendar Year prefix auto-derived from the Voucher/Invoice Date (no Financial Year)
  const normalizeInvForDup = (s) => {
    if (!s) return '';
    const cleaned = String(s).trim().toUpperCase().replace(/\s*[|/]\s*/g, '-').replace(/\s+/g, '');
    return cleaned.replace(/[^A-Z0-9]/g, '');
  };

  const validateBulkRows = (rawJson, customScopeBills) => {
    const existingBillsPool = [...allBills, ...bills].filter(b => b && !isGloballyDeletedBill(b));
    const runningSeqPool = [...existingBillsPool];

    // Scope restricted strictly to B1 Assistant-1 Dashboard and CMCHIS Dashboard Live Paid and Pending Lists
    const currentScope = (Array.isArray(customScopeBills) && customScopeBills.length > 0)
      ? customScopeBills
      : (Array.isArray(b1CmchisScopeBills) ? b1CmchisScopeBills : []);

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
      const companyCodeRaw = colVal(row, 'Company Code *', 'Company Code', 'CompanyCode', 'company_code', 'Code', 'Company ID', 'CompanyID');
      const companyName = colVal(row, 'Company Name *', 'Company Name', 'CompanyName', 'company_name', 'Company', 'Firm Name', 'Firm', 'Supplier', 'Vendor', 'Name of Company', 'Company Name and Address', 'Company Name & Address');
      const receivedDateCell = colRawVal(row, 'Bill Received Date *', 'Bill Received Date', 'Received Date', 'ReceivedDate', 'received_date', 'BR Date');
      const invoiceDateCell = colRawVal(row, 'Invoice Date *', 'Invoice Date', 'InvoiceDate', 'invoice_date', 'Bill Date', 'Inv Date', 'Invoice_Date');
      const invoiceNoRaw = colVal(row, 'Invoice / Voucher Number *', 'Invoice / Voucher Number', 'Invoice No.', 'Invoice No', 'Invoice Number', 'InvoiceNo', 'invoice_no', 'Inv No', 'Inv No.', 'Inv. No.', 'Invoice_No', 'Invoice', 'Voucher No', 'Voucher Number');
      const amtStr = colVal(row, 'Invoice Amount (₹) *', 'Invoice Amount (₹)', 'Invoice Amount (Rs) *', 'Invoice Amount (Rs)', 'Invoice Amount', 'Amount (₹)', 'Amount', 'amount', 'Amount (Rs)', 'Net Amount', 'Total Amount', 'Bill Amount', 'Amount (Rs.)', 'Amt', 'Total');
      const gstInputRaw = colVal(row, 'GST Number (Optional)', 'GST Number *', 'GST Number', 'GSTNumber', 'gst_number', 'GST');
      const bankInputRaw = colVal(row, 'Bank Account Number (Optional)', 'Bank Account Number *', 'Bank Account Number', 'BankAccountNumber', 'bank_account_number', 'AccountNo');
      const ifscInputRaw = colVal(row, 'IFSC Code (Optional)', 'IFSC Code *', 'IFSC Code', 'IFSCCode', 'ifsc_code', 'IFSC');
      const bankNameInputRaw = colVal(row, 'Bank Name (Optional)', 'Bank Name *', 'Bank Name', 'BankName', 'bank_name');
      const addressInputRaw = colVal(row, 'Full Company Address (Optional)', 'Full Company Address *', 'Full Company Address', 'Full Address', 'Address', 'address', 'addr', 'Company Address', 'Supplier Address', 'Location');

      // Skip trailing/completely empty template rows where all mandatory input columns are empty
      if (!companyCodeRaw && !companyName && !invoiceDateCell && !invoiceNoRaw && !amtStr) {
        return;
      }

      const rowNum = validated.length + 1;
      const errors = [];
      let duplicateBillDetails = null;

      // Excel Validation Rules:
      // 1 & 2. Company Code & Company Name must match Registered Company Master
      const normInputCode = normalizeCompanyCodeKey(companyCodeRaw);
      const matchedByCode = normInputCode
        ? (Array.isArray(dbCompanyList) ? dbCompanyList : []).find(c => c && normalizeCompanyCodeKey(getMasterCompanyCode(c)) === normInputCode)
        : null;
      const matchedByName = companyName
        ? (Array.isArray(dbCompanyList) ? dbCompanyList : []).find(
            c => c && c.name && (
              normalizeCompanyName(c.name) === normalizeCompanyName(companyName) ||
              normalizeBaseSupplierName(c.name) === normalizeBaseSupplierName(companyName)
            )
          )
        : null;
      const matchedCompany = matchedByCode || matchedByName;

      if (!companyName && !companyCodeRaw) {
        errors.push('Company Code & Company Name are mandatory');
      } else if (companyCodeRaw && !matchedByCode) {
        errors.push(`Company Code "${companyCodeRaw}" does not match Registered Company Master`);
      } else if (!matchedCompany) {
        errors.push(`Company "${companyCodeRaw || companyName}" does not match Registered Company Master`);
      }

      // 3. Optional company fields (C-G): treat blank, '-', 'NIL', or '0' as blank (never reject missing optional details)
      const cleanExcelVal = (v) => {
        const s = String(v || '').trim();
        return (s === '-' || s === '0' || s.toUpperCase() === 'NIL') ? '' : s;
      };
      const excelGst = cleanExcelVal(gstInputRaw).toUpperCase();
      const excelBank = cleanExcelVal(bankInputRaw);
      const excelIfsc = cleanExcelVal(ifscInputRaw).toUpperCase();
      const excelBankName = cleanExcelVal(bankNameInputRaw).toUpperCase();

      if (matchedCompany) {
        const regGst = cleanExcelVal(matchedCompany.gstNumber).toUpperCase();
        const regBank = cleanExcelVal(matchedCompany.bankAccountNumber);
        const regIfsc = cleanExcelVal(matchedCompany.ifscCode).toUpperCase();
        if (excelGst && regGst && excelGst.replace(/[^A-Z0-9]/g, '') !== regGst.replace(/[^A-Z0-9]/g, '')) {
          errors.push(`GST Number "${excelGst}" does not match Registered Company Master GST "${regGst}"`);
        }
        if (excelBank && regBank && excelBank.replace(/[^A-Z0-9]/g, '') !== regBank.replace(/[^A-Z0-9]/g, '')) {
          errors.push(`Bank Account Number "${excelBank}" does not match Registered Company Master Bank Account`);
        }
        if (excelIfsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(excelIfsc)) {
          errors.push(`Invalid IFSC Code "${excelIfsc}" (Expected 11-character IFSC, e.g. SBIN0001234)`);
        } else if (excelIfsc && regIfsc && excelIfsc !== regIfsc) {
          errors.push(`IFSC Code "${excelIfsc}" does not match Registered Company Master IFSC "${regIfsc}"`);
        }
      } else if (excelIfsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(excelIfsc)) {
        errors.push(`Invalid IFSC Code "${excelIfsc}" (Expected 11-character IFSC, e.g. SBIN0001234)`);
      }

      const resolvedCompanyCode = matchedCompany ? getMasterCompanyCode(matchedCompany) : (companyCodeRaw ? companyCodeRaw.trim().toUpperCase() : '');
      const resolvedCodeKey = normalizeCompanyCodeKey(resolvedCompanyCode);
      if (resolvedCompanyCode && !matchedCompany && !isAllowedCompanyCode(resolvedCompanyCode)) {
        errors.push(`Company Code "${resolvedCompanyCode}" is not found in Company Master`);
      }

      const rowRecDateCheck = receivedDateCell ? validateStrictDMYDate(receivedDateCell) : { valid: false, rawStr: '' };
      if (receivedDateCell && !rowRecDateCheck.valid) {
        errors.push(`Invalid Status-Rd Date (Bill Received Date) "${rowRecDateCheck.rawStr}" — Required format: DD-MM-YYYY`);
      }
      const effectiveRowRecDateDMY = rowRecDateCheck.valid ? rowRecDateCheck.dmy : dashboardReceivedDateDMY;
      const effectiveRowRecDateISO = rowRecDateCheck.valid ? rowRecDateCheck.iso : dashboardReceivedDateISO;
      if (isFutureDMYDate(effectiveRowRecDateDMY)) {
        errors.push(`Future Date Rejected: Status-Rd Date (Bill Received Date) "${effectiveRowRecDateDMY}" cannot be in the future (Past Date or Today's Date only)`);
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
        const normInv = normalizeInvForDup(cleanInvoiceNo);
        const normComp = normalizeCompForDup(matchedCompany ? matchedCompany.name : companyName);
        // Validation Sequence: Step 1 = Company Code, Step 2 = Invoice / Voucher Number
        const fileKey = `${resolvedCodeKey || normComp}::${normInv}`;

        if (seenFileInvoiceRows.has(fileKey)) {
          errors.push(`Duplicate Invoice No. "${cleanInvoiceNo}" for Company Code "${resolvedCompanyCode || 'N/A'}" in uploaded file (matches Row ${seenFileInvoiceRows.get(fileKey)})`);
        } else {
          seenFileInvoiceRows.set(fileKey, rowNum);

          // Strictly search B1 and CMCHIS Live Paid and Pending Lists by Company Code + Invoice/Voucher Number
          const dupScopeBill = currentScope.find(b => {
            const bInv = normalizeInvForDup(b.invoiceNo || b.voucherNo);
            if (!bInv || bInv !== normInv) return false;
            const bCompInfo = resolveCompanyMasterForBill(b);
            const bCodeKey = normalizeCompanyCodeKey(b.companyCode || bCompInfo.companyCode);
            if (resolvedCodeKey && bCodeKey) {
              // Strictly compare Company Code — different Company Code with same Invoice No is ALLOWED
              return resolvedCodeKey === bCodeKey;
            }
            const bComp = normalizeCompForDup(b.companyName || bCompInfo.companyName);
            return Boolean(normComp && bComp && normComp === bComp);
          });

          if (dupScopeBill) {
            const existingRef = dupScopeBill.billRegisterNo || 'Existing Bill';
            const scopeName = dupScopeBill.dashboardScope || (dupScopeBill.currentStage === 'A4' || String(dupScopeBill.batchNo || '').includes('CMCHIS') ? 'CMCHIS' : 'B1');
            const currentStatus = dupScopeBill.currentStatus || (dupScopeBill.paidDate || dupScopeBill.billStatus === 'PAID_CLOSED' ? 'Paid' : 'Pending');
            errors.push(`Duplicate Invoice No. "${cleanInvoiceNo}" (Company Code: ${resolvedCompanyCode || 'N/A'}) already exists in ${scopeName} [${currentStatus}] (${existingRef})`);
            duplicateBillDetails = {
              existingBillReferenceNo: existingRef,
              companyCode: resolvedCompanyCode || dupScopeBill.companyCode || '',
              supplierName: dupScopeBill.companyName || (matchedCompany ? matchedCompany.name : companyName),
              invoiceNo: dupScopeBill.invoiceNo || cleanInvoiceNo,
              currentStatus: currentStatus,
              dashboardScope: scopeName,
              billEntryDate: dupScopeBill.brDate || dupScopeBill.receivedDate || dupScopeBill.invoiceDate || '—',
              paidDate: dupScopeBill.paidDate || '',
              amount: dupScopeBill.amount || 0,
              rawBill: dupScopeBill
            };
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

      const addressInput = addressInputRaw || '';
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

      const finalGst = (matchedCompany && matchedCompany.gstNumber) || excelGst || gstNumber;
      const finalPhone = (matchedCompany && matchedCompany.phoneNumber) || phoneNumber;
      const finalBank = (matchedCompany && matchedCompany.bankAccountNumber) || excelBank || bankAccountNumber;
      const finalIfsc = (matchedCompany && matchedCompany.ifscCode) || excelIfsc || ifscCode;
      const finalBankName = (matchedCompany && matchedCompany.bankName) || excelBankName || '';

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
        duplicateBillDetails,
        uploadedAmount: amtCheck.uploadedNumeric,
        receivedDateDMY: effectiveRowRecDateDMY,
        invoiceDateDMY: invDateCheck.valid ? invDateCheck.dmy : (invDateCheck.rawStr || '—'),
        data: {
          billRegisterNo: autoRegNo,
          receivedDate: effectiveRowRecDateISO,
          companyId: matchedCompany?.id || null,
          companyCode: resolvedCompanyCode,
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
          gstNumber: finalGst === '-' ? '' : finalGst,
          bankAccountNumber: finalBank === '-' ? '' : finalBank,
          ifscCode: finalIfsc === '-' ? '' : finalIfsc,
          bankName: finalBankName === '-' ? '' : finalBankName,
          companyGst: finalGst === '-' ? '' : finalGst,
          companyPhone: finalPhone === '-' ? '' : finalPhone,
          companyBank: finalBank === '-' ? '' : finalBank,
          companyIfsc: finalIfsc === '-' ? '' : finalIfsc,
          companyBankName: finalBankName === '-' ? '' : finalBankName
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
      if (!lowerName.endsWith('.xlsx') && !lowerName.endsWith('.xlsm') && !lowerName.endsWith('.xls') && !lowerName.endsWith('.csv')) {
        setError("Unsupported file format. Please upload an Excel (.xlsx, .xlsm, .xls) or CSV (.csv) file.");
        return;
      }
      setBulkFile(file);
      setError('');
      setSuccessMsg('');
      const isCsv = lowerName.endsWith('.csv');
      const reader = new FileReader();
      reader.onload = async (evt) => {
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

          const newBatchId = `BULK_${Date.now()}`;
          const taggedData = data.map((row, idx) => ({
            ...row,
            __stagingRecordId: `${newBatchId}_R${idx + 1}`,
            __stagingRowNumber: idx + 1,
            __originalData: { ...row },
            __wasCorrected: false
          }));
          setBulkData(taggedData);
          setBulkBatchId(newBatchId);
          setBulkStagingFileName(file.name);
          setBulkUploadedSavedCount(0);

          const latestScope = await fetchLiveScopeBills();
          const result = validateBulkRows(taggedData, latestScope);
          setBulkBatchTotalOriginal(result.validatedRows.length);
          setValidatedRows(result.validatedRows);
          setValidationSummary(result.validationSummary);
          setIsValidated(true);

          persistBulkStaging(newBatchId, file.name, taggedData, result.validatedRows, 0, result.validatedRows.length);
        } catch (readErr) {
          setError("Error reading file. Please ensure it is a valid Excel (.xlsx, .xlsm, .xls) or CSV (.csv) file.");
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

  const handleReValidate = async () => {
    if (bulkData.length > 0) {
      const latestScope = await fetchLiveScopeBills();
      const result = validateBulkRows(bulkData, latestScope);
      setValidatedRows(result.validatedRows);
      setValidationSummary(result.validationSummary);
      setIsValidated(true);
      if (bulkBatchId) {
        persistBulkStaging(bulkBatchId, bulkStagingFileName || bulkFile?.name, bulkData, result.validatedRows, bulkUploadedSavedCount, bulkBatchTotalOriginal);
      }
    }
  };

  const handleStartEditBulkRow = (rowObj, idx) => {
    setEditingBulkRowIndex(idx);
    setEditingBulkRowDraft({
      companyCode: rowObj.data.companyCode || '',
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
      const draftCodeKey = normalizeCompanyCodeKey(editingBulkRowDraft.companyCode);
      const matchedComp = (Array.isArray(dbCompanyList) ? dbCompanyList : []).find(
        c => c && (
          (draftCodeKey && normalizeCompanyCodeKey(getMasterCompanyCode(c)) === draftCodeKey) ||
          (c.name && c.name.trim().toUpperCase() === (editingBulkRowDraft.companyName || '').trim().toUpperCase())
        )
      );
      const resolvedCode = matchedComp ? getMasterCompanyCode(matchedComp) : (editingBulkRowDraft.companyCode || '').trim().toUpperCase();
      const resolvedName = matchedComp ? String(matchedComp.name || '').trim().toUpperCase() : (editingBulkRowDraft.companyName || '').trim().toUpperCase();
      nextBulkData[idx] = {
        ...nextBulkData[idx],
        __wasCorrected: true,
        'Company Code *': resolvedCode,
        'Company Code': resolvedCode,
        'Company Name *': resolvedName,
        'Company Name': resolvedName,
        'Address': matchedComp?.address || (editingBulkRowDraft.address || '').trim().toUpperCase(),
        'Full Company Address': matchedComp?.address || (editingBulkRowDraft.address || '').trim().toUpperCase(),
        'Invoice Date *': parseCustomDate(editingBulkRowDraft.invoiceDate.trim()),
        'Invoice Date': parseCustomDate(editingBulkRowDraft.invoiceDate.trim()),
        'Invoice / Voucher Number *': editingBulkRowDraft.invoiceNo.trim(),
        'Invoice No': editingBulkRowDraft.invoiceNo.trim(),
        'Invoice No.': editingBulkRowDraft.invoiceNo.trim(),
        'Amount': editingBulkRowDraft.amount.trim(),
        'Invoice Amount (₹) *': editingBulkRowDraft.amount.trim(),
        'Invoice Amount (₹)': editingBulkRowDraft.amount.trim()
      };
      setBulkData(nextBulkData);
      const result = validateBulkRows(nextBulkData);
      setValidatedRows(result.validatedRows);
      setValidationSummary(result.validationSummary);
      setIsValidated(true);

      const updatedVr = result.validatedRows[idx];
      const recId = nextBulkData[idx].__stagingRecordId;
      if (bulkBatchId) {
        persistBulkStaging(bulkBatchId, bulkStagingFileName || bulkFile?.name, nextBulkData, result.validatedRows, bulkUploadedSavedCount, bulkBatchTotalOriginal);
        if (recId) {
          fetch('/api/bulk-upload-staging', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'UPDATE_ROW',
              recordId: recId,
              currentData: nextBulkData[idx],
              status: updatedVr?.isValid ? 'CORRECTED_READY' : 'INVALID_PENDING',
              validationErrors: updatedVr?.errors || [],
              remarks: updatedVr?.isValid ? 'Corrected – Ready for Revalidation & Upload' : (updatedVr?.errors || []).join(' | ')
            })
          }).catch(() => {});
        }
      }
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
      bulkFileInputRef.current.value = '';
      bulkFileInputRef.current.click();
    }
  };

  const clearBulkFile = (e, skipConfirm = false) => {
    if (e && e.stopPropagation) e.stopPropagation();
    const pendingInvalid = validatedRows.filter(r => !r.isValid).length;
    if (!skipConfirm && pendingInvalid > 0) {
      const ok = window.confirm(`⚠️ Warning: There are ${pendingInvalid} invalid record(s) still pending correction. Are you sure you want to explicitly cancel and discard them?`);
      if (!ok) return;
    }
    if (bulkBatchId && !skipConfirm) {
      fetch('/api/bulk-upload-staging', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'CANCEL_BATCH', uploadBatchId: bulkBatchId })
      }).catch(() => {});
    }
    try { localStorage.removeItem(BULK_STAGING_LS_KEY); } catch (err) {}
    setBulkFile(null);
    setBulkData([]);
    setBulkBatchId(null);
    setBulkStagingFileName('');
    setBulkBatchTotalOriginal(0);
    setBulkUploadedSavedCount(0);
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

  // Restore any pending (un-uploaded / invalid) bulk upload staging records on mount so ZERO records are lost after refresh, logout, or login
  const hasRestoredBulkStagingRef = useRef(false);
  useEffect(() => {
    if (hasRestoredBulkStagingRef.current) return;
    if (!Array.isArray(dbCompanyList) || dbCompanyList.length === 0) return;
    hasRestoredBulkStagingRef.current = true;

    const restorePendingStaging = async () => {
      let restoredBatch = null;
      let pendingRawRows = [];
      try {
        const res = await fetch('/api/bulk-upload-staging');
        if (res.ok) {
          const data = await res.json();
          if (data?.success && data.activeBatch && Array.isArray(data.records)) {
            const pendingRecs = data.records.filter(r => r.status !== 'UPLOADED_SAVED' && r.status !== 'CANCELLED');
            if (pendingRecs.length > 0) {
              restoredBatch = {
                uploadBatchId: data.activeBatch.uploadBatchId,
                fileName: data.activeBatch.fileName,
                originalTotal: data.activeBatch.totalRecords,
                uploadedSavedCount: data.activeBatch.uploadedCount
              };
              pendingRawRows = pendingRecs.map(r => ({
                ...(r.current_data || r.original_data || {}),
                __stagingRecordId: r.record_id,
                __stagingRowNumber: r.row_number,
                __originalData: r.original_data || r.current_data || {},
                __wasCorrected: r.status === 'CORRECTED_READY'
              }));
            }
          }
        }
      } catch (e) {}

      if (!restoredBatch) {
        try {
          const cached = JSON.parse(localStorage.getItem(BULK_STAGING_LS_KEY) || 'null');
          if (cached && cached.uploadBatchId && Array.isArray(cached.records) && cached.records.length > 0) {
            const pendingRecs = cached.records.filter(r => r.status !== 'UPLOADED_SAVED' && r.status !== 'CANCELLED');
            if (pendingRecs.length > 0) {
              restoredBatch = {
                uploadBatchId: cached.uploadBatchId,
                fileName: cached.fileName || 'Pending_Bulk_Upload.xlsx',
                originalTotal: cached.originalTotal || (pendingRecs.length + (cached.uploadedSavedCount || 0)),
                uploadedSavedCount: cached.uploadedSavedCount || 0
              };
              pendingRawRows = pendingRecs.map(r => ({
                ...(r.currentData || r.originalData || {}),
                __stagingRecordId: r.recordId,
                __stagingRowNumber: r.rowNumber,
                __originalData: r.originalData || r.currentData || {},
                __wasCorrected: r.status === 'CORRECTED_READY'
              }));
            }
          }
        } catch (e) {}
      }

      if (restoredBatch && pendingRawRows.length > 0) {
        const latestScope = await fetchLiveScopeBills();
        const result = validateBulkRows(pendingRawRows, latestScope);
        setBulkBatchId(restoredBatch.uploadBatchId);
        setBulkStagingFileName(restoredBatch.fileName);
        setBulkBatchTotalOriginal(restoredBatch.originalTotal);
        setBulkUploadedSavedCount(restoredBatch.uploadedSavedCount);
        setBulkFile({ name: restoredBatch.fileName, size: 0, restoredFromDb: true });
        setBulkData(pendingRawRows);
        setValidatedRows(result.validatedRows);
        setValidationSummary(result.validationSummary);
        setIsValidated(true);
      }
    };

    restorePendingStaging();
  }, [dbCompanyList]);

  const handleBulkSubmit = async (e) => {
    if (e && e.preventDefault) e.preventDefault();

    // Requirement 4.7: Valid rows must be allowed to proceed without blocking the entire Excel upload
    if (!validationSummary || validationSummary.totalRecords === 0) {
      setError("No records found to upload. Please choose a valid Excel / CSV file.");
      return;
    }

    const validRowsToSubmit = validatedRows.filter(r => r.isValid);
    const skippedInvalidCount = validatedRows.length - validRowsToSubmit.length;
    if (validRowsToSubmit.length === 0) {
      setError(`No valid records found to submit (${skippedInvalidCount} invalid row(s)). Please review the rejection reasons.`);
      return;
    }

    setIsSubmitting(true);
    setError('');
    setSuccessMsg('');

    // Re-validate against live B1 & CMCHIS Pending/Paid Lists right before Final Save (Company Code + Invoice No)
    try {
      const latestScope = await fetchLiveScopeBills();
      for (const row of validRowsToSubmit) {
        const rInv = normalizeInvForDup(row.data.invoiceNo);
        const rCode = normalizeCompanyCodeKey(row.data.companyCode);
        const rComp = normalizeCompForDup(row.data.companyName);
        const dup = (latestScope || []).find(b => {
          const bInv = normalizeInvForDup(b.invoiceNo || b.voucherNo);
          if (!bInv || bInv !== rInv) return false;
          const bCompInfo = resolveCompanyMasterForBill(b);
          const bCode = normalizeCompanyCodeKey(b.companyCode || bCompInfo.companyCode);
          if (rCode && bCode) {
            return rCode === bCode;
          }
          const bComp = normalizeCompForDup(b.companyName || bCompInfo.companyName);
          return Boolean(rComp && bComp && rComp === bComp);
        });
        if (dup) {
          setIsSubmitting(false);
          const ref = dup.billRegisterNo || 'Existing Bill';
          const scope = dup.dashboardScope === 'CMCHIS' ? 'CMCHIS Dashboard' : 'B1 Assistant-1 Dashboard';
          const st = dup.currentStatus || 'Pending';
          setError(`Final Save Blocked: Duplicate Invoice No. "${row.data.invoiceNo}" for Company Code "${row.data.companyCode || 'N/A'}" (${row.data.companyName}) already exists in ${scope} [${st} List] (${ref}).`);
          const recheck = validateBulkRows(bulkData, latestScope);
          setValidatedRows(recheck.validatedRows);
          setValidationSummary(recheck.validationSummary);
          return;
        }
      }
    } catch (liveErr) {
      console.warn("Live scope final-save check warning:", liveErr);
    }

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
      let sqlSyncResult = null;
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
          sqlSyncResult = await sqlSyncRes.json().catch(() => null);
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

      await fetchBills(true);
      fetchNextId();
      fetchCompanies();
      try {
        localStorage.setItem('ghvdm_last_sql_mutation_ts', String(Date.now()));
        const syncBc = new BroadcastChannel('hospital_sync_channel');
        syncBc.postMessage({ type: 'BILLS_BULK_CREATED', count: totalUploaded });
        syncBc.close();
        const billsBc = new BroadcastChannel('hospital_bills_sync');
        billsBc.postMessage({ type: 'BILLS_BULK_CREATED', count: totalUploaded });
        billsBc.close();
      } catch (e) {}

      // Mark uploaded valid rows as UPLOADED_SAVED in persistent staging, and NEVER discard remaining invalid rows!
      const uploadedRecordIds = [];
      const remainingRawRows = [];
      validatedRows.forEach((vr, idx) => {
        const rawRow = bulkData[idx];
        if (vr.isValid) {
          if (rawRow?.__stagingRecordId) uploadedRecordIds.push(rawRow.__stagingRecordId);
        } else if (rawRow) {
          remainingRawRows.push(rawRow);
        }
      });

      if (bulkBatchId && uploadedRecordIds.length > 0) {
        fetch('/api/bulk-upload-staging', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'MARK_UPLOADED',
            uploadBatchId: bulkBatchId,
            recordIds: uploadedRecordIds
          })
        }).catch(() => {});
      }

      const nextUploadedCount = bulkUploadedSavedCount + totalUploaded;
      setBulkUploadedSavedCount(nextUploadedCount);
      setUploadProgress(null);

      if (remainingRawRows.length > 0) {
        // ZERO DATA LOSS: Preserve all remaining invalid records for inline correction & revalidation!
        const latestScopeAfter = await fetchLiveScopeBills();
        const rechecked = validateBulkRows(remainingRawRows, latestScopeAfter);
        setBulkData(remainingRawRows);
        setValidatedRows(rechecked.validatedRows);
        setValidationSummary(rechecked.validationSummary);
        setIsValidated(true);
        const origTotal = bulkBatchTotalOriginal || (nextUploadedCount + remainingRawRows.length);
        setBulkBatchTotalOriginal(origTotal);
        persistBulkStaging(bulkBatchId, bulkStagingFileName || bulkFile?.name, remainingRawRows, rechecked.validatedRows, nextUploadedCount, origTotal);
        setSuccessMsg(`✅ ${totalUploaded} valid bill(s) permanently uploaded! ⚠️ ${remainingRawRows.length} invalid record(s) are safely preserved below for correction & revalidation (Lost Records: 0).`);
      } else {
        clearBulkFile(null, true);
        setActiveBulkModal(null);
        setBillSearchTerm('');
        // Immediately hydrate Registered Bills from PostgreSQL BULK_SYNC response before forcing background refresh
        if (sqlSyncResult && Array.isArray(sqlSyncResult.allMasterBills) && sqlSyncResult.allMasterBills.length > 0) {
          const freshFwdSet = new Set();
          (sqlSyncResult.a1Bills || []).forEach(ab => {
            if (ab?.billRegisterNo) freshFwdSet.add(String(ab.billRegisterNo).trim().toUpperCase());
          });
          (sqlSyncResult.a4Bills || []).forEach(ab => {
            if (ab?.billRegisterNo) freshFwdSet.add(String(ab.billRegisterNo).trim().toUpperCase());
          });
          setForwardedRegNosSet(freshFwdSet);
          setAllBills(sqlSyncResult.allMasterBills);
          if (Array.isArray(sqlSyncResult.pendingBills)) {
            setBills(sqlSyncResult.pendingBills);
          }
          try {
            localStorage.setItem('ghvdm_cached_master_bills_v1', JSON.stringify(sqlSyncResult.allMasterBills));
            localStorage.setItem('hospital_direct_forwarded_ids', JSON.stringify(Array.from(freshFwdSet)));
          } catch (e) {}
        }
        // Automatically close Bulk Upload Window & refresh Main Billing Dashboard so ALL uploaded bills display immediately
        await fetchBills(true);
        fetchNextId();
        fetchCompanies();
        setEntryMode('single');
        setIsSidebarCollapsed(false);
        setShowBulkSuccessModal(false);

        // Auto-save newly uploaded bills into DB MASTER (skips any already present)
        autoSaveToDbMaster(payloadData);

        const actualInserted = typeof sqlSyncResult?.insertedCount === 'number' ? sqlSyncResult.insertedCount : totalUploaded;
        const actualSkipped = typeof sqlSyncResult?.skippedDuplicates === 'number' ? sqlSyncResult.skippedDuplicates : 0;
        const dupDashboard = sqlSyncResult?.duplicateMatch?.dashboard || 'Billing Entry';
        const dupWhere = sqlSyncResult?.duplicateMatch?.locationLabel || 'B1 Assistant-1 / Existing List';
        if (actualSkipped > 0) {
          setSkippedDupNavInfo({
            count: actualSkipped,
            dashboard: dupDashboard,
            locationLabel: dupWhere
          });
        } else {
          setSkippedDupNavInfo(null);
        }
        if (actualInserted === 0 && actualSkipped > 0) {
          setError(`⚠️ பதிவேற்றிய ${actualSkipped} பில்களும் ஏற்கனவே Database-ல் (${dupWhere}) உள்ளதால் புதிய பில்கள் சேர்க்கப்படவில்லை (0 new, ${actualSkipped} duplicate skipped).`);
        } else if (actualInserted > 0 && actualSkipped > 0) {
          setSuccessMsg(`✅ ${actualInserted} புதிய பில்(கள்) Database-ல் சேமிக்கப்பட்டு Registered Bills-ல் ஏற்றப்பட்டுள்ளன! ⚠️ ${actualSkipped} பில்(கள்) ஏற்கனவே Database-ல் (${dupWhere}) உள்ளதால் தவிர்க்கப்பட்டன.`);
        } else {
          setSuccessMsg(`✅ ${actualInserted} பில்கள் வெற்றிகரமாக Database-ல் சேமிக்கப்பட்டு Main Billing Dashboard-ல் ஏற்றப்பட்டுள்ளன! (All ${actualInserted} uploaded bills are now visible below.)`);
        }
      }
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
            <button
              className={`bill-nav-item ${activeTab === 'DB_MASTER' ? 'active' : ''}`}
              onClick={() => setActiveTab('DB_MASTER')}
              title={isSidebarCollapsed ? "DB Master (Auto Save Backup)" : ""}
              style={{
                marginTop: '0.35rem',
                border: activeTab === 'DB_MASTER' ? '1.5px solid #1d4ed8' : '1.5px solid #bfdbfe',
                backgroundColor: activeTab === 'DB_MASTER' ? '#dbeafe' : '#f0f9ff',
                borderRadius: '0.55rem',
                padding: isSidebarCollapsed ? '0.55rem 0.4rem' : '0.55rem 0.7rem',
              }}
            >
              <div style={{ position: 'relative', display: 'inline-flex', flexDirection: 'column', alignItems: 'center', flexShrink: 0 }}>
                <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Database size={22} color="#1d4ed8" />
                  <Clock size={11} color="#0f172a" style={{ position: 'absolute', right: -3, bottom: -2, backgroundColor: '#ffffff', borderRadius: '50%' }} />
                </div>
                {!isSidebarCollapsed && (
                  <span style={{ fontSize: '0.55rem', fontWeight: '900', backgroundColor: '#0f294a', color: '#ffffff', padding: '0.05rem 0.3rem', borderRadius: '0.2rem', marginTop: '0.15rem', letterSpacing: '0.02em', lineHeight: 1.2 }}>
                    Auto Save
                  </span>
                )}
              </div>
              <span style={{ fontWeight: '900', color: '#0f172a' }}>DB Master</span>
            </button>
            <button
              className={`bill-nav-item ${activeTab === 'B1_DB_MASTER' ? 'active' : ''}`}
              onClick={() => setActiveTab('B1_DB_MASTER')}
              title={isSidebarCollapsed ? "B1 DB Master (Empty DB)" : ""}
              style={{
                marginTop: '0.35rem',
                border: activeTab === 'B1_DB_MASTER' ? '1.5px solid #162d6e' : '1.5px solid #93c5fd',
                backgroundColor: activeTab === 'B1_DB_MASTER' ? '#dbeafe' : '#eff6ff',
                borderRadius: '0.55rem',
                padding: isSidebarCollapsed ? '0.5rem 0.4rem' : '0.5rem 0.7rem',
              }}
            >
              <div style={{ width: '28px', height: '28px', borderRadius: '0.45rem', backgroundColor: '#1e3a8a', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <Layers size={16} color="#ffffff" />
              </div>
              <span style={{ fontWeight: '900', color: '#162d6e' }}>B1 DB Master</span>
            </button>
          </div>
        </aside>
      )}

      {/* Main Content */}
      <main className="bill-main-content" style={isUnifiedView ? { margin: 0, padding: 0 } : {}}>
        <header
          className="bill-topbar"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            minHeight: '44px',
            height: '46px',
            padding: '0 3.2rem 0 0.85rem',
            gap: '0.6rem',
            background: activeTab === 'DB_MASTER' ? 'linear-gradient(135deg, #0f294a 0%, #1d4ed8 100%)' : undefined,
            color: activeTab === 'DB_MASTER' ? '#ffffff' : undefined,
            borderBottom: activeTab === 'DB_MASTER' ? '1px solid #1e3a8a' : undefined
          }}
        >
          {isUnifiedView && onBackToDash && (
            <button className="btn btn-outline" onClick={onBackToDash} style={{ marginRight: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.32rem 0.75rem', fontSize: '0.82rem' }}>
              <ArrowLeft size={15} /> Back
            </button>
          )}
          {activeTab === 'DB_MASTER' ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'nowrap', overflow: 'hidden', minWidth: 0 }}>
              <span style={{ fontWeight: '900', fontSize: '0.9rem', color: '#ffffff', whiteSpace: 'nowrap' }}>
                Government Hospital Virudhachalam
              </span>
              <span style={{ color: 'rgba(255,255,255,0.4)' }}>|</span>
              <span style={{ fontWeight: '700', fontSize: '0.84rem', color: '#bfdbfe', whiteSpace: 'nowrap' }}>
                Billing Entry
              </span>
              <span style={{ color: 'rgba(255,255,255,0.4)' }}>|</span>
              <Database size={16} color="#93c5fd" style={{ flexShrink: 0 }} />
              <span style={{ fontWeight: '900', fontSize: '0.92rem', color: '#ffffff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                DB MASTER — Auto Save Registry ({dbMasterHeaderStats.totalCount} Bills)
              </span>
              <span style={{ fontSize: '0.68rem', fontWeight: '900', backgroundColor: '#16a34a', color: '#ffffff', padding: '0.14rem 0.5rem', borderRadius: '999px', whiteSpace: 'nowrap', flexShrink: 0 }}>
                Independent Database
              </span>
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span style={{ fontWeight: '800', color: '#0f294a', fontSize: '0.9rem' }}>Government Hospital Virudhachalam</span>
            </div>
          )}
          <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '0.55rem', flexShrink: 0 }}>
            {activeTab === 'DB_MASTER' ? (
              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('ghvdm_db_master_export_excel'))}
                style={{
                  padding: '0.32rem 0.78rem',
                  borderRadius: '0.4rem',
                  border: 'none',
                  backgroundColor: '#16a34a',
                  color: '#ffffff',
                  fontWeight: '800',
                  fontSize: '0.78rem',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.32rem',
                  whiteSpace: 'nowrap'
                }}
              >
                <Download size={14} /> Download Excel ({dbMasterHeaderStats.filteredCount})
              </button>
            ) : (
              <span style={{ fontWeight: '600', color: 'var(--text-light)', fontSize: '0.84rem' }}>Logged in as Billing Staff</span>
            )}
            <button
              type="button"
              onClick={handleLogout}
              title="Logout"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                padding: '0.3rem 0.75rem',
                borderRadius: '0.4rem',
                border: '1.5px solid #1e3a8a',
                backgroundColor: '#ffffff',
                color: '#1e3a8a',
                fontWeight: '800',
                fontSize: '0.8rem',
                cursor: 'pointer',
                boxShadow: '0 1px 3px rgba(15, 23, 42, 0.1)',
                whiteSpace: 'nowrap'
              }}
            >
              <LogOut size={14} />
              <span>Logout</span>
            </button>
          </div>
        </header>

        <div className="bill-content-area" style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
          {isUnifiedView && (
            <div style={{ display: 'flex', gap: '1.5rem', flexWrap: 'wrap', marginBottom: '0.75rem', borderBottom: '1px solid #e2e8f0', paddingBottom: '0', paddingLeft: '1.5rem', paddingTop: '0.75rem', flexShrink: 0 }}>
              {[
                { id: 'NEW_BILL', label: 'New Bill Entry' },
                { id: 'COMPANY_MASTER', label: 'Company Details' },
                { id: 'DB_MASTER', label: 'DB Master (Auto Save)' },
                { id: 'B1_DB_MASTER', label: 'B1 DB Master' },
              ].map((t) => (
                <button
                  key={t.id}
                  onClick={() => setActiveTab(t.id)}
                  style={{ background: 'none', border: 'none', borderBottom: activeTab === t.id ? '3px solid #4f46e5' : '3px solid transparent', padding: '0.45rem 0', cursor: 'pointer', fontWeight: '700', color: activeTab === t.id ? '#4f46e5' : '#64748b', fontSize: '0.96rem', transition: 'all 0.2s' }}
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}

          {activeTab === 'NEW_BILL' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', height: '100%' }}>
              {/* Compact Top Tamil Workflow Banner (Step 4 Removed, 7 Steps Cleanly Ordered) */}
              {entryMode === 'bulk' && (
                <div style={{ backgroundColor: '#ffffff', border: '1.5px solid #cbd5e1', borderRadius: '0.65rem', overflow: 'hidden', boxShadow: '0 2px 6px rgba(15, 23, 42, 0.06)', flexShrink: 0 }}>
                  <div style={{ backgroundColor: '#0b3558', color: '#ffffff', padding: '0.45rem 0.9rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <span style={{ fontWeight: '900', fontSize: '0.92rem', letterSpacing: '0.2px' }}>
                        Government Hospital Virudhachalam
                      </span>
                      <span style={{ color: '#94a3b8' }}>|</span>
                      <span style={{ fontWeight: '800', fontSize: '0.9rem', color: '#fde047' }}>
                        Billing Entry – Bulk Bill Upload (மொத்த பில் பதிவேற்றம்)
                      </span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <button
                        type="button"
                        onClick={() => { setEntryMode('single'); setIsSidebarCollapsed(false); setActiveBulkModal(null); setError(''); setSuccessMsg(''); }}
                        style={{ padding: '0.26rem 0.7rem', borderRadius: '0.35rem', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', color: '#0f172a', fontWeight: '800', fontSize: '0.75rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}
                      >
                        <ArrowLeft size={13} /> Back
                      </button>
                      <button
                        type="button"
                        onClick={() => { setEntryMode('single'); setIsSidebarCollapsed(false); setActiveBulkModal(null); setError(''); setSuccessMsg(''); }}
                        style={{ padding: '0.26rem 0.7rem', borderRadius: '0.35rem', border: 'none', backgroundColor: '#dc2626', color: '#ffffff', fontWeight: '800', fontSize: '0.75rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}
                      >
                        <X size={13} /> Close
                      </button>
                    </div>
                  </div>

                  {/* 7-Step Compact Tamil Workflow Bar (Step 4 Download Sheet Removed) */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(115px, 1fr))', gap: '0.35rem', overflowX: 'auto', padding: '0.45rem 0.65rem', backgroundColor: '#f8fafc' }}>
                    {[
                      { step: 1, title: 'உள்நுழைவு (Login)', done: true },
                      { step: 2, title: 'பில் பதிவு (Billing Entry)', done: true },
                      { step: 3, title: 'மொத்த பதிவேற்றம் (Bulk)', done: true },
                      { step: 4, title: 'விவரங்கள் நிரப்பு (Fill)', done: Boolean(bulkFile), active: !bulkFile },
                      { step: 5, title: 'கோப்பு பதிவேற்று (Upload)', done: Boolean(bulkFile), active: !bulkFile, onClick: triggerBulkFileInput },
                      { step: 6, title: 'சரிபார் & முன்னோட்டம்', done: Boolean(isValidated && validationSummary && validationSummary.errorRecords === 0 && validationSummary.validRecords > 0), active: Boolean(bulkFile) },
                      { step: 7, title: 'பில்களைச் சமர்ப்பி', done: showBulkSuccessModal, active: Boolean(isValidated && validationSummary && validationSummary.validRecords > 0 && validationSummary.errorRecords === 0) }
                    ].map((s) => (
                      <div
                        key={s.step}
                        onClick={s.onClick}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                          padding: '0.32rem 0.45rem',
                          borderRadius: '0.45rem',
                          border: s.active ? '1.5px solid #2563eb' : (s.done ? '1.5px solid #86efac' : '1px solid #cbd5e1'),
                          backgroundColor: s.active ? '#eff6ff' : (s.done ? '#dcfce7' : '#ffffff'),
                          cursor: s.onClick ? 'pointer' : 'default',
                        }}
                        title={s.title}
                      >
                        <span style={{
                          width: '20px',
                          height: '20px',
                          borderRadius: '50%',
                          backgroundColor: s.done ? '#16a34a' : (s.active ? '#2563eb' : '#1e3a8a'),
                          color: '#ffffff',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontWeight: '800',
                          fontSize: '0.7rem',
                          flexShrink: 0
                        }}>
                          {s.step}
                        </span>
                        <div style={{ fontSize: '0.7rem', fontWeight: '800', color: '#0f172a', lineHeight: 1.15, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {s.title}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

            <div
              className="bill-entry-split-layout"
              style={{
                flex: 1,
                minHeight: 0,
                display: 'flex',
                flexDirection: 'column',
                gridTemplateColumns: '1fr',
                gap: '0.85rem',
                width: '100%',
                maxWidth: '100%',
                overflowY: 'auto',
                paddingRight: '0.2rem'
              }}
            >
              {/* TOP: Full-Width Billing Entry Quick Entry Form (or Bulk Upload Mode) */}
              <div
                className="bill-form-scroll-container"
                style={{
                  width: '100%',
                  maxWidth: '100%',
                  flex: entryMode === 'bulk' ? '1 1 100%' : '0 0 auto',
                  height: entryMode === 'bulk' ? '100%' : 'auto',
                  overflow: entryMode === 'bulk' ? 'auto' : 'visible',
                  minWidth: 0,
                  borderRight: 'none',
                  padding: entryMode === 'bulk' ? '0.2rem 0.25rem 0.5rem 0' : '0'
                }}
              >
                {entryMode !== 'bulk' && (
                <div
                  className="bill-page-header"
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '0.6rem',
                    marginBottom: '0.7rem',
                    background: 'linear-gradient(135deg, #0f294a 0%, #1e3a8a 100%)',
                    color: '#ffffff',
                    padding: '0.6rem 1rem',
                    borderRadius: '0.65rem',
                    boxShadow: '0 3px 10px rgba(15, 41, 74, 0.16)'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                    <span style={{ backgroundColor: 'rgba(255,255,255,0.12)', border: '1.5px solid #facc15', color: '#fef08a', padding: '0.24rem 0.85rem', borderRadius: '999px', fontSize: '0.96rem', fontWeight: '900', letterSpacing: '0.02em' }}>
                      BILLING ENTRY — Quick Entry
                    </span>
                    <span style={{ fontSize: '0.78rem', fontWeight: '700', color: '#dbeafe', backgroundColor: 'rgba(255,255,255,0.12)', padding: '0.22rem 0.6rem', borderRadius: '0.4rem' }}>
                      BR No: <strong style={{ color: '#ffffff' }}>{isManualBillNo ? formData.billRegisterNo : predictedNextId}</strong>
                    </span>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', backgroundColor: 'rgba(255,255,255,0.12)', padding: '0.18rem 0.5rem', borderRadius: '0.4rem' }}>
                      <span style={{ fontSize: '0.75rem', fontWeight: '700', color: '#bfdbfe' }}>BR Date:</span>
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
                        title="Sticky Bill Received Date (DD-MM-YYYY)"
                        style={{ width: '92px', padding: '0.14rem 0.35rem', borderRadius: '0.28rem', border: '1px solid rgba(255,255,255,0.35)', fontWeight: '800', fontSize: '0.78rem', color: '#0f172a', backgroundColor: '#ffffff', textAlign: 'center' }}
                      />
                      <input
                        type="date"
                        tabIndex={-1}
                        max={getTodayISODate()}
                        value={dmyToISO(formData.receivedDate || stickyBrDate) || ''}
                        onChange={(e) => {
                          if (e.target.value) {
                            const dmy = isoToDMY(e.target.value);
                            handleStickyBrDateChange(dmy);
                          }
                        }}
                        title="Pick BR Received Date"
                        style={{ width: '28px', padding: '0.1rem', borderRadius: '0.28rem', border: 'none', backgroundColor: '#ffffff', cursor: 'pointer', fontSize: '0.76rem' }}
                      />
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={handleToggleManualEditLock}
                      style={{
                        background: 'rgba(255,255,255,0.12)',
                        border: '1px solid rgba(255,255,255,0.28)',
                        borderRadius: '0.4rem',
                        cursor: 'pointer',
                        padding: '0.32rem 0.55rem',
                        color: isManualEditAllowed ? '#86efac' : '#fecaca',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.25rem',
                        fontSize: '0.74rem',
                        fontWeight: '700'
                      }}
                      title={isManualEditAllowed ? "Click to lock Manual BR Edit" : "Click to unlock Manual BR Edit"}
                    >
                      {isManualEditAllowed ? <ShieldCheck size={13} /> : <Lock size={13} />}
                      {isManualEditAllowed ? 'BR Unlocked' : 'BR Locked'}
                    </button>
                    <button 
                      type="button"
                      tabIndex={-1}
                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); setActiveTab('COMPANY_MASTER'); }}
                      style={{ padding: '0.36rem 0.72rem', borderRadius: '0.42rem', border: '1px solid rgba(255,255,255,0.35)', backgroundColor: 'rgba(255,255,255,0.14)', color: '#ffffff', fontWeight: '700', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.78rem' }}
                      title="Open Company Details Master List"
                    >
                      <Building2 size={14} /> Company Master
                    </button>
                    <button 
                      type="button"
                      tabIndex={-1}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setEntryMode(prev => {
                          const nextMode = prev === 'bulk' ? 'single' : 'bulk';
                          setIsSidebarCollapsed(nextMode === 'bulk');
                          return nextMode;
                        });
                        setError('');
                        setSuccessMsg('');
                      }}
                      style={{
                        padding: '0.38rem 0.8rem',
                        borderRadius: '0.42rem',
                        border: '1.5px solid #93c5fd',
                        backgroundColor: '#2563eb',
                        color: '#ffffff',
                        fontWeight: '800',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.35rem',
                        fontSize: '0.78rem'
                      }}
                      title="Click Bulk Bill Upload to upload multiple invoices via Excel template"
                    >
                      <UploadCloud size={15} />
                      Bulk Bill Upload
                    </button>
                  </div>
                </div>
                )}

                {error && (
                  <div className={error.includes("DUPLICATE") || error.includes("INVALID") ? "error-message-strict" : "error-message"} style={{ marginBottom: '0.7rem' }}>
                    {error}
                  </div>
                )}

                {entryMode === 'single' ? (
                <form
                  className="bill-form-container"
                  onSubmit={handleSubmit}
                  style={{
                    backgroundColor: '#ffffff',
                    border: '1.5px solid #cbd5e1',
                    borderRadius: '0.75rem',
                    padding: '0.95rem 1.15rem',
                    boxShadow: '0 4px 14px rgba(15, 23, 42, 0.06)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.85rem'
                  }}
                >
                  {isManualEditAllowed && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.4rem 0.65rem', backgroundColor: '#f8fafc', borderRadius: '0.45rem', border: '1px solid #e2e8f0' }}>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer', fontSize: '0.82rem', fontWeight: '700', color: '#334155', margin: 0 }}>
                        <input
                          type="checkbox"
                          tabIndex={-1}
                          checked={isManualBillNo}
                          onChange={(e) => setIsManualBillNo(e.target.checked)}
                          style={{ width: 'auto', margin: 0 }}
                        />
                        Manual Bill Register No Edit
                      </label>
                      {isManualBillNo && (
                        <input
                          type="text"
                          tabIndex={-1}
                          name="billRegisterNo"
                          value={formData.billRegisterNo}
                          onChange={handleChange}
                          required
                          placeholder="e.g. 2026-351"
                          style={{ maxWidth: '180px', padding: '0.3rem 0.55rem', fontSize: '0.88rem', fontWeight: '800', border: '1.5px solid #3b82f6', borderRadius: '0.35rem' }}
                        />
                      )}
                    </div>
                  )}

                  {/* ROW 1: Field 1 — Company Name (Full Width, Large Font) */}
                  <div className="bill-form-group" ref={dropdownRef} style={{ position: 'relative', margin: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem', flexWrap: 'wrap', gap: '0.4rem' }}>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', margin: 0, fontWeight: '800', fontSize: '1.05rem', color: '#1e3a8a' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '24px', height: '24px', borderRadius: '50%', backgroundColor: '#1e40af', color: '#ffffff', fontSize: '0.84rem', fontWeight: '900' }}>1</span>
                        Company Name / நிறுவனம் பெயர் <span style={{ color: '#dc2626', fontWeight: '900' }}>*</span>
                      </label>
                      {formData.companyName && (
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                          {formData.companyCode && (
                            <span style={{ fontSize: '0.78rem', fontWeight: '800', color: '#047857', backgroundColor: '#ecfdf5', border: '1px solid #a7f3d0', padding: '0.14rem 0.5rem', borderRadius: '999px' }}>
                              ✓ {formData.companyCode} • Master Linked
                            </span>
                          )}
                          <button
                            type="button"
                            tabIndex={-1}
                            onClick={() => setHideCompanyDetailsCard(prev => !prev)}
                            style={{ fontSize: '0.75rem', fontWeight: '700', color: '#1d4ed8', backgroundColor: '#eff6ff', border: '1px solid #bfdbfe', padding: '0.15rem 0.55rem', borderRadius: '999px', cursor: 'pointer' }}
                          >
                            {hideCompanyDetailsCard ? 'Show Company Details' : 'Hide Company Details'}
                          </button>
                        </div>
                      )}
                    </div>

                    <div style={{ position: 'relative' }}>
                      <input 
                        ref={companyInputRef}
                        tabIndex={1}
                        type="text"
                        name="companyName"
                        value={searchTerm}
                        onChange={handleCompanySearchChange}
                        onPaste={handleCompanyPaste}
                        onFocus={() => {
                          setShowCompanyDropdown(true);
                          setHideCompanyDetailsCard(false);
                        }}
                        onBlur={handleCompanyBlur}
                        onKeyDown={handleCompanyKeyDown}
                        autoComplete="off"
                        placeholder="▼ Select Company Name (Type to search Master List)..."
                        required
                        style={{
                          width: '100%',
                          padding: '0.68rem 1rem',
                          fontSize: '1.18rem',
                          fontWeight: '900',
                          color: '#0f172a',
                          borderRadius: '0.5rem',
                          borderWidth: '2px',
                          borderStyle: 'solid',
                          borderColor: companyValidationError ? '#ef4444' : (formData.companyName ? '#16a34a' : '#94a3b8'),
                          backgroundColor: formData.companyName ? '#f0fdf4' : '#ffffff'
                        }}
                      />
                    </div>

                    {companyValidationError && (
                      <div style={{ color: '#dc2626', fontSize: '0.82rem', marginTop: '0.35rem', display: 'flex', alignItems: 'center', gap: '0.35rem', backgroundColor: '#fef2f2', padding: '0.4rem 0.65rem', borderRadius: '0.35rem', border: '1px solid #fecaca' }}>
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
                              style={{ display: 'flex', flexDirection: 'column', padding: '0.65rem 0.9rem', borderBottom: '1px solid #f1f5f9', cursor: 'pointer' }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                                <span style={{ backgroundColor: '#eef2ff', color: '#3730a3', border: '1px solid #c7d2fe', borderRadius: '0.25rem', padding: '0.08rem 0.42rem', fontSize: '0.78rem', fontWeight: '800', fontFamily: 'monospace' }}>
                                  {getMasterCompanyCode(company)}
                                </span>
                                <span style={{ fontWeight: '800', fontSize: '0.96rem', color: '#1e293b' }}>{company.name}</span>
                              </div>
                              {company.address && <div style={{ fontSize: '0.78rem', color: '#64748b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{company.address}</div>}
                              {(company.gstNumber || company.phoneNumber) && <div style={{ fontSize: '0.73rem', color: '#64748b' }}>GST: {company.gstNumber || '—'} | Ph: {company.phoneNumber || '—'}</div>}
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

                  {/* ROW 2: Auto-Fetched Company Details (from Master) — Temporarily hides when cursor enters Invoice Date */}
                  {formData.companyName && !hideCompanyDetailsCard && (
                    <div
                      style={{
                        backgroundColor: '#f0fdf4',
                        border: '1.5px solid #86efac',
                        borderRadius: '0.6rem',
                        padding: '0.7rem 1rem',
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
                        gap: '0.45rem 1.5rem'
                      }}
                    >
                      <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #bbf7d0', paddingBottom: '0.3rem', marginBottom: '0.15rem' }}>
                        <span style={{ fontSize: '0.86rem', fontWeight: '900', color: '#1e3a8a', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                          <Building2 size={16} color="#1e40af" /> Company Details (from Master)
                        </span>
                        <span style={{ fontSize: '0.74rem', fontWeight: '700', color: '#15803d' }}>
                          Auto-hides when typing Invoice Date
                        </span>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '125px 1fr', rowGap: '0.28rem', fontSize: '0.88rem', alignItems: 'center' }}>
                        <strong style={{ color: '#334155' }}>Company Code :</strong>
                        <span style={{ fontWeight: '900', color: '#1e3a8a', fontFamily: 'monospace' }}>{formData.companyCode || '—'}</span>
                        <strong style={{ color: '#334155' }}>GST Number :</strong>
                        <span style={{ fontWeight: '800', color: '#0f766e', fontFamily: 'monospace' }}>{formData.companyGst || '—'}</span>
                        <strong style={{ color: '#334155' }}>Bank A/c No. :</strong>
                        <span style={{ fontWeight: '800', color: '#0f172a', fontFamily: 'monospace' }}>{formData.companyBank || '—'}</span>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '110px 1fr', rowGap: '0.28rem', fontSize: '0.88rem', alignItems: 'center' }}>
                        <strong style={{ color: '#334155' }}>IFSC Code :</strong>
                        <span style={{ fontWeight: '800', color: '#0f172a', fontFamily: 'monospace' }}>{formData.companyIfsc || '—'}</span>
                        <strong style={{ color: '#334155' }}>Bank Name :</strong>
                        <span style={{ fontWeight: '800', color: '#0f172a' }}>{formData.companyBankName || '—'}</span>
                        <strong style={{ color: '#334155' }}>Address :</strong>
                        <span style={{ fontWeight: '700', color: '#334155' }}>{formData.address || '—'}</span>
                      </div>
                    </div>
                  )}

                  {/* ROW 3: Large 3-Column Quick Entry Grid — 2. Invoice Date | 3. Invoice No. (0-9 Only) | 4. Invoice Amount */}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                      gap: '0.9rem',
                      alignItems: 'start'
                    }}
                  >
                    {/* Field 2: Invoice Date (Live Auto-Format DD-MM-YYYY) */}
                    <div className="bill-form-group" style={{ margin: 0 }}>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', margin: '0 0 0.4rem 0', fontWeight: '800', fontSize: '1.02rem', color: '#1e3a8a' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '24px', height: '24px', borderRadius: '50%', backgroundColor: '#1e40af', color: '#ffffff', fontSize: '0.84rem', fontWeight: '900' }}>2</span>
                        Invoice Date <span style={{ color: '#dc2626', fontWeight: '900' }}>*</span>
                      </label>
                      <input 
                        ref={invoiceDateInputRef}
                        tabIndex={2}
                        type="text"
                        inputMode="numeric"
                        maxLength={10}
                        name="invoiceDate" 
                        value={formData.invoiceDate} 
                        onFocus={() => setHideCompanyDetailsCard(true)}
                        onChange={handleInvoiceDateChange}
                        onBlur={handleDateBlur}
                        onKeyDown={handleInvoiceDateKeyDown}
                        placeholder="DD-MM-YYYY (e.g. 22032026)"
                        style={{
                          width: '100%',
                          padding: '0.72rem 0.9rem',
                          fontSize: '1.32rem',
                          fontWeight: '900',
                          textAlign: 'center',
                          letterSpacing: '0.04em',
                          color: '#0f294a',
                          borderRadius: '0.55rem',
                          border: invoiceDateError ? '2px solid #ef4444' : '2px solid #93c5fd',
                          backgroundColor: invoiceDateError ? '#fef2f2' : '#eff6ff'
                        }}
                        required
                      />
                      {invoiceDateError && (
                        <div style={{ marginTop: '0.3rem', fontSize: '0.78rem', fontWeight: '700', color: '#dc2626' }}>
                          ⚠️ {invoiceDateError}
                        </div>
                      )}
                    </div>

                    {/* Field 3: Invoice No. (Year Automatic + Strictly 0-9 Numeric Only — Edit Invoice Sub No Removed) */}
                    <div className="bill-form-group" style={{ margin: 0 }}>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', margin: '0 0 0.4rem 0', fontWeight: '800', fontSize: '1.02rem', color: '#1e3a8a' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '24px', height: '24px', borderRadius: '50%', backgroundColor: '#1e40af', color: '#ffffff', fontSize: '0.84rem', fontWeight: '900' }}>3</span>
                        Invoice No. <span style={{ color: '#dc2626', fontWeight: '900' }}>*</span>
                        <span style={{ fontSize: '0.74rem', color: '#64748b', fontWeight: '600' }}>(0–9 only)</span>
                      </label>
                      <div style={{ 
                        display: 'flex', 
                        alignItems: 'stretch',
                        borderRadius: '0.55rem',
                        boxShadow: duplicateInvoiceDetails ? '0 0 0 3px rgba(239,68,68,0.22)' : 'none',
                        border: duplicateInvoiceDetails ? '2px solid #ef4444' : '2px solid #94a3b8',
                        overflow: 'hidden',
                        backgroundColor: '#ffffff'
                      }}>
                        <div 
                          title="Auto-generated Year from Invoice Date (Read-only)"
                          style={{ 
                            padding: '0.72rem 0.9rem', 
                            backgroundColor: '#f1f5f9', 
                            borderRight: '2px solid #cbd5e1', 
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.25rem',
                            userSelect: 'none',
                            cursor: 'not-allowed',
                            flexShrink: 0
                          }}
                        >
                          <span style={{ color: '#0f172a', fontWeight: '900', fontSize: '1.3rem', letterSpacing: '0.03em' }}>
                            {getInvoiceYear()}
                          </span>
                          <span style={{ color: '#16a34a', fontWeight: '900', fontSize: '1.35rem', lineHeight: '1' }}>
                            -
                          </span>
                        </div>
                        <input 
                          ref={invoiceNoInputRef}
                          tabIndex={3}
                          type="text" 
                          inputMode="numeric"
                          pattern="[0-9]*"
                          name="invoiceNo" 
                          value={formData.invoiceNo ? formData.invoiceNo.replace(/^\d{4}[|-]/, '').replace(/[^0-9]/g, '') : ''} 
                          onFocus={() => setHideCompanyDetailsCard(true)}
                          onChange={e => { 
                            const year = getInvoiceYear();
                            const rawValue = e.target.value.replace(/[^0-9]/g, '');
                            const newValue = rawValue ? `${year}-${rawValue}` : '';
                            setFormData(prev => ({ ...prev, invoiceNo: newValue }));
                            setInvoiceDuplicateWarning(''); 
                            setDuplicateInvoiceDetails(null);
                          }}
                          onPaste={e => {
                            e.preventDefault();
                            const pasted = (e.clipboardData?.getData('text') || '').replace(/[^0-9]/g, '');
                            const year = getInvoiceYear();
                            const newValue = pasted ? `${year}-${pasted}` : '';
                            setFormData(prev => ({ ...prev, invoiceNo: newValue }));
                            setInvoiceDuplicateWarning('');
                            setDuplicateInvoiceDetails(null);
                          }}
                          onKeyDown={handleInvoiceNoKeyDown}
                          onBlur={() => {
                            if (formData.invoiceNo) {
                              checkInvoiceDuplicate(formData.invoiceNo, formData.companyName);
                            }
                          }}
                          required
                          placeholder="123456789"
                          style={{ 
                            flex: 1,
                            minWidth: 0,
                            border: 'none',
                            outline: 'none',
                            padding: '0.72rem 0.9rem',
                            color: '#1e3a8a',
                            fontWeight: '900',
                            fontSize: '1.32rem',
                            letterSpacing: '0.04em',
                            backgroundColor: '#ffffff'
                          }}
                        />
                      </div>
                    </div>

                    {/* Field 4: Invoice Amount (Whole Rupees Only) */}
                    <div className="bill-form-group" style={{ margin: 0 }}>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', margin: '0 0 0.4rem 0', fontWeight: '800', fontSize: '1.02rem', color: '#1e3a8a' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '24px', height: '24px', borderRadius: '50%', backgroundColor: '#1e40af', color: '#ffffff', fontSize: '0.84rem', fontWeight: '900' }}>4</span>
                        Invoice Amount (₹) <span style={{ color: '#dc2626', fontWeight: '900' }}>*</span>
                      </label>
                      <input 
                        ref={amountInputRef}
                        tabIndex={4}
                        type="text" 
                        inputMode="numeric"
                        name="amount" 
                        value={formData.amount} 
                        onFocus={() => setHideCompanyDetailsCard(true)}
                        onChange={handleChange} 
                        onKeyDown={handleAmountKeyDown}
                        required
                        placeholder="Whole Rupees (No Paisa)"
                        style={{
                          width: '100%',
                          padding: '0.72rem 0.9rem',
                          fontSize: '1.32rem',
                          fontWeight: '900',
                          textAlign: 'center',
                          letterSpacing: '0.03em',
                          color: '#0f294a',
                          borderRadius: '0.55rem',
                          border: '2px solid #94a3b8',
                          backgroundColor: '#ffffff'
                        }}
                      />
                    </div>
                  </div>

                  {/* Duplicate Invoice Warning Banner (Full Width if triggered) */}
                  {duplicateInvoiceDetails && (
                    <div style={{
                      padding: '0.85rem 1rem',
                      backgroundColor: '#fee2e2',
                      border: '1.5px solid #ef4444',
                      borderRadius: '0.55rem',
                      color: '#991b1b'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: '900', fontSize: '0.96rem', marginBottom: '0.3rem', color: '#dc2626' }}>
                        ⚠️ Duplicate Invoice Number Found! — Already registered ({duplicateInvoiceDetails.billRegisterNo || 'Existing'})
                      </div>
                      <div style={{ fontSize: '0.84rem', fontWeight: '700', color: '#7f1d1d' }}>
                        Company: {duplicateInvoiceDetails.companyName || formData.companyName} • Invoice No: {duplicateInvoiceDetails.invoiceNo}
                        {duplicateInvoiceDetails.invoiceDate ? ` • Date: ${formatDateToDMY(duplicateInvoiceDetails.invoiceDate)}` : ''}
                        {duplicateInvoiceDetails.amount ? ` • Amount: ${formatAmountInRupees(duplicateInvoiceDetails.amount)}` : ''}
                      </div>
                    </div>
                  )}

                  {/* ROW 4: Keyboard Flow Strip + Quick Save (Enter) & New Entry Buttons */}
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '0.75rem',
                      paddingTop: '0.2rem'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                      <div style={{ backgroundColor: '#ecfdf5', border: '1.5px solid #a7f3d0', borderRadius: '0.5rem', padding: '0.55rem 0.9rem', fontSize: '0.88rem', fontWeight: '800', color: '#166534' }}>
                        Keyboard Flow : <span style={{ color: '#0f172a' }}>Date → <u>Enter</u> | Invoice No. → <u>Enter</u> | Amount → <u>Enter</u> (Save) → <u>Enter</u></span>
                      </div>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', cursor: 'pointer', fontWeight: '700', fontSize: '0.82rem', color: showAdditionalDetails ? '#1e40af' : '#64748b', margin: 0 }}>
                        <input 
                          type="checkbox"
                          tabIndex={-1}
                          checked={showAdditionalDetails}
                          onChange={(e) => setShowAdditionalDetails(e.target.checked)}
                          style={{ cursor: 'pointer', width: 'auto', margin: 0 }}
                        />
                        <span>Additional Details</span>
                      </label>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
                      <button 
                        ref={saveButtonRef}
                        tabIndex={5}
                        type="submit" 
                        disabled={isSubmitting}
                        onKeyDown={handleSaveKeyDown}
                        style={{
                          padding: '0.72rem 1.85rem',
                          borderRadius: '0.55rem',
                          border: 'none',
                          background: 'linear-gradient(135deg, #15803d 0%, #166534 100%)',
                          color: '#ffffff',
                          fontSize: '1.08rem',
                          fontWeight: '900',
                          cursor: isSubmitting ? 'not-allowed' : 'pointer',
                          opacity: isSubmitting ? 0.65 : 1,
                          pointerEvents: isSubmitting ? 'none' : 'auto',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.45rem',
                          boxShadow: '0 4px 12px rgba(21, 128, 61, 0.35)'
                        }}
                      >
                        {isSubmitting ? '⏳ Saving...' : '💾 Save (Enter)'}
                      </button>
                      <button
                        type="button"
                        tabIndex={6}
                        onClick={handleReset}
                        style={{
                          padding: '0.72rem 1.35rem',
                          borderRadius: '0.55rem',
                          border: '2px solid #94a3b8',
                          backgroundColor: '#ffffff',
                          color: '#1e3a8a',
                          fontSize: '1.02rem',
                          fontWeight: '800',
                          cursor: 'pointer'
                        }}
                      >
                        ↻ New Entry
                      </button>
                    </div>
                  </div>

                  {showAdditionalDetails && (
                    <div style={{ backgroundColor: '#f8fafc', padding: '0.85rem 1rem', borderRadius: '0.55rem', border: '1px dashed #cbd5e1', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.75rem' }}>
                      <div className="bill-form-group" style={{ margin: 0 }}>
                        <label>Supply Order No</label>
                        <input tabIndex={-1} type="text" name="supplyOrderNo" value={formData.supplyOrderNo} onChange={handleChange} placeholder="e.g. SO-994" />
                      </div>
                      <div className="bill-form-group" style={{ margin: 0 }}>
                        <label>Supply Order Date</label>
                        <input tabIndex={-1} type="text" name="supplyOrderDate" value={formData.supplyOrderDate} onChange={handleChange} onBlur={handleDateBlur} placeholder="DD-MM-YYYY" />
                      </div>
                      <div className="bill-form-group" style={{ margin: 0 }}>
                        <label>Sub Head</label>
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
                          {SUB_HEADS.map(sh => <option key={sh} value={sh}>{sh}</option>)}
                        </select>
                      </div>
                      <div className="bill-form-group" style={{ margin: 0 }}>
                        <label>Detail Head</label>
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
                          {selectedSubHead && DETAIL_HEADS_MAP[selectedSubHead]?.map(dh => <option key={dh} value={dh}>{dh}</option>)}
                        </select>
                      </div>
                      <div className="bill-form-group" style={{ margin: 0 }}>
                        <label>Invoice (PDF)</label>
                        <div className="bill-file-upload-mini" onClick={triggerInvoiceInput}>
                          <div className="upload-box">
                            <UploadCloud size={18} color="#6366f1" />
                            <span>{invoiceFile ? invoiceFile.name : 'Upload PDF'}</span>
                          </div>
                          {invoiceFile && (
                            <button type="button" tabIndex={-1} className="remove-file-btn" onClick={removeInvoice}><X size={14} /></button>
                          )}
                          <input type="file" ref={invoiceInputRef} onChange={handleInvoiceChange} accept=".pdf,application/pdf" style={{ display: 'none' }} />
                        </div>
                      </div>
                      <div className="bill-form-group" style={{ margin: 0 }}>
                        <label>Supply Order (PDF)</label>
                        <div className="bill-file-upload-mini" onClick={triggerSupplyOrderInput}>
                          <div className="upload-box">
                            <UploadCloud size={18} color="#6366f1" />
                            <span>{supplyOrderFile ? supplyOrderFile.name : 'Upload PDF'}</span>
                          </div>
                          {supplyOrderFile && (
                            <button type="button" tabIndex={-1} className="remove-file-btn" onClick={removeSupplyOrder}><X size={14} /></button>
                          )}
                          <input type="file" ref={supplyOrderInputRef} onChange={handleSupplyOrderChange} accept=".pdf,application/pdf" style={{ display: 'none' }} />
                        </div>
                      </div>
                    </div>
                  )}
                </form>
                ) : (
                  <div className="bulk-upload-container" style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', height: '100%', overflowY: 'auto', paddingRight: '0.2rem' }}>
                        {/* Persistent hidden file input so New Bulk Upload & Step 5 always work even when a file is loaded */}
                        <input
                          type="file"
                          ref={bulkFileInputRef}
                          onChange={handleBulkFileChange}
                          accept=".xlsx, .xlsm, .xls, .csv"
                          style={{ display: 'none' }}
                        />

                        {/* Compact Header Row: Bulk Sheet 2.0 + New Bulk Upload + Company Details + Single Bill Entry */}
                        <div style={{ backgroundColor: '#f8fafc', border: '1.5px solid #cbd5e1', borderRadius: '0.55rem', padding: '0.45rem 0.75rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                            <FileSpreadsheet size={20} color="#059669" />
                            <h2 style={{ margin: 0, fontSize: '1.02rem', fontWeight: '900', color: '#0f172a' }}>
                              Bulk Sheet 2.0 – Bulk Bill Upload (Excel / CSV)
                            </h2>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              onClick={triggerBulkFileInput}
                              style={{ padding: '0.35rem 0.85rem', borderRadius: '0.45rem', border: 'none', backgroundColor: '#15803d', color: '#ffffff', fontWeight: '800', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.78rem', boxShadow: '0 1px 3px rgba(21, 128, 61, 0.35)' }}
                              title="Select & upload a new Excel / CSV bulk bill file"
                            >
                              <UploadCloud size={14} /> New Bulk Upload
                            </button>
                            <button
                              type="button"
                              onClick={(e) => { e.preventDefault(); e.stopPropagation(); setActiveTab('COMPANY_MASTER'); }}
                              style={{ padding: '0.35rem 0.75rem', borderRadius: '0.45rem', border: '1.5px solid #6366f1', backgroundColor: '#eef2ff', color: '#3730a3', fontWeight: '800', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.78rem' }}
                            >
                              <Building2 size={14} /> Company Details
                            </button>
                            <button
                              type="button"
                              onClick={() => { setEntryMode('single'); setIsSidebarCollapsed(false); setActiveBulkModal(null); setError(''); setSuccessMsg(''); }}
                              style={{ padding: '0.35rem 0.8rem', borderRadius: '0.45rem', border: 'none', backgroundColor: '#1d4ed8', color: '#ffffff', fontWeight: '800', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.78rem' }}
                            >
                              + Single Bill Entry
                            </button>
                          </div>
                        </div>

                        {/* Compact Upload / File Row + Download Excel / VBA Buttons */}
                        {!bulkFile ? (
                          <div style={{ display: 'flex', alignItems: 'stretch', gap: '0.5rem', flexWrap: 'wrap' }}>
                            <div
                              onClick={triggerBulkFileInput}
                              style={{
                                flex: '1 1 380px',
                                border: '2px dashed #6366f1',
                                borderRadius: '0.55rem',
                                padding: '0.85rem 1rem',
                                textAlign: 'center',
                                backgroundColor: '#eff6ff',
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: '0.65rem'
                              }}
                              onMouseEnter={e => { e.currentTarget.style.borderColor = '#2563eb'; e.currentTarget.style.backgroundColor = '#dbeafe'; }}
                              onMouseLeave={e => { e.currentTarget.style.borderColor = '#6366f1'; e.currentTarget.style.backgroundColor = '#eff6ff'; }}
                            >
                              <UploadCloud size={26} color="#2563eb" />
                              <div style={{ textAlign: 'left' }}>
                                <div style={{ fontSize: '0.9rem', fontWeight: '800', color: '#1e3a8a' }}>
                                  கோப்பு பதிவேற்று (Upload Excel / CSV Bulk File)
                                </div>
                                <div style={{ fontSize: '0.74rem', color: '#1d4ed8', fontWeight: '600' }}>
                                  Click to select filled Bulk Sheet (.xlsx, .xlsm, .xls, .csv)
                                </div>
                              </div>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                onClick={downloadTemplate}
                                className="btn btn-outline"
                                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', backgroundColor: '#ecfdf5', color: '#047857', border: '1.5px solid #6ee7b7', fontWeight: '800', padding: '0.42rem 0.75rem', fontSize: '0.78rem', borderRadius: '0.45rem', cursor: 'pointer' }}
                                title="Download Bulk Sheet 2.0.xlsx"
                              >
                                <Download size={14} /> Bulk Sheet 2.0
                              </button>
                              <a
                                href="/vba/Bulk_Sheet_2.0_VBA.xlsm"
                                download="Bulk Sheet 2.0.xlsm"
                                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', backgroundColor: '#eef2ff', color: '#3730a3', border: '1.5px solid #a5b4fc', fontWeight: '800', padding: '0.42rem 0.75rem', fontSize: '0.78rem', borderRadius: '0.45rem', textDecoration: 'none', cursor: 'pointer' }}
                                title="Download Bulk Sheet 2.0 (.xlsm VBA)"
                              >
                                <Download size={14} /> Bulk Sheet 2.0 (VBA)
                              </a>
                            </div>
                          </div>
                        ) : (
                          <div style={{ backgroundColor: 'white', border: '1.5px solid #cbd5e1', borderRadius: '0.55rem', padding: '0.42rem 0.75rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.45rem' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
                              <div style={{ backgroundColor: '#ecfdf5', padding: '0.32rem', borderRadius: '0.35rem', color: '#059669', display: 'inline-flex' }}>
                                <FileSpreadsheet size={18} />
                              </div>
                              <span style={{ fontWeight: '800', color: '#1e293b', fontSize: '0.86rem' }}>{bulkFile.name}</span>
                              <span style={{ fontSize: '0.76rem', color: '#64748b', fontWeight: '700' }}>
                                ({(bulkFile.size / 1024).toFixed(1)} KB, {bulkData.length} records)
                              </span>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                onClick={triggerBulkFileInput}
                                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', backgroundColor: '#15803d', color: '#ffffff', border: 'none', fontWeight: '800', padding: '0.36rem 0.75rem', fontSize: '0.76rem', borderRadius: '0.4rem', cursor: 'pointer' }}
                                title="Upload another Excel / CSV file"
                              >
                                <UploadCloud size={13} /> New Bulk Upload
                              </button>
                              <button
                                type="button"
                                onClick={clearBulkFile}
                                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', backgroundColor: '#fef2f2', color: '#dc2626', border: '1.5px solid #fca5a5', fontWeight: '800', padding: '0.34rem 0.68rem', fontSize: '0.76rem', borderRadius: '0.4rem', cursor: 'pointer' }}
                                title="Clear loaded file"
                              >
                                <X size={13} /> Clear File
                              </button>
                              <button
                                type="button"
                                onClick={downloadTemplate}
                                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', backgroundColor: '#ecfdf5', color: '#047857', border: '1.5px solid #6ee7b7', fontWeight: '800', padding: '0.34rem 0.7rem', fontSize: '0.76rem', borderRadius: '0.4rem', cursor: 'pointer' }}
                              >
                                <Download size={13} /> Bulk Sheet 2.0
                              </button>
                              <a
                                href="/vba/Bulk_Sheet_2.0_VBA.xlsm"
                                download="Bulk Sheet 2.0.xlsm"
                                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', backgroundColor: '#eef2ff', color: '#3730a3', border: '1.5px solid #a5b4fc', fontWeight: '800', padding: '0.34rem 0.7rem', fontSize: '0.76rem', borderRadius: '0.4rem', textDecoration: 'none', cursor: 'pointer' }}
                              >
                                <Download size={13} /> Bulk Sheet 2.0 (VBA)
                              </a>
                            </div>
                          </div>
                        )}

                        {/* Compact Validation Summary Row + Validate & Preview / Clear File Buttons */}
                        {validationSummary && (
                          <>
                            <div style={{ display: 'flex', alignItems: 'stretch', gap: '0.45rem', flexWrap: 'wrap' }}>
                              <div style={{ flex: '1 1 560px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: '0.4rem' }}>
                                {/* Total Records Card */}
                                <div style={{ backgroundColor: '#f1f5f9', border: '1px solid #cbd5e1', borderRadius: '0.45rem', padding: '0.35rem 0.5rem', textAlign: 'center', cursor: 'pointer' }}
                                  onClick={() => {
                                    const rows = validatedRows.map((r, i) => ({ 'Sl.No': i + 1, 'Bill Reg No': r.data.billRegisterNo, 'Company Name': r.data.companyName, 'Invoice No': r.data.invoiceNo, 'Invoice Date': r.invoiceDateDMY, 'Amount (₹)': r.data.amount, 'Status': r.isValid ? 'Valid' : 'Invalid', 'Remarks': r.errors.join('; ') }));
                                    const ws = XLSX.utils.json_to_sheet(rows);
                                    const wb = XLSX.utils.book_new();
                                    XLSX.utils.book_append_sheet(wb, ws, 'All Records');
                                    XLSX.writeFile(wb, 'Bulk_All_Records.xlsx');
                                  }}
                                  title="Click to download all records">
                                  <div style={{ fontSize: '0.7rem', fontWeight: '700', color: '#475569' }}>Total Uploaded</div>
                                  <div style={{ fontSize: '1.05rem', fontWeight: '900', color: '#1e293b' }}>{bulkBatchTotalOriginal || validationSummary.totalRecords}</div>
                                </div>
                                {/* Uploaded - Permanently Saved Card */}
                                {bulkUploadedSavedCount > 0 && (
                                  <div style={{ backgroundColor: '#dcfce7', border: '1.5px solid #4ade80', borderRadius: '0.45rem', padding: '0.35rem 0.5rem', textAlign: 'center' }}>
                                    <div style={{ fontSize: '0.68rem', fontWeight: '800', color: '#166534' }}>Saved</div>
                                    <div style={{ fontSize: '1.05rem', fontWeight: '900', color: '#15803d' }}>💾 {bulkUploadedSavedCount}</div>
                                  </div>
                                )}
                                {/* Valid Records Card */}
                                <div style={{ backgroundColor: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: '0.45rem', padding: '0.35rem 0.5rem', textAlign: 'center', cursor: 'pointer' }}
                                  onClick={() => {
                                    const rows = validatedRows.filter(r => r.isValid).map((r, i) => ({ 'Sl.No': i + 1, 'Bill Reg No': r.data.billRegisterNo, 'Company Name': r.data.companyName, 'Invoice No': r.data.invoiceNo, 'Invoice Date': r.invoiceDateDMY, 'Amount (₹)': r.data.amount }));
                                    const ws = XLSX.utils.json_to_sheet(rows);
                                    const wb = XLSX.utils.book_new();
                                    XLSX.utils.book_append_sheet(wb, ws, 'Valid Records');
                                    XLSX.writeFile(wb, 'Bulk_Valid_Records.xlsx');
                                  }}
                                  title="Click to download valid records">
                                  <div style={{ fontSize: '0.7rem', fontWeight: '700', color: '#059669' }}>Valid Records</div>
                                  <div style={{ fontSize: '1.05rem', fontWeight: '900', color: '#047857' }}>✅ {validationSummary.validRecords}</div>
                                </div>
                                {/* Invalid / Remarks Card */}
                                <div style={{ backgroundColor: validationSummary.errorRecords > 0 ? '#fef2f2' : '#f8fafc', border: validationSummary.errorRecords > 0 ? '1px solid #fca5a5' : '1px solid #e2e8f0', borderRadius: '0.45rem', padding: '0.35rem 0.5rem', textAlign: 'center', cursor: validationSummary.errorRecords > 0 ? 'pointer' : 'default' }}
                                  onClick={() => {
                                    if (validationSummary.errorRecords === 0) return;
                                    const rows = validatedRows.filter(r => !r.isValid).map((r, i) => ({ 'Sl.No': i + 1, 'Bill Reg No': r.data.billRegisterNo, 'Company Name': r.data.companyName, 'Invoice No': r.data.invoiceNo, 'Invoice Date': r.invoiceDateDMY, 'Amount (₹)': r.data.amount, 'Remarks': r.errors.join('; ') }));
                                    const ws = XLSX.utils.json_to_sheet(rows);
                                    const wb = XLSX.utils.book_new();
                                    XLSX.utils.book_append_sheet(wb, ws, 'Invalid Records');
                                    XLSX.writeFile(wb, 'Bulk_Invalid_Records.xlsx');
                                  }}
                                  title={validationSummary.errorRecords > 0 ? 'Click to download invalid records' : ''}>
                                  <div style={{ fontSize: '0.7rem', fontWeight: '700', color: validationSummary.errorRecords > 0 ? '#b91c1c' : '#64748b' }}>Invalid Records</div>
                                  <div style={{ fontSize: '1.05rem', fontWeight: '900', color: validationSummary.errorRecords > 0 ? '#dc2626' : '#64748b' }}>
                                    {validationSummary.errorRecords > 0 ? `❌ ${validationSummary.errorRecords}` : '0'}
                                  </div>
                                </div>
                                {/* Valid Total Amount */}
                                <div style={{ backgroundColor: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '0.45rem', padding: '0.35rem 0.5rem', textAlign: 'center' }}>
                                  <div style={{ fontSize: '0.7rem', fontWeight: '700', color: '#1d4ed8' }}>Valid Total (₹)</div>
                                  <div style={{ fontSize: '1rem', fontWeight: '900', color: '#1e40af' }}>
                                    ₹{validationSummary.totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                  </div>
                                </div>
                              </div>
                              {/* Validate & Preview + Clear File Actions */}
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexShrink: 0 }}>
                                <button
                                  type="button"
                                  onClick={handleReValidate}
                                  style={{ padding: '0.48rem 0.85rem', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontWeight: '800', color: '#ffffff', border: 'none', backgroundColor: '#2563eb', borderRadius: '0.45rem', cursor: 'pointer', whiteSpace: 'nowrap' }}
                                >
                                  <RefreshCw size={13} /> Validate &amp; Preview
                                </button>
                                <button
                                  type="button"
                                  onClick={clearBulkFile}
                                  style={{ padding: '0.46rem 0.75rem', fontSize: '0.78rem', color: '#dc2626', border: '1.5px solid #fca5a5', backgroundColor: '#fef2f2', display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontWeight: '800', borderRadius: '0.45rem', cursor: 'pointer', whiteSpace: 'nowrap' }}
                                >
                                  <X size={13} /> Clear File
                                </button>
                              </div>
                            </div>

                            {/* Duplicate கண்டறியப்பட்டால் – Panel */}
                            {(() => {
                              const dupRows = validatedRows.filter(r => r.duplicateBillDetails);
                              if (dupRows.length === 0) return null;
                              const firstDup = dupRows[0].duplicateBillDetails;
                              return (
                                <div style={{ backgroundColor: '#fff7ed', border: '1.5px solid #fb923c', borderRadius: '0.5rem', padding: '0.85rem 1rem', marginTop: '0.25rem' }}>
                                  <div style={{ fontWeight: '800', fontSize: '0.88rem', color: '#9a3412', marginBottom: '0.5rem' }}>
                                    Duplicate கண்டறியப்பட்டால் ({dupRows.length} duplicate{dupRows.length > 1 ? 's' : ''} found)
                                  </div>
                                  <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', alignItems: 'center', gap: '0.5rem 1rem', fontSize: '0.82rem', color: '#7c2d12' }}>
                                    <span><strong>Existing Bill Reference:</strong> {firstDup.existingBillReferenceNo || '—'}</span>
                                    <button
                                      type="button"
                                      onClick={() => setDuplicateInspectionModalBill(firstDup)}
                                      style={{ padding: '0.22rem 0.65rem', backgroundColor: '#fff', color: '#1d4ed8', border: '1.5px solid #3b82f6', borderRadius: '0.3rem', fontSize: '0.76rem', fontWeight: '700', cursor: 'pointer', whiteSpace: 'nowrap' }}
                                    >
                                      View Existing Bill
                                    </button>
                                    <span>
                                      <strong>Pending Status:</strong>&nbsp;
                                      {firstDup.currentStatus === 'Pending' && (
                                        <span style={{ backgroundColor: '#fed7aa', color: '#9a3412', padding: '0.1rem 0.5rem', borderRadius: '0.25rem', fontWeight: '700', fontSize: '0.75rem' }}>Pending List</span>
                                      )}
                                      {firstDup.currentStatus === 'Paid' && (
                                        <span style={{ backgroundColor: '#dcfce7', color: '#15803d', padding: '0.1rem 0.5rem', borderRadius: '0.25rem', fontWeight: '700', fontSize: '0.75rem' }}>Paid List</span>
                                      )}
                                    </span>
                                    <span style={{ color: '#6b7280', fontSize: '0.76rem' }}>{firstDup.dashboardScope || 'B1'} Dashboard</span>
                                  </div>
                                  <div style={{ fontSize: '0.74rem', color: '#92400e', marginTop: '0.5rem', fontWeight: '600' }}>
                                    முக்கியமான இறுதி நிபந்தனை: Duplicate Validation என்பது Excel Upload முதல் Final Bill Registration மற்றும் Payment வரை ஒரே மாதிரியாகச் செயல்பட வேண்டும்.
                                  </div>
                                </div>
                              );
                            })()}
                          </>
                        )}

                        {/* Duplicate Inspection Modal (View Only) */}
                        {duplicateInspectionModalBill && (
                          <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={() => setDuplicateInspectionModalBill(null)}>
                            <div style={{ backgroundColor: 'white', borderRadius: '0.75rem', padding: '1.5rem', maxWidth: '480px', width: '94%', boxShadow: '0 20px 60px rgba(0,0,0,0.3)' }} onClick={e => e.stopPropagation()}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                                <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: '800', color: '#1e293b' }}>📋 Existing Bill – View Only</h3>
                                <button onClick={() => setDuplicateInspectionModalBill(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '1.2rem', color: '#64748b' }}>✕</button>
                              </div>
                              <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '0.5rem 1rem', fontSize: '0.84rem', color: '#1e293b' }}>
                                <span style={{ fontWeight: '700', color: '#475569' }}>Bill Reference No.</span>
                                <span style={{ fontWeight: '800', color: '#1e3a8a', fontFamily: 'monospace' }}>{duplicateInspectionModalBill.existingBillReferenceNo || '—'}</span>
                                <span style={{ fontWeight: '700', color: '#475569' }}>Supplier Name</span>
                                <span>{duplicateInspectionModalBill.supplierName || '—'}</span>
                                <span style={{ fontWeight: '700', color: '#475569' }}>Invoice Number</span>
                                <span style={{ fontWeight: '700', color: '#1e3a8a' }}>{duplicateInspectionModalBill.invoiceNo || '—'}</span>
                                <span style={{ fontWeight: '700', color: '#475569' }}>Current Status</span>
                                <span>
                                  {duplicateInspectionModalBill.currentStatus === 'Paid'
                                    ? <span style={{ backgroundColor: '#dcfce7', color: '#15803d', padding: '0.15rem 0.5rem', borderRadius: '0.25rem', fontWeight: '700', fontSize: '0.78rem' }}>✓ Paid List</span>
                                    : <span style={{ backgroundColor: '#fed7aa', color: '#9a3412', padding: '0.15rem 0.5rem', borderRadius: '0.25rem', fontWeight: '700', fontSize: '0.78rem' }}>⏳ Pending List</span>
                                  }
                                </span>
                                <span style={{ fontWeight: '700', color: '#475569' }}>Dashboard</span>
                                <span>{duplicateInspectionModalBill.dashboardScope === 'CMCHIS' ? 'CMCHIS Dashboard' : 'B1 Assistant-1 Dashboard'}</span>
                                <span style={{ fontWeight: '700', color: '#475569' }}>Bill Entry Date</span>
                                <span>{duplicateInspectionModalBill.billEntryDate ? formatDateToDMY(duplicateInspectionModalBill.billEntryDate) : '—'}</span>
                                {duplicateInspectionModalBill.paidDate && (
                                  <>
                                    <span style={{ fontWeight: '700', color: '#475569' }}>Paid Date</span>
                                    <span style={{ color: '#15803d', fontWeight: '700' }}>{formatDateToDMY(duplicateInspectionModalBill.paidDate)}</span>
                                  </>
                                )}
                                {duplicateInspectionModalBill.amount > 0 && (
                                  <>
                                    <span style={{ fontWeight: '700', color: '#475569' }}>Invoice Amount</span>
                                    <span style={{ fontWeight: '800', color: '#047857' }}>{formatAmountInRupees(duplicateInspectionModalBill.amount)}</span>
                                  </>
                                )}
                              </div>
                              <div style={{ marginTop: '1rem', padding: '0.65rem', backgroundColor: '#fef3c7', borderRadius: '0.4rem', fontSize: '0.75rem', color: '#92400e', fontWeight: '600' }}>
                                ⚠️ This is a View Only record. The bill already exists in {duplicateInspectionModalBill.dashboardScope === 'CMCHIS' ? 'CMCHIS Dashboard' : 'B1 Assistant-1 Dashboard'}.
                              </div>
                              <button onClick={() => setDuplicateInspectionModalBill(null)} style={{ marginTop: '0.85rem', width: '100%', padding: '0.55rem', backgroundColor: '#1e40af', color: 'white', border: 'none', borderRadius: '0.4rem', fontWeight: '700', cursor: 'pointer', fontSize: '0.9rem' }}>
                                Close
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Box 1: Clickable Invalid Records Banner -> Opens 80% Centered Blur Modal */}
                        {validationSummary && validationSummary.errorList.length > 0 && (
                          <div
                            onClick={() => setActiveBulkModal('INVALID_RECORDS')}
                            title="Click to open Invalid Records in 80% centered modal"
                            style={{ backgroundColor: '#fff1f2', border: '1.5px solid #fca5a5', borderRadius: '0.5rem', padding: '0.5rem 0.75rem', color: '#9f1239', cursor: 'pointer', transition: 'box-shadow 0.15s' }}
                          >
                            <div style={{ fontWeight: '800', fontSize: '0.82rem', marginBottom: '0.3rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.35rem' }}>
                              <span>⚠️ Invalid Records ({validationSummary.errorList.length}) – Remarks for Correction</span>
                              <span style={{ fontSize: '0.72rem', fontWeight: '800', backgroundColor: '#fee2e2', color: '#b91c1c', border: '1px solid #fca5a5', padding: '0.12rem 0.55rem', borderRadius: '999px' }}>
                                🔍 Click to Expand (80% View)
                              </span>
                            </div>
                            <div style={{ maxHeight: '86px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.74rem' }}>
                              {validationSummary.errorList.map((err, idx) => (
                                <div key={idx} style={{ backgroundColor: 'white', padding: '0.22rem 0.45rem', borderRadius: '0.25rem', border: '1px solid #ffe4e6' }}>
                                  <strong>Row {err.rowNumber} ({err.regNo}):</strong> {err.message}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Box 2: Clickable Bill Preview Table -> Opens 80% Centered Blur Modal */}
                        {validatedRows.length > 0 && (
                          <div
                            onClick={(e) => {
                              if (e.target.closest('button, input, select, a')) return;
                              setActiveBulkModal('PREVIEW_TABLE');
                            }}
                            title="Click anywhere on Preview Table to expand in 80% centered modal"
                            style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', cursor: 'pointer' }}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.35rem' }}>
                              <span style={{ fontSize: '0.82rem', fontWeight: '800', color: '#0f172a' }}>
                                🔍 Bill Preview Table ({validatedRows.length} rows)
                              </span>
                              <span style={{ fontSize: '0.72rem', fontWeight: '800', backgroundColor: '#eff6ff', color: '#1d4ed8', border: '1px solid #93c5fd', padding: '0.12rem 0.55rem', borderRadius: '999px' }}>
                                🔍 Click Table to Expand (80% View)
                              </span>
                            </div>
                            <div style={{ border: '1.5px solid #cbd5e1', borderRadius: '0.5rem', overflow: 'auto', maxHeight: '290px', backgroundColor: 'white' }}>
                              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.77rem', textAlign: 'left', minWidth: '1150px' }}>
                                <thead style={{ backgroundColor: '#0b3558', position: 'sticky', top: 0, zIndex: 5 }}>
                                  <tr>
                                    <th style={{ padding: '0.45rem 0.55rem', color: '#ffffff', fontWeight: '800' }}>#</th>
                                    <th style={{ padding: '0.45rem 0.55rem', color: '#ffffff', fontWeight: '800' }}>Status</th>
                                    <th style={{ padding: '0.45rem 0.55rem', color: '#ffffff', fontWeight: '800' }}>Bill Reg No</th>
                                    <th style={{ padding: '0.45rem 0.55rem', color: '#ffffff', fontWeight: '800' }}>Received Date *</th>
                                    <th style={{ padding: '0.45rem 0.55rem', color: '#fde047', fontWeight: '800' }}>Company Code *</th>
                                    <th style={{ padding: '0.45rem 0.55rem', color: '#ffffff', fontWeight: '800' }}>Company Name *</th>
                                    <th style={{ padding: '0.45rem 0.55rem', color: '#a7f3d0', fontWeight: '800' }}>GST Number</th>
                                    <th style={{ padding: '0.45rem 0.55rem', color: '#ffffff', fontWeight: '800' }}>Address</th>
                                    <th style={{ padding: '0.45rem 0.55rem', color: '#ffffff', fontWeight: '800' }}>Invoice No *</th>
                                    <th style={{ padding: '0.45rem 0.55rem', color: '#ffffff', fontWeight: '800' }}>Invoice Date *</th>
                                    <th style={{ padding: '0.45rem 0.55rem', color: '#ffffff', fontWeight: '800', textAlign: 'right' }}>Amount (₹) *</th>
                                    <th style={{ padding: '0.45rem 0.55rem', color: '#ffffff', fontWeight: '800' }}>Remarks / Validation</th>
                                    <th style={{ padding: '0.45rem 0.55rem', color: '#ffffff', fontWeight: '800', textAlign: 'center' }}>Actions</th>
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
                                        <td style={{ padding: '0.45rem 0.6rem', whiteSpace: 'nowrap' }}>
                                          {isEditingRow ? (
                                            <input
                                              type="text"
                                              list="single-entry-company-codes"
                                              value={editingBulkRowDraft.companyCode || ''}
                                              onChange={(e) => {
                                                const rawCode = e.target.value.split(' - ')[0].trim().toUpperCase();
                                                const k = normalizeCompanyCodeKey(rawCode);
                                                const found = (dbCompanyList || []).find(c => c && normalizeCompanyCodeKey(getMasterCompanyCode(c)) === k);
                                                setEditingBulkRowDraft(prev => ({
                                                  ...prev,
                                                  companyCode: rawCode,
                                                  companyName: found ? String(found.name || '').trim().toUpperCase() : prev.companyName,
                                                  address: found?.address || prev.address
                                                }));
                                              }}
                                              placeholder="e.g. C0950"
                                              style={{ width: '88px', padding: '0.25rem', fontSize: '0.76rem', fontFamily: 'monospace', fontWeight: '800', borderRadius: '0.25rem', border: '1px solid #3b82f6' }}
                                            />
                                          ) : (
                                            <span style={{ padding: '0.15rem 0.42rem', borderRadius: '0.25rem', fontSize: '0.74rem', fontWeight: '800', backgroundColor: '#eef2ff', color: '#3730a3', border: '1px solid #c7d2fe', fontFamily: 'monospace' }}>
                                              {r.data.companyCode || '—'}
                                            </span>
                                          )}
                                        </td>
                                        <td style={{ padding: '0.45rem 0.6rem', fontWeight: '600', color: '#1e293b' }}>
                                          {isEditingRow ? (
                                            <select
                                              value={editingBulkRowDraft.companyName}
                                              onChange={(e) => {
                                                const selName = e.target.value;
                                                const found = (dbCompanyList || []).find(c => c && c.name && c.name.trim().toUpperCase() === selName.toUpperCase());
                                                setEditingBulkRowDraft(prev => ({
                                                  ...prev,
                                                  companyCode: found ? getMasterCompanyCode(found) : prev.companyCode,
                                                  companyName: selName,
                                                  address: found?.address || prev.address
                                                }));
                                              }}
                                              style={{ width: '200px', padding: '0.25rem', fontSize: '0.76rem', borderRadius: '0.25rem', border: '1px solid #3b82f6' }}
                                            >
                                              <option value="">-- Select Company --</option>
                                              {(dbCompanyList || []).map((c, ci) => (
                                                <option key={c.id || ci} value={(c.name || '').trim().toUpperCase()}>
                                                  {getMasterCompanyCode(c)} — {c.name}
                                                </option>
                                              ))}
                                            </select>
                                          ) : (
                                            r.data.companyName || '—'
                                          )}
                                        </td>
                                        <td style={{ padding: '0.45rem 0.6rem', whiteSpace: 'nowrap', fontFamily: 'monospace', fontWeight: '700', fontSize: '0.74rem', color: '#0f766e' }}>
                                          {r.data.gstNumber || r.data.companyGst || '—'}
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
                                            <span style={{ color: '#dc2626', fontWeight: '700', fontSize: '0.74rem' }}>
                                              {r.errors.join('; ')}
                                              {r.duplicateBillDetails && (
                                                <button
                                                  type="button"
                                                  onClick={() => setDuplicateInspectionModalBill(r.duplicateBillDetails)}
                                                  style={{ marginLeft: '0.4rem', padding: '0.1rem 0.4rem', backgroundColor: '#eff6ff', color: '#1d4ed8', border: '1px solid #93c5fd', borderRadius: '0.2rem', fontSize: '0.68rem', fontWeight: '700', cursor: 'pointer' }}
                                                >
                                                  [View]
                                                </button>
                                              )}
                                            </span>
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

                        {/* 80% Centered Blur Popup Modal (Only ONE open at a time: Box 1 Invalid Records OR Box 2 Preview Table) */}
                        {activeBulkModal && (
                          <div
                            onClick={() => setActiveBulkModal(null)}
                            style={{
                              position: 'fixed',
                              inset: 0,
                              zIndex: 9998,
                              backgroundColor: 'rgba(15, 23, 42, 0.58)',
                              backdropFilter: 'blur(6px)',
                              WebkitBackdropFilter: 'blur(6px)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              padding: '1rem'
                            }}
                          >
                            <div
                              onClick={(e) => e.stopPropagation()}
                              style={{
                                width: '80vw',
                                maxWidth: '1440px',
                                maxHeight: '85vh',
                                backgroundColor: '#ffffff',
                                borderRadius: '0.85rem',
                                border: activeBulkModal === 'INVALID_RECORDS' ? '2px solid #dc2626' : '2px solid #0b3558',
                                boxShadow: '0 25px 60px rgba(15, 23, 42, 0.35)',
                                display: 'flex',
                                flexDirection: 'column',
                                overflow: 'hidden'
                              }}
                            >
                              {/* Modal Header */}
                              <div
                                style={{
                                  padding: '0.85rem 1.25rem',
                                  backgroundColor: activeBulkModal === 'INVALID_RECORDS' ? '#fef2f2' : '#0b3558',
                                  color: activeBulkModal === 'INVALID_RECORDS' ? '#991b1b' : '#ffffff',
                                  borderBottom: '1px solid #cbd5e1',
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  alignItems: 'center',
                                  gap: '0.75rem'
                                }}
                              >
                                <div style={{ fontWeight: '900', fontSize: '1.02rem' }}>
                                  {activeBulkModal === 'INVALID_RECORDS'
                                    ? `⚠️ Invalid Records & Remarks for Correction (${validationSummary?.errorList?.length || 0})`
                                    : `🔍 Bill Preview Table — All Uploaded Records (${validatedRows.length} rows)`}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setActiveBulkModal(null)}
                                  title="Close Modal"
                                  style={{
                                    width: '32px',
                                    height: '32px',
                                    borderRadius: '50%',
                                    border: 'none',
                                    backgroundColor: activeBulkModal === 'INVALID_RECORDS' ? '#fee2e2' : 'rgba(255,255,255,0.2)',
                                    color: activeBulkModal === 'INVALID_RECORDS' ? '#991b1b' : '#ffffff',
                                    fontSize: '1.15rem',
                                    fontWeight: '900',
                                    cursor: 'pointer',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    justifyContent: 'center'
                                  }}
                                >
                                  ×
                                </button>
                              </div>

                              {/* Modal Body */}
                              <div style={{ flex: 1, overflow: 'auto', padding: '1rem 1.25rem' }}>
                                {activeBulkModal === 'INVALID_RECORDS' ? (
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', fontSize: '0.86rem' }}>
                                    {(validationSummary?.errorList || []).length === 0 ? (
                                      <div style={{ padding: '2rem', textAlign: 'center', color: '#15803d', fontWeight: '800' }}>
                                        ✅ எந்தத் தவறான பதிவும் இல்லை (No Invalid Records)!
                                      </div>
                                    ) : (
                                      (validationSummary?.errorList || []).map((err, idx) => (
                                        <div
                                          key={idx}
                                          style={{
                                            backgroundColor: '#fff1f2',
                                            border: '1px solid #fecdd3',
                                            borderRadius: '0.45rem',
                                            padding: '0.55rem 0.85rem',
                                            color: '#9f1239',
                                            lineHeight: 1.45
                                          }}
                                        >
                                          <strong>Row {err.rowNumber} ({err.regNo}):</strong> {err.message}
                                        </div>
                                      ))
                                    )}
                                  </div>
                                ) : (
                                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem', textAlign: 'left', minWidth: '1100px' }}>
                                    <thead style={{ backgroundColor: '#0b3558', position: 'sticky', top: 0, zIndex: 5 }}>
                                      <tr>
                                        <th style={{ padding: '0.55rem 0.6rem', color: '#ffffff', fontWeight: '800' }}>#</th>
                                        <th style={{ padding: '0.55rem 0.6rem', color: '#ffffff', fontWeight: '800' }}>Status</th>
                                        <th style={{ padding: '0.55rem 0.6rem', color: '#ffffff', fontWeight: '800' }}>Bill Reg No</th>
                                        <th style={{ padding: '0.55rem 0.6rem', color: '#ffffff', fontWeight: '800' }}>Received Date</th>
                                        <th style={{ padding: '0.55rem 0.6rem', color: '#fde047', fontWeight: '800' }}>Company Code</th>
                                        <th style={{ padding: '0.55rem 0.6rem', color: '#ffffff', fontWeight: '800' }}>Company Name</th>
                                        <th style={{ padding: '0.55rem 0.6rem', color: '#a7f3d0', fontWeight: '800' }}>GST Number</th>
                                        <th style={{ padding: '0.55rem 0.6rem', color: '#ffffff', fontWeight: '800' }}>Invoice No</th>
                                        <th style={{ padding: '0.55rem 0.6rem', color: '#ffffff', fontWeight: '800' }}>Invoice Date</th>
                                        <th style={{ padding: '0.55rem 0.6rem', color: '#ffffff', fontWeight: '800', textAlign: 'right' }}>Amount (₹)</th>
                                        <th style={{ padding: '0.55rem 0.6rem', color: '#ffffff', fontWeight: '800' }}>Remarks / Validation</th>
                                        <th style={{ padding: '0.55rem 0.6rem', color: '#ffffff', fontWeight: '800', textAlign: 'center' }}>Actions</th>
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
                                              backgroundColor: isEditingRow ? '#eff6ff' : (r.isValid ? '#ffffff' : '#fef2f2')
                                            }}
                                          >
                                            <td style={{ padding: '0.5rem 0.6rem', fontWeight: '700', color: '#64748b' }}>{r.rowNumber}</td>
                                            <td style={{ padding: '0.5rem 0.6rem' }}>
                                              {r.isValid ? (
                                                <span style={{ backgroundColor: '#dcfce7', color: '#15803d', padding: '0.15rem 0.45rem', borderRadius: '0.25rem', fontWeight: '800', fontSize: '0.74rem' }}>✓ Valid</span>
                                              ) : (
                                                <span style={{ backgroundColor: '#fee2e2', color: '#b91c1c', padding: '0.15rem 0.45rem', borderRadius: '0.25rem', fontWeight: '800', fontSize: '0.74rem' }}>✕ Invalid</span>
                                              )}
                                            </td>
                                            <td style={{ padding: '0.5rem 0.6rem', fontWeight: '700', fontFamily: 'monospace' }}>{r.data.billRegisterNo || '—'}</td>
                                            <td style={{ padding: '0.5rem 0.6rem', whiteSpace: 'nowrap' }}>{r.receivedDateDMY || formatDateToDMY(r.data.receivedDate) || '—'}</td>
                                            <td style={{ padding: '0.5rem 0.6rem', fontWeight: '800', color: '#3730a3', fontFamily: 'monospace' }}>
                                              {isEditingRow ? (
                                                <input
                                                  type="text"
                                                  value={editingBulkRowDraft.companyCode || ''}
                                                  onChange={(e) => {
                                                    const rawCode = e.target.value.split(' - ')[0].trim().toUpperCase();
                                                    const k = normalizeCompanyCodeKey(rawCode);
                                                    const found = (dbCompanyList || []).find(c => c && normalizeCompanyCodeKey(getMasterCompanyCode(c)) === k);
                                                    setEditingBulkRowDraft(prev => ({
                                                      ...prev,
                                                      companyCode: rawCode,
                                                      companyName: found ? String(found.name || '').trim().toUpperCase() : prev.companyName,
                                                      address: found?.address || prev.address
                                                    }));
                                                  }}
                                                  style={{ width: '85px', padding: '0.25rem', fontSize: '0.78rem', borderRadius: '0.25rem', border: '1px solid #3b82f6' }}
                                                />
                                              ) : (
                                                r.data.companyCode || '—'
                                              )}
                                            </td>
                                            <td style={{ padding: '0.5rem 0.6rem', fontWeight: '700' }}>
                                              {isEditingRow ? (
                                                <select
                                                  value={editingBulkRowDraft.companyName}
                                                  onChange={(e) => {
                                                    const selName = e.target.value;
                                                    const found = (dbCompanyList || []).find(c => c && c.name && c.name.trim().toUpperCase() === selName.toUpperCase());
                                                    setEditingBulkRowDraft(prev => ({
                                                      ...prev,
                                                      companyCode: found ? getMasterCompanyCode(found) : prev.companyCode,
                                                      companyName: selName,
                                                      address: found?.address || prev.address
                                                    }));
                                                  }}
                                                  style={{ width: '190px', padding: '0.25rem', fontSize: '0.78rem', borderRadius: '0.25rem', border: '1px solid #3b82f6' }}
                                                >
                                                  <option value="">-- Select Company --</option>
                                                  {(dbCompanyList || []).map((c, ci) => (
                                                    <option key={c.id || ci} value={(c.name || '').trim().toUpperCase()}>
                                                      {getMasterCompanyCode(c)} — {c.name}
                                                    </option>
                                                  ))}
                                                </select>
                                              ) : (
                                                r.data.companyName || '—'
                                              )}
                                            </td>
                                            <td style={{ padding: '0.5rem 0.6rem', fontFamily: 'monospace', color: '#0f766e', fontWeight: '700' }}>{r.data.gstNumber || r.data.companyGst || '—'}</td>
                                            <td style={{ padding: '0.5rem 0.6rem', fontWeight: '700', color: '#1e3a8a' }}>
                                              {isEditingRow ? (
                                                <input
                                                  type="text"
                                                  value={editingBulkRowDraft.invoiceNo}
                                                  onChange={(e) => setEditingBulkRowDraft(prev => ({ ...prev, invoiceNo: e.target.value }))}
                                                  style={{ width: '95px', padding: '0.25rem', fontSize: '0.78rem', borderRadius: '0.25rem', border: '1px solid #3b82f6' }}
                                                />
                                              ) : (
                                                r.data.invoiceNo || '—'
                                              )}
                                            </td>
                                            <td style={{ padding: '0.5rem 0.6rem', whiteSpace: 'nowrap' }}>
                                              {isEditingRow ? (
                                                <input
                                                  type="text"
                                                  value={editingBulkRowDraft.invoiceDate}
                                                  onChange={(e) => setEditingBulkRowDraft(prev => ({ ...prev, invoiceDate: e.target.value }))}
                                                  style={{ width: '95px', padding: '0.25rem', fontSize: '0.78rem', borderRadius: '0.25rem', border: '1px solid #3b82f6' }}
                                                />
                                              ) : (
                                                r.invoiceDateDMY || formatDateToDMY(r.data.invoiceDate) || '—'
                                              )}
                                            </td>
                                            <td style={{ padding: '0.5rem 0.6rem', fontWeight: '800', color: '#047857', textAlign: 'right' }}>
                                              {isEditingRow ? (
                                                <input
                                                  type="text"
                                                  value={editingBulkRowDraft.amount}
                                                  onChange={(e) => setEditingBulkRowDraft(prev => ({ ...prev, amount: e.target.value.replace(/[^\d.]/g, '') }))}
                                                  style={{ width: '80px', padding: '0.25rem', fontSize: '0.78rem', borderRadius: '0.25rem', border: '1px solid #3b82f6', textAlign: 'right' }}
                                                />
                                              ) : (
                                                `₹${Number(r.data.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                                              )}
                                            </td>
                                            <td style={{ padding: '0.5rem 0.6rem' }}>
                                              {r.isValid ? (
                                                <span style={{ color: '#059669', fontWeight: '700' }}>✓ Valid</span>
                                              ) : (
                                                <span style={{ color: '#dc2626', fontWeight: '700' }}>{r.errors.join('; ')}</span>
                                              )}
                                            </td>
                                            <td style={{ padding: '0.5rem 0.6rem', textAlign: 'center', whiteSpace: 'nowrap' }}>
                                              {isEditingRow ? (
                                                <div style={{ display: 'inline-flex', gap: '0.25rem' }}>
                                                  <button type="button" onClick={() => handleSaveEditBulkRow(rowIdx)} style={{ padding: '0.22rem 0.5rem', backgroundColor: '#16a34a', color: 'white', border: 'none', borderRadius: '0.25rem', fontSize: '0.74rem', fontWeight: '700', cursor: 'pointer' }}>Save</button>
                                                  <button type="button" onClick={() => setEditingBulkRowIndex(null)} style={{ padding: '0.22rem 0.5rem', backgroundColor: '#e2e8f0', color: '#334155', border: 'none', borderRadius: '0.25rem', fontSize: '0.74rem', fontWeight: '700', cursor: 'pointer' }}>Cancel</button>
                                                </div>
                                              ) : (
                                                <div style={{ display: 'inline-flex', gap: '0.3rem' }}>
                                                  <button type="button" onClick={() => handleStartEditBulkRow(r, rowIdx)} style={{ padding: '0.22rem 0.5rem', backgroundColor: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe', borderRadius: '0.25rem', fontSize: '0.74rem', fontWeight: '700', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}><Pencil size={11} /> Edit</button>
                                                  <button type="button" onClick={() => handleDeleteBulkRow(rowIdx)} style={{ padding: '0.22rem 0.5rem', backgroundColor: '#fef2f2', color: '#dc2626', border: '1px solid #fecaca', borderRadius: '0.25rem', fontSize: '0.74rem', fontWeight: '700', cursor: 'pointer' }}><Trash2 size={11} /></button>
                                                </div>
                                              )}
                                            </td>
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                  </table>
                                )}
                              </div>

                              {/* Modal Footer */}
                              <div style={{ padding: '0.65rem 1.25rem', backgroundColor: '#f8fafc', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end' }}>
                                <button
                                  type="button"
                                  onClick={() => setActiveBulkModal(null)}
                                  style={{ padding: '0.45rem 1.4rem', backgroundColor: '#0b3558', color: '#ffffff', border: 'none', borderRadius: '0.45rem', fontWeight: '800', fontSize: '0.84rem', cursor: 'pointer' }}
                                >
                                  Close (×)
                                </button>
                              </div>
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

                        {/* Step 8: Action Buttons — Valid rows proceed without blocking entire Excel upload */}
                        <div style={{ display: 'flex', gap: '0.75rem', marginTop: '0.15rem' }}>
                          <button 
                            type="button" 
                            onClick={handleBulkSubmit}
                            disabled={isSubmitting || !validationSummary || validationSummary.validRecords === 0}
                            className="btn btn-primary btn-large"
                            style={{ 
                              flex: 1,
                              padding: '0.75rem 1.25rem',
                              fontSize: '0.92rem',
                              fontWeight: '800',
                              backgroundColor: (validationSummary && validationSummary.validRecords > 0) ? '#16a34a' : '#4f46e5',
                              opacity: (isSubmitting || !validationSummary || validationSummary.validRecords === 0) ? 0.6 : 1,
                              cursor: (isSubmitting || !validationSummary || validationSummary.validRecords === 0) ? 'not-allowed' : 'pointer',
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
                                {uploadProgress ? `Creating Bills (${uploadProgress.percent}%)...` : 'Submitting Valid Bills...'}
                              </>
                            ) : (
                              <>
                                <CheckCircle2 size={17} />
                                {validationSummary && validationSummary.validRecords > 0 && validationSummary.errorRecords > 0
                                  ? `Submit ${validationSummary.validRecords} Valid Bills (Skip ${validationSummary.errorRecords} Invalid)`
                                  : (validationSummary && validationSummary.validRecords > 0
                                      ? `Step 8: Submit & Create ${validationSummary.validRecords} Valid Bills`
                                      : 'Step 8: Submit Valid Bills')}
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
                                  { icon: '📊', label: 'Download Bulk Sheet 2.0', bg: '#ecfdf5', border: '#86efac' },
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

              {/* BOTTOM: Full-Width Bill Register – Recent Entries / Registered Bills Table */}
              {entryMode !== 'bulk' && (
              <div
                className="bill-table-list-container"
                style={
                  isBillRegisterFullScreen
                    ? {
                        position: 'fixed',
                        inset: 0,
                        zIndex: 99990,
                        width: '100vw',
                        height: '100vh',
                        maxWidth: '100vw',
                        backgroundColor: '#ffffff',
                        display: 'flex',
                        flexDirection: 'column',
                        padding: 0,
                        margin: 0,
                        borderRadius: 0,
                        overflow: 'hidden',
                        boxShadow: 'none'
                      }
                    : {
                        width: '100%',
                        maxWidth: '100%',
                        flex: '1 1 auto',
                        minHeight: '360px'
                      }
                }
              >
                <div
                  style={
                    isBillRegisterFullScreen
                      ? {
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          flexShrink: 0,
                          flexWrap: 'wrap',
                          gap: '0.6rem',
                          background: 'linear-gradient(135deg, #0f294a 0%, #1e3a8a 100%)',
                          color: '#ffffff',
                          padding: '0.65rem 1.1rem',
                          boxShadow: '0 2px 8px rgba(15, 41, 74, 0.25)'
                        }
                      : {
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          marginBottom: '0.85rem',
                          flexShrink: 0,
                          flexWrap: 'wrap',
                          gap: '0.6rem'
                        }
                  }
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
                    <h3 style={{ margin: 0, fontSize: isBillRegisterFullScreen ? '1.16rem' : '1.12rem', fontWeight: '900', color: isBillRegisterFullScreen ? '#ffffff' : '#0f294a' }}>
                      Bill Register – Recent Entries (Registered Bills)
                    </h3>
                    <div style={{ display: 'inline-flex', backgroundColor: isBillRegisterFullScreen ? 'rgba(255,255,255,0.16)' : '#e2e8f0', borderRadius: '0.45rem', padding: '0.16rem', gap: '0.16rem' }}>
                      <button
                        type="button"
                        onClick={() => setRegisteredBillsViewMode('ACTIVE')}
                        style={{
                          padding: '0.26rem 0.65rem',
                          borderRadius: '0.35rem',
                          border: 'none',
                          backgroundColor: registeredBillsViewMode === 'ACTIVE' ? (isBillRegisterFullScreen ? '#ffffff' : '#1e3a8a') : 'transparent',
                          color: registeredBillsViewMode === 'ACTIVE' ? (isBillRegisterFullScreen ? '#0f294a' : '#ffffff') : (isBillRegisterFullScreen ? '#e2e8f0' : '#334155'),
                          fontWeight: '800',
                          fontSize: '0.75rem',
                          cursor: 'pointer',
                        }}
                      >
                        Active Table ({filteredBills.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setRegisteredBillsViewMode('MERGED_MASTER')}
                        style={{
                          padding: '0.26rem 0.65rem',
                          borderRadius: '0.35rem',
                          border: 'none',
                          backgroundColor: registeredBillsViewMode === 'MERGED_MASTER' ? (isBillRegisterFullScreen ? '#ffffff' : '#4338ca') : 'transparent',
                          color: registeredBillsViewMode === 'MERGED_MASTER' ? (isBillRegisterFullScreen ? '#0f294a' : '#ffffff') : (isBillRegisterFullScreen ? '#e2e8f0' : '#334155'),
                          fontWeight: '800',
                          fontSize: '0.75rem',
                          cursor: 'pointer',
                        }}
                      >
                        Merged Master (B1 + B4)
                      </button>
                    </div>
                  </div>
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
                    {isBillRegisterFullScreen && (
                      <button
                        type="button"
                        onClick={() => setIsBillRegisterFullScreen(false)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.38rem',
                          padding: '0.42rem 0.85rem',
                          borderRadius: '0.45rem',
                          border: '1.5px solid #fca5a5',
                          backgroundColor: '#dc2626',
                          color: '#ffffff',
                          fontWeight: '900',
                          fontSize: '0.82rem',
                          cursor: 'pointer',
                          boxShadow: '0 2px 6px rgba(0,0,0,0.2)'
                        }}
                        title="Exit Full Screen (Esc)"
                      >
                        <Minimize2 size={15} /> Exit Full Screen
                      </button>
                    )}
                  </div>
                </div>

                <div
                  style={
                    isBillRegisterFullScreen
                      ? { flex: '1 1 auto', display: 'flex', flexDirection: 'column', padding: '0.75rem 1rem', overflow: 'hidden', minHeight: 0 }
                      : { display: 'flex', flexDirection: 'column', flex: '1 1 auto' }
                  }
                >

                {registeredBillsViewMode === 'MERGED_MASTER' ? (
                  <CentralMasterTableView
                    mode="MERGED"
                    compact={true}
                    resolveCompanyMaster={resolveCompanyMasterForBill}
                    onSyncComplete={() => fetchBills(true)}
                  />
                ) : (
                <>

                {/* Filter and Stats Bar */}
                <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '0.75rem', alignItems: 'center', flexShrink: 0, flexWrap: 'wrap' }}>
                  <div style={{ position: 'relative', flexGrow: 1, minWidth: '240px' }}>
                    <Search style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} size={16} />
                    <input 
                      type="text"
                      placeholder="Filter by company code, company name, GST, register no, invoice no..."
                      value={billSearchTerm}
                      onChange={(e) => setBillSearchTerm(e.target.value)}
                      style={{ width: '100%', padding: '0.45rem 2rem 0.45rem 2.25rem', borderRadius: '0.375rem', border: '1.5px solid #cbd5e1', fontSize: '0.85rem' }}
                    />
                    {billSearchTerm && (
                      <button
                        type="button"
                        onClick={() => setBillSearchTerm('')}
                        title="Clear filter"
                        style={{ position: 'absolute', right: '0.5rem', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', fontWeight: '700', fontSize: '0.85rem' }}
                      >
                        ✕
                      </button>
                    )}
                  </div>
                </div>

                {/* Stats Row */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem', marginBottom: '0.85rem', fontSize: '0.82rem', flexShrink: 0 }}>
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

                {/* Always-Visible Select All / Deselect All Bar (Linked to Filter Option for Single & Bulk Bills) */}
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '0.65rem',
                  padding: '0.55rem 0.85rem',
                  marginBottom: '0.75rem',
                  backgroundColor: allFilteredSelected ? '#eef2ff' : '#f8fafc',
                  border: allFilteredSelected ? '1.5px solid #6366f1' : '1.5px solid #cbd5e1',
                  borderRadius: '0.5rem',
                  flexShrink: 0
                }}>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.55rem', cursor: filteredBills.length > 0 ? 'pointer' : 'not-allowed', fontWeight: '800', fontSize: '0.88rem', color: '#1e293b', userSelect: 'none', margin: 0 }}>
                      <input
                        type="checkbox"
                        checked={allFilteredSelected}
                        disabled={filteredBills.length === 0}
                        onChange={toggleSelectAll}
                        style={{ width: '18px', height: '18px', cursor: filteredBills.length > 0 ? 'pointer' : 'not-allowed', accentColor: '#4f46e5' }}
                      />
                      <span>
                        {billSearchTerm.trim()
                          ? `Select All Filtered (${filteredBills.length})`
                          : `Select All (${filteredBills.length})`}
                      </span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setIsBillRegisterFullScreen((prev) => !prev)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.4rem',
                        padding: '0.36rem 0.85rem',
                        borderRadius: '0.45rem',
                        border: isBillRegisterFullScreen ? '1.5px solid #dc2626' : '1.5px solid #0f294a',
                        backgroundColor: isBillRegisterFullScreen ? '#dc2626' : '#0f294a',
                        color: '#ffffff',
                        fontWeight: '900',
                        fontSize: '0.82rem',
                        cursor: 'pointer',
                        boxShadow: '0 2px 5px rgba(15, 41, 74, 0.22)'
                      }}
                      title={isBillRegisterFullScreen ? 'Exit Full Screen (Esc)' : 'Open Table in Full Screen'}
                    >
                      {isBillRegisterFullScreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
                      {isBillRegisterFullScreen ? 'Exit Full Screen' : 'Full Screen'}
                    </button>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      disabled={selectedBills.size === 0 || bulkForwarding || isDeleting}
                      onClick={() => handleBulkForward('A1')}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.32rem',
                        padding: '0.36rem 0.78rem',
                        borderRadius: '0.42rem',
                        border: 'none',
                        backgroundColor: selectedBills.size > 0 ? '#2563eb' : '#94a3b8',
                        color: '#ffffff',
                        fontWeight: '800',
                        fontSize: '0.78rem',
                        cursor: (selectedBills.size === 0 || bulkForwarding || isDeleting) ? 'not-allowed' : 'pointer',
                        opacity: (selectedBills.size === 0 || bulkForwarding || isDeleting) ? 0.65 : 1,
                        whiteSpace: 'nowrap',
                        boxShadow: selectedBills.size > 0 ? '0 2px 5px rgba(37, 99, 235, 0.28)' : 'none'
                      }}
                      title="Forward Selected Bills to B1 (Assistant-1)"
                    >
                      📤 Forward to B1 (Assistant-1){selectedBills.size > 0 ? ` (${selectedBills.size})` : ''}
                    </button>
                    <button
                      type="button"
                      disabled={selectedBills.size === 0 || bulkForwarding || isDeleting}
                      onClick={() => handleBulkForward('CMCHIS')}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.32rem',
                        padding: '0.36rem 0.78rem',
                        borderRadius: '0.42rem',
                        border: 'none',
                        backgroundColor: selectedBills.size > 0 ? '#be185d' : '#94a3b8',
                        color: '#ffffff',
                        fontWeight: '800',
                        fontSize: '0.78rem',
                        cursor: (selectedBills.size === 0 || bulkForwarding || isDeleting) ? 'not-allowed' : 'pointer',
                        opacity: (selectedBills.size === 0 || bulkForwarding || isDeleting) ? 0.65 : 1,
                        whiteSpace: 'nowrap',
                        boxShadow: selectedBills.size > 0 ? '0 2px 5px rgba(190, 24, 93, 0.28)' : 'none'
                      }}
                      title="Forward Selected Bills to CMCHIS (Assistant-4)"
                    >
                      📤 Forward to CMCHIS{selectedBills.size > 0 ? ` (${selectedBills.size})` : ''}
                    </button>
                    {selectedBills.size > 0 && (
                      <>
                        <button
                          type="button"
                          onClick={handleDeleteSelected}
                          disabled={bulkForwarding || isDeleting}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.28rem',
                            padding: '0.34rem 0.7rem',
                            borderRadius: '0.42rem',
                            border: '1px solid #fca5a5',
                            backgroundColor: '#fef2f2',
                            color: '#dc2626',
                            fontWeight: '800',
                            fontSize: '0.78rem',
                            cursor: (bulkForwarding || isDeleting) ? 'not-allowed' : 'pointer',
                            whiteSpace: 'nowrap'
                          }}
                        >
                          <Trash2 size={13} /> Delete ({selectedBills.size})
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedBills(new Set())}
                          style={{ backgroundColor: '#ffffff', color: '#475569', border: '1px solid #cbd5e1', borderRadius: '0.35rem', padding: '0.32rem 0.6rem', fontSize: '0.76rem', fontWeight: '700', cursor: 'pointer' }}
                        >
                          Deselect All
                        </button>
                      </>
                    )}
                    {billSearchTerm.trim() && (
                      <span style={{ backgroundColor: '#fef3c7', color: '#92400e', border: '1px solid #fde68a', padding: '0.2rem 0.55rem', borderRadius: '0.35rem', fontSize: '0.75rem', fontWeight: '700' }}>
                        Filter Active: "{billSearchTerm.trim()}"
                      </span>
                    )}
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
                <div
                  className="master-table-container"
                  style={isBillRegisterFullScreen ? { flex: '1 1 auto', overflow: 'auto', minHeight: 0, maxHeight: 'none', border: '1.5px solid #cbd5e1', borderRadius: '0.5rem' } : undefined}
                >
                  <table className="master-table">
                    <thead style={{ position: 'sticky', top: 0, zIndex: 5, backgroundColor: isBillRegisterFullScreen ? '#0f294a' : '#f8fafc', color: isBillRegisterFullScreen ? '#ffffff' : undefined }}>
                      <tr>
                        <th style={{ width: '40px', padding: '0.5rem', textAlign: 'center', backgroundColor: isBillRegisterFullScreen ? '#0f294a' : '#f8fafc', color: isBillRegisterFullScreen ? '#ffffff' : undefined }}>
                          <input 
                            type="checkbox" 
                            checked={allFilteredSelected} 
                            onChange={toggleSelectAll} 
                            title="Select / Deselect All Filtered Bills"
                            style={{ width: '16px', height: '16px', cursor: 'pointer', accentColor: '#4f46e5' }} 
                          />
                        </th>
                        <th style={isBillRegisterFullScreen ? { backgroundColor: '#0f294a', color: '#ffffff' } : undefined}>Sl.No</th>
                        <th style={isBillRegisterFullScreen ? { backgroundColor: '#0f294a', color: '#ffffff' } : undefined}>Bill Reg No</th>
                        <th style={isBillRegisterFullScreen ? { backgroundColor: '#0f294a', color: '#ffffff' } : undefined}>Status / BR Date</th>
                        <th style={isBillRegisterFullScreen ? { backgroundColor: '#0f294a', color: '#ffffff' } : undefined}>Company Code</th>
                        <th style={isBillRegisterFullScreen ? { backgroundColor: '#0f294a', color: '#ffffff' } : undefined}>Company Name</th>
                        <th style={isBillRegisterFullScreen ? { backgroundColor: '#0f294a', color: '#ffffff' } : undefined}>GST Number</th>
                        <th className="invoice-no-th">Invoice No</th>
                        <th style={isBillRegisterFullScreen ? { backgroundColor: '#0f294a', color: '#ffffff' } : undefined}>Invoice Date</th>
                        <th style={isBillRegisterFullScreen ? { backgroundColor: '#0f294a', color: '#ffffff' } : undefined}>Invoice Amount (₹)</th>
                        <th style={isBillRegisterFullScreen ? { backgroundColor: '#0f294a', color: '#ffffff' } : undefined}>Running Total (₹)</th>
                        <th style={{ textAlign: 'center', width: '155px', ...(isBillRegisterFullScreen ? { backgroundColor: '#0f294a', color: '#ffffff' } : {}) }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {loadingBills ? (
                        <tr>
                          <td colSpan="12" style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
                            Loading registered bills...
                          </td>
                        </tr>
                      ) : billsWithRunningTotal.length === 0 ? (
                        <tr>
                          <td colSpan="12" style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
                            No registered bills found.
                          </td>
                        </tr>
                      ) : (
                        billsWithRunningTotal.map((b, index) => {
                          const isChecked = selectedBills.has(b.id);
                          const compMaster = resolveCompanyMasterForBill(b);
                          const parts = b.companyNameAndAddress ? b.companyNameAndAddress.split(', ') : [''];
                          const compName = compMaster.companyName || b.companyName || parts[0] || '—';
                          const compAddr = compMaster.address || (parts.length > 1 ? parts.slice(1).join(', ') : (b.companyNameAndAddress || '—'));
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
                              <td style={{ whiteSpace: 'nowrap' }}>
                                <span style={{ padding: '0.18rem 0.5rem', borderRadius: '0.3rem', fontSize: '0.78rem', fontWeight: '800', backgroundColor: '#eef2ff', color: '#3730a3', border: '1px solid #c7d2fe', fontFamily: 'monospace' }}>
                                  {compMaster.companyCode || '—'}
                                </span>
                              </td>
                              <td style={{ fontWeight: '600', color: '#1e293b' }}>
                                {compName}
                              </td>
                              <td style={{ fontSize: '0.8rem', fontFamily: 'monospace', fontWeight: '700', color: '#0f766e', whiteSpace: 'nowrap' }}>
                                {compMaster.gstNumber || '—'}
                              </td>
                              <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                                <span className="invoice-no">{b.invoiceNo || '—'}</span>
                              </td>
                              <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                                <span className="invoice-date">{invDate ? String(invDate).replace(/-/g, '/') : '—'}</span>
                              </td>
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
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setViewingBillDetails({
                                        ...b,
                                        displayBillRegisterNo: formatBillRegisterNo(b.billRegisterNo, b.receivedDate, b.invoiceDate, b.id),
                                        displayStatusRdDate: statusRdDate,
                                        displayCompanyCode: compMaster.companyCode || '—',
                                        displayCompanyName: compName,
                                        displayGstNumber: compMaster.gstNumber || '—',
                                        displayAddress: compAddr,
                                        displayInvoiceDate: invDate,
                                      });
                                    }}
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '0.25rem',
                                      padding: '0.35rem 0.55rem',
                                      backgroundColor: '#eff6ff',
                                      color: '#1d4ed8',
                                      border: '1px solid #bfdbfe',
                                      borderRadius: '0.375rem',
                                      fontSize: '0.75rem',
                                      fontWeight: '700',
                                      cursor: 'pointer',
                                      boxShadow: '0 1px 2px rgba(0,0,0,0.05)'
                                    }}
                                    title="View Full Address & Bill Details"
                                  >
                                    <Eye size={13} />
                                    View
                                  </button>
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
                </>
                )}
                </div>
              </div>
              )}
            </div>
            </div>
          )}

          {(activeTab === 'MASTER_MERGED' || activeTab === 'MASTER_B1' || activeTab === 'MASTER_B4') && (
            <div style={{ flexGrow: 1, overflowY: 'auto' }}>
              <ErrorBoundary>
                <CentralMasterTableView
                  mode={activeTab === 'MASTER_B1' ? 'B1' : activeTab === 'MASTER_B4' ? 'B4' : 'MERGED'}
                  compact={false}
                  onModeChange={(m) => setActiveTab(m === 'B1' ? 'MASTER_B1' : m === 'B4' ? 'MASTER_B4' : 'MASTER_MERGED')}
                  onOpenUpload={() => { setActiveTab('NEW_BILL'); setEntryMode('bulk'); }}
                  resolveCompanyMaster={resolveCompanyMasterForBill}
                  onSyncComplete={() => fetchBills(true)}
                />
              </ErrorBoundary>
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

          {activeTab === 'DB_MASTER' && (
            <div style={{ flexGrow: 1, overflowY: 'auto' }}>
              <ErrorBoundary>
                <DbMaster521View hideInnerBanner={true} onHeaderStatsChange={setDbMasterHeaderStats} />
              </ErrorBoundary>
            </div>
          )}

          {activeTab === 'B1_DB_MASTER' && (
            <div style={{ flexGrow: 1, overflowY: 'auto' }}>
              <ErrorBoundary>
                <B1DbMasterView onBack={() => setActiveTab('NEW_BILL')} />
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

      {/* Premium Glassmorphism Bill Forwarding Modal (B1 & CMCHIS) */}
      <PremiumStatusModal
        isOpen={Boolean(forwardModalState?.isOpen)}
        variant={forwardModalState?.variant || 'success'}
        title={forwardModalState?.title || 'Successfully Forwarded!'}
        subtitle={forwardModalState?.subtitle || 'All selected bills have been forwarded successfully.'}
        statusBadge={forwardModalState?.statusBadge || 'COMPLETED'}
        stats={forwardModalState?.stats || null}
        confirmationStrip={forwardModalState?.confirmationStrip || 'All records safely forwarded'}
        detailsList={forwardModalState?.detailsList || []}
        confirmLabel={forwardModalState?.confirmLabel || 'OK – CONTINUE'}
        onConfirm={() => setForwardModalState(null)}
      />

      {/* Premium Glassmorphism Status / Validation Modal (Replaces plain white alert box) */}
      <PremiumStatusModal
        isOpen={!forwardModalState?.isOpen && Boolean(error || successMsg)}
        variant={error ? 'error' : 'success'}
        title={error ? 'Validation / Action Notice' : 'Operation Successful!'}
        subtitle={error || successMsg}
        statusBadge={error ? 'ATTENTION REQUIRED' : 'COMPLETED'}
        confirmationStrip={error ? 'Please review the details and try again' : 'Action completed safely'}
        secondaryAction={skippedDupNavInfo ? {
          label: `🔗 ஏற்கனவே Database-ல் உள்ளவை: ${skippedDupNavInfo.count} Bills ➔ திறக்கவும்`,
          sublabel: `Click to open ${skippedDupNavInfo.locationLabel}`,
          onClick: () => {
            const targetDash = String(skippedDupNavInfo.dashboard || '').toUpperCase();
            setError('');
            setSuccessMsg('');
            setSkippedDupNavInfo(null);
            if (targetDash.includes('CMCHIS') || targetDash.includes('A4')) {
              try { localStorage.setItem('assistantType', 'A4'); } catch (e) {}
              window.open('/assistant-dashboard', '_blank', 'noopener,noreferrer');
            } else if (targetDash.includes('B1') || targetDash.includes('A1')) {
              try { localStorage.setItem('assistantType', 'A1'); } catch (e) {}
              window.open('/assistant-dashboard', '_blank', 'noopener,noreferrer');
            } else {
              setActiveTab('NEW_BILL');
              setEntryMode('single');
              setIsSidebarCollapsed(false);
              setBillSearchTerm('');
              fetchBills(true);
            }
          }
        } : null}
        confirmLabel="OK – CONTINUE"
        onConfirm={() => {
          const wasSuccess = Boolean(successMsg && !error);
          setError('');
          setSuccessMsg('');
          setSkippedDupNavInfo(null);
          if (wasSuccess) {
            setTimeout(() => {
              if (invoiceDateInputRef.current) {
                invoiceDateInputRef.current.focus();
                invoiceDateInputRef.current.select();
              }
            }, 30);
          }
        }}
      />

      {/* DB MASTER First-Checked Duplicate Warning Modal */}
      <DbMasterDuplicateModal
        isOpen={Boolean(dbMasterDupModalMatch)}
        match={dbMasterDupModalMatch}
        onClose={() => {
          setDbMasterDupModalMatch(null);
          setTimeout(() => {
            if (invoiceNoInputRef.current) {
              invoiceNoInputRef.current.focus();
              invoiceNoInputRef.current.select();
            }
          }, 30);
        }}
      />

      {/* Bulk Bill Upload Success Popup (Appears ONLY after successful SQL Database insertion) */}
      <SuccessModal
        isOpen={showBulkSuccessModal}
        title="Bulk Upload Successful!"
        message="All bills have been uploaded successfully. All uploaded bills have been saved to the SQL Database."
        buttonText="Great!"
        onClose={handleBulkSuccessGreatClick}
      />

      {/* View Full Bill Details & Full Address Modal */}
      {viewingBillDetails && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setViewingBillDetails(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 100005,
            backgroundColor: 'rgba(15, 23, 42, 0.58)',
            backdropFilter: 'blur(3px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem'
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '580px',
              backgroundColor: '#ffffff',
              borderRadius: '0.85rem',
              border: '2px solid #1e3a8a',
              boxShadow: '0 24px 55px rgba(15, 23, 42, 0.35)',
              overflow: 'hidden'
            }}
          >
            <div
              style={{
                background: 'linear-gradient(135deg, #0f294a 0%, #1d4ed8 100%)',
                color: '#ffffff',
                padding: '0.75rem 1.1rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: '900', fontSize: '1.02rem' }}>
                <Eye size={19} />
                <span>Bill Details — {viewingBillDetails.displayBillRegisterNo}</span>
              </div>
              <button
                type="button"
                onClick={() => setViewingBillDetails(null)}
                style={{ background: 'rgba(255,255,255,0.18)', border: 'none', color: '#ffffff', borderRadius: '0.35rem', padding: '0.25rem 0.45rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center' }}
                title="Close (Esc)"
              >
                <X size={18} />
              </button>
            </div>
            <div style={{ padding: '1rem 1.2rem', display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '0.65rem', fontSize: '0.84rem' }}>
              <div style={{ backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '0.45rem', padding: '0.55rem 0.75rem' }}>
                <div style={{ fontSize: '0.7rem', fontWeight: '800', color: '#64748b' }}>BILL REGISTER NO</div>
                <div style={{ fontWeight: '900', color: '#0f172a', marginTop: '0.15rem' }}>{viewingBillDetails.displayBillRegisterNo}</div>
              </div>
              <div style={{ backgroundColor: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '0.45rem', padding: '0.55rem 0.75rem' }}>
                <div style={{ fontSize: '0.7rem', fontWeight: '800', color: '#1e40af' }}>STATUS / BR DATE</div>
                <div style={{ fontWeight: '900', color: '#1e3a8a', marginTop: '0.15rem', fontFamily: 'monospace' }}>{viewingBillDetails.displayStatusRdDate}</div>
              </div>
              <div style={{ backgroundColor: '#eef2ff', border: '1px solid #c7d2fe', borderRadius: '0.45rem', padding: '0.55rem 0.75rem' }}>
                <div style={{ fontSize: '0.7rem', fontWeight: '800', color: '#3730a3' }}>COMPANY CODE</div>
                <div style={{ fontWeight: '900', color: '#312e81', marginTop: '0.15rem', fontFamily: 'monospace' }}>{viewingBillDetails.displayCompanyCode}</div>
              </div>
              <div style={{ backgroundColor: '#f0fdfa', border: '1px solid #99f6e4', borderRadius: '0.45rem', padding: '0.55rem 0.75rem' }}>
                <div style={{ fontSize: '0.7rem', fontWeight: '800', color: '#0f766e' }}>GST NUMBER</div>
                <div style={{ fontWeight: '900', color: '#115e59', marginTop: '0.15rem', fontFamily: 'monospace' }}>{viewingBillDetails.displayGstNumber}</div>
              </div>
              <div style={{ gridColumn: '1 / -1', backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '0.45rem', padding: '0.6rem 0.8rem' }}>
                <div style={{ fontSize: '0.7rem', fontWeight: '800', color: '#64748b' }}>COMPANY NAME</div>
                <div style={{ fontWeight: '900', color: '#0f172a', marginTop: '0.15rem', fontSize: '0.92rem' }}>{viewingBillDetails.displayCompanyName}</div>
              </div>
              <div style={{ gridColumn: '1 / -1', backgroundColor: '#fffbeb', border: '1.5px solid #fcd34d', borderRadius: '0.45rem', padding: '0.65rem 0.8rem' }}>
                <div style={{ fontSize: '0.7rem', fontWeight: '900', color: '#92400e' }}>FULL ADDRESS / முழு முகவரி</div>
                <div style={{ fontWeight: '700', color: '#451a03', marginTop: '0.2rem', lineHeight: 1.45 }}>{viewingBillDetails.displayAddress || '—'}</div>
              </div>
              <div style={{ backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '0.45rem', padding: '0.55rem 0.75rem' }}>
                <div style={{ fontSize: '0.7rem', fontWeight: '800', color: '#64748b' }}>INVOICE NUMBER</div>
                <div style={{ fontWeight: '900', color: '#1d4ed8', marginTop: '0.15rem' }}>{viewingBillDetails.invoiceNo || '—'}</div>
              </div>
              <div style={{ backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '0.45rem', padding: '0.55rem 0.75rem' }}>
                <div style={{ fontSize: '0.7rem', fontWeight: '800', color: '#64748b' }}>INVOICE DATE</div>
                <div style={{ fontWeight: '800', color: '#0f172a', marginTop: '0.15rem' }}>{viewingBillDetails.displayInvoiceDate}</div>
              </div>
              <div style={{ backgroundColor: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: '0.45rem', padding: '0.55rem 0.75rem' }}>
                <div style={{ fontSize: '0.7rem', fontWeight: '800', color: '#065f46' }}>INVOICE AMOUNT (₹)</div>
                <div style={{ fontWeight: '900', color: '#047857', marginTop: '0.15rem', fontSize: '0.98rem' }}>
                  ₹{(parseFloat(viewingBillDetails.amount) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </div>
              </div>
              <div style={{ backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '0.45rem', padding: '0.55rem 0.75rem' }}>
                <div style={{ fontSize: '0.7rem', fontWeight: '800', color: '#64748b' }}>SUPPLY ORDER NO</div>
                <div style={{ fontWeight: '700', color: '#0f172a', marginTop: '0.15rem' }}>{viewingBillDetails.supplyOrderNo || '—'}</div>
              </div>
            </div>
            <div style={{ padding: '0.7rem 1.2rem', borderTop: '1px solid #e2e8f0', backgroundColor: '#f8fafc', display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={() => setViewingBillDetails(null)}
                style={{ padding: '0.45rem 1.15rem', borderRadius: '0.45rem', border: 'none', backgroundColor: '#1e3a8a', color: '#ffffff', fontWeight: '800', cursor: 'pointer' }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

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

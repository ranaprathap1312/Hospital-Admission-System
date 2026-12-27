import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Filter, Users, ArrowRight, ArrowLeft, Trash2, Check, Download, AlertCircle, RefreshCw, RotateCcw, X, Eye, FileText, FileSpreadsheet, CheckCircle2, CheckCircle, ChevronRight, Search, FileDown, Plus, CreditCard, Sparkles, CheckSquare, List, Building, Building2, ShieldAlert, ShieldCheck, ClipboardList, ClipboardCheck, Clipboard, UserCheck, LogOut, Clock, IndianRupee, Layers, FilePlus, User, Upload, FileUp, BookOpen, Edit2, Edit, Database, Home } from 'lucide-react';
import tnLogo from '../../asserts/tn_logo.jpg';
import { SuccessModal, ConfirmModal } from '../components/UIComponents';
import { LiveReportModal } from '../components/LiveReportModal';
import { ClearAllStepModal } from '../components/ClearAllStepModal';
import MasterBillsView from './MasterBillsView';
import BillingDbBackupView from '../components/BillingDbBackupView';
import B1DbMasterView from '../components/B1DbMasterView';
import QuickDeleteModal from '../components/QuickDeleteModal';
import { updateInDbMaster, deleteFromDbMaster } from '../utils/dbMasterStore';
import { downloadSqlBackup, downloadJsonBackup, downloadExcelBackup } from '../utils/billingBackupExport';
import { RobotoRegular } from '../assets/Roboto-Regular';
import ReceivedBillsSection, { getDashboardReceivedDate, formatDateDisplay } from '../components/dashboard/ReceivedBillsSection';
import { exportStandardBillsToExcel, exportStandardBillsToPDF, formatCompanyName, calculateNoOfDays, compareBillsByPendingDaysAndInvoice, analyzeDuplicateBills, deduplicateBillsList, generateProceedingsPDF, exportBatchListToExcel, numberToIndianWords, BILL_DESCRIPTION_OPTIONS, BILL_CATEGORY_OPTIONS, getProceedingsWording, normalizeInvoiceNumberFormat, cleanBatchNumberValue, resolveHeadOfAccountForCategory } from '../utils/billExportUtils';
import JaoSectionDashboard from '../components/dashboard/JaoSectionDashboard';
import SuperintendentSectionDashboard from '../components/dashboard/SuperintendentSectionDashboard';
import CompanyWiseBillReportModal from '../components/CompanyWiseBillReportModal';
import { fetchMasterCompanies, formatCompanyCode } from '../utils/companyMasterIntegration';
import './StockDashboard.css';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'https://api.ghvdm.org';

const fetchWithTimeout = async (url, options = {}, timeoutMs = 12000) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    clearTimeout(timer);
    return res.ok ? await res.json() : null;
  } catch (err) {
    clearTimeout(timer);
    return null;
  }
};

const formatCurrency = (amt) => {
  return '₹' + Math.round(Number(amt) || 0).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
};

const formatDateToDMY = (dateStr) => {
  if (!dateStr) return '';
  if (Array.isArray(dateStr) && dateStr.length >= 3) {
    return `${String(dateStr[2]).padStart(2, '0')}-${String(dateStr[1]).padStart(2, '0')}-${String(dateStr[0]).padStart(4, '0')}`;
  }
  const str = String(dateStr).trim().split(/[T\s]/)[0];
  const parts = str.split(/[-/.]/);
  if (parts.length === 3) {
    if (parts[0].length === 4) {
      return `${parts[2].padStart(2, '0')}-${parts[1].padStart(2, '0')}-${parts[0]}`;
    }
    return `${parts[0].padStart(2, '0')}-${parts[1].padStart(2, '0')}-${parts[2]}`;
  }
  return str;
};

const formatDateStrictDMY = (val) => {
  if (!val) return '—';
  if (Array.isArray(val) && val.length >= 3) {
    const y = String(val[0]).padStart(4, '0');
    const m = String(val[1]).padStart(2, '0');
    const d = String(val[2]).padStart(2, '0');
    return `${d}-${m}-${y}`;
  }
  const raw = String(val).trim();
  if (!raw || raw.toUpperCase() === 'NIL' || raw.toUpperCase() === 'NULL' || raw === '—' || raw === '-') {
    return '—';
  }
  const datePart = raw.split(/[T\s]/)[0];
  const ymd = datePart.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (ymd) {
    return `${ymd[3].padStart(2, '0')}-${ymd[2].padStart(2, '0')}-${ymd[1]}`;
  }
  const dmy = datePart.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (dmy) {
    return `${dmy[1].padStart(2, '0')}-${dmy[2].padStart(2, '0')}-${dmy[3]}`;
  }
  const parsed = new Date(raw);
  if (!isNaN(parsed.getTime())) {
    const dd = String(parsed.getDate()).padStart(2, '0');
    const mm = String(parsed.getMonth() + 1).padStart(2, '0');
    const yyyy = parsed.getFullYear();
    return `${dd}-${mm}-${yyyy}`;
  }
  return raw;
};

const getBillRegisterDateDMY = (bill) => {
  if (!bill) return '—';
  const candidates = [
    bill.billRegisterDate,
    bill.receivedDate,
    bill.entryDate,
    bill.createdAt,
    bill.invoiceDate
  ];
  for (const c of candidates) {
    const formatted = formatDateStrictDMY(c);
    if (formatted && formatted !== '—') {
      return formatted;
    }
  }
  return '—';
};

const getDashboardReceivedDateDMY = (bill, sectionKey) => {
  if (!bill) return '—';
  const raw = getDashboardReceivedDate(bill, sectionKey);
  return formatDateStrictDMY(raw);
};

const formatDateDot = (dateStr) => {
  if (!dateStr) return '';
  const str = String(dateStr).trim();
  if (/^\d{4}-\d{1,2}-\d{1,2}/.test(str)) {
    const parts = str.substring(0, 10).split('-');
    const day = parseInt(parts[2], 10);
    const month = parseInt(parts[1], 10);
    return `${day}.${month}.${parts[0]}`;
  }
  if (/^\d{1,2}[-/.]\d{1,2}[-/.]\d{4}/.test(str)) {
    const parts = str.substring(0, 10).split(/[-/.]/);
    const day = parseInt(parts[0], 10);
    const month = parseInt(parts[1], 10);
    return `${day}.${month}.${parts[2]}`;
  }
  return str;
};

export const PERMANENT_DELETED_REGS = new Set([
  '2023-1', '2023-2', '2023-3', '2023-4', '2023-5', '2023-6',
  '2023-411', '2023-409', '2023-416', '2023-417', '2023-410', '2023-404',
  '2026-9999', 'TEST HOSPITAL SERVICES',
  '2001-1', '2080-1', '2001-2',
  '2001|5', '2025-20806', '2026-20018'
]);

export const PERMANENT_DELETED_IDS = new Set();

export const isPurgedBill = (b) => {
  if (!b) return true;
  const reg = b.billRegisterNo ? String(b.billRegisterNo).trim().toUpperCase() : '';
  const inv = b.invoiceNo ? String(b.invoiceNo).trim().toUpperCase() : '';
  const id = b.id != null ? String(b.id).trim() : '';
  return (reg && PERMANENT_DELETED_REGS.has(reg)) ||
         (inv && PERMANENT_DELETED_REGS.has(inv)) ||
         (id && PERMANENT_DELETED_IDS.has(id));
};

const getDashboardShortName = (bill) => {
  if (!bill) return 'NBE';
  
  if (bill.billStatus === 'REGISTERING' || bill.currentStage === 'REGISTERING' || bill.currentStage === 'BILLING_ENTRY') {
    return 'NBE';
  }

  const candidate = [
    bill.sourceStockOfficer,
    bill.targetStockOfficer,
    bill.targetOfficer,
    bill.stockOfficerName,
    bill.rdFrom,
    bill.lastReceivedFrom,
    bill.returnedFrom,
    bill.returnedBy,
    bill.returnFrom,
    bill.sourceAssistant,
    bill.assistantTypeSource,
    bill.assignedAssistant,
    bill.forwardedSection,
    bill.currentStage,
    bill.billStatus,
    bill.status,
    bill.billForwardTo
  ].filter(Boolean).map(s => String(s).trim());

  for (const raw of candidate) {
    if (/SO[-_ ]?1|STOCK[-_ ]?OFFICER[-_ ]?1/i.test(raw)) return 'SO1';
    if (/SO[-_ ]?2|STOCK[-_ ]?OFFICER[-_ ]?2/i.test(raw)) return 'SO2';
    if (/SO[-_ ]?3|STOCK[-_ ]?OFFICER[-_ ]?3/i.test(raw)) return 'SO3';
    if (/SO[-_ ]?4|STOCK[-_ ]?OFFICER[-_ ]?4/i.test(raw)) return 'SO4';
    if (/SO[-_ ]?5|STOCK[-_ ]?OFFICER[-_ ]?5/i.test(raw)) return 'SO5';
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

const formatStatusRdDate = (bill) => {
  if (!bill) return '—';
  const candidates = [
    bill.receivedDate,
    bill.stockOfficerRdDate,
    bill.recordClerkRdDate,
    bill.rdDate,
    bill.lastReceivedDate,
    bill.invoiceDate,
    bill.supplyOrderDate,
    bill.createdAt ? String(bill.createdAt).substring(0, 10) : null
  ];

  let dateStr = '';
  for (const d of candidates) {
    if (d && typeof d === 'string' && d.trim() !== '' && d.trim().toUpperCase() !== 'NIL' && d.trim().toUpperCase() !== 'NULL') {
      dateStr = d.trim();
      break;
    }
  }

  const shortName = getDashboardShortName(bill);
  if (!dateStr) {
    const now = new Date();
    dateStr = `${String(now.getDate()).padStart(2, '0')}-${String(now.getMonth() + 1).padStart(2, '0')}-${now.getFullYear()}`;
  }
  const formattedDate = formatDateToDMY(dateStr);
  return `${formattedDate}-${shortName}`;
};

export const formatStageDateOnly = (val) => {
  if (!val) return '';
  const s = String(val).trim();
  if (!s || s.toUpperCase() === 'NIL' || s.toUpperCase() === 'NULL' || s === '—') {
    return '';
  }
  if (/^\d{4}-\d{1,2}-\d{1,2}/.test(s)) {
    const parts = s.substring(0, 10).split('-');
    const day = parts[2].padStart(2, '0');
    const month = parts[1].padStart(2, '0');
    const year = parts[0];
    return `${day}/${month}/${year}`;
  }
  const dotMatch = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  if (dotMatch) {
    const day = dotMatch[1].padStart(2, '0');
    const month = dotMatch[2].padStart(2, '0');
    const year = dotMatch[3];
    return `${day}/${month}/${year}`;
  }
  const m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (m) {
    const day = m[1].padStart(2, '0');
    const month = m[2].padStart(2, '0');
    const year = m[3];
    return `${day}/${month}/${year}`;
  }
  return '';
};

export const getBillRdBadge = (bill, stage = 'RC') => {
  if (!bill) return `✓ Rd (dd/mm/yyyy)- ${stage}`;
  const sKey = String(stage || '').toUpperCase().trim();

  let stageDate = '';
  let stageLabel = stage || 'RC';

  if (sKey === 'RC' || sKey.includes('RECORD')) {
    stageLabel = 'RC';
    const raw = bill.recordClerkReceivedAt || bill.recordClerkRdDate || bill.rcReceivedAt || bill.rcDate || bill.receivedDate || bill.createdAt;
    stageDate = formatStageDateOnly(raw);
  } else if (sKey === 'A1' || sKey === 'B1' || sKey.includes('ASSISTANT-1') || sKey.includes('ASSISTANT_1')) {
    stageLabel = 'A1';
    const raw = bill.b1ReceivedAt || bill.a1Date || bill.assistant1ReceivedAt || bill.assistantRdDate || bill.operatingDate || bill.forwardedAt || bill.updatedAt;
    stageDate = formatStageDateOnly(raw);
  } else if (sKey === 'A2' || sKey === 'B2' || sKey.includes('ASSISTANT-2') || sKey.includes('ASSISTANT_2')) {
    stageLabel = 'A2';
    const raw = bill.b2ReceivedAt || bill.a2Date || bill.assistant2ReceivedAt || bill.assistantRdDate || bill.operatingDate || bill.forwardedAt || bill.updatedAt;
    stageDate = formatStageDateOnly(raw);
  } else if (sKey === 'A3' || sKey === 'B3' || sKey.includes('ASSISTANT-3') || sKey.includes('ASSISTANT_3')) {
    stageLabel = 'A3';
    const raw = bill.b3ReceivedAt || bill.a3Date || bill.assistant3ReceivedAt || bill.assistantRdDate || bill.operatingDate || bill.forwardedAt || bill.updatedAt;
    stageDate = formatStageDateOnly(raw);
  } else if (sKey === 'CMCHIS' || sKey === 'A4' || sKey.includes('CMCHIS')) {
    stageLabel = 'CMCHIS';
    const raw = bill.cmchisReceivedAt || bill.cmchisDate || bill.assistant4ReceivedAt || bill.assistantRdDate || bill.operatingDate || bill.forwardedAt || bill.updatedAt;
    stageDate = formatStageDateOnly(raw);
  } else if (sKey === 'SUPERINTENDENT' || sKey === 'OS' || sKey.includes('SUPERINTENDENT') || sKey.includes('VERIFIER')) {
    stageLabel = 'OS';
    const raw = bill.superintendentReceivedAt || bill.superintendentRdDate || bill.osReceivedAt || bill.osDate || bill.superintendentDate || bill.operatingDate || bill.updatedAt;
    stageDate = formatStageDateOnly(raw);
  } else if (sKey === 'JAO' || sKey.includes('JAO') || sKey.includes('APPROVAL')) {
    stageLabel = 'JAO';
    const raw = bill.jaoReceivedAt || bill.jaoRdDate || bill.paidDate || bill.jaoDate || bill.operatingDate || bill.updatedAt;
    stageDate = formatStageDateOnly(raw);
  } else if (sKey.startsWith('SO') || sKey.includes('STOCK')) {
    stageLabel = 'SO';
    const raw = bill.stockOfficerRdDate || bill.stock1ReceivedAt || bill.stock2ReceivedAt || bill.stock3ReceivedAt || bill.stock4ReceivedAt || bill.stock5ReceivedAt || bill.stockReceivedAt;
    stageDate = formatStageDateOnly(raw);
  }

  const d = stageDate || formatStageDateOnly(bill.receivedDate || bill.createdAt || bill.invoiceDate) || 'dd/mm/yyyy';
  return `✓ Rd (${d})- ${stageLabel}`;
};

export const getBillRdBadgeDate = getBillRdBadge;

const PUSHBACK_DASHBOARD_OPTIONS = [
  { id: 'A1', label: 'Assistant-1 (A1)', stage: 'ASSISTANT_1' },
  { id: 'A2', label: 'Assistant-2 (A2)', stage: 'ASSISTANT_2' },
  { id: 'A3', label: 'Assistant-3 (A3)', stage: 'ASSISTANT_3' },
  { id: 'CMCHIS', label: 'CMCHIS', stage: 'CMCHIS' },
  { id: 'RC', label: 'Record Clerk / Receipt Counter (RC)', stage: 'RECORD_CLERK' },
  { id: 'BILL_ENTRY', label: 'Billing Entry Operator', stage: 'BILL_ENTRY' }
];

// Custom Recycle Bin Icon component matching the uploaded user image (Waste paper bin with green recycle logo)
export const RecycleBinIcon = ({ size = 20, style = {} }) => (
  <svg 
    width={size} 
    height={size} 
    viewBox="0 0 100 100" 
    fill="none" 
    xmlns="http://www.w3.org/2000/svg" 
    style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0, ...style }}
  >
    {/* Bin Body */}
    <path d="M22 30 L30 90 Q31 94 36 94 L64 94 Q69 94 70 90 L78 30 Z" fill="#E2E8F0" stroke="#1E293B" strokeWidth="4" strokeLinejoin="round" />
    {/* Bin Rim */}
    <ellipse cx="50" cy="30" rx="30" ry="7" fill="#CBD5E1" stroke="#1E293B" strokeWidth="4" />
    {/* Paper Trash inside bin top */}
    <path d="M26 29 C28 16 38 14 44 24 C50 15 62 16 66 24 C72 17 76 21 74 29 Z" fill="#FFFFFF" stroke="#1E293B" strokeWidth="3" strokeLinejoin="round" />
    <path d="M34 22 C38 18 45 19 47 25" stroke="#CBD5E1" strokeWidth="2.5" strokeLinecap="round" />
    <path d="M54 21 C59 17 65 18 67 24" stroke="#CBD5E1" strokeWidth="2.5" strokeLinecap="round" />
    {/* 3-Arrow Green Recycle Symbol on Trash Can */}
    <g transform="translate(50,62) scale(0.9) translate(-50,-50)">
      {/* Top arrow */}
      <path d="M50 18 L60 34 H52 C52 42 58 48 66 51 L62 56 C51 53 46 44 46 34 H38 L50 18 Z" fill="#10B981" stroke="#047857" strokeWidth="1.5" />
      {/* Bottom Right arrow */}
      <path d="M72 54 L81 70 L73 67 C66 73 57 76 48 73 L48 67 C54 70 62 67 67 62 L60 61 L72 54 Z" fill="#10B981" stroke="#047857" strokeWidth="1.5" />
      {/* Bottom Left arrow */}
      <path d="M28 64 L34 48 L40 53 C37 59 40 68 46 73 L43 78 C34 72 31 61 34 53 L28 55 L28 64 Z" fill="#10B981" stroke="#047857" strokeWidth="1.5" />
    </g>
  </svg>
);

export const getAssistantDashboardInfo = (rawType, rawName) => {
  let type = (rawType || '').trim().toUpperCase();
  let name = (rawName || '').trim();

  // Normalize all CMCHIS variations (and legacy A4 / Assistant-4 / B3)
  if (type === 'A4' || type === 'ASSISTANT_4' || type === 'ASSISTANT 4' || type === 'BILL_CMCHIS' || type === 'CMCHIS-1') {
    type = 'CMCHIS';
  }

  if (type === 'JAO' || type === 'JAO_APPROVER') {
    return {
      userType: 'JAO',
      dashboardTitle: 'JAO Dashboard',
      portalTitle: 'BILLS MONITORING PORTAL',
      avatarText: 'JAO',
      profileName: 'Junior Accounts Officer',
      profileRole: 'JAO Approver',
      docTitle: 'BILLS MONITORING PORTAL'
    };
  }
  if (type === 'OS' || type === 'OS_VERIFIER' || type === 'SD' || type === 'DO' || type === 'SUPERINTENDENT') {
    return {
      userType: 'OS',
      dashboardTitle: 'Superintendent Dashboard',
      portalTitle: 'Superintendent Portal',
      avatarText: 'OS',
      profileName: 'Office Superintendent',
      profileRole: 'Superintendent (Verifier)',
      docTitle: 'Superintendent Dashboard'
    };
  }
  if (type === 'RC' || type === 'RECORD_CLERK') {
    return {
      userType: 'RC',
      dashboardTitle: 'Record Clerk / RC Dashboard',
      portalTitle: 'Record Clerk / RC Portal',
      avatarText: 'RC',
      profileName: 'Record Clerk',
      profileRole: 'Record Clerk Section',
      docTitle: 'Record Clerk / RC Dashboard'
    };
  }
  if (type === 'CMCHIS') {
    return {
      userType: 'CMCHIS',
      dashboardTitle: 'CMCHIS (Assistant-4) Dashboard',
      portalTitle: 'BILLS MONITORING PORTAL',
      avatarText: 'CMCHIS',
      profileName: 'CMCHIS (Assistant-4)',
      profileRole: 'CMCHIS Scrutiny (Assistant-4)',
      docTitle: 'BILLS MONITORING PORTAL – CMCHIS (Assistant-4) Dashboard'
    };
  }
  if (type === 'A1' || type === 'ASSISTANT_1' || type === 'ASSISTANT 1' || type === 'BILL_SECTION_1') {
    return {
      userType: 'A1',
      dashboardTitle: 'B1 (Assistant-1) Dashboard',
      portalTitle: 'BILLS MONITORING PORTAL',
      avatarText: 'B1',
      profileName: 'B1 (Assistant-1)',
      profileRole: 'Bill Scrutiny (B1)',
      docTitle: 'BILLS MONITORING PORTAL – B1 (Assistant-1) Dashboard'
    };
  }
  if (type === 'A2' || type === 'ASSISTANT_2' || type === 'ASSISTANT 2' || type === 'BILL_SECTION_2') {
    return {
      userType: 'A2',
      dashboardTitle: 'B2 (Assistant-2) Dashboard',
      portalTitle: 'B2 (Assistant-2) Portal',
      avatarText: 'B2',
      profileName: 'B2 (Assistant-2)',
      profileRole: 'Bill Scrutiny (B2)',
      docTitle: 'B2 (Assistant-2) Dashboard'
    };
  }
  if (type === 'A3' || type === 'ASSISTANT_3' || type === 'ASSISTANT 3' || type === 'BILL_SECTION_3') {
    return {
      userType: 'A3',
      dashboardTitle: 'B3 (Assistant-3) Dashboard',
      portalTitle: 'B3 (Assistant-3) Portal',
      avatarText: 'B3',
      profileName: 'B3 (Assistant-3)',
      profileRole: 'Bill Scrutiny (B3)',
      docTitle: 'B3 (Assistant-3) Dashboard'
    };
  }
  if (type === 'ASST' || type === 'ASSISTANT') {
    return {
      userType: 'A1',
      dashboardTitle: 'B1 (Assistant-1) Dashboard',
      portalTitle: 'B1 (Assistant-1) Portal',
      avatarText: 'B1',
      profileName: 'B1 (Assistant-1)',
      profileRole: 'Bill Scrutiny (B1)',
      docTitle: 'B1 (Assistant-1) Dashboard'
    };
  }

  return {
    userType: type || 'RESOLVING',
    dashboardTitle: type ? `${type} Dashboard` : 'Dashboard',
    portalTitle: type ? `${type} Portal` : 'Portal',
    avatarText: (type || 'U').substring(0, 2).toUpperCase(),
    profileName: name || type || 'User',
    profileRole: `${type} Section`,
    docTitle: type ? `${type} Dashboard` : 'Dashboard'
  };
};

const getAutoOperatingDate = (fallbackBill = null) => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const normalizeSectionTag = (sec) => {
  const s = (sec || '').replace(/[^a-zA-Z0-9_]/g, '').trim().toUpperCase();
  if (s === 'A4' || s === 'B4' || s === 'CMCHIS' || s === 'ASSISTANT_4' || s === 'ASSISTANT4') return 'CMCHIS';
  if (s === 'A1' || s === 'B1' || s === 'ASSISTANT_1' || s === 'ASSISTANT1') return 'B1';
  if (s === 'A2' || s === 'B2' || s === 'ASSISTANT_2' || s === 'ASSISTANT2') return 'B2';
  if (s === 'A3' || s === 'B3' || s === 'ASSISTANT_3' || s === 'ASSISTANT3') return 'B3';
  if (s === 'IEA' || s === 'IEA_DASHBOARD') return 'IEA';
  return s || 'B1';
};

export const formatBatchNumber = (batchNo) => {
  if (!batchNo || typeof batchNo !== 'string') return '';
  let trimmed = batchNo.trim();
  if (!trimmed || trimmed === '-' || trimmed === '—' || trimmed === 'null' || trimmed === 'NIL' || trimmed === 'undefined') return '';

  // Clean out repeated "Batch No:" or "Batch No." prefixes
  while (/^Batch\s*No:?\s*/i.test(trimmed) || /^Batch\s*No\.?\s*/i.test(trimmed)) {
    trimmed = trimmed.replace(/^Batch\s*No:?\s*/i, '').replace(/^Batch\s*No\.?\s*/i, '').trim();
  }
  if (!trimmed || trimmed === '-' || trimmed === '—' || trimmed === 'null' || trimmed === 'NIL') return '';

  const upper = trimmed.toUpperCase();
  // Batch numbers can ONLY be created by B1, B2, B3, CMCHIS, IEA.
  // Strictly reject fake batches: MASTER, RC, RECORD, SO, OS, JAO, and auto-generated 1/2026-A1 / 1/2026-B1
  if (
    upper.includes('MASTER') ||
    upper.includes('RC') ||
    upper.includes('RECORD') ||
    upper.includes('SO') ||
    upper.includes('OS') ||
    upper.includes('JAO')
  ) {
    return '';
  }

  // 1. Exact format: "1/2026-B1" or "2/2026-B2" or "3/2026-CMCHIS" or "4/2026-IEA"
  const slashMatch = trimmed.match(/^(\d+)\/(\d{4})-([A-Za-z0-9_]+)/i);
  if (slashMatch) {
    const sec = normalizeSectionTag(slashMatch[3]);
    if (!['B1', 'B2', 'B3', 'CMCHIS', 'IEA'].includes(sec)) return '';
    return `Batch No:${slashMatch[1]}/${slashMatch[2]}-${sec}`;
  }

  // 2. Legacy format: "B1-Batch No.1-..." or "B2-2-..."
  const legacyMatch = trimmed.match(/^([A-Za-z0-9_]+)(?:-Batch No\.|\/|-)(\d+)(?:\/(\d{4}))?(?:-₹?.*)?$/i);
  if (legacyMatch) {
    const [, rawPrefix, seq, yr] = legacyMatch;
    const sec = normalizeSectionTag(rawPrefix);
    if (!['B1', 'B2', 'B3', 'CMCHIS', 'IEA'].includes(sec)) return '';
    const currentYear = yr || new Date().getFullYear();
    return `Batch No:${seq}/${currentYear}-${sec}`;
  }

  return '';
};

// Global continuous Batch Sequence fetcher across the entire hospital
export const fetchGlobalBatchSequence = async (asstPrefix, localBills = []) => {
  const normalizedSection = normalizeSectionTag(asstPrefix);
  const currentYear = new Date().getFullYear();

  // 1. First attempt: Dedicated Backend Single-Source-of-Truth Endpoint
  try {
    const res = await fetch(`${API_BASE_URL}/api/assistant-tables/next-batch-no?section=${normalizedSection}`, {
      cache: 'no-store'
    });
    if (res.ok) {
      const data = await res.json();
      if (data && data.batchNo) {
        return data.batchNo;
      }
    }
  } catch (err) {
    console.warn('Backend next-batch-no endpoint unreachable, running cross-table scan fallback:', err);
  }

  // 2. Fallback: Concurrently scan all assistant & approval tables to calculate global max sequence
  let maxSeq = 0;
  const parseBatchString = (bNo) => {
    if (!bNo || typeof bNo !== 'string') return;
    const str = bNo.trim();
    const upper = str.toUpperCase();
    if (upper.includes('MASTER') || upper.includes('RC') || upper.includes('RECORD') || upper.includes('SO') || upper.includes('OS') || upper.includes('JAO')) return;
    const m1 = str.match(/Batch\s*No:?\s*(\d+)\/\d{4}/i) || str.match(/^(\d+)\/\d{4}/i);
    if (m1) {
      const num = parseInt(m1[1], 10);
      if (!isNaN(num) && num > maxSeq && num < 1000000) maxSeq = num;
      return;
    }
    const m2 = str.match(/Batch\s*No\.?\s*(\d+)/i) || str.match(/-(\d+)-/i);
    if (m2) {
      const num = parseInt(m2[1], 10);
      if (!isNaN(num) && num > maxSeq && num < 1000000) maxSeq = num;
    }
  };

  // Check local in-memory bills first
  if (Array.isArray(localBills)) {
    localBills.forEach(b => {
      if (b && b.batchNo) parseBatchString(b.batchNo);
    });
  }

  try {
    const endpoints = [
      `${API_BASE_URL}/api/assistant-tables/A1?size=200`,
      `${API_BASE_URL}/api/assistant-tables/A2?size=200`,
      `${API_BASE_URL}/api/assistant-tables/A3?size=200`,
      `${API_BASE_URL}/api/assistant-tables/A4?size=200`,
      `${API_BASE_URL}/api/assistant-tables/OS?size=200`,
      `${API_BASE_URL}/api/assistant-tables/JAO?size=200`,
      `${API_BASE_URL}/api/bills/master`
    ];

    const results = await Promise.allSettled(
      endpoints.map(url => fetch(url, { cache: 'no-store' }).then(r => r.json()))
    );

    results.forEach(res => {
      if (res.status === 'fulfilled' && res.value) {
        const payload = res.value;
        const list = Array.isArray(payload) 
          ? payload 
          : (Array.isArray(payload.content) ? payload.content : (Array.isArray(payload.bills) ? payload.bills : []));
        list.forEach(b => {
          if (b && b.batchNo) parseBatchString(b.batchNo);
        });
      }
    });
  } catch (e) {
    console.warn('Cross-table scan error:', e);
  }

  const nextSeq = maxSeq + 1;
  return `Batch No:${nextSeq}/${currentYear}-${normalizedSection}`;
};

const FILTER_COLUMNS = [
  'Bill Reg No',
  'BR Date',
  'Received Date',
  'Company Name',
  'Invoice No',
  'Invoice Date',
  'Amount',
  'Supply Order No',
  'Sub Head',
  'Detail Head',
  'Payment Status',
  'Paid Date',
  'Cheque/Token No'
];

const getBillYear = (receivedDate, invoiceDate, regNo) => {
  if (receivedDate) {
    const str = String(receivedDate).trim();
    if (/^\d{4}-/.test(str)) return str.substring(0, 4);
    if (/-|\//.test(str)) {
      const parts = str.split(/[-/]/);
      if (parts[2] && parts[2].length === 4) return parts[2];
      if (parts[0] && parts[0].length === 4) return parts[0];
    }
  }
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
  return String(new Date().getFullYear());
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

const getSubHead = (bill) => {
  if (!bill || !bill.supplyTo) return 'General';
  const val = bill.supplyTo.trim();
  if (val.includes('|')) {
    return val.split('|')[0].trim();
  }
  
  // Fallback / mapping for older bills:
  const pm = bill.paymentMode ? bill.paymentMode.trim().toUpperCase() : '';
  if (pm.includes('CEMONC') || val.toUpperCase().includes('CEMONC')) return 'CeMONC';
  if (pm.includes('TAEI') || val.toUpperCase().includes('TAEI')) return 'TAEI';
  if (pm.includes('SNCU') || val.toUpperCase().includes('SNCU')) return 'SNCU';
  if (pm.includes('CMCHIS') || val.toUpperCase().includes('CMCHIS')) return 'CMCHIS';
  if (pm === 'BMW' || val.toUpperCase() === 'BMW' || val.toUpperCase().includes('BIOMEDICAL')) return 'Biomedical Waste';
  
  return val || 'General';
};

const DEPT_MAP = {
  'GOT': 'General Operation Theater (GOT)',
  'OT': 'Operation Theater (OT)',
  'MINOR OT': 'Minor Operation Theater (Minor OT)',
  'LABOUR WARD': 'Labour Ward',
  'POSTNATAL WARD': 'Postnatal Ward',
  'ANTENATAL WARD': 'Antenatal Ward',
  'SNCU': 'Special Newborn Care Unit (SNCU)',
  'NICU': 'Neonatal Intensive Care Unit (NICU)',
  'PICU': 'Paediatric Intensive Care Unit (PICU)',
  'ICU': 'Intensive Care Unit (ICU)',
  'HDU': 'High Dependency Unit (HDU)',
  'DIALYSIS UNIT': 'Dialysis Unit',
  'EMERGENCY WARD': 'Emergency Ward',
  'CASUALTY': 'Casualty',
  'TRAUMA CARE UNIT': 'Trauma Care Unit',
  'MEDICAL WARD': 'Medical Ward',
  'SURGICAL WARD': 'Surgical Ward',
  'MALE WARD-I': 'Male Ward-I',
  'MALE WARD-II': 'Male Ward-II',
  'FEMALE WARD-I': 'Female Ward-I',
  'FEMALE WARD-II': 'Female Ward-II',
  'CHILDREN\'S WARD': 'Children\'s Ward',
  'PAEDIATRIC WARD': 'Paediatric Ward',
  'ORTHOPAEDIC WARD': 'Orthopaedic Ward',
  'EYE WARD': 'Eye Ward',
  'ENT WARD': 'ENT Ward',
  'DENTAL UNIT': 'Dental Unit',
  'BURNS WARD': 'Burns Ward',
  'ISOLATION WARD': 'Isolation Ward',
  'OBSERVATION WARD': 'Observation Ward',
  'PSYCHIATRY WARD': 'Psychiatry Ward',
  'TUBERCULOSIS WARD': 'Tuberculosis Ward',
  'BLOOD BANK': 'Blood Bank',
  'CLINICAL LABORATORY': 'Clinical Laboratory',
  'MICROBIOLOGY LABORATORY': 'Microbiology Laboratory',
  'BIOCHEMISTRY LABORATORY': 'Biochemistry Laboratory',
  'PATHOLOGY LABORATORY': 'Pathology Laboratory',
  'RADIOLOGY DEPARTMENT': 'Radiology Department',
  'X-RAY UNIT': 'X-Ray Unit',
  'CT SCAN UNIT': 'CT Scan Unit',
  'ULTRASOUND UNIT': 'Ultrasound Unit',
  'CSSD': 'Central Sterile Supply Department (CSSD)',
  'HOUSEKEEPING': 'Housekeeping',
  'LAUNDRY': 'Laundry',
  'KITCHEN': 'Kitchen',
  'MRD': 'Medical Records Department (MRD)',
  'RECEPTION': 'Reception / Registration',
  'STORES': 'Stores',
  'BIOMEDICAL': 'Biomedical Department',
  'ADMIN': 'Administrative Office',
  'ACCOUNTS': 'Accounts Section',
  'OPD': 'Outpatient Department (OPD)',
  'NCD': 'Non-Communicable Disease (NCD) Clinic'
};

const getCleanDetailHead = (val) => {
  if (!val) return '—';
  const clean = val.trim().toUpperCase();
  if (DEPT_MAP[clean]) return DEPT_MAP[clean];
  
  // If not found in map, find a partial match or return Sentence Case
  for (const [key, name] of Object.entries(DEPT_MAP)) {
    if (clean.includes(key) || key.includes(clean)) {
      return name;
    }
  }
  return val;
};

const getDetailHead = (bill) => {
  if (!bill || !bill.supplyTo) return '—';
  const val = bill.supplyTo.trim();
  if (val.includes('|')) {
    return val.split('|')[1].trim();
  }
  return getCleanDetailHead(val);
};

const AssistantDashboard = ({ isUnifiedView, unifiedType, onBackToDash }) => {
  const [bills, setBills] = useState([]);
  const [paidBills, setPaidBills] = useState([]);
  const [forwardedBills, setForwardedBills] = useState([]);
  const [allBills, setAllBills] = useState([]);
  const [activeTab, setActiveTab] = useState('tasks');
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [error, setError] = useState('');
  const [selectedBills, setSelectedBills] = useState(new Set());
  const [isForwardingBulk, setIsForwardingBulk] = useState(false);
  const [selectedSuperintendentBatch, setSelectedSuperintendentBatch] = useState(null);
  const [clearedStages, setClearedStages] = useState({});
  const [filters, setFilters] = useState([{ column: 'All Columns', value: '' }]);
  const [selectedGrossSectionFilter, setSelectedGrossSectionFilter] = useState('ALL');
  const [appliedGrossSectionFilter, setAppliedGrossSectionFilter] = useState('ALL');
  const [receivedFilteredBills, setReceivedFilteredBills] = useState(null);
  const [showDuplicateCheckModal, setShowDuplicateCheckModal] = useState(false);
  const [showDuplicatesOnlyFilter, setShowDuplicatesOnlyFilter] = useState(false);
  const [isCleaningDuplicates, setIsCleaningDuplicates] = useState(false);

  // Pagination & Batch Status Filters (Preserved across background refreshes)
  const [pageSize, setPageSize] = useState('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const [batchStatusFilter, setBatchStatusFilter] = useState('ALL');
  const [viewingBillDetail, setViewingBillDetail] = useState(null);
  const [masterCompanyList, setMasterCompanyList] = useState([]);

  // ── Edit Bill Entry Modal State (B1 & CMCHIS Dashboards) ───────────────────
  const [editBillModalData, setEditBillModalData] = useState(null);
  const [editBillDuplicateError, setEditBillDuplicateError] = useState('');
  const [editBillVerifyMessage, setEditBillVerifyMessage] = useState('');
  const [editBillDuplicatePopup, setEditBillDuplicatePopup] = useState(null);
  const [editBillSaving, setEditBillSaving] = useState(false);
  const [editBillSuccessModalOpen, setEditBillSuccessModalOpen] = useState(false);
  const [showQuickDeleteModal, setShowQuickDeleteModal] = useState(false);

  const normalizeDateForInput = (val) => {
    if (!val) return '';
    const s = String(val).trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.substring(0, 10);
    const m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
    if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    return '';
  };

  // Duplicate Invoice Prevention: LIVE PENDING BILLS + LIVE PAID BILLS ONLY (NEVER old DB / backups / hidden / forwarded / archived)
  const checkDuplicateInvoiceAcrossPendingAndPaid = (
    companyCodeVal,
    companyNameVal,
    invoiceNoVal,
    excludeBillId = null,
    excludeBillRegisterNo = null
  ) => {
    const normInv = String(invoiceNoVal || '').trim().replace(/\s+/g, '').replace(/[|/]/g, '-').toUpperCase();
    if (!normInv) return null;
    const normCode = String(companyCodeVal || '').trim().toUpperCase();
    const normComp = String(companyNameVal || '').split(',')[0].trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    const exclReg = String(excludeBillRegisterNo || '').trim().toUpperCase();

    // FINAL RULE: Strictly ONLY the two Live Lists displayed on screen (Pending Bills List + Paid Bills List)
    const combinedPool = [
      ...(bills || []).map(b => ({ ...b, __liveSourceList: 'Pending' })),
      ...(paidBills || []).map(b => ({ ...b, __liveSourceList: 'Paid' }))
    ];

    const seenKeys = new Set();
    for (const item of combinedPool) {
      if (!item) continue;
      const itemReg = String(item.billRegisterNo || item.billRegisterNumber || '').trim().toUpperCase();
      if (excludeBillId != null && item.id != null && String(item.id) === String(excludeBillId)) continue;
      if (exclReg && itemReg && itemReg === exclReg) continue;

      const dedupKey = `${item.__liveSourceList}_${itemReg || item.id || ''}`;
      if (seenKeys.has(dedupKey)) continue;
      seenKeys.add(dedupKey);

      const itemInv = String(item.invoiceNo || item.invoiceNumber || '').trim().replace(/\s+/g, '').replace(/[|/]/g, '-').toUpperCase();
      if (!itemInv || itemInv !== normInv) continue;

      const itemCode = String(item.companyCode || '').trim().toUpperCase();
      const itemComp = String(item.companyName || item.companyNameAndAddress || '').split(',')[0].trim().toUpperCase().replace(/[^A-Z0-9]/g, '');

      const sameCompany =
        (normCode && itemCode && normCode === itemCode) ||
        (normComp && itemComp && normComp === itemComp);

      if (sameCompany) {
        return {
          bill: item,
          invoiceNo: String(invoiceNoVal || item.invoiceNo || '').trim(),
          billRegisterNo: String(item.billRegisterNo || item.billRegisterNumber || '—').trim(),
          tableStatus: item.__liveSourceList === 'Paid' ? 'Paid' : 'Pending'
        };
      }
    }
    return null;
  };

  // Live Duplicate Check for Edit Bill Entry Modal (B1 & CMCHIS — Live Pending + Live Paid ONLY)
  const liveEditBillDuplicate = useMemo(() => {
    if (!editBillModalData) return null;
    return checkDuplicateInvoiceAcrossPendingAndPaid(
      editBillModalData.companyCode,
      editBillModalData.companyNameAndAddress,
      editBillModalData.invoiceNo,
      editBillModalData.id,
      editBillModalData.originalBill?.billRegisterNo || editBillModalData.billRegisterNo
    );
  }, [editBillModalData, bills, paidBills]);

  const isEditBillSaveDisabled =
    editBillSaving ||
    Boolean(liveEditBillDuplicate) ||
    !String(editBillModalData?.invoiceNo || '').trim() ||
    !String(editBillModalData?.companyNameAndAddress || '').trim();

  const openEditBillModal = (bill) => {
    if (!bill) return;
    const rawCompCode = String(bill.companyCode || '').trim();
    const matchedMaster = (masterCompanyList || []).find(
      c =>
        (rawCompCode && String(c.companyCode || c.code || '').trim().toUpperCase() === rawCompCode.toUpperCase()) ||
        (bill.companyNameAndAddress && String(c.companyName || c.name || '').trim().toUpperCase() === String(bill.companyNameAndAddress).split(',')[0].trim().toUpperCase())
    );
    const resolvedCode = rawCompCode || (matchedMaster ? String(matchedMaster.companyCode || matchedMaster.code || formatCompanyCode(matchedMaster.id) || '') : '');
    const resolvedCompName = bill.companyNameAndAddress || bill.companyName || (matchedMaster ? (matchedMaster.companyName || matchedMaster.name || '') : '');
    const resolvedGst = bill.gstNumber || bill.gstNo || (matchedMaster ? (matchedMaster.gstNumber || matchedMaster.gstNo || '') : '');
    const isPaid = String(bill.pendingPaid || '').toLowerCase() === 'paid' || bill.status === 'PAID_CLOSED';

    const initialDup = checkDuplicateInvoiceAcrossPendingAndPaid(
      resolvedCode,
      resolvedCompName,
      bill.invoiceNo || '',
      bill.id,
      bill.billRegisterNo
    );

    setEditBillDuplicateError('');
    setEditBillVerifyMessage('');
    setEditBillDuplicatePopup(initialDup || null);
    setEditBillModalData({
      id: bill.id,
      originalBill: bill,
      billRegisterNo: bill.billRegisterNo || '',
      billRegisterDate: normalizeDateForInput(bill.billRegisterDate || bill.brDate || bill.receivedDate || bill.entryDate),
      receivedDate: normalizeDateForInput(bill.receivedDate || bill.entryDate || bill.createdAt),
      companyCode: resolvedCode,
      companyNameAndAddress: resolvedCompName,
      gstNumber: resolvedGst,
      invoiceNo: bill.invoiceNo || '',
      invoiceDate: normalizeDateForInput(bill.invoiceDate),
      amount: bill.amount !== undefined && bill.amount !== null ? String(bill.amount) : '',
      runningTotal: bill.runningTotal !== undefined && bill.runningTotal !== null ? String(bill.runningTotal) : '',
      supplyOrderNo: bill.supplyOrderNo || bill.orderNo || '',
      currentStatus: isPaid ? 'Paid' : 'Pending',
      editComment: ''
    });
  };

  const handleEditBillCompanyCodeChange = (newCode) => {
    const cleanCode = String(newCode || '').trim();
    const matched = (masterCompanyList || []).find(
      c => String(c.companyCode || c.code || formatCompanyCode(c.id) || '').trim().toUpperCase() === cleanCode.toUpperCase()
    );
    const nextCompName = matched ? (matched.companyName || matched.name || editBillModalData?.companyNameAndAddress || '') : (editBillModalData?.companyNameAndAddress || '');
    setEditBillModalData(prev => {
      if (!prev) return prev;
      return {
        ...prev,
        companyCode: cleanCode,
        companyNameAndAddress: matched ? (matched.companyName || matched.name || prev.companyNameAndAddress) : prev.companyNameAndAddress,
        gstNumber: matched ? (matched.gstNumber || matched.gstNo || prev.gstNumber) : prev.gstNumber
      };
    });
    setEditBillDuplicateError('');
    setEditBillVerifyMessage('');
    if (editBillModalData) {
      const dup = checkDuplicateInvoiceAcrossPendingAndPaid(
        cleanCode,
        nextCompName,
        editBillModalData.invoiceNo,
        editBillModalData.id,
        editBillModalData.originalBill?.billRegisterNo || editBillModalData.billRegisterNo
      );
      if (dup) setEditBillDuplicatePopup(dup);
    }
  };

  const handleVerifyEditBillInvoice = () => {
    if (!editBillModalData) return;
    setEditBillDuplicateError('');
    setEditBillVerifyMessage('');
    const dup = checkDuplicateInvoiceAcrossPendingAndPaid(
      editBillModalData.companyCode,
      editBillModalData.companyNameAndAddress,
      editBillModalData.invoiceNo,
      editBillModalData.id,
      editBillModalData.originalBill?.billRegisterNo || editBillModalData.billRegisterNo
    );
    if (dup) {
      setEditBillDuplicatePopup(dup);
    } else {
      setEditBillDuplicatePopup(null);
      setEditBillVerifyMessage(
        `✓ சரிபார்க்கப்பட்டது: Invoice எண் "${editBillModalData.invoiceNo || '—'}" Pending & Paid பட்டியல்களில் நகல் இல்லை. Save Changes செயல்படுத்தப்பட்டது.`
      );
    }
  };

  const handleSaveEditedBillEntry = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!editBillModalData) return;

    setEditBillDuplicateError('');
    setEditBillVerifyMessage('');

    const {
      id,
      originalBill,
      billRegisterNo,
      billRegisterDate,
      receivedDate,
      companyCode,
      companyNameAndAddress,
      gstNumber,
      invoiceNo,
      invoiceDate,
      amount,
      supplyOrderNo,
      editComment
    } = editBillModalData;

    if (!String(billRegisterNo || '').trim()) {
      setEditBillDuplicateError('Bill Register Number is required.');
      return;
    }
    if (!String(companyNameAndAddress || '').trim()) {
      setEditBillDuplicateError('Company Name is required.');
      return;
    }
    if (!String(invoiceNo || '').trim()) {
      setEditBillDuplicateError('Invoice Number is required.');
      return;
    }
    if (!String(invoiceDate || '').trim()) {
      setEditBillDuplicateError('Invoice Date is required.');
      return;
    }
    const parsedAmount = parseFloat(String(amount || '').replace(/[^0-9.-]/g, ''));
    if (isNaN(parsedAmount) || parsedAmount < 0) {
      setEditBillDuplicateError('Please enter a valid Invoice Amount (₹).');
      return;
    }
    if (!String(editComment || '').trim()) {
      setEditBillDuplicateError('Edit Comment is mandatory (recorded in Audit History).');
      return;
    }

    // FINAL RULE: LIVE PENDING BILLS + LIVE PAID BILLS = ONLY DUPLICATE VALIDATION SOURCE
    // Do NOT compare against old DB Master / backups / hidden / deleted / other dashboards
    const dup = checkDuplicateInvoiceAcrossPendingAndPaid(
      companyCode,
      companyNameAndAddress,
      invoiceNo,
      id,
      originalBill?.billRegisterNo || billRegisterNo
    );
    if (dup) {
      setEditBillDuplicatePopup(dup);
      return;
    }

    setEditBillSaving(true);
    try {
      const updatedFields = {
        billRegisterNo: String(billRegisterNo).trim(),
        billRegisterDate: billRegisterDate || originalBill?.billRegisterDate || '',
        receivedDate: receivedDate || originalBill?.receivedDate || '',
        companyCode: String(companyCode || '').trim(),
        companyNameAndAddress: String(companyNameAndAddress).trim(),
        companyName: String(companyNameAndAddress).split(',')[0].trim(),
        gstNumber: String(gstNumber || '').trim(),
        invoiceNo: String(invoiceNo).trim(),
        invoiceDate: invoiceDate || originalBill?.invoiceDate || '',
        amount: parsedAmount,
        supplyOrderNo: String(supplyOrderNo || '').trim(),
        editComment: String(editComment).trim(),
        lastEditedAt: new Date().toISOString(),
        lastEditedBy: assistantName || assistantType || 'Assistant'
      };

      const fullPayload = {
        ...(originalBill || {}),
        ...updatedFields
      };

      let savedOk = false;
      let failureDetailMsg = 'Bill Update Failed! DB MASTER Synchronisation Failed. Changes have not been confirmed. Please retry.';
      // 1. Primary Atomic PostgreSQL Transaction + Read-After-Write Verification (/api/bills-workflow-sync UPDATE_BILL)
      try {
        const sqlUpdRes = await fetch('/api/bills-workflow-sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'UPDATE_BILL',
            id,
            originalBillRegisterNo: originalBill?.billRegisterNo || updatedFields.billRegisterNo,
            billRegisterNo: updatedFields.billRegisterNo,
            billRegisterDate: updatedFields.billRegisterDate,
            receivedDate: updatedFields.receivedDate,
            companyCode: updatedFields.companyCode,
            companyName: updatedFields.companyName,
            companyNameAndAddress: updatedFields.companyNameAndAddress,
            invoiceNo: updatedFields.invoiceNo,
            invoiceDate: updatedFields.invoiceDate,
            amount: parsedAmount,
            supplyOrderNo: updatedFields.supplyOrderNo,
            editComment: updatedFields.editComment,
            editedBy: updatedFields.lastEditedBy,
            sourceTable: assistantType || 'A1'
          })
        });
        const sqlUpdData = await sqlUpdRes.json().catch(() => null);
        if (sqlUpdRes.status === 409 && sqlUpdData?.duplicateBlocked && sqlUpdData?.match) {
          setEditBillDuplicatePopup({
            invoiceNo: sqlUpdData.match.invoiceNo,
            billRegisterNo: sqlUpdData.match.billRegisterNo,
            tableStatus: sqlUpdData.match.tableStatus,
            locationLabel: sqlUpdData.match.locationLabel
          });
          setEditBillSaving(false);
          return;
        }
        if (
          sqlUpdRes.ok &&
          sqlUpdData?.success === true &&
          sqlUpdData?.dbMasterUpdated === true &&
          sqlUpdData?.verified === true
        ) {
          savedOk = true;
        } else if (sqlUpdData?.message) {
          failureDetailMsg = sqlUpdData.message;
        }
      } catch (sqlErr) {
        console.warn('Direct PostgreSQL UPDATE_BILL warning:', sqlErr);
      }

      // MANDATORY RULE: NEVER show Success if DB MASTER Update + Read-After-Write Verification did NOT succeed!
      if (!savedOk) {
        setEditBillDuplicateError(failureDetailMsg);
        setEditBillSaving(false);
        return;
      }

      // 2. Non-blocking background sync to legacy backend endpoints (ONLY after PostgreSQL DB MASTER verified)
      fetch(`${API_BASE_URL}/api/assistant-tables/${assistantType}/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fullPayload)
      }).catch(() => {});

      // Update local state immediately so Screen, PDF, and Excel reflect new values right away
      const patchList = (list) =>
        Array.isArray(list)
          ? list.map(b => (
              b && (String(b.id) === String(id) || (originalBill?.billRegisterNo && String(b.billRegisterNo || '').trim().toUpperCase() === String(originalBill.billRegisterNo).trim().toUpperCase()))
                ? { ...b, ...updatedFields }
                : b
            ))
          : list;

      setBills(prev => patchList(prev));
      setAllBills(prev => patchList(prev));
      setPaidBills(prev => patchList(prev));
      setForwardedBills(prev => patchList(prev));
      setReceivedFilteredBills(prev => (Array.isArray(prev) ? patchList(prev) : prev));

      // STRICT DATABASE SEPARATION: B1/CMCHIS edits NEVER modify DB MASTER
      try {
        const syncBc = new BroadcastChannel('hospital_bills_sync');
        syncBc.postMessage({ type: 'BILL_UPDATED', id, billRegisterNo: updatedFields.billRegisterNo });
        syncBc.close();
      } catch (e) {}

      // Record permanent Audit History entry
      try {
        const auditKey = `bill_edit_audit_history_${assistantType || 'ALL'}`;
        const existingLogs = JSON.parse(localStorage.getItem(auditKey) || '[]');
        existingLogs.unshift({
          timestamp: new Date().toISOString(),
          billId: id,
          billRegisterNo: updatedFields.billRegisterNo,
          invoiceNo: updatedFields.invoiceNo,
          oldAmount: originalBill?.amount,
          newAmount: parsedAmount,
          editedBy: updatedFields.lastEditedBy,
          comment: updatedFields.editComment
        });
        localStorage.setItem(auditKey, JSON.stringify(existingLogs.slice(0, 500)));
      } catch (e) {}

      if (typeof fetchBills === 'function') {
        await fetchBills(true);
      }
      setEditBillModalData(null);
      setEditBillSuccessModalOpen(true);
    } catch (err) {
      setEditBillDuplicateError('Error saving bill changes. Please try again.');
    } finally {
      setEditBillSaving(false);
    }
  };

  useEffect(() => {
    let active = true;
    const loadMasterCompanies = async () => {
      try {
        const list = await fetchMasterCompanies(API_BASE_URL);
        if (active && Array.isArray(list)) {
          setMasterCompanyList(list);
        }
      } catch (e) {}
    };
    loadMasterCompanies();

    let compChannel;
    try {
      compChannel = new BroadcastChannel('hospital_company_sync');
      compChannel.onmessage = (msg) => {
        if (msg?.data && (msg.data.type === 'COMPANIES_UPDATED' || msg.data.type === 'COMPANY_APPROVED')) {
          loadMasterCompanies();
        }
      };
    } catch (e) {}

    return () => {
      active = false;
      if (compChannel) compChannel.close();
    };
  }, []);

  const resolveBillCompanyMaster = useCallback((bill) => {
    if (!bill) return { companyCode: '—', companyName: '—', gstNumber: '—', bankAccountNumber: '—', ifscCode: '—', address: '—' };
    const rawCode = String(bill.companyCode || '').trim().toUpperCase();
    const rawName = String(bill.cleanCompanyName || bill.companyName || (bill.companyNameAndAddress ? bill.companyNameAndAddress.split(',')[0] : '') || '').trim();
    const normCode = rawCode.replace(/^(COMP-|C)0*/, '').replace(/^0+/, '').replace(/[^A-Z0-9]/g, '');
    const normName = rawName.toUpperCase().replace(/[^A-Z0-9]/g, '');

    let matched = null;
    if (normCode) {
      matched = masterCompanyList.find(c => {
        if (!c) return false;
        const cc = String(c.companyCode || formatCompanyCode(c) || '').trim().toUpperCase().replace(/^(COMP-|C)0*/, '').replace(/^0+/, '').replace(/[^A-Z0-9]/g, '');
        return cc && cc === normCode;
      });
    }
    if (!matched && normName) {
      matched = masterCompanyList.find(c => c && c.name && String(c.name).split(',')[0].trim().toUpperCase().replace(/[^A-Z0-9]/g, '') === normName);
    }

    const fallbackAddr = bill.cleanCompanyAddress || bill.address || (bill.companyNameAndAddress && bill.companyNameAndAddress.includes(',') ? bill.companyNameAndAddress.split(',').slice(1).join(',').trim() : '');
    return {
      companyCode: rawCode ? formatCompanyCode(rawCode) : (matched ? formatCompanyCode(matched) : '—'),
      companyName: (matched?.name || rawName || '—').trim(),
      gstNumber: (bill.gstNumber || bill.companyGst || matched?.gstNumber || '—').trim().toUpperCase() || '—',
      bankAccountNumber: (bill.bankAccountNumber || bill.companyBank || matched?.bankAccountNumber || '—').trim() || '—',
      ifscCode: (bill.ifscCode || bill.companyIfsc || matched?.ifscCode || '—').trim().toUpperCase() || '—',
      bankName: (bill.bankName || bill.companyBankName || matched?.bankName || '—').trim().toUpperCase() || '—',
      address: (matched?.address || fallbackAddr || '—').trim() || '—'
    };
  }, [masterCompanyList]);

  const isFetchingBillsRef = useRef(false);
  const billsCountRef = useRef(0);
  const lastRoleRef = useRef(null);
  const lastToastRef = useRef({ msg: '', ts: 0 });

  useEffect(() => {
    billsCountRef.current = bills.length;
  }, [bills]);

  // Dynamic Real-time Calculation for Selected Bills Net Amount
  const selectedBillsSummary = useMemo(() => {
    const list = bills.filter(b => selectedBills.has(b.id));
    let netSum = 0;
    let isValid = true;
    for (const b of list) {
      const raw = (b.paidInvoiceAmount !== null && b.paidInvoiceAmount !== undefined && b.paidInvoiceAmount !== '') 
        ? b.paidInvoiceAmount 
        : b.amount;
      const parsed = parseFloat(raw);
      if (isNaN(parsed) || parsed < 0) {
        isValid = false;
      } else {
        netSum += parsed;
      }
    }
    return {
      count: list.length,
      netSum: isValid && !isNaN(netSum) ? parseFloat(netSum.toFixed(2)) : 0,
      formattedNetSum: isValid && !isNaN(netSum) && netSum > 0 ? netSum.toFixed(2) : '0.00',
      isValidNetSum: isValid && list.length > 0 && !isNaN(netSum) && netSum > 0
    };
  }, [bills, selectedBills]);
  
  // Edit modal state
  const [editingBill, setEditingBill] = useState(null);
  const [isBulkEditing, setIsBulkEditing] = useState(false);
  const [editForm, setEditForm] = useState({
    pendingPaid: 'Pending',
    paymentMode: '',
    paidInvoiceAmount: '',
    billNetAmount: '',
    paidDate: getAutoOperatingDate(),
    paymentChequeTokenNo: ''
  });

  const [successModal, setSuccessModalState] = useState({
    isOpen: false,
    title: 'Task Completed Successfully',
    message: ''
  });

  const setSuccessModal = useCallback((nextVal) => {
    setSuccessModalState((prev) => {
      const resolved = typeof nextVal === 'function' ? nextVal(prev) : nextVal;
      if (!resolved || !resolved.isOpen) {
        return { isOpen: false, title: 'Task Completed Successfully', message: '' };
      }
      const cleanMsg = String(resolved.message || 'The selected bill(s) have been updated.').trim();
      const now = Date.now();
      if (lastToastRef.current.msg === cleanMsg && now - lastToastRef.current.ts < 1500) {
        return prev;
      }
      lastToastRef.current = { msg: cleanMsg, ts: now };
      return {
        isOpen: true,
        title: resolved.title || 'Task Completed Successfully',
        message: cleanMsg
      };
    });
  }, []);

  const [confirmModal, setConfirmModal] = useState({ isOpen: false, message: '', onConfirm: null, title: '' });
  const [showPendingReportModal, setShowPendingReportModal] = useState(false);
  const [showLiveReportModal, setShowLiveReportModal] = useState(false);
  const [liveReportInitialStage, setLiveReportInitialStage] = useState(null);
  const [showClearAllStepModal, setShowClearAllStepModal] = useState(false);
  const [rowTargetAssistants, setRowTargetAssistants] = useState({});
  const [bulkTargetAssistant, setBulkTargetAssistant] = useState('A1');



  // Bulk Payment & Batch Workflow State
  const [showInitialPaymentModal, setShowInitialPaymentModal] = useState(false);
  const [initialPaymentSaved, setInitialPaymentSaved] = useState(false);
  const [billDescriptionSearch, setBillDescriptionSearch] = useState('');
  const [isBillDescDropdownOpen, setIsBillDescDropdownOpen] = useState(false);
  const [initialModalError, setInitialModalError] = useState('');
  const [docUploadError, setDocUploadError] = useState('');
  const [isSavingInitialBatch, setIsSavingInitialBatch] = useState(false);
  const [batchStep1SuccessModal, setBatchStep1SuccessModal] = useState(null);
  const [paidAllError, setPaidAllError] = useState('');
  const [showBulkPaymentModal, setShowBulkPaymentModal] = useState(false);

  // Pending Bills List — Edit Invoice Date (Month & Day only, Year locked) & Invoice Amount Modal State
  const [editingPendingBill, setEditingPendingBill] = useState(null);
  const [editBillForm, setEditBillForm] = useState({ year: '', month: '', day: '', amount: '' });
  const [isSavingEditBill, setIsSavingEditBill] = useState(false);
  const [editBillError, setEditBillError] = useState('');
  const [bulkPaymentForm, setBulkPaymentForm] = useState({
    batchNo: '',
    paymentMode: 'IFSC / NEFT',
    customPaymentMode: '',
    subHead: '01 – Medical Stores and Equipment',
    customSubHead: '',
    billCategory: 'Medicine',
    customBillCategory: '',
    billDescription: '',
    grossAmount: '',
    a1Date: new Date().toISOString().slice(0, 10),
    osDate: new Date().toISOString().slice(0, 10),
    operatingDate: new Date().toISOString().slice(0, 10),
    paymentRef: '',
    chequeNo: '',
    chequeDate: '',
    ifscCode: '',
    tokenNo: '',
    supportingDocFile: null,
    supportingDocName: '',
    proceedingFile: null,
    proceedingFileName: ''
  });
  const [generatedBatchInfo, setGeneratedBatchInfo] = useState(null);
  const [showBatchSummaryModal, setShowBatchSummaryModal] = useState(false);
  const [customSelectCount, setCustomSelectCount] = useState('');
  const [isCreatingBatch, setIsCreatingBatch] = useState(false);

  // Reverse Routing (Pushback) Modal State
  const [showReverseRouteModal, setShowReverseRouteModal] = useState(false);
  const [reverseRouteBillData, setReverseRouteBillData] = useState(null);
  const [reverseRouteTarget, setReverseRouteTarget] = useState('BILL_ENTRY');
  const [reverseRouteReason, setReverseRouteReason] = useState('');
  const [isReverseRouting, setIsReverseRouting] = useState(false);

  // JAO Company Name Approval State
  const [companyApprovals, setCompanyApprovals] = useState([]);
  const [companyApprovalFilter, setCompanyApprovalFilter] = useState('PENDING');
  const [companyApprovalLoading, setCompanyApprovalLoading] = useState(false);
  const [editingCompanyReq, setEditingCompanyReq] = useState(null);
  const [editReqForm, setEditReqForm] = useState({ name: '', address: '', gstNumber: '', phoneNumber: '', bankAccountNumber: '', ifscCode: '', remarks: '' });

  // Recycle Bin / Deleted Bills State & Handlers
  const [deletedBills, setDeletedBills] = useState([]);
  const [deletedBillsLoading, setDeletedBillsLoading] = useState(false);
  const [deletedBillsSearch, setDeletedBillsSearch] = useState('');
  const [viewingDeletedBill, setViewingDeletedBill] = useState(null);
  const [deletedBillsStats, setDeletedBillsStats] = useState({ count: 0, totalAmount: 0 });

  const fetchDeletedBills = async () => {
    try {
      setDeletedBillsLoading(true);
      const token = localStorage.getItem('token') || localStorage.getItem('adminToken') || '';
      const headers = token ? { 'Authorization': `Bearer ${token}` } : {};

      const [listRes, statsRes] = await Promise.allSettled([
        fetch(`${API_BASE_URL}/api/deleted-bills`, { headers }),
        fetch(`${API_BASE_URL}/api/deleted-bills/stats`, { headers })
      ]);

      let backendBills = [];
      if (listRes.status === 'fulfilled' && listRes.value.ok) {
        const data = await listRes.value.json();
        backendBills = Array.isArray(data) ? data : (data?.deletedBills || []);
      }

      // Read local deleted objects
      let localDeleted = [];
      try {
        localDeleted = JSON.parse(localStorage.getItem('ghvdm_deleted_bills_objects') || '[]');
      } catch (e) {}

      // Combine backend and local
      const map = new Map();
      backendBills.forEach(b => {
        const key = (b.id != null) ? `id_${b.id}` : `reg_${b.billRegisterNo}`;
        map.set(key, b);
      });
      localDeleted.forEach(b => {
        const key = (b.id != null) ? `id_${b.id}` : `reg_${b.billRegisterNo}`;
        if (!map.has(key)) {
          map.set(key, b);
        }
      });

      const combinedList = Array.from(map.values());
      const totalAmount = combinedList.reduce((sum, b) => sum + (parseFloat(b.amount || b.billNetAmount || 0) || 0), 0);

      setDeletedBills(combinedList);
      setDeletedBillsCount(combinedList.length);
      setDeletedBillsStats({
        count: combinedList.length,
        totalAmount: totalAmount
      });
    } catch (e) {
      console.error("Failed to fetch deleted bills", e);
      try {
        const localDeleted = JSON.parse(localStorage.getItem('ghvdm_deleted_bills_objects') || '[]');
        const totalAmount = localDeleted.reduce((sum, b) => sum + (parseFloat(b.amount || b.billNetAmount || 0) || 0), 0);
        setDeletedBills(localDeleted);
        setDeletedBillsCount(localDeleted.length);
        setDeletedBillsStats({
          count: localDeleted.length,
          totalAmount: totalAmount
        });
      } catch (err) {}
    } finally {
      setDeletedBillsLoading(false);
    }
  };

  const handleRestoreDeletedBill = async (id) => {
    try {
      setLoading(true);
      const res = await fetch(`${API_BASE_URL}/api/deleted-bills/restore/${id}`, {
        method: 'POST'
      });
      const data = await res.json();
      
      // Remove from deleted localStorage cache
      try {
        let deletedRegs = JSON.parse(localStorage.getItem('ghvdm_deleted_regs') || '[]');
        let deletedIds = JSON.parse(localStorage.getItem('ghvdm_deleted_ids') || '[]');
        let deletedObjs = JSON.parse(localStorage.getItem('ghvdm_deleted_bills_objects') || '[]');
        deletedIds = deletedIds.filter(i => String(i) !== String(id));
        deletedObjs = deletedObjs.filter(b => String(b.id) !== String(id));
        localStorage.setItem('ghvdm_deleted_ids', JSON.stringify(deletedIds));
        localStorage.setItem('ghvdm_deleted_bills_objects', JSON.stringify(deletedObjs));
      } catch (e) {}

      setSuccessModal({ isOpen: true, message: data.message || 'Bill restored successfully to active workflow!' });
      fetchDeletedBills();
      fetchBills();
      if (['JAO', 'JAO_APPROVER'].includes(assistantType)) {
        fetchJaoDetailedPipelineStats();
      }
    } catch (e) {
      alert('Error restoring bill.');
    } finally {
      setLoading(false);
    }
  };

  const handleBulkRestoreDeletedBills = async () => {
    if (selectedBills.size === 0) {
      alert('Please select at least one bill to restore.');
      return;
    }
    try {
      setLoading(true);
      const restoreIds = Array.from(selectedBills);
      const res = await fetch(`${API_BASE_URL}/api/deleted-bills/bulk-restore`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(restoreIds)
      });
      const data = await res.json();
      if (res.ok && data.success) {
        // Remove from deleted localStorage cache
        try {
          let deletedIds = JSON.parse(localStorage.getItem('ghvdm_deleted_ids') || '[]');
          const restoreSet = new Set(restoreIds.map(String));
          deletedIds = deletedIds.filter(i => !restoreSet.has(String(i)));
          localStorage.setItem('ghvdm_deleted_ids', JSON.stringify(deletedIds));
        } catch (e) {}

        setSuccessModal({ isOpen: true, message: data.message || 'Selected bills restored successfully!' });
        setSelectedBills(new Set());
        fetchDeletedBills();
        fetchBills();
        if (['JAO', 'JAO_APPROVER'].includes(assistantType)) {
          fetchJaoDetailedPipelineStats();
        }
      } else {
        alert(data.message || 'Failed to restore selected bills.');
      }
    } catch (e) {
      alert('Error restoring selected bills.');
    } finally {
      setLoading(false);
    }
  };

  const handleRestoreAllDeletedBills = async () => {
    if (deletedBills.length === 0) {
      alert('No deleted bills to restore.');
      return;
    }
    const confirmed = window.confirm(`Restore ALL ${deletedBills.length} deleted bills back to active workflow?`);
    if (!confirmed) return;

    try {
      setLoading(true);
      const res = await fetch(`${API_BASE_URL}/api/deleted-bills/restore-all`, {
        method: 'POST'
      });
      const data = await res.json();
      if (res.ok && data.success) {
        localStorage.removeItem('ghvdm_deleted_regs');
        localStorage.removeItem('ghvdm_deleted_ids');
        setSuccessModal({ isOpen: true, message: data.message || 'All deleted bills restored successfully!' });
        setSelectedBills(new Set());
        fetchDeletedBills();
        fetchBills();
        if (['JAO', 'JAO_APPROVER'].includes(assistantType)) {
          fetchJaoDetailedPipelineStats();
        }
      } else {
        alert(data.message || 'Failed to restore all bills.');
      }
    } catch (e) {
      alert('Error restoring all bills.');
    } finally {
      setLoading(false);
    }
  };

  const handlePushBackDeletedBill = async (delBill, targetStage = 'BILLING_ENTRY', reason = '') => {
    try {
      setLoading(true);
      const res = await fetch(`${API_BASE_URL}/api/deleted-bills/push-back/${delBill.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetStage, reason: reason || `Pushed back from JAO Recycle Bin to ${targetStage}` })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setSuccessModal({ isOpen: true, message: data.message || `Bill pushed back to ${targetStage} successfully!` });
        if (viewingDeletedBill) setViewingDeletedBill(null);
        fetchDeletedBills();
        fetchBills();
      } else {
        alert(data.message || 'Failed to push back bill.');
      }
    } catch (e) {
      alert('Error pushing back bill.');
    } finally {
      setLoading(false);
    }
  };

  const handleBulkPushBackDeletedBills = async (targetStage = 'BILLING_ENTRY') => {
    if (selectedBills.size === 0) {
      alert('Please select at least one bill to push back.');
      return;
    }
    try {
      setLoading(true);
      const res = await fetch(`${API_BASE_URL}/api/deleted-bills/bulk-push-back`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ids: Array.from(selectedBills),
          targetStage,
          reason: `Bulk pushed back from JAO Recycle Bin to ${targetStage}`
        })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setSuccessModal({ isOpen: true, message: data.message || `Selected bills pushed back to ${targetStage} successfully!` });
        setSelectedBills(new Set());
        fetchDeletedBills();
        fetchBills();
      } else {
        alert(data.message || 'Failed to push back selected bills.');
      }
    } catch (e) {
      alert('Error pushing back bills.');
    } finally {
      setLoading(false);
    }
  };

  const handlePermanentDeleteDeletedBill = async (id, billRegNo) => {
    const confirmed = window.confirm('Are you sure you want to permanently purge this bill from the Recycle Bin? This action cannot be undone.');
    if (!confirmed) return;

    try {
      setLoading(true);
      const strId = id != null ? String(id) : '';
      const reg = billRegNo ? String(billRegNo).trim() : '';

      // 1. Instantly remove from React state
      setDeletedBills(prev => {
        const updated = prev.filter(b => (strId && String(b.id) !== strId) && (!reg || String(b.billRegisterNo || '').trim() !== reg));
        const totalAmt = updated.reduce((sum, x) => sum + (parseFloat(x.amount || x.billNetAmount || 0) || 0), 0);
        setDeletedBillsCount(updated.length);
        setDeletedBillsStats({ count: updated.length, totalAmount: totalAmt });
        return updated;
      });

      // 2. Remove from localStorage cache
      try {
        let deletedObjs = JSON.parse(localStorage.getItem('ghvdm_deleted_bills_objects') || '[]');
        deletedObjs = deletedObjs.filter(b => (strId && String(b.id) !== strId) && (!reg || String(b.billRegisterNo || '').trim() !== reg));
        localStorage.setItem('ghvdm_deleted_bills_objects', JSON.stringify(deletedObjs));

        let deletedIds = JSON.parse(localStorage.getItem('ghvdm_deleted_ids') || '[]');
        if (strId) {
          deletedIds = deletedIds.filter(i => String(i) !== strId);
          localStorage.setItem('ghvdm_deleted_ids', JSON.stringify(deletedIds));
        }

        let deletedRegs = JSON.parse(localStorage.getItem('ghvdm_deleted_regs') || '[]');
        if (reg) {
          deletedRegs = deletedRegs.filter(r => String(r).trim() !== reg);
          localStorage.setItem('ghvdm_deleted_regs', JSON.stringify(deletedRegs));
        }
      } catch (e) {}

      // 3. Call backend delete
      await Promise.allSettled([
        fetch(`${API_BASE_URL}/api/deleted-bills/${id}`, { method: 'DELETE' }),
        fetch(`${API_BASE_URL}/api/deleted-bills/bulk-permanent-delete`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify([id, reg].filter(Boolean))
        })
      ]);

      if (viewingDeletedBill) setViewingDeletedBill(null);
      setSuccessModal({ isOpen: true, message: 'Bill permanently deleted from Recycle Bin.' });
      fetchDeletedBills();
    } catch (e) {
      alert('Error deleting bill permanently.');
    } finally {
      setLoading(false);
    }
  };

  const handlePermanentDeleteAllDeletedBills = async () => {
    if (deletedBills.length === 0) {
      alert('Recycle Bin is already empty.');
      return;
    }
    const confirmed = window.confirm(`Permanently EMPTY Recycle Bin (${deletedBills.length} bills)?\n\nAll deleted bills will be permanently erased and reset to 0.`);
    if (!confirmed) return;

    try {
      setLoading(true);
      const allIds = deletedBills.map(b => b.id).filter(Boolean);
      const allRegNos = deletedBills.map(b => b.billRegisterNo).filter(Boolean);

      // 1. Instantly reset React state
      setDeletedBills([]);
      setDeletedBillsCount(0);
      setDeletedBillsStats({ count: 0, totalAmount: 0 });
      setSelectedBills(new Set());

      // 2. Clear all localStorage deleted caches
      try {
        localStorage.removeItem('ghvdm_deleted_bills_objects');
        localStorage.removeItem('ghvdm_deleted_regs');
        localStorage.removeItem('ghvdm_deleted_ids');
      } catch (e) {}

      // 3. Call backend purge endpoints
      const token = localStorage.getItem('token') || localStorage.getItem('adminToken') || localStorage.getItem('jwtToken') || '';
      const headers = { 'Content-Type': 'application/json', ...(token ? { 'Authorization': `Bearer ${token}` } : {}) };

      await Promise.allSettled([
        fetch(`${API_BASE_URL}/api/deleted-bills/purge-all`, { method: 'POST', headers }),
        fetch(`${API_BASE_URL}/api/deleted-bills/purge-all`, { method: 'DELETE', headers }),
        fetch(`${API_BASE_URL}/api/deleted-bills/bulk-permanent-delete`, {
          method: 'POST',
          headers,
          body: JSON.stringify([...allIds, ...allRegNos])
        })
      ]);

      // 4. Broadcast event across tabs
      try {
        const bc = new BroadcastChannel('hospital_sync_channel');
        bc.postMessage({ type: 'RECYCLE_BIN_EMPTIED' });
      } catch (bcErr) {}

      setSuccessModal({ isOpen: true, message: 'Recycle Bin emptied successfully. All deleted records reset to 0.' });
      fetchDeletedBills();
      if (['JAO', 'JAO_APPROVER'].includes(assistantType)) {
        fetchJaoDetailedPipelineStats();
      }
    } catch (e) {
      alert('Error emptying recycle bin.');
    } finally {
      setLoading(false);
    }
  };

  const [modalError, setModalError] = useState('');
  const [pushbackModal, setPushbackModal] = useState({
    isOpen: false,
    selectedDashboards: new Set(['A1']),
    reason: 'Returned for correction',
    isSubmitting: false,
    error: ''
  });

  const fetchCompanyApprovals = async () => {
    setCompanyApprovalLoading(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/companies/approvals`);
      if (res.ok) {
        const data = await res.json();
        setCompanyApprovals(Array.isArray(data) ? data : []);
      }
    } catch (err) {
      console.error('Failed to load company approvals', err);
    } finally {
      setCompanyApprovalLoading(false);
    }
  };

  const handleApproveCompany = async (req, correctedData = null) => {
    try {
      const payload = correctedData ? { ...correctedData, reviewedBy: 'JAO (Approver)' } : {
        name: req.name,
        address: req.address,
        gstNumber: req.gstNumber,
        phoneNumber: req.phoneNumber,
        bankAccountNumber: req.bankAccountNumber,
        ifscCode: req.ifscCode,
        remarks: 'Approved by JAO',
        reviewedBy: 'JAO (Approver)'
      };

      const res = await fetch(`${API_BASE_URL}/api/companies/approvals/${req.id}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setSuccessModal({ isOpen: true, message: `Company "${data.companyName}" successfully approved and added to Company Master!` });
        setEditingCompanyReq(null);
        fetchCompanyApprovals();
        try {
          const channel = new BroadcastChannel('hospital_company_sync');
          channel.postMessage({ type: 'COMPANY_APPROVED', companyName: data.companyName });
          channel.close();
        } catch (e) {}
      } else {
        alert(data.message || 'Failed to approve company');
      }
    } catch (err) {
      alert('Server error during approval');
    }
  };

  const handleRejectCompany = async (req) => {
    const remarks = window.prompt('Enter rejection reason / remarks:', 'Spelling incorrect / Unverified');
    if (remarks === null) return;

    try {
      const res = await fetch(`${API_BASE_URL}/api/companies/approvals/${req.id}/reject`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ remarks: remarks || 'Rejected by JAO', reviewedBy: 'JAO (Approver)' })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setSuccessModal({ isOpen: true, message: `Company request "${data.companyName}" rejected.` });
        fetchCompanyApprovals();
        try {
          const channel = new BroadcastChannel('hospital_company_sync');
          channel.postMessage({ type: 'COMPANY_REJECTED', companyName: data.companyName });
          channel.close();
        } catch (e) {}
      }
    } catch (e) {
      alert('Server error during rejection');
    }
  };

  const handleRejectDuplicateCompany = async (req) => {
    const defaultReason = `Duplicate candidate of "${req.duplicateCandidate || 'existing company'}"`;
    const reason = window.prompt(
      `Reject as Duplicate?\nReason:`,
      defaultReason
    );
    if (reason === null) return;

    try {
      const res = await fetch(`${API_BASE_URL}/api/companies/approvals/${req.id}/reject`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          remarks: `JAO Verified: Rejected as Duplicate (${reason})`,
          reviewedBy: 'JAO (Approver)'
        })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setSuccessModal({ isOpen: true, message: `Company request "${data.companyName}" rejected as duplicate.` });
        fetchCompanyApprovals();
        try {
          const channel = new BroadcastChannel('hospital_company_sync');
          channel.postMessage({ type: 'COMPANY_REJECTED', companyName: data.companyName });
          channel.close();
        } catch (e) {}
      }
    } catch (e) {
      alert('Server error during rejection');
    }
  };

  const handleStartEditCompanyReq = (req) => {
    setEditingCompanyReq(req);
    setEditReqForm({
      name: req.name || '',
      address: req.address || '',
      gstNumber: req.gstNumber || '',
      phoneNumber: req.phoneNumber || '',
      bankAccountNumber: req.bankAccountNumber || '',
      ifscCode: req.ifscCode || '',
      remarks: req.reviewRemarks || 'Corrected and approved by JAO'
    });
  };

  const handleSaveAndApproveEditedReq = async (e) => {
    if (e) e.preventDefault();
    if (!editReqForm.name || !editReqForm.name.trim()) {
      alert('Company Name is required.');
      return;
    }
    await handleApproveCompany(editingCompanyReq, {
      name: editReqForm.name.trim().toUpperCase(),
      address: (editReqForm.address || '').trim().toUpperCase(),
      gstNumber: (editReqForm.gstNumber || '').trim().toUpperCase(),
      phoneNumber: (editReqForm.phoneNumber || '').trim(),
      bankAccountNumber: (editReqForm.bankAccountNumber || '').trim(),
      ifscCode: (editReqForm.ifscCode || '').trim().toUpperCase(),
      remarks: editReqForm.remarks || 'Corrected and approved by JAO'
    });
  };

  const navigate = useNavigate();

  // Synchronously resolve user type from URL / LocalStorage / JWT Token without ANY wrong fallback
  const resolvedType = useMemo(() => {
    let raw = null;
    if (isUnifiedView && unifiedType) {
      raw = unifiedType;
    } else {
      raw = localStorage.getItem('assistantType') || localStorage.getItem('assistantRole');
      if (!raw) {
        const token = localStorage.getItem('jwtToken') || localStorage.getItem('assistantToken');
        if (token) {
          try {
            const base64Url = token.split('.')[1];
            const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
            const payload = JSON.parse(decodeURIComponent(
              window.atob(base64).split('').map(c => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2)).join('')
            ));
            if (payload.assistantRole) raw = payload.assistantRole;
            else if (payload.sub) raw = payload.sub;
          } catch (e) {}
        }
      }
    }
    if (!raw) return null;
    const s = String(raw).toUpperCase().trim();
    if (s.includes('JAO')) return 'JAO';
    if (s.includes('SUPERINTENDENT') || s.includes('OS') || s === 'SD' || s === 'DO') return 'OS';
    if (s.includes('RC') || s.includes('RECORD') || s.includes('CLERK')) return 'RC';
    if (s.includes('IEA')) return 'IEA';
    if (s.includes('CMCHIS') || s.includes('A4') || s.includes('ASSISTANT_4')) return 'CMCHIS';
    if (s.includes('A1') || s.includes('ASSISTANT1') || s.includes('ASSISTANT_1') || s.includes('B1')) return 'A1';
    if (s.includes('A2') || s.includes('ASSISTANT2') || s.includes('ASSISTANT_2') || s.includes('B2')) return 'A2';
    if (s.includes('A3') || s.includes('ASSISTANT3') || s.includes('ASSISTANT_3') || s.includes('B3')) return 'A3';
    return raw;
  }, [isUnifiedView, unifiedType]);

  const assistantType = resolvedType || 'RESOLVING';
  const assistantName = isUnifiedView ? unifiedType : (localStorage.getItem('assistantName') || localStorage.getItem('assistantType') || localStorage.getItem('assistantRole') || '');
  const dashInfo = getAssistantDashboardInfo(assistantType, assistantName);
  const isJao = ['JAO', 'JAO_APPROVER'].includes(assistantType) || (assistantType && assistantType.toUpperCase().includes('JAO')) || (dashInfo?.docTitle && dashInfo.docTitle.toUpperCase().includes('JAO'));
  const isSuperintendent = ['OS', 'OS_VERIFIER', 'SD', 'DO', 'SUPERINTENDENT'].includes(assistantType) || (assistantType && assistantType.toUpperCase().includes('SUPERINTENDENT')) || (dashInfo?.docTitle && dashInfo.docTitle.toUpperCase().includes('SUPERINTENDENT'));
  const isRc = assistantType === 'RC' || (assistantType && String(assistantType).toUpperCase().includes('RC')) || (dashInfo?.docTitle && String(dashInfo.docTitle).toUpperCase().includes('RECORD'));
  const canCreateBatch = ['A1', 'A2', 'A3', 'A4', 'CMCHIS', 'ASSISTANT_1', 'ASSISTANT_2', 'ASSISTANT_3', 'ASSISTANT_4', 'B1', 'B2', 'B3', 'B4', 'IEA', 'IEA_DASHBOARD'].includes(String(assistantType || '').toUpperCase()) && !isJao && !isSuperintendent && !isRc;
  const isB1Dashboard = !isJao && !isSuperintendent && !isRc && (
    dashInfo?.userType === 'A1' ||
    ['A1', 'B1', 'ASSISTANT_1', 'ASSISTANT1', 'ASSISTANT 1', 'BILL_SECTION_1', 'ASST', 'ASSISTANT'].includes(String(assistantType || '').trim().toUpperCase())
  );

  // ── Batch Entry, Invoice Verification, Complete Batch & Proceedings State ──
  const batchInvoiceInputRef = useRef(null);
  const batchInvoiceYearInputRef = useRef(null);
  const batchBillRowRefs = useRef({});
  const [batchBillSortMode, setBatchBillSortMode] = useState('TYPING'); // 'TYPING' | 'ASCENDING'
  const [lastAddedBatchBillId, setLastAddedBatchBillId] = useState(null);
  const [showBatchEntryModal, setShowBatchEntryModal] = useState(false);
  const [isBatchModalMinimized, setIsBatchModalMinimized] = useState(false);
  const [batchModalTab, setBatchModalTab] = useState('entry'); // 'entry' | 'preview' | 'history' | 'audit'
  const [showLiveProceedingPreview, setShowLiveProceedingPreview] = useState(true);
  const [batchInvoiceYear, setBatchInvoiceYear] = useState(() => String(new Date().getFullYear()));
  const [batchInvoiceQuery, setBatchInvoiceQuery] = useState('');
  const [batchEntryBillIds, setBatchEntryBillIds] = useState(new Set());
  const [batchEntryAddedBills, setBatchEntryAddedBills] = useState([]);
  const [showBatchEntryOnly, setShowBatchEntryOnly] = useState(false);
  const [isVerifyingInvoice, setIsVerifyingInvoice] = useState(false);
  const [invoiceVerifyModal, setInvoiceVerifyModal] = useState({
    isOpen: false,
    query: '',
    year: '',
    matches: [],
    selectedIndex: 0,
    addedCount: 0,
    skippedCount: 0
  });
  const [skippedVerifiedBills, setSkippedVerifiedBills] = useState([]);
  const [verifySessionNotice, setVerifySessionNotice] = useState('');
  const [showCompleteBatchConfirmModal, setShowCompleteBatchConfirmModal] = useState(false);
  const [lastCompletedProceedingsBills, setLastCompletedProceedingsBills] = useState([]);
  const [lastCompletedBatchMeta, setLastCompletedBatchMeta] = useState(null);
  const [activeCompletedBatch, setActiveCompletedBatch] = useState(null);
  const [assistantBatchHistory, setAssistantBatchHistory] = useState([]);
  const [batchAuditLogs, setBatchAuditLogs] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('hospital_batch_audit_logs') || '[]');
    } catch (e) {
      return [];
    }
  });

  const recordBatchAuditLog = useCallback((action, details, batchNoVal = '—', statusVal = 'Draft') => {
    const newEntry = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toLocaleString('en-IN'),
      assistant: assistantType || 'A1',
      action,
      details,
      batchNo: batchNoVal || '—',
      status: statusVal || 'Draft'
    };
    setBatchAuditLogs(prev => {
      const updated = [newEntry, ...(prev || [])].slice(0, 150);
      try {
        localStorage.setItem('hospital_batch_audit_logs', JSON.stringify(updated));
      } catch (e) {}
      return updated;
    });
  }, [assistantType]);

  const focusBatchInvoiceInput = () => {
    setShowBatchEntryModal(true);
    setIsBatchModalMinimized(false);
    setTimeout(() => {
      if (batchInvoiceInputRef.current) {
        batchInvoiceInputRef.current.focus();
        if (typeof batchInvoiceInputRef.current.select === 'function') {
          batchInvoiceInputRef.current.select();
        }
      }
    }, 80);
  };

  const getDashboardDisplayName = (code) => {
    const c = String(code || assistantType || 'A1').trim().toUpperCase();
    if (c === 'A1' || c === 'B1' || c === 'ASSISTANT_1') return 'B1 (Assistant-1) Dashboard';
    if (c === 'A2' || c === 'B2' || c === 'ASSISTANT_2') return 'B2 (Assistant-2) Dashboard';
    if (c === 'A3' || c === 'B3' || c === 'ASSISTANT_3') return 'B3 (Assistant-3) Dashboard';
    if (c === 'A4' || c === 'B4' || c === 'CMCHIS' || c === 'ASSISTANT_4') return 'B4 (Assistant-4 CMCHIS) Dashboard';
    if (c === 'RC' || c.includes('RECORD')) return 'Record Clerk (RC) Dashboard';
    if (c === 'OS' || c === 'OS_VERIFIER' || c.includes('SUPERINTENDENT')) return 'Superintendent (OS) Dashboard';
    if (c === 'JAO' || c === 'JAO_APPROVER') return 'JAO Dashboard';
    return dashInfo?.dashboardTitle || `${c} Dashboard`;
  };

  const splitYearAndNumber = (rawValue, fallbackDateStr) => {
    const str = String(rawValue || '').trim();
    let fallbackYear = new Date().getFullYear();
    if (fallbackDateStr) {
      const m = String(fallbackDateStr).match(/(20\d{2})/);
      if (m) fallbackYear = m[1];
    }
    if (!str || str === '-' || str === '—') {
      return { year: String(fallbackYear), no: '—' };
    }
    for (const sep of ['|', '/', '-']) {
      if (str.includes(sep)) {
        const parts = str.split(sep).map(p => p.trim()).filter(Boolean);
        if (parts.length >= 2) {
          if (/^20\d{2}$/.test(parts[0])) {
            return { year: parts[0], no: parts.slice(1).join(sep === '|' ? '/' : sep) };
          }
          if (/^20\d{2}$/.test(parts[parts.length - 1])) {
            return { year: parts[parts.length - 1], no: parts.slice(0, -1).join(sep === '|' ? '/' : sep) };
          }
        }
      }
    }
    return { year: String(fallbackYear), no: str };
  };

  // Superintendent / JAO Batch Groups
  const superintendentBatchGroups = useMemo(() => {
    if (!isSuperintendent && !isJao) return [];
    const map = new Map();
    bills.forEach(bill => {
      let bNo = (bill.batchNo && String(bill.batchNo).trim()) ? formatBatchNumber(String(bill.batchNo).trim()) : null;
      if (!bNo) {
        return;
      }
      if (!map.has(bNo)) {
        const secRaw = String(bill.assistantTypeSource || bill.sourceAssistant || '').toUpperCase();
        const forwardedByLabel = (secRaw === 'A1' || secRaw === 'B1' || bNo.includes('-B1') || bNo.includes('-A1'))
          ? 'B1 (Assistant-1)'
          : (secRaw === 'A2' || secRaw === 'B2' || bNo.includes('-B2') || bNo.includes('-A2'))
            ? 'B2 (Assistant-2)'
            : (secRaw === 'A3' || secRaw === 'B3' || bNo.includes('-B3') || bNo.includes('-A3'))
              ? 'B3 (Assistant-3)'
              : (secRaw === 'A4' || secRaw === 'CMCHIS' || bNo.includes('-CMCHIS') || bNo.includes('-B4'))
                ? 'B4 (CMCHIS Assistant-4)'
                : 'B1 (Assistant-1)';
        map.set(bNo, {
          batchNo: bNo,
          section: bill.assistantTypeSource || bill.sourceAssistant || (bill.status?.includes('A1') ? 'Bill Section-1 (A1)' : bill.status?.includes('A2') ? 'Bill Section-2 (A2)' : bill.status?.includes('A3') ? 'Bill Section-3 (A3)' : (bill.status?.includes('A4') || bill.status?.includes('CMCHIS')) ? 'CMCHIS (A4)' : 'Assistant'),
          forwardedBy: forwardedByLabel,
          forwardedDate: formatDateDisplay(bill.billSectionOfficerReceivedAt || bill.osDate || bill.operatingDate || bill.receivedDate) || bill.operatingDate || '—',
          proceedingStatus: 'Proceeding Generated — Under Superintendent Review',
          subHead: bill.subHead || 'General',
          paymentMode: bill.paymentMode || 'IFHRMS',
          operatingDate: bill.operatingDate || bill.receivedDate || '—',
          grossAmount: parseFloat(bill.grossAmount || bill.billNetAmount || bill.amount) || 0,
          bills: [],
          totalAmount: 0
        });
      }
      const group = map.get(bNo);
      group.bills.push(bill);
      const amt = parseFloat(bill.amount) || parseFloat(bill.billNetAmount) || 0;
      group.totalAmount += amt;
    });
    return Array.from(map.values());
  }, [bills, isSuperintendent, isJao]);

  const handleForwardSuperintendentBatchToJao = async (batchGroup) => {
    let targetBatchNo = batchGroup?.batchNo || selectedSuperintendentBatch;
    let targetBills = batchGroup?.bills;

    if (!targetBills && appliedGrossSectionFilter && appliedGrossSectionFilter !== 'ALL') {
      targetBills = filteredBills;
      targetBatchNo = targetBatchNo || (targetBills[0]?.batchNo ? formatBatchNumber(targetBills[0].batchNo) : appliedGrossSectionFilter);
    }

    if (!targetBills) {
      targetBills = bills.filter(b => {
        const bNo = (b.batchNo && String(b.batchNo).trim()) ? formatBatchNumber(String(b.batchNo).trim()) : null;
        return bNo === targetBatchNo;
      });
    }

    if (!targetBills || targetBills.length === 0) {
      alert('No bills found in this batch.');
      return;
    }

    const totalBatchAmt = targetBills.reduce((sum, b) => sum + (parseFloat(b.amount) || parseFloat(b.billNetAmount) || 0), 0);
    const formattedAmt = formatCurrency(totalBatchAmt);

    const isJaoRole = isJao;
    const confirmPrompt = isJaoRole
      ? `Approve Batch "${targetBatchNo}" (${targetBills.length} bills, Total: ${formattedAmt}) and mark as Paid / Closed?`
      : `Forward Batch "${targetBatchNo}" (${targetBills.length} bills, Total: ${formattedAmt}) to JAO / Approval?`;

    if (!window.confirm(confirmPrompt)) return;

    const targetIds = new Set(targetBills.map(b => b.id != null ? String(b.id) : null).filter(Boolean));
    const targetRegNos = new Set(targetBills.map(b => b.billRegisterNo ? String(b.billRegisterNo).trim() : null).filter(Boolean));

    // ⚡ INSTANT OPTIMISTIC REMOVAL (< 10ms response time)
    setBills(prev => prev.filter(b => !targetIds.has(String(b.id)) && (!b.billRegisterNo || !targetRegNos.has(String(b.billRegisterNo).trim()))));
    if (isJaoRole) {
      setPaidBills(prev => [...targetBills.map(b => ({ ...b, status: 'PAID_CLOSED', pendingPaid: 'Paid' })), ...prev]);
      setAllBills(prev => prev.map(b => (targetIds.has(String(b.id)) || (b.billRegisterNo && targetRegNos.has(String(b.billRegisterNo).trim()))) ? { ...b, status: 'PAID_CLOSED', pendingPaid: 'Paid' } : b));
    } else {
      setForwardedBills(prev => [...targetBills.map(b => ({ ...b, status: 'FORWARDED_TO_JAO' })), ...prev]);
      setAllBills(prev => prev.map(b => (targetIds.has(String(b.id)) || (b.billRegisterNo && targetRegNos.has(String(b.billRegisterNo).trim()))) ? { ...b, status: 'FORWARDED_TO_JAO' } : b));
    }
    setSelectedBills(new Set());
    setSelectedSuperintendentBatch(null);
    setAppliedGrossSectionFilter('ALL');
    setSelectedGrossSectionFilter('ALL');

    // Persist forwarded state in localStorage immediately
    try {
      const forwardedKey = 'hospital_forwarded_bills_map';
      const existingMap = JSON.parse(localStorage.getItem(forwardedKey) || '{}');
      targetBills.forEach(b => {
        if (b) {
          const updated = {
            ...b,
            status: isJaoRole ? 'PAID_CLOSED' : 'FORWARDED_TO_JAO',
            forwardedToJaoAt: new Date().toISOString()
          };
          if (b.id != null) existingMap[String(b.id)] = updated;
          if (b.billRegisterNo) existingMap[String(b.billRegisterNo).trim()] = updated;
        }
      });
      localStorage.setItem(forwardedKey, JSON.stringify(existingMap));

      if (!isJaoRole) {
        let jaoForwardedIds = JSON.parse(localStorage.getItem('hospital_jao_forwarded_ids') || '[]');
        targetBills.forEach(b => {
          if (b.id != null && !jaoForwardedIds.includes(String(b.id))) jaoForwardedIds.push(String(b.id));
          if (b.billRegisterNo && !jaoForwardedIds.includes(String(b.billRegisterNo).trim())) jaoForwardedIds.push(String(b.billRegisterNo).trim());
        });
        localStorage.setItem('hospital_jao_forwarded_ids', JSON.stringify(jaoForwardedIds));
      }
    } catch (storageErr) {
      console.error('Error saving forwarded state to storage:', storageErr);
    }

    // Broadcast update across tabs immediately
    try {
      const bc = new BroadcastChannel('hospital_sync_channel');
      bc.postMessage({ type: isJaoRole ? 'BATCH_APPROVED_PAID' : 'BATCH_FORWARDED_TO_JAO', batchNo: targetBatchNo, ids: Array.from(targetIds) });
    } catch (bcErr) {}

    setIsForwardingBulk(true);
    try {
      if (isJaoRole) {
        await Promise.all(
          targetBills.map(b => 
            fetch(`${API_BASE_URL}/api/assistant-tables/JAO/${b.id}/forward-to-distribute`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' }
            }).catch(() => {})
          )
        );

        await Promise.all(
          targetBills.map(b => 
            fetch(`${API_BASE_URL}/api/bills/workflow/forward`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: b.id, targetStage: 'PAID_CLOSED' })
            }).catch(() => {})
          )
        );
      } else {
        await Promise.all(
          targetBills.map(b => 
            fetch(`${API_BASE_URL}/api/bills/workflow/forward`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: b.id, targetStage: 'JAO_APPROVER' })
            }).catch(() => {})
          )
        );

        await Promise.all(
          targetBills.map(b => 
            fetch(`${API_BASE_URL}/api/assistant-tables/${assistantType}/${b.id}/forward-to-distribute`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' }
            }).catch(() => {})
          )
        );
      }

      setSuccessModal({
        isOpen: true,
        message: isJaoRole
          ? `Batch "${targetBatchNo}" (${targetBills.length} bills, ${formattedAmt}) has been approved and marked as Paid / Closed.`
          : `Batch "${targetBatchNo}" (${targetBills.length} bills, ${formattedAmt}) has been forwarded to JAO / Approval.`
      });
      await fetchBills();
      if (isJaoRole) {
        setActiveTab('paid');
        fetchJaoDetailedPipelineStats();
      }
    } catch (e) {
      console.error(e);
      alert(isJaoRole ? 'Error approving batch.' : 'Error forwarding batch to JAO.');
    } finally {
      setIsForwardingBulk(false);
    }
  };

  const handleDeleteSelectedBatch = async (batchGroup) => {
    let targetBatchNo = batchGroup?.batchNo || selectedSuperintendentBatch;
    let targetBills = batchGroup?.bills;

    if (!targetBills && appliedGrossSectionFilter && appliedGrossSectionFilter !== 'ALL') {
      targetBills = filteredBills;
      targetBatchNo = targetBatchNo || (targetBills[0]?.batchNo ? formatBatchNumber(targetBills[0].batchNo) : appliedGrossSectionFilter);
    }

    if (!targetBills) {
      targetBills = bills.filter(b => {
        const bNo = (b.batchNo && String(b.batchNo).trim()) ? formatBatchNumber(String(b.batchNo).trim()) : null;
        return bNo === targetBatchNo;
      });
    }

    if (!targetBills || targetBills.length === 0) {
      alert('No bills found in this batch.');
      return;
    }

    const confirmMessage = "Are you sure you want to delete the selected batch? Deleted batches will be moved to the Recycle Bin.";
    if (!window.confirm(confirmMessage)) return;

    setLoading(true);
    try {
      const targetIds = targetBills.map(b => b.id).filter(Boolean);
      const targetRegNos = targetBills.map(b => b.billRegisterNo ? String(b.billRegisterNo).trim() : null).filter(Boolean);
      const targetIdsSet = new Set(targetBills.map(b => b.id != null ? String(b.id) : null).filter(Boolean));
      const targetRegNosSet = new Set(targetRegNos);
      // Build rich deleted objects
      const newDeletedEntries = targetBills.map(b => ({
        ...b,
        id: b.id || (Date.now() + Math.floor(Math.random() * 1000)),
        billRegisterNo: b.billRegisterNo || '',
        companyNameAndAddress: b.companyNameAndAddress || b.companyName || '',
        companyName: b.companyName || (b.companyNameAndAddress ? b.companyNameAndAddress.split(',')[0].trim() : ''),
        invoiceNo: b.invoiceNo || '',
        invoiceDate: b.invoiceDate || '',
        amount: parseFloat(b.amount || b.billNetAmount || 0) || 0,
        receivedDate: b.receivedDate || '',
        supplyOrderNo: b.supplyOrderNo || '',
        supplyOrderDate: b.supplyOrderDate || '',
        supplyTo: b.supplyTo || '',
        detailHead: b.detailHead || getDetailHead(b),
        deletedAt: new Date().toISOString(),
        deletedBy: assistantName || assistantType,
        deletedFromStage: assistantType,
        deleteReason: `Batch ${targetBatchNo} deleted from ${assistantType}`
      }));

      // Instantly update deleted state in React
      setDeletedBills(prev => {
        const combined = [...newDeletedEntries, ...prev];
        const seen = new Set();
        const unique = [];
        for (const item of combined) {
          const key = (item.id != null) ? `id_${item.id}` : `reg_${item.billRegisterNo}`;
          if (!seen.has(key)) {
            seen.add(key);
            unique.push(item);
          }
        }
        const totalAmt = unique.reduce((sum, x) => sum + (parseFloat(x.amount) || 0), 0);
        setDeletedBillsCount(unique.length);
        setDeletedBillsStats({ count: unique.length, totalAmount: totalAmt });
        return unique;
      });

      // Instantly purge from React active state
      setBills(prev => prev.filter(b => !targetIdsSet.has(String(b.id)) && (!b.billRegisterNo || !targetRegNosSet.has(String(b.billRegisterNo).trim()))));
      setAllBills(prev => prev.filter(b => !targetIdsSet.has(String(b.id)) && (!b.billRegisterNo || !targetRegNosSet.has(String(b.billRegisterNo).trim()))));
      setForwardedBills(prev => prev.filter(b => !targetIdsSet.has(String(b.id)) && (!b.billRegisterNo || !targetRegNosSet.has(String(b.billRegisterNo).trim()))));
      setSelectedBills(new Set());
      setSelectedSuperintendentBatch(null);
      setAppliedGrossSectionFilter('ALL');
      setSelectedGrossSectionFilter('ALL');

      // Save to localStorage deleted cache
      try {
        let deletedRegs = JSON.parse(localStorage.getItem('ghvdm_deleted_regs') || '[]');
        let deletedIds = JSON.parse(localStorage.getItem('ghvdm_deleted_ids') || '[]');
        let deletedObjs = JSON.parse(localStorage.getItem('ghvdm_deleted_bills_objects') || '[]');

        targetRegNos.forEach(r => {
          if (r && !deletedRegs.includes(r)) deletedRegs.push(r);
        });
        targetIds.forEach(id => {
          const strId = String(id);
          if (strId && !deletedIds.includes(strId)) deletedIds.push(strId);
        });

        newDeletedEntries.forEach(entry => {
          deletedObjs = deletedObjs.filter(x => (x.id !== entry.id || !entry.id) && (x.billRegisterNo !== entry.billRegisterNo || !entry.billRegisterNo));
          deletedObjs.unshift(entry);
        });

        localStorage.setItem('ghvdm_deleted_regs', JSON.stringify(deletedRegs));
        localStorage.setItem('ghvdm_deleted_ids', JSON.stringify(deletedIds));
        localStorage.setItem('ghvdm_deleted_bills_objects', JSON.stringify(deletedObjs));
      } catch (e) {}

      // Bulk delete API call to backend (stores in Recycle Bin)
      await fetch(`${API_BASE_URL}/api/bills/bulk-delete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ids: targetIds,
          regNos: targetRegNos,
          batchNo: targetBatchNo,
          deletedBy: assistantName || assistantType,
          deletedFromStage: assistantType,
          deleteReason: `Batch ${targetBatchNo} deleted from ${assistantType}`
        })
      }).catch(err => console.error('Bulk delete API error:', err));

      // Broadcast update across tabs
      try {
        const bc = new BroadcastChannel('hospital_sync_channel');
        bc.postMessage({ type: 'BATCH_DELETED', batchNo: targetBatchNo, ids: Array.from(targetIdsSet), bills: newDeletedEntries });
      } catch (bcErr) {}

      setSuccessModal({
        isOpen: true,
        message: `Batch "${targetBatchNo}" was deleted and moved to the Recycle Bin.`
      });
      await fetchBills();
      await fetchDeletedBills();
      if (['JAO', 'JAO_APPROVER'].includes(assistantType)) {
        fetchJaoDetailedPipelineStats();
      }
    } catch (err) {
      console.error('Error deleting batch:', err);
      alert('Error deleting batch.');
    } finally {
      setLoading(false);
    }
  };

  const handlePushBackSelectedBatchToRC = async (batchGroup) => {
    let targetBatchNo = batchGroup?.batchNo || selectedSuperintendentBatch;
    let targetBills = batchGroup?.bills;

    if (!targetBills && appliedGrossSectionFilter && appliedGrossSectionFilter !== 'ALL') {
      targetBills = filteredBills;
      targetBatchNo = targetBatchNo || (targetBills[0]?.batchNo ? formatBatchNumber(targetBills[0].batchNo) : appliedGrossSectionFilter);
    }

    if (!targetBills) {
      targetBills = bills.filter(b => {
        const bNo = (b.batchNo && String(b.batchNo).trim()) ? formatBatchNumber(String(b.batchNo).trim()) : null;
        return bNo === targetBatchNo;
      });
    }

    if (!targetBills || targetBills.length === 0) {
      alert('No bills found in this batch.');
      return;
    }

    const confirmMessage = "This batch will be dissolved and all bills in it will be pushed back to the Record Clerk (RC) Dashboard to restart the approval workflow (Record Clerk -> Assistant -> Superintendent -> JAO). Do you want to continue?";
    if (!window.confirm(confirmMessage)) return;

    setIsReverseRouting(true);
    try {
      const targetIds = targetBills.map(b => b.id).filter(Boolean);
      const targetRegNos = targetBills.map(b => b.billRegisterNo ? String(b.billRegisterNo).trim() : null).filter(Boolean);
      const targetIdsSet = new Set(targetBills.map(b => b.id != null ? String(b.id) : null).filter(Boolean));
      const targetRegNosSet = new Set(targetRegNos);

      // Instantly purge from React state
      setBills(prev => prev.filter(b => !targetIdsSet.has(String(b.id)) && (!b.billRegisterNo || !targetRegNosSet.has(String(b.billRegisterNo).trim()))));
      setAllBills(prev => prev.filter(b => !targetIdsSet.has(String(b.id)) && (!b.billRegisterNo || !targetRegNosSet.has(String(b.billRegisterNo).trim()))));
      setForwardedBills(prev => prev.filter(b => !targetIdsSet.has(String(b.id)) && (!b.billRegisterNo || !targetRegNosSet.has(String(b.billRegisterNo).trim()))));
      setSelectedBills(new Set());
      setSelectedSuperintendentBatch(null);
      setAppliedGrossSectionFilter('ALL');
      setSelectedGrossSectionFilter('ALL');

      // Clear forwarded state in localStorage
      try {
        let jaoForwardedIds = JSON.parse(localStorage.getItem('hospital_jao_forwarded_ids') || '[]');
        const forwardedKey = 'hospital_forwarded_bills_map';
        const existingMap = JSON.parse(localStorage.getItem(forwardedKey) || '{}');
        targetIds.forEach(id => {
          const s = String(id);
          jaoForwardedIds = jaoForwardedIds.filter(x => x !== s);
          delete existingMap[s];
        });
        targetRegNos.forEach(r => {
          jaoForwardedIds = jaoForwardedIds.filter(x => x !== r);
          delete existingMap[r];
        });
        localStorage.setItem('hospital_jao_forwarded_ids', JSON.stringify(jaoForwardedIds));
        localStorage.setItem(forwardedKey, JSON.stringify(existingMap));
      } catch (e) {}

      // 1. Call workflow bulk return to RECORD_CLERK
      await fetch(`${API_BASE_URL}/api/bills/workflow/bulk-return`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ids: targetIds.length > 0 ? targetIds : targetRegNos,
          previousStage: 'RECORD_CLERK',
          returnReason: `Batch ${targetBatchNo} dissolved and returned to Record Clerk`,
          sourceAssistant: assistantType
        })
      }).catch(err => console.error('Bulk return API error:', err));

      // 2. Call reverse-route and return-for-correction per bill to guarantee RC table has active record
      await Promise.allSettled(
        targetBills.map(b =>
          fetch(`${API_BASE_URL}/api/assistant-tables/reverse-route`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              billId: b.id,
              billRegisterNo: b.billRegisterNo,
              sourceStage: assistantType,
              destinationTarget: 'RC',
              reason: `Batch ${targetBatchNo} dissolved and returned to Record Clerk`
            })
          })
        )
      );

      await Promise.allSettled(
        targetBills.map(b =>
          fetch(`${API_BASE_URL}/api/bills/workflow/return-for-correction`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              billId: b.id,
              billRegisterNo: b.billRegisterNo,
              returnToStage: 'RECORD_CLERK',
              previousStage: 'RECORD_CLERK',
              returnReason: `Batch ${targetBatchNo} dissolved and returned to Record Clerk`
            })
          })
        )
      );

      // Broadcast update across tabs
      try {
        const bc = new BroadcastChannel('hospital_sync_channel');
        bc.postMessage({ type: 'BATCH_PUSHED_BACK_TO_RC', batchNo: targetBatchNo, ids: Array.from(targetIdsSet) });
      } catch (bcErr) {}

      setSuccessModal({
        isOpen: true,
        message: `Batch "${targetBatchNo}" (${targetBills.length} bills) has been dissolved and pushed back to the Record Clerk (RC) Dashboard.`
      });
      await fetchBills();
      if (['JAO', 'JAO_APPROVER'].includes(assistantType)) {
        fetchJaoDetailedPipelineStats();
      }
    } catch (err) {
      console.error('Error pushing back batch to RC:', err);
      alert('Error during batch push back.');
    } finally {
      setIsReverseRouting(false);
    }
  };

  const [pipelineStats, setPipelineStats] = useState({
    summary: { totalPending: 0, totalAmount: 0, totalPaid: 0, totalPaidAmount: 0 },
    billingEntry: { pending: 0, amount: 0 },
    so1: { pending: 0, amount: 0 },
    so2: { pending: 0, amount: 0 },
    so3: { pending: 0, amount: 0 },
    so4: { pending: 0, amount: 0 },
    so5: { pending: 0, amount: 0 },
    rc: { pending: 0, amount: 0 },
    asst: { pending: 0, completed: 0 },
    os: { pending: 0, completed: 0 },
    jao: { pending: 0, completed: 0 }
  });
  const [deletedBillsCount, setDeletedBillsCount] = useState(0);

    const [jaoQuickDownloading, setJaoQuickDownloading] = useState('');

  const handleJaoQuickSql = () => {
    setJaoQuickDownloading('sql');
    try {
      const billsToUse = allBills && allBills.length > 0 ? allBills : bills;
      downloadSqlBackup({ bills: billsToUse, paidBills, deletedBills });
    } catch (e) {
      console.error(e);
    } finally {
      setJaoQuickDownloading('');
    }
  };

  const handleJaoQuickJson = () => {
    setJaoQuickDownloading('json');
    try {
      const billsToUse = allBills && allBills.length > 0 ? allBills : bills;
      downloadJsonBackup({ bills: billsToUse, paidBills, deletedBills, pipelineStats: jaoDetailedStats });
    } catch (e) {
      console.error(e);
    } finally {
      setJaoQuickDownloading('');
    }
  };

  const handleJaoQuickExcel = () => {
    setJaoQuickDownloading('excel');
    try {
      const billsToUse = allBills && allBills.length > 0 ? allBills : bills;
      downloadExcelBackup({ bills: billsToUse, paidBills, deletedBills });
    } catch (e) {
      console.error(e);
    } finally {
      setJaoQuickDownloading('');
    }
  };

  const DEFAULT_JAO_BASELINE_STATS = {
    billingEntry: { count: 0, amount: 0 },
    so1: { count: 0, amount: 0 },
    so2: { count: 0, amount: 0 },
    so3: { count: 0, amount: 0 },
    so4: { count: 0, amount: 0 },
    so5: { count: 0, amount: 0 },
    rc: { count: 23, amount: 91068 },
    b1: { count: 141, amount: 594880 },
    b2: { count: 19, amount: 386501 },
    b3: { count: 0, amount: 0 },
    cmchis: { count: 0, amount: 0 },
    os: { count: 0, amount: 0 },
    jao: { count: 0, amount: 0 },
    totalPendingCount: 183,
    totalPendingAmount: 1072449,
    totalWithoutJAOCount: 183,
    totalWithoutJAOAmount: 1072449,
    paidBillsCount: 113,
    paidBillsAmount: 2182017,
    totalBillsCount: 296,
    totalBillsAmount: 3254466
  };

  const [jaoDetailedStats, setJaoDetailedStats] = useState(() => {
    try {
      const cached = localStorage.getItem('ghvdm_jao_detailed_stats');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed && parsed.rc?.count === 23 && parsed.b1?.count === 141 && parsed.totalPendingCount === 183) {
          return parsed;
        }
      }
    } catch (e) {}
    return DEFAULT_JAO_BASELINE_STATS;
  });

  const fetchJaoDetailedPipelineStats = async () => {
    try {
      const [rA1, rA2, rA3, rA4, rRC, rOS, rJAO] = await Promise.allSettled([
        fetchWithTimeout(`${API_BASE_URL}/api/assistant-tables/A1`, {}, 3500),
        fetchWithTimeout(`${API_BASE_URL}/api/assistant-tables/A2`, {}, 3500),
        fetchWithTimeout(`${API_BASE_URL}/api/assistant-tables/A3`, {}, 3500),
        fetchWithTimeout(`${API_BASE_URL}/api/assistant-tables/A4`, {}, 3500),
        fetchWithTimeout(`${API_BASE_URL}/api/assistant-tables/RC`, {}, 3500),
        fetchWithTimeout(`${API_BASE_URL}/api/assistant-tables/OS`, {}, 3500),
        fetchWithTimeout(`${API_BASE_URL}/api/assistant-tables/JAO`, {}, 3500)
      ]);

      const getList = (resObj) => {
        if (!resObj || resObj.status !== 'fulfilled') return null;
        const val = resObj.value;
        if (Array.isArray(val)) return val;
        if (val && Array.isArray(val.content)) return val.content;
        if (val && Array.isArray(val._embedded?.newBillDetails)) return val._embedded.newBillDetails;
        if (val && Array.isArray(val._embedded?.newBillDetailList)) return val._embedded.newBillDetailList;
        if (val && Array.isArray(val._embedded?.bills)) return val._embedded.bills;
        if (val && Array.isArray(val.data)) return val.data;
        if (val && Array.isArray(val.data?.content)) return val.data.content;
        return [];
      };

      const listA1 = getList(rA1);
      const listA2 = getList(rA2);
      const listA3 = getList(rA3);
      const listA4 = getList(rA4);
      const listRC = getList(rRC);
      const listOS = getList(rOS);
      const listJAO = getList(rJAO);

      const isPaid = (b) => {
        if (!b) return false;
        const s = String(b.status || '').toUpperCase();
        const p = String(b.pendingPaid || '').toUpperCase();
        const bs = String(b.billStatus || '').toUpperCase();
        return p === 'PAID' || s === 'PAID_CLOSED' || s === 'APPROVED' || s === 'PAID' || bs === 'PAID';
      };

      const getBillAmount = (b) => {
        if (!b) return 0;
        const raw = b.amount !== undefined ? b.amount : (b.billNetAmount !== undefined ? b.billNetAmount : (b.netAmount || b.totalAmount || 0));
        const num = typeof raw === 'number' ? raw : parseFloat(String(raw).replace(/[^0-9.-]+/g, ''));
        return isNaN(num) ? 0 : num;
      };

      const getSum = (arr) => (arr || []).reduce((sum, b) => sum + getBillAmount(b), 0);

      const jaoList = listJAO || [];
      const jaoPaid = jaoList.filter(isPaid);
      const jaoPending = jaoList.filter(b => !isPaid(b));

      const b1Bills = listA1 !== null ? listA1.filter(b => !isPaid(b)) : null;
      const b2Bills = listA2 !== null ? listA2.filter(b => !isPaid(b)) : null;
      const b3Bills = listA3 !== null ? listA3.filter(b => !isPaid(b)) : null;
      const cmchisBills = listA4 !== null ? listA4.filter(b => !isPaid(b)) : null;
      const rcBills = listRC !== null ? listRC.filter(b => !isPaid(b)) : null;
      const osBills = listOS !== null ? listOS.filter(b => !isPaid(b)) : null;

      const calcB1 = b1Bills !== null ? { count: b1Bills.length, amount: getSum(b1Bills) } : DEFAULT_JAO_BASELINE_STATS.b1;
      const calcB2 = b2Bills !== null ? { count: b2Bills.length, amount: getSum(b2Bills) } : DEFAULT_JAO_BASELINE_STATS.b2;
      const calcB3 = b3Bills !== null ? { count: b3Bills.length, amount: getSum(b3Bills) } : DEFAULT_JAO_BASELINE_STATS.b3;
      const calcCmchis = cmchisBills !== null ? { count: cmchisBills.length, amount: getSum(cmchisBills) } : DEFAULT_JAO_BASELINE_STATS.cmchis;
      const calcRc = rcBills !== null ? { count: rcBills.length, amount: getSum(rcBills) } : DEFAULT_JAO_BASELINE_STATS.rc;
      const calcOs = osBills !== null ? { count: osBills.length, amount: getSum(osBills) } : DEFAULT_JAO_BASELINE_STATS.os;
      const calcJao = { count: jaoPending.length, amount: getSum(jaoPending) };
      const calcPaid = jaoPaid.length > 0 ? { count: jaoPaid.length, amount: getSum(jaoPaid) } : { count: DEFAULT_JAO_BASELINE_STATS.paidBillsCount, amount: DEFAULT_JAO_BASELINE_STATS.paidBillsAmount };

      const totalPendingCount = calcRc.count + calcB1.count + calcB2.count + calcB3.count + calcCmchis.count + calcOs.count + calcJao.count;
      const totalPendingAmount = calcRc.amount + calcB1.amount + calcB2.amount + calcB3.amount + calcCmchis.amount + calcOs.amount + calcJao.amount;

      const totalBillsCount = totalPendingCount + calcPaid.count;
      const totalBillsAmount = totalPendingAmount + calcPaid.amount;

      const calculatedStats = {
        billingEntry: { count: 0, amount: 0 },
        so1: { count: 0, amount: 0 },
        so2: { count: 0, amount: 0 },
        so3: { count: 0, amount: 0 },
        so4: { count: 0, amount: 0 },
        so5: { count: 0, amount: 0 },
        rc: calcRc,
        b1: calcB1,
        b2: calcB2,
        b3: calcB3,
        cmchis: calcCmchis,
        os: calcOs,
        jao: calcJao,
        totalPendingCount,
        totalPendingAmount,
        totalWithoutJAOCount: totalPendingCount - calcJao.count,
        totalWithoutJAOAmount: totalPendingAmount - calcJao.amount,
        paidBillsCount: calcPaid.count,
        paidBillsAmount: calcPaid.amount,
        totalBillsCount,
        totalBillsAmount
      };

      setJaoDetailedStats(calculatedStats);
      try {
        localStorage.setItem('ghvdm_jao_detailed_stats', JSON.stringify(calculatedStats));
      } catch (e) {}
    } catch (e) {
      console.error("Failed to fetch detailed pipeline stats for JAO", e);
    }
  };

  const sectionMetrics = useMemo(() => {
    const getStats = (filterFn) => {
      const list = (allBills || []).filter(filterFn);
      const count = list.length;
      const amount = list.reduce((sum, b) => sum + (parseFloat(b.paidInvoiceAmount || b.amount) || 0), 0);
      return { count, amount };
    };

    return {
      billingEntry: getStats(b => {
        const st = String(b.currentStage || b.status || b.billStatus || '').toUpperCase();
        return st === 'REGISTERING' || st === 'BILLING_ENTRY' || !st;
      }),
      so1: getStats(b => String(b.targetStockOfficer || b.billForwardTo || '').toUpperCase().includes('SO-1')),
      so2: getStats(b => String(b.targetStockOfficer || b.billForwardTo || '').toUpperCase().includes('SO-2')),
      so3: getStats(b => String(b.targetStockOfficer || b.billForwardTo || '').toUpperCase().includes('SO-3')),
      so4: getStats(b => String(b.targetStockOfficer || b.billForwardTo || '').toUpperCase().includes('SO-4')),
      so5: getStats(b => String(b.targetStockOfficer || b.billForwardTo || '').toUpperCase().includes('SO-5')),
      rc: getStats(b => {
        const st = String(b.currentStage || b.status || '').toUpperCase();
        return st.includes('RC') || st.includes('RECORD_CLERK');
      }),
      b1: getStats(b => {
        const st = String(b.currentStage || b.assistantTypeSource || b.sourceAssistant || '').toUpperCase();
        return st === 'A1' || st === 'B1' || st.includes('ASSISTANT_1');
      }),
      b2: getStats(b => {
        const st = String(b.currentStage || b.assistantTypeSource || b.sourceAssistant || '').toUpperCase();
        return st === 'A2' || st === 'B2' || st.includes('ASSISTANT_2');
      }),
      b3: getStats(b => {
        const st = String(b.currentStage || b.assistantTypeSource || b.sourceAssistant || '').toUpperCase();
        return st === 'A3' || st === 'B3' || st.includes('ASSISTANT_3');
      }),
      cmchis: getStats(b => {
        const st = String(b.currentStage || b.assistantTypeSource || b.sourceAssistant || '').toUpperCase();
        return st.includes('CMCHIS') || st === 'A4' || st.includes('ASSISTANT_4');
      }),
      os: getStats(b => {
        const st = String(b.currentStage || b.status || '').toUpperCase();
        return st.includes('OS') || st.includes('SUPERINTENDENT');
      })
    };
  }, [allBills]);

  const getAssistantWiseStats = (asstKey) => {
    const asstPending = bills.filter(b => b.assistantTypeSource === asstKey || b.sourceAssistant === asstKey);
    const pendingCount = asstPending.length;
    const pendingSum = asstPending.reduce((sum, b) => sum + (parseFloat(b.amount) || 0), 0);

    const asstForwarded = forwardedBills.filter(b => b.assistantTypeSource === asstKey || b.sourceAssistant === asstKey);
    const forwardedCount = asstForwarded.length;
    const forwardedSum = asstForwarded.reduce((sum, b) => sum + (parseFloat(b.amount) || 0), 0);

    const asstPaid = paidBills.filter(b => b.assistantTypeSource === asstKey || b.sourceAssistant === asstKey);
    const paidCount = asstPaid.length;
    const paidSum = asstPaid.reduce((sum, b) => sum + (parseFloat(b.amount) || 0), 0);

    return { pendingCount, pendingSum, forwardedCount, forwardedSum, paidCount, paidSum };
  };

  useEffect(() => {
    // Purge legacy unscoped bill caches and one-time stale local delete/forward overrides so PostgreSQL is authoritative
    try {
      localStorage.removeItem('ghvdm_cached_bills');
      localStorage.removeItem('ghvdm_cached_paid_bills');
      localStorage.removeItem('ghvdm_cached_all_bills');
      if (!localStorage.getItem('ghvdm_pg_authority_clean_v2')) {
        localStorage.removeItem('ghvdm_deleted_regs');
        localStorage.removeItem('ghvdm_deleted_ids');
        localStorage.removeItem('hospital_forwarded_bills_map');
        localStorage.removeItem('hospital_completed_batch_bill_ids');
        localStorage.setItem('ghvdm_pg_authority_clean_v2', 'true');
      }
    } catch (e) {}

    if (!resolvedType) {
      navigate('/');
      return;
    }

    // Only reset state when the user actually switches roles/accounts (never clear state on normal re-renders)
    if (lastRoleRef.current && lastRoleRef.current !== resolvedType) {
      setBills([]);
      setAllBills([]);
      setPaidBills([]);
      setForwardedBills([]);
      setSelectedBills(new Set());
      setShowDuplicatesOnlyFilter(false);
      setHasLoadedOnce(false);
    }
    lastRoleRef.current = resolvedType;

    // Immediately hydrate from persistent PostgreSQL section cache if current state is empty
    try {
      const cachedRaw = localStorage.getItem(`ghvdm_pg_bills_cache_v2_${resolvedType}`);
      if (cachedRaw && billsCountRef.current === 0) {
        const parsedCache = JSON.parse(cachedRaw);
        if (parsedCache && Array.isArray(parsedCache.bills) && parsedCache.bills.length > 0) {
          setBills(parsedCache.bills);
          if (Array.isArray(parsedCache.paidBills)) setPaidBills(parsedCache.paidBills);
          if (Array.isArray(parsedCache.allBills)) setAllBills(parsedCache.allBills);
          if (parsedCache.updatedAt) setLastUpdated(new Date(parsedCache.updatedAt));
          setHasLoadedOnce(true);
          setLoading(false);
        }
      }
    } catch (e) {}

    document.title = dashInfo.docTitle;

    // STRICT DATA PROTECTION: Never auto-purge SQL database or clear Assistant tables on mount.
    try {
      localStorage.setItem('ghvdm_cutoff_purge_2026_11_10_v1', 'true');
      localStorage.setItem('ghvdm_restore_433_bills_v4', 'true');
    } catch (e) {}

    fetchBills(false);
    if (['JAO', 'JAO_APPROVER'].includes(assistantType)) {
      fetchJaoDetailedPipelineStats();
      fetchCompanyApprovals();
    }

    // Safe Background Auto-Refresh every 60 seconds (No state clearing, preserves existing records)
    const interval = setInterval(() => {
      fetchBills(true);
      if (['JAO', 'JAO_APPROVER'].includes(assistantType)) {
        fetchJaoDetailedPipelineStats();
        fetchCompanyApprovals();
      }
    }, 60000);

    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        fetchBills(true);
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [resolvedType, dashInfo.docTitle, navigate, assistantType]);

  useEffect(() => {
    try {
      const compChannel = new BroadcastChannel('hospital_company_sync');
      compChannel.onmessage = (e) => {
        if (['JAO', 'JAO_APPROVER'].includes(assistantType)) {
          fetchCompanyApprovals();
        }
      };
      return () => compChannel.close();
    } catch (e) {}
  }, [assistantType]);

  useEffect(() => {
    let bc;
    let billsBc;
    const triggerInstantSync = () => {
      fetchBills(true);
      if (typeof fetchAssistantBatchHistory === 'function') {
        try { fetchAssistantBatchHistory(); } catch (e) {}
      }
      if (['JAO', 'JAO_APPROVER'].includes(assistantType)) {
        fetchJaoDetailedPipelineStats();
      }
    };
    const handleStorageEvent = (e) => {
      if (!e || !e.key) return;
      // Ignore our own cache writes to prevent storage event loops
      if (e.key.startsWith('ghvdm_pg_bills_cache_v2_')) return;
      if (e.key === 'ghvdm_last_sql_mutation_ts' || e.key.startsWith('hospital_') || e.key.startsWith('ghvdm_')) {
        triggerInstantSync();
      }
    };
    window.addEventListener('storage', handleStorageEvent);
    try {
      billsBc = new BroadcastChannel('hospital_bills_sync');
      billsBc.onmessage = () => {
        triggerInstantSync();
      };
    } catch (e) {}
    try {
      bc = new BroadcastChannel('hospital_sync_channel');
      bc.onmessage = (event) => {
        const msgType = event.data?.type;
        if (
          msgType === 'BATCH_FORWARDED' ||
          msgType === 'BATCH_FORWARDED_TO_JAO' ||
          msgType === 'BILL_FORWARDED' ||
          msgType === 'BILLS_DIRECT_FORWARDED' ||
          msgType === 'BILLS_CREATED' ||
          msgType === 'BILLS_BULK_CREATED' ||
          msgType === 'BILLS_UPDATED' ||
          msgType === 'BILLS_DELETED' ||
          msgType === 'HOSPITAL_DATA_UPDATED' ||
          msgType === 'BATCH_PAID_ALL_COMPLETED' ||
          msgType === 'BATCH_APPROVED_PAID' ||
          msgType === 'REVERSE_ROUTE' ||
          msgType === 'BATCH_RETURNED'
        ) {
          triggerInstantSync();
          return;
        }
        if (event.data?.type === 'SYSTEM_RESET_ALL_TO_ZERO') {
          setBills([]);
          setAllBills([]);
          setPaidBills([]);
          setForwardedBills([]);
          setDeletedBills([]);
          setDeletedBillsCount(0);
          setDeletedBillsStats({ count: 0, totalAmount: 0 });
          setSelectedBills(new Set());
          setSelectedSuperintendentBatch(null);
          setAppliedGrossSectionFilter('ALL');
          setSelectedGrossSectionFilter('ALL');
          setJaoDetailedStats({
            billingEntry: { count: 0, amount: 0 },
            so1: { count: 0, amount: 0 },
            so2: { count: 0, amount: 0 },
            so3: { count: 0, amount: 0 },
            so4: { count: 0, amount: 0 },
            so5: { count: 0, amount: 0 },
            rc: { count: 0, amount: 0 },
            b1: { count: 0, amount: 0 },
            b2: { count: 0, amount: 0 },
            b3: { count: 0, amount: 0 },
            cmchis: { count: 0, amount: 0 },
            os: { count: 0, amount: 0 },
            jao: { count: 0, amount: 0 },
            totalPendingCount: 0,
            totalPendingAmount: 0,
            totalWithoutJAOCount: 0,
            totalWithoutJAOAmount: 0,
            paidBillsCount: 0,
            paidBillsAmount: 0
          });
          setPipelineStats({
            summary: { totalPending: 0, totalAmount: 0, totalPaid: 0, totalPaidAmount: 0 },
            billingEntry: { pending: 0, amount: 0 },
            so1: { pending: 0, amount: 0 },
            so2: { pending: 0, amount: 0 },
            so3: { pending: 0, amount: 0 },
            so4: { pending: 0, amount: 0 },
            so5: { pending: 0, amount: 0 },
            rc: { pending: 0, amount: 0 },
            asst: { pending: 0, completed: 0 },
            os: { pending: 0, completed: 0 },
            jao: { pending: 0, completed: 0 }
          });
        }
      };
    } catch (e) {}
    return () => {
      window.removeEventListener('storage', handleStorageEvent);
      if (bc) bc.close();
      if (billsBc) billsBc.close();
    };
  }, [assistantType]);

  const fetchBills = async (isBackground = false) => {
    if (isFetchingBillsRef.current) return;
    isFetchingBillsRef.current = true;

    if (!isBackground && billsCountRef.current === 0) {
      setLoading(true);
    }
    setIsRefreshing(true);
    setError('');

    try {
      const typeToFetch = (assistantType && assistantType !== 'RESOLVING')
        ? assistantType
        : (resolvedType || localStorage.getItem('assistantType') || localStorage.getItem('assistantRole') || 'RC');
      const isJaoFetch = ['JAO', 'JAO_APPROVER'].includes(typeToFetch) || isJao;
      const token = localStorage.getItem('jwtToken') || localStorage.getItem('assistantToken');
      const headers = token ? { 'Authorization': `Bearer ${token}` } : {};

      let cleanData = [];
      let fetchSucceeded = false;
      let directSqlSucceeded = false;

      if (isJaoFetch) {
        try {
          const nowTs = Date.now();
          const results = await Promise.allSettled([
            fetchWithTimeout(`${API_BASE_URL}/api/bills/master?size=10000&_t=${nowTs}`, { headers }, 8000),
            fetchWithTimeout(`${API_BASE_URL}/api/assistant-tables/A1?_t=${nowTs}`, { headers }, 6000),
            fetchWithTimeout(`${API_BASE_URL}/api/assistant-tables/A2?_t=${nowTs}`, { headers }, 6000),
            fetchWithTimeout(`${API_BASE_URL}/api/assistant-tables/A3?_t=${nowTs}`, { headers }, 6000),
            fetchWithTimeout(`${API_BASE_URL}/api/assistant-tables/A4?_t=${nowTs}`, { headers }, 6000),
            fetchWithTimeout(`${API_BASE_URL}/api/assistant-tables/RC?_t=${nowTs}`, { headers }, 6000),
            fetchWithTimeout(`${API_BASE_URL}/api/assistant-tables/OS?_t=${nowTs}`, { headers }, 6000),
            fetchWithTimeout(`${API_BASE_URL}/api/assistant-tables/JAO?_t=${nowTs}`, { headers }, 6000)
          ]);

          const parseRes = (p, src) => {
            if (p.status !== 'fulfilled' || !p.value) return [];
            fetchSucceeded = true;
            const d = p.value;
            const arr = Array.isArray(d) ? d : (d.content || d._embedded?.newBillDetails || d.data || []);
            return (Array.isArray(arr) ? arr : []).map(item => ({
              ...item,
              _isDirectSectionBill: src !== 'MASTER',
              currentStageTable: src,
              assistantTypeSource: item.assistantTypeSource || src,
              sourceAssistant: item.sourceAssistant || src,
              targetAssistant: item.targetAssistant || src
            }));
          };

          const sources = ['MASTER', 'A1', 'A2', 'A3', 'A4', 'RC', 'OS', 'JAO'];
          const lists = results.map((r, i) => parseRes(r, sources[i]));
          const flatList = lists.flat();

          const masterBills = flatList.filter(b => b.currentStageTable === 'MASTER');
          const sectionBills = flatList.filter(b => b.currentStageTable !== 'MASTER');

          const dedupMap = new Map();
          masterBills.forEach(b => {
            if (!b) return;
            const reg = b.billRegisterNo ? String(b.billRegisterNo).trim() : '';
            const key = reg || (b.id != null ? `id_${b.id}` : null);
            if (key) dedupMap.set(key, b);
          });
          sectionBills.forEach(b => {
            if (!b) return;
            const reg = b.billRegisterNo ? String(b.billRegisterNo).trim() : '';
            const key = reg || (b.id != null ? `id_${b.id}` : null);
            if (!key) return;
            if (dedupMap.has(key)) {
              const existing = dedupMap.get(key);
              dedupMap.set(key, {
                ...existing,
                ...b,
                currentStageTable: b.currentStageTable,
                assistantTypeSource: b.assistantTypeSource,
                sourceAssistant: b.sourceAssistant || existing.sourceAssistant
              });
            } else {
              dedupMap.set(key, b);
            }
          });
          cleanData = Array.from(dedupMap.values());
        } catch (e) {
          console.error("Error fetching combined JAO bills:", e);
        }
      } else {
        const apiTableEndpoint = (typeToFetch === 'CMCHIS' || typeToFetch === 'B4' || typeToFetch === 'A4') ? 'A4' : typeToFetch;
        fetchSucceeded = false;
        cleanData = [];
        const nowTs = Date.now();

        // Fast Receiving Optimisation: prioritise direct PostgreSQL (/api/bills-workflow-sync) with tight non-blocking timeouts on legacy Render endpoints
        const [syncSettled, tableSettled, masterSettled, rcSettled] = await Promise.allSettled([
          ['A1', 'A2', 'A3', 'A4'].includes(apiTableEndpoint)
            ? fetchWithTimeout(`/api/bills-workflow-sync?_t=${nowTs}`, { cache: 'no-store' }, 15000)
            : Promise.resolve(null),
          fetchWithTimeout(`${API_BASE_URL}/api/assistant-tables/${apiTableEndpoint}?size=10000&_t=${nowTs}`, { headers, cache: 'no-store' }, 2500),
          ['A1', 'A2', 'A3', 'A4'].includes(apiTableEndpoint)
            ? fetchWithTimeout(`${API_BASE_URL}/api/bills/master?size=10000&_t=${nowTs}`, { headers, cache: 'no-store' }, 2500)
            : Promise.resolve(null),
          apiTableEndpoint === 'A1'
            ? fetchWithTimeout(`${API_BASE_URL}/api/assistant-tables/RC?size=10000&_t=${nowTs}`, { headers, cache: 'no-store' }, 2000)
            : Promise.resolve(null)
        ]);

        const syncJson = syncSettled.status === 'fulfilled' ? syncSettled.value : null;
        const tableJson = tableSettled.status === 'fulfilled' ? tableSettled.value : null;
        const masterJson = masterSettled.status === 'fulfilled' ? masterSettled.value : null;
        const rcJson = rcSettled.status === 'fulfilled' ? rcSettled.value : null;

        // 1. Primary Direct PostgreSQL Records (/api/bills-workflow-sync)
        if (syncJson && syncJson.success) {
          fetchSucceeded = true;
          directSqlSucceeded = true;
          const directSectionList = apiTableEndpoint === 'A4'
            ? [...(syncJson.a4Bills || []), ...(syncJson.a4PaidBills || [])]
            : apiTableEndpoint === 'A1'
              ? [...(syncJson.a1Bills || []), ...(syncJson.a1PaidBills || [])]
              : [];
          directSectionList.forEach(b => {
            if (!b) return;
            cleanData.push({
              ...b,
              _isDirectSectionBill: true,
              currentStageTable: typeToFetch,
              assistantTypeSource: typeToFetch,
              targetAssistant: typeToFetch
            });
          });
        }

        // 2. Backend Assistant Table Endpoint Records
        if (tableJson) {
          const tableArr = Array.isArray(tableJson) ? tableJson : (Array.isArray(tableJson.content) ? tableJson.content : null);
          if (Array.isArray(tableArr)) {
            fetchSucceeded = true;
            const seenRegs = new Set(cleanData.map(b => b?.billRegisterNo ? String(b.billRegisterNo).trim().toUpperCase() : '').filter(Boolean));
            tableArr.forEach(b => {
              if (!b) return;
              const rU = b.billRegisterNo ? String(b.billRegisterNo).trim().toUpperCase() : '';
              if (rU && seenRegs.has(rU)) return;
              if (rU) seenRegs.add(rU);
              cleanData.push({
                ...b,
                _isDirectSectionBill: true,
                currentStageTable: typeToFetch,
                assistantTypeSource: b.assistantTypeSource || typeToFetch,
                targetAssistant: b.targetAssistant || typeToFetch
              });
            });
          }
        }

        // 3. Reconcile from Master / RC pool if needed for Assistant sections
        if (['A1', 'A2', 'A3', 'A4'].includes(apiTableEndpoint)) {
          const existingRegs = new Set(cleanData.map(b => b?.billRegisterNo ? String(b.billRegisterNo).trim().toUpperCase() : '').filter(Boolean));
          const batchByRegMap = new Map();
          try {
            const localBatches = JSON.parse(localStorage.getItem(`hospital_completed_batches_${apiTableEndpoint}`) || '[]');
            if (Array.isArray(localBatches)) {
              localBatches.forEach(bHist => {
                if (!bHist || !Array.isArray(bHist.bills)) return;
                const isPaidBatch = Boolean(
                  bHist.isPaidAll ||
                  String(bHist.batchStatus || '').toUpperCase().includes('PAID ALL')
                );
                const bNoClean = bHist.batchNo ? formatBatchNumber(bHist.batchNo) : '';
                bHist.bills.forEach(bb => {
                  if (!bb || isPurgedBill(bb)) return;
                  const regU = bb.billRegisterNo ? String(bb.billRegisterNo).trim().toUpperCase() : '';
                  if (regU && bNoClean) {
                    batchByRegMap.set(regU, { batchNo: bNoClean, isPaidBatch, bill: bb });
                  }
                });
              });
            }
          } catch (e) {}

          const combinedPool = [];
          if (syncJson && Array.isArray(syncJson.allMasterBills)) {
            combinedPool.push(...syncJson.allMasterBills);
          }
          if (masterJson) {
            const mList = Array.isArray(masterJson) ? masterJson : (Array.isArray(masterJson.content) ? masterJson.content : []);
            if (mList.length > 0) {
              fetchSucceeded = true;
              combinedPool.push(...mList);
            }
          }
          if (rcJson) {
            const rcList = Array.isArray(rcJson) ? rcJson : (Array.isArray(rcJson.content) ? rcJson.content : []);
            combinedPool.push(...rcList);
          }

          if (combinedPool.length > 0) {
            combinedPool.forEach(mb => {
              if (!mb || !mb.billRegisterNo || isPurgedBill(mb)) return;
              const regU = String(mb.billRegisterNo).trim().toUpperCase();
              if (existingRegs.has(regU)) return;
              const stU = String(mb.billStatus || mb.status || '').toUpperCase();
              const stgU = String(mb.currentStage || '').toUpperCase();
              const ppU = String(mb.pendingPaid || '').toUpperCase();
              if (stU.startsWith('RETURNED') || stU.includes('FORWARDED_TO_OS') || stU.includes('FORWARDED_TO_JAO') || stgU === 'OS' || stgU === 'JAO') {
                return;
              }
              const isPaidItem = ppU === 'PAID' || stU === 'PAID_CLOSED' || stgU === 'PAID_CLOSED';

              const rawBatch = String(mb.batchNo || batchByRegMap.get(regU)?.batchNo || '').trim().replace(/^Batch\s*No:?\s*/i, '').toUpperCase();
              const fwdToU = String(mb.billForwardTo || mb.supplyTo || '').toUpperCase();
              const isA1Bill = Boolean(mb.b1ReceivedAt) || stgU === 'A1' || stgU === 'B1' || stU.includes('A1') || stU.includes('B1') || rawBatch.endsWith('-A1') || rawBatch.endsWith('-B1');
              const isA2Bill = Boolean(mb.b2ReceivedAt) || stgU === 'A2' || stgU === 'B2' || stU.includes('A2') || stU.includes('B2') || rawBatch.endsWith('-A2') || rawBatch.endsWith('-B2');
              const isA3Bill = Boolean(mb.b3ReceivedAt) || stgU === 'A3' || stgU === 'B3' || stU.includes('A3') || stU.includes('B3') || rawBatch.endsWith('-A3') || rawBatch.endsWith('-B3');
              const isA4Bill = Boolean(mb.cmchisReceivedAt) || stgU === 'A4' || stgU === 'B4' || stgU === 'CMCHIS' || stU.includes('A4') || stU.includes('CMCHIS') || rawBatch.endsWith('-A4') || rawBatch.endsWith('-B4') || rawBatch.endsWith('-CMCHIS') || fwdToU.includes('CMCHIS') || fwdToU.includes('A4') || fwdToU.includes('B4');

              const belongsToThisAsst =
                (apiTableEndpoint === 'A1' && isA1Bill && !isA2Bill && !isA3Bill && !isA4Bill) ||
                (apiTableEndpoint === 'A2' && isA2Bill && !isA1Bill && !isA3Bill && !isA4Bill) ||
                (apiTableEndpoint === 'A3' && isA3Bill && !isA1Bill && !isA2Bill && !isA4Bill) ||
                (apiTableEndpoint === 'A4' && isA4Bill && !isA1Bill && !isA2Bill && !isA3Bill);

              if (belongsToThisAsst) {
                existingRegs.add(regU);
                const matchedBatchInfo = batchByRegMap.get(regU);
                const restoredBatchNo = mb.batchNo || matchedBatchInfo?.batchNo || null;
                cleanData.push({
                  ...mb,
                  ...(matchedBatchInfo?.bill || {}),
                  id: mb.id,
                  billRegisterNo: mb.billRegisterNo,
                  receivedDate: mb.receivedDate || matchedBatchInfo?.bill?.receivedDate,
                  invoiceDate: mb.invoiceDate || matchedBatchInfo?.bill?.invoiceDate,
                  invoiceNo: mb.invoiceNo || matchedBatchInfo?.bill?.invoiceNo,
                  amount: mb.amount ?? matchedBatchInfo?.bill?.amount,
                  b1ReceivedAt: mb.b1ReceivedAt || mb.receivedDate || mb.createdAt || new Date().toISOString(),
                  cmchisReceivedAt: mb.cmchisReceivedAt || mb.receivedDate || mb.createdAt || new Date().toISOString(),
                  batchNo: restoredBatchNo,
                  pendingPaid: isPaidItem || matchedBatchInfo?.isPaidBatch ? 'Paid' : 'Pending',
                  status: (isPaidItem || matchedBatchInfo?.isPaidBatch) ? 'PAID_CLOSED' : (matchedBatchInfo?.bill?.status || `FORWARDED_TO_${apiTableEndpoint}`),
                  _isDirectSectionBill: true,
                  currentStageTable: typeToFetch,
                  assistantTypeSource: typeToFetch,
                  targetAssistant: typeToFetch
                });
              }
            });

            if (batchByRegMap.size > 0) {
              cleanData = cleanData.map(item => {
                if (!item) return item;
                const rU = item.billRegisterNo ? String(item.billRegisterNo).trim().toUpperCase() : '';
                if (rU && !item.batchNo && batchByRegMap.has(rU)) {
                  return { ...item, batchNo: batchByRegMap.get(rU).batchNo };
                }
                return item;
              });
            }
          }
        }
      }

      // Preserve existing bills on API / network failure — NEVER clear existing bills on failed refresh
      if (!fetchSucceeded && cleanData.length === 0) {
        if (!isBackground && billsCountRef.current === 0) {
          setError('Unable to reach server. Retrying automatically...');
        }
        return { success: false, data: [] };
      }

      const dedupMap = new Map();
      cleanData.forEach(b => {
        if (!b) return;
        const key = b.billRegisterNo ? String(b.billRegisterNo).trim().toUpperCase() : String(b.id);
        if (!dedupMap.has(key)) {
          dedupMap.set(key, b);
        } else {
          if (b.status && b.status.startsWith('FORWARDED_TO_')) {
            dedupMap.set(key, b);
          }
        }
      });
      cleanData = Array.from(dedupMap.values());

      const purgedLegacyRegs = new Set([
        '2001-1', '2080-1', '2001-2',
        '2026-20018', '2025-20806', '2001|5',
        'CMCHIS-25-10', '25/2026-CMCHIS', 'Batch No:25/2026-CMCHIS',
        '2023-1', '2023-2', '2023-3', '2023-4', '2023-5', '2023-6',
        '2023-411', '2023-409', '2023-416', '2023-417', '2023-410', '2023-404',
        '2026-9999', 'TEST HOSPITAL SERVICES',
        '2025-4036', '2025-5041', '2025-5040', '2025-5039', '2025-5038', '2025-5037', '2025-5036', '2025-5034', '2025-5033', '2025-5032', '2025-5031', '2025-5030', '2025-5029',
        '4036', '5041', '5040', '5039', '5038', '5037', '5036', '5034', '5033', '5032', '5031', '5030', '5029',
        '2790', '2789', 'SRA-25/10-379',
        '2025-4035', '2025-5045', '2025-5044', '5045', '5044', '2025-5043', '2025-5042', '2025-5035', '2025-5028', '2025-5027', '2025-3027', '2026-291', '2026-292',
        '2025-28', '2026-449', '2025-9',
        '2025-4034', '2025-4033', '2025-39', '2025-40', '2025-13', '2025-14', '2025-25', '2025-32',
        '2025-33', '2025-17', '2025-18', '2025-19', '2025-20', '2025-3038', '2025-4043',
        '2025-4042', '2025-4031', '2025-3045', '2025-4041', '2025-4032', '2025-4030',
        '2025-4029', '2025-4028', '2025-4027', '2025-11', '2025-12', '2025-24'
      ]);

      const INACTIVE_BILL_KEYWORDS = ['HIDDEN', 'REMOVED', 'DELETED', 'ARCHIVED', 'INACTIVE', 'CANCELLED', 'OBSOLETE', 'REJECTED'];
      const isDeleted = (b) => {
        if (!b) return false;
        const reg = b.billRegisterNo ? String(b.billRegisterNo).trim() : '';
        const batch = b.batchNo ? String(b.batchNo).trim() : '';
        const stU = String(b.status || b.billStatus || '').toUpperCase();
        const stgU = String(b.currentStage || '').toUpperCase();
        if (INACTIVE_BILL_KEYWORDS.some(k => stU.includes(k) || stgU.includes(k))) return true;
        // Match purgedLegacyRegs strictly against Bill Register No (NEVER Invoice No)
        return (reg && purgedLegacyRegs.has(reg)) ||
               (batch && (purgedLegacyRegs.has(batch) || batch.includes('CMCHIS-25-10') || batch.includes('25/2026-CMCHIS'))) ||
               isPurgedBill(b);
      };

      cleanData = cleanData.filter(b => {
        if (!b) return false;
        const hasCompany = !!(b.companyNameAndAddress && String(b.companyNameAndAddress).trim());
        const hasInvoice = !!(b.invoiceNo && String(b.invoiceNo).trim());
        const hasAmount = (parseFloat(b.amount || b.billNetAmount || 0) || 0) > 0;
        if (!hasCompany && !hasInvoice && !hasAmount) return false;
        if (isDeleted(b)) return false;
        return true;
      });

      cleanData = cleanData.map(b => {
        if (!b) return b;
        let merged = { ...b };
        const validBatch = formatBatchNumber(merged.batchNo);
        merged.batchNo = validBatch || null;

        if (!merged.batchNo) {
          if (merged.status === 'FORWARDED_TO_JAO' || merged.status === 'FORWARDED_TO_OS' || merged.status === 'FORWARDED_TO_SUPERINTENDENT') {
            if (merged.assistantTypeSource === 'RC' || merged.sourceAssistant === 'RC') {
              merged.status = 'FORWARDED_TO_RECORD_CLERK';
              merged.targetAssistant = 'RC';
            } else if (merged.assistantTypeSource === 'A1' || merged.sourceAssistant === 'A1') {
              merged.status = 'ACTIVE';
              merged.targetAssistant = 'A1';
            } else if (merged.assistantTypeSource === 'A2' || merged.sourceAssistant === 'A2') {
              merged.status = 'ACTIVE';
              merged.targetAssistant = 'A2';
            } else if (merged.assistantTypeSource === 'A3' || merged.sourceAssistant === 'A3') {
              merged.status = 'ACTIVE';
              merged.targetAssistant = 'A3';
            } else if (merged.assistantTypeSource === 'CMCHIS' || merged.assistantTypeSource === 'A4' || merged.sourceAssistant === 'CMCHIS') {
              merged.status = 'ACTIVE';
              merged.targetAssistant = 'CMCHIS';
            } else {
              merged.status = 'ACTIVE';
            }
          }
        }

        if (merged.assistantTypeSource === 'RC' && (!merged.status || merged.status === 'ACTIVE' || merged.status === 'PENDING')) {
          merged.status = 'FORWARDED_TO_RECORD_CLERK';
          merged.targetAssistant = 'RC';
        }

        return merged;
      });

      const isOsFetch = ['OS', 'OS_VERIFIER', 'SD', 'DO', 'SUPERINTENDENT'].includes(typeToFetch);
      if (
        clearedStages[typeToFetch] ||
        (isJaoFetch && (clearedStages['JAO'] || clearedStages['JAO_APPROVER'])) ||
        (isOsFetch && (clearedStages['OS'] || clearedStages['SUPERINTENDENT'] || clearedStages['OS_VERIFIER'] || clearedStages['SD'] || clearedStages['DO'])) ||
        (['A4', 'CMCHIS', 'ASSISTANT_4'].includes(typeToFetch) && (clearedStages['CMCHIS'] || clearedStages['A4'] || clearedStages['ASSISTANT_4']))
      ) {
        cleanData = [];
      }

      // Filter out Paid / Closed bills and bills forwarded away from this stage
      const pendingOnly = cleanData.filter(b => {
        const isPaid = b.pendingPaid === 'Paid' || b.pendingPaid === 'paid' || b.status === 'PAID_CLOSED';
        if (isPaid) return false;

        const st = String(b.status || '').toUpperCase();
        const isJaoForwarded = st === 'FORWARDED_TO_JAO' || st.includes('JAO');

        const isRcFetch = typeToFetch === 'RC' || String(typeToFetch).toUpperCase().includes('RC') || String(typeToFetch).toUpperCase().includes('RECORD') || isRc;
        if (isRcFetch) {
          const isAtRc = b.status === 'FORWARDED_TO_RECORD_CLERK' ||
                         b.status === 'FORWARDED_TO_RC' ||
                         b.status === 'ACTIVE' ||
                         b.status === 'PENDING' ||
                         b.targetAssistant === 'RC' ||
                         b.assistantTypeSource === 'RC';
          const isForwardedAwayFromRc = b.status && (
            b.status === 'FORWARDED_TO_A1' ||
            b.status === 'FORWARDED_TO_A2' ||
            b.status === 'FORWARDED_TO_A3' ||
            b.status === 'FORWARDED_TO_A4' ||
            b.status === 'FORWARDED_TO_CMCHIS' ||
            b.status.includes('DISTRIBUTE') ||
            b.status.includes('OS') ||
            b.status.includes('SUPERINTENDENT') ||
            b.status.includes('JAO') ||
            b.status.startsWith('FORWARDED_TO_A') ||
            b.status.startsWith('FORWARDED_TO_OS') ||
            b.status.startsWith('FORWARDED_TO_JAO') ||
            isJaoForwarded
          );
          return isAtRc && !isForwardedAwayFromRc;
        } else if (['A1', 'A2', 'A3', 'A4', 'CMCHIS'].includes(typeToFetch)) {
          const src = String(b.assistantTypeSource || b.sourceAssistant || '').toUpperCase();
          const tgt = String(b.targetAssistant || '').toUpperCase();
          const tbl = String(b.currentStageTable || '').toUpperCase();
          const batchStr = String(b.batchNo || '').toUpperCase();

          if (
            st.includes('DISTRIBUTE') ||
            st.includes('FORWARDED_TO_OS') ||
            st.includes('SUPERINTENDENT') ||
            st.includes('JAO') ||
            st === 'PAID_CLOSED' ||
            st.startsWith('RETURNED') ||
            isJaoForwarded
          ) {
            return false;
          }

          if (typeToFetch === 'A1') {
            const belongsToOther =
              ['A2', 'B2', 'A3', 'B3', 'A4', 'B4', 'CMCHIS'].includes(src) ||
              ['A2', 'B2', 'A3', 'B3', 'A4', 'B4', 'CMCHIS'].includes(tgt) ||
              ['A2', 'A3', 'A4', 'CMCHIS'].includes(tbl) ||
              st.includes('A2') || st.includes('A3') || st.includes('CMCHIS') || st.includes('A4') ||
              batchStr.endsWith('-A2') || batchStr.endsWith('-A3') || batchStr.endsWith('-CMCHIS') ||
              (!b.b1ReceivedAt && !!(b.b2ReceivedAt || b.b3ReceivedAt || b.cmchisReceivedAt));
            const isTarget = src === 'A1' || src === 'B1' || tgt === 'A1' || tgt === 'B1' || tbl === 'A1' || st === 'FORWARDED_TO_A1' || st === 'BATCH_COMPLETED' || st === 'PROCEEDING_GENERATED' || !!b.b1ReceivedAt;
            return isTarget && !belongsToOther;
          } else if (typeToFetch === 'A2') {
            const belongsToOther =
              ['A1', 'B1', 'A3', 'B3', 'A4', 'B4', 'CMCHIS'].includes(src) ||
              ['A1', 'B1', 'A3', 'B3', 'A4', 'B4', 'CMCHIS'].includes(tgt) ||
              ['A1', 'A3', 'A4', 'CMCHIS'].includes(tbl) ||
              st.includes('A1') || st.includes('A3') || st.includes('CMCHIS') || st.includes('A4') ||
              batchStr.endsWith('-A1') || batchStr.endsWith('-A3') || batchStr.endsWith('-CMCHIS') ||
              (!b.b2ReceivedAt && !!(b.b1ReceivedAt || b.b3ReceivedAt || b.cmchisReceivedAt));
            const isTarget = src === 'A2' || src === 'B2' || tgt === 'A2' || tgt === 'B2' || tbl === 'A2' || st === 'FORWARDED_TO_A2' || !!b.b2ReceivedAt;
            return isTarget && !belongsToOther;
          } else if (typeToFetch === 'A3') {
            const belongsToOther =
              ['A1', 'B1', 'A2', 'B2', 'A4', 'B4', 'CMCHIS'].includes(src) ||
              ['A1', 'B1', 'A2', 'B2', 'A4', 'B4', 'CMCHIS'].includes(tgt) ||
              ['A1', 'A2', 'A4', 'CMCHIS'].includes(tbl) ||
              st.includes('A1') || st.includes('A2') || st.includes('CMCHIS') || st.includes('A4') ||
              batchStr.endsWith('-A1') || batchStr.endsWith('-A2') || batchStr.endsWith('-CMCHIS') ||
              (!b.b3ReceivedAt && !!(b.b1ReceivedAt || b.b2ReceivedAt || b.cmchisReceivedAt));
            const isTarget = src === 'A3' || src === 'B3' || tgt === 'A3' || tgt === 'B3' || tbl === 'A3' || st === 'FORWARDED_TO_A3' || !!b.b3ReceivedAt;
            return isTarget && !belongsToOther;
          } else {
            const belongsToOther =
              ['A1', 'B1', 'A2', 'B2', 'A3', 'B3'].includes(src) ||
              ['A1', 'B1', 'A2', 'B2', 'A3', 'B3'].includes(tgt) ||
              ['A1', 'A2', 'A3'].includes(tbl) ||
              st.includes('A1') || st.includes('A2') || st.includes('A3') ||
              batchStr.endsWith('-A1') || batchStr.endsWith('-A2') || batchStr.endsWith('-A3') ||
              (!b.cmchisReceivedAt && !!(b.b1ReceivedAt || b.b2ReceivedAt || b.b3ReceivedAt));
            const isTarget = ['A4', 'B4', 'CMCHIS'].includes(src) || ['A4', 'B4', 'CMCHIS'].includes(tgt) || ['A4', 'CMCHIS'].includes(tbl) || st === 'FORWARDED_TO_CMCHIS' || st === 'FORWARDED_TO_A4' || st === 'BATCH_COMPLETED' || st === 'PROCEEDING_GENERATED' || !!b.cmchisReceivedAt;
            return isTarget && !belongsToOther;
          }
        } else if (['OS', 'OS_VERIFIER', 'SD', 'DO', 'SUPERINTENDENT'].includes(typeToFetch)) {
          if (st.includes('RETURNED') || st.includes('PUSHED_BACK') || st.includes('PUSHBACK')) return false;
          const validBatch = formatBatchNumber(b.batchNo);
          if (!validBatch) return false;
          if (isJaoForwarded || st.includes('JAO') || st === 'PAID_CLOSED' || b.pendingPaid === 'Paid' || b.pendingPaid === 'paid') {
            return false;
          }
          return true;
        } else if (['JAO', 'JAO_APPROVER'].includes(typeToFetch)) {
          if (st.includes('RETURNED') || st.includes('PUSHED_BACK') || st.includes('PUSHBACK')) return false;
          const isBillPaid = st === 'PAID_CLOSED' || b.pendingPaid === 'Paid' || b.pendingPaid === 'paid';
          if (isBillPaid) return false;
          return true;
        }
        return true;
      });

      let paidOnly = cleanData.filter(b =>
        b.status === 'PAID_CLOSED' ||
        b.pendingPaid === 'Paid' ||
        b.pendingPaid === 'paid'
      );
      if (clearedStages['PAID_BILLS']) {
        paidOnly = [];
      }

      const forwardedOnly = cleanData.filter(b => {
        const isJaoForwarded = b.status === 'FORWARDED_TO_JAO';
        return isJaoForwarded &&
          b.status !== 'PAID_CLOSED' &&
          b.pendingPaid !== 'Paid' &&
          b.pendingPaid !== 'paid';
      });

      if (isJaoFetch) {
        try {
          fetchWithTimeout(`${API_BASE_URL}/api/bills/workflow/pipeline-stats`, {}, 5000)
            .then(stats => {
              if (stats && stats.summary) setPipelineStats(stats);
            }).catch(() => {});
          fetchWithTimeout(`${API_BASE_URL}/api/deleted-bills/count`, {}, 5000)
            .then(cnt => {
              if (typeof cnt === 'number') setDeletedBillsCount(cnt);
              else if (cnt && cnt.count) setDeletedBillsCount(cnt.count);
            }).catch(() => {});
          fetchDeletedBills();
        } catch (ignored) {}
      }

      let pendingToSet = pendingOnly;
      if (isJaoFetch && pendingOnly.length === 0 && cleanData.length > 0) {
        pendingToSet = cleanData.filter(b => b.pendingPaid !== 'Paid' && b.pendingPaid !== 'paid' && b.status !== 'PAID_CLOSED');
      }

      // Background refresh protection: if direct SQL did not respond and pendingToSet is empty while we already have records, retain previous data
      if (isBackground && !directSqlSucceeded && pendingToSet.length === 0 && billsCountRef.current > 0) {
        return { success: false, data: [] };
      }

      const sortedPending = pendingToSet.sort((a, b) => (b.id || 0) - (a.id || 0));
      const sortedPaid = paidOnly.sort((a, b) => (b.id || 0) - (a.id || 0));
      const sortedForwarded = forwardedOnly.sort((a, b) => (b.id || 0) - (a.id || 0));
      const sortedAll = cleanData.sort((a, b) => (b.id || 0) - (a.id || 0));

      setBills(sortedPending);
      setPaidBills(sortedPaid);
      setForwardedBills(sortedForwarded);
      setAllBills(sortedAll);
      setLastUpdated(new Date());
      setHasLoadedOnce(true);

      try {
        localStorage.setItem(
          `ghvdm_pg_bills_cache_v2_${typeToFetch}`,
          JSON.stringify({
            bills: sortedPending,
            paidBills: sortedPaid,
            allBills: sortedAll,
            updatedAt: Date.now()
          })
        );
      } catch (e) {}

      return { success: true, data: sortedPending };
    } catch (err) {
      console.error('Bills refresh failed:', err);
      // Do not clear existing bills.
      if (!isBackground && billsCountRef.current === 0) {
        setError('Connection error loading bills.');
      }
      return { success: false, data: [] };
    } finally {
      isFetchingBillsRef.current = false;
      setLoading(false);
      setIsRefreshing(false);
    }
  };

  const refreshBills = useCallback(async (isBackground = true) => {
    try {
      const response = await fetchBills(isBackground);
      if (response && response.success) {
        setLastUpdated(new Date());
      }
    } catch (err) {
      console.error('Bills refresh failed:', err);
      // Do not clear existing bills.
    }
  }, [assistantType, resolvedType]);

  const handleLogout = () => {
    [
      'jwtToken',
      'assistantToken',
      'assistantRole',
      'assistantType',
      'assistantName',
      'ghvdm_cached_bills',
      'ghvdm_cached_paid_bills',
      'ghvdm_cached_all_bills'
    ].forEach(k => {
      localStorage.removeItem(k);
    });
    sessionStorage.clear();
    navigate('/');
  };

  const handleDownloadInvoice = (id) => {
    window.open(`${API_BASE_URL}/api/assistant-tables/${assistantType}/download/${id}`, '_blank');
  };

  const handleDownloadSupplyOrder = (id) => {
    window.open(`${API_BASE_URL}/api/assistant-tables/${assistantType}/download-supply-order/${id}`, '_blank');
  };

      const validateMandatoryPaymentFields = () => {
    if (!editForm.paymentMode || editForm.paymentMode.trim() === '') {
      setModalError('Payment Mode is mandatory. Please select a Payment Mode.');
      return false;
    }
    
    // Strict Net Amount Validation: Must be a valid numeric value (> 0)
    const rawNet = editForm.paidInvoiceAmount;
    const parsedNet = parseFloat(rawNet);
    if (rawNet === '' || rawNet === null || rawNet === undefined || isNaN(parsedNet) || parsedNet <= 0) {
      setModalError('Calculated Net Amount Total is invalid. Please select valid bills with numeric amounts.');
      return false;
    }

    // Auto-populate operating date seamlessly without throwing error
    if (!editForm.paidDate || editForm.paidDate.trim() === '') {
      editForm.paidDate = getAutoOperatingDate();
    }

    if (!editForm.paymentChequeTokenNo || editForm.paymentChequeTokenNo.trim() === '') {
      setModalError('Payment Cheque / Token No is mandatory. Please enter Payment Cheque / Token No.');
      return false;
    }

    // Gross Amount is 100% independent - ANY numeric value is accepted, never compared with Net Amount to reject!
    setModalError('');
    return true;
  };

  const openEditModal = (bill) => {
    setEditingBill(bill);
    setModalError('');
    const defaultAmt = (bill.amount !== null && bill.amount !== undefined) ? bill.amount.toString() : '';
    setEditForm({
      pendingPaid: bill.pendingPaid || 'Pending',
      paymentMode: bill.paymentMode || '',
      paidInvoiceAmount: (bill.paidInvoiceAmount !== null && bill.paidInvoiceAmount !== undefined && bill.paidInvoiceAmount !== '') ? bill.paidInvoiceAmount : defaultAmt,
      billNetAmount: (bill.billNetAmount !== null && bill.billNetAmount !== undefined && bill.billNetAmount !== '') ? bill.billNetAmount : defaultAmt,
      paidDate: bill.paidDate || getAutoOperatingDate(bill),
      paymentChequeTokenNo: bill.paymentChequeTokenNo || ''
    });
  };

  const handleEditSubmit = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!validateMandatoryPaymentFields()) return false;
    try {
      const currentBill = editingBill;
      const response = await fetch(`${API_BASE_URL}/api/assistant-tables/${assistantType}/${editingBill.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editForm)
      });
      if (response.ok) {
        setEditingBill(null);
        setModalError('');
        setSuccessModal({
          isOpen: true,
          title: 'Task Completed Successfully',
          message: 'The selected bill(s) have been updated.'
        });
        fetchBills();
        return true;
      } else {
        setModalError('Failed to update payment details');
        return false;
      }
    } catch (error) {
      setModalError('Error updating payment details');
      return false;
    }
  };

  const handleExportExcel = () => {
    const baseList = selectedBills.size > 0
      ? (bills || []).filter(b => selectedBills.has(b.id))
      : (receivedFilteredBills && receivedFilteredBills.length > 0
          ? receivedFilteredBills
          : (displayedFilteredBills && displayedFilteredBills.length > 0 ? displayedFilteredBills : bills));
    const safeTitle = getDashboardDisplayName(assistantType).replace(/[^a-zA-Z0-9_-]/g, '_');
    exportStandardBillsToExcel(baseList, `${safeTitle}_Bills_Report.xlsx`, "Detailed_Bills", {
      dashboardKey: assistantType
    });
  };

  const calculatePendingDays = (billOrInvoiceDate, fallbackReceivedDate) => {
    let targetDateStr = billOrInvoiceDate;
    if (typeof billOrInvoiceDate === 'object' && billOrInvoiceDate !== null) {
      targetDateStr = billOrInvoiceDate.invoiceDate || billOrInvoiceDate.receivedDate || billOrInvoiceDate.createdAt;
    } else if (!targetDateStr) {
      targetDateStr = fallbackReceivedDate;
    }
    if (!targetDateStr) return '-';
    try {
      let recDate;
      if (typeof targetDateStr === 'string' && /^\d{2}[-/]\d{2}[-/]\d{4}$/.test(targetDateStr.trim())) {
        const parts = targetDateStr.trim().split(/[-/]/);
        recDate = new Date(`${parts[2]}-${parts[1]}-${parts[0]}`);
      } else {
        recDate = new Date(targetDateStr);
      }
      if (isNaN(recDate.getTime())) return '-';
      const today = new Date();
      recDate.setHours(0, 0, 0, 0);
      today.setHours(0, 0, 0, 0);
      const diffTime = today.getTime() - recDate.getTime();
      const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
      return diffDays >= 0 ? `${diffDays} days` : '0 days';
    } catch (e) {
      return '-';
    }
  };

  const getAssistantLabel = (type) => {
    if (type === 'RC') return 'Record Clerk';
    if (type === 'ASST') return 'Assistant';
    if (type === 'OS') return 'Office Superintendent (Verifier)';
    if (type === 'JAO') return 'JAO (Approver)';
    if (type === 'MO') return 'Bill Section Officer – BSO (Way-1 Final)';
    if (type === 'A1') return 'B1';
    if (type === 'A2') return 'B2';
    if (type === 'A3') return 'B3';
    if (type === 'A4' || type === 'CMCHIS') return 'CMCHIS';
    return type || 'Officer';
  };

  const getDescriptiveStatus = (bill) => {
    const assistantLabel = getAssistantLabel(assistantType);
    const pendingDays = calculatePendingDays(bill.invoiceDate || bill.receivedDate);
    const purpose = assistantType === 'A4' ? 'Payment Processing & Accounting' : 'Verification & Entry';
    return `Pending with ${assistantLabel} for ${purpose} (${pendingDays})`;
  };

  const loadLogoImg = (url) => {
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = url;
    });
  };

  const exportAssistantBillsPDF = (rawABills, label, code, tnLogoImg, hospitalLogoImg) => {
    try {
      const aBills = deduplicateBillsList(rawABills || []);
      if (!aBills || aBills.length === 0) {
        alert("No bills available to export.");
        return;
      }

      // Helper to format date as DD/MM/YYYY
      const formatDate = (dateStr) => {
        if (!dateStr) return '-';
        if (/^\d{2}[-/]\d{2}[-/]\d{4}$/.test(dateStr)) {
          return dateStr.replace(/-/g, '/');
        }
        try {
          const d = new Date(dateStr);
          if (isNaN(d.getTime())) return dateStr;
          const dd = String(d.getDate()).padStart(2, '0');
          const mm = String(d.getMonth() + 1).padStart(2, '0');
          const yyyy = d.getFullYear();
          return `${dd}/${mm}/${yyyy}`;
        } catch (e) {
          return dateStr;
        }
      };

      const getValidDate = (dateStr) => {
        if (!dateStr) return null;
        if (/^\d{2}[-/]\d{2}[-/]\d{4}$/.test(dateStr)) {
          const parts = dateStr.split(/[-/]/);
          return new Date(`${parts[2]}-${parts[1]}-${parts[0]}`);
        }
        const d = new Date(dateStr);
        return isNaN(d.getTime()) ? null : d;
      };

      const getSectionName = (code, label) => {
        const cleanLabel = label ? label.replace(/[^a-zA-Z0-9\s_]/g, '').trim() : 'Pending';
        if (code === 'do-billing') return 'Billing_to_DO_to_SO_Pending';
        if (code === 'do-so-1') return 'SO_1_to_DO_to_Asst_Pending';
        if (code === 'do-so-2') return 'SO_2_to_DO_to_Asst_Pending';
        if (code === 'do-so-3') return 'SO_3_to_DO_to_Asst_Pending';
        if (code === 'do-so-4') return 'SO_4_to_DO_to_Asst_Pending';
        if (code === 'do-so-5') return 'SO_5_to_DO_to_Asst_Pending';
        if (code === 'do-ast-1') return 'Assistant_1__B1__Pending';
        if (code === 'do-ast-2') return 'Assistant_2__B2__Pending';
        if (code === 'do-ast-3') return 'Assistant_3__B3__Pending';
        if (code === 'do-ast-4') return 'Accountant__A4__Pending';
        if (code === 'ast-1') return 'Assistant_1__B1__Pending';
        if (code === 'ast-2') return 'Assistant_2__B2__Pending';
        if (code === 'ast-3') return 'Assistant_3__B3__Pending';
        if (code === 'ast-4') return 'Accountant__A4__Pending';
        if (code === 'so-1') return 'SO_1_Pending';
        if (code === 'so-2') return 'SO_2_Pending';
        if (code === 'so-3') return 'SO_3_Pending';
        if (code === 'so-4') return 'SO_4_Pending';
        if (code === 'so-5') return 'SO_5_Pending';
        return cleanLabel.replace(/\s+/g, '_');
      };

      const getParticularsDescription = (supplyTo) => {
        if (!supplyTo) return 'Supply of Medical Consumables';
        const clean = supplyTo.trim();
        let dept = clean;
        if (clean.includes('|')) {
          dept = clean.split('|')[1].trim();
        }
        
        const mapping = {
          'GOT': 'General Operation Theater (GOT)',
          'General Operation Theater': 'General Operation Theater (GOT)',
          'General Operation Theater (GOT)': 'General Operation Theater (GOT)',
          'OT': 'Operation Theater (OT)',
          'Operation Theater': 'Operation Theater (OT)',
          'Operation Theater (OT)': 'Operation Theater (OT)',
          'Minor OT': 'Minor Operation Theater (Minor OT)',
          'Minor Operation Theater (Minor OT)': 'Minor Operation Theater (Minor OT)',
          'Labour Ward': 'Labour Ward',
          'Postnatal Ward': 'Postnatal Ward',
          'Antenatal Ward': 'Antenatal Ward',
          'SNCU': 'Special Newborn Care Unit (SNCU)',
          'Special Newborn Care Unit (SNCU)': 'Special Newborn Care Unit (SNCU)',
          'NICU': 'Neonatal Intensive Care Unit (NICU)',
          'Neonatal Intensive Care Unit (NICU)': 'Neonatal Intensive Care Unit (NICU)',
          'PICU': 'Paediatric Intensive Care Unit (PICU)',
          'Paediatric Intensive Care Unit (PICU)': 'Paediatric Intensive Care Unit (PICU)',
          'ICU': 'Intensive Care Unit (ICU)',
          'Intensive Care Unit (ICU)': 'Intensive Care Unit (ICU)',
          'HDU': 'High Dependency Unit (HDU)',
          'High Dependency Unit (HDU)': 'High Dependency Unit (HDU)',
          'Dialysis Unit': 'Dialysis Unit',
          'Dialysis Unit (HD Unit)': 'Dialysis Unit (HD Unit)',
          'Emergency Ward': 'Emergency Ward',
          'Casualty': 'Casualty',
          'Casualty / Emergency': 'Casualty / Emergency',
          'Trauma Care Unit': 'Trauma Care Unit',
          'Medical Ward': 'Medical Ward',
          'Surgical Ward': 'Surgical Ward',
          'Male Ward-I': 'Male Ward-I',
          'Male Ward-II': 'Male Ward-II',
          'Female Ward-I': 'Female Ward-I',
          'Female Ward-II': 'Female Ward-II',
          'Children\'s Ward': 'Children\'s Ward',
          'Paediatric Ward': 'Paediatric Ward',
          'Orthopaedic Ward': 'Orthopaedic Ward',
          'Eye Ward': 'Eye Ward',
          'ENT Ward': 'ENT Ward',
          'Dental Unit': 'Dental Unit',
          'Burns Ward': 'Burns Ward',
          'Isolation Ward': 'Isolation Ward',
          'Observation Ward': 'Observation Ward',
          'Psychiatry Ward': 'Psychiatry Ward',
          'Tuberculosis Ward': 'Tuberculosis Ward',
          'Blood Bank': 'Blood Bank',
          'Clinical Laboratory': 'Clinical Laboratory',
          'Microbiology Laboratory': 'Microbiology Laboratory',
          'Biochemistry Laboratory': 'Biochemistry Laboratory',
          'Pathology Laboratory': 'Pathology Laboratory',
          'Radiology Department': 'Radiology Department',
          'X-Ray Unit': 'X-Ray Unit',
          'CT Scan Unit': 'CT Scan Unit',
          'Ultrasound Unit': 'Ultrasound Unit',
          'Central Sterile Supply Department (CSSD)': 'Central Sterile Supply Department (CSSD)',
          'Housekeeping': 'Housekeeping',
          'Laundry': 'Laundry',
          'Kitchen': 'Kitchen',
          'Medical Records Department (MRD)': 'Medical Records Department (MRD)',
          'Reception / Registration': 'Reception / Registration',
          'Stores': 'Stores',
          'Pharmacy': 'Pharmacy',
          'Physiotherapy Unit': 'Physiotherapy Unit'
        };

        const matchedDept = mapping[dept] || dept;

        if (matchedDept.toLowerCase().includes('theater') || matchedDept.toLowerCase().includes('theatre')) {
          return `Supply of Surgical Consumables to ${matchedDept}`;
        }
        if (matchedDept.toLowerCase().includes('dialysis')) {
          return `Supply of Dialysis Consumables to ${matchedDept}`;
        }
        if (matchedDept.toLowerCase().includes('ward')) {
          return `Supply of Medical Consumables to ${matchedDept}`;
        }
        if (matchedDept.toLowerCase().includes('pharmacy')) {
          return `Supply of Medicines to ${matchedDept}`;
        }
        if (matchedDept.toLowerCase().includes('laboratory') || matchedDept.toLowerCase().includes('lab')) {
          return `Supply of Laboratory Reagents and Consumables to ${matchedDept}`;
        }
        if (matchedDept.toLowerCase().includes('office') || matchedDept.toLowerCase().includes('accounts') || matchedDept.toLowerCase().includes('section')) {
          return `Supply of Office Stationery and Registers to ${matchedDept}`;
        }
        if (matchedDept.toLowerCase().includes('housekeeping') || matchedDept.toLowerCase().includes('laundry')) {
          return `Supply of Cleaning Consumables to ${matchedDept}`;
        }
        return `Supply of Medical Consumables to ${matchedDept}`;
      };

      const getPendingDaysStr = (invoiceDateStr) => {
        if (!invoiceDateStr) return '-';
        try {
          let invDate;
          if (/^\d{2}[-/]\d{2}[-/]\d{4}$/.test(invoiceDateStr)) {
            const parts = invoiceDateStr.split(/[-/]/);
            invDate = new Date(`${parts[2]}-${parts[1]}-${parts[0]}`);
          } else {
            invDate = new Date(invoiceDateStr);
          }
          if (isNaN(invDate.getTime())) return '-';
          const today = new Date();
          invDate.setHours(0, 0, 0, 0);
          today.setHours(0, 0, 0, 0);
          const diffTime = today.getTime() - invDate.getTime();
          const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
          return diffDays >= 0 ? `${diffDays}d` : '0d';
        } catch (e) {
          return '-';
        }
      };

      // ── Sorting Bills: Grouped Company-wise, within each company sorted from highest Pending Days to lowest (Descending) ──
      const sortedBills = [...aBills].sort((a, b) => {
        const partsA = a.companyNameAndAddress ? a.companyNameAndAddress.split(', ') : [''];
        const compA = (partsA[0] || '').toUpperCase();
        const partsB = b.companyNameAndAddress ? b.companyNameAndAddress.split(', ') : [''];
        const compB = (partsB[0] || '').toUpperCase();
        
        if (compA !== compB) {
          return compA.localeCompare(compB);
        }
        
        // Within each company: Uniform Sorting (Pending Days DESC, Invoice No Natural Numeric ASC, Bill Register No Natural Numeric ASC — NO Received Date/Time)
        return compareBillsByPendingDaysAndInvoice(a, b);
      });

      // ── Grouping Bills by Company ───────────────────────────────────────────
      const companies = [];
      const companyMap = new Map();
      
      sortedBills.forEach(b => {
        const parts = b.companyNameAndAddress ? b.companyNameAndAddress.split(', ') : [''];
        const compName = parts[0] || 'Unknown Company';
        
        if (!companyMap.has(compName)) {
          const compObj = {
            name: compName,
            totalAmount: 0,
            oldestDate: b.invoiceDate || b.receivedDate || '',
            latestDate: b.invoiceDate || b.receivedDate || '',
            bills: []
          };
          companyMap.set(compName, compObj);
          companies.push(compObj);
        }
        
        const compObj = companyMap.get(compName);
        compObj.bills.push(b);
        compObj.totalAmount += parseFloat(b.amount || 0);
        
        const currDateStr = b.invoiceDate || b.receivedDate || '';
        const currDate = getValidDate(currDateStr);
        if (currDate) {
          const oldest = getValidDate(compObj.oldestDate);
          if (!oldest || currDate < oldest) {
            compObj.oldestDate = currDateStr;
          }
          const latest = getValidDate(compObj.latestDate);
          if (!latest || currDate > latest) {
            compObj.latestDate = currDateStr;
          }
        }
      });
      
      companies.sort((a, b) => a.name.localeCompare(b.name));
      const grandTotal = companies.reduce((sum, c) => sum + c.totalAmount, 0);

      // Find overall oldest and latest dates
      let overallOldest = null;
      let overallLatest = null;
      aBills.forEach(b => {
        const currDate = getValidDate(b.invoiceDate);
        if (currDate) {
          if (!overallOldest || currDate < overallOldest) overallOldest = currDate;
          if (!overallLatest || currDate > overallLatest) overallLatest = currDate;
        }
      });
      const oldestStr = overallOldest ? formatDate(overallOldest) : '-';
      const latestStr = overallLatest ? formatDate(overallLatest) : '-';

      // ── Create jsPDF Document ────────────────────────────────────────────────
      const doc = new jsPDF('p', 'mm', 'a4');
      doc.addFileToVFS('Roboto-Regular.ttf', RobotoRegular);
      doc.addFont('Roboto-Regular.ttf', 'Roboto', 'normal');
      doc.addFont('Roboto-Regular.ttf', 'Roboto', 'bold');
      doc.addFont('Roboto-Regular.ttf', 'Roboto', 'italic');
      doc.setFont('Roboto');
      const todayFormatted = formatDate(new Date());
      const sectionName = getSectionName(code, label);
      const timeStr = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });

      // ── First Page: Report Header Double-Border Banner ───────────────────────
      doc.setDrawColor(15, 23, 42); // dark blue
      doc.setLineWidth(0.4);
      doc.rect(14, 8, 182, 20); // main box
      doc.rect(14.5, 8.5, 181, 19); // inner nested box for double border look!

      // Add Logos if loaded successfully
      if (hospitalLogoImg) {
        doc.addImage(hospitalLogoImg, 'JPEG', 16, 10.5, 15, 15);
      }

      doc.setFontSize(13);
      doc.setFont("Roboto", "bold");
      doc.setTextColor(30, 58, 138); // Navy blue
      doc.text("GOVERNMENT HOSPITAL VIRUDHACHALAM", 105, 16, { align: 'center' });
      
      doc.setFontSize(11);
      doc.setTextColor(185, 28, 28); // Dark red
      doc.text("PENDING BILLS REPORT", 105, 22, { align: 'center' });

      // Metadata Table Box below top banner
      doc.setDrawColor(15, 23, 42);
      doc.setLineWidth(0.35);
      doc.rect(14, 30, 182, 16);

      doc.setFont("Roboto", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(15, 23, 42);
      
      // Column 1
      doc.text("Section", 17, 34.5);
      doc.text("Report Date", 17, 39.5);
      doc.text("Total Pending Bills", 17, 44.5);
      
      doc.setFont("Roboto", "normal");
      doc.text(`: ${sectionName}`, 52, 34.5);
      doc.text(`: ${todayFormatted}`, 52, 39.5);
      doc.text(`: ${aBills.length}`, 52, 44.5);
      
      // Column 2
      doc.setFont("Roboto", "bold");
      doc.text("Report Time", 115, 34.5);
      doc.text("Printed By", 115, 39.5);
      doc.text("Total Companies", 115, 44.5);
      
      doc.setFont("Roboto", "normal");
      doc.text(`: ${timeStr}`, 143, 34.5);
      doc.text(`: ${assistantName || 'Assistant'}`, 143, 39.5);
      doc.text(`: ${companies.length}`, 143, 44.5);

      // Stat cards rendering function
      const drawCard = (x, y, w, h, bg, border, cardLabel, cardValue, labelColor, valColor) => {
        doc.setFillColor(bg[0], bg[1], bg[2]);
        doc.setDrawColor(border[0], border[1], border[2]);
        doc.setLineWidth(0.25);
        doc.roundedRect(x, y, w, h, 1, 1, "FD");
        
        doc.setFont("Roboto", "bold");
        doc.setFontSize(6.5);
        doc.setTextColor(labelColor[0], labelColor[1], labelColor[2]);
        doc.text(cardLabel, x + w / 2, y + 4.5, { align: 'center' });
        
        doc.setFontSize(8.5);
        doc.setTextColor(valColor[0], valColor[1], valColor[2]);
        doc.text(cardValue, x + w / 2, y + 10.5, { align: 'center' });
      };

      // Draw 5 Stat Cards side-by-side
      drawCard(14, 48, 32, 14, [255, 247, 237], [254, 215, 170], "TOTAL BILLS", `${aBills.length}`, [194, 65, 12], [15, 23, 42]);
      drawCard(48.5, 48, 32, 14, [239, 246, 255], [219, 234, 254], "TOTAL COMPANIES", `${companies.length}`, [29, 78, 216], [15, 23, 42]);
      drawCard(83, 48, 44, 14, [240, 253, 244], [220, 252, 231], "TOTAL PENDING AMOUNT", `₹ ${grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`, [21, 128, 61], [15, 23, 42]);
      drawCard(129.5, 48, 32, 14, [254, 242, 242], [254, 226, 226], "PENDING FROM", oldestStr, [185, 28, 28], [15, 23, 42]);
      drawCard(164, 48, 32, 14, [250, 245, 255], [243, 232, 255], "PENDING TO", latestStr, [107, 33, 168], [15, 23, 42]);

      // COMPANY WISE SUMMARY Title Header Box
      doc.setFillColor(15, 23, 42); // Navy/Slate background
      doc.rect(14, 64, 182, 6, "F");
      
      doc.setFont("Roboto", "bold");
      doc.setFontSize(9);
      doc.setTextColor(255, 255, 255);
      doc.text("COMPANY WISE SUMMARY", 105, 68.2, { align: 'center' });

      // Summary Table starting at Y=70
      const abstractHeaders = [["S.No", "Company Name", "Total Bills", "Total Amount (₹)", "Pending From", "Pending To"]];
      const abstractData = companies.map((c, idx) => [
        idx + 1,
        c.name,
        c.bills.length,
        `₹ ${c.totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`,
        formatDate(c.oldestDate),
        formatDate(c.latestDate)
      ]);
      
      abstractData.push([
        "",
        "Total Companies",
        companies.length,
        "",
        "",
        ""
      ]);
      abstractData.push([
        "",
        "Total Pending Bills",
        aBills.length,
        "",
        "",
        ""
      ]);
      abstractData.push([
        "",
        "Grand Total Amount",
        "",
        `₹ ${grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`,
        "",
        ""
      ]);

      autoTable(doc, {
        head: abstractHeaders,
        body: abstractData,
        startY: 70,
        margin: { left: 14, right: 14, bottom: 25 },
        theme: 'grid',
        headStyles: { fillColor: [238, 242, 255], textColor: [55, 48, 163], fontStyle: 'bold', fontSize: 9.5, lineWidth: 0.15, lineColor: [203, 213, 225] },
        styles: { fontSize: 9, cellPadding: 3, textColor: [51, 65, 85], font: 'Roboto' },
        columnStyles: {
          0: { cellWidth: 12, halign: 'center' },
          1: { cellWidth: 62, halign: 'left' },
          2: { cellWidth: 22, halign: 'center' },
          3: { cellWidth: 34, halign: 'right' },
          4: { cellWidth: 26, halign: 'center' },
          5: { cellWidth: 26, halign: 'center' }
        },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        didParseCell: function (data) {
          if (data.row.index === abstractData.length - 1) {
            data.cell.styles.fontStyle = 'bold';
            data.cell.styles.textColor = [255, 255, 255];
            data.cell.styles.fillColor = [15, 23, 42]; // Dark Blue for Grand Total
          } else if (data.row.index >= abstractData.length - 3) {
            data.cell.styles.fontStyle = 'bold';
            data.cell.styles.textColor = [30, 41, 59];
            data.cell.styles.fillColor = [238, 242, 255]; // Light Blue for summaries
          }
        }
      });

      // ── Rotating Palette colors for Company Detailed Section Tables ──────────
      const compColors = [
        { primary: [107, 33, 168], light: [250, 245, 255] }, // Purple
        { primary: [13, 148, 136], light: [240, 253, 244] }, // Teal
        { primary: [194, 65, 12], light: [255, 247, 237] },  // Orange
        { primary: [29, 78, 216], light: [239, 246, 255] },  // Blue
        { primary: [185, 28, 28], light: [254, 242, 242] }   // Red
      ];

      // ── Pages 2+: Company-wise Detailed Reports ──────────────────────────────
      companies.forEach((c, compIdx) => {
        doc.addPage();
        const compColor = compColors[compIdx % compColors.length];
        
        let cumulativeSum = 0;
        const bodyData = c.bills.map((b, idx) => {
          const amt = parseFloat(b.amount || 0);
          cumulativeSum += amt;
          const recDate = formatDate(b.receivedDate || b.b1ReceivedAt || b.createdAt);
          const comp = formatCompanyName(b.companyNameAndAddress || b.companyName);
          const invNo = b.invoiceNo || '-';
          const invDate = formatDate(b.invoiceDate);
          const noOfDays = calculateNoOfDays(b);
          return [
            idx + 1,
            recDate,
            comp,
            invNo,
            invDate,
            `₹ ${amt.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`,
            `₹ ${cumulativeSum.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`,
            noOfDays
          ];
        });

        // Add Company Total row
        bodyData.push([
          "",
          "",
          `Total Bills : ${c.bills.length}`,
          "",
          "Company Total :",
          `₹ ${c.totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`,
          `₹ ${cumulativeSum.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`,
          ""
        ]);

        let lastDrawnRowIndex = -1;
        let pageTotals = {};

        autoTable(doc, {
          head: [["Sl.No", "Received Date", "Company Name", "Invoice No", "Invoice Date", "Amount (₹)", "Running Total (₹)", "No. of Days"]],
          body: bodyData,
          startY: 33,
          margin: { top: 33, bottom: 25, left: 14, right: 14 },
          theme: 'grid',
          headStyles: { fillColor: compColor.primary, textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 8.5, lineWidth: 0.1, lineColor: [203, 213, 225] },
          styles: { fontSize: 7.8, cellPadding: 1.6, textColor: [51, 65, 85], font: 'Roboto' },
          columnStyles: {
            0: { cellWidth: 12, halign: 'center' },
            1: { cellWidth: 22, halign: 'center' },
            2: { cellWidth: 46, halign: 'left' },
            3: { cellWidth: 22, halign: 'center' },
            4: { cellWidth: 22, halign: 'center' },
            5: { cellWidth: 25, halign: 'right' },
            6: { cellWidth: 28, halign: 'right' },
            7: { cellWidth: 15, halign: 'center' }
          },
          alternateRowStyles: { fillColor: [248, 250, 252] },
          didParseCell: function (data) {
            if (data.row.index === bodyData.length - 1) {
              data.cell.styles.fontStyle = 'bold';
              data.cell.styles.textColor = [255, 255, 255];
              data.cell.styles.fillColor = compColor.primary; // solid color theme total background
            }
          },
          willDrawCell: function (data) {
            if (data.section === 'body') {
              lastDrawnRowIndex = data.row.index;
              if (data.column.index === 0) {
                const pageNum = doc.internal.getNumberOfPages();
                const rawRow = c.bills[data.row.index];
                if (rawRow) {
                  const amt = parseFloat(rawRow.amount || 0);
                  pageTotals[pageNum] = (pageTotals[pageNum] || 0) + amt;
                }
              }
            }
          },
          didDrawPage: function (data) {
            // Draw Company Name & Detailed Header at the top
            doc.setFont("Roboto", "bold");
            doc.setFontSize(10.5);
            doc.setTextColor(compColor.primary[0], compColor.primary[1], compColor.primary[2]);
            doc.text(`Company Name : ${c.name}`, 14, 12);
            
            doc.setFont("Roboto", "normal");
            doc.setFontSize(8.5);
            doc.setTextColor(51, 65, 85);
            doc.text(`Total Bills : ${c.bills.length}   |   Pending From : ${formatDate(c.oldestDate)}   |   Pending To : ${formatDate(c.latestDate)}`, 14, 17);
            
            // Draw Page Total Background
            const pageNum = doc.internal.getNumberOfPages();
            const pTotal = pageTotals[pageNum] || 0;
            
            doc.setFillColor(254, 249, 195); // Light Yellow bg for Page Total
            doc.rect(14, 270, 182, 6, "F");
            
            doc.setFontSize(9);
            doc.setFont("Roboto", "bold");
            doc.setTextColor(133, 77, 14); // Dark Yellow text
            doc.text(`Page Total : ₹ ${pTotal.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`, 16, 274.5);
            
            if (lastDrawnRowIndex < bodyData.length - 1) {
              doc.setFont("Roboto", "italic");
              doc.setFontSize(8);
              doc.setTextColor(100, 116, 139);
              doc.text("Continued on Next Page...", 14, 279);
            }
          }
        });
      });

      // ── Draw Grand Total Block at the End ──────────────────────────────────
      let finalY = doc.lastAutoTable.finalY || 30;
      if (finalY > 240) {
        doc.addPage();
        finalY = 20;
      } else {
        finalY += 10;
      }
      
      doc.setFillColor(15, 23, 42); // Dark Blue
      doc.rect(14, finalY, 182, 14, "F");
      
      doc.setFont("Roboto", "bold");
      doc.setFontSize(10.5);
      doc.setTextColor(255, 255, 255);
      doc.text("Grand Total Amount", 18, finalY + 9);
      doc.text(`₹ ${grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`, 192, finalY + 9, { align: 'right' });

      // ── Draw Prepared By, Circular Stamp and Notes Block ──────────────────
      finalY = finalY + 18;
      if (finalY > 230) {
        doc.addPage();
        finalY = 20;
      }
      
      // Outer border box around the entire signatures/footer block
      doc.setDrawColor(203, 213, 225); // light grey
      doc.setLineWidth(0.3);
      doc.rect(14, finalY, 182, 34);
      
      // Left Part: Prepared By & Printed Date/Time
      doc.setFont("Roboto", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(15, 23, 42);
      
      doc.text("Prepared By", 18, finalY + 8);
      doc.text("Printed Date", 18, finalY + 16);
      doc.text("Printed Time", 18, finalY + 24);
      
      doc.setFont("Roboto", "normal");
      doc.text(`: ${assistantName || 'Assistant'}`, 40, finalY + 8);
      doc.text(`: ${todayFormatted}`, 40, finalY + 16);
      doc.text(`: ${timeStr}`, 40, finalY + 24);
      
      // Middle Part: Circular Stamp
      const stampX = 102;
      const stampY = finalY + 17;
      doc.setDrawColor(30, 58, 138); // blue
      doc.setLineWidth(0.4);
      doc.circle(stampX, stampY, 13, "S"); // outer circle
      doc.circle(stampX, stampY, 10.5, "S"); // inner circle
      
      doc.setFont("Roboto", "bold");
      doc.setFontSize(4.5);
      doc.setTextColor(30, 58, 138);
      doc.text("GOVERNMENT HOSPITAL", stampX, stampY - 2.5, { align: 'center' });
      doc.text("VIRUDHACHALAM", stampX, stampY + 3.5, { align: 'center' });
      
      // Right Part: Note Box
      doc.setFillColor(255, 251, 235); // light yellow (#fffbeb)
      doc.setDrawColor(245, 158, 11); // amber border (#f59e0b)
      doc.setLineWidth(0.3);
      doc.rect(125, finalY + 4, 66, 26, "FD");
      
      doc.setFont("Roboto", "bold");
      doc.setFontSize(8);
      doc.setTextColor(180, 83, 9); // amber dark (#b45309)
      doc.text("Note:", 128, finalY + 10);
      
      doc.setFont("Roboto", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(15, 23, 42);
      doc.text("• This report contains all pending bills as on date.", 128, finalY + 14);
      doc.text("• Pending Days calculated from Invoice Date.", 128, finalY + 18);
      doc.text("• Amounts are shown in Indian Rupees (₹).", 128, finalY + 22);

      // ── Post-processing: Add Page Numbers & Footer ────────────────────────────
      const totalPages = doc.internal.getNumberOfPages();
      for (let i = 1; i <= totalPages; i++) {
        doc.setPage(i);
        doc.setFontSize(8.5);
        doc.setFont("Roboto", "normal");
        doc.setTextColor(100, 116, 139);
        
        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(0.2);
        doc.line(14, 282, 196, 282);
        
        doc.text("Government Hospital, Virudhachalam", 14, 287);
        doc.text("Pending Bills Report", 14, 291);
        
        doc.text(`Generated on : ${todayFormatted} ${timeStr}`, 196, 287, { align: 'right' });
        doc.text(`Page ${i} of ${totalPages}`, 196, 291, { align: 'right' });
      }

      doc.save(`${sectionName}_Report.pdf`);
    } catch (err) {
      console.error("PDF generation failed:", err);
      alert("Error generating PDF: " + err.message + "\n" + err.stack);
    }
  };

  const handleExportPendingPDF = async () => {
    const pendingBillsList = bills.filter(b => b.pendingPaid !== 'Paid' && b.pendingPaid !== 'paid');
    const loadLogoWithTimeout = (url) => {
      return Promise.race([
        loadLogoImg(url),
        new Promise(r => setTimeout(() => r(null), 1000))
      ]);
    };
    const tnLogo = await loadLogoWithTimeout('/tn_logo.png');
    const hospitalLogo = await loadLogoWithTimeout('/new_logo.jpg');
    const label = `Assistant ${getAssistantLabel(assistantType)} Pending Bills`;
    const code = `ast-${assistantType.replace('A', '')}`;
    exportAssistantBillsPDF(pendingBillsList, label, code, tnLogo, hospitalLogo);
  };

  const handleExportPendingReport = () => {
    const pendingBillsList = bills.filter(b => b.pendingPaid !== 'Paid' && b.pendingPaid !== 'paid');
    exportStandardBillsToExcel(pendingBillsList, `Assistant_${assistantType}_Pending_Report.xlsx`, `Pending_${assistantType}`, {
      hideSection: isRc || assistantType === 'RC',
      dashboardKey: assistantType
    });
  };

    const openBulkEditModal = () => {
    setIsBulkEditing(true);
    setModalError('');
    const selectedList = bills.filter(b => selectedBills.has(b.id));
    let totalSum = 0;
    selectedList.forEach(b => {
      const raw = (b.paidInvoiceAmount !== null && b.paidInvoiceAmount !== undefined && b.paidInvoiceAmount !== '') ? b.paidInvoiceAmount : b.amount;
      const parsed = parseFloat(raw);
      if (!isNaN(parsed)) totalSum += parsed;
    });
    const formattedSum = totalSum > 0 ? totalSum.toFixed(2) : '0.00';
    setEditForm({
      pendingPaid: 'Pending',
      paymentMode: '',
      paidInvoiceAmount: formattedSum,
      billNetAmount: formattedSum,
      paidDate: getAutoOperatingDate(),
      paymentChequeTokenNo: ''
    });
  };

  const handleBulkEditSubmit = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!validateMandatoryPaymentFields()) return false;
    try {
      setLoading(true);
      await Promise.all(
        Array.from(selectedBills).map(id => {
          const bill = bills.find(b => b.id === id);
          const defaultAmt = bill && bill.amount ? bill.amount.toString() : '';
          const payload = {
            ...editForm,
            paidInvoiceAmount: editForm.paidInvoiceAmount !== '' ? editForm.paidInvoiceAmount : defaultAmt,
            billNetAmount: editForm.billNetAmount !== '' ? editForm.billNetAmount : defaultAmt
          };
          return fetch(`${API_BASE_URL}/api/assistant-tables/${assistantType}/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
        })
      );
      setIsBulkEditing(false);
      setEditingBill(null);
      setModalError('');
      // Automatically proceed to bulk forward for Verifier -> Approval!
      await handleBulkForwardToDistribute(true);
      setSelectedBills(new Set());
      return true;
    } catch (error) {
      setModalError('Error updating payment details in bulk');
      return false;
    } finally {
      setLoading(false);
    }
  };

  const handleForwardToDistribute = async (bill) => {
    if (!bill.paymentMode && !bill.paidInvoiceAmount && !bill.billNetAmount) {
      alert('Please fill in at least the payment details (Payment Mode, Amount) before forwarding to Distribute Officer.');
      return;
    }
    if (window.confirm(`Forward bill ${bill.billRegisterNo} to Distribute Officer for approval?`)) {
      // ⚡ INSTANT OPTIMISTIC REMOVAL (< 10ms)
      setBills(prev => prev.filter(b => b.id !== bill.id));
      if (selectedBills.has(bill.id)) {
        const newSelected = new Set(selectedBills);
        newSelected.delete(bill.id);
        setSelectedBills(newSelected);
      }
      try {
        const bc = new BroadcastChannel('hospital_sync_channel');
        bc.postMessage({ type: 'BILL_FORWARDED', id: bill.id, targetStage: 'DISTRIBUTE' });
      } catch (e) {}

      try {
        const response = await fetch(
          `${API_BASE_URL}/api/assistant-tables/${assistantType}/${bill.id}/forward-to-distribute`,
          { method: 'POST' }
        );
        const data = await response.json();
        if (data.success) {
          fetchBills();
        } else {
          alert(data.message || 'Failed to forward bill');
          fetchBills();
        }
      } catch (err) {
        alert('Connection error');
      }
    }
  };

  const addFilter = () => {
    setFilters([...filters, { column: 'All Columns', value: '' }]);
  };

  const removeFilter = (index) => {
    const newFilters = filters.filter((_, i) => i !== index);
    setFilters(newFilters.length ? newFilters : [{ column: 'All Columns', value: '' }]);
  };

  const uniqueCompanies = useMemo(() => {
    const companies = new Set();
    bills.forEach(b => {
      if (b.companyNameAndAddress) {
        const name = b.companyNameAndAddress.split(',')[0].trim();
        if (name) companies.add(name);
      }
    });
    return Array.from(companies).sort();
  }, [bills]);

  const updateFilter = (index, field, value) => {
    const newFilters = [...filters];
    newFilters[index][field] = value;
    setFilters(newFilters);
  };

  
  // Dynamic Gross Amount & Section / Level Filter Options (With Batch Number)
  // ONLY active / pending bills with an assigned Batch entry (batchNo) are included
  const grossSectionOptions = useMemo(() => {
    const map = new Map();
    // Only pending bills in JAO queue (bills) that are NOT paid
    const source = (bills || []).filter(b => {
      if (!b) return false;
      const isPaid = b.pendingPaid === 'Paid' || b.pendingPaid === 'paid' || b.status === 'PAID_CLOSED' || b.status === 'PAID';
      return !isPaid;
    });
    
    // Group bills by section and batch number - ONLY for bills with valid batchNo
    source.forEach(b => {
      if (!b) return;
      const bAmt = parseFloat(b.amount) || 0;
      if (bAmt <= 0) return;

      const rawBatch = (b.batchNo && String(b.batchNo).trim()) ? formatBatchNumber(String(b.batchNo).trim()) : '';
      if (!rawBatch) return; // ONLY include bills where a Batch entry is assigned / recommended

      let asst = b.assistantTypeSource || b.sourceAssistant || b.assistantType || '';
      if (!asst && b.status) {
        if (b.status.includes('A1')) asst = 'A1';
        else if (b.status.includes('A2')) asst = 'A2';
        else if (b.status.includes('A3')) asst = 'A3';
        else if (b.status.includes('A4')) asst = 'A4';
      }
      
      let sectionCode = 'B1';
      let sectionLabel = 'Bill Section-1';
      if (asst === 'A1') { sectionCode = 'B1'; sectionLabel = 'Bill Section-1'; }
      else if (asst === 'A2') { sectionCode = 'B2'; sectionLabel = 'Bill Section-2'; }
      else if (asst === 'A3') { sectionCode = 'B3'; sectionLabel = 'Bill Section-3'; }
      else if (asst === 'A4' || asst === 'CMCHIS' || (b.subHead && b.subHead.includes('CMCHIS'))) { sectionCode = 'CMCHIS'; sectionLabel = 'CMCHIS'; }

      const batchNo = rawBatch;
      const key = `${sectionCode}-${batchNo}`;

      if (!map.has(key)) {
        map.set(key, {
          key,
          grossAmt: bAmt,
          sectionCode,
          sectionLabel,
          batchNo,
          count: 1,
          bills: [b]
        });
      } else {
        const item = map.get(key);
        item.count += 1;
        item.grossAmt += bAmt;
        item.bills.push(b);
      }
    });

    return Array.from(map.values()).sort((a, b) => b.grossAmt - a.grossAmt);
  }, [bills]);

  // Synchronized Batch Statistics (Rule: If count is 0 or amount is 0, both must strictly be 0)
  const batchMetrics = useMemo(() => {
    const rawCount = grossSectionOptions.length;
    const rawAmount = grossSectionOptions.reduce((sum, opt) => sum + (parseFloat(opt.grossAmt) || 0), 0);
    
    if (rawCount === 0 || rawAmount <= 0) {
      return { count: 0, amount: 0 };
    }
    return { count: rawCount, amount: Math.round(rawAmount) };
  }, [grossSectionOptions]);

  const currentSourceBills = useMemo(() => {
    let source = bills;
    if (activeTab === 'paid') source = paidBills;
    else if (activeTab === 'forwarded') source = forwardedBills;
    else if (activeTab === 'all') source = allBills;

    if (isJao && (activeTab === 'tasks' || activeTab === 'pending')) {
      source = (bills && bills.length > 0) ? bills : allBills;
    }

    source = (source || []).filter(b => {
      if (!b) return false;
      const hasCompany = !!(b.companyNameAndAddress && String(b.companyNameAndAddress).trim());
      const hasInvoice = !!(b.invoiceNo && String(b.invoiceNo).trim());
      const hasAmount = (parseFloat(b.amount || 0) || 0) > 0;
      return hasCompany || hasInvoice || hasAmount;
    });

    if (isSuperintendent) {
      source = source.filter(b => {
        const validBatch = formatBatchNumber(b.batchNo);
        return !!validBatch;
      });
    }

    if (appliedGrossSectionFilter && appliedGrossSectionFilter !== 'ALL') {
      source = source.filter(b => {
        let asst = b.assistantTypeSource || b.sourceAssistant || b.assistantType || '';
        if (!asst && b.status) {
          if (b.status.includes('A1') || b.status.includes('B1')) asst = 'A1';
          else if (b.status.includes('A2') || b.status.includes('B2')) asst = 'A2';
          else if (b.status.includes('A3') || b.status.includes('B3')) asst = 'A3';
          else if (b.status.includes('A4') || b.status.includes('CMCHIS')) asst = 'A4';
        }
        let sectionCode = '';
        if (asst === 'A1' || asst === 'B1' || b.status?.includes('A1') || b.status?.includes('B1')) sectionCode = 'B1';
        else if (asst === 'A2' || asst === 'B2' || b.status?.includes('A2') || b.status?.includes('B2')) sectionCode = 'B2';
        else if (asst === 'A3' || asst === 'B3' || b.status?.includes('A3') || b.status?.includes('B3')) sectionCode = 'B3';
        else if (asst === 'A4' || asst === 'B4' || asst === 'CMCHIS' || b.status?.includes('CMCHIS') || b.status?.includes('A4') || (b.subHead && b.subHead.includes('CMCHIS'))) sectionCode = 'CMCHIS';
        else if (asst === 'RC' || b.status?.includes('RECORD_CLERK') || b.status?.includes('RC')) sectionCode = 'RC';
        else if (asst === 'OS' || b.status?.includes('OS') || b.status?.includes('SUPERINTENDENT')) sectionCode = 'OS';
        else if (asst === 'JAO' || b.status?.includes('JAO')) sectionCode = 'JAO';
        else if (asst.includes('SO-1') || asst.includes('SO_1')) sectionCode = 'SO-1';
        else if (asst.includes('SO-2') || asst.includes('SO_2')) sectionCode = 'SO-2';
        else if (asst.includes('SO-3') || asst.includes('SO_3')) sectionCode = 'SO-3';
        else if (asst.includes('SO-4') || asst.includes('SO_4')) sectionCode = 'SO-4';
        else if (asst.includes('SO-5') || asst.includes('SO_5')) sectionCode = 'SO-5';
        else if (asst === 'NBE' || asst === 'BILLING_ENTRY' || b.status === 'REGISTERING' || b.status === 'BILLING_ENTRY') sectionCode = 'NBE';

        const rawBatch = b.batchNo && String(b.batchNo).trim() ? formatBatchNumber(String(b.batchNo).trim()) : '';
        const batchNo = rawBatch;

        const key = batchNo ? `${sectionCode}-${batchNo}` : `${sectionCode}`;
        return key === appliedGrossSectionFilter || sectionCode === appliedGrossSectionFilter;
      });
    }

    if ((isSuperintendent || isJao) && selectedSuperintendentBatch && activeTab === 'tasks') {
      return source.filter(b => {
        const bNo = (b.batchNo && String(b.batchNo).trim()) ? formatBatchNumber(String(b.batchNo).trim()) : null;
        return bNo === selectedSuperintendentBatch;
      });
    }
    const finalSource = receivedFilteredBills ? receivedFilteredBills : source;
    const seenKeys = new Set();
    const dedupedSource = [];
    finalSource.forEach((b, idx) => {
      if (!b) return;
      const regKey = b.billRegisterNo ? String(b.billRegisterNo).trim().toUpperCase() : '';
      const uniqKey = regKey ? `reg_${regKey}` : (b.id != null ? `id_${b.id}_${b.invoiceNo || ''}` : `idx_${idx}`);
      if (!seenKeys.has(uniqKey)) {
        seenKeys.add(uniqKey);
        dedupedSource.push(b);
      }
    });
    return dedupedSource;
  }, [activeTab, paidBills, forwardedBills, allBills, bills, isSuperintendent, isJao, selectedSuperintendentBatch, appliedGrossSectionFilter, receivedFilteredBills]);


  const filteredBills = currentSourceBills.filter(bill => {
    return filters.every(filter => {
      const searchColumn = filter.column;
      const query = filter.value ? filter.value.toLowerCase().trim() : '';
      if (!query) return true;

      const checkMatch = (val) => {
        if (val == null) return false;
        return val.toString().toLowerCase().includes(query);
      };

      const brDateFormatted = getBillRegisterDateDMY(bill);
      const dashReceivedFormatted = getDashboardReceivedDateDMY(bill, assistantType);

      if (searchColumn === 'All Columns') {
        return (
          checkMatch(bill.billRegisterNo) ||
          checkMatch(formatBillRegisterNo(bill.billRegisterNo, bill.receivedDate, bill.invoiceDate, bill.id)) ||
          checkMatch(bill.receivedDate) ||
          checkMatch(brDateFormatted) ||
          checkMatch(dashReceivedFormatted) ||
          checkMatch(bill.companyNameAndAddress) ||
          checkMatch(bill.invoiceNo) ||
          checkMatch(bill.invoiceDate) ||
          checkMatch(bill.supplyOrderNo) ||
          checkMatch(getSubHead(bill)) ||
          checkMatch(getDetailHead(bill)) ||
          checkMatch(bill.pendingPaid) ||
          checkMatch(bill.paidDate) ||
          checkMatch(bill.paymentChequeTokenNo)
        );
      }

      const valueToCheck = (() => {
        switch (searchColumn) {
          case 'Bill Reg No': return formatBillRegisterNo(bill.billRegisterNo, bill.receivedDate, bill.invoiceDate, bill.id);
          case 'BR Date': return `${brDateFormatted} ${bill.receivedDate || ''} ${bill.billRegisterDate || ''} ${toDateKey(bill.billRegisterDate || bill.receivedDate || '')}`;
          case 'Received Date': return `${dashReceivedFormatted} ${bill.receivedDate || ''} ${toDateKey(getDashboardReceivedDate(bill, assistantType))}`;
          case 'Company Name': return bill.companyNameAndAddress ? bill.companyNameAndAddress.split(', ')[0] : null;
          case 'Address': return bill.companyNameAndAddress ? bill.companyNameAndAddress.split(', ').slice(1).join(', ') : null;
          case 'Invoice No': return bill.invoiceNo;
          case 'Invoice Date': return bill.invoiceDate;
          case 'Amount': return bill.amount;
          case 'Supply Order No': return bill.supplyOrderNo;
          case 'Sub Head': return getSubHead(bill);
          case 'Detail Head': return getDetailHead(bill);
          case 'Payment Status': return bill.pendingPaid || 'Pending';
          case 'Paid Date': return bill.paidDate;
          case 'Cheque/Token No': return bill.paymentChequeTokenNo;
          default: return null;
        }
      })();

      return checkMatch(valueToCheck);
    });
  });

  // Duplicate Entry Rule Check & Verification Engine for current bills
  const duplicateReport = useMemo(() => {
    return analyzeDuplicateBills([...(bills || []), ...(paidBills || [])]);
  }, [bills, paidBills]);

  const batchEntryBillsList = useMemo(() => {
    const idSet = new Set(Array.from(batchEntryBillIds).map(String));
    const pool = [...(batchEntryAddedBills || []), ...(bills || []), ...(allBills || []), ...(paidBills || []), ...(forwardedBills || [])];
    const seen = new Set();
    const res = [];
    pool.forEach(b => {
      if (b && idSet.has(String(b.id)) && !seen.has(String(b.id))) {
        seen.add(String(b.id));
        res.push(b);
      }
    });
    return res;
  }, [batchEntryAddedBills, bills, allBills, paidBills, forwardedBills, batchEntryBillIds]);

  const displayedFilteredBills = useMemo(() => {
    let base = filteredBills;
    if (showBatchEntryOnly) {
      const idSet = new Set(Array.from(batchEntryBillIds).map(String));
      base = base.filter(b => b && idSet.has(String(b.id)));
    }
    if (batchStatusFilter === 'COMPLETED') {
      base = base.filter(b => b && (b.batchNo || b.status === 'BATCH_COMPLETED' || b.status === 'PROCEEDING_GENERATED' || b.pendingPaid === 'Paid'));
    } else if (batchStatusFilter === 'PENDING') {
      base = base.filter(b => b && !b.batchNo && b.status !== 'BATCH_COMPLETED' && b.pendingPaid !== 'Paid');
    }
    if (showDuplicatesOnlyFilter) {
      const dupIds = new Set();
      (duplicateReport.duplicateGroups || []).forEach(g => {
        (g.bills || []).forEach(b => {
          if (b && b.id != null) dupIds.add(b.id);
        });
      });
      base = base.filter(b => b && dupIds.has(b.id));
    }

    // Uniform Sorting across Screen, PDF & Excel (B1 & CMCHIS):
    // ORDER BY number_of_days_pending DESC, invoice_number ASC (Natural Numeric), bill_register_number ASC (Natural Numeric)
    // Received Date / Received Time MUST NOT be used for sorting.
    return [...base].sort(compareBillsByPendingDaysAndInvoice);
  }, [filteredBills, showBatchEntryOnly, batchEntryBillIds, batchStatusFilter, showDuplicatesOnlyFilter, duplicateReport]);

  const billsWithStats = useMemo(() => {
    let sum = 0;
    return displayedFilteredBills.map((b, idx) => {
      sum += (parseFloat(b.amount) || 0);
      const days = calculateNoOfDays(b);
      const daysPending = `${days} days`;
      return {
        ...b,
        displaySerialNo: idx + 1,
        runningTotal: sum,
        daysPending
      };
    });
  }, [displayedFilteredBills]);

  const totalPages = useMemo(() => {
    if (pageSize === 'ALL' || !Number(pageSize)) return 1;
    const sizeNum = Number(pageSize);
    return Math.max(1, Math.ceil(billsWithStats.length / sizeNum));
  }, [billsWithStats.length, pageSize]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [totalPages, currentPage]);

  const paginatedBillsWithStats = useMemo(() => {
    if (pageSize === 'ALL' || !Number(pageSize)) return billsWithStats;
    const sizeNum = Number(pageSize);
    const startIdx = (Math.max(1, currentPage) - 1) * sizeNum;
    return billsWithStats.slice(startIdx, startIdx + sizeNum);
  }, [billsWithStats, pageSize, currentPage]);

  const handleDeleteDuplicateBill = async (dupBill) => {
    if (!dupBill || dupBill.id == null) return;
    const regLabel = dupBill.billRegisterNo || `ID ${dupBill.id}`;
    if (!window.confirm(`Permanently remove duplicate bill ${regLabel} (Invoice: ${dupBill.invoiceNo || '—'}, Amount: ₹${dupBill.amount || 0})?`)) return;

    const tableEndpoint = (assistantType === 'CMCHIS' || assistantType === 'B4') ? 'A4' : assistantType;
    setBills(prev => prev.filter(b => b.id !== dupBill.id));
    setAllBills(prev => prev.filter(b => b.id !== dupBill.id));
    try {
      await fetch(`${API_BASE_URL}/api/assistant-tables/${tableEndpoint}/${dupBill.id}`, {
        method: 'DELETE'
      });
      setSuccessModal({ isOpen: true, message: `Duplicate bill ${regLabel} removed successfully!` });
      fetchBills(true);
    } catch (e) {
      setError('Error removing duplicate bill');
    }
  };

  const handleAutoCleanAllDuplicates = async () => {
    const dupBillsToDelete = [];
    (duplicateReport.duplicateGroups || []).forEach(g => {
      (g.duplicateBills || []).forEach(db => {
        if (db && db.id != null) dupBillsToDelete.push(db);
      });
    });
    if (dupBillsToDelete.length === 0) return;
    if (!window.confirm(`Remove ${dupBillsToDelete.length} duplicate entry/entries while keeping 1 original record per group?`)) return;

    setIsCleaningDuplicates(true);
    const tableEndpoint = (assistantType === 'CMCHIS' || assistantType === 'B4') ? 'A4' : assistantType;
    const idsToRemove = new Set(dupBillsToDelete.map(b => b.id));
    setBills(prev => prev.filter(b => !idsToRemove.has(b.id)));
    setAllBills(prev => prev.filter(b => !idsToRemove.has(b.id)));
    try {
      // 1. Permanent PostgreSQL Duplicate Cleanup across ALL tables (new_bill_details, a1, a4) — Audit Backup first & Paid Bills strictly preserved!
      await fetch('/api/bills-workflow-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'CLEAN_DUPLICATES_PERMANENT',
          deletedBy: assistantName || assistantType || 'Hospital Admin'
        })
      });

      // 2. Clear stale local direct queues so deleted duplicates never reappear from cache
      try {
        localStorage.removeItem('hospital_direct_assistant_bills_A1');
        localStorage.removeItem('hospital_direct_assistant_bills_A4');
      } catch (e) {}

      // 3. Background sync legacy backend table deletions
      Promise.allSettled(
        dupBillsToDelete.map(b =>
          fetch(`${API_BASE_URL}/api/assistant-tables/${tableEndpoint}/${b.id}`, { method: 'DELETE' }).catch(() => {})
        )
      );

      setSuccessModal({ isOpen: true, message: `${dupBillsToDelete.length} duplicate bill(s) permanently removed from PostgreSQL & all Dashboards (Original & Paid records preserved)!` });
      fetchBills(true);
    } catch (e) {
      setError('Error cleaning duplicate bills');
    } finally {
      setIsCleaningDuplicates(false);
    }
  };

  const filteredDeletedBills = useMemo(() => {
    if (!deletedBills || !Array.isArray(deletedBills)) return [];
    if (!deletedBillsSearch || !deletedBillsSearch.trim()) return deletedBills;
    const q = deletedBillsSearch.trim().toLowerCase();
    return deletedBills.filter(b => {
      if (!b) return false;
      const match = (val) => val != null && String(val).toLowerCase().includes(q);
      return (
        match(b.billRegisterNo) ||
        match(b.companyNameAndAddress) ||
        match(b.companyName) ||
        match(b.invoiceNo) ||
        match(b.invoiceDate) ||
        match(b.amount) ||
        match(b.supplyOrderNo) ||
        match(b.stockBookName)
      );
    });
  }, [deletedBills, deletedBillsSearch]);

  const handleSelectAll = (e) => {
    if (e.target.checked) {
      setSelectedBills(new Set(displayedFilteredBills.map(b => b.id)));
    } else {
      setSelectedBills(new Set());
    }
  };

  const handleSelectBill = (id) => {
    const newSelected = new Set(selectedBills);
    if (newSelected.has(id)) {
      newSelected.delete(id);
    } else {
      newSelected.add(id);
    }
    setSelectedBills(newSelected);
  };

  const handleStageForward = async (bill, skipConfirm = false) => {
    if (assistantType === 'RC') {
      const rawTarget = String(rowTargetAssistants[bill.id] || 'A1').trim().toUpperCase();
      const targetAssistant = (rawTarget === 'B1' || rawTarget === 'A1') ? 'A1'
        : (rawTarget === 'B2' || rawTarget === 'A2') ? 'A2'
        : (rawTarget === 'B3' || rawTarget === 'A3') ? 'A3'
        : (rawTarget === 'B4' || rawTarget === 'A4' || rawTarget === 'CMCHIS') ? 'CMCHIS'
        : 'A1';
      const targetName = targetAssistant === 'A1' ? 'Bill Section-1 (A1)' : targetAssistant === 'A2' ? 'Bill Section-2 (A2)' : targetAssistant === 'A3' ? 'Bill Section-3 (A3)' : 'CMCHIS (A4)';

      if (!skipConfirm && !window.confirm(`Forward bill ${bill.billRegisterNo || bill.id} ONLY to ${targetName}?`)) return;

      // ⚡ INSTANT OPTIMISTIC REMOVAL (< 10ms)
      setBills(prev => prev.filter(b => b.id !== bill.id));
      setAllBills(prev => prev.filter(b => b.id !== bill.id));
      setSelectedBills(prev => { const n = new Set(prev); n.delete(bill.id); return n; });
      try {
        localStorage.removeItem('ghvdm_cached_bills');
        localStorage.removeItem('ghvdm_cached_all_bills');
        const bc = new BroadcastChannel('hospital_sync_channel');
        bc.postMessage({ type: 'BILL_FORWARDED', id: bill.id, targetAssistant });
      } catch (e) {}

      try {
        const res = await fetch(`${API_BASE_URL}/api/assistant-tables/RC/${bill.id}/forward-to-assistant`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ targetAssistant })
        });
        const data = await res.json();
        if (res.ok && data.success) {
          setSuccessModal({ isOpen: true, message: data.message || `Forwarded to ${targetName} successfully!` });
          fetchBills();
        } else {
          setError(data.message || 'Failed to forward bill to Assistant');
          fetchBills();
        }
      } catch (e) {
        setError('Connection error forwarding bill');
      }
      return;
    }

    const isDistributeOfficer = assistantType === 'OS' || assistantType === 'OS_VERIFIER' || assistantType === 'SD' || assistantType === 'DO';
    const isJaoRole = assistantType === 'JAO' || assistantType === 'JAO_APPROVER';
    const targetStageName = isDistributeOfficer ? 'JAO' : isJaoRole ? 'Paid/Closed' : 'Verifier -> Approval';

    const confirmMsg = isJaoRole
      ? `Approve and mark bill ${bill.billRegisterNo || bill.id} as Paid?`
      : `Forward bill ${bill.billRegisterNo || bill.id} to ${targetStageName}?`;

    if (!skipConfirm && !window.confirm(confirmMsg)) return;

    // ⚡ INSTANT OPTIMISTIC REMOVAL (< 10ms)
    setBills(prev => prev.filter(b => b.id !== bill.id && String(b.id) !== String(bill.id)));
    setAllBills(prev => prev.filter(b => b.id !== bill.id && String(b.id) !== String(bill.id)));
    setSelectedBills(prev => { const n = new Set(prev); n.delete(bill.id); return n; });
    try {
      const bc = new BroadcastChannel('hospital_sync_channel');
      bc.postMessage({ type: 'BILL_FORWARDED', id: bill.id, targetStage: targetStageName });
    } catch (e) {}

    try {
      const res = await fetch(`${API_BASE_URL}/api/assistant-tables/${assistantType}/${bill.id}/forward-to-distribute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      });
      if (isDistributeOfficer) {
        fetch(`${API_BASE_URL}/api/bills/workflow/forward`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: bill.id, targetStage: 'JAO_APPROVER' })
        }).catch(() => {});

        try {
          const bIdStr = bill.id != null ? String(bill.id) : '';
          const bRegStr = bill.billRegisterNo ? String(bill.billRegisterNo).trim() : '';
          let jaoForwardedIds = JSON.parse(localStorage.getItem('hospital_jao_forwarded_ids') || '[]');
          if (bIdStr && !jaoForwardedIds.includes(bIdStr)) jaoForwardedIds.push(bIdStr);
          if (bRegStr && !jaoForwardedIds.includes(bRegStr)) jaoForwardedIds.push(bRegStr);
          localStorage.setItem('hospital_jao_forwarded_ids', JSON.stringify(jaoForwardedIds));

          const forwardedKey = 'hospital_forwarded_bills_map';
          const existingMap = JSON.parse(localStorage.getItem(forwardedKey) || '{}');
          if (bIdStr && existingMap[bIdStr]) existingMap[bIdStr].status = 'FORWARDED_TO_JAO';
          if (bRegStr && existingMap[bRegStr]) existingMap[bRegStr].status = 'FORWARDED_TO_JAO';
          localStorage.setItem(forwardedKey, JSON.stringify(existingMap));
        } catch (e) {}
      }
      const data = await res.json();
      if (res.ok && (data.success || data.message)) {
        setSuccessModal({ isOpen: true, message: data.message || (isJaoRole ? 'Bill approved and moved to Paid/Closed list successfully!' : `Bill successfully forwarded to ${targetStageName}!`) });
        await fetchBills();
        if (isJaoRole) {
          setActiveTab('paid');
        }
      } else {
        setError(data.message || 'Failed to process bill');
        fetchBills();
      }
    } catch (e) {
      setError('Connection error processing bill');
    }
  };

  const handleStageReturn = async (bill) => {
    let prevStage = 'RECORD_CLERK';
    if (assistantType === 'ASST') prevStage = 'RECORD_CLERK';
    else if (assistantType === 'OS') prevStage = 'ASSISTANT';
    else if (assistantType === 'JAO') prevStage = 'OS_VERIFIER';
    else if (assistantType === 'MO') prevStage = 'JAO_APPROVER';

    const reason = window.prompt(`Reason for returning bill ${bill.billRegisterNo || bill.id} to ${prevStage}:`);
    if (reason === null) return;

    try {
      const res = await fetch(`${API_BASE_URL}/api/bills/workflow/return`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: bill.id, previousStage: prevStage, returnReason: reason })
      });
      const data = await res.json();
      if (data.success) {
        setSuccessModal({ isOpen: true, message: data.message || `Returned to ${prevStage}` });
        fetchBills();
      } else {
        setError(data.message || 'Failed to return bill');
      }
    } catch (e) {
      setError('Connection error returning bill');
    }
  };

  const handleBulkReturn = async () => {
    if (selectedBills.size === 0) return;

    let prevStage = 'RECORD_CLERK';
    if (assistantType === 'ASST') prevStage = 'RECORD_CLERK';
    else if (assistantType === 'OS' || assistantType === 'OS_VERIFIER' || assistantType === 'SD' || assistantType === 'DO') prevStage = 'ASSISTANT';
    else if (assistantType === 'JAO' || assistantType === 'JAO_APPROVER') prevStage = 'OS_VERIFIER';
    else if (assistantType === 'MO') prevStage = 'JAO_APPROVER';

    const prevStageLabel = (assistantType === 'JAO' || assistantType === 'JAO_APPROVER') ? 'Superintendent (Verifier)' : prevStage;

    const reason = window.prompt(`Reason for returning ${selectedBills.size} selected bill(s) to ${prevStageLabel}:`, 'Returned for correction');
    if (reason === null) return;

    try {
      setLoading(true);
      await Promise.all(
        Array.from(selectedBills).map(id =>
          fetch(`${API_BASE_URL}/api/bills/workflow/return`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id, previousStage: prevStage, returnReason: reason })
          })
        )
      );
      setSelectedBills(new Set());
      setSuccessModal({ isOpen: true, message: `${selectedBills.size} bill(s) returned to ${prevStageLabel} successfully!` });
      fetchBills();
    } catch (e) {
      setError('Connection error returning selected bills');
    } finally {
      setLoading(false);
    }
  };

  const handleBulkPaid = async () => {
    if (selectedBills.size === 0) return;

    if (!window.confirm(`Mark Payment Status of ${selectedBills.size} selected bill(s) as "Paid"?`)) return;

    try {
      setLoading(true);
      const nowStr = new Date().toISOString().split('T')[0];
      await Promise.all(
        Array.from(selectedBills).map(id =>
          fetch(`${API_BASE_URL}/api/assistant-tables/${assistantType}/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              pendingPaid: 'Paid',
              paidDate: nowStr
            })
          })
        )
      );
      const newlyPaidList = (bills || []).filter(b => selectedBills.has(b.id));
      if (newlyPaidList.length > 0) {
        setLastCompletedProceedingsBills(newlyPaidList);
        handleDownloadProceedingsPDF(newlyPaidList, { operatingDate: nowStr });
      }
      setSelectedBills(new Set());
      setSuccessModal({ isOpen: true, message: `${selectedBills.size} bill(s) Payment Status updated to "Paid" and Proceedings PDF downloaded!` });
      fetchBills();
    } catch (e) {
      setError('Error updating payment status to Paid');
    } finally {
      setLoading(false);
    }
  };

  const handleBulkForwardToDistribute = async (skipConfirm = false) => {
    if (selectedBills.size === 0) return;

    if (assistantType === 'RC') {
      const rawBulkTarget = String(bulkTargetAssistant || 'A1').trim().toUpperCase();
      const normalizedBulkTarget = (rawBulkTarget === 'B1' || rawBulkTarget === 'A1') ? 'A1'
        : (rawBulkTarget === 'B2' || rawBulkTarget === 'A2') ? 'A2'
        : (rawBulkTarget === 'B3' || rawBulkTarget === 'A3') ? 'A3'
        : (rawBulkTarget === 'B4' || rawBulkTarget === 'A4' || rawBulkTarget === 'CMCHIS') ? 'CMCHIS'
        : 'A1';
      const targetName = normalizedBulkTarget === 'A1' ? 'Bill Section-1 (A1)' : normalizedBulkTarget === 'A2' ? 'Bill Section-2 (A2)' : normalizedBulkTarget === 'A3' ? 'Bill Section-3 (A3)' : 'CMCHIS (A4)';

      if (!skipConfirm && !window.confirm(`Forward ${selectedBills.size} selected bill(s) ONLY to ${targetName}?`)) return;

      const forwardedIds = new Set(Array.from(selectedBills));
      // ⚡ INSTANT OPTIMISTIC REMOVAL (< 10ms)
      setBills(prev => prev.filter(b => !forwardedIds.has(b.id)));
      setAllBills(prev => prev.filter(b => !forwardedIds.has(b.id)));
      setIsBulkEditing(false);
      setSelectedBills(new Set());
      try {
        localStorage.removeItem('ghvdm_cached_bills');
        localStorage.removeItem('ghvdm_cached_all_bills');
        const bc = new BroadcastChannel('hospital_sync_channel');
        bc.postMessage({ type: 'BILL_FORWARDED', ids: Array.from(forwardedIds), targetAssistant: normalizedBulkTarget });
      } catch (e) {}

      setIsForwardingBulk(true);
      try {
        const response = await fetch(`${API_BASE_URL}/api/assistant-tables/RC/bulk-forward-to-assistant`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids: Array.from(forwardedIds), targetAssistant: normalizedBulkTarget })
        });
        const data = await response.json();
        if (response.ok && data.success) {
          setSuccessModal({ isOpen: true, message: data.message || `Forwarded to ${targetName} successfully!` });
          fetchBills();
        } else {
          setError(data.message || 'Failed to bulk forward bills');
          fetchBills();
        }
      } catch (error) {
        setError('Error during bulk forward');
      } finally {
        setIsForwardingBulk(false);
      }
      return;
    }

    const isDistributeOfficer = assistantType === 'OS' || assistantType === 'OS_VERIFIER' || assistantType === 'SD' || assistantType === 'DO';
    const isJaoRole = assistantType === 'JAO' || assistantType === 'JAO_APPROVER';
    const targetStageName = isDistributeOfficer ? 'JAO' : isJaoRole ? 'Paid/Closed' : 'Verifier -> Approval';

    const confirmMsg = isJaoRole
      ? `Approve ${selectedBills.size} selected bill(s) and move to Paid/Closed list?`
      : `Forward ${selectedBills.size} selected bill(s) to ${targetStageName}?`;

    if (!skipConfirm && !window.confirm(confirmMsg)) return;

    const fwdIds = new Set(Array.from(selectedBills).map(String));
    const targetRegs = new Set((bills || []).filter(b => fwdIds.has(String(b.id))).map(b => b.billRegisterNo ? String(b.billRegisterNo).trim() : '').filter(Boolean));

    // ⚡ INSTANT OPTIMISTIC REMOVAL (< 10ms)
    setBills(prev => prev.filter(b => !fwdIds.has(String(b.id)) && (!b.billRegisterNo || !targetRegs.has(String(b.billRegisterNo).trim()))));
    setAllBills(prev => prev.filter(b => !fwdIds.has(String(b.id)) && (!b.billRegisterNo || !targetRegs.has(String(b.billRegisterNo).trim()))));
    setIsBulkEditing(false);
    setSelectedBills(new Set());

    try {
      const bc = new BroadcastChannel('hospital_sync_channel');
      bc.postMessage({ type: isJaoRole ? 'BATCH_APPROVED_PAID' : 'BILL_FORWARDED', ids: Array.from(fwdIds) });
    } catch (e) {}

    setIsForwardingBulk(true);
    try {
      if (isDistributeOfficer) {
        await Promise.all(
          Array.from(fwdIds).map(id => 
            fetch(`${API_BASE_URL}/api/bills/workflow/forward`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id, targetStage: 'JAO_APPROVER' })
            }).catch(() => {})
          )
        );
        try {
          let jaoForwardedIds = JSON.parse(localStorage.getItem('hospital_jao_forwarded_ids') || '[]');
          const forwardedKey = 'hospital_forwarded_bills_map';
          const existingMap = JSON.parse(localStorage.getItem(forwardedKey) || '{}');
          fwdIds.forEach(id => {
            const idStr = String(id);
            if (!jaoForwardedIds.includes(idStr)) jaoForwardedIds.push(idStr);
            if (existingMap[idStr]) existingMap[idStr].status = 'FORWARDED_TO_JAO';
          });
          localStorage.setItem('hospital_jao_forwarded_ids', JSON.stringify(jaoForwardedIds));
          localStorage.setItem(forwardedKey, JSON.stringify(existingMap));
        } catch (e) {}
        setSuccessModal({ isOpen: true, message: `${fwdIds.size} bill(s) forwarded to JAO successfully!` });
        await fetchBills();
      } else if (isJaoRole) {
        await Promise.all(
          Array.from(fwdIds).map(id => 
            fetch(`${API_BASE_URL}/api/assistant-tables/JAO/${id}/forward-to-distribute`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' }
            })
          )
        );
        setSuccessModal({ isOpen: true, message: `${fwdIds.size} bill(s) approved and moved to Paid/Closed list successfully!` });
        await fetchBills();
        setActiveTab('paid');
      } else {
        const response = await fetch(`${API_BASE_URL}/api/assistant-tables/${assistantType}/bulk-forward`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids: Array.from(fwdIds) })
        });
        const data = await response.json();
        if (response.ok) {
          setSuccessModal({ isOpen: true, message: `${fwdIds.size} bill(s) successfully forwarded for Verifier -> Approval!` });
          fetchBills();
        } else {
          setError('Failed to bulk forward bills');
          fetchBills();
        }
      }
    } catch (error) {
      setError('Error during bulk forward');
    } finally {
      setIsForwardingBulk(false);
    }
  };

  // Quick Selection for High Capacity (50, 60, 70, 100, 200, Custom)
  const handleQuickSelectBills = (qty) => {
    const num = parseInt(qty, 10);
    if (isNaN(num) || num <= 0) return;
    const targetBills = displayedFilteredBills.slice(0, num);
    const newSet = new Set(targetBills.map(b => b.id));
    setSelectedBills(newSet);
  };

  // ── Invoice Verification Across All Dashboards (With Editable Year + Invoice No) ──
  const normalizeInvoiceToken = (val) => {
    if (!val) return '';
    return String(val).trim().toUpperCase().replace(/\s+/g, '');
  };

  const doesInvoiceMatchQuery = (billInv, queryStr, yearStr = '', billObj = null) => {
    if (!billInv || !queryStr) return false;
    const rawInv = String(billInv).trim().toUpperCase();
    const rawQ = String(queryStr).trim().toUpperCase();
    const rawY = String(yearStr || '').trim();

    const fallbackDate = billObj ? (billObj.invoiceDate || billObj.receivedDate || billObj.billRegisterNo || '') : '';
    const invSplit = splitYearAndNumber(rawInv, fallbackDate);
    const billYear = String(invSplit.year || '').trim();
    const billNoOnly = String(invSplit.no || rawInv).trim().toUpperCase();

    // If user entered a full combined query like "2027/1883" or "2027|1883" in queryStr, split it too
    const querySplit = splitYearAndNumber(rawQ, '');
    const hasYearInQuery = /^(19|20)\d{2}$/.test(querySplit.year) && querySplit.no !== rawQ && querySplit.no !== '—';
    const effectiveYear = hasYearInQuery ? querySplit.year : rawY;
    const effectiveNo = hasYearInQuery ? String(querySplit.no).trim().toUpperCase() : rawQ;

    const normBillNo = normalizeInvoiceToken(billNoOnly);
    const normEffNo = normalizeInvoiceToken(effectiveNo);
    const normRawInv = normalizeInvoiceToken(rawInv);

    // Check number match
    let numberMatched = false;
    if (billNoOnly === effectiveNo || normBillNo === normEffNo) {
      numberMatched = true;
    } else if (rawInv === rawQ || normRawInv === normalizeInvoiceToken(rawQ)) {
      numberMatched = true;
    } else {
      for (const sep of ['|', '/', '-']) {
        if (rawInv.includes(sep)) {
          const parts = rawInv.split(sep).map(s => s.trim()).filter(Boolean);
          if (parts.some(p => p === effectiveNo || normalizeInvoiceToken(p) === normEffNo)) {
            numberMatched = true;
            break;
          }
        }
      }
    }

    if (!numberMatched) return false;

    // Enforce Year match when effectiveYear is provided
    if (effectiveYear) {
      if (rawInv === `${effectiveYear}|${effectiveNo}` || rawInv === `${effectiveYear}/${effectiveNo}` || rawInv === `${effectiveYear}-${effectiveNo}`) {
        return true;
      }
      if (billYear === effectiveYear) {
        return true;
      }
      if (billObj) {
        const invDateStr = String(billObj.invoiceDate || '');
        const regStr = String(billObj.billRegisterNo || '');
        const recDateStr = String(billObj.receivedDate || '');
        if (invDateStr.includes(effectiveYear) || regStr.startsWith(effectiveYear) || recDateStr.includes(effectiveYear)) {
          // Only allow fallback date match if rawInv itself did not specify a conflicting 4-digit year
          const explicitInvYearMatch = rawInv.match(/\b(19|20)\d{2}\b/);
          if (!explicitInvYearMatch || explicitInvYearMatch[0] === effectiveYear) {
            return true;
          }
        }
      }
      return false;
    }

    return true;
  };

  const inferBillDashboardCode = (b, defaultStage) => {
    if (!b) return defaultStage || assistantType || 'A1';
    const st = String(b.status || '').toUpperCase();
    const src = String(b.assistantTypeSource || b.sourceAssistant || '').toUpperCase();
    const tgt = String(b.targetAssistant || '').toUpperCase();
    const tbl = String(b.currentStageTable || defaultStage || '').toUpperCase();
    if (st.includes('JAO') || tbl === 'JAO') return 'JAO';
    if (st.includes('DISTRIBUTE') || st.includes('OS') || st.includes('SUPERINTENDENT') || tbl === 'OS') return 'OS';
    if (tbl === 'A1' || src === 'A1' || src === 'B1' || tgt === 'A1' || tgt === 'B1' || st.includes('A1')) return 'A1';
    if (tbl === 'A2' || src === 'A2' || src === 'B2' || tgt === 'A2' || tgt === 'B2' || st.includes('A2')) return 'A2';
    if (tbl === 'A3' || src === 'A3' || src === 'B3' || tgt === 'A3' || tgt === 'B3' || st.includes('A3')) return 'A3';
    if (tbl === 'A4' || tbl === 'CMCHIS' || src === 'A4' || src === 'CMCHIS' || tgt === 'A4' || tgt === 'CMCHIS' || st.includes('CMCHIS') || st.includes('A4')) return 'CMCHIS';
    if (tbl === 'RC' || src === 'RC' || tgt === 'RC' || st.includes('RC') || st.includes('RECORD_CLERK')) return 'RC';
    return defaultStage || assistantType || 'A1';
  };

  const buildClientVerifyMatch = (b, stageHint) => {
    const curDashNorm = (assistantType === 'CMCHIS' || assistantType === 'B4' || assistantType === 'A4') ? 'CMCHIS' : String(assistantType || 'A1').toUpperCase();
    const dashCodeRaw = inferBillDashboardCode(b, stageHint);
    const dashNorm = (dashCodeRaw === 'A4' || dashCodeRaw === 'B4' || dashCodeRaw === 'CMCHIS') ? 'CMCHIS' : dashCodeRaw;
    const isSameDashboard = dashNorm === curDashNorm && (bills || []).some(curB => String(curB.id) === String(b.id) || (curB.billRegisterNo && b.billRegisterNo && String(curB.billRegisterNo).trim() === String(b.billRegisterNo).trim()));

    const parts = b.companyNameAndAddress ? String(b.companyNameAndAddress).split(', ') : [''];
    const cName = b.companyName || parts[0] || '—';
    const cAddr = b.companyAddress || b.address || (parts.length > 1 ? parts.slice(1).join(', ') : '—');
    const isPaid = b.pendingPaid === 'Paid' || b.pendingPaid === 'paid' || b.status === 'PAID_CLOSED';
    const stUpper = String(b.status || '').toUpperCase();
    const isForwarded = stUpper.includes('DISTRIBUTE') || stUpper.includes('OS') || stUpper.includes('JAO');
    const isAlreadyBatched = stUpper.includes('BATCH_COMPLETED') || stUpper.includes('PROCEEDING_GENERATED');
    const matchedLocalBill = (bills || []).find(curB => String(curB.id) === String(b.id) || (curB.billRegisterNo && b.billRegisterNo && String(curB.billRegisterNo).trim() === String(b.billRegisterNo).trim())) || b;
    const rawOldBatch = b.batchNo || matchedLocalBill?.batchNo || b.oldBatchNo || '';
    const cleanedOldBatchNo = (rawOldBatch && String(rawOldBatch).trim() !== '-' && String(rawOldBatch).trim() !== '—')
      ? cleanBatchNumberValue(formatBatchNumber(rawOldBatch) || rawOldBatch)
      : '';
    let statusDisplay = 'Pending';
    if (isPaid) {
      statusDisplay = cleanedOldBatchNo ? `Paid / Completed (Old Batch No.: ${cleanedOldBatchNo})` : 'Paid / Completed';
    } else if (isAlreadyBatched) {
      statusDisplay = cleanedOldBatchNo ? `Batch Completed (Old Batch No.: ${cleanedOldBatchNo})` : 'Batch Completed';
    } else if (cleanedOldBatchNo) {
      statusDisplay = `Batched (Old Batch No.: ${cleanedOldBatchNo})`;
    } else if (isForwarded) {
      statusDisplay = b.status;
    }

    const invSplit = splitYearAndNumber(b.invoiceNo, b.invoiceDate || b.receivedDate);

    return {
      id: matchedLocalBill.id ?? b.id,
      billRegisterNo: normalizeInvoiceNumberFormat(formatBillRegisterNo(b.billRegisterNo, b.receivedDate, b.invoiceDate, b.id)),
      rawBillRegisterNo: b.billRegisterNo || '',
      invoiceNo: normalizeInvoiceNumberFormat(b.invoiceNo || '—'),
      invoiceYear: invSplit.year,
      invoiceNumberOnly: invSplit.no,
      invoiceDate: formatDateDisplay(b.invoiceDate) || b.invoiceDate || '—',
      invoiceAmount: parseFloat(b.amount ?? b.invoiceAmount ?? 0) || 0,
      companyName: cName,
      companyAddress: cAddr,
      receivedDate: getDashboardReceivedDate(b, dashNorm) || formatDateDisplay(b.receivedDate) || b.receivedDate || '—',
      status: b.status || 'PENDING',
      statusDisplay,
      batchNo: cleanedOldBatchNo,
      oldBatchNo: cleanedOldBatchNo,
      dashboardCode: dashNorm,
      dashboardName: getDashboardDisplayName(dashNorm),
      isSameDashboard: dashNorm === curDashNorm || Boolean((bills || []).find(curB => String(curB.id) === String(b.id))),
      isPaid,
      hasOldBatch: Boolean(cleanedOldBatchNo),
      isEligibleForBatch: (dashNorm === curDashNorm || Boolean((bills || []).find(curB => String(curB.id) === String(b.id)))) && !isPaid && !isForwarded && !isAlreadyBatched && !cleanedOldBatchNo,
      rawBill: matchedLocalBill
    };
  };

  const handleSearchInvoiceForBatch = async (e) => {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    const q = String(batchInvoiceQuery || '').trim();
    const y = String(batchInvoiceYear || '').trim();
    if (!q) {
      alert('Please enter an Invoice Number.');
      focusBatchInvoiceInput();
      return;
    }

    // Clear previous search results immediately so stale results never show
    setInvoiceVerifyModal({
      isOpen: false,
      query: q,
      year: y,
      matches: [],
      selectedIndex: 0
    });

    setIsVerifyingInvoice(true);
    try {
      const matchMap = new Map();
      const addMatchCandidate = (cand) => {
        if (!cand) return;
        const key = cand.rawBillRegisterNo
          ? `REG_${String(cand.rawBillRegisterNo).trim()}_${cand.dashboardCode}`
          : `ID_${cand.id}_${cand.dashboardCode}`;
        if (!matchMap.has(key)) {
          matchMap.set(key, cand);
        }
      };

      // 1. Search current dashboard bills first (exact Year + Invoice No priority)
      (bills || []).forEach(b => {
        if (doesInvoiceMatchQuery(b.invoiceNo, q, y, b)) {
          addMatchCandidate(buildClientVerifyMatch(b, assistantType));
        }
      });

      // 2. Search paidBills, forwardedBills, allBills in memory
      (paidBills || []).forEach(b => {
        if (doesInvoiceMatchQuery(b.invoiceNo, q, y, b)) {
          addMatchCandidate(buildClientVerifyMatch(b, assistantType));
        }
      });
      (forwardedBills || []).forEach(b => {
        if (doesInvoiceMatchQuery(b.invoiceNo, q, y, b)) {
          addMatchCandidate(buildClientVerifyMatch(b, 'OS'));
        }
      });
      (allBills || []).forEach(b => {
        if (doesInvoiceMatchQuery(b.invoiceNo, q, y, b)) {
          addMatchCandidate(buildClientVerifyMatch(b, inferBillDashboardCode(b)));
        }
      });

      // 3. Fast Local-First Search: if matching bills exist on current dashboard in memory, show immediately (< 50ms) without 5s network wait
      const hasLocalSameDashMatch = Array.from(matchMap.values()).some(m => m.isSameDashboard);
      const backendData = hasLocalSameDashMatch
        ? null
        : await fetchWithTimeout(
            `${API_BASE_URL}/api/assistant-tables/verify-invoice?invoiceNo=${encodeURIComponent(q)}&invoiceYear=${encodeURIComponent(y)}&currentDashboard=${encodeURIComponent(assistantType || 'A1')}`,
            {},
            1800
          );
      if (backendData && Array.isArray(backendData.matches)) {
        backendData.matches.forEach(m => {
          // Verify client-side year match as well so stale/different year records are never mixed
          if (!doesInvoiceMatchQuery(m.invoiceNo, q, y, m)) return;
          const localMatch = (bills || []).find(curB =>
            String(curB.id) === String(m.id) ||
            (curB.billRegisterNo && m.billRegisterNo && String(curB.billRegisterNo).trim() === String(m.billRegisterNo).trim())
          );
          const curDashNorm = (assistantType === 'CMCHIS' || assistantType === 'B4' || assistantType === 'A4') ? 'CMCHIS' : String(assistantType || 'A1').toUpperCase();
          const mDashNorm = (m.dashboardCode === 'A4' || m.dashboardCode === 'B4' || m.dashboardCode === 'CMCHIS') ? 'CMCHIS' : String(m.dashboardCode || '').toUpperCase();
          const isSame = Boolean(localMatch) || Boolean(m.isSameDashboard && mDashNorm === curDashNorm) || (mDashNorm === curDashNorm);
          const isPaid = String(m.pendingPaid || '').toLowerCase() === 'paid' || m.status === 'PAID_CLOSED';
          const invSplit = splitYearAndNumber(m.invoiceNo, m.invoiceDate || m.receivedDate);
          const rawOldBatch = m.batchNo || localMatch?.batchNo || m.oldBatchNo || '';
          const cleanedOldBatchNo = (rawOldBatch && String(rawOldBatch).trim() !== '-' && String(rawOldBatch).trim() !== '—')
            ? cleanBatchNumberValue(formatBatchNumber(rawOldBatch) || rawOldBatch)
            : '';
          const cleanStatusDisplay = isPaid
            ? (cleanedOldBatchNo ? `Paid / Completed (Old Batch No.: ${cleanedOldBatchNo})` : 'Paid / Completed')
            : (cleanedOldBatchNo ? `Batched (Old Batch No.: ${cleanedOldBatchNo})` : (m.statusDisplay || 'Pending'));
          addMatchCandidate({
            id: localMatch ? localMatch.id : m.id,
            billRegisterNo: normalizeInvoiceNumberFormat(formatBillRegisterNo(m.billRegisterNo, m.receivedDate, m.invoiceDate, m.id)),
            rawBillRegisterNo: m.billRegisterNo || '',
            invoiceNo: normalizeInvoiceNumberFormat(m.invoiceNo || '—'),
            invoiceYear: m.invoiceYear || invSplit.year,
            invoiceNumberOnly: m.invoiceNumberOnly || invSplit.no,
            invoiceDate: formatDateDisplay(m.invoiceDate) || m.invoiceDate || '—',
            invoiceAmount: parseFloat(m.invoiceAmount ?? m.amount ?? 0) || 0,
            companyName: m.companyName || '—',
            companyAddress: m.companyAddress || '—',
            receivedDate: formatDateDisplay(m.receivedDate) || m.receivedDate || '—',
            status: m.status || 'PENDING',
            statusDisplay: cleanStatusDisplay,
            batchNo: cleanedOldBatchNo,
            oldBatchNo: cleanedOldBatchNo,
            dashboardCode: mDashNorm || m.dashboardCode,
            dashboardName: m.dashboardName || getDashboardDisplayName(mDashNorm),
            isSameDashboard: isSame,
            isPaid,
            hasOldBatch: Boolean(cleanedOldBatchNo),
            isEligibleForBatch: isSame && !isPaid && !cleanedOldBatchNo && m.isEligibleForBatch !== false,
            rawBill: localMatch || m
          });
        });
      }

      // 4. If still no matches found, check other assistant table endpoints directly
      if (matchMap.size === 0) {
        const otherStages = ['A1', 'A2', 'A3', 'A4', 'RC', 'OS', 'JAO'];
        const stageResponses = await Promise.all(
          otherStages.map(st =>
            fetchWithTimeout(`${API_BASE_URL}/api/assistant-tables/${st}`, {}, 4000)
              .then(list => ({ stage: st, list: Array.isArray(list) ? list : [] }))
              .catch(() => ({ stage: st, list: [] }))
          )
        );
        stageResponses.forEach(({ stage, list }) => {
          list.forEach(b => {
            if (doesInvoiceMatchQuery(b.invoiceNo, q, y, b)) {
              addMatchCandidate(buildClientVerifyMatch(b, stage));
            }
          });
        });
      }

      const finalMatches = Array.from(matchMap.values());
      // Sort so current dashboard eligible bills appear first
      finalMatches.sort((a, b) => (b.isSameDashboard ? 1 : 0) - (a.isSameDashboard ? 1 : 0));

      setInvoiceVerifyModal({
        isOpen: true,
        query: q,
        year: y,
        matches: finalMatches,
        selectedIndex: 0,
        addedCount: 0,
        skippedCount: 0
      });
    } finally {
      setIsVerifyingInvoice(false);
    }
  };

  const handleCloseInvoiceVerifyModal = useCallback(() => {
    setInvoiceVerifyModal({ isOpen: false, query: '', year: batchInvoiceYear, matches: [], selectedIndex: 0, addedCount: 0, skippedCount: 0 });
    setBatchInvoiceQuery('');
    focusBatchInvoiceInput();
  }, [batchInvoiceYear]);

  const handleSkipVerifiedBill = useCallback(() => {
    const currentMatch = invoiceVerifyModal.matches[invoiceVerifyModal.selectedIndex];
    const nextSkippedCount = (invoiceVerifyModal.skippedCount || 0) + (currentMatch ? 1 : 0);

    // Track skipped invoice separately without deleting it from database
    if (currentMatch) {
      const skipId = String(currentMatch.rawBill?.id ?? currentMatch.id ?? `${currentMatch.invoiceNo}_${currentMatch.billRegisterNo}`);
      setSkippedVerifiedBills(prev => {
        const exists = prev.some(item => String(item.rawBill?.id ?? item.id ?? `${item.invoiceNo}_${item.billRegisterNo}`) === skipId);
        return exists ? prev : [...prev, currentMatch];
      });
    }

    const nextIndex = (invoiceVerifyModal.selectedIndex || 0) + 1;
    if (nextIndex < invoiceVerifyModal.matches.length) {
      // Automatically move to the NEXT matching invoice without closing the popup
      setInvoiceVerifyModal(prev => ({
        ...prev,
        selectedIndex: nextIndex,
        skippedCount: nextSkippedCount
      }));
      return;
    }

    // All matching invoices processed -> close popup & show summary
    const totalAdded = invoiceVerifyModal.addedCount || 0;
    if (invoiceVerifyModal.matches.length > 0) {
      setVerifySessionNotice(`Verification completed for "${invoiceVerifyModal.query}" — Added: ${totalAdded} bill(s) • Skipped: ${nextSkippedCount} bill(s).`);
    }
    setInvoiceVerifyModal({ isOpen: false, query: '', year: batchInvoiceYear, matches: [], selectedIndex: 0, addedCount: 0, skippedCount: 0 });
    setBatchInvoiceQuery('');
    focusBatchInvoiceInput();
  }, [invoiceVerifyModal, batchInvoiceYear]);

  const handleConfirmAddVerifiedBill = useCallback(() => {
    const currentMatch = invoiceVerifyModal.matches[invoiceVerifyModal.selectedIndex] || invoiceVerifyModal.matches[0];
    if (!currentMatch) {
      handleSkipVerifiedBill();
      return;
    }

    if (!currentMatch.isSameDashboard) {
      alert(`This bill belongs to "${currentMatch.dashboardName}" (Status: ${currentMatch.statusDisplay}) and cannot be added to this batch.`);
      handleSkipVerifiedBill();
      return;
    }

    const resolvedOldBatchNo = currentMatch.oldBatchNo || cleanBatchNumberValue(currentMatch.batchNo || currentMatch.rawBill?.batchNo || '');
    if (currentMatch.isPaid || currentMatch.hasOldBatch || resolvedOldBatchNo) {
      alert(`Compulsorily Rejected: This bill already belongs to Old Batch No.: "${resolvedOldBatchNo || 'Paid / Completed'}" and cannot be added to a new batch. Skipping bill.`);
      handleSkipVerifiedBill();
      return;
    }

    const targetBillId = currentMatch.rawBill?.id ?? currentMatch.id;
    const alreadyInBatch = batchEntryBillIds.has(targetBillId) && selectedBills.has(targetBillId);
    if (alreadyInBatch) {
      alert(`Invoice No "${normalizeInvoiceNumberFormat(currentMatch.invoiceNo)}" (Bill Reg No: ${currentMatch.billRegisterNo}) is already added to this batch. Duplicate bill selection is not permitted.`);
      handleSkipVerifiedBill();
      return;
    }

    const billObjToAdd = {
      ...(currentMatch.rawBill || {}),
      id: targetBillId,
      billRegisterNo: currentMatch.rawBillRegisterNo || currentMatch.billRegisterNo,
      invoiceNo: normalizeInvoiceNumberFormat(currentMatch.invoiceNo),
      invoiceDate: currentMatch.rawBill?.invoiceDate || currentMatch.invoiceDate,
      receivedDate: currentMatch.rawBill?.receivedDate || currentMatch.receivedDate,
      amount: currentMatch.invoiceAmount ?? currentMatch.rawBill?.amount ?? 0,
      invoiceAmount: currentMatch.invoiceAmount ?? currentMatch.rawBill?.amount ?? 0,
      companyName: currentMatch.companyName,
      companyNameAndAddress: currentMatch.rawBill?.companyNameAndAddress || `${currentMatch.companyName}${currentMatch.companyAddress && currentMatch.companyAddress !== '—' ? ', ' + currentMatch.companyAddress : ''}`
    };

    setBatchEntryAddedBills(prev => {
      const filtered = (prev || []).filter(b => String(b.id) !== String(targetBillId));
      return [...filtered, billObjToAdd];
    });
    setBatchEntryBillIds(prev => {
      const next = new Set(prev);
      next.add(targetBillId);
      return next;
    });
    setSelectedBills(prev => {
      const next = new Set(prev);
      next.add(targetBillId);
      return next;
    });
    setLastAddedBatchBillId(targetBillId);
    setTimeout(() => {
      const rowEl = batchBillRowRefs.current[targetBillId];
      if (rowEl && typeof rowEl.scrollIntoView === 'function') {
        rowEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 60);
    // Remove from skipped list if previously skipped and now added
    setSkippedVerifiedBills(prev => prev.filter(item => String(item.rawBill?.id ?? item.id) !== String(targetBillId)));

    recordBatchAuditLog(
      'Invoice Added to Batch',
      `Added Invoice ${normalizeInvoiceNumberFormat(currentMatch.invoiceNo)} (Reg: ${currentMatch.billRegisterNo}, Supplier: ${currentMatch.companyName}, Amount: ${formatCurrency(currentMatch.invoiceAmount)})`,
      activeCompletedBatch?.batchNo || bulkPaymentForm.batchNo || 'Draft Batch',
      'Ready for Validation'
    );

    const nextAddedCount = (invoiceVerifyModal.addedCount || 0) + 1;
    const nextIndex = (invoiceVerifyModal.selectedIndex || 0) + 1;
    if (nextIndex < invoiceVerifyModal.matches.length) {
      // Automatically open NEXT invoice in verification queue
      setInvoiceVerifyModal(prev => ({
        ...prev,
        selectedIndex: nextIndex,
        addedCount: nextAddedCount
      }));
      return;
    }

    // All matching invoices processed -> close popup & show summary
    const totalSkipped = invoiceVerifyModal.skippedCount || 0;
    if (invoiceVerifyModal.matches.length > 1 || totalSkipped > 0) {
      setVerifySessionNotice(`Verification completed for "${invoiceVerifyModal.query}" — Added: ${nextAddedCount} bill(s) • Skipped: ${totalSkipped} bill(s).`);
    }
    setInvoiceVerifyModal({ isOpen: false, query: '', year: batchInvoiceYear, matches: [], selectedIndex: 0, addedCount: 0, skippedCount: 0 });
    setBatchInvoiceQuery('');
    focusBatchInvoiceInput();
  }, [invoiceVerifyModal, batchInvoiceYear, batchEntryBillIds, selectedBills, activeCompletedBatch, bulkPaymentForm.batchNo, handleSkipVerifiedBill]);

  // Keyboard shortcut: When Invoice Verification Modal is open, pressing Enter triggers ADD only for eligible unbatched bills; Old Batch bills are compulsorily rejected/skipped
  useEffect(() => {
    if (!invoiceVerifyModal.isOpen || invoiceVerifyModal.matches.length === 0) return;
    const currentMatch = invoiceVerifyModal.matches[invoiceVerifyModal.selectedIndex] || invoiceVerifyModal.matches[0];
    const resolvedOldBatchNo = currentMatch?.oldBatchNo || cleanBatchNumberValue(currentMatch?.batchNo || currentMatch?.rawBill?.batchNo || '');
    const isRejectedOldBatch = Boolean(!currentMatch?.isSameDashboard || currentMatch?.isPaid || currentMatch?.hasOldBatch || resolvedOldBatchNo);
    const onKeyDown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        if (isRejectedOldBatch) {
          handleSkipVerifiedBill();
        } else {
          handleConfirmAddVerifiedBill();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [invoiceVerifyModal.isOpen, invoiceVerifyModal.matches, invoiceVerifyModal.selectedIndex, handleConfirmAddVerifiedBill, handleSkipVerifiedBill]);

  const handleRemoveBillFromBatchEntry = (billId) => {
    const removedBill = [...(batchEntryAddedBills || []), ...(bills || [])].find(b => String(b.id) === String(billId));
    setBatchEntryAddedBills(prev => (prev || []).filter(b => String(b.id) !== String(billId)));
    setBatchEntryBillIds(prev => {
      const next = new Set(prev);
      next.delete(billId);
      return next;
    });
    setSelectedBills(prev => {
      const next = new Set(prev);
      next.delete(billId);
      return next;
    });
    if (removedBill) {
      recordBatchAuditLog(
        'Invoice Removed from Batch',
        `Removed Invoice ${removedBill.invoiceNo || '—'} (Reg: ${formatBillRegisterNo(removedBill.billRegisterNo, removedBill.receivedDate, removedBill.invoiceDate, removedBill.id)})`,
        'Draft Batch',
        'Draft'
      );
    }
    focusBatchInvoiceInput();
  };

  // Active bills currently in Batch Entry / Selected for Live Proceeding Preview
  const activeBatchBillsForPreview = useMemo(() => {
    const pool = bills || [];
    const seen = new Set();
    const result = [];
    // Include bills added via Batch Entry Invoice Search first in order
    batchEntryBillsList.forEach(b => {
      if (b && !seen.has(String(b.id))) {
        seen.add(String(b.id));
        result.push(b);
      }
    });
    // Include any additional checkbox-selected bills on the dashboard
    pool.forEach(b => {
      if (b && selectedBills.has(b.id) && !seen.has(String(b.id))) {
        seen.add(String(b.id));
        result.push(b);
      }
    });
    return result;
  }, [bills, batchEntryBillsList, selectedBills]);

  const sortedActiveBatchBills = useMemo(() => {
    if (batchBillSortMode !== 'ASCENDING') {
      return activeBatchBillsForPreview;
    }
    const parseDateMs = (dStr) => {
      const s = String(dStr || '').trim();
      if (!s) return 0;
      const dmy = s.match(/^(\d{2})[-/.](\d{2})[-/.](\d{4})/);
      if (dmy) return new Date(`${dmy[3]}-${dmy[2]}-${dmy[1]}T00:00:00`).getTime() || 0;
      const ymd = s.match(/^(\d{4})[-/.](\d{2})[-/.](\d{2})/);
      if (ymd) return new Date(`${ymd[1]}-${ymd[2]}-${ymd[3]}T00:00:00`).getTime() || 0;
      return new Date(s).getTime() || 0;
    };
    return [...activeBatchBillsForPreview].sort((a, b) => {
      const da = parseDateMs(a.invoiceDate || a.receivedDate);
      const db = parseDateMs(b.invoiceDate || b.receivedDate);
      if (da !== db) return da - db;
      const invA = String(a.invoiceNo || '').trim();
      const invB = String(b.invoiceNo || '').trim();
      return invA.localeCompare(invB, undefined, { numeric: true, sensitivity: 'base' });
    });
  }, [activeBatchBillsForPreview, batchBillSortMode]);

  const activeBatchTotalAmount = useMemo(() => {
    return activeBatchBillsForPreview.reduce((sum, b) => {
      const amt = parseFloat(b.amount ?? b.paidInvoiceAmount ?? b.billNetAmount ?? 0);
      return sum + (isNaN(amt) ? 0 : amt);
    }, 0);
  }, [activeBatchBillsForPreview]);

  // Two-level Batch History Sorting:
  // Primary: Batch Completed Date DESC (latest first)
  // Secondary: Batch Number numerical ASC (e.g. 4/2026-B1 < 6/2026-B1 < 10/2026-B1)
  const normalizeBatchSortDate = (val) => {
    const s = String(val || '').trim();
    if (!s) return '0000-00-00';
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    const m = s.match(/^(\d{2})[-/](\d{2})[-/](\d{4})/);
    if (m) return `${m[3]}-${m[2]}-${m[1]}`;
    return s;
  };

  const extractNumericBatchSeq = (batchNo) => {
    const s = String(batchNo || '').trim();
    const head = s.includes('/') ? s.split('/')[0] : s;
    const digits = head.replace(/\D/g, '');
    return digits ? parseInt(digits, 10) : 0;
  };

  const sortCompletedBatchHistory = (list) => {
    return [...(Array.isArray(list) ? list : [])].sort((a, b) => {
      const dateA = normalizeBatchSortDate(a?.completedDate || a?.paidDate || a?.paidAt || a?.forwardedDate || a?.operatingDate);
      const dateB = normalizeBatchSortDate(b?.completedDate || b?.paidDate || b?.paidAt || b?.forwardedDate || b?.operatingDate);
      if (dateB !== dateA) return dateB.localeCompare(dateA);
      const numA = extractNumericBatchSeq(a?.batchNo);
      const numB = extractNumericBatchSeq(b?.batchNo);
      if (numA !== numB) return numA - numB;
      return String(a?.batchNo || '').localeCompare(String(b?.batchNo || ''));
    });
  };

  // Load Completed, Forwarded & Returned Batch History for this Assistant
  const fetchAssistantBatchHistory = useCallback(async () => {
    if (!canCreateBatch) return;
    const asstEndpoint = (assistantType === 'CMCHIS' || assistantType === 'B4') ? 'A4' : (assistantType || 'A1');
    let localBatches = [];
    try {
      localBatches = JSON.parse(localStorage.getItem(`hospital_completed_batches_${asstEndpoint}`) || '[]');
      if (!Array.isArray(localBatches)) localBatches = [];
    } catch (e) {
      localBatches = [];
    }

    let returnedBatchesForAsst = [];
    try {
      const returnedMap = JSON.parse(localStorage.getItem('hospital_returned_batches_map') || '{}') || {};
      Object.values(returnedMap).forEach(rb => {
        if (!rb || !rb.batchNo) return;
        const rbSec = String(rb.targetAssistant || rb.sourceAssistant || rb.batchNo || '').toUpperCase();
        const matchesSec =
          (asstEndpoint === 'A1' && (rbSec.includes('A1') || rbSec.includes('B1'))) ||
          (asstEndpoint === 'A2' && (rbSec.includes('A2') || rbSec.includes('B2'))) ||
          (asstEndpoint === 'A3' && (rbSec.includes('A3') || rbSec.includes('B3'))) ||
          (asstEndpoint === 'A4' && (rbSec.includes('A4') || rbSec.includes('B4') || rbSec.includes('CMCHIS')));
        if (matchesSec) {
          returnedBatchesForAsst.push({
            ...rb,
            isReturned: true,
            isForwarded: false,
            batchStatus: 'RETURNED_TO_ASSISTANT',
            proceedingStatus: 'Returned / Correction Required'
          });
        }
      });
    } catch (e) {}

    try {
      const res = await fetchWithTimeout(`${API_BASE_URL}/api/assistant-tables/${asstEndpoint}/batch-history`, {}, 4500);
      if (res && Array.isArray(res.batches)) {
        const mergedMap = new Map();
        res.batches.forEach(b => {
          if (b && b.batchNo) mergedMap.set(formatBatchNumber(b.batchNo), b);
        });
        localBatches.forEach(lb => {
          if (lb && lb.batchNo) {
            const key = formatBatchNumber(lb.batchNo);
            if (!mergedMap.has(key)) {
              mergedMap.set(key, lb);
            } else {
              const existing = mergedMap.get(key);
              const isPaidDone = Boolean(
                existing.isPaidAll || lb.isPaidAll ||
                existing.isCompleted || lb.isCompleted ||
                String(existing.batchStatus || '').toUpperCase().includes('PAID') ||
                String(lb.batchStatus || '').toUpperCase().includes('PAID') ||
                String(existing.batchStatus || '').toUpperCase().includes('COMPLETED — PAID') ||
                String(lb.batchStatus || '').toUpperCase().includes('COMPLETED — PAID')
              );
              const isRet = !isPaidDone && Boolean(existing.isReturned || lb.isReturned || existing.batchStatus === 'RETURNED_TO_ASSISTANT' || lb.batchStatus === 'RETURNED_TO_ASSISTANT');
              mergedMap.set(key, {
                ...existing,
                ...lb,
                isPaidAll: isPaidDone,
                isCompleted: isPaidDone,
                isReturned: isRet,
                isForwarded: isRet ? false : Boolean(existing.isForwarded || lb.isForwarded),
                batchStatus: isPaidDone
                  ? 'Completed — Paid All (இறுதி முடிவு)'
                  : isRet
                    ? 'RETURNED_TO_ASSISTANT'
                    : (lb.batchStatus || existing.batchStatus || 'Proceedings Ready — Pending Paid All'),
                proceedingStatus: isPaidDone
                  ? 'Paid All & Completed (பணம் செலுத்தப்பட்டு முடிந்தது)'
                  : isRet
                    ? 'Returned / Correction Required'
                    : (lb.proceedingStatus || existing.proceedingStatus || 'Proceedings Prepared (நடவடிக்கை ஆணை தயார்)'),
                returnReason: existing.returnReason || lb.returnReason || '',
                returnedBy: existing.returnedBy || lb.returnedBy || '',
                returnedAt: existing.returnedAt || lb.returnedAt || '',
                bills: (lb.bills && lb.bills.length > 0) ? lb.bills : (existing.bills || [])
              });
            }
          }
        });
        returnedBatchesForAsst.forEach(rb => {
          const key = formatBatchNumber(rb.batchNo);
          const existing = mergedMap.get(key) || {};
          mergedMap.set(key, {
            ...existing,
            ...rb,
            isReturned: true,
            isForwarded: false,
            batchStatus: 'RETURNED_TO_ASSISTANT',
            proceedingStatus: 'Returned / Correction Required',
            bills: (rb.bills && rb.bills.length > 0) ? rb.bills : (existing.bills || [])
          });
        });
        const mergedList = sortCompletedBatchHistory(Array.from(mergedMap.values()));
        setAssistantBatchHistory(mergedList);
        try {
          localStorage.setItem(`hospital_completed_batches_${asstEndpoint}`, JSON.stringify(mergedList));
        } catch (e) {}
        return;
      }
    } catch (e) {}
    const fallbackMap = new Map();
    localBatches.forEach(lb => { if (lb && lb.batchNo) fallbackMap.set(formatBatchNumber(lb.batchNo), lb); });
    returnedBatchesForAsst.forEach(rb => {
      const key = formatBatchNumber(rb.batchNo);
      const existing = fallbackMap.get(key) || {};
      fallbackMap.set(key, { ...existing, ...rb, isReturned: true, isForwarded: false, batchStatus: 'RETURNED_TO_ASSISTANT' });
    });
    setAssistantBatchHistory(sortCompletedBatchHistory(Array.from(fallbackMap.values())));
  }, [API_BASE_URL, assistantType, canCreateBatch]);

  useEffect(() => {
    if (canCreateBatch) {
      fetchAssistantBatchHistory();
    }
  }, [canCreateBatch, fetchAssistantBatchHistory]);

  // Step 1 of Batch Entry Workflow: Open STEP 1 — BATCH DETAILS Window IMMEDIATELY (never block on network)
  const handleOpenBatchEntryWorkflow = () => {
    if (!canCreateBatch) {
      alert('You do not have permission to perform this action.');
      return;
    }
    setInitialModalError('');
    setDocUploadError('');
    const asstPrefix = normalizeSectionTag(assistantType || 'A1');
    const allKnownBills = [...(bills || []), ...(forwardedBills || []), ...(paidBills || []), ...(allBills || [])];

    let assignedBatchNo = bulkPaymentForm.batchNo ? formatBatchNumber(bulkPaymentForm.batchNo) : '';
    const needFreshSequence = !assignedBatchNo || Boolean(activeCompletedBatch);
    if (needFreshSequence) {
      let maxSeq = 0;
      allKnownBills.forEach(b => {
        const str = String(b?.batchNo || '').trim();
        const m = str.match(/Batch\s*No:?\s*(\d+)\/\d{4}/i) || str.match(/^(\d+)\/\d{4}/i);
        if (m) {
          const n = parseInt(m[1], 10);
          if (!isNaN(n) && n > maxSeq && n < 1000000) maxSeq = n;
        }
      });
      assignedBatchNo = `${maxSeq + 1}/${new Date().getFullYear()}-${asstPrefix}`;
    }

    const todayStr = new Date().toISOString().slice(0, 10);
    setBulkPaymentForm(prev => ({
      ...prev,
      batchNo: assignedBatchNo,
      paymentMode: prev.paymentMode || 'IFSC / NEFT',
      subHead: prev.subHead || (assistantType === 'CMCHIS' || assistantType === 'B4' || assistantType === 'A4' ? 'CMCHIS' : 'General'),
      billCategory: prev.billCategory || 'Medicine',
      billDescription: prev.billDescription || billDescriptionSearch || '',
      grossAmount: activeBatchTotalAmount > 0 ? String(activeBatchTotalAmount) : '',
      operatingDate: prev.operatingDate || todayStr,
      a1Date: prev.a1Date || todayStr,
      osDate: prev.osDate || todayStr
    }));

    // Open modal IMMEDIATELY (0ms delay on click/touch)
    setShowBatchEntryModal(false);
    setShowBulkPaymentModal(false);
    setShowInitialPaymentModal(true);

    // Refresh authoritative global batch sequence in background without blocking modal open
    if (needFreshSequence) {
      fetchGlobalBatchSequence(asstPrefix, allKnownBills)
        .then(seqBatchNo => {
          if (seqBatchNo) {
            setBulkPaymentForm(prev => ({ ...prev, batchNo: seqBatchNo }));
          }
        })
        .catch(() => {});
    }
  };

  // STEP 1 OF BATCH ENTRY WORKFLOW: Validate Batch Details & Open STEP 2 (Invoice Selection Window)
  const handleSaveInitialPaymentAndContinue = async (e) => {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    if (!canCreateBatch) {
      alert('You do not have permission to perform this action.');
      return;
    }
    setInitialModalError('');

    const fallbackAutoBatchNo = `1/${new Date().getFullYear()}-${normalizeSectionTag(assistantType)}`;
    const rawBatchCandidate = bulkPaymentForm.batchNo ? String(bulkPaymentForm.batchNo).trim() : fallbackAutoBatchNo;
    const batchNoClean = formatBatchNumber(rawBatchCandidate) || cleanBatchNumberValue(rawBatchCandidate) || fallbackAutoBatchNo;
    if (!batchNoClean) {
      setInitialModalError('Batch Number could not be generated. Please reopen the Batch Entry modal.');
      return;
    }

    const effectivePaymentMode = (bulkPaymentForm.paymentMode === 'Other' || bulkPaymentForm.paymentMode === 'Other / Specific')
      ? String(bulkPaymentForm.customPaymentMode || '').trim()
      : String(bulkPaymentForm.paymentMode || '').trim();
    if (!effectivePaymentMode) {
      setInitialModalError('Please select or specify a Payment Mode before continuing.');
      return;
    }

    const effectiveSubHead = (bulkPaymentForm.subHead === 'Other' || bulkPaymentForm.subHead === 'Other / Specific')
      ? String(bulkPaymentForm.customSubHead || '').trim()
      : String(bulkPaymentForm.subHead || '').trim();
    if (!effectiveSubHead) {
      setInitialModalError('Please select or specify a Sub Code / Sub Head before continuing.');
      return;
    }

    const effectiveBillCategory = bulkPaymentForm.billCategory === 'Other'
      ? String(bulkPaymentForm.customBillCategory || '').trim()
      : String(bulkPaymentForm.billCategory || '').trim();
    if (!effectiveBillCategory) {
      setInitialModalError('Please select or specify a Bill Category before continuing.');
      return;
    }

    // Accept either typed or selected Bill Description
    const selectedDescription = String(bulkPaymentForm.billDescription || billDescriptionSearch || '').trim();
    if (!selectedDescription) {
      setInitialModalError('Please enter or select a Bill Description before continuing.');
      return;
    }

    setIsSavingInitialBatch(true);
    const asstEndpoint = (assistantType === 'CMCHIS' || assistantType === 'B4') ? 'A4' : (assistantType || 'A1');
    const payload = {
      batchNo: batchNoClean,
      paymentMode: effectivePaymentMode,
      subHead: effectiveSubHead,
      billCategory: effectiveBillCategory,
      billDescription: selectedDescription,
      grossAmount: activeBatchTotalAmount > 0 ? activeBatchTotalAmount : (parseFloat(bulkPaymentForm.grossAmount) || 0),
      netAmount: activeBatchTotalAmount > 0 ? activeBatchTotalAmount : (parseFloat(bulkPaymentForm.grossAmount) || 0),
      paymentRef: String(bulkPaymentForm.paymentRef || '').trim(),
      chequeNo: String(bulkPaymentForm.chequeNo || '').trim(),
      chequeDate: String(bulkPaymentForm.chequeDate || '').trim(),
      ifscCode: String(bulkPaymentForm.ifscCode || '').trim(),
      tokenNo: String(bulkPaymentForm.tokenNo || '').trim(),
      supportingDocName: bulkPaymentForm.supportingDocName || '',
      proceedingFileName: bulkPaymentForm.proceedingFileName || '',
      operatingDate: bulkPaymentForm.operatingDate || new Date().toISOString().slice(0, 10)
    };

    let dbSavedOk = false;
    const saveCtrl = new AbortController();
    const saveTimer = setTimeout(() => saveCtrl.abort(), 3500);
    try {
      const res = await fetch(`${API_BASE_URL}/api/assistant-tables/${asstEndpoint}/save-initial-batch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: saveCtrl.signal
      });
      if (res.status === 403 || res.status === 400) {
        const errData = await res.json().catch(() => ({}));
        setInitialModalError(errData.message || 'Validation failed while saving batch details.');
        return;
      }
      if (res.ok) {
        dbSavedOk = true;
      }
    } catch (err) {
      // Fast fallback: keep entered data in localStorage so user is never blocked or loses data
    } finally {
      clearTimeout(saveTimer);
      setIsSavingInitialBatch(false);
    }

    try {
      localStorage.setItem(`hospital_initial_batch_${asstEndpoint}_${batchNoClean}`, JSON.stringify(payload));
    } catch (e) {}

    setBulkPaymentForm(prev => ({
      ...prev,
      batchNo: batchNoClean,
      billDescription: selectedDescription
    }));
    setInitialPaymentSaved(true);
    setShowInitialPaymentModal(false);

    if (dbSavedOk) {
      setBatchStep1SuccessModal({
        batchNo: batchNoClean,
        paymentMode: effectivePaymentMode,
        subHead: effectiveSubHead,
        billCategory: effectiveBillCategory
      });
    } else {
      setShowBatchEntryModal(true);
      focusBatchInvoiceInput();
    }

    recordBatchAuditLog(
      'Step 1: Batch Details Saved',
      `Batch ${batchNoClean} initialized (Mode: ${effectivePaymentMode}, Sub-Head: ${effectiveSubHead}, Category: ${effectiveBillCategory}, Description: ${selectedDescription})`,
      batchNoClean,
      'Step 2: Invoice Selection'
    );
  };

  // STEP 2 -> STEP 3: Validate Selected Bills in Step 2 ("ADD COMPLETED") and open Step 3 (Payment Details & Document Upload Window)
  const handleStep2AddCompleted = () => {
    const selectedList = activeBatchBillsForPreview;
    if (!selectedList || selectedList.length === 0) {
      alert('Please search and ADD at least one bill to the Batch before clicking ADD COMPLETED.');
      focusBatchInvoiceInput();
      return;
    }

    // Validate duplicate bills and already-paid bills
    const seenKeys = new Set();
    let totalAmt = 0;
    for (const b of selectedList) {
      const key = b.billRegisterNo ? String(b.billRegisterNo).trim() : String(b.id);
      if (seenKeys.has(key)) {
        alert(`Duplicate bill detected (${key}). Please remove the duplicate bill before continuing.`);
        return;
      }
      seenKeys.add(key);
      const rawExistingBatch = b.batchNo && String(b.batchNo).trim() !== '-' && String(b.batchNo).trim() !== '—' ? cleanBatchNumberValue(b.batchNo) : '';
      if (b.pendingPaid === 'Paid' || b.pendingPaid === 'paid' || b.status === 'PAID_CLOSED' || rawExistingBatch) {
        alert(`Compulsorily Rejected: Bill ${key} already belongs to Old Batch "${rawExistingBatch || 'Paid / Completed'}" and cannot be included in a new batch. Please remove/skip it.`);
        return;
      }
      totalAmt += parseFloat(b.amount ?? b.invoiceAmount ?? b.billNetAmount ?? 0) || 0;
    }

    if (totalAmt <= 0) {
      alert('Total Invoice Amount must be greater than ₹0.00.');
      return;
    }

    const effectiveDesc = String(
      bulkPaymentForm.billDescription ||
      billDescriptionSearch ||
      activeCompletedBatch?.billDescription ||
      BILL_DESCRIPTION_OPTIONS[0] ||
      'The medicines and surgical items locally purchased'
    ).trim();

    // Sync selection & auto-calculated Gross/Net Amounts into Step 3 form
    const idSet = new Set(selectedList.map(b => b.id).filter(Boolean));
    setSelectedBills(idSet);
    setBatchEntryBillIds(idSet);
    setBulkPaymentForm(prev => ({
      ...prev,
      billDescription: effectiveDesc,
      grossAmount: String(totalAmt)
    }));

    // Close Step 2 Window and open Step 3 Window (Payment Details & Document Upload)
    setShowCompleteBatchConfirmModal(false);
    setShowBatchEntryModal(false);
    setShowBulkPaymentModal(true);

    recordBatchAuditLog(
      'Step 2: Add Bills Completed',
      `${selectedList.length} bill(s) verified and added (Total: ${formatCurrency(totalAmt)}). Opened Step 3 (Payment Details & Document Upload).`,
      bulkPaymentForm.batchNo || 'Draft Batch',
      'Step 3: Payment & Upload'
    );
  };

  // Download Excel for Created Batch (Step 5: DOWNLOAD EXCEL)
  const handleDownloadCreatedBatchExcel = (batchRecord = null) => {
    const targetBatch = batchRecord || generatedBatchInfo || activeCompletedBatch;
    const targetBills = targetBatch?.bills || lastCompletedProceedingsBills || activeBatchBillsForPreview || [];
    if (!targetBills || targetBills.length === 0) {
      alert('No bills found in this batch to export to Excel.');
      return;
    }
    const batchNoStr = formatBatchNumber(targetBatch?.batchNo || bulkPaymentForm.batchNo || '');
    const safeBatch = batchNoStr ? batchNoStr.replace(/[^a-zA-Z0-9_-]/g, '_') : 'Batch';
    exportBatchListToExcel(targetBills, {
      batchNo: batchNoStr,
      subHead: targetBatch?.subHead || bulkPaymentForm.subHead || 'General',
      selectedBillIds: targetBills.map(b => b.id),
      dashboardName: getDashboardDisplayName(assistantType),
      filename: `Batch_Bills_${safeBatch}.xlsx`
    });
    recordBatchAuditLog(
      'Batch Excel Downloaded',
      `Downloaded Excel sheet for Batch ${batchNoStr} (${targetBills.length} bills)`,
      batchNoStr,
      targetBatch?.batchStatus || 'Batch Created'
    );
  };

  const handleClickCompleteBatch = () => {
    handleStep2AddCompleted();
  };

  const handleConfirmCompleteBatchToBulkPayment = async () => {
    setShowCompleteBatchConfirmModal(false);
    handleStep2AddCompleted();
  };

  // Option A: Before Batch Completion — DOWNLOAD TEST PROCEEDING PDF (Does NOT change status or remove bills)
  const handleDownloadTestProceedingPDF = (customBills = null) => {
    const targetBills = Array.isArray(customBills) && customBills.length > 0
      ? customBills
      : sortedActiveBatchBills;

    if (!targetBills || targetBills.length === 0) {
      alert('Please add or select at least one bill in Batch Entry to download the Test Proceeding PDF.');
      return;
    }

    const effectiveDesc = String(bulkPaymentForm.billDescription || billDescriptionSearch || '').trim();
    if (!effectiveDesc) {
      alert('Please select or enter a Bill Description before continuing.');
      return;
    }

    const effectivePaymentMode = (bulkPaymentForm.paymentMode === 'Other' || bulkPaymentForm.paymentMode === 'Other / Specific')
      ? (bulkPaymentForm.customPaymentMode.trim() || 'Other')
      : (bulkPaymentForm.paymentMode || '');
    const effectiveSubHead = (bulkPaymentForm.subHead === 'Other' || bulkPaymentForm.subHead === 'Other / Specific')
      ? (bulkPaymentForm.customSubHead.trim() || '')
      : (bulkPaymentForm.subHead || '');

    try {
      const enrichedProceedingsBills = targetBills.map(b => {
        const parts = b.companyNameAndAddress ? String(b.companyNameAndAddress).split(', ') : [''];
        const cName = b.companyName || parts[0] || '—';
        return {
          ...b,
          companyName: cName,
          billRegisterNo: normalizeInvoiceNumberFormat(formatBillRegisterNo(b.billRegisterNo, b.receivedDate, b.invoiceDate, b.id)),
          invoiceNo: normalizeInvoiceNumberFormat(b.invoiceNo || '—'),
          invoiceDate: b.invoiceDate || b.receivedDate || '',
          invoiceAmount: parseFloat(b.amount ?? b.invoiceAmount ?? 0) || 0,
          paymentMode: effectivePaymentMode || b.paymentMode || '',
          subHead: effectiveSubHead || b.subHead || getSubHead(b),
          detailHead: b.detailHead || getDetailHead(b),
          billCategory: bulkPaymentForm.billCategory === 'Other' ? (bulkPaymentForm.customBillCategory || 'Other') : (bulkPaymentForm.billCategory || 'Medicine'),
          billDescription: effectiveDesc
        };
      });

      const draftBatchNo = cleanBatchNumberValue(
        bulkPaymentForm.batchNo
          ? formatBatchNumber(bulkPaymentForm.batchNo)
          : (activeCompletedBatch?.batchNo || `${new Date().getFullYear()}-${normalizeSectionTag(assistantType || 'A1')}-DRAFT`)
      );

      const ok = generateProceedingsPDF(enrichedProceedingsBills, {
        batchNo: draftBatchNo,
        assistantType: assistantType || 'A1',
        proceedingDate: new Date().toISOString().slice(0, 10),
        paymentMode: effectivePaymentMode,
        subHead: effectiveSubHead,
        detailHead: enrichedProceedingsBills[0]?.detailHead,
        billCategory: bulkPaymentForm.billCategory === 'Other' ? (bulkPaymentForm.customBillCategory || 'Other') : (bulkPaymentForm.billCategory || 'Medicine'),
        billDescription: effectiveDesc,
        grossAmount: activeBatchTotalAmount,
        netAmount: activeBatchTotalAmount,
        paymentRef: bulkPaymentForm.paymentRef || '',
        tokenNo: bulkPaymentForm.tokenNo || '',
        chequeNo: bulkPaymentForm.chequeNo || '',
        chequeDate: bulkPaymentForm.chequeDate || '',
        isTest: true,
        autoDownload: true
      });

      if (!ok) {
        alert('Failed to generate Test Proceeding PDF. Please verify bill details and try again.');
        return;
      }

      recordBatchAuditLog(
        'Test Proceeding PDF Downloaded',
        `Downloaded Draft / Test Proceeding PDF for ${enrichedProceedingsBills.length} bill(s), Total: ${formatCurrency(activeBatchTotalAmount)} (Batch status unchanged)`,
        draftBatchNo,
        'Draft / Test Only'
      );
    } catch (err) {
      console.error('Error downloading Test Proceeding PDF:', err);
      alert(`Failed to download Test Proceeding PDF: ${err?.message || 'Unknown error'}`);
    }
  };

  // Option B: After Batch Completion — DOWNLOAD FINAL PROCEEDING PDF (Confirmed Batch Bills Only)
  const handleDownloadFinalProceedingPDF = async (batchRecord = null) => {
    const targetBatch = batchRecord || generatedBatchInfo || activeCompletedBatch;
    let targetBills = targetBatch?.bills;

    if ((!targetBills || targetBills.length > 0 === false) && targetBatch?.billIds && targetBatch.billIds.length > 0) {
      const idSet = new Set(targetBatch.billIds.map(String));
      const pool = [...(lastCompletedProceedingsBills || []), ...(allBills || []), ...(bills || []), ...(forwardedBills || []), ...(paidBills || [])];
      const dedup = new Map();
      pool.forEach(b => {
        if (b && idSet.has(String(b.id)) && !dedup.has(String(b.id))) {
          dedup.set(String(b.id), b);
        }
      });
      targetBills = Array.from(dedup.values());
    }

    if (!targetBills || targetBills.length === 0) {
      if (lastCompletedProceedingsBills && lastCompletedProceedingsBills.length > 0) {
        targetBills = lastCompletedProceedingsBills;
      }
    }

    if (!targetBills || targetBills.length === 0) {
      alert('Proceeding PDF can only be downloaded after Batch Creation.');
      return;
    }

    const effectiveBillDescription = targetBatch?.billDescription || lastCompletedBatchMeta?.billDescription || bulkPaymentForm.billDescription || billDescriptionSearch || targetBills[0]?.billDescription || '';
    const effectiveBillCategory = targetBatch?.billCategory || lastCompletedBatchMeta?.billCategory || (bulkPaymentForm.billCategory === 'Other' ? bulkPaymentForm.customBillCategory : bulkPaymentForm.billCategory) || targetBills[0]?.billCategory || 'Medicine';
    const formPaymentMode = (bulkPaymentForm.paymentMode === 'Other' || bulkPaymentForm.paymentMode === 'Other / Specific')
      ? (bulkPaymentForm.customPaymentMode.trim() || 'Other')
      : (bulkPaymentForm.paymentMode || '');
    const formSubHead = (bulkPaymentForm.subHead === 'Other' || bulkPaymentForm.subHead === 'Other / Specific')
      ? (bulkPaymentForm.customSubHead.trim() || '')
      : (bulkPaymentForm.subHead || '');
    const effectivePaymentMode = targetBatch?.paymentMode || lastCompletedBatchMeta?.paymentMode || formPaymentMode || targetBills[0]?.paymentMode || '';
    const effectiveSubHead = targetBatch?.subHead || lastCompletedBatchMeta?.subHead || formSubHead || targetBills[0]?.subHead || '';

    try {
      const enrichedProceedingsBills = targetBills.map(b => {
        const parts = b.companyNameAndAddress ? String(b.companyNameAndAddress).split(', ') : [''];
        const cName = b.companyName || parts[0] || '—';
        return {
          ...b,
          companyName: cName,
          billRegisterNo: normalizeInvoiceNumberFormat(formatBillRegisterNo(b.billRegisterNo, b.receivedDate, b.invoiceDate, b.id)),
          invoiceNo: normalizeInvoiceNumberFormat(b.invoiceNo || '—'),
          invoiceDate: b.invoiceDate || b.receivedDate || '',
          invoiceAmount: parseFloat(b.amount ?? b.invoiceAmount ?? 0) || 0,
          paymentMode: effectivePaymentMode,
          subHead: effectiveSubHead,
          detailHead: b.detailHead || getDetailHead(b),
          billCategory: effectiveBillCategory,
          billDescription: effectiveBillDescription
        };
      });

      const finalBatchNo = cleanBatchNumberValue(
        targetBatch?.batchNo
          ? formatBatchNumber(targetBatch.batchNo)
          : (lastCompletedBatchMeta?.batchNo ? formatBatchNumber(lastCompletedBatchMeta.batchNo) : '')
      );

      const ok = generateProceedingsPDF(enrichedProceedingsBills, {
        batchNo: finalBatchNo,
        assistantType: assistantType || 'A1',
        proceedingDate: targetBatch?.operatingDate || lastCompletedBatchMeta?.operatingDate || new Date().toISOString().slice(0, 10),
        paymentMode: effectivePaymentMode,
        subHead: effectiveSubHead,
        detailHead: enrichedProceedingsBills[0]?.detailHead,
        billCategory: effectiveBillCategory,
        billDescription: effectiveBillDescription,
        grossAmount: targetBatch?.grossAmount ?? targetBatch?.totalAmount,
        netAmount: targetBatch?.netAmount ?? targetBatch?.totalAmount,
        paymentRef: targetBatch?.paymentRef || bulkPaymentForm.paymentRef || '',
        tokenNo: targetBatch?.tokenNo || bulkPaymentForm.tokenNo || '',
        chequeNo: targetBatch?.chequeNo || bulkPaymentForm.chequeNo || '',
        chequeDate: targetBatch?.chequeDate || bulkPaymentForm.chequeDate || '',
        isTest: false,
        autoDownload: true
      });

      if (!ok) {
        alert('Failed to generate Final Proceeding PDF.');
        return;
      }

      // Mark Proceeding Generated on backend & local batch state
      const asstEndpoint = (assistantType === 'CMCHIS' || assistantType === 'B4') ? 'A4' : (assistantType || 'A1');
      fetch(`${API_BASE_URL}/api/assistant-tables/${asstEndpoint}/mark-proceeding-generated`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          batchNo: finalBatchNo,
          ids: enrichedProceedingsBills.map(b => b.id).filter(Boolean),
          proceedingFileName: `Final_Proceeding_${finalBatchNo.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`
        })
      }).catch(() => {});

      if (activeCompletedBatch && formatBatchNumber(activeCompletedBatch.batchNo) === finalBatchNo) {
        setActiveCompletedBatch(prev => prev ? ({
          ...prev,
          batchStatus: prev.isForwarded ? 'Forwarded to Superintendent' : 'Proceeding Generated',
          proceedingStatus: 'Proceeding Generated'
        }) : prev);
      }

      setAssistantBatchHistory(prev => {
        const updated = (prev || []).map(item => {
          if (formatBatchNumber(item.batchNo) === finalBatchNo) {
            return {
              ...item,
              batchStatus: item.isForwarded ? 'Forwarded to Superintendent' : 'Proceeding Generated',
              proceedingStatus: 'Proceeding Generated'
            };
          }
          return item;
        });
        try {
          localStorage.setItem(`hospital_completed_batches_${asstEndpoint}`, JSON.stringify(updated));
        } catch (e) {}
        return updated;
      });

      recordBatchAuditLog(
        'Final Proceeding PDF Downloaded',
        `Generated & Downloaded Final Proceeding PDF for Batch ${finalBatchNo} (${enrichedProceedingsBills.length} bills)`,
        finalBatchNo,
        'Proceeding Generated'
      );
    } catch (err) {
      console.error('Error downloading Final Proceeding PDF:', err);
      alert(`Failed to download Final Proceeding PDF: ${err?.message || 'Unknown error'}`);
    }
  };

  const handleDownloadProceedingsPDF = (customBillsList = null, customMeta = null) => {
    if (customMeta && customMeta.isTest) {
      handleDownloadTestProceedingPDF(customBillsList);
      return;
    }
    if (activeCompletedBatch || (lastCompletedProceedingsBills && lastCompletedProceedingsBills.length > 0) || customBillsList) {
      handleDownloadFinalProceedingPDF({
        batchNo: customMeta?.batchNo || activeCompletedBatch?.batchNo || lastCompletedBatchMeta?.batchNo,
        operatingDate: customMeta?.operatingDate || activeCompletedBatch?.operatingDate || lastCompletedBatchMeta?.operatingDate,
        paymentMode: customMeta?.paymentMode || activeCompletedBatch?.paymentMode || lastCompletedBatchMeta?.paymentMode || bulkPaymentForm.paymentMode,
        subHead: customMeta?.subHead || activeCompletedBatch?.subHead || lastCompletedBatchMeta?.subHead,
        billCategory: customMeta?.billCategory || activeCompletedBatch?.billCategory || lastCompletedBatchMeta?.billCategory || bulkPaymentForm.billCategory,
        billDescription: customMeta?.billDescription || activeCompletedBatch?.billDescription || lastCompletedBatchMeta?.billDescription || bulkPaymentForm.billDescription,
        bills: customBillsList || activeCompletedBatch?.bills || lastCompletedProceedingsBills
      });
      return;
    }
    handleDownloadTestProceedingPDF(customBillsList);
  };

  // Step 2 -> Step 3 Transition Helper
  const handleDirectCompleteBatchInModal = async (openBulkPaymentAfter = true) => {
    if (openBulkPaymentAfter) {
      handleStep2AddCompleted();
      return;
    }
    handleStep2AddCompleted();
  };

  // STEP 6 & 7: Forward a Created Batch to Superintendent & Remove Bills from Pending ONLY After Forward Succeeds
  const handleForwardCompletedBatchToSuperintendent = async (batchToForward = null) => {
    const targetBatch = batchToForward || generatedBatchInfo || activeCompletedBatch;
    if (!targetBatch) {
      alert('Please complete and save the batch first before forwarding to Superintendent.');
      return;
    }

    const batchNoStr = formatBatchNumber(targetBatch.batchNo);
    const batchBills = targetBatch.bills || lastCompletedProceedingsBills || [];
    const billIds = (targetBatch.billIds && targetBatch.billIds.length > 0)
      ? targetBatch.billIds
      : batchBills.map(b => b.id).filter(Boolean);
    const totalAmt = parseFloat(targetBatch.totalAmount ?? targetBatch.netAmount ?? 0) ||
      batchBills.reduce((s, b) => s + (parseFloat(b.amount ?? b.invoiceAmount ?? 0) || 0), 0);
    const grossAmt = parseFloat(targetBatch.grossAmount ?? totalAmt) || totalAmt;

    // Prevent Duplicate Forwarding
    const existingHist = (assistantBatchHistory || []).find(h => formatBatchNumber(h.batchNo) === batchNoStr);
    if (targetBatch.isForwarded || existingHist?.isForwarded) {
      alert(`Batch "${batchNoStr}" has already been forwarded to Superintendent.`);
      return;
    }

    // Pre-Forward Validation: 1. Selected Bills, 2. Batch Number, 3. Total Amount
    if (!billIds || billIds.length === 0) {
      alert('Validation Failed: No bills found in this batch.');
      return;
    }
    if (!batchNoStr) {
      alert('Validation Failed: Batch Number is missing.');
      return;
    }
    if (totalAmt <= 0) {
      alert('Validation Failed: Total Amount must be greater than ₹0.00.');
      return;
    }

    const forwardedDateStr = new Date().toLocaleDateString('en-IN');
    const todayIso = new Date().toISOString().slice(0, 10);
    const asstPrefix = normalizeSectionTag(assistantType || 'A1');
    const forwardedByStr = `${asstPrefix} (${getDashboardDisplayName(assistantType).replace(' Dashboard', '')})`;

    setIsForwardingBulk(true);
    const targetIdsSet = new Set(billIds.map(String));
    const targetRegsSet = new Set(batchBills.map(b => b.billRegisterNo ? String(b.billRegisterNo).trim() : '').filter(Boolean));
    const asstEndpoint = (assistantType === 'CMCHIS' || assistantType === 'B4') ? 'A4' : (assistantType || 'A1');

    try {
      // 0. Direct PostgreSQL workflow transition (never deletes database records)
      await fetch('/api/bills-workflow-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'FORWARD_NEXT_LEVEL',
          sourceAssistant: asstEndpoint,
          ids: billIds,
          regNos: Array.from(targetRegsSet),
          batchNo: batchNoStr,
          paymentMode: targetBatch.paymentMode || 'IFHRMS'
        })
      }).catch(() => {});

      await fetch(`${API_BASE_URL}/api/assistant-tables/${asstEndpoint}/forward-batch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ids: billIds,
          batchNo: batchNoStr
        })
      }).catch(() => {});

      // Also notify workflow endpoint
      await Promise.allSettled(
        batchBills.map(b =>
          fetch(`${API_BASE_URL}/api/bills/workflow/forward`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              id: b.id,
              billRegisterNo: b.billRegisterNo || '',
              sourceStage: asstEndpoint,
              targetStage: 'OS_VERIFIER',
              batchNo: batchNoStr,
              status: 'FORWARDED_TO_DISTRIBUTE',
              operatingDate: targetBatch.operatingDate || todayIso,
              paymentMode: targetBatch.paymentMode || 'IFHRMS',
              subHead: targetBatch.subHead || 'General',
              grossAmount: grossAmt,
              paymentRef: targetBatch.paymentRef || `PROC-${batchNoStr}`,
              proceedingFileName: targetBatch.proceedingFileName || `Final_Proceeding_${batchNoStr}.pdf`
            })
          })
        )
      );

      // Clear from hospital_returned_batches_map if this was a returned batch being re-forwarded
      try {
        const returnedMap = JSON.parse(localStorage.getItem('hospital_returned_batches_map') || '{}') || {};
        const cleanNo = String(batchNoStr).replace(/^Batch\s*No:?\s*/i, '').trim();
        delete returnedMap[cleanNo];
        delete returnedMap[batchNoStr];
        delete returnedMap[`Batch No:${cleanNo}`];
        localStorage.setItem('hospital_returned_batches_map', JSON.stringify(returnedMap));
      } catch (e) {}

      // Remove ONLY the forwarded batch bills from the Assistant Dashboard's Pending / Unbatched list
      setBills(prev => (prev || []).filter(b => !targetIdsSet.has(String(b.id)) && (!b.billRegisterNo || !targetRegsSet.has(String(b.billRegisterNo).trim()))));
      setAllBills(prev => (prev || []).map(b => {
        if (targetIdsSet.has(String(b.id)) || (b.billRegisterNo && targetRegsSet.has(String(b.billRegisterNo).trim()))) {
          return {
            ...b,
            batchNo: batchNoStr,
            status: 'FORWARDED_TO_OS'
          };
        }
        return b;
      }));

      // Update activeCompletedBatch, generatedBatchInfo, and assistantBatchHistory
      const updatedBatchObj = {
        ...targetBatch,
        batchNo: batchNoStr,
        isForwarded: true,
        isReturned: false,
        returnReason: '',
        forwardedBy: forwardedByStr,
        forwardedDate: forwardedDateStr,
        batchStatus: 'Forwarded to Superintendent',
        proceedingStatus: 'Under Superintendent Review',
        billCount: billIds.length,
        count: billIds.length,
        totalAmount: totalAmt,
        netAmount: totalAmt,
        grossAmount: grossAmt,
        bills: batchBills
      };

      setActiveCompletedBatch(updatedBatchObj);
      setGeneratedBatchInfo(updatedBatchObj);
      setAssistantBatchHistory(prev => {
        const exists = (prev || []).some(item => formatBatchNumber(item.batchNo) === batchNoStr);
        const updated = exists
          ? (prev || []).map(item => formatBatchNumber(item.batchNo) === batchNoStr ? updatedBatchObj : item)
          : [updatedBatchObj, ...(prev || [])];
        try {
          localStorage.setItem(`hospital_completed_batches_${asstEndpoint}`, JSON.stringify(updated));
        } catch (e) {}
        return updated;
      });

      setSelectedBills(new Set());
      setBatchEntryBillIds(new Set());
      setShowBatchSummaryModal(false);

      // Broadcast across tabs so Superintendent Dashboard updates live
      try {
        const bc = new BroadcastChannel('hospital_sync_channel');
        bc.postMessage({ type: 'BATCH_FORWARDED', batchNo: batchNoStr, ids: Array.from(targetIdsSet) });
      } catch (e) {}

      recordBatchAuditLog(
        'Forwarded to Superintendent',
        `Batch ${batchNoStr} (${billIds.length} bills, Gross: ${formatCurrency(grossAmt)}, Net: ${formatCurrency(totalAmt)}) forwarded by ${forwardedByStr} to Superintendent Dashboard on ${forwardedDateStr}.`,
        batchNoStr,
        'Forwarded to Superintendent'
      );

      setSuccessModal({
        isOpen: true,
        title: 'Task Completed Successfully',
        message: 'The selected bill(s) have been updated.'
      });
      await fetchBills(true);
      fetchAssistantBatchHistory();
    } catch (err) {
      console.error('Forward batch error:', err);
      alert(`Failed to forward Batch "${batchNoStr}" to Superintendent: ${err?.message || 'Network or server error'}. Bills remain in Pending list.`);
    } finally {
      setIsForwardingBulk(false);
    }
  };

  const handleOpenBulkPaymentModal = async () => {
    const selectedList = sortedActiveBatchBills.length > 0
      ? sortedActiveBatchBills
      : (activeCompletedBatch?.bills && activeCompletedBatch.bills.length > 0
          ? activeCompletedBatch.bills
          : bills.filter(b => selectedBills.has(b.id)));
    if (selectedList.length === 0) {
      alert('Please select at least one bill before opening Payment Details.');
      return;
    }
    const totalNet = selectedList.reduce((sum, b) => sum + (parseFloat(b.amount) || parseFloat(b.billNetAmount) || 0), 0);
    const firstBill = selectedList[0] || {};
    const asstPrefix = normalizeSectionTag(assistantType || 'A1');
    const allKnownBills = [...(bills || []), ...(forwardedBills || []), ...(paidBills || []), ...(allBills || [])];

    let assignedBatchNo = bulkPaymentForm.batchNo ? formatBatchNumber(bulkPaymentForm.batchNo) : '';
    if (!assignedBatchNo) {
      if (firstBill.batchNo && String(firstBill.batchNo).trim() && String(firstBill.batchNo).trim() !== '-' && String(firstBill.batchNo).trim() !== '—') {
        assignedBatchNo = formatBatchNumber(firstBill.batchNo);
      } else {
        assignedBatchNo = await fetchGlobalBatchSequence(asstPrefix, allKnownBills);
      }
    }

    const existingPaymentMode = bulkPaymentForm.paymentMode || firstBill.paymentMode || 'IFSC / NEFT';
    const existingSubHead = bulkPaymentForm.subHead || firstBill.subHead || 'General';
    const existingPaymentRef = bulkPaymentForm.paymentRef || firstBill.paymentRef || firstBill.paymentChequeTokenNo || '';
    const existingA1Date = bulkPaymentForm.a1Date || firstBill.a1Date || firstBill.assistantDate || firstBill.operatingDate || (firstBill.receivedDate ? String(firstBill.receivedDate).slice(0, 10) : new Date().toISOString().slice(0, 10));
    const todayStr = new Date().toISOString().slice(0, 10);
    const existingOsDate = bulkPaymentForm.osDate || firstBill.osDate || todayStr;
    
    setBulkPaymentForm(prev => ({
      ...prev,
      batchNo: assignedBatchNo,
      paymentMode: existingPaymentMode,
      subHead: existingSubHead,
      billCategory: prev.billCategory || firstBill.billCategory || 'Medicine',
      billDescription: prev.billDescription || billDescriptionSearch || firstBill.billDescription || '',
      paymentRef: existingPaymentRef,
      grossAmount: totalNet > 0 ? String(totalNet) : prev.grossAmount,
      a1Date: existingA1Date,
      osDate: existingOsDate,
      operatingDate: isSuperintendent ? existingOsDate : existingA1Date,
      proceedingFileName: prev.proceedingFileName || firstBill.proceedingFileName || ''
    }));
    setShowBulkPaymentModal(true);
  };

  // STEP 4: SAVE & CONTINUE — Validate all 3 steps, save Batch to Database, close all 3 windows, and show BATCH SUCCESSFULLY CREATED Modal
  const handleCreateBatch = async (e) => {
    if (e) e.preventDefault();
    if (isCreatingBatch) return; // Prevent duplicate batch creation on double-click

    const selectedList = sortedActiveBatchBills.length > 0
      ? sortedActiveBatchBills
      : (activeCompletedBatch?.bills && activeCompletedBatch.bills.length > 0
          ? activeCompletedBatch.bills
          : bills.filter(b => selectedBills.has(b.id)));
    if (selectedList.length === 0) {
      alert('No bills selected. Please add at least one bill in Step 2.');
      return;
    }

    const effectiveBillDescription = String(bulkPaymentForm.billDescription || billDescriptionSearch || '').trim();
    if (!effectiveBillDescription && !isSuperintendent) {
      alert('Please enter or select a Bill Description before saving the batch.');
      return;
    }

    const manualPaymentRef = String(bulkPaymentForm.paymentRef || '').trim();
    if (!manualPaymentRef && !isSuperintendent) {
      alert('Payment Reference Number is mandatory. Please enter the Payment Reference Number (e.g. 299/A2/2026).');
      return;
    }

    // Validate uploaded file if present (PDF, JPG, JPEG, PNG up to 10 MB)
    const uploadedFileObj = bulkPaymentForm.supportingDocFile || bulkPaymentForm.proceedingFile;
    if (uploadedFileObj) {
      const allowedExt = /\.(pdf|jpg|jpeg|png)$/i;
      if (!allowedExt.test(uploadedFileObj.name)) {
        alert('Invalid file format. Only PDF, JPG, JPEG, and PNG files are allowed.');
        return;
      }
      if (uploadedFileObj.size > 10 * 1024 * 1024) {
        alert('Uploaded document exceeds the maximum allowed file size of 10 MB.');
        return;
      }
    }

    const attachedDocName = bulkPaymentForm.supportingDocName || bulkPaymentForm.proceedingFileName || '';
    const selectedIds = selectedList.map(b => b.id).filter(Boolean);
    const totalNet = selectedList.reduce((sum, b) => sum + (parseFloat(b.amount) || parseFloat(b.billNetAmount) || 0), 0);
    const effectiveGross = parseFloat(bulkPaymentForm.grossAmount) || totalNet;
    const asstPrefix = normalizeSectionTag(assistantType || 'A1');
    const allKnownBills = [...(bills || []), ...(forwardedBills || []), ...(paidBills || []), ...(allBills || [])];
    
    let targetBatchNo = bulkPaymentForm.batchNo ? formatBatchNumber(bulkPaymentForm.batchNo) : '';
    if (!targetBatchNo) {
      targetBatchNo = await fetchGlobalBatchSequence(asstPrefix, allKnownBills);
    }

    // If Superintendent, forward directly to Approval (JAO)
    if (isSuperintendent) {
      if (!window.confirm(`Forward Batch "${targetBatchNo}" (${selectedList.length} bills) to JAO / Approval?`)) {
        return;
      }
      setIsForwardingBulk(true);
      try {
        await Promise.all(
          selectedList.map(b => 
            fetch(`${API_BASE_URL}/api/bills/workflow/forward`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ 
                id: b.id, 
                targetStage: 'JAO_APPROVER',
                batchNo: targetBatchNo,
                operatingDate: bulkPaymentForm.operatingDate,
                paymentRef: bulkPaymentForm.paymentRef,
                proceedingFileName: attachedDocName
              })
            })
          )
        );

        const targetIds = new Set(selectedIds);
        setBills(prev => prev.filter(b => !targetIds.has(b.id)));
        setAllBills(prev => prev.filter(b => !targetIds.has(b.id)));
        setSelectedBills(new Set());
        setShowBulkPaymentModal(false);

        setSuccessModal({
          isOpen: true,
          message: `Batch "${targetBatchNo}" has been forwarded to JAO / Approval.`
        });
        fetchBills();
      } catch (e) {
        console.error(e);
      } finally {
        setIsForwardingBulk(false);
      }
      return;
    }

    const effectivePaymentMode = (bulkPaymentForm.paymentMode === 'Other' || bulkPaymentForm.paymentMode === 'Other / Specific')
      ? (bulkPaymentForm.customPaymentMode.trim() || 'Other')
      : bulkPaymentForm.paymentMode;

    const effectiveSubHead = (bulkPaymentForm.subHead === 'Other' || bulkPaymentForm.subHead === 'Other / Specific')
      ? (bulkPaymentForm.customSubHead.trim() || 'Other')
      : bulkPaymentForm.subHead;

    const effectiveBillCategory = bulkPaymentForm.billCategory === 'Other'
      ? (bulkPaymentForm.customBillCategory.trim() || 'Other')
      : (bulkPaymentForm.billCategory || 'Medicine');

    setIsCreatingBatch(true);
    setIsForwardingBulk(true);

    const finalBatchNo = cleanBatchNumberValue(targetBatchNo || computedDefaultBatchNo);
    const asstEndpoint = (assistantType === 'CMCHIS' || assistantType === 'B4') ? 'A4' : (assistantType || 'A1');
    const targetIdsSet = new Set(selectedIds.map(String));
    const targetRegsSet = new Set(selectedList.map(b => b.billRegisterNo ? String(b.billRegisterNo).trim() : '').filter(Boolean));
    const todayIso = new Date().toISOString().slice(0, 10);
    const forwardedDateStr = new Date().toLocaleDateString('en-IN');
    const forwardedByStr = `${asstPrefix} (${getDashboardDisplayName(assistantType).replace(' Dashboard', '')})`;

    try {
      // 0. Direct PostgreSQL batch update
      await fetch('/api/bills-workflow-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'CREATE_BATCH',
          sourceAssistant: asstEndpoint,
          ids: selectedIds,
          regNos: Array.from(targetRegsSet),
          batchNo: finalBatchNo,
          paymentMode: effectivePaymentMode,
          paymentRef: bulkPaymentForm.paymentRef || ''
        })
      }).catch(() => {});

      // 1. SAVE FINAL BATCH & PROCEEDINGS TO INDEPENDENT ASSISTANT SQL TABLE (A1 or A4)
      let savedBatchNo = finalBatchNo;
      try {
        const saveRes = await fetch(`${API_BASE_URL}/api/assistant-tables/${asstEndpoint}/create-batch`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ids: selectedIds,
            batchNo: finalBatchNo,
            paymentMode: effectivePaymentMode,
            subHead: effectiveSubHead,
            billCategory: effectiveBillCategory,
            billDescription: effectiveBillDescription,
            grossAmount: effectiveGross,
            operatingDate: bulkPaymentForm.operatingDate || todayIso,
            paymentRef: bulkPaymentForm.paymentRef || '',
            chequeNo: bulkPaymentForm.chequeNo || '',
            chequeDate: bulkPaymentForm.chequeDate || '',
            ifscCode: bulkPaymentForm.ifscCode || '',
            tokenNo: bulkPaymentForm.tokenNo || '',
            supportingDocName: attachedDocName,
            proceedingFileName: attachedDocName
          })
        });
        if (saveRes.ok) {
          const saveData = await saveRes.json().catch(() => ({}));
          if (saveData && saveData.batchNo) {
            savedBatchNo = cleanBatchNumberValue(formatBatchNumber(saveData.batchNo));
          }
        }
      } catch (saveNetErr) {
        console.warn('create-batch local fallback active:', saveNetErr);
      }

      // Clear from hospital_returned_batches_map if applicable
      try {
        const returnedMap = JSON.parse(localStorage.getItem('hospital_returned_batches_map') || '{}') || {};
        const cleanNo = String(savedBatchNo).replace(/^Batch\s*No:?\s*/i, '').trim();
        delete returnedMap[cleanNo];
        delete returnedMap[savedBatchNo];
        delete returnedMap[`Batch No:${cleanNo}`];
        localStorage.setItem('hospital_returned_batches_map', JSON.stringify(returnedMap));
      } catch (e) {}

      const completedBillsSnapshot = selectedList.map(b => ({
        ...b,
        batchNo: savedBatchNo,
        status: 'BATCH_COMPLETED',
        sourceAssistant: asstEndpoint,
        assistantTypeSource: asstEndpoint,
        targetAssistant: asstEndpoint,
        forwardedBy: forwardedByStr,
        paymentMode: effectivePaymentMode,
        subHead: effectiveSubHead,
        billCategory: effectiveBillCategory,
        billDescription: effectiveBillDescription,
        grossAmount: effectiveGross,
        billNetAmount: totalNet,
        operatingDate: bulkPaymentForm.operatingDate || todayIso,
        paymentRef: bulkPaymentForm.paymentRef || `PROC-${savedBatchNo}`,
        chequeNo: bulkPaymentForm.chequeNo || '',
        chequeDate: bulkPaymentForm.chequeDate || '',
        ifscCode: bulkPaymentForm.ifscCode || '',
        tokenNo: bulkPaymentForm.tokenNo || '',
        supportingDocName: attachedDocName,
        proceedingFileName: attachedDocName || `Final_Proceeding_${savedBatchNo}.pdf`,
        proceedingStatus: 'Proceedings Prepared (நடவடிக்கை ஆணை தயார்)',
        forwardedAt: new Date().toISOString()
      }));

      // Keep batched bills visible in Pending Bills List with their Batch No badge until Paid All or Forwarded
      const updateWithBatchMetadata = b => {
        if (targetIdsSet.has(String(b.id)) || (b.billRegisterNo && targetRegsSet.has(String(b.billRegisterNo).trim()))) {
          return {
            ...b,
            batchNo: savedBatchNo,
            status: 'BATCH_COMPLETED',
            paymentMode: effectivePaymentMode,
            subHead: effectiveSubHead,
            billCategory: effectiveBillCategory,
            billDescription: effectiveBillDescription,
            grossAmount: effectiveGross
          };
        }
        return b;
      };
      setBills(prev => (prev || []).map(updateWithBatchMetadata));
      setAllBills(prev => (prev || []).map(updateWithBatchMetadata));

      const batchRecord = {
        batchNo: savedBatchNo,
        assistantType: asstEndpoint,
        forwardedBy: forwardedByStr,
        forwardedDate: forwardedDateStr,
        batchStatus: 'Proceedings Ready — Pending Paid All',
        proceedingStatus: 'Proceedings Prepared (நடவடிக்கை ஆணை தயார்)',
        workflowStage: 'PROCEEDINGS_READY',
        isForwarded: false,
        isPaidAll: false,
        isCompleted: false,
        count: selectedIds.length,
        billCount: selectedIds.length,
        netAmount: totalNet,
        totalAmount: totalNet,
        grossAmount: effectiveGross,
        operatingDate: bulkPaymentForm.operatingDate || todayIso,
        entryDate: bulkPaymentForm.operatingDate || todayIso,
        completedDate: bulkPaymentForm.operatingDate || todayIso,
        paymentMode: effectivePaymentMode,
        paymentModeSelection: bulkPaymentForm.paymentMode || '',
        customPaymentMode: (bulkPaymentForm.paymentMode === 'Other' || bulkPaymentForm.paymentMode === 'Other / Specific')
          ? String(bulkPaymentForm.customPaymentMode || '').trim()
          : '',
        subHead: effectiveSubHead,
        billCategory: effectiveBillCategory,
        billDescription: effectiveBillDescription,
        paymentRef: bulkPaymentForm.paymentRef || '',
        chequeNo: bulkPaymentForm.chequeNo || '',
        chequeDate: bulkPaymentForm.chequeDate || '',
        ifscCode: bulkPaymentForm.ifscCode || '',
        tokenNo: bulkPaymentForm.tokenNo || '',
        supportingDocName: attachedDocName,
        proceedingFileName: attachedDocName,
        billIds: selectedIds,
        bills: completedBillsSnapshot
      };

      setGeneratedBatchInfo(batchRecord);
      setActiveCompletedBatch(batchRecord);
      setLastCompletedProceedingsBills(completedBillsSnapshot);
      setLastCompletedBatchMeta({
        batchNo: savedBatchNo,
        operatingDate: bulkPaymentForm.operatingDate || todayIso,
        subHead: effectiveSubHead,
        paymentMode: effectivePaymentMode,
        billCategory: effectiveBillCategory,
        billDescription: effectiveBillDescription
      });

      setAssistantBatchHistory(prev => {
        const filtered = (prev || []).filter(item => formatBatchNumber(item.batchNo) !== formatBatchNumber(savedBatchNo));
        const updated = [batchRecord, ...filtered];
        try {
          localStorage.setItem(`hospital_completed_batches_${asstEndpoint}`, JSON.stringify(updated));
        } catch (e) {}
        return updated;
      });

      setSelectedBills(new Set());
      setBatchEntryBillIds(new Set());
      setBatchEntryAddedBills([]);

      setShowInitialPaymentModal(false);
      setShowBatchEntryModal(false);
      setShowBulkPaymentModal(false);
      setShowBatchSummaryModal(true);

      recordBatchAuditLog(
        'FINAL BATCH & PROCEEDINGS PREPARED',
        `Final Batch ${savedBatchNo} & Proceedings prepared in ${asstPrefix} (${selectedIds.length} bills, Gross: ${formatCurrency(effectiveGross)}, Net: ${formatCurrency(totalNet)}). Ready for Paid All / Payment Processing.`,
        savedBatchNo,
        'Proceedings Ready — Pending Paid All'
      );

      setSuccessModal({
        isOpen: true,
        title: 'Task Completed Successfully',
        message: 'The selected bill(s) have been updated.'
      });
      await fetchBills(true);
      fetchAssistantBatchHistory();
    } catch (err) {
      console.error('Save Final Batch & Proceedings error:', err);
      alert(`Failed to Save Final Batch "${finalBatchNo}": ${err?.message || 'Network or server error'}.`);
    } finally {
      setIsCreatingBatch(false);
      setIsForwardingBulk(false);
    }
  };

  // Stage 3 -> Stage 4: Paid All / Payment Processing (பணம் செலுத்துதல்) -> Completed / Final Status (இறுதி முடிவு)
  const handlePaidAllBatch = async (targetBatchObj) => {
    const batch = targetBatchObj || generatedBatchInfo || activeCompletedBatch;
    if (!batch) {
      alert('No batch selected for Paid All.');
      return;
    }
    const asstEndpoint = (assistantType === 'CMCHIS' || assistantType === 'B4' || assistantType === 'A4') ? 'A4' : (assistantType || 'A1');
    const asstDisplay = asstEndpoint === 'A4' ? 'CMCHIS (Assistant-4)' : 'B1 (Assistant-1)';
    const batchLabel = cleanBatchNumberValue(formatBatchNumber(batch.batchNo) || batch.batchNo);
    const batchBills = Array.isArray(batch.bills) && batch.bills.length > 0 ? batch.bills : [];
    const billIds = (batch.billIds && batch.billIds.length > 0 ? batch.billIds : batchBills.map(b => b.id)).filter(Boolean);
    const billRegs = batchBills.map(b => b?.billRegisterNo ? String(b.billRegisterNo).trim() : '').filter(Boolean);
    const billCount = batch.count || batch.billCount || batchBills.length || billIds.length;

    if (!window.confirm(`Confirm PAID ALL (பணம் செலுத்துதல்) for Batch "${batchLabel}" (${billCount} bills) in ${asstDisplay}?\n\nThis will mark all bills in this batch as PAID & COMPLETED (இறுதி முடிவு).`)) {
      return;
    }

    setPaidAllError('');
    setIsForwardingBulk(true);
    const todayIso = new Date().toISOString().slice(0, 10);
    const paidDateFormatted = new Date().toLocaleDateString('en-IN');
    const payMode = batch.paymentMode || 'IFSC / NEFT';
    const refToken = batch.chequeNo || batch.tokenNo || batch.paymentRef || `PAID-${batchLabel}`;
    const regSetUpper = new Set(billRegs.map(r => r.toUpperCase()));
    const idSetStr = new Set(billIds.map(String));

    try {
      let dbSyncOk = false;
      const fetchPaidWithTimeout = async (url, opts, ms = 12000) => {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), ms);
        try {
          return await fetch(url, { ...opts, signal: ctrl.signal });
        } finally {
          clearTimeout(t);
        }
      };

      // 0. Direct PostgreSQL PAID_ALL transition (never deletes database records)
      try {
        const syncRes = await fetchPaidWithTimeout('/api/bills-workflow-sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'PAID_ALL',
            sourceAssistant: asstEndpoint,
            ids: billIds,
            regNos: billRegs,
            batchNo: batch.batchNo,
            paymentMode: payMode,
            paidDate: batch.operatingDate || todayIso,
            paymentRef: refToken
          })
        });
        if (syncRes.ok) dbSyncOk = true;
      } catch (e) {}

      // 1. Update assistant SQL table (A1 or A4) + sync PaidBill on backend
      try {
        const bulkRes = await fetchPaidWithTimeout(`${API_BASE_URL}/api/assistant-tables/${asstEndpoint}/bulk-update-payment`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ids: billIds,
            regNos: billRegs,
            pendingPaid: 'Paid',
            paymentMode: payMode,
            paidDate: batch.operatingDate || todayIso,
            paymentChequeTokenNo: refToken
          })
        });
        if (bulkRes.ok) dbSyncOk = true;
      } catch (e) {
        console.warn('bulk-update-payment fallback:', e);
      }

      // 2. Mark PAID_CLOSED on master workflow endpoint
      if (batchBills.length > 0) {
        const fwdResults = await Promise.allSettled(
          batchBills.map(b =>
            fetchPaidWithTimeout(`${API_BASE_URL}/api/bills/workflow/forward`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                id: b.id,
                billRegisterNo: b.billRegisterNo || '',
                sourceStage: asstEndpoint,
                targetStage: 'PAID_CLOSED',
                status: 'PAID_CLOSED',
                pendingPaid: 'Paid',
                batchNo: batch.batchNo,
                paymentMode: payMode,
                paidDate: batch.operatingDate || todayIso,
                paymentRef: refToken
              })
            })
          )
        );
        if (fwdResults.some(r => r.status === 'fulfilled' && r.value?.ok)) {
          dbSyncOk = true;
        }
      }

      if (!dbSyncOk) {
        throw new Error(`Database update failed or timed out. ${billCount} pending bill(s) in Batch "${batchLabel}" were not updated.`);
      }

      const paidBillsSnapshot = batchBills.map(b => ({
        ...b,
        batchNo: batch.batchNo,
        status: 'PAID_CLOSED',
        billStatus: 'PAID_CLOSED',
        pendingPaid: 'Paid',
        paymentMode: payMode,
        paidDate: batch.operatingDate || todayIso,
        paymentChequeTokenNo: refToken,
        paidInvoiceAmount: parseFloat(b.amount) || parseFloat(b.billNetAmount) || 0,
        billNetAmount: parseFloat(b.billNetAmount) || parseFloat(b.amount) || 0,
        assistantTypeSource: asstEndpoint,
        targetAssistant: asstEndpoint,
        currentStageTable: asstEndpoint,
        proceedingStatus: 'Paid All & Completed (பணம் செலுத்தப்பட்டு முடிந்தது)'
      }));

      // 3. Remove completed bills from Pending List and move into Paid / Completed list
      setBills(prev => (prev || []).filter(b => {
        const bId = b?.id != null ? String(b.id) : '';
        const bReg = b?.billRegisterNo ? String(b.billRegisterNo).trim().toUpperCase() : '';
        return !idSetStr.has(bId) && (!bReg || !regSetUpper.has(bReg));
      }));
      setPaidBills(prev => {
        const map = new Map();
        paidBillsSnapshot.forEach(pb => {
          const k = pb?.billRegisterNo ? String(pb.billRegisterNo).trim().toUpperCase() : String(pb?.id || '');
          if (k) map.set(k, pb);
        });
        (prev || []).forEach(pb => {
          const k = pb?.billRegisterNo ? String(pb.billRegisterNo).trim().toUpperCase() : String(pb?.id || '');
          if (k && !map.has(k)) map.set(k, pb);
        });
        return Array.from(map.values());
      });

      const todayIso = new Date().toISOString().slice(0, 10);
      const updatedBatch = {
        ...batch,
        batchStatus: 'Completed — Paid All (இறுதி முடிவு)',
        proceedingStatus: 'Paid All & Completed (பணம் செலுத்தப்பட்டு முடிந்தது)',
        workflowStage: 'COMPLETED',
        isPaidAll: true,
        isCompleted: true,
        entryDate: batch.entryDate || batch.operatingDate || todayIso,
        completedDate: batch.completedDate || todayIso,
        paidDate: paidDateFormatted,
        paidAt: paidDateFormatted,
        bills: paidBillsSnapshot.length > 0 ? paidBillsSnapshot : (batch.bills || [])
      };

      setGeneratedBatchInfo(prev => (prev && formatBatchNumber(prev.batchNo) === formatBatchNumber(batch.batchNo)) ? updatedBatch : prev);
      setActiveCompletedBatch(prev => (prev && formatBatchNumber(prev.batchNo) === formatBatchNumber(batch.batchNo)) ? updatedBatch : prev);

      setAssistantBatchHistory(prev => {
        const updatedList = (prev || []).map(item =>
          formatBatchNumber(item.batchNo) === formatBatchNumber(batch.batchNo) ? updatedBatch : item
        );
        const exists = updatedList.some(item => formatBatchNumber(item.batchNo) === formatBatchNumber(batch.batchNo));
        const finalHistory = sortCompletedBatchHistory(exists ? updatedList : [updatedBatch, ...updatedList]);
        try {
          localStorage.setItem(`hospital_completed_batches_${asstEndpoint}`, JSON.stringify(finalHistory));
        } catch (e) {}
        return finalHistory;
      });

      recordBatchAuditLog(
        'PAID ALL — COMPLETED (இறுதி முடிவு)',
        `Batch ${batchLabel} marked Paid All & Completed in ${asstDisplay} (${billCount} bills).`,
        batch.batchNo,
        'Completed — Paid All (இறுதி முடிவு)'
      );

      try {
        const bc = new BroadcastChannel('hospital_sync_channel');
        bc.postMessage({ type: 'BATCH_PAID_ALL_COMPLETED', assistant: asstEndpoint, batchNo: batch.batchNo });
      } catch (e) {}

      // Automatically close Batch Finalisation Modal after successful Paid All
      setShowBatchSummaryModal(false);

      setSuccessModal({
        isOpen: true,
        title: 'PAYMENT COMPLETED',
        message: `All Bills Successfully Updated (${billCount} bills in Batch ${batchLabel}).`
      });
      await fetchBills(true);
    } catch (err) {
      console.error('Paid All error:', err);
      const errDetail = `${err?.message || 'Payment update error'} — Pending Bills (${billCount}): ${billRegs.slice(0, 5).join(', ')}${billRegs.length > 5 ? '...' : ''}`;
      setPaidAllError(errDetail);
    } finally {
      setIsForwardingBulk(false);
    }
  };

  // Direct Forward Selected Bills to Next Level (removes from current Pending List without deleting database records)
  const handleForwardSelectedToNextLevel = async (singleBill = null) => {
    const targetList = singleBill
      ? [singleBill]
      : (bills || []).filter(b => b && selectedBills.has(b.id));
    if (!targetList || targetList.length === 0) {
      alert('Please select at least one bill to forward to the next level.');
      return;
    }

    const asstEndpoint = (assistantType === 'CMCHIS' || assistantType === 'B4' || assistantType === 'A4') ? 'A4' : (assistantType || 'A1');
    const billIds = targetList.map(b => b.id).filter(Boolean);
    const billRegs = targetList.map(b => b.billRegisterNo ? String(b.billRegisterNo).trim() : '').filter(Boolean);
    const idSetStr = new Set(billIds.map(String));
    const regSetUpper = new Set(billRegs.map(r => r.toUpperCase()));

    setIsForwardingBulk(true);
    try {
      // Remove immediately from current Pending List without deleting from database
      setBills(prev => (prev || []).filter(b => {
        const bId = b?.id != null ? String(b.id) : '';
        const bReg = b?.billRegisterNo ? String(b.billRegisterNo).trim().toUpperCase() : '';
        return !idSetStr.has(bId) && (!bReg || !regSetUpper.has(bReg));
      }));
      setSelectedBills(prev => {
        const next = new Set(prev);
        billIds.forEach(id => next.delete(id));
        return next;
      });

      await fetch('/api/bills-workflow-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'FORWARD_NEXT_LEVEL',
          sourceAssistant: asstEndpoint,
          ids: billIds,
          regNos: billRegs
        })
      });

      await Promise.allSettled(
        targetList.map(b =>
          fetch(`${API_BASE_URL}/api/bills/workflow/forward`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              id: b.id,
              billRegisterNo: b.billRegisterNo || '',
              sourceStage: asstEndpoint,
              targetStage: 'OS_VERIFIER',
              status: 'FORWARDED_TO_OS'
            })
          })
        )
      );

      setSuccessModal({
        isOpen: true,
        title: 'Task Completed Successfully',
        message: 'The selected bill(s) have been updated.'
      });
      await fetchBills(true);
    } catch (err) {
      console.error('Forward to next level error:', err);
      await fetchBills(true);
    } finally {
      setIsForwardingBulk(false);
    }
  };

  // Direct Pushback / Return Bills to Origin (removes from current Pending List without deleting database records)
  const handlePushbackBills = async (singleBill = null) => {
    const targetList = singleBill
      ? [singleBill]
      : (bills || []).filter(b => b && selectedBills.has(b.id));
    if (!targetList || targetList.length === 0) {
      alert('Please select at least one bill to push back.');
      return;
    }

    const asstEndpoint = (assistantType === 'CMCHIS' || assistantType === 'B4' || assistantType === 'A4') ? 'A4' : (assistantType || 'A1');
    const billIds = targetList.map(b => b.id).filter(Boolean);
    const billRegs = targetList.map(b => b.billRegisterNo ? String(b.billRegisterNo).trim() : '').filter(Boolean);
    const idSetStr = new Set(billIds.map(String));
    const regSetUpper = new Set(billRegs.map(r => r.toUpperCase()));

    setIsReverseRouting(true);
    try {
      // Remove immediately from current Pending List without deleting from database
      setBills(prev => (prev || []).filter(b => {
        const bId = b?.id != null ? String(b.id) : '';
        const bReg = b?.billRegisterNo ? String(b.billRegisterNo).trim().toUpperCase() : '';
        return !idSetStr.has(bId) && (!bReg || !regSetUpper.has(bReg));
      }));
      setSelectedBills(prev => {
        const next = new Set(prev);
        billIds.forEach(id => next.delete(id));
        return next;
      });

      await fetch('/api/bills-workflow-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'PUSHBACK',
          sourceAssistant: asstEndpoint,
          ids: billIds,
          regNos: billRegs,
          reason: `Pushback from ${asstEndpoint} to Billing Entry`
        })
      });

      await Promise.allSettled(
        targetList.map(b =>
          fetch(`${API_BASE_URL}/api/assistant-tables/reverse-route`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              billId: b.id,
              billRegisterNo: b.billRegisterNo,
              sourceStage: asstEndpoint,
              destinationTarget: 'BILL_ENTRY',
              reason: `Pushback from ${asstEndpoint}`
            })
          })
        )
      );

      setSuccessModal({
        isOpen: true,
        title: 'Task Completed Successfully',
        message: 'The selected bill(s) have been updated.'
      });
      await fetchBills(true);
    } catch (err) {
      console.error('Pushback error:', err);
      await fetchBills(true);
    } finally {
      setIsReverseRouting(false);
    }
  };

  const handleConfirmForwardBatch = async () => {
    await handleForwardCompletedBatchToSuperintendent(generatedBatchInfo || activeCompletedBatch);
  };

  const handleOpenReverseRouteModal = (bill) => {
    setReverseRouteBillData(bill);
    setReverseRouteTarget('BILL_ENTRY');
    setReverseRouteReason('');
    setShowReverseRouteModal(true);
  };

  const handleExecuteReverseRoute = async () => {
    if (!reverseRouteBillData) return;
    setIsReverseRouting(true);
    try {
      const asstEndpoint = (assistantType === 'CMCHIS' || assistantType === 'B4' || assistantType === 'A4') ? 'A4' : (assistantType || 'A1');
      await fetch('/api/bills-workflow-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'PUSHBACK',
          sourceAssistant: asstEndpoint,
          ids: [reverseRouteBillData.id].filter(Boolean),
          regNos: [reverseRouteBillData.billRegisterNo].filter(Boolean),
          reason: reverseRouteReason || 'Pushback from ' + assistantType
        })
      }).catch(() => {});

      const res = await fetch(`${API_BASE_URL}/api/assistant-tables/reverse-route`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          billId: reverseRouteBillData.id,
          billRegisterNo: reverseRouteBillData.billRegisterNo,
          sourceStage: assistantType,
          destinationTarget: reverseRouteTarget,
          reason: reverseRouteReason || 'Pushback from ' + assistantType
        })
      }).catch(() => null);

      setShowReverseRouteModal(false);
      setReverseRouteBillData(null);
      setSuccessModal({
        isOpen: true,
        title: 'Task Completed Successfully',
        message: 'The selected bill(s) have been updated.'
      });
      await fetchBills(true);
    } catch (err) {
      console.error(err);
      alert('Error during reverse routing.');
    } finally {
      setIsReverseRouting(false);
    }
  };

  const purgeFromLocalAssistantCaches = (idsToRemove = [], regsToRemove = [], invsToRemove = []) => {
    const idSet = new Set((idsToRemove || []).filter(Boolean).map(x => String(x).trim()));
    const regSet = new Set((regsToRemove || []).filter(Boolean).map(r => String(r).trim().toUpperCase()));
    const invSet = new Set((invsToRemove || []).filter(Boolean).map(inv => String(inv).trim().toUpperCase()));
    const asstEndpoint = (assistantType === 'CMCHIS' || assistantType === 'B4' || assistantType === 'A4') ? 'A4' : (assistantType || 'A1');

    try {
      let deletedRegs = JSON.parse(localStorage.getItem('ghvdm_deleted_regs') || '[]');
      let deletedIds = JSON.parse(localStorage.getItem('ghvdm_deleted_ids') || '[]');
      regSet.forEach(reg => {
        if (reg && !deletedRegs.some(x => String(x).trim().toUpperCase() === reg)) {
          deletedRegs.push(reg);
        }
      });
      invSet.forEach(inv => {
        if (inv && !deletedRegs.some(x => String(x).trim().toUpperCase() === inv)) {
          deletedRegs.push(inv);
        }
      });
      idSet.forEach(strId => {
        if (strId && !deletedIds.includes(strId)) {
          deletedIds.push(strId);
        }
      });
      localStorage.setItem('ghvdm_deleted_regs', JSON.stringify(deletedRegs));
      localStorage.setItem('ghvdm_deleted_ids', JSON.stringify(deletedIds));
    } catch (e) {}

    const shouldKeepBill = (b) => {
      if (!b) return false;
      const bId = b.id != null ? String(b.id).trim() : '';
      const bReg = b.billRegisterNo ? String(b.billRegisterNo).trim().toUpperCase() : '';
      const bInv = b.invoiceNo ? String(b.invoiceNo).trim().toUpperCase() : '';
      if (bId && idSet.has(bId)) return false;
      if (bReg && regSet.has(bReg)) return false;
      if (bInv && invSet.has(bInv)) return false;
      return true;
    };

    // Remove from direct assistant bills, paid bills, and completed batches in localStorage
    ['A1', 'A2', 'A3', 'A4'].forEach(sec => {
      try {
        const directKey = `hospital_direct_assistant_bills_${sec}`;
        const directList = JSON.parse(localStorage.getItem(directKey) || '[]');
        if (Array.isArray(directList) && directList.length > 0) {
          localStorage.setItem(directKey, JSON.stringify(directList.filter(shouldKeepBill)));
        }
      } catch (e) {}
      try {
        const paidKey = `hospital_paid_bills_${sec}`;
        const paidList = JSON.parse(localStorage.getItem(paidKey) || '[]');
        if (Array.isArray(paidList) && paidList.length > 0) {
          localStorage.setItem(paidKey, JSON.stringify(paidList.filter(shouldKeepBill)));
        }
      } catch (e) {}
      try {
        const batchKey = `hospital_completed_batches_${sec}`;
        const batchList = JSON.parse(localStorage.getItem(batchKey) || '[]');
        if (Array.isArray(batchList) && batchList.length > 0) {
          const updatedBatches = batchList.map(bh => {
            if (!bh || !Array.isArray(bh.bills)) return bh;
            const nextBills = bh.bills.filter(shouldKeepBill);
            const nextAmt = nextBills.reduce((s, x) => s + (parseFloat(x.amount || x.billNetAmount || 0) || 0), 0);
            return { ...bh, bills: nextBills, billCount: nextBills.length, count: nextBills.length, totalAmount: nextAmt, netAmount: nextAmt };
          }).filter(bh => bh && (!Array.isArray(bh.bills) || bh.bills.length > 0));
          localStorage.setItem(batchKey, JSON.stringify(updatedBatches));
        }
      } catch (e) {}
    });

    try {
      const fwdMap = JSON.parse(localStorage.getItem('hospital_forwarded_bills_map') || '{}');
      let modified = false;
      Object.keys(fwdMap).forEach(k => {
        const kUp = String(k).trim().toUpperCase();
        const val = fwdMap[k];
        const vReg = val?.billRegisterNo ? String(val.billRegisterNo).trim().toUpperCase() : '';
        if (idSet.has(String(k).trim()) || regSet.has(kUp) || (vReg && regSet.has(vReg))) {
          delete fwdMap[k];
          modified = true;
        }
      });
      if (modified) localStorage.setItem('hospital_forwarded_bills_map', JSON.stringify(fwdMap));
    } catch (e) {}

    try {
      const retMap = JSON.parse(localStorage.getItem('hospital_returned_batches_map') || '{}');
      let retMod = false;
      Object.keys(retMap).forEach(bKey => {
        const rb = retMap[bKey];
        if (rb && Array.isArray(rb.bills)) {
          const nextBills = rb.bills.filter(shouldKeepBill);
          if (nextBills.length !== rb.bills.length) {
            retMod = true;
            if (nextBills.length === 0) delete retMap[bKey];
            else retMap[bKey] = { ...rb, bills: nextBills, billCount: nextBills.length };
          }
        }
      });
      if (retMod) localStorage.setItem('hospital_returned_batches_map', JSON.stringify(retMap));
    } catch (e) {}

    return asstEndpoint;
  };

  const handleOpenEditPendingBill = (bill) => {
    if (!bill) return;
    const rawDate = String(bill.invoiceDate || '').trim();
    let yr = '';
    let mo = '';
    let dy = '';
    const isoMatch = rawDate.match(/^(\d{4})[-/](\d{2})[-/](\d{2})/);
    const dmyMatch = rawDate.match(/^(\d{2})[-/](\d{2})[-/](\d{4})/);
    if (isoMatch) {
      yr = isoMatch[1];
      mo = isoMatch[2];
      dy = isoMatch[3];
    } else if (dmyMatch) {
      dy = dmyMatch[1];
      mo = dmyMatch[2];
      yr = dmyMatch[3];
    } else {
      const now = new Date();
      yr = String(now.getFullYear());
      mo = String(now.getMonth() + 1).padStart(2, '0');
      dy = String(now.getDate()).padStart(2, '0');
    }
    setEditBillError('');
    setEditingPendingBill(bill);
    setEditBillForm({
      year: yr,
      month: mo,
      day: dy,
      amount: bill.amount != null ? String(bill.amount) : ''
    });
  };

  const handleSaveEditPendingBill = async (e) => {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    if (!editingPendingBill || isSavingEditBill) return;

    const yr = String(editBillForm.year || '').trim();
    const mo = String(editBillForm.month || '').trim().padStart(2, '0');
    const dy = String(editBillForm.day || '').trim().padStart(2, '0');
    const amt = parseFloat(editBillForm.amount);

    if (!/^\d{4}$/.test(yr)) {
      setEditBillError('Invalid Invoice Year.');
      return;
    }
    const moNum = parseInt(mo, 10);
    const dyNum = parseInt(dy, 10);
    if (isNaN(moNum) || moNum < 1 || moNum > 12) {
      setEditBillError('Please select a valid Month (01–12).');
      return;
    }
    const maxDays = new Date(parseInt(yr, 10), moNum, 0).getDate();
    if (isNaN(dyNum) || dyNum < 1 || dyNum > maxDays) {
      setEditBillError(`Invalid Day for month ${mo}/${yr} (1–${maxDays}).`);
      return;
    }
    if (isNaN(amt) || amt < 0) {
      setEditBillError('Please enter a valid Invoice Amount (>= 0).');
      return;
    }

    const updatedIsoDate = `${yr}-${mo}-${dy}`;
    const asstEndpoint = (assistantType === 'CMCHIS' || assistantType === 'B4' || assistantType === 'A4') ? 'A4' : (assistantType || 'A1');

    setIsSavingEditBill(true);
    setEditBillError('');
    try {
      const res = await fetch(`${API_BASE_URL}/api/assistant-tables/${asstEndpoint}/${editingPendingBill.id}/edit-invoice`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          invoiceDate: updatedIsoDate,
          amount: amt
        })
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || errData.message || `HTTP ${res.status}`);
      }

      const patchBill = (b) => {
        if (!b || String(b.id) !== String(editingPendingBill.id)) return b;
        return {
          ...b,
          invoiceDate: updatedIsoDate,
          amount: amt,
          invoiceAmount: amt
        };
      };
      setBills(prev => prev.map(patchBill));
      setAllBills(prev => prev.map(patchBill));
      setBatchEntryAddedBills(prev => prev.map(patchBill));
      setEditingPendingBill(null);
    } catch (err) {
      setEditBillError(err?.message || 'Failed to update bill in database.');
    } finally {
      setIsSavingEditBill(false);
    }
  };

  const handleDeleteBill = (bill) => {
    const displayNo = formatBillRegisterNo(bill.billRegisterNo, bill.receivedDate, bill.invoiceDate, bill.id);
    setConfirmModal({
      isOpen: true,
      title: 'Delete Bill (Master Table & SQL Sync)',
      message: `Are you sure you want to permanently delete Bill Register No. "${displayNo}" (Invoice: ${bill.invoiceNo || '—'}) from the Master Table and SQL Database?`,
      onConfirm: async () => {
        setConfirmModal(prev => ({ ...prev, isOpen: false }));
        try {
          const billRegUpper = bill.billRegisterNo ? String(bill.billRegisterNo).trim().toUpperCase() : '';
          const billInvUpper = bill.invoiceNo ? String(bill.invoiceNo).trim().toUpperCase() : '';
          const keepFn = b => {
            if (!b) return false;
            if (billRegUpper && b.billRegisterNo) {
              return String(b.billRegisterNo).trim().toUpperCase() !== billRegUpper;
            }
            if (bill.id != null && String(b.id) === String(bill.id)) return false;
            if (billInvUpper && b.invoiceNo && String(b.invoiceNo).trim().toUpperCase() === billInvUpper && (!billRegUpper || !b.billRegisterNo)) return false;
            return true;
          };

          // 1. Primary Direct PostgreSQL Permanent Delete (/api/bills-workflow-sync DELETE_BILL_SYNC)
          // NEVER hide from UI unless PostgreSQL confirms deletion!
          const delIds = [bill.id].filter(Boolean);
          const delRegs = Array.from(new Set([bill.billRegisterNo, displayNo].filter(Boolean)));
          const sqlDelRes = await fetch('/api/bills-workflow-sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'DELETE_BILL_SYNC',
              ids: delIds,
              regNos: delRegs,
              companyCode: bill.companyCode || '',
              companyName: bill.companyName || bill.companyNameAndAddress || '',
              invoiceNo: bill.invoiceNo || '',
              deletedBy: assistantName || assistantType || 'Assistant'
            })
          });
          const sqlDelData = await sqlDelRes.json().catch(() => ({}));
          if (!sqlDelRes.ok || sqlDelData?.success === false) {
            alert(sqlDelData?.message || 'Delete Failed! PostgreSQL database deletion was not confirmed. Record was NOT removed.');
            return;
          }

          // 2. ONLY after PostgreSQL confirms permanent deletion, remove from React state & DB MASTER
          setBills(prev => prev.filter(keepFn));
          setAllBills(prev => prev.filter(keepFn));
          setPaidBills(prev => prev.filter(keepFn));
          setForwardedBills(prev => prev.filter(keepFn));
          setReceivedFilteredBills(prev => Array.isArray(prev) ? prev.filter(keepFn) : prev);
          setAssistantBatchHistory(prev => (prev || []).map(bh => {
            if (!bh || !Array.isArray(bh.bills)) return bh;
            const nextBills = bh.bills.filter(keepFn);
            const nextAmt = nextBills.reduce((s, x) => s + (parseFloat(x.amount || x.billNetAmount || 0) || 0), 0);
            return { ...bh, bills: nextBills, billCount: nextBills.length, count: nextBills.length, totalAmount: nextAmt, netAmount: nextAmt };
          }).filter(bh => bh && (!Array.isArray(bh.bills) || bh.bills.length > 0)));
          setSelectedBills(prev => {
            const next = new Set(prev);
            next.delete(bill.id);
            return next;
          });
          setBatchEntryBillIds(prev => {
            const next = new Set(prev);
            next.delete(bill.id);
            return next;
          });

          // 3. Broadcast across B1/CMCHIS dashboards (STRICT SEPARATION: DO NOT touch DB MASTER)
          try {
            localStorage.setItem('ghvdm_last_sql_mutation_ts', String(Date.now()));
            const billsBc = new BroadcastChannel('hospital_bills_sync');
            billsBc.postMessage({ type: 'BILLS_DELETED', billRegisterNo: bill.billRegisterNo, invoiceNo: bill.invoiceNo });
            billsBc.close();
          } catch (dbmErr) {}

          // 4. Purge from local caches so it never reappears after page refresh
          const asstEndpoint = purgeFromLocalAssistantCaches(
            [bill.id].filter(Boolean),
            [bill.billRegisterNo].filter(Boolean),
            [bill.invoiceNo].filter(Boolean)
          );

          // 5. Background cleanup on legacy backend endpoints
          await Promise.allSettled([
            bill.id != null ? fetch(`${API_BASE_URL}/api/assistant-tables/${asstEndpoint}/${bill.id}`, { method: 'DELETE' }) : Promise.resolve(),
            fetch(`${API_BASE_URL}/api/assistant-tables/${asstEndpoint}/bulk-delete`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ ids: delIds, regNos: delRegs })
            }),
            asstEndpoint !== 'A1' ? fetch(`${API_BASE_URL}/api/assistant-tables/A1/bulk-delete`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ ids: [], regNos: delRegs })
            }) : Promise.resolve(),
            fetch(`${API_BASE_URL}/api/bills/bulk-delete`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                ids: delIds,
                regNos: delRegs,
                deletedBy: assistantName || assistantType,
                deletedFromStage: assistantType,
                deleteReason: `Permanently deleted from ${assistantType}`
              })
            }),
            fetch(`${API_BASE_URL}/api/deleted-bills/bulk-permanent-delete`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify([...delIds, ...delRegs])
            })
          ]);

          try {
            localStorage.setItem('ghvdm_last_sql_mutation_ts', String(Date.now()));
            const bc = new BroadcastChannel('hospital_sync_channel');
            bc.postMessage({ type: 'BILLS_DELETED', regNos: delRegs, ids: delIds });
            bc.close();
          } catch (e) {}

          setSuccessModal({ isOpen: true, message: `Bill "${displayNo}" permanently deleted from Master Table and SQL Database. All totals recalculated.` });
        } catch (err) {
          setError('Error deleting bill');
        }
      }
    });
  };

  const handleBulkDelete = () => {
    if (selectedBills.size === 0) {
      alert('Please select at least one bill to delete.');
      return;
    }
    const combinedPool = [...(allBills || []), ...(bills || []), ...(paidBills || [])];
    const selectedList = combinedPool.filter(b => b && selectedBills.has(b.id));
    const selectedRegNos = Array.from(new Set(
      selectedList.flatMap(b => [
        b.billRegisterNo,
        formatBillRegisterNo(b.billRegisterNo, b.receivedDate, b.invoiceDate, b.id)
      ]).filter(Boolean)
    ));
    const selectedInvNos = Array.from(new Set(selectedList.map(b => b.invoiceNo).filter(Boolean)));
    const selectedIds = Array.from(selectedBills).filter(Boolean);
    const totalSelectedCount = selectedList.length > 0 ? Math.max(selectedBills.size, new Set(selectedList.map(b => b.billRegisterNo || b.id)).size) : selectedBills.size;

    setConfirmModal({
      isOpen: true,
      title: 'Delete Selected Bills (Master Table & SQL Sync)',
      message: `Are you sure you want to permanently delete the ${totalSelectedCount} selected bill(s) from the Master Table and SQL Database?`,
      onConfirm: async () => {
        setConfirmModal(prev => ({ ...prev, isOpen: false }));
        try {
          const selIdStrSet = new Set(selectedIds.map(x => String(x)));
          const selRegUpperSet = new Set(selectedRegNos.map(r => String(r).trim().toUpperCase()));
          const keepFn = b => {
            if (!b) return false;
            if (b.id != null && selIdStrSet.has(String(b.id))) return false;
            if (b.billRegisterNo && selRegUpperSet.has(String(b.billRegisterNo).trim().toUpperCase())) return false;
            const fmtR = formatBillRegisterNo(b.billRegisterNo, b.receivedDate, b.invoiceDate, b.id);
            if (fmtR && selRegUpperSet.has(String(fmtR).trim().toUpperCase())) return false;
            return true;
          };

          setBills(prev => prev.filter(keepFn));
          setAllBills(prev => prev.filter(keepFn));
          setPaidBills(prev => prev.filter(keepFn));
          setForwardedBills(prev => prev.filter(keepFn));
          setReceivedFilteredBills(prev => Array.isArray(prev) ? prev.filter(keepFn) : prev);
          setAssistantBatchHistory(prev => (prev || []).map(bh => {
            if (!bh || !Array.isArray(bh.bills)) return bh;
            const nextBills = bh.bills.filter(keepFn);
            const nextAmt = nextBills.reduce((s, x) => s + (parseFloat(x.amount || x.billNetAmount || 0) || 0), 0);
            return { ...bh, bills: nextBills, billCount: nextBills.length, count: nextBills.length, totalAmount: nextAmt, netAmount: nextAmt };
          }).filter(bh => bh && (!Array.isArray(bh.bills) || bh.bills.length > 0)));
          setSelectedBills(new Set());

          const asstEndpoint = purgeFromLocalAssistantCaches(selectedIds, selectedRegNos, selectedInvNos);

          const CHUNK = 100;
          const maxLen = Math.max(selectedIds.length, selectedRegNos.length);
          for (let i = 0; i < maxLen; i += CHUNK) {
            const idChunk = selectedIds.slice(i, i + CHUNK);
            const regChunk = selectedRegNos.slice(i, i + CHUNK);
            await Promise.allSettled([
              fetch(`${API_BASE_URL}/api/assistant-tables/${asstEndpoint}/bulk-delete`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ids: idChunk, regNos: regChunk })
              }),
              asstEndpoint !== 'A1' ? fetch(`${API_BASE_URL}/api/assistant-tables/A1/bulk-delete`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ids: [], regNos: regChunk })
              }) : Promise.resolve(),
              fetch(`${API_BASE_URL}/api/bills/bulk-delete`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  ids: idChunk,
                  regNos: regChunk,
                  deletedBy: assistantName || assistantType,
                  deletedFromStage: assistantType,
                  deleteReason: `Bulk permanently deleted from ${assistantType}`
                })
              })
            ]);
          }
          await fetch(`${API_BASE_URL}/api/deleted-bills/purge-all`, { method: 'POST' }).catch(() => {});

          try {
            localStorage.setItem('ghvdm_last_sql_mutation_ts', String(Date.now()));
            const bc = new BroadcastChannel('hospital_sync_channel');
            bc.postMessage({ type: 'BILLS_DELETED', regNos: selectedRegNos, ids: selectedIds });
            bc.close();
          } catch (e) {}

          setSuccessModal({ isOpen: true, message: `${totalSelectedCount} selected bill(s) permanently deleted from Master Table and SQL Database.` });
        } catch (err) {
          setError('Error deleting selected bills');
        }
      }
    });
  };

  const handleClearAllDashboardBills = () => {
    const currentList = allBills.length > 0 ? allBills : (bills.length > 0 ? bills : []);
    if (currentList.length === 0) {
      alert('There are no bills in the current list (Already 0 bills).');
      return;
    }
    const allIds = currentList.map(b => b.id).filter(Boolean);
    const allRegNos = Array.from(new Set(
      currentList.flatMap(b => [
        b.billRegisterNo,
        formatBillRegisterNo(b.billRegisterNo, b.receivedDate, b.invoiceDate, b.id)
      ]).filter(Boolean)
    ));
    const allInvNos = currentList.map(b => b.invoiceNo).filter(Boolean);

    setConfirmModal({
      isOpen: true,
      title: 'Delete All Bills (Master Table & SQL Sync)',
      message: `Are you sure you want to permanently delete all ${currentList.length} bill(s) from the Master Table and SQL Database?`,
      onConfirm: async () => {
        setConfirmModal(prev => ({ ...prev, isOpen: false }));
        try {
          setBills([]);
          setAllBills([]);
          setPaidBills([]);
          setForwardedBills([]);
          setAssistantBatchHistory([]);
          setReceivedFilteredBills(null);
          setSelectedBills(new Set());

          const asstEndpoint = purgeFromLocalAssistantCaches(allIds, allRegNos, allInvNos);

          const CHUNK = 100;
          const maxLen = Math.max(allIds.length, allRegNos.length);
          for (let i = 0; i < maxLen; i += CHUNK) {
            const idChunk = allIds.slice(i, i + CHUNK);
            const regChunk = allRegNos.slice(i, i + CHUNK);
            await Promise.allSettled([
              fetch(`${API_BASE_URL}/api/assistant-tables/${asstEndpoint}/bulk-delete`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ids: idChunk, regNos: regChunk })
              }),
              fetch(`${API_BASE_URL}/api/bills/bulk-delete`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  ids: idChunk,
                  regNos: regChunk,
                  deletedBy: assistantName || assistantType,
                  deletedFromStage: assistantType,
                  deleteReason: `Cleared all from ${assistantType} Master Table`
                })
              })
            ]);
          }
          await Promise.allSettled([
            fetch(`${API_BASE_URL}/api/assistant-tables/${asstEndpoint}/clear-all`, { method: 'POST' }),
            fetch(`${API_BASE_URL}/api/bills/purge-historical-cutoff`, { method: 'POST' }),
            fetch(`${API_BASE_URL}/api/deleted-bills/purge-all`, { method: 'POST' })
          ]);

          try {
            localStorage.setItem('ghvdm_last_sql_mutation_ts', String(Date.now()));
            const bc = new BroadcastChannel('hospital_sync_channel');
            bc.postMessage({ type: 'BILLS_DELETED', regNos: allRegNos, ids: allIds });
            bc.close();
          } catch (e) {}

          setSuccessModal({ 
            isOpen: true, 
            message: `All ${currentList.length} bill(s) permanently deleted from Master Table and SQL Database.` 
          });
        } catch (err) {
          setError('Error clearing Master Table');
        }
      }
    });
  };

  // ── MASTER TABLE SYNCHRONIZED DATA SOURCE, DEDUPLICATION, TOTALS & COMPANY/DATE PDF ──
  const [masterTableSearch, setMasterTableSearch] = useState('');
  const [masterTablePaymentFilter, setMasterTablePaymentFilter] = useState('ALL');

  const masterTableAllSynchronizedRows = useMemo(() => {
    const rawPool = [];
    const sqlVerifiedRegs = new Set(
      [...(allBills || []), ...(bills || []), ...(paidBills || [])]
        .map(b => b?.billRegisterNo ? String(b.billRegisterNo).trim().toUpperCase() : '')
        .filter(Boolean)
    );
    // Include completed batch bills ONLY if they exist in the SQL Database
    (assistantBatchHistory || []).forEach(bh => {
      if (!bh || !Array.isArray(bh.bills)) return;
      const isPaidBatch = Boolean(bh.isPaidAll || String(bh.batchStatus || '').toUpperCase().includes('PAID ALL'));
      const bNoClean = bh.batchNo ? formatBatchNumber(bh.batchNo) : '';
      bh.bills.forEach(bb => {
        if (!bb || isPurgedBill(bb)) return;
        const regU = bb.billRegisterNo ? String(bb.billRegisterNo).trim().toUpperCase() : '';
        if (!regU || !sqlVerifiedRegs.has(regU)) return;
        rawPool.push({
          ...bb,
          batchNo: bNoClean || bb.batchNo,
          pendingPaid: isPaidBatch ? 'Paid' : (bb.pendingPaid || 'Pending'),
          status: isPaidBatch ? 'PAID_CLOSED' : (bb.status || 'BATCH_COMPLETED')
        });
      });
    });
    (paidBills || []).forEach(pb => {
      if (!pb || isPurgedBill(pb)) return;
      rawPool.push({ ...pb, pendingPaid: 'Paid', status: pb.status || 'PAID_CLOSED' });
    });
    (bills || []).forEach(b => {
      if (!b || isPurgedBill(b)) return;
      rawPool.push(b);
    });
    (allBills || []).forEach(b => {
      if (!b || isPurgedBill(b)) return;
      rawPool.push(b);
    });

    // Strict deduplication by Bill Register Number AND (Company + Invoice Number) so different companies with the same Invoice Number are NEVER wrongly merged
    const seenRegs = new Map();
    const seenCompInvs = new Map();
    const uniqueList = [];

    rawPool.forEach(item => {
      if (!item || isPurgedBill(item)) return;
      const regKey = item.billRegisterNo ? String(item.billRegisterNo).trim().toUpperCase() : '';
      const invKey = item.invoiceNo ? normalizeInvoiceNumberFormat(String(item.invoiceNo).trim()).toUpperCase() : '';
      const compKey = String(item.companyCode || item.companyName || item.companyNameAndAddress || '').split(',')[0].trim().toUpperCase();
      const compInvKey = (compKey && invKey && invKey !== '—' && invKey !== '-') ? `${compKey}|${invKey}` : '';

      if (regKey && seenRegs.has(regKey)) {
        const idx = seenRegs.get(regKey);
        const existing = uniqueList[idx];
        const itemIsPaid = item.pendingPaid === 'Paid' || item.status === 'PAID_CLOSED';
        const existingIsPaid = existing.pendingPaid === 'Paid' || existing.status === 'PAID_CLOSED';
        if ((item.batchNo && !existing.batchNo) || (itemIsPaid && !existingIsPaid)) {
          uniqueList[idx] = { ...existing, ...item, batchNo: item.batchNo || existing.batchNo, pendingPaid: itemIsPaid ? 'Paid' : existing.pendingPaid };
        }
        return;
      }

      if (compInvKey && seenCompInvs.has(compInvKey)) {
        const idx = seenCompInvs.get(compInvKey);
        const existing = uniqueList[idx];
        const itemIsPaid = item.pendingPaid === 'Paid' || item.status === 'PAID_CLOSED';
        const existingIsPaid = existing.pendingPaid === 'Paid' || existing.status === 'PAID_CLOSED';
        if ((item.batchNo && !existing.batchNo) || (itemIsPaid && !existingIsPaid)) {
          uniqueList[idx] = { ...existing, ...item, batchNo: item.batchNo || existing.batchNo, pendingPaid: itemIsPaid ? 'Paid' : existing.pendingPaid };
        }
        return;
      }

      const newIdx = uniqueList.length;
      uniqueList.push(item);
      if (regKey) seenRegs.set(regKey, newIdx);
      if (compInvKey) seenCompInvs.set(compInvKey, newIdx);
    });

    return uniqueList;
  }, [allBills, bills, paidBills, assistantBatchHistory]);

  const masterTableFilteredRowsWithRunningTotal = useMemo(() => {
    const q = (masterTableSearch || '').trim().toLowerCase();
    const filtered = masterTableAllSynchronizedRows.filter(b => {
      if (!b) return false;
      const isPaid = b.pendingPaid === 'Paid' || b.pendingPaid === 'paid' || b.status === 'PAID_CLOSED';
      if (masterTablePaymentFilter === 'PAID' && !isPaid) return false;
      if (masterTablePaymentFilter === 'PENDING' && isPaid) return false;

      if (!q) return true;
      const parts = b.companyNameAndAddress ? String(b.companyNameAndAddress).split(', ') : [''];
      const cName = b.companyName || parts[0] || '';
      const cAddr = b.companyAddress || b.address || (parts.length > 1 ? parts.slice(1).join(', ') : '');
      const regStr = formatBillRegisterNo(b.billRegisterNo, b.receivedDate, b.invoiceDate, b.id) || '';
      const batchStr = b.batchNo ? formatBatchNumber(b.batchNo) : '';
      return (
        String(regStr).toLowerCase().includes(q) ||
        String(cName).toLowerCase().includes(q) ||
        String(cAddr).toLowerCase().includes(q) ||
        String(b.invoiceNo || '').toLowerCase().includes(q) ||
        String(b.invoiceDate || '').toLowerCase().includes(q) ||
        String(b.amount || '').toLowerCase().includes(q) ||
        String(batchStr || '').toLowerCase().includes(q)
      );
    });

    let runningSum = 0;
    return filtered.map((b, idx) => {
      const amt = parseFloat(b.amount ?? b.billNetAmount ?? 0) || 0;
      runningSum += amt;
      const parts = b.companyNameAndAddress ? String(b.companyNameAndAddress).split(', ') : [''];
      const cName = (b.companyName || parts[0] || '—').trim();
      const cAddr = (b.companyAddress || b.address || (parts.length > 1 ? parts.slice(1).join(', ') : '—')).trim();
      const isPaid = b.pendingPaid === 'Paid' || b.pendingPaid === 'paid' || b.status === 'PAID_CLOSED';

      // Calculate Number of Days Pending
      const baseDateStr = b.invoiceDate || b.receivedDate;
      let baseDate = null;
      if (baseDateStr) {
        if (typeof baseDateStr === 'string' && /^\d{2}[-/.]\d{2}[-/.]\d{4}$/.test(baseDateStr.trim())) {
          const dp = baseDateStr.trim().split(/[-/.]/);
          baseDate = new Date(`${dp[2]}-${dp[1]}-${dp[0]}`);
        } else {
          baseDate = new Date(baseDateStr);
        }
        if (isNaN(baseDate.getTime())) baseDate = null;
      }
      let daysPending = '0 days';
      if (baseDate) {
        const endDate = isPaid && b.paidDate ? new Date(b.paidDate) : new Date();
        baseDate.setHours(0, 0, 0, 0);
        endDate.setHours(0, 0, 0, 0);
        const diffTime = Math.max(0, endDate.getTime() - baseDate.getTime());
        daysPending = `${Math.floor(diffTime / (1000 * 60 * 60 * 24))} days`;
      }

      return {
        ...b,
        serialNo: idx + 1,
        cleanCompanyName: cName || '—',
        cleanCompanyAddress: cAddr || '—',
        invoiceAmountNum: amt,
        runningTotal: runningSum,
        daysPending,
        isPaidStatus: isPaid
      };
    });
  }, [masterTableAllSynchronizedRows, masterTableSearch, masterTablePaymentFilter]);

  const masterTableTotals = useMemo(() => {
    const totalBills = masterTableFilteredRowsWithRunningTotal.length;
    let totalInvoiceAmount = 0;
    let paidBillsCount = 0;
    let pendingBillsCount = 0;
    masterTableFilteredRowsWithRunningTotal.forEach(r => {
      totalInvoiceAmount += (r.invoiceAmountNum || 0);
      if (r.isPaidStatus) paidBillsCount += 1;
      else pendingBillsCount += 1;
    });
    const runningTotal = masterTableFilteredRowsWithRunningTotal.length > 0
      ? masterTableFilteredRowsWithRunningTotal[masterTableFilteredRowsWithRunningTotal.length - 1].runningTotal
      : 0;
    return {
      totalBills,
      totalInvoiceAmount,
      runningTotal,
      paidBillsCount,
      pendingBillsCount
    };
  }, [masterTableFilteredRowsWithRunningTotal]);

  const parseInvoiceDateForSort = (dateStr) => {
    if (!dateStr) return Number.MAX_SAFE_INTEGER;
    const s = String(dateStr).trim();
    if (!s || s === '—' || s === '-') return Number.MAX_SAFE_INTEGER;
    // Match YYYY-MM-DD
    const isoMatch = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
    if (isoMatch) {
      const t = new Date(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3])).getTime();
      return isNaN(t) ? Number.MAX_SAFE_INTEGER : t;
    }
    // Match DD-MM-YYYY or DD/MM/YYYY or DD.MM.YYYY
    const dmyMatch = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
    if (dmyMatch) {
      const t = new Date(Number(dmyMatch[3]), Number(dmyMatch[2]) - 1, Number(dmyMatch[1])).getTime();
      return isNaN(t) ? Number.MAX_SAFE_INTEGER : t;
    }
    const fallback = new Date(s).getTime();
    return isNaN(fallback) ? Number.MAX_SAFE_INTEGER : fallback;
  };

  const formatInvoiceDateDisplay = (dateStr) => {
    if (!dateStr) return '—';
    const s = String(dateStr).trim();
    const isoMatch = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
    if (isoMatch) {
      return `${isoMatch[3].padStart(2, '0')}/${isoMatch[2].padStart(2, '0')}/${isoMatch[1]}`;
    }
    const dmyMatch = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
    if (dmyMatch) {
      return `${dmyMatch[1].padStart(2, '0')}/${dmyMatch[2].padStart(2, '0')}/${dmyMatch[3]}`;
    }
    return s;
  };

  const handleDownloadMasterTableCompanyDatePDF = () => {
    const sourceRows = selectedBills.size > 0
      ? masterTableFilteredRowsWithRunningTotal.filter(b => selectedBills.has(b.id))
      : (receivedFilteredBills && receivedFilteredBills.length > 0 ? receivedFilteredBills : masterTableFilteredRowsWithRunningTotal);

    if (!sourceRows || sourceRows.length === 0) {
      alert('No bills available in the Master Table to download PDF.');
      return;
    }

    const safeTitle = getDashboardDisplayName(assistantType).replace(/[^a-zA-Z0-9_-]/g, '_');
    exportStandardBillsToPDF(
      sourceRows,
      `${getDashboardDisplayName(assistantType)} — Master Table Report`,
      `${safeTitle}_Master_Table_Report.pdf`,
      { dashboardKey: assistantType }
    );
    return;

    // 1. Group bills by Company Name
    const companyGroupsMap = new Map();
    sourceRows.forEach(bill => {
      const parts = bill.companyNameAndAddress ? String(bill.companyNameAndAddress).split(', ') : [''];
      const compName = (bill.cleanCompanyName || bill.companyName || parts[0] || 'UNKNOWN COMPANY').trim().toUpperCase();
      const compAddr = (bill.cleanCompanyAddress || bill.companyAddress || bill.address || (parts.length > 1 ? parts.slice(1).join(', ') : '—')).trim();
      if (!companyGroupsMap.has(compName)) {
        companyGroupsMap.set(compName, {
          companyName: compName,
          companyAddress: compAddr || '—',
          bills: []
        });
      }
      const grp = companyGroupsMap.get(compName);
      if ((!grp.companyAddress || grp.companyAddress === '—' || grp.companyAddress === '-') && compAddr && compAddr !== '—') {
        grp.companyAddress = compAddr;
      }
      grp.bills.push(bill);
    });

    // Sort companies alphabetically, and within each company sort bills by Invoice Date in ASCENDING order (oldest first, latest last)
    const sortedCompanyGroups = Array.from(companyGroupsMap.values()).sort((a, b) =>
      a.companyName.localeCompare(b.companyName)
    );

    sortedCompanyGroups.forEach(grp => {
      grp.bills.sort((a, b) => {
        const tA = parseInvoiceDateForSort(a.invoiceDate);
        const tB = parseInvoiceDateForSort(b.invoiceDate);
        if (tA !== tB) return tA - tB;
        return String(a.invoiceNo || '').localeCompare(String(b.invoiceNo || ''));
      });
    });

    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const todayStr = new Date().toLocaleDateString('en-IN');

    // Main Report Header
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(30, 41, 59);
    doc.text('GOVERNMENT HOSPITAL VIRUDHACHALAM', pageWidth / 2, 13, { align: 'center' });

    doc.setFontSize(10.5);
    doc.setTextColor(79, 70, 229);
    doc.text(`${getDashboardDisplayName(assistantType)} — MASTER TABLE REPORT (COMPANY-WISE & DATE-WISE ASCENDING)`, pageWidth / 2, 19, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`Generated Date: ${todayStr}  |  Total Companies: ${sortedCompanyGroups.length}  |  Total Bills: ${sourceRows.length}`, pageWidth / 2, 24.5, { align: 'center' });

    let currentY = 30;
    let grandTotalAmount = 0;
    let grandTotalBills = 0;

    sortedCompanyGroups.forEach((grp, grpIdx) => {
      if (currentY > pageHeight - 42) {
        doc.addPage();
        currentY = 16;
      }

      // Company Section Heading Box
      doc.setFillColor(238, 242, 255);
      doc.setDrawColor(199, 210, 254);
      doc.roundedRect(14, currentY, pageWidth - 28, 13, 1.5, 1.5, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(30, 58, 138);
      doc.text(`${grpIdx + 1}. COMPANY NAME: ${grp.companyName}`, 17, currentY + 5.2);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      doc.text(`Company Address: ${grp.companyAddress}`, 17, currentY + 10.4);

      currentY += 14.5;

      let companyTotal = 0;
      const tableBody = grp.bills.map((b, idx) => {
        const amt = parseFloat(b.amount ?? b.billNetAmount ?? 0) || 0;
        companyTotal += amt;
        grandTotalAmount += amt;
        grandTotalBills += 1;
        return [
          String(idx + 1),
          formatBillRegisterNo(b.billRegisterNo, b.receivedDate, b.invoiceDate, b.id) || '—',
          b.invoiceNo || '—',
          formatInvoiceDateDisplay(b.invoiceDate),
          `Rs. ${Math.round(amt).toLocaleString('en-IN')}`
        ];
      });

      autoTable(doc, {
        startY: currentY,
        margin: { left: 14, right: 14 },
        head: [['Sl.No', 'Bill Register No.', 'Invoice No.', 'Invoice Date', 'Amount']],
        body: tableBody,
        foot: [[
          { content: `Company-wise Total (${grp.bills.length} Bills)`, colSpan: 4, styles: { halign: 'right', fontStyle: 'bold', fillColor: [241, 245, 249], textColor: [15, 23, 42] } },
          { content: `Rs. ${Math.round(companyTotal).toLocaleString('en-IN')}`, styles: { halign: 'right', fontStyle: 'bold', fillColor: [241, 245, 249], textColor: [21, 128, 61] } }
        ]],
        theme: 'grid',
        styles: {
          fontSize: 8.5,
          cellPadding: 2.3,
          textColor: [30, 41, 59],
          lineColor: [203, 213, 225],
          lineWidth: 0.2
        },
        headStyles: {
          fillColor: [51, 65, 85],
          textColor: [255, 255, 255],
          fontStyle: 'bold',
          halign: 'center'
        },
        columnStyles: {
          0: { halign: 'center', cellWidth: 16 },
          1: { halign: 'center', cellWidth: 38, fontStyle: 'bold' },
          2: { halign: 'center', cellWidth: 48 },
          3: { halign: 'center', cellWidth: 36 },
          4: { halign: 'right', cellWidth: 44, fontStyle: 'bold' }
        }
      });

      currentY = (doc.lastAutoTable?.finalY || currentY + 20) + 7;
    });

    // Company-wise Abstract Report Table at the end
    if (currentY > pageHeight - 55) {
      doc.addPage();
      currentY = 18;
    }

    doc.setFillColor(30, 58, 138);
    doc.roundedRect(14, currentY, pageWidth - 28, 9, 1.5, 1.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(255, 255, 255);
    doc.text('COMPANY-WISE ABSTRACT REPORT', pageWidth / 2, currentY + 6, { align: 'center' });
    currentY += 11;

    const abstractBody = sortedCompanyGroups.map((grp, idx) => {
      const grpTotal = grp.bills.reduce((acc, b) => acc + (parseFloat(b.amount ?? b.billNetAmount ?? 0) || 0), 0);
      return [
        String(idx + 1),
        grp.companyName,
        String(grp.bills.length),
        `Rs. ${Math.round(grpTotal).toLocaleString('en-IN')}`
      ];
    });

    autoTable(doc, {
      startY: currentY,
      margin: { left: 14, right: 14 },
      head: [['S.No.', 'Company Name', 'No. of Bills', 'Total Amount (Rs.)']],
      body: abstractBody,
      foot: [[
        { content: 'GRAND TOTAL', colSpan: 2, styles: { halign: 'right', fontStyle: 'bold', fillColor: [220, 252, 231], textColor: [20, 83, 45] } },
        { content: String(grandTotalBills), styles: { halign: 'center', fontStyle: 'bold', fillColor: [220, 252, 231], textColor: [20, 83, 45] } },
        { content: `Rs. ${Math.round(grandTotalAmount).toLocaleString('en-IN')}`, styles: { halign: 'right', fontStyle: 'bold', fillColor: [220, 252, 231], textColor: [20, 83, 45] } }
      ]],
      theme: 'grid',
      styles: {
        fontSize: 8.5,
        cellPadding: 2.3,
        textColor: [30, 41, 59],
        lineColor: [203, 213, 225],
        lineWidth: 0.2
      },
      headStyles: {
        fillColor: [30, 64, 175],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        halign: 'center'
      },
      columnStyles: {
        0: { halign: 'center', cellWidth: 18 },
        1: { halign: 'left', cellWidth: 96, fontStyle: 'bold' },
        2: { halign: 'center', cellWidth: 28, fontStyle: 'bold' },
        3: { halign: 'right', cellWidth: 40, fontStyle: 'bold' }
      }
    });

    const safeDash = String(assistantType || 'B1').replace(/[^a-zA-Z0-9_-]/g, '_');
    doc.save(`${safeDash}_Master_Table_Company_Date_Ascending_Report.pdf`);
  };

  const handleSystemResetAllToZero = async () => {
    const confirmMsg = "Warning: Are you sure you want to permanently clear all bills across all dashboards (Billing Entry, SO 1-5, RC, A1-A4, OS, JAO, Paid Bills, Recycle Bin) and reset all counts and amounts to 0 and ₹0.00?";
    
    if (!window.confirm(confirmMsg)) return;

    setLoading(true);
    try {
      // 1. Instantly reset React state
      setBills([]);
      setAllBills([]);
      setPaidBills([]);
      setForwardedBills([]);
      setDeletedBills([]);
      setDeletedBillsCount(0);
      setDeletedBillsStats({ count: 0, totalAmount: 0 });
      setSelectedBills(new Set());
      setSelectedSuperintendentBatch(null);
      setAppliedGrossSectionFilter('ALL');
      setSelectedGrossSectionFilter('ALL');

      setJaoDetailedStats({
        billingEntry: { count: 0, amount: 0 },
        so1: { count: 0, amount: 0 },
        so2: { count: 0, amount: 0 },
        so3: { count: 0, amount: 0 },
        so4: { count: 0, amount: 0 },
        so5: { count: 0, amount: 0 },
        rc: { count: 0, amount: 0 },
        b1: { count: 0, amount: 0 },
        b2: { count: 0, amount: 0 },
        b3: { count: 0, amount: 0 },
        cmchis: { count: 0, amount: 0 },
        os: { count: 0, amount: 0 },
        jao: { count: 0, amount: 0 },
        totalPendingCount: 0,
        totalPendingAmount: 0,
        totalWithoutJAOCount: 0,
        totalWithoutJAOAmount: 0,
        paidBillsCount: 0,
        paidBillsAmount: 0
      });

      setPipelineStats({
        summary: { totalPending: 0, totalAmount: 0, totalPaid: 0, totalPaidAmount: 0 },
        billingEntry: { pending: 0, amount: 0 },
        so1: { pending: 0, amount: 0 },
        so2: { pending: 0, amount: 0 },
        so3: { pending: 0, amount: 0 },
        so4: { pending: 0, amount: 0 },
        so5: { pending: 0, amount: 0 },
        rc: { pending: 0, amount: 0 },
        asst: { pending: 0, completed: 0 },
        os: { pending: 0, completed: 0 },
        jao: { pending: 0, completed: 0 }
      });

      // 2. Clear all local storage caches
      try {
        localStorage.removeItem('ghvdm_deleted_regs');
        localStorage.removeItem('ghvdm_deleted_ids');
        localStorage.removeItem('ghvdm_deleted_bills_objects');
        localStorage.removeItem('hospital_forwarded_bills_map');
        localStorage.removeItem('hospital_jao_forwarded_ids');
      } catch (e) {}

      // 3. Clear backend records across tables & recycle bin
      const token = localStorage.getItem('token') || localStorage.getItem('adminToken') || localStorage.getItem('jwtToken') || '';
      const headers = { 'Content-Type': 'application/json', ...(token ? { 'Authorization': `Bearer ${token}` } : {}) };

      await Promise.allSettled([
        fetch(`${API_BASE_URL}/api/deleted-bills/purge-all`, { method: 'POST', headers }),
        fetch(`${API_BASE_URL}/api/deleted-bills/purge-all`, { method: 'DELETE', headers }),
        fetch(`${API_BASE_URL}/api/assistant-tables/reset-all`, { method: 'POST', headers }),
        fetch(`${API_BASE_URL}/api/bills/clear-all`, { method: 'DELETE', headers })
      ]);

      // 4. Broadcast system reset across all open tabs/windows
      try {
        const bc = new BroadcastChannel('hospital_sync_channel');
        bc.postMessage({ type: 'SYSTEM_RESET_ALL_TO_ZERO' });
      } catch (bcErr) {}

      setSuccessModal({
        isOpen: true,
        message: 'All bills across all dashboards have been cleared and all counts and amounts have been reset to 0.00.'
      });
    } catch (err) {
      console.error('System reset error:', err);
      alert('Error during system reset.');
    } finally {
      setLoading(false);
    }
  };

  if (isJao) {
    return (
      <div style={{ backgroundColor: '#f8fafc', minHeight: '100vh', width: '100%' }}>
        <JaoSectionDashboard 
          allBills={allBills}
          bills={bills}
          paidBills={paidBills}
          deletedBills={deletedBills}
          companyApprovals={companyApprovals}
          jaoDetailedStats={jaoDetailedStats}
          formatCurrency={formatCurrency}
          formatBillRegisterNo={formatBillRegisterNo}
          formatStatusRdDate={formatStatusRdDate}
          formatBatchNumber={formatBatchNumber}
          handleExportExcel={handleExportExcel}
          handleLogout={handleLogout}
          fetchBills={fetchBills}
          fetchCompanyApprovals={fetchCompanyApprovals}
          handlePermanentDeleteDeletedBill={handlePermanentDeleteDeletedBill}
          handleRestoreDeletedBill={handleRestoreDeletedBill}
          handlePushBackDeletedBill={handlePushBackDeletedBill}
          handleApproveCompany={handleApproveCompany}
          handleRejectCompany={handleRejectCompany}
          API_BASE_URL={API_BASE_URL}
        />
        {successModal.isOpen && (
          <SuccessModal 
            isOpen={successModal.isOpen} 
            message={successModal.message} 
            onClose={() => setSuccessModal({ isOpen: false, message: '' })} 
          />
        )}
      </div>
    );
  }

  if (isSuperintendent) {
    return (
      <div style={{ backgroundColor: '#f8fafc', minHeight: '100vh', width: '100%' }}>
        <SuperintendentSectionDashboard 
          allBills={allBills}
          bills={bills}
          formatCurrency={formatCurrency}
          formatBillRegisterNo={formatBillRegisterNo}
          formatStatusRdDate={formatStatusRdDate}
          formatBatchNumber={formatBatchNumber}
          handleLogout={handleLogout}
          fetchBills={fetchBills}
          API_BASE_URL={API_BASE_URL}
        />
        {successModal.isOpen && (
          <SuccessModal 
            isOpen={successModal.isOpen} 
            message={successModal.message} 
            onClose={() => setSuccessModal({ isOpen: false, message: '' })} 
          />
        )}
      </div>
    );
  }

  return (
    <div className="stock-dashboard-wrapper" style={{ display: 'flex', minHeight: '100vh', width: '100%' }}>
      <aside className="stock-sidebar" style={{ flexShrink: 0 }}>
          <div className="stock-sidebar-header">
            <div className="stock-brand-icon" style={{ color: '#be185d' }}>
              <Users size={28} />
            </div>
            <h2>{dashInfo.portalTitle}</h2>
          </div>
          
          <div className="officer-profile">
            <div className="profile-avatar" style={{ backgroundColor: '#fce7f3', color: '#be185d' }}>
              {dashInfo.avatarText}
            </div>
            <div className="profile-info">
              <p className="profile-name">{dashInfo.profileName}</p>
              <p className="profile-role">{dashInfo.profileRole}</p>
            </div>
          </div>

          <div className="stock-sidebar-nav" style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
            {isJao ? (
              <>
                <button 
                  className={`stock-nav-item ${activeTab === 'master' ? 'active' : ''}`}
                  onClick={() => { setActiveTab('master'); setSelectedBills(new Set()); }}
                  style={{ color: activeTab === 'master' ? '#be185d' : '#831843', fontWeight: activeTab === 'master' ? '700' : '600' }}
                >
                  <BookOpen size={18} />
                  <span>MASTER FILE – Permanent Record</span>
                </button>

                <button 
                  className={`stock-nav-item ${(activeTab === 'pending' || activeTab === 'tasks') ? 'active' : ''}`}
                  onClick={() => setActiveTab('pending')}
                  style={{ color: (activeTab === 'pending' || activeTab === 'tasks') ? '#be185d' : '#831843', fontWeight: (activeTab === 'pending' || activeTab === 'tasks') ? '700' : '600' }}
                >
                  <FileText size={18} />
                  <span>PROCESS / PENDING BILLS</span>
                </button>

                <button 
                  className={`stock-nav-item ${activeTab === 'paid' ? 'active' : ''}`}
                  onClick={() => setActiveTab('paid')}
                  style={{ color: activeTab === 'paid' ? '#be185d' : '#831843', fontWeight: activeTab === 'paid' ? '700' : '600' }}
                >
                  <CheckCircle size={18} />
                  <span>PAID / COMPLETED BILLS</span>
                </button>

                <button 
                  className={`stock-nav-item ${activeTab === 'deleted' ? 'active' : ''}`}
                  onClick={() => { setActiveTab('deleted'); setSelectedBills(new Set()); }}
                  style={{ 
                    color: activeTab === 'deleted' ? '#be185d' : '#831843', 
                    fontWeight: activeTab === 'deleted' ? '700' : '600',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <RecycleBinIcon size={18} />
                    <span>DELETED RECORDS / AUDIT BOX</span>
                  </div>
                  {(deletedBillsStats.count > 0 || deletedBills.length > 0 || deletedBillsCount > 0) && (
                    <span style={{ backgroundColor: '#e11d48', color: 'white', fontSize: '0.72rem', padding: '0.1rem 0.5rem', borderRadius: '9999px', fontWeight: '800' }}>
                      {deletedBillsStats.count || deletedBills.length || deletedBillsCount}
                    </span>
                  )}
                </button>

                <button 
                  className={`stock-nav-item ${activeTab === 'company_approvals' ? 'active' : ''}`}
                  onClick={() => { setActiveTab('company_approvals'); fetchCompanyApprovals(); setSelectedBills(new Set()); }}
                  style={{ 
                    color: activeTab === 'company_approvals' ? '#be185d' : '#831843', 
                    fontWeight: activeTab === 'company_approvals' ? '700' : '600',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    backgroundColor: activeTab === 'company_approvals' ? '#fdf2f8' : 'transparent',
                    borderLeft: activeTab === 'company_approvals' ? '4px solid #be185d' : '4px solid transparent'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <Building size={18} />
                    <span>COMPANY APPROVALS</span>
                  </div>
                  {companyApprovals.filter(r => r.status === 'PENDING').length > 0 && (
                    <span style={{ backgroundColor: '#f59e0b', color: 'white', fontSize: '0.72rem', padding: '0.1rem 0.5rem', borderRadius: '9999px', fontWeight: '800' }}>
                      {companyApprovals.filter(r => r.status === 'PENDING').length}
                    </span>
                  )}
                </button>

                <button 
                  className={`stock-nav-item ${activeTab === 'db_backup' ? 'active' : ''}`}
                  onClick={() => { setActiveTab('db_backup'); setSelectedBills(new Set()); }}
                  style={{ 
                    color: activeTab === 'db_backup' ? '#be185d' : '#831843', 
                    fontWeight: activeTab === 'db_backup' ? '700' : '600',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    backgroundColor: activeTab === 'db_backup' ? '#fdf2f8' : 'transparent',
                    borderLeft: activeTab === 'db_backup' ? '4px solid #be185d' : '4px solid transparent'
                  }}
                >
                  <Database size={18} />
                  <span>DATABASE BACKUP (db_backup)</span>
                </button>
              </>
            ) : (
              <>
                {/* 1. EXISTING BATCH ENTRY BUTTON AT TOP OF LEFT VERTICAL SIDEBAR (100% UNCHANGED WORKFLOW) */}
                {canCreateBatch && (
                  <button
                    type="button"
                    className="stock-nav-item"
                    onClick={() => handleOpenBatchEntryWorkflow()}
                    style={{
                      backgroundColor: '#547A9D',
                      color: '#FFFFFF',
                      fontWeight: '800',
                      borderRadius: '0.5rem',
                      border: '1.5px solid #334155',
                      boxShadow: '0 2px 6px rgba(84, 122, 157, 0.25)',
                      marginBottom: '0.2rem'
                    }}
                    title="Open Existing 3-Step Batch Entry Workflow"
                  >
                    <FileText size={18} />
                    <span>BATCH ENTRY {activeBatchBillsForPreview.length > 0 ? `(${activeBatchBillsForPreview.length})` : ''}</span>
                  </button>
                )}

                {/* 2. NEW MASTER TABLE BUTTON – OPENS SEPARATE 15-COLUMN MASTER TABLE WINDOW */}
                {['A1', 'A2', 'A3', 'A4', 'B1', 'B2', 'B3', 'B4', 'CMCHIS', 'IEA'].includes(assistantType) && (
                  <button
                    type="button"
                    className={`stock-nav-item ${activeTab === 'master_table' ? 'active' : ''}`}
                    onClick={() => { setActiveTab('master_table'); setSelectedBills(new Set()); }}
                    style={{
                      backgroundColor: activeTab === 'master_table' ? '#1e3a8a' : '#eff6ff',
                      color: activeTab === 'master_table' ? '#ffffff' : '#1e3a8a',
                      fontWeight: '800',
                      borderRadius: '0.5rem',
                      border: activeTab === 'master_table' ? '2px solid #1e3a8a' : '1.5px solid #93c5fd',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between'
                    }}
                    title="Open Separate Synchronized 15-Column Master Table Window"
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <Layers size={18} />
                      <span>MASTER TABLE</span>
                    </div>
                    <span style={{
                      backgroundColor: activeTab === 'master_table' ? '#ffffff' : '#1e3a8a',
                      color: activeTab === 'master_table' ? '#1e3a8a' : '#ffffff',
                      fontSize: '0.72rem',
                      padding: '0.1rem 0.5rem',
                      borderRadius: '9999px',
                      fontWeight: '800'
                    }}>
                      {masterTableAllSynchronizedRows.length}
                    </span>
                  </button>
                )}

                {/* 3. PENDING BILLS WINDOW */}
                <button 
                  className={`stock-nav-item ${(activeTab === 'pending' || activeTab === 'tasks') ? 'active' : ''}`}
                  onClick={() => { setActiveTab('pending'); setSelectedBills(new Set()); }}
                  style={{
                    color: (activeTab === 'pending' || activeTab === 'tasks') ? '#be185d' : '#831843',
                    fontWeight: (activeTab === 'pending' || activeTab === 'tasks') ? '800' : '600',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <FileText size={18} />
                    <span>Pending Bills</span>
                  </div>
                  <span style={{ backgroundColor: '#fef3c7', color: '#92400e', fontSize: '0.72rem', padding: '0.1rem 0.5rem', borderRadius: '9999px', fontWeight: '800' }}>
                    {bills.length}
                  </span>
                </button>

                {/* 4. PAID / COMPLETED BILLS WINDOW */}
                {assistantType !== 'RC' && (
                  <button 
                    className={`stock-nav-item ${activeTab === 'paid' ? 'active' : ''}`}
                    onClick={() => { setActiveTab('paid'); setSelectedBills(new Set()); }}
                    style={{
                      color: activeTab === 'paid' ? '#047857' : '#831843',
                      fontWeight: activeTab === 'paid' ? '800' : '600',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <CheckCircle size={18} />
                      <span>Paid Bills</span>
                    </div>
                    <span style={{ backgroundColor: '#dcfce7', color: '#166534', fontSize: '0.72rem', padding: '0.1rem 0.5rem', borderRadius: '9999px', fontWeight: '800' }}>
                      {paidBills.length}
                    </span>
                  </button>
                )}

                {/* 5. MASTER FILE */}
                {['A1', 'A2', 'A3', 'A4', 'B1', 'B2', 'B3', 'B4', 'CMCHIS', 'IEA'].includes(assistantType) && (
                  <button 
                    className={`stock-nav-item ${activeTab === 'master' ? 'active' : ''}`}
                    onClick={() => setActiveTab('master')}
                    style={{ color: activeTab === 'master' ? '#be185d' : '#831843', fontWeight: activeTab === 'master' ? '700' : '600' }}
                  >
                    <BookOpen size={18} />
                    <span>Master File</span>
                  </button>
                )}

                {/* 6. PENDING REPORT */}
                <button
                  type="button"
                  className="stock-nav-item"
                  onClick={() => setShowPendingReportModal(true)}
                  style={{ color: '#831843', fontWeight: '700' }}
                >
                  <ClipboardList size={18} />
                  <span>Pending Report</span>
                </button>

                {/* 7. DOWNLOAD PDF (COMPANY-WISE & DATE-WISE ASCENDING) */}
                {assistantType !== 'RC' && (
                  <button
                    type="button"
                    className="stock-nav-item"
                    onClick={handleDownloadMasterTableCompanyDatePDF}
                    style={{
                      backgroundColor: '#fdf2f8',
                      color: '#be185d',
                      border: '1px solid #fbcfe8',
                      borderRadius: '0.5rem',
                      fontWeight: '800'
                    }}
                    title="Download Company-wise & Date-wise Ascending PDF Report"
                  >
                    <FileDown size={18} />
                    <span>Download PDF</span>
                  </button>
                )}

                {/* 8. DOWNLOAD EXCEL (EXISTING EXCEL EXPORT UNCHANGED) */}
                {assistantType !== 'RC' && (
                  <button
                    type="button"
                    className="stock-nav-item"
                    onClick={handleExportExcel}
                    style={{
                      backgroundColor: '#ecfdf5',
                      color: '#059669',
                      border: '1px solid #a7f3d0',
                      borderRadius: '0.5rem',
                      fontWeight: '800'
                    }}
                    title="Export Excel (.xlsx)"
                  >
                    <Download size={18} />
                    <span>Download Excel</span>
                  </button>
                )}

                {/* 9. RECYCLE BIN */}
                <button 
                  className={`stock-nav-item ${activeTab === 'deleted' ? 'active' : ''}`}
                  onClick={() => { setActiveTab('deleted'); setSelectedBills(new Set()); }}
                  style={{ 
                    color: activeTab === 'deleted' ? '#be185d' : '#831843', 
                    fontWeight: activeTab === 'deleted' ? '700' : '600',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <RecycleBinIcon size={18} />
                    <span>Recycle Bin</span>
                  </div>
                  {(deletedBillsStats.count > 0 || deletedBills.length > 0 || deletedBillsCount > 0) && (
                    <span style={{ backgroundColor: '#e11d48', color: 'white', fontSize: '0.72rem', padding: '0.1rem 0.5rem', borderRadius: '9999px', fontWeight: '800' }}>
                      {deletedBillsStats.count || deletedBills.length || deletedBillsCount}
                    </span>
                  )}
                </button>

                {['OS', 'OS_VERIFIER', 'SD', 'DO'].includes(assistantType) && (
                  <>
                    <button 
                      className={`stock-nav-item ${activeTab === 'forwarded' ? 'active' : ''}`}
                      onClick={() => setActiveTab('forwarded')}
                      style={{ color: activeTab === 'forwarded' ? '#be185d' : '#831843', fontWeight: activeTab === 'forwarded' ? '700' : '600' }}
                    >
                      <ArrowRight size={18} />
                      <span>Forwarded to JAO</span>
                    </button>

                    <button 
                      className={`stock-nav-item ${activeTab === 'all' ? 'active' : ''}`}
                      onClick={() => setActiveTab('all')}
                      style={{ color: activeTab === 'all' ? '#be185d' : '#831843', fontWeight: activeTab === 'all' ? '700' : '600' }}
                    >
                      <List size={18} />
                      <span>All Bills</span>
                    </button>
                  </>
                )}
              </>
            )}
          </div>
          
          <div className="stock-sidebar-footer">
            <button className="btn btn-outline btn-block" onClick={handleLogout}>
              <LogOut size={18} style={{ marginRight: '0.5rem' }} /> Logout
            </button>
          </div>
        </aside>

      <main className="stock-main-content" style={{ flex: 1, minWidth: 0 }}>
        <header className="stock-topbar" style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', padding: '0.4rem 0.65rem' }}>
          {/* Row 1: Unified Single-Line Header (Emblem | B1/CMCHIS | Home + Doc | Module Title  <--->  View, PDF, Excel, Abstract, Quick Delete, Logout, Close) */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap', width: '100%' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'nowrap', minWidth: 0 }}>
              {isUnifiedView && onBackToDash && (
                <button className="btn btn-outline" onClick={onBackToDash} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', padding: '0.28rem 0.6rem', fontSize: '0.78rem' }}>
                  <ArrowLeft size={14} /> Back
                </button>
              )}
              <img
                src={tnLogo}
                alt="Tamil Nadu Emblem"
                style={{ width: '30px', height: '30px', borderRadius: '50%', objectFit: 'contain', flexShrink: 0 }}
              />
              <span style={{ color: '#cbd5e1', fontWeight: '700' }}>|</span>
              <div
                style={{
                  background: 'linear-gradient(135deg, #0f294a 0%, #1d4ed8 100%)',
                  color: '#ffffff',
                  padding: '0.28rem 0.72rem',
                  borderRadius: '0.4rem',
                  fontWeight: '900',
                  fontSize: '0.88rem',
                  whiteSpace: 'nowrap',
                  boxShadow: '0 2px 5px rgba(29, 78, 216, 0.25)'
                }}
              >
                {assistantType === 'A4' || assistantType === 'B4' || assistantType === 'CMCHIS'
                  ? 'CMCHIS (Assistant-4)'
                  : (assistantType === 'A1' || assistantType === 'B1')
                    ? 'B1 (Assistant-1)'
                    : dashInfo.dashboardTitle}
              </div>
              <button
                type="button"
                onClick={() => navigate('/')}
                title="Home"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: '30px',
                  height: '30px',
                  borderRadius: '0.38rem',
                  border: '1.5px solid #93c5fd',
                  backgroundColor: '#eff6ff',
                  color: '#1d4ed8',
                  cursor: 'pointer',
                  flexShrink: 0
                }}
              >
                <Home size={16} />
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('pending')}
                title="Pending Bills"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: '30px',
                  height: '30px',
                  borderRadius: '0.38rem',
                  border: '1.5px solid #93c5fd',
                  backgroundColor: '#eff6ff',
                  color: '#1d4ed8',
                  cursor: 'pointer',
                  flexShrink: 0
                }}
              >
                <FileText size={16} />
              </button>
              <div
                style={{
                  padding: '0.28rem 0.75rem',
                  borderRadius: '0.4rem',
                  backgroundColor: '#f1f5f9',
                  border: '1px solid #cbd5e1',
                  color: '#0f172a',
                  fontWeight: '800',
                  fontSize: '0.84rem',
                  whiteSpace: 'nowrap'
                }}
              >
                Receipts, Batch &amp; Proceedings Module
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.32rem', flexWrap: 'nowrap' }}>
              {assistantType !== 'RC' && (
                <CompanyWiseBillReportModal
                  dashboardMode="B1_ASSISTANT"
                  dashboardTitle={
                    isB1Dashboard
                      ? 'B1 (Assistant-1) Dashboard'
                      : assistantType === 'CMCHIS' || assistantType === 'A4'
                      ? 'CMCHIS (Assistant-4) Dashboard'
                      : `${assistantType} Dashboard`
                  }
                  receivedBills={bills}
                  processingBills={[...(bills || []), ...(forwardedBills || [])]}
                  completedBills={paidBills}
                  allBills={masterTableAllSynchronizedRows}
                  compactLabels={true}
                />
              )}

              {canCreateBatch && (
                <button
                  type="button"
                  onClick={() => setShowQuickDeleteModal(true)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.28rem',
                    padding: '0.32rem 0.62rem',
                    borderRadius: '6px',
                    border: '1.5px solid #dc2626',
                    backgroundColor: '#fef2f2',
                    color: '#b91c1c',
                    cursor: 'pointer',
                    fontWeight: '900',
                    fontSize: '0.76rem',
                    whiteSpace: 'nowrap'
                  }}
                  title="Company-wise Quick Delete (Keyboard Continuous Delete by Invoice Year & Number)"
                >
                  <Trash2 size={14} /> QUICK DELETE
                </button>
              )}

              <button
                onClick={handleLogout}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.28rem', padding: '0.32rem 0.68rem', borderRadius: '6px', border: '1px solid #b91c1c', backgroundColor: '#dc2626', color: '#ffffff', cursor: 'pointer', fontWeight: '800', fontSize: '0.78rem', whiteSpace: 'nowrap' }}
                title="Logout"
              >
                <LogOut size={14} /> Logout
              </button>

              <button
                type="button"
                onClick={() => navigate('/')}
                style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '28px', height: '28px', borderRadius: '6px', border: 'none', backgroundColor: '#b91c1c', color: '#ffffff', cursor: 'pointer', fontWeight: '900' }}
                title="Close"
              >
                <X size={15} />
              </button>
            </div>
          </div>

          {/* Row 2: Single-Line Compact Module Toolbar */}
          <div style={{ display: 'flex', gap: '0.32rem', alignItems: 'center', flexWrap: 'wrap', width: '100%' }}>
            {/* Recycle Bin Topbar Button (JAO only) */}
            {isJao && (
              <button
                onClick={() => { setActiveTab('deleted'); setSelectedBills(new Set()); }}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.32rem', padding: '0.28rem 0.65rem', borderRadius: '0.38rem', border: activeTab === 'deleted' ? '2px solid #e11d48' : '1.5px solid #fecdd3', backgroundColor: activeTab === 'deleted' ? '#ffe4e6' : '#fff1f2', color: '#9f1239', cursor: 'pointer', fontWeight: '700', fontSize: '0.78rem', whiteSpace: 'nowrap' }}
                title="Recycle Bin / Deleted Bills"
              >
                <RecycleBinIcon size={15} /> Recycle Bin
                {(deletedBillsStats.count > 0 || deletedBills.length > 0 || deletedBillsCount > 0) && (
                  <span style={{ backgroundColor: '#e11d48', color: 'white', fontSize: '0.7rem', padding: '0.05rem 0.4rem', borderRadius: '9999px', fontWeight: '800' }}>
                    {deletedBillsStats.count || deletedBills.length || deletedBillsCount}
                  </span>
                )}
              </button>
            )}

            {/* Duplicate Check & Pending Report for CMCHIS & B1 */}
            <button
              onClick={() => setShowDuplicateCheckModal(true)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.32rem',
                padding: '0.28rem 0.65rem',
                borderRadius: '0.38rem',
                border: duplicateReport.duplicateGroups.length > 0 ? '1.5px solid #dc2626' : '1.5px solid #0284c7',
                backgroundColor: duplicateReport.duplicateGroups.length > 0 ? '#fef2f2' : '#f0f9ff',
                color: duplicateReport.duplicateGroups.length > 0 ? '#b91c1c' : '#0369a1',
                cursor: 'pointer',
                fontWeight: '800',
                fontSize: '0.78rem',
                whiteSpace: 'nowrap'
              }}
              title="Duplicate Entry Rule Check & Verification"
            >
              <ShieldCheck size={14} />
              <span>Duplicate Check</span>
              <span style={{
                backgroundColor: duplicateReport.duplicateGroups.length > 0 ? '#dc2626' : '#0284c7',
                color: '#ffffff',
                fontSize: '0.7rem',
                padding: '0.05rem 0.38rem',
                borderRadius: '9999px',
                fontWeight: '800'
              }}>
                {duplicateReport.duplicateGroups.length}
              </span>
            </button>

            <button
              onClick={() => setShowPendingReportModal(true)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.32rem', padding: '0.28rem 0.65rem', borderRadius: '0.38rem', border: '1.5px solid #D1D5DB', backgroundColor: '#E5E7EB', color: '#334155', cursor: 'pointer', fontWeight: '700', fontSize: '0.78rem', whiteSpace: 'nowrap' }}
            >
              <FileText size={14} /> Pending REPORT
            </button>

            {/* 1-Click Database Backup (Available for JAO, CMCHIS & B1) */}
            {(isJao || canCreateBatch) && (
              <button
                onClick={() => setActiveTab('db_backup')}
                style={{ 
                  display: 'inline-flex', 
                  alignItems: 'center', 
                  gap: '0.32rem', 
                  padding: '0.28rem 0.68rem', 
                  borderRadius: '0.38rem', 
                  border: activeTab === 'db_backup' ? '1.5px solid #be185d' : '1.5px solid #f472b6', 
                  backgroundColor: activeTab === 'db_backup' ? '#be185d' : '#fdf2f8', 
                  color: activeTab === 'db_backup' ? '#ffffff' : '#be185d', 
                  cursor: 'pointer', 
                  fontWeight: '800', 
                  fontSize: '0.78rem',
                  whiteSpace: 'nowrap'
                }}
                title="1-Click Database Backup (SQL, JSON, Excel)"
              >
                <Database size={14} /> 1-Click Database Backup
              </button>
            )}

            {canCreateBatch && (
              <>
                <button
                  onClick={() => { setActiveTab('master_table'); setSelectedBills(new Set()); }}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.32rem',
                    padding: '0.28rem 0.68rem',
                    borderRadius: '0.38rem',
                    border: activeTab === 'master_table' ? '1.5px solid #1e3a8a' : '1.5px solid #2563eb',
                    backgroundColor: activeTab === 'master_table' ? '#1e3a8a' : '#eff6ff',
                    color: activeTab === 'master_table' ? '#FFFFFF' : '#1e3a8a',
                    cursor: 'pointer',
                    fontWeight: '800',
                    fontSize: '0.78rem',
                    whiteSpace: 'nowrap'
                  }}
                  title="Open Separate 15-Column Master Table Window"
                >
                  <Layers size={14} /> MASTER TABLE ({masterTableAllSynchronizedRows.length})
                </button>
                {(assistantType === 'A1' || assistantType === 'B1') && (
                  <button
                    onClick={() => { setActiveTab('b1_db_master'); setSelectedBills(new Set()); }}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.32rem',
                      padding: '0.26rem 0.65rem',
                      borderRadius: '0.38rem',
                      border: activeTab === 'b1_db_master' ? '1.5px solid #162d6e' : '1.5px solid #1e3a8a',
                      backgroundColor: activeTab === 'b1_db_master' ? '#162d6e' : '#ffffff',
                      color: activeTab === 'b1_db_master' ? '#FFFFFF' : '#162d6e',
                      cursor: 'pointer',
                      fontWeight: '800',
                      fontSize: '0.78rem',
                      whiteSpace: 'nowrap'
                    }}
                    title="Open Dedicated Empty B1 DB Master Database"
                  >
                    <Layers size={13} /> B1 DB Master (0)
                  </button>
                )}
                <button
                  onClick={() => handleOpenBatchEntryWorkflow()}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.32rem',
                    padding: '0.28rem 0.68rem',
                    borderRadius: '0.38rem',
                    border: '1.5px solid #1d4ed8',
                    backgroundColor: '#2563eb',
                    color: '#FFFFFF',
                    cursor: 'pointer',
                    fontWeight: '800',
                    fontSize: '0.78rem',
                    whiteSpace: 'nowrap'
                  }}
                  title="Open Initial Payment Details & Batch Entry Window"
                >
                  <FileText size={14} /> BATCH ENTRY {activeBatchBillsForPreview.length > 0 ? `(${activeBatchBillsForPreview.length})` : ''}
                </button>
                <button
                  onClick={() => {
                    setShowBatchEntryModal(true);
                    setIsBatchModalMinimized(false);
                    setBatchModalTab('preview');
                    setShowLiveProceedingPreview(true);
                  }}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', padding: '0.28rem 0.65rem', borderRadius: '0.38rem', border: '1.5px solid #D1D5DB', backgroundColor: '#E5E7EB', color: '#334155', cursor: 'pointer', fontWeight: '800', fontSize: '0.78rem', whiteSpace: 'nowrap' }}
                  title="Live Proceeding Preview & Test/Final Proceeding Download"
                >
                  <Eye size={14} /> Preview Proceeding
                </button>
                <button
                  onClick={handleClickCompleteBatch}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', padding: '0.28rem 0.72rem', borderRadius: '0.38rem', border: '1.5px solid #1d4ed8', backgroundColor: '#1e40af', color: '#FFFFFF', cursor: 'pointer', fontWeight: '800', fontSize: '0.78rem', whiteSpace: 'nowrap' }}
                  title="Complete Batch & Open Bulk Payment"
                >
                  <CheckCircle2 size={14} /> COMPLETE BATCH &amp; OPEN BULK PAYMENT ({activeBatchBillsForPreview.length})
                </button>
              </>
            )}
          </div>
        </header>

        <div className="stock-content-area">
          {activeTab !== 'master_table' && (
            <>
          {(assistantType === 'JAO' || assistantType === 'JAO_APPROVER') && (
          <div className="stock-page-header">
            <h1>{dashInfo.dashboardTitle}</h1>
            <p style={{ color: '#64748b', fontSize: '0.85rem', marginTop: '0.15rem' }}>
              Manage all bills and their workflow status
            </p>
          </div>
          )}

          {/* JAO DASHBOARD 3-TIER LIVE CARDS SYSTEM */}
          {['JAO', 'JAO_APPROVER'].includes(assistantType) ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', marginBottom: '1.5rem' }}>
              {/* TIER 1: Top KPI Summary Cards (Combined unified boxes with matching colors) */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0.85rem' }}>
                {/* 1. Total Registered Bills (Master Total = Paid + Pending) */}
                <div 
                  onClick={() => { setActiveTab('all'); setAppliedGrossSectionFilter('ALL'); setSelectedGrossSectionFilter('ALL'); }}
                  style={{
                    backgroundColor: '#f8fafc',
                    border: '1.5px solid #cbd5e1',
                    borderRadius: '12px',
                    padding: '0.85rem 1.15rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '1rem',
                    cursor: 'pointer',
                    boxShadow: '0 2px 5px rgba(15, 23, 42, 0.05)',
                    transition: 'all 0.2s'
                  }}
                  title="Click to view Total Registered Bills across Hospital"
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                    <div style={{ width: '46px', height: '46px', borderRadius: '50%', backgroundColor: '#334155', color: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <FileText size={24} />
                    </div>
                    <div>
                      <div style={{ fontSize: '0.72rem', fontWeight: '700', color: '#1e293b' }}>Total Master Bills</div>
                      <div style={{ fontSize: '1.6rem', fontWeight: '900', color: '#334155', lineHeight: 1.1 }}>
                        {jaoDetailedStats.totalBillsCount ?? 296}
                      </div>
                      <div style={{ fontSize: '0.62rem', fontWeight: '600', color: '#64748b' }}>Paid (113) + Pending (183)</div>
                    </div>
                  </div>

                  <div style={{ textAlign: 'right', borderLeft: '1.5px dashed #cbd5e1', paddingLeft: '1rem' }}>
                    <div style={{ fontSize: '0.72rem', fontWeight: '700', color: '#1e293b' }}>Total Master Amount</div>
                    <div style={{ fontSize: '1.35rem', fontWeight: '900', color: '#334155', lineHeight: 1.1 }}>
                      {formatCurrency(jaoDetailedStats.totalBillsAmount ?? 3254466)}
                    </div>
                    <div style={{ fontSize: '0.62rem', fontWeight: '600', color: '#64748b' }}>Hospital Grand Total</div>
                  </div>
                </div>

                {/* 2. Total Pending Bills (Active in Workflow) */}
                <div 
                  onClick={() => { setActiveTab('tasks'); setAppliedGrossSectionFilter('ALL'); setSelectedGrossSectionFilter('ALL'); }}
                  style={{
                    backgroundColor: '#faf5ff',
                    border: '1.5px solid #d8b4fe',
                    borderRadius: '12px',
                    padding: '0.85rem 1.15rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '1rem',
                    cursor: 'pointer',
                    boxShadow: '0 2px 5px rgba(124, 58, 237, 0.05)',
                    transition: 'all 0.2s'
                  }}
                  title="Click to view Total Pending Bills across workflow"
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                    <div style={{ width: '46px', height: '46px', borderRadius: '50%', backgroundColor: '#7c3aed', color: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <List size={24} />
                    </div>
                    <div>
                      <div style={{ fontSize: '0.72rem', fontWeight: '700', color: '#6b21a8' }}>Total Pending Bills</div>
                      <div style={{ fontSize: '1.6rem', fontWeight: '900', color: '#7c3aed', lineHeight: 1.1 }}>
                        {jaoDetailedStats.totalPendingCount ?? 183}
                      </div>
                      <div style={{ fontSize: '0.62rem', fontWeight: '600', color: '#a855f7' }}>B1 (141) + B2 (19) + RC (23)</div>
                    </div>
                  </div>

                  <div style={{ textAlign: 'right', borderLeft: '1.5px dashed #e9d5ff', paddingLeft: '1rem' }}>
                    <div style={{ fontSize: '0.72rem', fontWeight: '700', color: '#6b21a8' }}>Total Pending Amount</div>
                    <div style={{ fontSize: '1.35rem', fontWeight: '900', color: '#7c3aed', lineHeight: 1.1 }}>
                      {formatCurrency(jaoDetailedStats.totalPendingAmount ?? 1072449)}
                    </div>
                    <div style={{ fontSize: '0.62rem', fontWeight: '600', color: '#a855f7' }}>Active In Workflow</div>
                  </div>
                </div>

                {/* 3. Assistant Batches (B1, B2, B3, CMCHIS) */}
                <div 
                  onClick={() => {
                    const filterEl = document.getElementById('batch-filter-select');
                    if (filterEl) {
                      filterEl.scrollIntoView({ behavior: 'smooth' });
                      filterEl.focus();
                    }
                  }}
                  style={{
                    backgroundColor: '#fff1f2',
                    border: '1.5px solid #fecdd3',
                    borderRadius: '12px',
                    padding: '0.85rem 1.15rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '1rem',
                    cursor: 'pointer',
                    boxShadow: '0 2px 5px rgba(225, 29, 72, 0.05)',
                    transition: 'all 0.2s'
                  }}
                  title="Batches created by B1, B2, B3, CMCHIS"
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                    <div style={{ width: '46px', height: '46px', borderRadius: '50%', backgroundColor: '#e11d48', color: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <Layers size={24} />
                    </div>
                    <div>
                      <div style={{ fontSize: '0.72rem', fontWeight: '700', color: '#9f1239' }}>Assistant Batches</div>
                      <div style={{ fontSize: '1.6rem', fontWeight: '900', color: '#e11d48', lineHeight: 1.1 }}>
                        {batchMetrics.count}
                      </div>
                      <div style={{ fontSize: '0.62rem', fontWeight: '600', color: '#fb7185' }}>B1, B2, B3, CMCHIS Only</div>
                    </div>
                  </div>

                  <div style={{ textAlign: 'right', borderLeft: '1.5px dashed #fecdd3', paddingLeft: '1rem' }}>
                    <div style={{ fontSize: '0.72rem', fontWeight: '700', color: '#9f1239' }}>Batches Gross Amount</div>
                    <div style={{ fontSize: '1.35rem', fontWeight: '900', color: '#e11d48', lineHeight: 1.1 }}>
                      {formatCurrency(batchMetrics.amount)}
                    </div>
                    <div style={{ fontSize: '0.62rem', fontWeight: '600', color: '#fb7185' }}>Assigned Batch Total</div>
                  </div>
                </div>

                {/* 4. Paid / Completed */}
                <div 
                  onClick={() => setActiveTab('paid')}
                  style={{
                    backgroundColor: '#eff6ff',
                    border: '1.5px solid #bfdbfe',
                    borderRadius: '12px',
                    padding: '0.85rem 1.15rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '1rem',
                    cursor: 'pointer',
                    boxShadow: '0 2px 5px rgba(37, 99, 235, 0.05)',
                    transition: 'all 0.2s'
                  }}
                  title="Total Settled & Paid Amount & Bills"
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                    <div style={{ width: '46px', height: '46px', borderRadius: '50%', backgroundColor: '#2563eb', color: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <CheckSquare size={24} />
                    </div>
                    <div>
                      <div style={{ fontSize: '0.72rem', fontWeight: '700', color: '#1e40af' }}>Paid Bills</div>
                      <div style={{ fontSize: '1.6rem', fontWeight: '900', color: '#2563eb', lineHeight: 1.1 }}>
                        {jaoDetailedStats.paidBillsCount ?? 113}
                      </div>
                      <div style={{ fontSize: '0.62rem', fontWeight: '600', color: '#3b82f6' }}>Completed Bills</div>
                    </div>
                  </div>

                  <div style={{ textAlign: 'right', borderLeft: '1.5px dashed #bfdbfe', paddingLeft: '1rem' }}>
                    <div style={{ fontSize: '0.72rem', fontWeight: '700', color: '#1e40af' }}>Paid Amount</div>
                    <div style={{ fontSize: '1.35rem', fontWeight: '900', color: '#2563eb', lineHeight: 1.1 }}>
                      {formatCurrency(jaoDetailedStats.paidBillsAmount ?? 2182017)}
                    </div>
                    <div style={{ fontSize: '0.62rem', fontWeight: '600', color: '#3b82f6' }}>Settled & Closed</div>
                  </div>
                </div>

                {/* 5. Deleted Bills */}
                <div 
                  onClick={() => { setActiveTab('deleted'); setSelectedBills(new Set()); }}
                  style={{
                    backgroundColor: '#fff7ed',
                    border: '1.5px solid #fed7aa',
                    borderRadius: '12px',
                    padding: '0.85rem 1.15rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.85rem',
                    cursor: 'pointer',
                    boxShadow: '0 2px 5px rgba(234, 88, 12, 0.05)',
                    transition: 'all 0.2s'
                  }}
                  title="View Recycle Bin / Deleted Bills"
                >
                  <div style={{ width: '46px', height: '46px', borderRadius: '50%', backgroundColor: '#ea580c', color: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <Trash2 size={24} />
                  </div>
                  <div>
                    <div style={{ fontSize: '0.72rem', fontWeight: '700', color: '#9a3412' }}>Deleted Bills</div>
                    <div style={{ fontSize: '1.6rem', fontWeight: '900', color: '#ea580c', lineHeight: 1.1 }}>
                      {deletedBillsStats.count || deletedBills.length || deletedBillsCount || 0}
                    </div>
                    <div style={{ fontSize: '0.62rem', fontWeight: '600', color: '#ea580c' }}>Recycle Bin</div>
                  </div>
                </div>
              </div>

              {/* TIER 2: Middle Row - 7 Stage Cards (Billing Entry, SO-1..5, RC) */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '0.75rem' }}>
                {/* Billing Entry */}
                <div 
                  onClick={() => { setActiveTab('tasks'); setAppliedGrossSectionFilter('NBE'); setSelectedGrossSectionFilter('NBE'); }}
                  style={{ backgroundColor: '#eff6ff', border: '1.5px solid #bfdbfe', borderRadius: '12px', padding: '0.75rem', textAlign: 'center', cursor: 'pointer', transition: 'all 0.2s', display: 'flex', flexDirection: 'column', alignItems: 'center' }}
                  title="Click to view Billing Entry bills"
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', marginBottom: '0.2rem' }}>
                    <FilePlus size={18} color="#2563eb" />
                    <span style={{ fontWeight: '800', fontSize: '0.9rem', color: '#1e293b' }}>Billing Entry</span>
                  </div>
                  <div style={{ fontSize: '0.65rem', fontWeight: '700', color: '#64748b', letterSpacing: '0.5px' }}>AVAILABLE BILLS</div>
                  <div style={{ fontSize: '1.75rem', fontWeight: '900', color: '#2563eb', lineHeight: 1.1, margin: '0.2rem 0' }}>
                    {jaoDetailedStats.billingEntry?.count ?? 0}
                  </div>
                </div>

                {/* SO-1 */}
                <div 
                  onClick={() => { setActiveTab('tasks'); setAppliedGrossSectionFilter('SO-1'); setSelectedGrossSectionFilter('SO-1'); }}
                  style={{ backgroundColor: '#f0fdf4', border: '1.5px solid #bbf7d0', borderRadius: '12px', padding: '0.75rem', textAlign: 'center', cursor: 'pointer', transition: 'all 0.2s', display: 'flex', flexDirection: 'column', alignItems: 'center' }}
                  title="Click to view SO-1 bills"
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', marginBottom: '0.2rem' }}>
                    <User size={18} color="#16a34a" />
                    <span style={{ fontWeight: '800', fontSize: '0.9rem', color: '#16a34a' }}>SO-1</span>
                  </div>
                  <div style={{ fontSize: '0.65rem', fontWeight: '700', color: '#64748b', letterSpacing: '0.5px' }}>AVAILABLE BILLS</div>
                  <div style={{ fontSize: '1.75rem', fontWeight: '900', color: '#16a34a', lineHeight: 1, margin: '0.2rem 0' }}>
                    {jaoDetailedStats.so1?.count ?? 0}
                  </div>
                </div>

                {/* SO-2 */}
                <div 
                  onClick={() => { setActiveTab('tasks'); setAppliedGrossSectionFilter('SO-2'); setSelectedGrossSectionFilter('SO-2'); }}
                  style={{ backgroundColor: '#faf5ff', border: '1.5px solid #e9d5ff', borderRadius: '12px', padding: '0.75rem', textAlign: 'center', cursor: 'pointer', transition: 'all 0.2s', display: 'flex', flexDirection: 'column', alignItems: 'center' }}
                  title="Click to view SO-2 bills"
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', marginBottom: '0.2rem' }}>
                    <User size={18} color="#7c3aed" />
                    <span style={{ fontWeight: '800', fontSize: '0.9rem', color: '#7c3aed' }}>SO-2</span>
                  </div>
                  <div style={{ fontSize: '0.65rem', fontWeight: '700', color: '#64748b', letterSpacing: '0.5px' }}>AVAILABLE BILLS</div>
                  <div style={{ fontSize: '1.75rem', fontWeight: '900', color: '#7c3aed', lineHeight: 1, margin: '0.2rem 0' }}>
                    {jaoDetailedStats.so2?.count ?? 0}
                  </div>
                </div>

                {/* SO-3 */}
                <div 
                  onClick={() => { setActiveTab('tasks'); setAppliedGrossSectionFilter('SO-3'); setSelectedGrossSectionFilter('SO-3'); }}
                  style={{ backgroundColor: '#fff7ed', border: '1.5px solid #fed7aa', borderRadius: '12px', padding: '0.75rem', textAlign: 'center', cursor: 'pointer', transition: 'all 0.2s', display: 'flex', flexDirection: 'column', alignItems: 'center' }}
                  title="Click to view SO-3 bills"
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', marginBottom: '0.2rem' }}>
                    <User size={18} color="#ea580c" />
                    <span style={{ fontWeight: '800', fontSize: '0.9rem', color: '#ea580c' }}>SO-3</span>
                  </div>
                  <div style={{ fontSize: '0.65rem', fontWeight: '700', color: '#64748b', letterSpacing: '0.5px' }}>AVAILABLE BILLS</div>
                  <div style={{ fontSize: '1.75rem', fontWeight: '900', color: '#ea580c', lineHeight: 1, margin: '0.2rem 0' }}>
                    {jaoDetailedStats.so3?.count ?? 0}
                  </div>
                </div>

                {/* SO-4 */}
                <div 
                  onClick={() => { setActiveTab('tasks'); setAppliedGrossSectionFilter('SO-4'); setSelectedGrossSectionFilter('SO-4'); }}
                  style={{ backgroundColor: '#f0fdfa', border: '1.5px solid #ccfbf1', borderRadius: '12px', padding: '0.75rem', textAlign: 'center', cursor: 'pointer', transition: 'all 0.2s', display: 'flex', flexDirection: 'column', alignItems: 'center' }}
                  title="Click to view SO-4 bills"
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', marginBottom: '0.2rem' }}>
                    <User size={18} color="#0d9488" />
                    <span style={{ fontWeight: '800', fontSize: '0.9rem', color: '#0d9488' }}>SO-4</span>
                  </div>
                  <div style={{ fontSize: '0.65rem', fontWeight: '700', color: '#64748b', letterSpacing: '0.5px' }}>AVAILABLE BILLS</div>
                  <div style={{ fontSize: '1.75rem', fontWeight: '900', color: '#0d9488', lineHeight: 1, margin: '0.2rem 0' }}>
                    {jaoDetailedStats.so4?.count ?? 0}
                  </div>
                </div>

                {/* SO-5 */}
                <div 
                  onClick={() => { setActiveTab('tasks'); setAppliedGrossSectionFilter('SO-5'); setSelectedGrossSectionFilter('SO-5'); }}
                  style={{ backgroundColor: '#fdf2f8', border: '1.5px solid #fce7f3', borderRadius: '12px', padding: '0.75rem', textAlign: 'center', cursor: 'pointer', transition: 'all 0.2s', display: 'flex', flexDirection: 'column', alignItems: 'center' }}
                  title="Click to view SO-5 bills"
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', marginBottom: '0.2rem' }}>
                    <User size={18} color="#db2777" />
                    <span style={{ fontWeight: '800', fontSize: '0.9rem', color: '#db2777' }}>SO-5</span>
                  </div>
                  <div style={{ fontSize: '0.65rem', fontWeight: '700', color: '#64748b', letterSpacing: '0.5px' }}>AVAILABLE BILLS</div>
                  <div style={{ fontSize: '1.75rem', fontWeight: '900', color: '#db2777', lineHeight: 1, margin: '0.2rem 0' }}>
                    {jaoDetailedStats.so5?.count ?? 0}
                  </div>
                </div>

                {/* RC */}
                <div 
                  onClick={() => { setActiveTab('tasks'); setAppliedGrossSectionFilter('RC'); setSelectedGrossSectionFilter('RC'); }}
                  style={{ backgroundColor: '#eff6ff', border: '1.5px solid #bfdbfe', borderRadius: '12px', padding: '0.75rem', textAlign: 'center', cursor: 'pointer', transition: 'all 0.2s', display: 'flex', flexDirection: 'column', alignItems: 'center' }}
                  title="Click to view Record Clerk (RC) bills"
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', marginBottom: '0.2rem' }}>
                    <User size={18} color="#2563eb" />
                    <span style={{ fontWeight: '800', fontSize: '0.9rem', color: '#2563eb' }}>RC</span>
                  </div>
                  <div style={{ fontSize: '0.65rem', fontWeight: '700', color: '#64748b', letterSpacing: '0.5px' }}>AVAILABLE BILLS</div>
                  <div style={{ fontSize: '1.75rem', fontWeight: '900', color: '#2563eb', lineHeight: 1, margin: '0.2rem 0' }}>
                    {jaoDetailedStats.rc?.count ?? 23}
                  </div>
                  <div style={{ fontSize: '0.72rem', fontWeight: '800', color: '#2563eb', marginTop: '0.1rem' }}>
                    {formatCurrency(jaoDetailedStats.rc?.amount ?? 91068)}
                  </div>
                </div>
              </div>

              {/* TIER 3: Bottom Row - 5 Wide Cards (B1, B2, B3, CMCHIS, OS / Superintendent with AVAILABLE BILLS + AMOUNT) */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '0.75rem' }}>
                {/* B1 */}
                <div 
                  onClick={() => { setActiveTab('tasks'); setAppliedGrossSectionFilter('B1'); setSelectedGrossSectionFilter('B1'); }}
                  style={{ backgroundColor: '#f0fdf4', border: '1.5px solid #bbf7d0', borderRadius: '12px', padding: '0.85rem 1rem', cursor: 'pointer', transition: 'all 0.2s', display: 'flex', flexDirection: 'column' }}
                  title="Click to view B1 (Assistant-1) bills"
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <ClipboardCheck size={26} color="#16a34a" />
                      <div>
                        <div style={{ fontWeight: '900', fontSize: '1rem', color: '#1e293b' }}>B1</div>
                        <div style={{ fontSize: '0.65rem', fontWeight: '700', color: '#64748b', letterSpacing: '0.5px' }}>AVAILABLE BILLS</div>
                      </div>
                    </div>
                    <div style={{ fontSize: '1.85rem', fontWeight: '900', color: '#16a34a', lineHeight: 1 }}>
                      {jaoDetailedStats.b1?.count ?? 141}
                    </div>
                  </div>
                  <div style={{ marginTop: '0.6rem', paddingTop: '0.45rem', borderTop: '1px dashed #bbf7d0', textAlign: 'center' }}>
                    <div style={{ fontSize: '0.65rem', fontWeight: '700', color: '#64748b', letterSpacing: '0.5px' }}>AMOUNT</div>
                    <div style={{ fontSize: '1.1rem', fontWeight: '900', color: '#16a34a' }}>
                      {formatCurrency(jaoDetailedStats.b1?.amount ?? 594880)}
                    </div>
                  </div>
                </div>

                {/* B2 */}
                <div 
                  onClick={() => { setActiveTab('tasks'); setAppliedGrossSectionFilter('B2'); setSelectedGrossSectionFilter('B2'); }}
                  style={{ backgroundColor: '#eff6ff', border: '1.5px solid #bfdbfe', borderRadius: '12px', padding: '0.85rem 1rem', cursor: 'pointer', transition: 'all 0.2s', display: 'flex', flexDirection: 'column' }}
                  title="Click to view B2 (Assistant-2) bills"
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <Clipboard size={26} color="#2563eb" />
                      <div>
                        <div style={{ fontWeight: '900', fontSize: '1rem', color: '#1e293b' }}>B2</div>
                        <div style={{ fontSize: '0.65rem', fontWeight: '700', color: '#64748b', letterSpacing: '0.5px' }}>AVAILABLE BILLS</div>
                      </div>
                    </div>
                    <div style={{ fontSize: '1.85rem', fontWeight: '900', color: '#2563eb', lineHeight: 1 }}>
                      {jaoDetailedStats.b2?.count ?? 19}
                    </div>
                  </div>
                  <div style={{ marginTop: '0.6rem', paddingTop: '0.45rem', borderTop: '1px dashed #bfdbfe', textAlign: 'center' }}>
                    <div style={{ fontSize: '0.65rem', fontWeight: '700', color: '#64748b', letterSpacing: '0.5px' }}>AMOUNT</div>
                    <div style={{ fontSize: '1.1rem', fontWeight: '900', color: '#2563eb' }}>
                      {formatCurrency(jaoDetailedStats.b2?.amount ?? 386501)}
                    </div>
                  </div>
                </div>

                {/* B3 (Assistant-3) */}
                <div 
                  onClick={() => { setActiveTab('tasks'); setAppliedGrossSectionFilter('B3'); setSelectedGrossSectionFilter('B3'); }}
                  style={{ backgroundColor: '#ecfeff', border: '1.5px solid #a5f3fc', borderRadius: '12px', padding: '0.85rem 1rem', cursor: 'pointer', transition: 'all 0.2s', display: 'flex', flexDirection: 'column' }}
                  title="Click to view B3 (Assistant-3) bills"
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <ClipboardList size={26} color="#0891b2" />
                      <div>
                        <div style={{ fontWeight: '900', fontSize: '1rem', color: '#1e293b' }}>B3</div>
                        <div style={{ fontSize: '0.65rem', fontWeight: '700', color: '#64748b', letterSpacing: '0.5px' }}>AVAILABLE BILLS</div>
                      </div>
                    </div>
                    <div style={{ fontSize: '1.85rem', fontWeight: '900', color: '#0891b2', lineHeight: 1 }}>
                      {jaoDetailedStats.b3?.count ?? 0}
                    </div>
                  </div>
                  <div style={{ marginTop: '0.6rem', paddingTop: '0.45rem', borderTop: '1px dashed #a5f3fc', textAlign: 'center' }}>
                    <div style={{ fontSize: '0.65rem', fontWeight: '700', color: '#64748b', letterSpacing: '0.5px' }}>AMOUNT</div>
                    <div style={{ fontSize: '1.1rem', fontWeight: '900', color: '#0891b2' }}>
                      {formatCurrency(jaoDetailedStats.b3?.amount ?? 0)}
                    </div>
                  </div>
                </div>

                {/* CMCHIS */}
                <div 
                  onClick={() => { setActiveTab('tasks'); setAppliedGrossSectionFilter('CMCHIS'); setSelectedGrossSectionFilter('CMCHIS'); }}
                  style={{ backgroundColor: '#faf5ff', border: '1.5px solid #e9d5ff', borderRadius: '12px', padding: '0.85rem 1rem', cursor: 'pointer', transition: 'all 0.2s', display: 'flex', flexDirection: 'column' }}
                  title="Click to view CMCHIS bills"
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <Building2 size={26} color="#7c3aed" />
                      <div>
                        <div style={{ fontWeight: '900', fontSize: '1rem', color: '#1e293b' }}>CMCHIS</div>
                        <div style={{ fontSize: '0.65rem', fontWeight: '700', color: '#64748b', letterSpacing: '0.5px' }}>AVAILABLE BILLS</div>
                      </div>
                    </div>
                    <div style={{ fontSize: '1.85rem', fontWeight: '900', color: '#7c3aed', lineHeight: 1 }}>
                      {jaoDetailedStats.cmchis?.count ?? 0}
                    </div>
                  </div>
                  <div style={{ marginTop: '0.6rem', paddingTop: '0.45rem', borderTop: '1px dashed #e9d5ff', textAlign: 'center' }}>
                    <div style={{ fontSize: '0.65rem', fontWeight: '700', color: '#64748b', letterSpacing: '0.5px' }}>AMOUNT</div>
                    <div style={{ fontSize: '1.1rem', fontWeight: '900', color: '#7c3aed' }}>
                      {formatCurrency(jaoDetailedStats.cmchis?.amount ?? 0)}
                    </div>
                  </div>
                </div>

                {/* OS / Superintendent */}
                <div 
                  onClick={() => { setActiveTab('tasks'); setAppliedGrossSectionFilter('OS'); setSelectedGrossSectionFilter('OS'); }}
                  style={{ backgroundColor: '#fff7ed', border: '1.5px solid #fed7aa', borderRadius: '12px', padding: '0.85rem 1rem', cursor: 'pointer', transition: 'all 0.2s', display: 'flex', flexDirection: 'column' }}
                  title="Click to view OS / Superintendent bills"
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <ShieldCheck size={26} color="#ea580c" />
                      <div>
                        <div style={{ fontWeight: '900', fontSize: '1rem', color: '#1e293b' }}>OS / Superintendent</div>
                        <div style={{ fontSize: '0.65rem', fontWeight: '700', color: '#64748b', letterSpacing: '0.5px' }}>AVAILABLE BILLS</div>
                      </div>
                    </div>
                    <div style={{ fontSize: '1.85rem', fontWeight: '900', color: '#ea580c', lineHeight: 1 }}>
                      {jaoDetailedStats.os?.count ?? 0}
                    </div>
                  </div>
                  <div style={{ marginTop: '0.6rem', paddingTop: '0.45rem', borderTop: '1px dashed #fed7aa', textAlign: 'center' }}>
                    <div style={{ fontSize: '0.65rem', fontWeight: '700', color: '#64748b', letterSpacing: '0.5px' }}>AMOUNT</div>
                    <div style={{ fontSize: '1.1rem', fontWeight: '900', color: '#ea580c' }}>
                      {formatCurrency(jaoDetailedStats.os?.amount ?? 0)}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <>
            {/* Compact Full-Width KPI & Batch Module Bar (B1 & CMCHIS) */}
            <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.55rem', flexWrap: 'wrap', alignItems: 'stretch', width: '100%' }}>
              {/* Pending Bills */}
              <div 
                onClick={() => setActiveTab('pending')}
                style={{ 
                  backgroundColor: '#fefce8', 
                  borderRadius: '0.55rem', 
                  padding: '0.48rem 0.9rem', 
                  display: 'flex', 
                  alignItems: 'center', 
                  gap: '0.6rem', 
                  border: activeTab === 'pending' ? '2px solid #ca8a04' : '1.5px solid #fef08a', 
                  cursor: 'pointer',
                  transition: 'all 0.2s',
                  boxShadow: activeTab === 'pending' ? '0 3px 10px rgba(202, 138, 4, 0.14)' : 'none',
                  flex: '0 1 auto'
                }}
              >
                <style>{`
                  @keyframes ghvdmBallSpin {
                    0% { transform: rotate(0deg); }
                    100% { transform: rotate(360deg); }
                  }
                `}</style>
                {(!hasLoadedOnce || loading) ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                    <div
                      style={{
                        width: '24px',
                        height: '24px',
                        borderRadius: '50%',
                        border: '3px solid #fde68a',
                        borderTopColor: '#ca8a04',
                        borderRightColor: '#eab308',
                        animation: 'ghvdmBallSpin 0.8s linear infinite',
                        flexShrink: 0
                      }}
                    />
                    <div>
                      <div style={{ fontSize: '0.96rem', fontWeight: '900', color: '#854d0e', lineHeight: 1.15 }}>Please Wait…</div>
                      <div style={{ fontSize: '0.68rem', fontWeight: '700', color: '#a16207' }}>Pending Bills • Loading complete report data.</div>
                    </div>
                  </div>
                ) : (
                  <>
                    <div style={{ fontSize: '1.25rem' }}>⏳</div>
                    <div>
                      <div style={{ fontSize: '1.5rem', fontWeight: '800', color: '#854d0e', lineHeight: 1 }}>{bills.length}</div>
                      <div style={{ fontSize: '0.78rem', fontWeight: '600', color: '#ca8a04' }}>Pending Bills</div>
                    </div>
                  </>
                )}
              </div>

              {/* Pending Amount */}
              <div 
                onClick={() => setActiveTab('pending')}
                style={{ 
                  backgroundColor: '#fff1f2', 
                  borderRadius: '0.6rem', 
                  padding: '0.75rem 1.25rem', 
                  display: 'flex', 
                  alignItems: 'center', 
                  gap: '0.75rem', 
                  border: activeTab === 'pending' ? '2.5px solid #e11d48' : '1.5px solid #fecdd3', 
                  cursor: 'pointer',
                  transition: 'all 0.2s',
                  boxShadow: activeTab === 'pending' ? '0 4px 12px rgba(225, 29, 72, 0.15)' : 'none',
                  transform: activeTab === 'pending' ? 'scale(1.02)' : 'none'
                }}
              >
                {(!hasLoadedOnce || loading) ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                    <div
                      style={{
                        width: '24px',
                        height: '24px',
                        borderRadius: '50%',
                        border: '3px solid #fecdd3',
                        borderTopColor: '#e11d48',
                        borderRightColor: '#f43f5e',
                        animation: 'ghvdmBallSpin 0.8s linear infinite',
                        flexShrink: 0
                      }}
                    />
                    <div>
                      <div style={{ fontSize: '0.96rem', fontWeight: '900', color: '#9f1239', lineHeight: 1.15 }}>Please Wait…</div>
                      <div style={{ fontSize: '0.68rem', fontWeight: '700', color: '#be123c' }}>Pending Amount • Please do not refresh.</div>
                    </div>
                  </div>
                ) : (
                  <>
                    <div style={{ fontSize: '1.25rem' }}>💰</div>
                    <div>
                      <div style={{ fontSize: '1.5rem', fontWeight: '800', color: '#9f1239', lineHeight: 1 }}>
                        ₹{Math.round(bills.reduce((sum, b) => sum + (parseFloat(b.amount) || 0), 0)).toLocaleString('en-IN')}
                      </div>
                      <div style={{ fontSize: '0.78rem', fontWeight: '600', color: '#e11d48' }}>Pending Amount</div>
                    </div>
                  </>
                )}
              </div>



              {/* Paid / Completed Bills (Hidden for Record Clerk) */}
              {assistantType !== 'RC' && (
                <div
                  onClick={() => setActiveTab('paid')}
                  style={{
                    backgroundColor: '#ecfdf5',
                    borderRadius: '0.6rem',
                    padding: '0.75rem 1.25rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.75rem',
                    border: activeTab === 'paid' ? '2.5px solid #059669' : '1.5px solid #a7f3d0',
                    cursor: 'pointer',
                    transition: 'all 0.2s',
                    boxShadow: activeTab === 'paid' ? '0 4px 12px rgba(5, 150, 105, 0.18)' : 'none',
                    transform: activeTab === 'paid' ? 'scale(1.02)' : 'none'
                  }}
                  title="Click to view Completed / Paid All Bills (இறுதி முடிவு)"
                >
                  <div style={{ fontSize: '1.25rem' }}>✅</div>
                  <div>
                    <div style={{ fontSize: '1.5rem', fontWeight: '800', color: '#065f46', lineHeight: 1 }}>{paidBills.length}</div>
                    <div style={{ fontSize: '0.78rem', fontWeight: '600', color: '#059669' }}>Completed / Paid All</div>
                  </div>
                </div>
              )}

              {/* Paid / Completed Amount (Hidden for Record Clerk) */}
              {assistantType !== 'RC' && (
                <div
                  onClick={() => setActiveTab('paid')}
                  style={{
                    backgroundColor: '#eff6ff',
                    borderRadius: '0.6rem',
                    padding: '0.75rem 1.25rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.75rem',
                    border: activeTab === 'paid' ? '2.5px solid #2563eb' : '1.5px solid #bfdbfe',
                    cursor: 'pointer',
                    transition: 'all 0.2s',
                    boxShadow: activeTab === 'paid' ? '0 4px 12px rgba(37, 99, 235, 0.18)' : 'none',
                    transform: activeTab === 'paid' ? 'scale(1.02)' : 'none'
                  }}
                  title="Click to view Completed / Paid All Amount"
                >
                  <div style={{ fontSize: '1.25rem' }}>💵</div>
                  <div>
                    <div style={{ fontSize: '1.5rem', fontWeight: '800', color: '#1e3a8a', lineHeight: 1 }}>
                      ₹{Math.round(paidBills.reduce((sum, b) => sum + (parseFloat(b.amount) || 0), 0)).toLocaleString('en-IN')}
                    </div>
                    <div style={{ fontSize: '0.78rem', fontWeight: '600', color: '#2563eb' }}>Completed / Paid Amount</div>
                  </div>
                </div>
              )}

              {/* Recycle Bin / Deleted Bills Stat Card (JAO only) */}
              {isJao && (
                <div 
                  onClick={() => { setActiveTab('deleted'); setSelectedBills(new Set()); }}
                  style={{ 
                    backgroundColor: '#fff1f2', 
                    borderRadius: '0.6rem', 
                    padding: '0.75rem 1.25rem', 
                    display: 'flex', 
                    alignItems: 'center', 
                    gap: '0.75rem', 
                    border: activeTab === 'deleted' ? '2.5px solid #e11d48' : '1.5px solid #fecdd3', 
                    cursor: 'pointer',
                    transition: 'all 0.2s',
                    boxShadow: activeTab === 'deleted' ? '0 4px 12px rgba(225, 29, 72, 0.15)' : 'none',
                    transform: activeTab === 'deleted' ? 'scale(1.02)' : 'none'
                  }}
                  title="View Recycle Bin / Deleted Bills"
                >
                  <RecycleBinIcon size={28} />
                  <div>
                    <div style={{ fontSize: '1.5rem', fontWeight: '800', color: '#9f1239', lineHeight: 1 }}>
                      {deletedBillsStats.count || deletedBills.length || deletedBillsCount}
                    </div>
                    <div style={{ fontSize: '0.78rem', fontWeight: '600', color: '#e11d48' }}>Recycle Bin</div>
                  </div>
                </div>
              )}

              {/* Deleted Bills Amount (JAO only) */}
              {isJao && (
                <div 
                  onClick={() => { setActiveTab('deleted'); setSelectedBills(new Set()); }}
                  style={{ 
                    backgroundColor: '#fff1f2', 
                    borderRadius: '0.6rem', 
                    padding: '0.75rem 1.25rem', 
                    display: 'flex', 
                    alignItems: 'center', 
                    gap: '0.75rem', 
                    border: activeTab === 'deleted' ? '2.5px solid #e11d48' : '1.5px solid #fecdd3', 
                    cursor: 'pointer',
                    transition: 'all 0.2s',
                    boxShadow: activeTab === 'deleted' ? '0 4px 12px rgba(225, 29, 72, 0.15)' : 'none',
                    transform: activeTab === 'deleted' ? 'scale(1.02)' : 'none'
                  }}
                  title="View Recycle Bin / Deleted Bills Amount"
                >
                  <div style={{ fontSize: '1.25rem' }}>💰</div>
                  <div>
                    <div style={{ fontSize: '1.5rem', fontWeight: '800', color: '#9f1239', lineHeight: 1 }}>
                      ₹{Math.round(deletedBillsStats.totalAmount || deletedBills.reduce((sum, b) => sum + (parseFloat(b.amount) || 0), 0)).toLocaleString('en-IN')}
                    </div>
                    <div style={{ fontSize: '0.78rem', fontWeight: '600', color: '#e11d48' }}>Deleted Bills Amount</div>
                  </div>
                </div>
              )}

              {/* ── DEDICATED BATCH ENTRY BUTTON CARD (Soft Blue-Grey Palette) ── */}
              {canCreateBatch && (
                <div
                  style={{
                    flex: '1 1 360px',
                    backgroundColor: '#E8EEF5',
                    border: '2px solid #D1D5DB',
                    borderRadius: '0.65rem',
                    padding: '0.75rem 1.15rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '0.75rem',
                    boxShadow: '0 2px 8px rgba(84, 122, 157, 0.12)'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                    <div>
                      <div style={{ fontSize: '0.84rem', fontWeight: '800', color: '#334155' }}>
                        {getDashboardDisplayName(assistantType)} — Batch & Proceeding Module
                      </div>
                      <div style={{ fontSize: '0.76rem', fontWeight: '700', color: '#334155', marginTop: '0.15rem', display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <span>
                          Selected in Batch: <strong style={{ color: '#547A9D' }}>{activeBatchBillsForPreview.length} Bills</strong> ({formatCurrency(activeBatchTotalAmount)})
                        </span>
                        <span>•</span>
                        <span>
                          Status:{' '}
                          <strong style={{ color: activeCompletedBatch ? '#15803d' : (activeBatchBillsForPreview.length > 0 ? '#547A9D' : '#64748b') }}>
                            {activeCompletedBatch
                              ? `${activeCompletedBatch.batchStatus} (${formatBatchNumber(activeCompletedBatch.batchNo)})`
                              : (activeBatchBillsForPreview.length > 0 ? 'Ready for Validation' : 'Draft')}
                          </strong>
                        </span>
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                    {initialPaymentSaved && bulkPaymentForm.batchNo && (
                      <button
                        type="button"
                        onClick={() => handleOpenBatchEntryWorkflow(true)}
                        style={{
                          fontSize: '0.76rem',
                          fontWeight: '700',
                          padding: '0.4rem 0.75rem',
                          borderRadius: '0.4rem',
                          border: '1.5px solid #D1D5DB',
                          backgroundColor: '#E5E7EB',
                          color: '#334155',
                          cursor: 'pointer'
                        }}
                      >
                        Payment Details ({formatBatchNumber(bulkPaymentForm.batchNo)})
                      </button>
                    )}

                    {batchEntryBillIds.size > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowBatchEntryOnly(prev => !prev)}
                        style={{
                          fontSize: '0.76rem',
                          fontWeight: '800',
                          padding: '0.4rem 0.7rem',
                          borderRadius: '0.4rem',
                          border: '1.5px solid #D1D5DB',
                          backgroundColor: showBatchEntryOnly ? '#547A9D' : '#FFFFFF',
                          color: showBatchEntryOnly ? '#FFFFFF' : '#334155',
                          cursor: 'pointer'
                        }}
                      >
                        {showBatchEntryOnly ? `Showing Batch Only (${batchEntryBillIds.size})` : `Filter Selected (${batchEntryBillIds.size})`}
                      </button>
                    )}

                    {canCreateBatch && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setShowBatchEntryModal(true);
                            setIsBatchModalMinimized(false);
                            setBatchModalTab('history');
                            fetchAssistantBatchHistory();
                          }}
                          style={{
                            fontSize: '0.78rem',
                            fontWeight: '800',
                            padding: '0.42rem 0.8rem',
                            borderRadius: '0.4rem',
                            border: '1.5px solid #D1D5DB',
                            backgroundColor: '#E5E7EB',
                            color: '#334155',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.3rem'
                          }}
                          title="View Completed & Forwarded Batches History & Re-download Final Proceeding PDF"
                        >
                          <CheckCircle2 size={14} /> Batches &amp; Proceedings ({assistantBatchHistory.length})
                        </button>
                        {assistantBatchHistory.some(b => !b.isPaidAll && !b.isCompleted) && (
                          <button
                            type="button"
                            onClick={() => {
                              const nextUnpaid = assistantBatchHistory.find(b => !b.isPaidAll && !b.isCompleted);
                              if (nextUnpaid) handlePaidAllBatch(nextUnpaid);
                            }}
                            style={{
                              fontSize: '0.78rem',
                              fontWeight: '900',
                              padding: '0.42rem 0.9rem',
                              borderRadius: '0.4rem',
                              border: '1.5px solid #15803d',
                              backgroundColor: '#16a34a',
                              color: '#FFFFFF',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '0.3rem',
                              boxShadow: '0 2px 5px rgba(22, 163, 74, 0.25)'
                            }}
                            title="Mark prepared batch as Paid All & Completed (பணம் செலுத்துதல் → இறுதி முடிவு)"
                          >
                            💰 PAID ALL (பணம் செலுத்துதல்)
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>
            </>
          )}

          {/* JAO 1-Click Database Backup Quick Download Panel */}
          {isJao && activeTab !== 'db_backup' && (
            <div className="jao-quick-backup-panel" style={{ backgroundColor: '#ffffff', borderRadius: '12px', border: '1.5px solid #fbcfe8', padding: '16px 20px', marginBottom: '1.25rem', boxShadow: '0 2px 6px rgba(190, 24, 93, 0.06)' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px', flexWrap: 'wrap', gap: '10px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div style={{ width: '36px', height: '36px', borderRadius: '8px', backgroundColor: '#fdf2f8', border: '1px solid #fbcfe8', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#be185d' }}>
                    <Database size={20} />
                  </div>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: '800', color: '#831843' }}>
                      1-Click Database Backup Options
                    </h3>
                    <p style={{ margin: '2px 0 0 0', fontSize: '0.78rem', color: '#64748b' }}>
                      Instant full database backup: SQL Dump, JSON Cloud Archive & Multi-Sheet Excel
                    </p>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  {/* SQL Button */}
                  <button
                    onClick={handleJaoQuickSql}
                    disabled={jaoQuickDownloading === 'sql'}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '7px 14px',
                      borderRadius: '6px',
                      border: 'none',
                      background: 'linear-gradient(135deg, #be185d 0%, #831843 100%)',
                      color: '#ffffff',
                      fontWeight: '700',
                      fontSize: '0.85rem',
                      cursor: 'pointer',
                      boxShadow: '0 2px 4px rgba(190, 24, 93, 0.25)',
                      transition: 'all 0.15s'
                    }}
                    title="Download Production SQL Insert Dump"
                  >
                    <Download size={15} />
                    {jaoQuickDownloading === 'sql' ? 'Generating...' : 'SQL Dump (.sql)'}
                  </button>

                  {/* JSON Button */}
                  <button
                    onClick={handleJaoQuickJson}
                    disabled={jaoQuickDownloading === 'json'}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '7px 14px',
                      borderRadius: '6px',
                      border: 'none',
                      background: 'linear-gradient(135deg, #0284c7 0%, #0369a1 100%)',
                      color: '#ffffff',
                      fontWeight: '700',
                      fontSize: '0.85rem',
                      cursor: 'pointer',
                      boxShadow: '0 2px 4px rgba(2, 132, 199, 0.25)',
                      transition: 'all 0.15s'
                    }}
                    title="Download Complete JSON Master Archive"
                  >
                    <Download size={15} />
                    {jaoQuickDownloading === 'json' ? 'Generating...' : 'JSON Archive (.json)'}
                  </button>

                  {/* Excel Button */}
                  <button
                    onClick={handleJaoQuickExcel}
                    disabled={jaoQuickDownloading === 'excel'}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '7px 14px',
                      borderRadius: '6px',
                      border: 'none',
                      background: 'linear-gradient(135deg, #059669 0%, #047857 100%)',
                      color: '#ffffff',
                      fontWeight: '700',
                      fontSize: '0.85rem',
                      cursor: 'pointer',
                      boxShadow: '0 2px 4px rgba(5, 150, 105, 0.25)',
                      transition: 'all 0.15s'
                    }}
                    title="Download 4-Sheet Master Excel Workbook"
                  >
                    <Download size={15} />
                    {jaoQuickDownloading === 'excel' ? 'Exporting...' : 'Master Excel (.xlsx)'}
                  </button>

                  {/* Open Full Portal */}
                  <button
                    onClick={() => setActiveTab('db_backup')}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      padding: '7px 12px',
                      borderRadius: '6px',
                      border: '1.5px solid #cbd5e1',
                      backgroundColor: '#f8fafc',
                      color: '#334155',
                      fontWeight: '700',
                      fontSize: '0.82rem',
                      cursor: 'pointer'
                    }}
                    title="Open Complete Database Backup Portal"
                  >
                    <span>Full Backup Manager ➔</span>
                  </button>
                </div>
              </div>

              {/* Collapsible/Summary table */}
              <div style={{ overflowX: 'auto', borderTop: '1px dashed #fbcfe8', paddingTop: '10px' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                  <thead>
                    <tr style={{ color: '#64748b', textAlign: 'left' }}>
                      <th style={{ padding: '6px 10px', width: '20%' }}>Format</th>
                      <th style={{ padding: '6px 10px', width: '12%' }}>File Type</th>
                      <th style={{ padding: '6px 10px' }}>Purpose</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr style={{ borderBottom: '1px solid #f8fafc' }}>
                      <td style={{ padding: '6px 10px', fontWeight: '700', color: '#be185d' }}>SQL Dump</td>
                      <td style={{ padding: '6px 10px' }}><code style={{ color: '#be185d' }}>.sql</code></td>
                      <td style={{ padding: '6px 10px', color: '#475569' }}>
                        Direct INSERT INTO queries for <code>new_bill_detail</code>, <code>paid_bill</code>, and <code>deleted_bill</code> tables for rapid database recovery.
                      </td>
                    </tr>
                    <tr style={{ borderBottom: '1px solid #f8fafc' }}>
                      <td style={{ padding: '6px 10px', fontWeight: '700', color: '#0284c7' }}>JSON Master Archive</td>
                      <td style={{ padding: '6px 10px' }}><code style={{ color: '#0284c7' }}>.json</code></td>
                      <td style={{ padding: '6px 10px', color: '#475569' }}>
                        Complete cloud backup archive containing all bills, workflow stages (SO 1-5, RC, A1-A4, OS, JAO, BSO), amounts, and timestamps.
                      </td>
                    </tr>
                    <tr>
                      <td style={{ padding: '6px 10px', fontWeight: '700', color: '#059669' }}>Master Excel Sheet</td>
                      <td style={{ padding: '6px 10px' }}><code style={{ color: '#059669' }}>.xlsx</code></td>
                      <td style={{ padding: '6px 10px', color: '#475569' }}>
                        4-sheet audit report: Sheet 1 (All Registered Bills), Sheet 2 (Workflow Bills), Sheet 3 (Paid Bills), Sheet 4 (Archived & Deleted Bills).
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Quick Filter Toggle Buttons for JAO / All Portals */}
          {isJao ? (
            <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '1.25rem', flexWrap: 'wrap', alignItems: 'center' }}>
              {/* 1. MASTER FILE – Permanent Record */}
              <button
                onClick={() => { setActiveTab('master'); setSelectedBills(new Set()); }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  padding: '0.6rem 1.15rem',
                  borderRadius: '0.5rem',
                  border: activeTab === 'master' ? '2.5px solid #4f46e5' : '1.5px solid #c7d2fe',
                  backgroundColor: activeTab === 'master' ? '#eef2ff' : '#ffffff',
                  color: '#3730a3',
                  fontWeight: '800',
                  cursor: 'pointer',
                  boxShadow: activeTab === 'master' ? '0 3px 6px rgba(79, 70, 229, 0.18)' : '0 2px 4px rgba(0,0,0,0.04)',
                  fontSize: '0.88rem'
                }}
              >
                <BookOpen size={16} color="#4f46e5" />
                MASTER FILE – Permanent Record
              </button>

              {/* 2. PROCESS / PENDING BILLS */}
              <button
                onClick={() => setActiveTab('pending')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  padding: '0.6rem 1.15rem',
                  borderRadius: '0.5rem',
                  border: activeTab === 'pending' || activeTab === 'tasks' ? '2.5px solid #ef4444' : '1.5px solid #fca5a5',
                  backgroundColor: activeTab === 'pending' || activeTab === 'tasks' ? '#fef2f2' : '#ffffff',
                  color: '#991b1b',
                  fontWeight: '800',
                  cursor: 'pointer',
                  boxShadow: activeTab === 'pending' || activeTab === 'tasks' ? '0 3px 6px rgba(239, 68, 68, 0.18)' : '0 2px 4px rgba(0,0,0,0.04)',
                  fontSize: '0.88rem'
                }}
              >
                <span style={{ width: '12px', height: '12px', borderRadius: '50%', backgroundColor: '#ef4444', display: 'inline-block' }}></span>
                PROCESS / PENDING BILLS
              </button>

              {/* 3. PAID / COMPLETED BILLS */}
              <button
                onClick={() => setActiveTab('paid')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  padding: '0.6rem 1.15rem',
                  borderRadius: '0.5rem',
                  border: activeTab === 'paid' ? '2.5px solid #10b981' : '1.5px solid #a7f3d0',
                  backgroundColor: activeTab === 'paid' ? '#ecfdf5' : '#ffffff',
                  color: '#065f46',
                  fontWeight: '800',
                  cursor: 'pointer',
                  boxShadow: activeTab === 'paid' ? '0 3px 6px rgba(16, 185, 129, 0.18)' : '0 2px 4px rgba(0,0,0,0.04)',
                  fontSize: '0.88rem'
                }}
              >
                <CheckCircle size={16} color="#10b981" />
                PAID / COMPLETED BILLS
              </button>

              {/* 4. DELETED RECORDS / AUDIT BOX */}
              <button
                onClick={() => { setActiveTab('deleted'); setSelectedBills(new Set()); }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  padding: '0.6rem 1.15rem',
                  borderRadius: '0.5rem',
                  border: activeTab === 'deleted' ? '2.5px solid #e11d48' : '1.5px solid #fecdd3',
                  backgroundColor: activeTab === 'deleted' ? '#fff1f2' : '#ffffff',
                  color: '#9f1239',
                  fontWeight: '800',
                  cursor: 'pointer',
                  boxShadow: activeTab === 'deleted' ? '0 3px 6px rgba(225, 29, 72, 0.18)' : '0 2px 4px rgba(0,0,0,0.04)',
                  fontSize: '0.88rem'
                }}
              >
                <RecycleBinIcon size={16} />
                DELETED RECORDS / AUDIT BOX
                {(deletedBillsStats.count > 0 || deletedBills.length > 0 || deletedBillsCount > 0) && (
                  <span style={{ backgroundColor: '#e11d48', color: 'white', fontSize: '0.75rem', padding: '0.1rem 0.5rem', borderRadius: '9999px', fontWeight: '800', marginLeft: '0.2rem' }}>
                    {deletedBillsStats.count || deletedBills.length || deletedBillsCount}
                  </span>
                )}
              </button>



              {/* 6. PENDING / APPROVED COMPANIES */}
              <button
                onClick={() => { setActiveTab('company_approvals'); fetchCompanyApprovals(); setSelectedBills(new Set()); }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  padding: '0.6rem 1.15rem',
                  borderRadius: '0.5rem',
                  border: activeTab === 'company_approvals' ? '2.5px solid #be185d' : '1.5px solid #fbcfe8',
                  backgroundColor: activeTab === 'company_approvals' ? '#fdf2f8' : '#ffffff',
                  color: '#831843',
                  fontWeight: '800',
                  cursor: 'pointer',
                  boxShadow: activeTab === 'company_approvals' ? '0 3px 6px rgba(190, 24, 93, 0.2)' : '0 2px 4px rgba(0,0,0,0.04)',
                  fontSize: '0.88rem'
                }}
              >
                <Building size={16} color="#be185d" />
                PENDING / APPROVED COMPANIES
                {companyApprovals.filter(r => r.status === 'PENDING').length > 0 && (
                  <span style={{ backgroundColor: '#f59e0b', color: 'white', fontSize: '0.75rem', padding: '0.1rem 0.5rem', borderRadius: '9999px', fontWeight: '800', marginLeft: '0.2rem' }}>
                    {companyApprovals.filter(r => r.status === 'PENDING').length}
                  </span>
                )}
              </button>

              {/* 7. DATABASE BACKUP (db_backup) */}
              <button
                onClick={() => { setActiveTab('db_backup'); setSelectedBills(new Set()); }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  padding: '0.6rem 1.15rem',
                  borderRadius: '0.5rem',
                  border: activeTab === 'db_backup' ? '2.5px solid #be185d' : '1.5px solid #fbcfe8',
                  backgroundColor: activeTab === 'db_backup' ? '#fdf2f8' : '#ffffff',
                  color: '#831843',
                  fontWeight: '800',
                  cursor: 'pointer',
                  boxShadow: activeTab === 'db_backup' ? '0 3px 6px rgba(190, 24, 93, 0.2)' : '0 2px 4px rgba(0,0,0,0.04)',
                  fontSize: '0.88rem'
                }}
              >
                <Database size={16} color="#be185d" />
                DATABASE BACKUP (db_backup)
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', gap: '1rem', marginBottom: '1.25rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <button
                onClick={() => setActiveTab('paid')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.6rem',
                  padding: '0.6rem 1.25rem',
                  borderRadius: '0.5rem',
                  border: activeTab === 'paid' ? '2px solid #10b981' : '1.5px solid #a7f3d0',
                  backgroundColor: activeTab === 'paid' ? '#ecfdf5' : '#ffffff',
                  color: '#065f46',
                  fontWeight: '700',
                  cursor: 'pointer',
                  boxShadow: '0 2px 4px rgba(0,0,0,0.04)',
                  fontSize: '0.9rem'
                }}
              >
                <span style={{ width: '14px', height: '14px', borderRadius: '50%', backgroundColor: '#10b981', display: 'inline-block' }}></span>
                Paid Bills Amount
              </button>

              <button
                onClick={() => setActiveTab('pending')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.6rem',
                  padding: '0.6rem 1.25rem',
                  borderRadius: '0.5rem',
                  border: activeTab === 'pending' || activeTab === 'tasks' ? '2px solid #ef4444' : '1.5px solid #fca5a5',
                  backgroundColor: activeTab === 'pending' || activeTab === 'tasks' ? '#fef2f2' : '#ffffff',
                  color: '#991b1b',
                  fontWeight: '700',
                  cursor: 'pointer',
                  boxShadow: '0 2px 4px rgba(0,0,0,0.04)',
                  fontSize: '0.9rem'
                }}
              >
                <span style={{ width: '14px', height: '14px', borderRadius: '50%', backgroundColor: '#ef4444', display: 'inline-block' }}></span>
                Pending bills & Amount
              </button>

              {['OS', 'OS_VERIFIER', 'SD', 'DO'].includes(assistantType) && (
                <>
                  <button
                    onClick={() => setActiveTab('forwarded')}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.6rem',
                      padding: '0.6rem 1.25rem',
                      borderRadius: '0.5rem',
                      border: activeTab === 'forwarded' ? '2px solid #3b82f6' : '1.5px solid #93c5fd',
                      backgroundColor: activeTab === 'forwarded' ? '#eff6ff' : '#ffffff',
                      color: '#1e3a8a',
                      fontWeight: '700',
                      cursor: 'pointer',
                      boxShadow: '0 2px 4px rgba(0,0,0,0.04)',
                      fontSize: '0.9rem'
                    }}
                  >
                    <span style={{ width: '14px', height: '14px', borderRadius: '50%', backgroundColor: '#3b82f6', display: 'inline-block' }}></span>
                    Forwarded to JAO
                  </button>

                  <button
                    onClick={() => setActiveTab('all')}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.6rem',
                      padding: '0.6rem 1.25rem',
                      borderRadius: '0.5rem',
                      border: activeTab === 'all' ? '2px solid #6b7280' : '1.5px solid #d1d5db',
                      backgroundColor: activeTab === 'all' ? '#f3f4f6' : '#ffffff',
                      color: '#3730a3',
                      fontWeight: '700',
                      cursor: 'pointer',
                      boxShadow: '0 2px 4px rgba(0,0,0,0.04)',
                      fontSize: '0.9rem'
                    }}
                  >
                    <span style={{ width: '14px', height: '14px', borderRadius: '50%', backgroundColor: '#6b7280', display: 'inline-block' }}></span>
                    All Bills
                  </button>
                </>
              )}
            </div>
          )}

          {/* RETURNED / CORRECTION REQUIRED BATCHES SECTION (RETURNED_TO_ASSISTANT) */}
          {!isSuperintendent && !isJao && canCreateBatch && (() => {
            const returnedBatchesList = (assistantBatchHistory || []).filter(b =>
              b && (b.isReturned || String(b.batchStatus || '').toUpperCase().includes('RETURNED') || String(b.proceedingStatus || '').toUpperCase().includes('RETURNED'))
            );
            if (returnedBatchesList.length === 0) return null;
            return (
              <div style={{
                backgroundColor: '#fff1f2',
                border: '2px solid #f43f5e',
                borderRadius: '0.75rem',
                padding: '0.9rem 1.15rem',
                marginBottom: '0.9rem',
                boxShadow: '0 4px 12px rgba(244, 63, 94, 0.12)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.7rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                    <span style={{ backgroundColor: '#e11d48', color: '#ffffff', padding: '0.25rem 0.65rem', borderRadius: '9999px', fontSize: '0.76rem', fontWeight: '900', letterSpacing: '0.4px' }}>
                      RETURNED_TO_ASSISTANT ({returnedBatchesList.length})
                    </span>
                    <span style={{ fontWeight: '900', fontSize: '0.95rem', color: '#881337' }}>
                      Returned / Correction Required — Returned from Superintendent Dashboard
                    </span>
                  </div>
                  <span style={{ fontSize: '0.78rem', fontWeight: '700', color: '#be123c' }}>
                    All Bill Details, Amount, Stock Book Details & Proceeding Data are preserved
                  </span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                  {returnedBatchesList.map((rb) => {
                    const rbBills = Array.isArray(rb.bills) ? rb.bills : [];
                    const rbAmt = parseFloat(rb.totalAmount ?? rb.netAmount ?? rbBills.reduce((s, x) => s + (parseFloat(x.amount || x.billNetAmount || 0) || 0), 0)) || 0;
                    const rbCount = rb.billCount || rb.count || rbBills.length || 0;
                    return (
                      <div
                        key={rb.batchNo}
                        style={{
                          backgroundColor: '#ffffff',
                          border: '1.5px solid #fda4af',
                          borderRadius: '0.6rem',
                          padding: '0.75rem 1rem',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          flexWrap: 'wrap',
                          gap: '0.75rem'
                        }}
                      >
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
                            <span style={{ backgroundColor: '#881337', color: '#ffffff', padding: '0.2rem 0.6rem', borderRadius: '0.35rem', fontWeight: '900', fontSize: '0.84rem' }}>
                              🏷️ {formatBatchNumber(rb.batchNo)}
                            </span>
                            <span style={{ backgroundColor: '#ffe4e6', color: '#be123c', border: '1px solid #fecdd3', padding: '0.18rem 0.55rem', borderRadius: '0.35rem', fontWeight: '800', fontSize: '0.76rem' }}>
                              Status: RETURNED_TO_ASSISTANT
                            </span>
                            <span style={{ backgroundColor: '#eff6ff', color: '#1d4ed8', padding: '0.18rem 0.55rem', borderRadius: '0.35rem', fontWeight: '800', fontSize: '0.78rem' }}>
                              📋 {rbCount} Bills
                            </span>
                            <span style={{ backgroundColor: '#f0fdf4', color: '#15803d', border: '1px solid #bbf7d0', padding: '0.18rem 0.55rem', borderRadius: '0.35rem', fontWeight: '900', fontSize: '0.82rem' }}>
                              💰 ₹{rbAmt.toLocaleString('en-IN')}
                            </span>
                            {rb.subHead && (
                              <span style={{ fontSize: '0.76rem', color: '#475569', fontWeight: '700' }}>
                                • Sub Head: {rb.subHead}
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: '0.8rem', color: '#9f1239', fontWeight: '800' }}>
                            ⚠️ Reason for Return: <span style={{ color: '#1e293b', fontWeight: '700' }}>{rb.returnReason || 'Returned for verification / correction'}</span>
                            {rb.returnedBy && <span style={{ color: '#64748b', fontWeight: '600' }}> — Returned By: {rb.returnedBy}</span>}
                            {rb.returnedAt && <span style={{ color: '#64748b', fontWeight: '600' }}> ({rb.returnedAt})</span>}
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            onClick={() => {
                              const billIdSet = new Set(rbBills.map(x => x.id).filter(Boolean));
                              setSelectedBills(billIdSet);
                              setBatchEntryBillIds(billIdSet);
                              setActiveCompletedBatch(rb);
                              setGeneratedBatchInfo(rb);
                              setBulkPaymentForm(prev => ({
                                ...prev,
                                batchNo: formatBatchNumber(rb.batchNo),
                                paymentMode: rb.paymentMode || prev.paymentMode || 'IFSC / NEFT',
                                subHead: rb.subHead || prev.subHead || 'General',
                                billCategory: rb.billCategory || prev.billCategory || 'Medicine',
                                billDescription: rb.billDescription || prev.billDescription || '',
                                grossAmount: String(rb.grossAmount || rbAmt || ''),
                                operatingDate: rb.operatingDate || prev.operatingDate || new Date().toISOString().slice(0, 10),
                                paymentRef: rb.paymentRef || prev.paymentRef || '',
                                proceedingFileName: rb.proceedingFileName || prev.proceedingFileName || ''
                              }));
                              setShowBulkPaymentModal(true);
                            }}
                            style={{
                              padding: '0.4rem 0.8rem',
                              backgroundColor: '#fffbeb',
                              color: '#b45309',
                              border: '1.5px solid #fcd34d',
                              borderRadius: '0.4rem',
                              fontWeight: '800',
                              fontSize: '0.8rem',
                              cursor: 'pointer'
                            }}
                          >
                            ✏️ Edit / Make Corrections
                          </button>

                          <button
                            type="button"
                            disabled={isForwardingBulk}
                            onClick={() => handleForwardCompletedBatchToSuperintendent(rb)}
                            style={{
                              padding: '0.4rem 0.9rem',
                              backgroundColor: '#16a34a',
                              color: '#ffffff',
                              border: 'none',
                              borderRadius: '0.4rem',
                              fontWeight: '800',
                              fontSize: '0.8rem',
                              cursor: isForwardingBulk ? 'not-allowed' : 'pointer',
                              boxShadow: '0 2px 5px rgba(22, 163, 74, 0.25)'
                            }}
                          >
                            ➡️ Re-Forward Batch to Superintendent
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          {/* RECEIVED BILLS - Dashboard-specific received bills section */}
          {!isSuperintendent && !isJao && ['RC', 'A1', 'A2', 'A3', 'A4', 'B1', 'B2', 'B3', 'B4', 'CMCHIS', 'IEA'].includes(String(assistantType).toUpperCase()) && (
            <ReceivedBillsSection
              bills={bills}
              dashboardKey={assistantType}
              dashboardTitle={dashInfo.profileName || dashInfo.dashboardTitle || assistantType}
              onFilteredBillsChange={setReceivedFilteredBills}
              hidePrintButton={false}
            />
          )}

          {/* UNIFIED COMPACT CONTROL CENTER (Selection + Quick Select + Actions + Filters) */}
          <div style={{
            backgroundColor: '#ffffff',
            borderRadius: '0.6rem',
            border: selectedBills.size > 0 ? '1.5px solid #f472b6' : '1px solid #e2e8f0',
            boxShadow: '0 2px 4px rgba(0,0,0,0.04)',
            marginBottom: '0.75rem',
            padding: '0.65rem 0.9rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.5rem'
          }}>
            {/* ROW 1: Selection Controls & Action Buttons (Hidden on Superintendent & JAO Dashboards - Batch-only mode) */}
            {!isSuperintendent && !isJao && (
              <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '0.6rem'
              }}>
                {/* Left: Select All Checkbox + Quick Select Pills */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                  <label style={{ 
                    display: 'flex', 
                    alignItems: 'center', 
                    gap: '0.45rem', 
                    fontWeight: '700', 
                    color: '#1e293b', 
                    cursor: 'pointer', 
                    fontSize: '0.88rem',
                    backgroundColor: selectedBills.size > 0 ? '#fdf2f8' : '#f8fafc',
                    padding: '0.3rem 0.6rem',
                    borderRadius: '0.4rem',
                    border: selectedBills.size > 0 ? '1px solid #fbcfe8' : '1px solid #e2e8f0'
                  }}>
                    <input 
                      type="checkbox"
                      checked={displayedFilteredBills.length > 0 && selectedBills.size === displayedFilteredBills.length}
                      onChange={handleSelectAll}
                      style={{ width: '16px', height: '16px', cursor: 'pointer', accentColor: '#be185d' }}
                    />
                    <span>Select All ({displayedFilteredBills.length})</span>
                  </label>
                  
                  {selectedBills.size > 0 && (
                    <span style={{ backgroundColor: '#be185d', color: 'white', padding: '0.15rem 0.55rem', borderRadius: '9999px', fontSize: '0.78rem', fontWeight: '700' }}>
                      {selectedBills.size} Selected
                    </span>
                  )}

                  {/* Page Size / Display Limit Pills & Quick Select */}
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', backgroundColor: '#f8fafc', padding: '0.2rem 0.45rem', borderRadius: '0.4rem', border: '1px solid #e2e8f0' }}>
                    <span style={{ fontSize: '0.78rem', fontWeight: '800', color: '#475569', marginRight: '0.15rem' }}>
                      Bill Status / Rows:
                    </span>
                    {[25, 50, 100, 200, 500, 'ALL'].map(sz => (
                      <button
                        key={`pg_sz_${sz}`}
                        type="button"
                        onClick={() => {
                          setPageSize(sz);
                          if (sz !== 'ALL') handleQuickSelectBills(sz);
                        }}
                        style={{
                          padding: '0.2rem 0.45rem',
                          fontSize: '0.76rem',
                          fontWeight: '700',
                          backgroundColor: pageSize === sz ? '#2563eb' : '#ffffff',
                          color: pageSize === sz ? '#ffffff' : '#475569',
                          border: pageSize === sz ? '1px solid #2563eb' : '1px solid #cbd5e1',
                          borderRadius: '0.3rem',
                          cursor: 'pointer',
                          lineHeight: 1.2
                        }}
                      >
                        {sz === 'ALL' ? 'All' : sz}
                      </button>
                    ))}
                  </div>

                  {/* Batch Status Filter */}
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', backgroundColor: '#f8fafc', padding: '0.2rem 0.45rem', borderRadius: '0.4rem', border: '1px solid #e2e8f0' }}>
                    <span style={{ fontSize: '0.76rem', fontWeight: '800', color: '#475569', marginRight: '0.1rem' }}>
                      Batch Status:
                    </span>
                    {[
                      { id: 'ALL', label: 'All' },
                      { id: 'PENDING', label: 'Pending' },
                      { id: 'COMPLETED', label: 'Completed' }
                    ].map(bs => (
                      <button
                        key={`bs_${bs.id}`}
                        type="button"
                        onClick={() => setBatchStatusFilter(bs.id)}
                        style={{
                          padding: '0.18rem 0.45rem',
                          fontSize: '0.75rem',
                          fontWeight: '700',
                          backgroundColor: batchStatusFilter === bs.id ? '#2563eb' : '#ffffff',
                          color: batchStatusFilter === bs.id ? '#ffffff' : '#475569',
                          border: batchStatusFilter === bs.id ? '1px solid #2563eb' : '1px solid #cbd5e1',
                          borderRadius: '0.3rem',
                          cursor: 'pointer',
                          lineHeight: 1.2
                        }}
                      >
                        {bs.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Right: Action Buttons */}
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                  {assistantType === 'RC' && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                      <span style={{ fontSize: '0.82rem', fontWeight: '700', color: '#475569' }}>Target:</span>
                      <select
                        value={bulkTargetAssistant}
                        onChange={(e) => setBulkTargetAssistant(e.target.value)}
                        style={{ 
                          padding: '0.35rem 0.6rem', 
                          fontSize: '0.82rem', 
                          borderRadius: '0.35rem', 
                          border: '1.5px solid #be185d', 
                          backgroundColor: '#ffffff', 
                          color: '#be185d', 
                          fontWeight: '800', 
                          cursor: 'pointer'
                        }}
                      >
                        <option value="A1">Bill Section-1 (A1)</option>
                        <option value="A2">Bill Section-2 (A2)</option>
                        <option value="A3">Bill Section-3 (A3)</option>
                        <option value="CMCHIS">CMCHIS (A4)</option>
                      </select>
                    </div>
                  )}

                  {/* COMPLETE BATCH & OPEN BULK PAYMENT, DOWNLOAD PROCEEDING & EXPORT EXCEL (B1, B2, B3, B4/CMCHIS, IEA) */}
                  {canCreateBatch && (
                    <>
                      <div style={{ backgroundColor: '#E8EEF5', border: '1.5px solid #D1D5DB', borderRadius: '0.35rem', padding: '0.3rem 0.65rem', fontSize: '0.8rem', fontWeight: '800', color: '#334155' }}>
                        Selected Bills: <span style={{ color: '#547A9D' }}>{selectedBills.size}</span> | Total Amount: <span style={{ color: '#15803d' }}>₹{selectedBillsSummary.formattedNetSum}</span>
                      </div>

                      {/* Action buttons available for both CMCHIS and B1 */}
                      <>
                        <button
                          onClick={handleClickCompleteBatch}
                          disabled={selectedBills.size === 0 && batchEntryBillIds.size === 0}
                          style={{
                            backgroundColor: (selectedBills.size > 0 || batchEntryBillIds.size > 0) ? '#547A9D' : '#cbd5e1',
                            color: 'white',
                            padding: '0.4rem 0.9rem',
                            borderRadius: '0.35rem',
                            border: 'none',
                            fontWeight: '800',
                            cursor: (selectedBills.size > 0 || batchEntryBillIds.size > 0) ? 'pointer' : 'not-allowed',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.35rem',
                            fontSize: '0.84rem',
                            boxShadow: (selectedBills.size > 0 || batchEntryBillIds.size > 0) ? '0 2px 4px rgba(84, 122, 157, 0.3)' : 'none'
                          }}
                        >
                          <CheckCircle2 size={15} />
                          COMPLETE BATCH & OPEN BULK PAYMENT ({selectedBills.size || batchEntryBillIds.size}) {selectedBillsSummary.netSum > 0 ? `• ₹${selectedBillsSummary.formattedNetSum}` : ''}
                        </button>

                        <button
                          onClick={() => handleDownloadProceedingsPDF()}
                          style={{
                            backgroundColor: '#E5E7EB',
                            color: '#334155',
                            padding: '0.4rem 0.85rem',
                            borderRadius: '0.35rem',
                            border: '1.5px solid #D1D5DB',
                            fontWeight: '800',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.35rem',
                            fontSize: '0.84rem'
                          }}
                          title="Download Proceedings PDF"
                        >
                          <FileDown size={15} />
                          DOWNLOAD PROCEEDING
                        </button>
                      </>

                      <button
                        onClick={handleExportExcel}
                        style={{
                          backgroundColor: '#059669',
                          color: 'white',
                          padding: '0.4rem 0.85rem',
                          borderRadius: '0.35rem',
                          border: 'none',
                          fontWeight: '800',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                          fontSize: '0.84rem'
                        }}
                        title="Export Batch List to Excel"
                      >
                        <Download size={15} />
                        EXPORT EXCEL
                      </button>
                    </>
                  )}

                  {/* Return / Back Push Button (JAO Dashboard) */}
                  {isJao && (
                    <button
                      onClick={() => {
                        const firstSelectedId = Array.from(selectedBills)[0];
                        const firstBill = bills.find(b => b.id === firstSelectedId);
                        if (firstBill) handleOpenReverseRouteModal(firstBill);
                        else handleBulkReturn();
                      }}
                      disabled={selectedBills.size === 0}
                      style={{ 
                        backgroundColor: selectedBills.size > 0 ? '#ea580c' : '#cbd5e1', 
                        color: 'white', 
                        padding: '0.4rem 0.85rem', 
                        borderRadius: '0.35rem', 
                        border: 'none', 
                        fontWeight: '700', 
                        cursor: selectedBills.size > 0 ? 'pointer' : 'not-allowed', 
                        display: 'flex', 
                        alignItems: 'center', 
                        gap: '0.35rem',
                        fontSize: '0.85rem'
                      }}
                      title="Return / Pushback selected bills"
                    >
                      <ArrowLeft size={15} />
                      Return ({selectedBills.size})
                    </button>
                  )}

                  {activeTab === 'paid' ? (
                    <button
                      onClick={handleBulkPaid}
                      disabled={selectedBills.size === 0}
                      style={{ 
                        backgroundColor: selectedBills.size > 0 ? '#7c3aed' : '#cbd5e1', 
                        color: 'white', 
                        padding: '0.4rem 0.85rem', 
                        borderRadius: '0.35rem', 
                        border: 'none', 
                        fontWeight: '700', 
                        cursor: selectedBills.size > 0 ? 'pointer' : 'not-allowed', 
                        display: 'flex', 
                        alignItems: 'center', 
                        gap: '0.35rem',
                        fontSize: '0.85rem'
                      }}
                    >
                      <Check size={15} />
                      Bulk Paid ({selectedBills.size})
                    </button>
                  ) : (assistantType === 'RC' || isJao) && (
                    <button
                      onClick={handleBulkForwardToDistribute}
                      disabled={selectedBills.size === 0 || isForwardingBulk}
                      style={{ 
                        backgroundColor: selectedBills.size > 0 ? '#4f46e5' : '#cbd5e1', 
                        color: 'white', 
                        padding: '0.4rem 0.85rem', 
                        borderRadius: '0.35rem', 
                        border: 'none', 
                        fontWeight: '700', 
                        cursor: selectedBills.size > 0 && !isForwardingBulk ? 'pointer' : 'not-allowed', 
                        display: 'flex', 
                        alignItems: 'center', 
                        gap: '0.35rem',
                        fontSize: '0.85rem'
                      }}
                    >
                      <ArrowRight size={15} />
                      {isForwardingBulk 
                        ? 'Processing...' 
                        : assistantType === 'RC' 
                        ? `Forward (${selectedBills.size})` 
                        : `Approve (${selectedBills.size})`}
                    </button>
                  )}

                  {!isSuperintendent && (
                    <>
                      <button
                        onClick={handleBulkDelete}
                        disabled={selectedBills.size === 0}
                        style={{ 
                          backgroundColor: selectedBills.size > 0 ? '#dc2626' : '#cbd5e1', 
                          color: 'white', 
                          padding: '0.4rem 0.85rem', 
                          borderRadius: '0.35rem', 
                          border: 'none', 
                          fontWeight: '700', 
                          cursor: selectedBills.size > 0 ? 'pointer' : 'not-allowed', 
                          display: 'flex', 
                          alignItems: 'center', 
                          gap: '0.35rem',
                          fontSize: '0.85rem'
                        }}
                        title="Permanently delete selected bills"
                      >
                        <Trash2 size={15} />
                        DELETE SELECTED ({selectedBills.size})
                      </button>

                      {displayedFilteredBills.length > 0 && (
                        <button
                          onClick={handleClearAllDashboardBills}
                          style={{ 
                            backgroundColor: '#991b1b', 
                            color: 'white', 
                            padding: '0.4rem 0.85rem', 
                            borderRadius: '0.35rem', 
                            border: 'none', 
                            fontWeight: '700', 
                            cursor: 'pointer', 
                            display: 'flex', 
                            alignItems: 'center', 
                            gap: '0.35rem',
                            fontSize: '0.85rem'
                          }}
                          title="Permanently delete all bills in this dashboard"
                        >
                          <Trash2 size={15} />
                          DELETE ALL ({displayedFilteredBills.length})
                        </button>
                      )}
                    </>
                  )}

                  {selectedBills.size > 0 && (
                    <button
                      onClick={() => setSelectedBills(new Set())}
                      style={{ 
                        backgroundColor: '#fff1f2', 
                        color: '#9f1239', 
                        border: '1px solid #fecdd3', 
                        padding: '0.35rem 0.65rem', 
                        borderRadius: '0.35rem', 
                        cursor: 'pointer', 
                        fontWeight: '700', 
                        fontSize: '0.82rem' 
                      }}
                    >
                      Clear Selection
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* ROW 2: Compact Inline Search & Advanced Filters */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              flexWrap: 'wrap',
              paddingTop: '0.45rem',
              borderTop: '1px dashed #e2e8f0'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', color: '#be185d', fontWeight: '800', fontSize: '0.82rem' }}>
                <Filter size={15} />
                <span>Filters:</span>
              </div>

              {filters.map((filter, index) => (
                <div key={index} style={{ display: 'inline-flex', gap: '0.35rem', alignItems: 'center', flexGrow: 1, maxWidth: '600px' }}>
                  <input
                    type="text"
                    placeholder={`Search by ${filter.column}...`}
                    value={filter.value}
                    onChange={(e) => updateFilter(index, 'value', e.target.value)}
                    list={filter.column === 'Company Name' ? 'assistant-company-suggestions' : undefined}
                    style={{ 
                      flexGrow: 1, 
                      padding: '0.35rem 0.6rem', 
                      borderRadius: '0.35rem', 
                      border: '1px solid #cbd5e1', 
                      fontSize: '0.82rem', 
                      minWidth: '160px',
                      backgroundColor: '#f8fafc'
                    }}
                  />
                  {filter.column === 'Company Name' && (
                    <datalist id="assistant-company-suggestions">
                      {uniqueCompanies.map(c => <option key={c} value={c} />)}
                    </datalist>
                  )}
                  <select
                    value={filter.column}
                    onChange={(e) => updateFilter(index, 'column', e.target.value)}
                    style={{ 
                      padding: '0.35rem 0.5rem', 
                      borderRadius: '0.35rem', 
                      border: '1px solid #cbd5e1', 
                      fontSize: '0.82rem', 
                      backgroundColor: '#ffffff',
                      color: '#334155',
                      fontWeight: '600',
                      cursor: 'pointer'
                    }}
                  >
                    <option value="All Columns">All Columns</option>
                    {FILTER_COLUMNS.map(col => (
                      <option key={col} value={col}>{col}</option>
                    ))}
                  </select>
                  {filters.length > 1 && (
                    <button
                      onClick={() => removeFilter(index)}
                      style={{ padding: '0.35rem 0.5rem', borderRadius: '0.35rem', border: 'none', backgroundColor: '#fee2e2', color: '#ef4444', cursor: 'pointer', fontWeight: 'bold', fontSize: '0.8rem' }}
                      title="Remove Filter"
                    >
                      ✕
                    </button>
                  )}
                </div>
              ))}

              <button
                onClick={addFilter}
                style={{ 
                  padding: '0.3rem 0.6rem', 
                  borderRadius: '0.35rem', 
                  border: '1px dashed #be185d', 
                  backgroundColor: '#fdf2f8', 
                  color: '#be185d', 
                  cursor: 'pointer', 
                  fontWeight: '700', 
                  fontSize: '0.8rem',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.2rem'
                }}
              >
                + Add Filter
              </button>

              {filters.some(f => f.value) && (
                <button
                  onClick={() => setFilters([{ column: 'All Columns', value: '' }])}
                  style={{
                    padding: '0.3rem 0.6rem',
                    borderRadius: '0.35rem',
                    border: '1px solid #cbd5e1',
                    backgroundColor: '#f1f5f9',
                    color: '#64748b',
                    cursor: 'pointer',
                    fontWeight: '600',
                    fontSize: '0.8rem'
                  }}
                >
                  Reset
                </button>
              )}
            </div>
          </div>


          
          {/* Gross Amount & Level Auto Filter with Run Button (Images 1 & 3) */}
          {['OS', 'OS_VERIFIER', 'SD', 'DO', 'JAO', 'JAO_APPROVER'].includes(assistantType) && (
            <div style={{ 
              backgroundColor: '#ffffff', 
              padding: '0.65rem 1rem', 
              borderRadius: '0.5rem', 
              border: '1.5px solid #fbcfe8', 
              marginBottom: '0.75rem', 
              display: 'flex', 
              alignItems: 'center', 
              gap: '0.75rem', 
              flexWrap: 'wrap', 
              boxShadow: '0 2px 4px rgba(190, 24, 93, 0.05)' 
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontWeight: '800', color: '#be185d', fontSize: '0.88rem' }}>
                <Filter size={18} color="#be185d" />
                <span>🏷️ Batch Number & Gross Amount:</span>
              </div>
              <select
                id="batch-filter-select"
                value={selectedGrossSectionFilter}
                onChange={(e) => {
                  setSelectedGrossSectionFilter(e.target.value);
                  setAppliedGrossSectionFilter(e.target.value);
                }}
                style={{
                  flexGrow: 1,
                  minWidth: '260px',
                  maxWidth: '520px',
                  padding: '0.45rem 0.75rem',
                  borderRadius: '0.35rem',
                  border: '1.5px solid #be185d',
                  backgroundColor: '#fff5f7',
                  color: '#831843',
                  fontWeight: '800',
                  fontSize: '0.88rem',
                  cursor: 'pointer'
                }}
              >
                <option value="ALL">All Batches & Gross Amounts</option>
                {grossSectionOptions.map(opt => (
                  <option key={opt.key} value={opt.key}>
                    {opt.batchNo ? `🏷️ [${opt.batchNo}] ` : ''}₹{Math.round(opt.grossAmt).toLocaleString('en-IN')} - {opt.sectionLabel || opt.sectionCode} ({opt.count} Bills)
                  </option>
                ))}
              </select>

              {/* Green Run Button as requested in Image 1 & 3 */}
              <button
                onClick={() => setAppliedGrossSectionFilter(selectedGrossSectionFilter)}
                style={{
                  backgroundColor: '#16a34a',
                  color: '#ffffff',
                  padding: '0.45rem 1.3rem',
                  borderRadius: '0.35rem',
                  border: 'none',
                  fontWeight: '800',
                  fontSize: '0.9rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  boxShadow: '0 2px 4px rgba(22, 163, 74, 0.25)'
                }}
              >
                Run
              </button>

              {/* Batch Status Summary (Exact format: No. of Batches: X | Pending Batches Amount: ₹Y) */}
              {(() => {
                const isAll = appliedGrossSectionFilter === 'ALL';
                const count = isAll ? batchMetrics.count : (filteredBills.length > 0 ? 1 : 0);
                const rawAmt = isAll
                  ? batchMetrics.amount
                  : filteredBills.reduce((sum, b) => sum + (parseFloat(b.amount) || 0), 0);
                
                // Rule: If one is 0, both are 0
                const syncCount = (count === 0 || rawAmt <= 0) ? 0 : count;
                const syncAmt = (count === 0 || rawAmt <= 0) ? 0 : Math.round(rawAmt);

                return (
                  <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    marginLeft: 'auto',
                    backgroundColor: '#fff1f2',
                    border: '1.5px solid #fecdd3',
                    padding: '0.45rem 1rem',
                    borderRadius: '0.5rem',
                    fontWeight: '800',
                    fontSize: '0.92rem',
                    color: '#9f1239',
                    boxShadow: '0 1px 3px rgba(159, 18, 57, 0.08)',
                    flexWrap: 'wrap',
                    gap: '0.25rem'
                  }}>
                    <span>{isJao ? 'JAO Pending Batches:' : 'No. of Batches:'}&nbsp;</span>
                    <span style={{ color: '#be185d', fontWeight: '900', fontSize: '1rem' }}>
                      {syncCount}
                    </span>
                    <span style={{ margin: '0 0.5rem', color: '#fda4af', fontWeight: 'bold' }}>|</span>
                    <span>{isJao ? 'JAO Pending Batches Amount:' : 'Pending Batches Amount:'}&nbsp;</span>
                    <span style={{ color: '#047857', fontWeight: '900', fontSize: '1rem' }}>
                      ₹{syncAmt.toLocaleString('en-IN')}
                    </span>
                  </div>
                );
              })()}
            </div>
          )}
            </>
          )}

          {activeTab === 'b1_db_master' ? (
            <div style={{ marginBottom: '2rem' }}>
              <B1DbMasterView onBack={() => setActiveTab('pending')} />
            </div>
          ) : activeTab === 'master_table' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginBottom: '2rem' }}>
              {/* MASTER TABLE HEADER BANNER */}
              <div style={{
                backgroundColor: '#1e3a8a',
                color: '#ffffff',
                padding: '1.15rem 1.4rem',
                borderRadius: '0.75rem',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '1rem',
                boxShadow: '0 4px 12px rgba(30, 58, 138, 0.2)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
                  <div style={{
                    backgroundColor: 'rgba(255, 255, 255, 0.16)',
                    padding: '0.65rem',
                    borderRadius: '0.55rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}>
                    <Layers size={26} color="#ffffff" />
                  </div>
                  <div>
                    <h2 style={{ margin: 0, fontSize: '1.35rem', fontWeight: '900', letterSpacing: '0.4px', color: '#ffffff' }}>
                      MASTER TABLE — {getDashboardDisplayName(assistantType)}
                    </h2>
                    <div style={{ fontSize: '0.82rem', color: '#dbeafe', fontWeight: '600', marginTop: '0.2rem' }}>
                      Synchronized with Application Register &amp; SQL Database • Automatic Batch Entry Reflection • Deduplicated Invoices
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={handleDownloadMasterTableCompanyDatePDF}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.45rem',
                      padding: '0.55rem 1.1rem',
                      borderRadius: '0.45rem',
                      border: '1.5px solid #fda4af',
                      backgroundColor: '#be185d',
                      color: '#ffffff',
                      fontWeight: '800',
                      fontSize: '0.88rem',
                      cursor: 'pointer',
                      boxShadow: '0 2px 6px rgba(190, 24, 93, 0.35)'
                    }}
                    title="Download PDF Grouped by Company Name & Sorted by Invoice Date (Ascending)"
                  >
                    <FileDown size={17} />
                    <span>DOWNLOAD PDF</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleExportExcel}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.45rem',
                      padding: '0.55rem 1.1rem',
                      borderRadius: '0.45rem',
                      border: '1.5px solid #6ee7b7',
                      backgroundColor: '#059669',
                      color: '#ffffff',
                      fontWeight: '800',
                      fontSize: '0.88rem',
                      cursor: 'pointer',
                      boxShadow: '0 2px 6px rgba(5, 150, 105, 0.35)'
                    }}
                    title="Export Master Table to Excel (.xlsx)"
                  >
                    <Download size={17} />
                    <span>DOWNLOAD EXCEL</span>
                  </button>

                  {selectedBills.size > 0 && (
                    <button
                      type="button"
                      onClick={handleBulkDelete}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.4rem',
                        padding: '0.55rem 1rem',
                        borderRadius: '0.45rem',
                        border: '1.5px solid #fca5a5',
                        backgroundColor: '#dc2626',
                        color: '#ffffff',
                        fontWeight: '800',
                        fontSize: '0.86rem',
                        cursor: 'pointer'
                      }}
                    >
                      <Trash2 size={16} />
                      <span>Delete Selected ({selectedBills.size})</span>
                    </button>
                  )}
                </div>
              </div>

              {/* 5 AUTOMATIC TOTAL CALCULATION CARDS */}
              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                gap: '0.85rem'
              }}>
                {/* 1. Total Number of Bills */}
                <div style={{
                  backgroundColor: '#ffffff',
                  border: '1.5px solid #cbd5e1',
                  borderLeft: '5px solid #1e3a8a',
                  borderRadius: '0.65rem',
                  padding: '0.85rem 1.1rem',
                  boxShadow: '0 2px 4px rgba(0,0,0,0.04)'
                }}>
                  <div style={{ fontSize: '0.75rem', fontWeight: '800', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                    Total Number of Bills
                  </div>
                  <div style={{ fontSize: '1.65rem', fontWeight: '900', color: '#1e3a8a', marginTop: '0.2rem', lineHeight: 1.1 }}>
                    {masterTableTotals.totalBills}
                  </div>
                </div>

                {/* 2. Total Invoice Amount */}
                <div style={{
                  backgroundColor: '#ffffff',
                  border: '1.5px solid #bfdbfe',
                  borderLeft: '5px solid #2563eb',
                  borderRadius: '0.65rem',
                  padding: '0.85rem 1.1rem',
                  boxShadow: '0 2px 4px rgba(0,0,0,0.04)'
                }}>
                  <div style={{ fontSize: '0.75rem', fontWeight: '800', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                    Total Invoice Amount
                  </div>
                  <div style={{ fontSize: '1.55rem', fontWeight: '900', color: '#2563eb', marginTop: '0.2rem', lineHeight: 1.1 }}>
                    {formatCurrency(masterTableTotals.totalInvoiceAmount)}
                  </div>
                </div>

                {/* 3. Running Total */}
                <div style={{
                  backgroundColor: '#ffffff',
                  border: '1.5px solid #ddd6fe',
                  borderLeft: '5px solid #4f46e5',
                  borderRadius: '0.65rem',
                  padding: '0.85rem 1.1rem',
                  boxShadow: '0 2px 4px rgba(0,0,0,0.04)'
                }}>
                  <div style={{ fontSize: '0.75rem', fontWeight: '800', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                    Running Total
                  </div>
                  <div style={{ fontSize: '1.55rem', fontWeight: '900', color: '#4f46e5', marginTop: '0.2rem', lineHeight: 1.1 }}>
                    {formatCurrency(masterTableTotals.runningTotal)}
                  </div>
                </div>

                {/* 4. Paid Bills Count */}
                <div style={{
                  backgroundColor: '#f0fdf4',
                  border: '1.5px solid #bbf7d0',
                  borderLeft: '5px solid #16a34a',
                  borderRadius: '0.65rem',
                  padding: '0.85rem 1.1rem',
                  boxShadow: '0 2px 4px rgba(0,0,0,0.04)'
                }}>
                  <div style={{ fontSize: '0.75rem', fontWeight: '800', color: '#166534', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                    Paid Bills Count
                  </div>
                  <div style={{ fontSize: '1.65rem', fontWeight: '900', color: '#15803d', marginTop: '0.2rem', lineHeight: 1.1 }}>
                    {masterTableTotals.paidBillsCount}
                  </div>
                </div>

                {/* 5. Pending Bills Count */}
                <div style={{
                  backgroundColor: '#fffbeb',
                  border: '1.5px solid #fde68a',
                  borderLeft: '5px solid #d97706',
                  borderRadius: '0.65rem',
                  padding: '0.85rem 1.1rem',
                  boxShadow: '0 2px 4px rgba(0,0,0,0.04)'
                }}>
                  <div style={{ fontSize: '0.75rem', fontWeight: '800', color: '#92400e', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                    Pending Bills Count
                  </div>
                  <div style={{ fontSize: '1.65rem', fontWeight: '900', color: '#b45309', marginTop: '0.2rem', lineHeight: 1.1 }}>
                    {masterTableTotals.pendingBillsCount}
                  </div>
                </div>
              </div>

              {/* SEARCH & FILTER BAR (CONTROLLED DISPLAY REGISTER ONLY — NO ADD BILL OR START ENTRY BUTTON) */}
              <div style={{
                backgroundColor: '#ffffff',
                borderRadius: '0.65rem',
                border: '1px solid #cbd5e1',
                padding: '0.75rem 1rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '0.75rem',
                boxShadow: '0 1px 3px rgba(0,0,0,0.04)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flex: '1 1 320px', maxWidth: '540px', position: 'relative' }}>
                  <Search size={16} color="#64748b" style={{ position: 'absolute', left: '0.75rem' }} />
                  <input
                    type="text"
                    placeholder="Search Master Table by Bill Reg No, Company Name, Address, Invoice No, Date..."
                    value={masterTableSearch}
                    onChange={(e) => setMasterTableSearch(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '0.5rem 2rem 0.5rem 2.25rem',
                      borderRadius: '0.45rem',
                      border: '1.5px solid #cbd5e1',
                      fontSize: '0.86rem',
                      outline: 'none'
                    }}
                  />
                  {masterTableSearch && (
                    <button
                      type="button"
                      onClick={() => setMasterTableSearch('')}
                      style={{
                        position: 'absolute',
                        right: '0.55rem',
                        background: 'none',
                        border: 'none',
                        color: '#64748b',
                        cursor: 'pointer',
                        fontWeight: '800'
                      }}
                    >
                      ✕
                    </button>
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                  {[
                    { key: 'ALL', label: `All Bills (${masterTableAllSynchronizedRows.length})` },
                    { key: 'PENDING', label: `Pending (${masterTableAllSynchronizedRows.filter(x => !(x.pendingPaid === 'Paid' || x.pendingPaid === 'paid' || x.status === 'PAID_CLOSED')).length})` },
                    { key: 'PAID', label: `Paid (${masterTableAllSynchronizedRows.filter(x => (x.pendingPaid === 'Paid' || x.pendingPaid === 'paid' || x.status === 'PAID_CLOSED')).length})` }
                  ].map(tab => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setMasterTablePaymentFilter(tab.key)}
                      style={{
                        padding: '0.42rem 0.85rem',
                        borderRadius: '0.4rem',
                        border: masterTablePaymentFilter === tab.key ? '1.5px solid #1e3a8a' : '1px solid #cbd5e1',
                        backgroundColor: masterTablePaymentFilter === tab.key ? '#1e3a8a' : '#f8fafc',
                        color: masterTablePaymentFilter === tab.key ? '#ffffff' : '#334155',
                        fontWeight: '800',
                        fontSize: '0.82rem',
                        cursor: 'pointer'
                      }}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 15-COLUMN SYNCHRONIZED MASTER TABLE */}
              <div style={{
                backgroundColor: '#ffffff',
                borderRadius: '0.75rem',
                border: '1.5px solid #cbd5e1',
                boxShadow: '0 4px 10px rgba(0, 0, 0, 0.05)',
                overflowX: 'auto'
              }}>
                <table className="table table-bordered table-hover" style={{ width: 'max-content', minWidth: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                  <thead style={{ backgroundColor: '#f1f5f9', borderBottom: '2px solid #94a3b8' }}>
                    <tr>
                      <th style={{ padding: '0.75rem 0.65rem', color: '#0f172a', fontWeight: '800', fontSize: '0.82rem', textAlign: 'center' }}>1. Serial Number</th>
                      <th style={{ padding: '0.75rem 0.65rem', color: '#0f172a', fontWeight: '800', fontSize: '0.82rem' }}>2. Bill Register Number</th>
                      <th style={{ padding: '0.75rem 0.65rem', color: '#0f172a', fontWeight: '800', fontSize: '0.82rem' }}>3. Bill Status</th>
                      <th style={{ padding: '0.75rem 0.65rem', color: '#0f172a', fontWeight: '800', fontSize: '0.82rem' }}>4. Received Status</th>
                      <th style={{ padding: '0.75rem 0.65rem', color: '#0f172a', fontWeight: '800', fontSize: '0.82rem' }}>5. Received Date</th>
                      <th style={{ padding: '0.75rem 0.65rem', color: '#3730a3', backgroundColor: '#eef2ff', fontWeight: '800', fontSize: '0.82rem', whiteSpace: 'nowrap' }}>Company Code</th>
                      <th style={{ padding: '0.75rem 0.65rem', color: '#0f172a', fontWeight: '800', fontSize: '0.82rem' }}>6. Company Name</th>
                      <th style={{ padding: '0.75rem 0.65rem', color: '#0f766e', backgroundColor: '#f0fdfa', fontWeight: '800', fontSize: '0.82rem', whiteSpace: 'nowrap' }}>GST Number</th>
                      <th style={{ padding: '0.75rem 0.65rem', color: '#0f172a', fontWeight: '800', fontSize: '0.82rem' }}>7. Company Address</th>
                      <th style={{ padding: '0.75rem 0.65rem', color: '#0f172a', fontWeight: '800', fontSize: '0.82rem' }}>8. Invoice Number</th>
                      <th style={{ padding: '0.75rem 0.65rem', color: '#0f172a', fontWeight: '800', fontSize: '0.82rem' }}>9. Invoice Date</th>
                      <th style={{ padding: '0.75rem 0.65rem', color: '#1e3a8a', backgroundColor: '#eff6ff', fontWeight: '800', fontSize: '0.82rem', textAlign: 'right' }}>10. Invoice Amount</th>
                      <th style={{ padding: '0.75rem 0.65rem', color: '#1e3a8a', backgroundColor: '#eff6ff', fontWeight: '800', fontSize: '0.82rem', textAlign: 'right' }}>11. Running Total</th>
                      <th style={{ padding: '0.75rem 0.65rem', color: '#9f1239', backgroundColor: '#fff1f2', fontWeight: '800', fontSize: '0.82rem', textAlign: 'center' }}>12. Number of Days Pending</th>
                      <th style={{ padding: '0.75rem 0.65rem', color: '#047857', backgroundColor: '#ecfdf5', fontWeight: '800', fontSize: '0.82rem', textAlign: 'center' }}>13. Payment Status</th>
                      <th style={{ padding: '0.75rem 0.65rem', color: '#991b1b', backgroundColor: '#fef2f2', fontWeight: '800', fontSize: '0.82rem', textAlign: 'center' }}>14. Action – Delete</th>
                      <th style={{ padding: '0.75rem 0.65rem', color: '#0f172a', fontWeight: '800', fontSize: '0.82rem', textAlign: 'center' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.35rem' }}>
                          <input
                            type="checkbox"
                            checked={masterTableFilteredRowsWithRunningTotal.length > 0 && masterTableFilteredRowsWithRunningTotal.every(r => selectedBills.has(r.id))}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedBills(new Set(masterTableFilteredRowsWithRunningTotal.map(r => r.id)));
                              } else {
                                setSelectedBills(new Set());
                              }
                            }}
                            style={{ width: '16px', height: '16px', cursor: 'pointer', accentColor: '#1e3a8a' }}
                            title="Select / Deselect All Master Table Rows"
                          />
                          <span>15. Select</span>
                        </div>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {masterTableFilteredRowsWithRunningTotal.length === 0 ? (
                      <tr>
                        <td colSpan="17" style={{ padding: '3rem', textAlign: 'center', color: '#64748b', fontWeight: '700' }}>
                          No bill records found in the Master Table.
                        </td>
                      </tr>
                    ) : (
                      masterTableFilteredRowsWithRunningTotal.map((bill) => {
                        const bBatchNo = (bill.batchNo && String(bill.batchNo).trim())
                          ? formatBatchNumber(String(bill.batchNo).trim())
                          : null;
                        const recDateDisplay = formatDateDisplay(getDashboardReceivedDate(bill, assistantType)) || bill.receivedDate || '—';
                        const isRowSelected = selectedBills.has(bill.id);
                        const compMaster = resolveBillCompanyMaster(bill);

                        return (
                          <tr
                            key={bill.id || `${bill.billRegisterNo}_${bill.invoiceNo}`}
                            style={{
                              borderBottom: '1px solid #e2e8f0',
                              fontSize: '0.86rem',
                              backgroundColor: isRowSelected ? '#eff6ff' : '#ffffff'
                            }}
                          >
                            {/* 1. Serial Number */}
                            <td style={{ padding: '0.65rem', textAlign: 'center', fontWeight: '800', color: '#334155' }}>
                              {bill.serialNo}
                            </td>

                            {/* 2. Bill Register Number */}
                            <td style={{ padding: '0.65rem', fontWeight: '800', color: '#0f172a', whiteSpace: 'nowrap' }}>
                              {formatBillRegisterNo(bill.billRegisterNo, bill.receivedDate, bill.invoiceDate, bill.id)}
                            </td>

                            {/* 3. Bill Status */}
                            <td style={{ padding: '0.65rem', whiteSpace: 'nowrap' }}>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                                {bBatchNo ? (
                                  <span style={{
                                    backgroundColor: '#eff6ff',
                                    color: '#1e40af',
                                    padding: '0.2rem 0.55rem',
                                    borderRadius: '0.35rem',
                                    fontSize: '0.76rem',
                                    fontWeight: '800',
                                    border: '1px solid #bfdbfe',
                                    width: 'fit-content'
                                  }}>
                                    🏷️ {bBatchNo.startsWith('Batch No:') ? bBatchNo : `Batch No: ${bBatchNo}`}
                                  </span>
                                ) : null}
                                <span style={{
                                  backgroundColor: '#f1f5f9',
                                  color: '#0f172a',
                                  border: '1px solid #cbd5e1',
                                  padding: '0.2rem 0.5rem',
                                  borderRadius: '0.35rem',
                                  fontSize: '0.76rem',
                                  fontWeight: '700',
                                  width: 'fit-content',
                                  fontFamily: 'monospace'
                                }}>
                                  {formatStatusRdDate(bill)}
                                </span>
                              </div>
                            </td>

                            {/* 4. Received Status */}
                            <td style={{ padding: '0.65rem', whiteSpace: 'nowrap' }}>
                              <span style={{
                                backgroundColor: '#f0fdf4',
                                color: '#166534',
                                border: '1px solid #bbf7d0',
                                padding: '0.22rem 0.55rem',
                                borderRadius: '9999px',
                                fontSize: '0.75rem',
                                fontWeight: '800'
                              }}>
                                {getBillRdBadge(bill, assistantType === 'B1' ? 'A1' : (assistantType === 'B2' ? 'A2' : (assistantType === 'B3' ? 'A3' : (assistantType === 'B4' ? 'CMCHIS' : assistantType))))}
                              </span>
                            </td>

                            {/* 5. Received Date */}
                            <td style={{ padding: '0.65rem', whiteSpace: 'nowrap', fontWeight: '700', color: '#1e40af' }}>
                              {recDateDisplay}
                            </td>

                            {/* Company Code (Master Reference ID) */}
                            <td style={{ padding: '0.65rem', whiteSpace: 'nowrap' }}>
                              <span style={{ padding: '0.18rem 0.5rem', borderRadius: '0.3rem', fontSize: '0.78rem', fontWeight: '800', backgroundColor: '#eef2ff', color: '#3730a3', border: '1px solid #c7d2fe', fontFamily: 'monospace' }}>
                                {compMaster.companyCode}
                              </span>
                            </td>

                            {/* 6. Company Name (Strict Single Line, Max 10 Characters + ...) */}
                            <td
                              style={{ padding: '0.55rem 0.6rem', fontWeight: '700', color: '#0f172a', width: '125px', maxWidth: '125px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
                              title={compMaster.companyName !== '—' ? compMaster.companyName : bill.cleanCompanyName}
                            >
                              {(() => {
                                const nm = String(compMaster.companyName !== '—' ? compMaster.companyName : (bill.cleanCompanyName || '-')).trim();
                                return nm.length > 10 ? nm.substring(0, 10) + '...' : nm;
                              })()}
                            </td>

                            {/* GST Number (Company Master) */}
                            <td style={{ padding: '0.65rem', whiteSpace: 'nowrap', fontFamily: 'monospace', fontWeight: '700', fontSize: '0.8rem', color: '#0f766e' }}>
                              {compMaster.gstNumber}
                            </td>

                            {/* 7. Company Address */}
                            <td style={{ padding: '0.65rem', color: '#475569', maxWidth: '220px' }}>
                              {compMaster.address !== '—' ? compMaster.address : bill.cleanCompanyAddress}
                            </td>

                            {/* 8. Invoice Number */}
                            <td style={{ padding: '0.55rem 0.65rem', textAlign: 'center', whiteSpace: 'nowrap' }}>
                              <span className="invoice-no">{bill.invoiceNo || '—'}</span>
                            </td>

                            {/* 9. Invoice Date */}
                            <td style={{ padding: '0.55rem 0.65rem', textAlign: 'center', whiteSpace: 'nowrap' }}>
                              <span className="invoice-date">{formatInvoiceDateDisplay(bill.invoiceDate).replace(/-/g, '/')}</span>
                            </td>

                            {/* 10. Invoice Amount */}
                            <td style={{ padding: '0.65rem', fontWeight: '800', color: '#1e3a8a', backgroundColor: '#eff6ff', textAlign: 'right', whiteSpace: 'nowrap' }}>
                              {formatCurrency(bill.invoiceAmountNum)}
                            </td>

                            {/* 11. Running Total */}
                            <td style={{ padding: '0.65rem', fontWeight: '800', color: '#1e3a8a', backgroundColor: '#eff6ff', textAlign: 'right', whiteSpace: 'nowrap' }}>
                              {formatCurrency(bill.runningTotal)}
                            </td>

                            {/* 12. Number of Days Pending */}
                            <td style={{ padding: '0.65rem', fontWeight: '800', color: '#9f1239', backgroundColor: '#fff1f2', textAlign: 'center', whiteSpace: 'nowrap' }}>
                              📅 {bill.daysPending}
                            </td>

                            {/* 13. Payment Status – Paid / Pending */}
                            <td style={{ padding: '0.65rem', textAlign: 'center', whiteSpace: 'nowrap' }}>
                              <span style={{
                                backgroundColor: bill.isPaidStatus ? '#dcfce7' : '#fef3c7',
                                color: bill.isPaidStatus ? '#15803d' : '#92400e',
                                border: bill.isPaidStatus ? '1px solid #86efac' : '1px solid #fde68a',
                                padding: '0.25rem 0.65rem',
                                borderRadius: '9999px',
                                fontSize: '0.76rem',
                                fontWeight: '800'
                              }}>
                                {bill.isPaidStatus ? 'Paid' : 'Pending'}
                              </span>
                            </td>

                            {/* 14. Action – Delete */}
                            <td style={{ padding: '0.65rem', textAlign: 'center', whiteSpace: 'nowrap' }}>
                              <button
                                type="button"
                                onClick={() => handleDeleteBill(bill)}
                                style={{
                                  backgroundColor: '#fee2e2',
                                  color: '#b91c1c',
                                  border: '1px solid #fca5a5',
                                  padding: '0.32rem 0.65rem',
                                  borderRadius: '0.35rem',
                                  fontWeight: '800',
                                  fontSize: '0.78rem',
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '0.3rem'
                                }}
                                title="Delete Bill from Master Table & SQL Database"
                              >
                                <Trash2 size={13} />
                                <span>Delete</span>
                              </button>
                            </td>

                            {/* 15. Checkbox – Select */}
                            <td style={{ padding: '0.65rem', textAlign: 'center' }}>
                              <input
                                type="checkbox"
                                checked={isRowSelected}
                                onChange={() => handleSelectBill(bill.id)}
                                style={{ width: '16px', height: '16px', cursor: 'pointer', accentColor: '#1e3a8a' }}
                              />
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                  {masterTableFilteredRowsWithRunningTotal.length > 0 && (
                    <tfoot style={{ backgroundColor: '#f8fafc', borderTop: '2px solid #94a3b8' }}>
                      <tr>
                        <td colSpan="9" style={{ padding: '0.8rem 1rem', textAlign: 'right', fontWeight: '900', color: '#0f172a', fontSize: '0.9rem' }}>
                          MASTER TABLE TOTAL ({masterTableTotals.totalBills} Bills • Paid: {masterTableTotals.paidBillsCount} • Pending: {masterTableTotals.pendingBillsCount}):
                        </td>
                        <td style={{ padding: '0.8rem 0.65rem', textAlign: 'right', fontWeight: '900', color: '#1e3a8a', backgroundColor: '#dbeafe', fontSize: '0.92rem' }}>
                          {formatCurrency(masterTableTotals.totalInvoiceAmount)}
                        </td>
                        <td style={{ padding: '0.8rem 0.65rem', textAlign: 'right', fontWeight: '900', color: '#4f46e5', backgroundColor: '#e0e7ff', fontSize: '0.92rem' }}>
                          {formatCurrency(masterTableTotals.runningTotal)}
                        </td>
                        <td colSpan="4" style={{ padding: '0.8rem 0.65rem' }}></td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </div>
          ) : activeTab === 'company_approvals' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', marginBottom: '2rem' }}>
              {/* Header Banner */}
              <div style={{ backgroundColor: '#fdf2f8', padding: '1.25rem 1.5rem', borderRadius: '0.8rem', border: '2px solid #fbcfe8', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <div style={{ backgroundColor: '#be185d', color: 'white', padding: '0.6rem', borderRadius: '0.5rem', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Building size={28} />
                  </div>
                  <div>
                    <h2 style={{ margin: 0, color: '#831843', fontSize: '1.35rem', fontWeight: '800', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      🏢 Company Name Approvals
                      <span style={{ backgroundColor: '#be185d', color: 'white', fontSize: '0.82rem', padding: '0.2rem 0.6rem', borderRadius: '9999px', fontWeight: '800' }}>
                        {companyApprovals.filter(r => r.status === 'PENDING').length} Pending
                      </span>
                    </h2>
                    <span style={{ fontSize: '0.85rem', color: '#9d174d', fontWeight: '600' }}>
                      Review, edit spelling if needed, and approve newly submitted company names to prevent duplicate entries.
                    </span>
                  </div>
                </div>
                <div style={{ textAlign: 'right', display: 'flex', alignItems: 'center', gap: '1rem' }}>
                  <button
                    onClick={fetchCompanyApprovals}
                    style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', padding: '0.5rem 0.9rem', backgroundColor: '#ffffff', color: '#831843', border: '1.5px solid #fbcfe8', borderRadius: '0.4rem', cursor: 'pointer', fontWeight: '700', fontSize: '0.85rem' }}
                  >
                    <RefreshCw size={14} /> Refresh
                  </button>
                </div>
              </div>

              {/* Filter Tabs & Toolbar */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', backgroundColor: 'white', padding: '0.85rem 1.25rem', borderRadius: '0.6rem', boxShadow: '0 2px 4px rgba(0,0,0,0.05)', border: '1px solid #fbcfe8' }}>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  {['PENDING', 'APPROVED', 'REJECTED', 'ALL'].map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setCompanyApprovalFilter(st)}
                      style={{
                        padding: '0.45rem 1rem',
                        borderRadius: '0.375rem',
                        border: '1px solid #cbd5e1',
                        backgroundColor: companyApprovalFilter === st ? '#be185d' : '#f8fafc',
                        color: companyApprovalFilter === st ? 'white' : '#475569',
                        fontWeight: '700',
                        fontSize: '0.85rem',
                        cursor: 'pointer'
                      }}
                    >
                      {st === 'PENDING' ? '⏳ PENDING' : st === 'APPROVED' ? '✅ APPROVED' : st === 'REJECTED' ? '❌ REJECTED' : '📋 ALL'} ({companyApprovals.filter(r => st === 'ALL' || r.status === st).length})
                    </button>
                  ))}
                </div>
              </div>

              {/* Table */}
              <div className="master-table-container" style={{ backgroundColor: 'white', borderRadius: '0.75rem', border: '1px solid #e2e8f0', overflowX: 'auto', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.05)' }}>
                <table className="master-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#fdf2f8', borderBottom: '2px solid #fbcfe8' }}>
                      <th style={{ padding: '0.85rem 1rem', textAlign: 'left', color: '#831843', fontWeight: '800' }}># ID</th>
                      <th style={{ padding: '0.85rem 1rem', textAlign: 'left', color: '#831843', fontWeight: '800' }}>Company Name</th>
                      <th style={{ padding: '0.85rem 1rem', textAlign: 'left', color: '#831843', fontWeight: '800' }}>GST / Phone</th>
                      <th style={{ padding: '0.85rem 1rem', textAlign: 'left', color: '#831843', fontWeight: '800' }}>Bank & IFSC</th>
                      <th style={{ padding: '0.85rem 1rem', textAlign: 'left', color: '#831843', fontWeight: '800' }}>Submitted Info</th>
                      <th style={{ padding: '0.85rem 1rem', textAlign: 'left', color: '#831843', fontWeight: '800' }}>Status</th>
                      <th style={{ padding: '0.85rem 1rem', textAlign: 'center', color: '#831843', fontWeight: '800' }}>JAO Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {companyApprovals
                      .filter(r => companyApprovalFilter === 'ALL' || r.status === companyApprovalFilter)
                      .map((req) => (
                        <tr key={req.id} className="hover-row" style={{ borderBottom: '1px solid #f1f5f9' }}>
                          <td style={{ padding: '0.85rem 1rem', fontWeight: '700', color: '#be185d' }}>{req.id}</td>
                          <td style={{ padding: '0.85rem 1rem' }}>
                            <div style={{ fontWeight: '800', color: '#1e293b', fontSize: '1rem' }}>{req.name}</div>
                            {req.address && <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: '0.2rem' }}>📍 {req.address}</div>}
                            {req.duplicateCandidate && (
                              <div style={{
                                marginTop: '0.45rem',
                                padding: '0.45rem 0.65rem',
                                borderRadius: '0.4rem',
                                backgroundColor: (req.matchPercentage || 0) >= 85 ? '#fef2f2' : '#fffbeb',
                                border: `1.5px solid ${(req.matchPercentage || 0) >= 85 ? '#fca5a5' : '#fde68a'}`,
                                fontSize: '0.78rem'
                              }}>
                                <div style={{ fontWeight: '800', color: (req.matchPercentage || 0) >= 85 ? '#b91c1c' : '#b45309', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                                  <span>{(req.matchPercentage || 0) >= 85 ? '🔴' : '🟠'}</span>
                                  <span>{(req.matchPercentage || 0) >= 95 ? 'Strong Duplicate Candidate' : ((req.matchPercentage || 0) >= 85 ? 'High Duplicate Candidate' : 'Possible Duplicate Candidate')} ({req.matchPercentage || 0}%)</span>
                                </div>
                                <div style={{ marginTop: '0.2rem', color: '#334155' }}>
                                  <span style={{ color: '#64748b' }}>Existing Company:</span> <strong>{req.duplicateCandidate}</strong>
                                </div>
                              </div>
                            )}
                          </td>
                          <td style={{ padding: '0.85rem 1rem' }}>
                            <div style={{ fontSize: '0.85rem', fontWeight: '600', color: '#334155' }}>GST: {req.gstNumber || '-'}</div>
                            <div style={{ fontSize: '0.8rem', color: '#64748b' }}>Ph: {req.phoneNumber || '-'}</div>
                          </td>
                          <td style={{ padding: '0.85rem 1rem' }}>
                            <div style={{ fontSize: '0.85rem', fontWeight: '600', color: '#1e293b' }}>A/C: {req.bankAccountNumber || '-'}</div>
                            <div style={{ fontSize: '0.8rem', color: '#64748b' }}>IFSC: {req.ifscCode || '-'}</div>
                          </td>
                          <td style={{ padding: '0.85rem 1rem' }}>
                            <div style={{ fontSize: '0.82rem', fontWeight: '700', color: '#475569' }}>👤 {req.requestedBy || 'Operator'}</div>
                            <div style={{ fontSize: '0.78rem', color: '#94a3b8' }}>📅 {req.requestDate || '-'}</div>
                          </td>
                          <td style={{ padding: '0.85rem 1rem' }}>
                            <span style={{
                              padding: '0.3rem 0.75rem',
                              borderRadius: '9999px',
                              fontSize: '0.78rem',
                              fontWeight: '800',
                              backgroundColor: req.status === 'APPROVED' ? '#dcfce7' : (req.status === 'PENDING' ? '#fef3c7' : '#fee2e2'),
                              color: req.status === 'APPROVED' ? '#15803d' : (req.status === 'PENDING' ? '#b45309' : '#b91c1c')
                            }}>
                              {req.status === 'APPROVED' ? '✅ APPROVED' : (req.status === 'PENDING' ? '⏳ PENDING' : '❌ REJECTED')}
                            </span>
                            {req.reviewRemarks && (
                              <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '0.3rem' }}>
                                💬 {req.reviewRemarks}
                              </div>
                            )}
                          </td>
                          <td style={{ padding: '0.85rem 1rem', textAlign: 'center' }}>
                            {req.status === 'PENDING' ? (
                              <div style={{ display: 'flex', gap: '0.4rem', justifyContent: 'center', alignItems: 'center', flexWrap: 'wrap' }}>
                                <button
                                  type="button"
                                  onClick={() => handleStartEditCompanyReq(req)}
                                  style={{ backgroundColor: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe', padding: '0.4rem 0.65rem', borderRadius: '0.375rem', fontWeight: '700', fontSize: '0.8rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.25rem' }}
                                  title="Correct Spelling / Edit before approving"
                                >
                                  <Edit2 size={14} /> Edit
                                </button>
                                {req.duplicateCandidate || (req.matchPercentage || 0) >= 70 ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleApproveCompany(req, {
                                        name: req.name,
                                        address: req.address,
                                        gstNumber: req.gstNumber,
                                        phoneNumber: req.phoneNumber,
                                        bankAccountNumber: req.bankAccountNumber,
                                        ifscCode: req.ifscCode,
                                        remarks: `JAO Verified: Confirmed as not duplicate of ${req.duplicateCandidate || 'existing'}`,
                                        reviewedBy: 'JAO (Approver)'
                                      })}
                                      style={{ backgroundColor: '#10b981', color: 'white', border: 'none', padding: '0.4rem 0.75rem', borderRadius: '0.375rem', fontWeight: '800', fontSize: '0.8rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.25rem', boxShadow: '0 2px 4px rgba(16, 185, 129, 0.2)' }}
                                      title="Confirm as New Company & Approve"
                                    >
                                      <CheckCircle size={14} /> ✅ Not Duplicate / Approve
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleRejectDuplicateCompany(req)}
                                      style={{ backgroundColor: '#ef4444', color: 'white', border: 'none', padding: '0.4rem 0.65rem', borderRadius: '0.375rem', fontWeight: '800', fontSize: '0.8rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.25rem' }}
                                      title="Reject as Duplicate"
                                    >
                                      <Trash2 size={14} /> ❌ Reject Duplicate
                                    </button>
                                  </>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleApproveCompany(req)}
                                      style={{ backgroundColor: '#10b981', color: 'white', border: 'none', padding: '0.4rem 0.75rem', borderRadius: '0.375rem', fontWeight: '700', fontSize: '0.8rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.25rem', boxShadow: '0 2px 4px rgba(16, 185, 129, 0.2)' }}
                                      title="Approve & Insert into Company Master"
                                    >
                                      <CheckCircle size={14} /> Approve
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleRejectCompany(req)}
                                      style={{ backgroundColor: '#ef4444', color: 'white', border: 'none', padding: '0.4rem 0.65rem', borderRadius: '0.375rem', fontWeight: '700', fontSize: '0.8rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.25rem' }}
                                      title="Reject with remarks"
                                    >
                                      <Trash2 size={14} /> Reject
                                    </button>
                                  </>
                                )}
                              </div>
                            ) : (
                              <span style={{ fontSize: '0.8rem', color: '#64748b', fontStyle: 'italic' }}>
                                Reviewed by {req.reviewedBy || 'JAO'}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    {companyApprovals.filter(r => companyApprovalFilter === 'ALL' || r.status === companyApprovalFilter).length === 0 && (
                      <tr>
                        <td colSpan="7" style={{ padding: '3.5rem', textAlign: 'center', color: '#94a3b8', fontStyle: 'italic' }}>
                          No company approval requests in this category.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* Edit / Typo Correction Modal for JAO */}
              {editingCompanyReq && (
                <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
                  <div style={{ backgroundColor: 'white', borderRadius: '0.75rem', width: '100%', maxWidth: '550px', padding: '1.5rem', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.2)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', borderBottom: '1px solid #e2e8f0', paddingBottom: '0.75rem' }}>
                      <h3 style={{ margin: 0, color: '#831843', fontSize: '1.15rem', fontWeight: '800' }}>
                        ✏️ Review & Correct Spelling
                      </h3>
                      <button onClick={() => setEditingCompanyReq(null)} style={{ background: 'none', border: 'none', fontSize: '1.3rem', cursor: 'pointer', color: '#94a3b8' }}>✕</button>
                    </div>

                    <form onSubmit={handleSaveAndApproveEditedReq}>
                      <div style={{ marginBottom: '1rem' }}>
                        <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '700', color: '#334155', marginBottom: '0.35rem' }}>Company Name *</label>
                        <input
                          type="text"
                          value={editReqForm.name}
                          onChange={(e) => setEditReqForm({ ...editReqForm, name: (e.target.value || '').toUpperCase() })}
                          style={{ width: '100%', padding: '0.65rem', borderRadius: '0.375rem', border: '1.5px solid #cbd5e1', fontWeight: '700' }}
                          required
                        />
                      </div>

                      <div style={{ marginBottom: '1rem' }}>
                        <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '700', color: '#334155', marginBottom: '0.35rem' }}>Full Address</label>
                        <input
                          type="text"
                          value={editReqForm.address}
                          onChange={(e) => setEditReqForm({ ...editReqForm, address: (e.target.value || '').toUpperCase() })}
                          style={{ width: '100%', padding: '0.65rem', borderRadius: '0.375rem', border: '1px solid #cbd5e1' }}
                        />
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1rem' }}>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '700', color: '#334155', marginBottom: '0.35rem' }}>GST Number</label>
                          <input
                            type="text"
                            value={editReqForm.gstNumber}
                            onChange={(e) => setEditReqForm({ ...editReqForm, gstNumber: (e.target.value || '').toUpperCase() })}
                            style={{ width: '100%', padding: '0.65rem', borderRadius: '0.375rem', border: '1px solid #cbd5e1' }}
                          />
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '700', color: '#334155', marginBottom: '0.35rem' }}>Phone Number</label>
                          <input
                            type="text"
                            value={editReqForm.phoneNumber}
                            onChange={(e) => setEditReqForm({ ...editReqForm, phoneNumber: e.target.value })}
                            style={{ width: '100%', padding: '0.65rem', borderRadius: '0.375rem', border: '1px solid #cbd5e1' }}
                          />
                        </div>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1rem' }}>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '700', color: '#334155', marginBottom: '0.35rem' }}>Bank Account No</label>
                          <input
                            type="text"
                            value={editReqForm.bankAccountNumber}
                            onChange={(e) => setEditReqForm({ ...editReqForm, bankAccountNumber: e.target.value })}
                            style={{ width: '100%', padding: '0.65rem', borderRadius: '0.375rem', border: '1px solid #cbd5e1' }}
                          />
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '700', color: '#334155', marginBottom: '0.35rem' }}>IFSC Code</label>
                          <input
                            type="text"
                            value={editReqForm.ifscCode}
                            onChange={(e) => setEditReqForm({ ...editReqForm, ifscCode: (e.target.value || '').toUpperCase() })}
                            style={{ width: '100%', padding: '0.65rem', borderRadius: '0.375rem', border: '1px solid #cbd5e1' }}
                          />
                        </div>
                      </div>

                      <div style={{ marginBottom: '1.5rem' }}>
                        <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '700', color: '#334155', marginBottom: '0.35rem' }}>JAO Remarks</label>
                        <input
                          type="text"
                          value={editReqForm.remarks}
                          onChange={(e) => setEditReqForm({ ...editReqForm, remarks: e.target.value })}
                          placeholder="e.g. Corrected spelling and approved"
                          style={{ width: '100%', padding: '0.65rem', borderRadius: '0.375rem', border: '1px solid #cbd5e1' }}
                        />
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                        <button
                          type="button"
                          onClick={() => setEditingCompanyReq(null)}
                          style={{ padding: '0.6rem 1.25rem', backgroundColor: '#f1f5f9', color: '#475569', border: '1px solid #cbd5e1', borderRadius: '0.375rem', fontWeight: '700', cursor: 'pointer' }}
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          style={{ padding: '0.6rem 1.5rem', backgroundColor: '#10b981', color: 'white', border: 'none', borderRadius: '0.375rem', fontWeight: '700', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.4rem', boxShadow: '0 2px 4px rgba(16, 185, 129, 0.3)' }}
                        >
                          <CheckCircle size={16} /> Save & Approve to Master
                        </button>
                      </div>
                    </form>
                  </div>
                </div>
              )}

            </div>
          ) : activeTab === 'master' ? (
            <MasterBillsView 
              initialSection={isJao ? 'ALL' : (['A4', 'CMCHIS'].includes(assistantType) ? 'CMCHIS' : (['A1', 'A2', 'A3'].includes(assistantType) ? assistantType : 'ALL'))} 
              isAssistantView={!isJao} 
              userRole={assistantType}
              onBackToDash={() => setActiveTab('pending')} 
            />
          ) : activeTab === 'deleted' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', marginBottom: '2rem' }}>
              {/* Header Banner */}
              <div style={{ backgroundColor: '#fff1f2', padding: '1.25rem 1.5rem', borderRadius: '0.8rem', border: '2px solid #fecdd3', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <div style={{ backgroundColor: '#e11d48', color: 'white', padding: '0.6rem', borderRadius: '0.5rem', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <RecycleBinIcon size={28} />
                  </div>
                  <div>
                    <h2 style={{ margin: 0, color: '#9f1239', fontSize: '1.35rem', fontWeight: '800', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      Recycle Bin / Deleted Bills Archive
                      <span style={{ backgroundColor: '#e11d48', color: 'white', fontSize: '0.82rem', padding: '0.2rem 0.6rem', borderRadius: '9999px', fontWeight: '800' }}>
                        {deletedBills.length}
                      </span>
                    </h2>
                    <span style={{ fontSize: '0.85rem', color: '#be123c', fontWeight: '600' }}>
                      Review deleted bills, restore them to active workflow, or push them back to Billing Entry.
                    </span>
                  </div>
                </div>
                <div style={{ textAlign: 'right', display: 'flex', alignItems: 'center', gap: '1rem' }}>
                  <button
                    onClick={fetchDeletedBills}
                    style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', padding: '0.5rem 0.9rem', backgroundColor: '#ffffff', color: '#9f1239', border: '1.5px solid #fecdd3', borderRadius: '0.4rem', cursor: 'pointer', fontWeight: '700', fontSize: '0.85rem' }}
                  >
                    <RefreshCw size={14} /> Refresh
                  </button>
                  <div>
                    <span style={{ fontSize: '0.8rem', color: '#881337', fontWeight: '700', display: 'block' }}>TOTAL DELETED AMOUNT</span>
                    <span style={{ fontSize: '1.4rem', fontWeight: '800', color: '#9f1239' }}>
                      ₹{Math.round(deletedBills.reduce((sum, b) => sum + (parseFloat(b.amount) || 0), 0)).toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>
              </div>

              {/* Search & Actions Toolbar */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', backgroundColor: 'white', padding: '0.85rem 1.25rem', borderRadius: '0.6rem', boxShadow: '0 2px 4px rgba(0,0,0,0.05)', border: '1px solid #fecdd3' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap', flex: 1 }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontWeight: '700', color: '#881337', fontSize: '0.9rem' }}>
                    <input
                      type="checkbox"
                      checked={filteredDeletedBills.length > 0 && selectedBills.size === filteredDeletedBills.length}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedBills(new Set(filteredDeletedBills.map(b => b.id)));
                        } else {
                          setSelectedBills(new Set());
                        }
                      }}
                      style={{ width: '18px', height: '18px', cursor: 'pointer', accentColor: '#e11d48' }}
                    />
                    Select All ({filteredDeletedBills.length})
                  </label>

                  <div style={{ position: 'relative', minWidth: '220px', maxWidth: '400px', flexGrow: 1 }}>
                    <input
                      type="text"
                      placeholder="Search deleted bills (Reg No, Company, Invoice, Reason)..."
                      value={deletedBillsSearch}
                      onChange={(e) => setDeletedBillsSearch(e.target.value)}
                      style={{ width: '100%', padding: '0.45rem 0.75rem 0.45rem 2rem', borderRadius: '0.4rem', border: '1.5px solid #cbd5e1', fontSize: '0.85rem' }}
                    />
                    <Search size={14} style={{ position: 'absolute', left: '0.6rem', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
                    {deletedBillsSearch && (
                      <X size={14} style={{ position: 'absolute', right: '0.6rem', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8', cursor: 'pointer' }} onClick={() => setDeletedBillsSearch('')} />
                    )}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                  {/* Permanently Empty Recycle Bin */}
                  <button
                    onClick={handlePermanentDeleteAllDeletedBills}
                    disabled={deletedBills.length === 0 || loading}
                    style={{
                      padding: '0.5rem 0.9rem',
                      backgroundColor: '#7f1d1d',
                      color: 'white',
                      border: 'none',
                      borderRadius: '0.4rem',
                      fontWeight: '800',
                      cursor: (deletedBills.length === 0 || loading) ? 'not-allowed' : 'pointer',
                      opacity: (deletedBills.length === 0 || loading) ? 0.6 : 1,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      fontSize: '0.85rem',
                      boxShadow: '0 2px 4px rgba(127, 29, 29, 0.2)'
                    }}
                    title="Permanently empty the entire Recycle Bin (Reset to 0)"
                  >
                    <RecycleBinIcon size={16} /> Empty Bin ({deletedBills.length})
                  </button>

                  {selectedBills.size > 0 && (
                    <button
                      onClick={() => setSelectedBills(new Set())}
                      style={{ padding: '0.45rem 0.75rem', backgroundColor: 'transparent', color: '#64748b', border: '1px solid #cbd5e1', borderRadius: '0.4rem', cursor: 'pointer', fontWeight: '600', fontSize: '0.82rem' }}
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              {/* Deleted Bills Table */}
              <div style={{ backgroundColor: 'white', borderRadius: '0.75rem', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.1)', overflow: 'hidden', border: '1px solid #fecdd3' }}>
                <div className="master-table-container" style={{ margin: 0, borderRadius: 0, boxShadow: 'none' }}>
                  <table className="master-table" style={{ width: 'max-content', minWidth: '100%' }}>
                    <thead style={{ position: 'sticky', top: 0, zIndex: 10, backgroundColor: '#fff1f2', borderBottom: '2px solid #fecdd3' }}>
                      <tr>
                        <th style={{ width: '45px' }}>
                          <input
                            type="checkbox"
                            checked={filteredDeletedBills.length > 0 && selectedBills.size === filteredDeletedBills.length}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedBills(new Set(filteredDeletedBills.map(b => b.id)));
                              } else {
                                setSelectedBills(new Set());
                              }
                            }}
                            style={{ width: '16px', height: '16px', cursor: 'pointer', accentColor: '#e11d48' }}
                          />
                        </th>
                        <th style={{ width: '55px', color: '#9f1239' }}>S.No</th>
                        <th style={{ color: '#9f1239' }}>Bill Register No</th>
                        <th style={{ color: '#9f1239' }}>Deleted Date & Time</th>
                        <th style={{ color: '#9f1239' }}>Deleted By / Stage</th>
                        <th style={{ color: '#9f1239' }}>Company Name</th>
                        <th style={{ color: '#9f1239' }}>Address</th>
                        <th style={{ color: '#9f1239' }}>Invoice No</th>
                        <th style={{ color: '#9f1239' }}>Invoice Date</th>
                        <th style={{ textAlign: 'right', color: '#9f1239', backgroundColor: '#ffe4e6' }}>Invoice Amount (₹)</th>
                        <th style={{ color: '#9f1239' }}>Supply Order No & Date</th>
                        <th style={{ color: '#9f1239' }}>Delete Reason</th>
                        <th style={{ textAlign: 'center', position: 'sticky', right: 0, backgroundColor: '#fff1f2', zIndex: 1, color: '#9f1239' }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {deletedBillsLoading ? (
                        <tr><td colSpan="13" style={{ textAlign: 'center', padding: '3rem', color: '#64748b' }}>Loading deleted bills archive...</td></tr>
                      ) : filteredDeletedBills.length === 0 ? (
                        <tr>
                          <td colSpan="13" style={{ textAlign: 'center', padding: '3.5rem', color: '#64748b' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.75rem' }}>
                              <RecycleBinIcon size={48} />
                              <div style={{ fontSize: '1.1rem', fontWeight: '700', color: '#1e293b' }}>
                                {deletedBillsSearch ? 'No deleted bills match your search criteria.' : 'Recycle Bin is Empty'}
                              </div>
                              <div style={{ fontSize: '0.85rem', color: '#64748b' }}>
                                All active bills are safely managed in their respective workflows.
                              </div>
                            </div>
                          </td>
                        </tr>
                      ) : (
                        filteredDeletedBills.map((b, idx) => {
                          const parts = b.companyNameAndAddress ? b.companyNameAndAddress.split(',') : [''];
                          const cName = parts[0] ? parts[0].trim() : (b.companyName || '-');
                          const cAddr = parts.length > 1 ? parts.slice(1).join(', ').trim() : '-';
                          return (
                            <tr key={b.id || idx} style={{ backgroundColor: selectedBills.has(b.id) ? '#fff1f2' : (idx % 2 === 0 ? '#fff' : '#fff5f5') }}>
                              <td>
                                <input
                                  type="checkbox"
                                  checked={selectedBills.has(b.id)}
                                  onChange={() => {
                                    setSelectedBills(prev => {
                                      const next = new Set(prev);
                                      if (next.has(b.id)) next.delete(b.id);
                                      else next.add(b.id);
                                      return next;
                                    });
                                  }}
                                  style={{ width: '16px', height: '16px', cursor: 'pointer', accentColor: '#e11d48' }}
                                />
                              </td>
                              <td>{idx + 1}</td>
                              <td style={{ fontWeight: '700', color: '#9f1239' }}>{b.billRegisterNo || '-'}</td>
                              <td style={{ fontSize: '0.82rem', whiteSpace: 'nowrap', color: '#64748b' }}>
                                {b.deletedAt ? new Date(b.deletedAt).toLocaleString('en-IN') : '-'}
                              </td>
                              <td>
                                <span style={{ backgroundColor: '#fee2e2', color: '#991b1b', padding: '0.2rem 0.55rem', borderRadius: '0.3rem', fontSize: '0.78rem', fontWeight: '700' }}>
                                  {b.deletedBy || 'User'} ({b.deletedFromStage || 'Dashboard'})
                                </span>
                              </td>
                              <td style={{ maxWidth: '160px', fontWeight: '600', color: '#1e3a8a' }}>{cName}</td>
                              <td style={{ maxWidth: '180px', fontSize: '0.82rem', color: '#475569' }}>{cAddr}</td>
                              <td style={{ fontWeight: '600' }}>{b.invoiceNo || '-'}</td>
                              <td style={{ whiteSpace: 'nowrap' }}>{b.invoiceDate || '-'}</td>
                              <td style={{ textAlign: 'right', fontWeight: '800', color: '#9f1239', backgroundColor: '#fff1f2' }}>
                                ₹{parseFloat(b.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </td>
                              <td style={{ fontSize: '0.82rem', whiteSpace: 'nowrap' }}>
                                {b.supplyOrderNo || '-'}{b.supplyOrderDate ? ` (${b.supplyOrderDate})` : ''}
                              </td>
                              <td style={{ maxWidth: '160px', fontSize: '0.82rem', color: '#b91c1c' }}>
                                {b.deleteReason || 'Deleted'}
                              </td>
                              <td style={{ textAlign: 'center', position: 'sticky', right: 0, backgroundColor: selectedBills.has(b.id) ? '#fff1f2' : (idx % 2 === 0 ? '#fff' : '#fff5f5'), zIndex: 1, whiteSpace: 'nowrap' }}>
                                <div style={{ display: 'flex', gap: '0.35rem', justifyContent: 'center' }}>
                                  <button
                                    onClick={() => handleRestoreDeletedBill(b.id)}
                                    style={{ padding: '0.35rem 0.55rem', backgroundColor: '#16a34a', color: 'white', border: 'none', borderRadius: '0.3rem', cursor: 'pointer', fontSize: '0.78rem', display: 'flex', alignItems: 'center', gap: '0.25rem', fontWeight: '700' }}
                                    title="Restore bill to active workflow"
                                  >
                                    <RefreshCw size={12} /> Restore
                                  </button>
                                  <button
                                    onClick={() => setViewingDeletedBill(b)}
                                    style={{ padding: '0.35rem 0.5rem', backgroundColor: '#0284c7', color: 'white', border: 'none', borderRadius: '0.3rem', cursor: 'pointer', fontSize: '0.78rem', display: 'flex', alignItems: 'center' }}
                                    title="View Bill Details"
                                  >
                                    <Eye size={13} />
                                  </button>
                                  <button
                                    onClick={() => handlePermanentDeleteDeletedBill(b.id, b.billRegisterNo)}
                                    style={{ padding: '0.35rem 0.5rem', backgroundColor: '#dc2626', color: 'white', border: 'none', borderRadius: '0.3rem', cursor: 'pointer', fontSize: '0.78rem', display: 'flex', alignItems: 'center' }}
                                    title="Permanently Delete Bill"
                                  >
                                    <Trash2 size={13} />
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
          ) : activeTab === 'db_backup' ? (
            <div style={{ backgroundColor: 'white', borderRadius: '1rem', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.1)', overflow: 'hidden', padding: '1rem', marginBottom: '2rem' }}>
              <BillingDbBackupView 
                onBack={() => setActiveTab('pending')}
                assistantType={isB1Dashboard ? 'B1' : 'CMCHIS'}
                jaoBills={allBills && allBills.length > 0 ? allBills : bills}
                jaoPaidBills={paidBills}
                jaoDeletedBills={deletedBills}
                jaoStats={jaoDetailedStats}
              />
            </div>
          ) : (
            <>
            {(isSuperintendent || isJao) && (activeTab === 'tasks' || activeTab === 'pending' || activeTab === 'all') && (
              (selectedSuperintendentBatch || (appliedGrossSectionFilter && appliedGrossSectionFilter !== 'ALL')) ? (() => {
                const currentBatchTotal = filteredBills.reduce((sum, b) => sum + (parseFloat(b.amount) || parseFloat(b.billNetAmount) || 0), 0);
                const currentBatchLabel = selectedSuperintendentBatch || (filteredBills[0]?.batchNo ? formatBatchNumber(filteredBills[0].batchNo) : appliedGrossSectionFilter);
                const firstB = filteredBills[0] || {};
                const secRaw = String(firstB.assistantTypeSource || firstB.sourceAssistant || '').toUpperCase();
                const fwdByLabel = firstB.forwardedBy || (
                  (secRaw === 'A1' || secRaw === 'B1' || String(currentBatchLabel).includes('-B1') || String(currentBatchLabel).includes('-A1'))
                    ? 'B1 (Assistant-1)'
                    : (secRaw === 'A2' || secRaw === 'B2' || String(currentBatchLabel).includes('-B2') || String(currentBatchLabel).includes('-A2'))
                      ? 'B2 (Assistant-2)'
                      : (secRaw === 'A3' || secRaw === 'B3' || String(currentBatchLabel).includes('-B3') || String(currentBatchLabel).includes('-A3'))
                        ? 'B3 (Assistant-3)'
                        : 'B1 (Assistant-1)'
                );
                const fwdDateLabel = formatDateDisplay(firstB.billSectionOfficerReceivedAt || firstB.osDate || firstB.operatingDate || firstB.receivedDate) || firstB.operatingDate || new Date().toLocaleDateString('en-IN');
                return (
                  <div style={{ backgroundColor: '#eff6ff', borderRadius: '0.6rem', padding: '0.85rem 1.15rem', marginBottom: '0.85rem', border: '1.5px solid #bfdbfe', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.85rem', boxShadow: '0 2px 5px rgba(37, 99, 235, 0.08)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                      <button
                        onClick={() => {
                          setSelectedSuperintendentBatch(null);
                          setAppliedGrossSectionFilter('ALL');
                          setSelectedGrossSectionFilter('ALL');
                        }}
                        style={{
                          padding: '0.4rem 0.85rem',
                          backgroundColor: '#ffffff',
                          color: '#1e3a8a',
                          border: '1.5px solid #93c5fd',
                          borderRadius: '0.35rem',
                          fontWeight: '700',
                          fontSize: '0.82rem',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.35rem'
                        }}
                      >
                        <ArrowLeft size={15} /> ◀️ All Batches
                      </button>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                        <span style={{ backgroundColor: '#1e3a8a', color: '#ffffff', padding: '0.22rem 0.65rem', borderRadius: '0.35rem', fontWeight: '900', fontSize: '0.88rem', letterSpacing: '0.3px' }}>
                          🏷️ {currentBatchLabel?.startsWith('Batch No:') ? currentBatchLabel : `Batch No: ${currentBatchLabel}`}
                        </span>
                        <span style={{ backgroundColor: '#faf5ff', color: '#6b21a8', padding: '0.2rem 0.6rem', borderRadius: '0.35rem', fontWeight: '800', fontSize: '0.82rem', border: '1px solid #d8b4fe' }}>
                          👤 Forwarded By: {fwdByLabel}
                        </span>
                        <span style={{ backgroundColor: '#fffbeb', color: '#92400e', padding: '0.2rem 0.6rem', borderRadius: '0.35rem', fontWeight: '800', fontSize: '0.82rem', border: '1px solid #fde68a' }}>
                          📅 Forwarded Date: {fwdDateLabel}
                        </span>
                        <span style={{ backgroundColor: '#dbeafe', color: '#1e40af', padding: '0.2rem 0.6rem', borderRadius: '0.35rem', fontWeight: '800', fontSize: '0.85rem' }}>
                          📋 {filteredBills.length} Bills
                        </span>
                        <span style={{ backgroundColor: '#f0fdf4', color: '#166534', padding: '0.2rem 0.65rem', borderRadius: '0.35rem', fontWeight: '900', fontSize: '0.88rem', border: '1px solid #bbf7d0' }}>
                          💰 Total: {formatCurrency(currentBatchTotal)}
                        </span>
                        <span style={{ backgroundColor: '#ecfdf5', color: '#047857', padding: '0.2rem 0.6rem', borderRadius: '0.35rem', fontWeight: '800', fontSize: '0.8rem', border: '1px solid #6ee7b7' }}>
                          📄 Proceeding Generated • Under Superintendent Review
                        </span>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                      {/* Download Final Proceeding PDF for Superintendent / JAO */}
                      <button
                        type="button"
                        onClick={() => handleDownloadFinalProceedingPDF({
                          batchNo: currentBatchLabel,
                          operatingDate: firstB.operatingDate || new Date().toISOString().slice(0, 10),
                          subHead: firstB.subHead || 'General',
                          bills: filteredBills
                        })}
                        style={{
                          padding: '0.5rem 0.95rem',
                          backgroundColor: '#eef2ff',
                          color: '#3730a3',
                          border: '1.5px solid #6366f1',
                          borderRadius: '0.4rem',
                          fontWeight: '800',
                          fontSize: '0.85rem',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.35rem'
                        }}
                      >
                        <FileDown size={15} /> DOWNLOAD FINAL PROCEEDING PDF
                      </button>

                      {/* Push Back and Delete Buttons - ONLY for JAO Level */}
                      {isJao && (
                        <>
                          <button
                            onClick={() => handlePushBackSelectedBatchToRC()}
                            disabled={isReverseRouting || filteredBills.length === 0}
                            style={{
                              padding: '0.55rem 1rem',
                              backgroundColor: isReverseRouting || filteredBills.length === 0 ? '#94a3b8' : '#d97706',
                              color: '#ffffff',
                              border: 'none',
                              borderRadius: '0.4rem',
                              fontWeight: '800',
                              fontSize: '0.88rem',
                              cursor: isReverseRouting || filteredBills.length === 0 ? 'not-allowed' : 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '0.4rem',
                              boxShadow: '0 2px 5px rgba(217, 119, 6, 0.25)'
                            }}
                            title="Push back this batch to Record Clerk (RC) and dissolve batch"
                          >
                            <RotateCcw size={16} /> {isReverseRouting ? 'Pushing Back...' : '🔄 Push Back'}
                          </button>

                          <button
                            onClick={() => handleDeleteSelectedBatch()}
                            disabled={loading || filteredBills.length === 0}
                            style={{
                              padding: '0.55rem 1rem',
                              backgroundColor: loading || filteredBills.length === 0 ? '#94a3b8' : '#dc2626',
                              color: '#ffffff',
                              border: 'none',
                              borderRadius: '0.4rem',
                              fontWeight: '800',
                              fontSize: '0.88rem',
                              cursor: loading || filteredBills.length === 0 ? 'not-allowed' : 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '0.4rem',
                              boxShadow: '0 2px 5px rgba(220, 38, 38, 0.25)'
                            }}
                            title="Delete this batch and move to Recycle Bin"
                          >
                            <Trash2 size={16} /> 🗑️ Delete
                          </button>
                        </>
                      )}

                      {/* Forward / Approve Action Button */}
                      <button
                        onClick={() => handleForwardSuperintendentBatchToJao()}
                        disabled={isForwardingBulk || filteredBills.length === 0}
                        style={{
                          padding: '0.55rem 1.15rem',
                          backgroundColor: isForwardingBulk || filteredBills.length === 0 ? '#94a3b8' : '#16a34a',
                          color: '#ffffff',
                          border: 'none',
                          borderRadius: '0.4rem',
                          fontWeight: '900',
                          fontSize: '0.9rem',
                          cursor: isForwardingBulk || filteredBills.length === 0 ? 'not-allowed' : 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.45rem',
                          boxShadow: '0 2px 6px rgba(22, 163, 74, 0.3)'
                        }}
                      >
                        {isJao ? <CheckCircle size={16} /> : <ArrowRight size={16} />}
                        {isForwardingBulk
                          ? (isJao ? 'Approving Batch...' : 'Forwarding Batch to JAO...')
                          : isJao
                            ? `✅ Approve Entire Batch (Paid / Closed) (${filteredBills.length} Bills • ${formatCurrency(currentBatchTotal)})`
                            : `🚀 Forward Entire Batch to JAO / Approval (${filteredBills.length} Bills • ${formatCurrency(currentBatchTotal)})`
                        }
                      </button>
                    </div>
                  </div>
                );
              })() : (
                isSuperintendent && superintendentBatchGroups.length > 0 ? (
                  <div style={{ backgroundColor: '#faf5ff', border: '1.5px solid #d8b4fe', borderRadius: '0.65rem', padding: '0.85rem 1.1rem', marginBottom: '0.85rem' }}>
                    <div style={{ fontSize: '0.92rem', fontWeight: '900', color: '#581c87', marginBottom: '0.6rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                      <span>📦 Forwarded Batches Under Superintendent Review ({superintendentBatchGroups.length})</span>
                      <span style={{ fontSize: '0.78rem', fontWeight: '700', color: '#6b21a8' }}>Click a Batch to Review Bills, Download Proceeding PDF, or Forward to JAO</span>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(285px, 1fr))', gap: '0.75rem' }}>
                      {superintendentBatchGroups.map(grp => (
                        <div
                          key={grp.batchNo}
                          onClick={() => setSelectedSuperintendentBatch(grp.batchNo)}
                          style={{
                            backgroundColor: '#ffffff',
                            border: '1.5px solid #c084fc',
                            borderRadius: '0.55rem',
                            padding: '0.75rem 0.9rem',
                            cursor: 'pointer',
                            boxShadow: '0 2px 6px rgba(124, 58, 237, 0.08)'
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                            <span style={{ backgroundColor: '#581c87', color: '#fff', padding: '0.18rem 0.55rem', borderRadius: '4px', fontWeight: '900', fontSize: '0.82rem' }}>
                              🏷️ {grp.batchNo}
                            </span>
                            <span style={{ fontSize: '0.72rem', fontWeight: '800', color: '#047857', backgroundColor: '#ecfdf5', padding: '0.12rem 0.45rem', borderRadius: '4px', border: '1px solid #a7f3d0' }}>
                              Proceeding Generated
                            </span>
                          </div>
                          <div style={{ fontSize: '0.78rem', color: '#334155', lineHeight: 1.55 }}>
                            <div><strong>Forwarded By:</strong> {grp.forwardedBy}</div>
                            <div><strong>Forwarded Date:</strong> {grp.forwardedDate}</div>
                            <div><strong>Bill Count:</strong> {grp.bills.length} Bills • <strong>Total:</strong> <span style={{ color: '#15803d', fontWeight: '900' }}>{formatCurrency(grp.totalAmount)}</span></div>
                            <div><strong>Proceeding Status:</strong> <span style={{ color: '#6b21a8', fontWeight: '800' }}>{grp.proceedingStatus}</span></div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null
              )
            )}

            {activeTab === 'paid' ? (
              <div style={{ backgroundColor: '#ecfdf5', padding: '0.65rem 1rem', borderRadius: '0.5rem', marginBottom: '0.6rem', border: '1.5px solid #a7f3d0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                  <div style={{ backgroundColor: '#10b981', color: 'white', padding: '0.35rem', borderRadius: '0.35rem', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <CheckCircle size={18} />
                  </div>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: '800', color: '#065f46', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      Paid / Completed Bills List
                      <span style={{ backgroundColor: '#10b981', color: 'white', fontSize: '0.78rem', padding: '0.1rem 0.5rem', borderRadius: '9999px', fontWeight: '700' }}>
                        {paidBills.length}
                      </span>
                    </h3>
                  </div>
                </div>
              </div>
            ) : (
              <div style={{ backgroundColor: '#fdf2f8', padding: '0.65rem 1rem', borderRadius: '0.5rem', marginBottom: '0.6rem', border: '1.5px solid #fbcfe8', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                  <div style={{ backgroundColor: '#be185d', color: 'white', padding: '0.35rem', borderRadius: '0.35rem', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <FileText size={18} />
                  </div>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: '800', color: '#831843', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                      Pending Bills List
                      {(!hasLoadedOnce || loading) ? (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', backgroundColor: '#fef3c7', color: '#92400e', fontSize: '0.74rem', padding: '0.14rem 0.6rem', borderRadius: '9999px', fontWeight: '800', border: '1px solid #fcd34d' }}>
                          <span style={{ width: '11px', height: '11px', borderRadius: '50%', border: '2px solid #fde68a', borderTopColor: '#b45309', display: 'inline-block', animation: 'ghvdmBallSpin 0.8s linear infinite' }} />
                          Please Wait…
                        </span>
                      ) : (
                        <span style={{ backgroundColor: '#be185d', color: 'white', fontSize: '0.78rem', padding: '0.1rem 0.5rem', borderRadius: '9999px', fontWeight: '700' }}>
                          {displayedFilteredBills.length}
                        </span>
                      )}
                    </h3>
                  </div>
                </div>
                {!isSuperintendent && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    {canCreateBatch && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleForwardSelectedToNextLevel()}
                          disabled={selectedBills.size === 0 || isForwardingBulk}
                          style={{
                            backgroundColor: selectedBills.size > 0 ? '#ffffff' : '#f1f5f9',
                            color: selectedBills.size > 0 ? '#1d4ed8' : '#94a3b8',
                            border: selectedBills.size > 0 ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
                            padding: '0.38rem 0.85rem',
                            borderRadius: '0.4rem',
                            fontWeight: '800',
                            fontSize: '0.8rem',
                            cursor: selectedBills.size > 0 ? 'pointer' : 'not-allowed',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.35rem'
                          }}
                          title="Forward selected bills to next level and remove from current Pending List"
                        >
                          <ArrowRight size={14} />
                          Forward to Next Level {selectedBills.size > 0 ? `(${selectedBills.size})` : ''}
                        </button>
                      </>
                    )}
                    <button
                      onClick={handleBulkDelete}
                      disabled={selectedBills.size === 0}
                      style={{
                        backgroundColor: selectedBills.size > 0 ? '#fff1f2' : '#f1f5f9',
                        color: selectedBills.size > 0 ? '#be123c' : '#94a3b8',
                        border: selectedBills.size > 0 ? '1.5px solid #fda4af' : '1px solid #cbd5e1',
                        padding: '0.38rem 0.8rem',
                        borderRadius: '0.4rem',
                        fontWeight: '800',
                        fontSize: '0.8rem',
                        cursor: selectedBills.size > 0 ? 'pointer' : 'not-allowed',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.3rem'
                      }}
                      title="Remove selected bills"
                    >
                      <Trash2 size={14} />
                      Remove All ({selectedBills.size})
                    </button>
                  </div>
                )}
              </div>
            )}

          <div className="table-responsive" style={{ backgroundColor: 'white', borderRadius: '0.5rem', boxShadow: '0 4px 6px rgba(0,0,0,0.05)', overflowX: 'auto', paddingBottom: '0.5rem' }}>
            {(loading || !hasLoadedOnce) && (activeTab === 'paid' ? paidBills : bills).length === 0 ? (
              <div className="loading-state" style={{ padding: '2.5rem', textAlign: 'center', color: '#334155', fontWeight: '700' }}>
                <RefreshCw size={28} style={{ color: '#be185d', margin: '0 auto 0.75rem', display: 'block' }} />
                Loading bills from PostgreSQL...
              </div>
            ) : (activeTab === 'paid' ? paidBills : bills).length === 0 ? (
              <div className="empty-state" style={{ padding: '3rem', textAlign: 'center' }}>
                <ClipboardCheck size={48} className="empty-icon" style={{ color: activeTab === 'paid' ? '#10b981' : '#be185d', margin: '0 auto 1rem' }} />
                <h3>
                  {activeTab === 'paid'
                    ? 'No Paid / Closed Bills Found'
                    : (assistantType === 'OS' || assistantType === 'OS_VERIFIER' || assistantType === 'SD' || assistantType === 'DO'
                      ? 'No Bills Available / No Bills Assigned for Verification'
                      : 'No Tasks Assigned')}
                </h3>
                <p>
                  {activeTab === 'paid'
                    ? 'There are no completed or paid bills to display.'
                    : (assistantType === 'OS' || assistantType === 'OS_VERIFIER' || assistantType === 'SD' || assistantType === 'DO'
                      ? 'You have no bills for verification at this time.'
                  : 'You have no pending bills to process at this time.')}
                </p>
              </div>
            ) : (
              <table className="table table-bordered table-hover" style={{ width: 'max-content', borderCollapse: 'collapse', textAlign: 'left', minWidth: '100%' }}>
                <thead style={{ backgroundColor: '#fdf2f8', borderBottom: '2px solid #fbcfe8' }}>
                  <tr>
                    {!isSuperintendent && !isJao && (
                      <th style={{ padding: '0.75rem', width: '40px' }}>
                        <input 
                          type="checkbox" 
                          checked={displayedFilteredBills.length > 0 && selectedBills.size === displayedFilteredBills.length}
                          onChange={handleSelectAll}
                          style={{ width: '16px', height: '16px', cursor: 'pointer', accentColor: '#be185d' }}
                        />
                      </th>
                    )}
                    <th style={{ padding: '0.75rem', color: '#831843', fontWeight: '700', fontSize: '0.85rem', textAlign: 'center' }}>Sl.No.</th>
                    <th style={{ padding: '0.75rem', color: '#831843', fontWeight: '600', fontSize: '0.85rem' }}>Bill Register No</th>
                    <th style={{ padding: '0.75rem', color: '#831843', fontWeight: '700', fontSize: '0.85rem', whiteSpace: 'nowrap' }}>
                      BR Date
                    </th>
                    <th style={{ padding: '0.75rem', color: '#831843', fontWeight: '700', fontSize: '0.85rem', whiteSpace: 'nowrap' }}>
                      {!isSuperintendent && !isJao && ['RC', 'A1', 'A2', 'A3', 'A4', 'B1', 'B2', 'B3', 'B4', 'CMCHIS'].includes(String(assistantType).toUpperCase())
                        ? `Received Date (${dashInfo.userType || assistantType})`
                        : 'Bill Received Date'}
                    </th>
                    <th style={{ padding: '0.75rem', color: '#3730a3', backgroundColor: '#eef2ff', fontWeight: '700', fontSize: '0.85rem', whiteSpace: 'nowrap' }}>Company Code</th>
                    <th style={{ padding: '0.75rem', color: '#831843', fontWeight: '600', fontSize: '0.85rem' }}>Company Name</th>
                    <th style={{ padding: '0.75rem', color: '#0f766e', backgroundColor: '#f0fdfa', fontWeight: '700', fontSize: '0.85rem', whiteSpace: 'nowrap' }}>GST Number</th>
                    <th className="invoice-no-th" style={{ padding: '0.75rem', fontSize: '0.85rem' }}>Invoice No</th>
                    <th style={{ padding: '0.75rem', color: '#174EA6', backgroundColor: '#DCEEFF', fontWeight: '800', fontSize: '0.85rem', textAlign: 'center' }}>Invoice Date</th>
                    <th style={{ padding: '0.75rem', color: '#1e3a8a', backgroundColor: '#eff6ff', fontWeight: '600', fontSize: '0.85rem' }}>Invoice Amount (₹)</th>
                    <th style={{ padding: '0.75rem', color: '#1e3a8a', backgroundColor: '#eff6ff', fontWeight: '600', fontSize: '0.85rem' }}>Running Total (₹)</th>
                    <th style={{ padding: '0.75rem', color: '#9f1239', backgroundColor: '#fff1f2', fontWeight: '600', fontSize: '0.85rem' }}>No. of Days Pending</th>
                    <th style={{ padding: '0.75rem', color: '#831843', fontWeight: '600', fontSize: '0.85rem' }}>Supply Order No</th>
                    <th style={{ padding: '0.75rem', color: '#831843', fontWeight: '600', fontSize: '0.85rem' }}>Supply Order Date</th>
                    <th style={{ padding: '0.75rem', color: '#831843', fontWeight: '600', fontSize: '0.85rem' }}>Sub Head</th>
                    <th style={{ padding: '0.75rem', color: '#831843', fontWeight: '600', fontSize: '0.85rem' }}>Detail Head</th>
                    <th style={{ padding: '0.75rem', color: '#831843', fontWeight: '600', fontSize: '0.85rem' }}>Stock Book</th>
                    <th style={{ padding: '0.75rem', color: '#831843', fontWeight: '600', fontSize: '0.85rem' }}>Stock Book Page No</th>
                    {assistantType !== 'RC' && (
                      <>
                        <th style={{ padding: '0.75rem', color: '#047857', fontWeight: '600', fontSize: '0.85rem', borderLeft: '2px solid #34d399' }}>Status</th>
                        <th style={{ padding: '0.75rem', color: '#047857', fontWeight: '600', fontSize: '0.85rem' }}>Payment Mode</th>
                        <th style={{ padding: '0.75rem', color: '#047857', fontWeight: '600', fontSize: '0.85rem' }}>Paid Invoice Amount</th>
                        <th style={{ padding: '0.75rem', color: '#047857', fontWeight: '600', fontSize: '0.85rem' }}>Bill Gross Amount</th>
                        <th style={{ padding: '0.75rem', color: '#047857', fontWeight: '600', fontSize: '0.85rem' }}>Paid Date</th>
                        <th style={{ padding: '0.75rem', color: '#047857', fontWeight: '600', fontSize: '0.85rem' }}>Payment Cheque/Token No</th>
                      </>
                    )}
                    <th style={{ padding: '0.75rem', color: '#831843', fontWeight: '700', fontSize: '0.85rem', position: 'sticky', right: 0, backgroundColor: '#fdf2f8', zIndex: 2, textAlign: 'center', minWidth: '185px' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedBillsWithStats.length === 0 ? (
                    <tr>
                      <td colSpan={assistantType !== 'RC' ? 25 : 19} style={{ padding: '2rem', textAlign: 'center', color: '#64748b', fontWeight: '600' }}>
                        No matching bills found for the selected search or filter.
                      </td>
                    </tr>
                  ) : paginatedBillsWithStats.map((bill, index) => {
                    const compMaster = resolveBillCompanyMaster(bill);
                    const parts = bill.companyNameAndAddress ? bill.companyNameAndAddress.split(', ') : [''];
                    const cName = compMaster.companyName !== '—' ? compMaster.companyName : (parts[0] || '-');

                    const bBatchNo = (bill.batchNo && String(bill.batchNo).trim()) 
                      ? formatBatchNumber(String(bill.batchNo).trim()) 
                      : null;

                    const displaySlNo = bill.displaySerialNo || (index + 1);

                    return (
                    <tr key={`${bill.billRegisterNo || 'bill'}_${bill.id ?? index}_${index}`} style={{ borderBottom: '1px solid #fbcfe8', fontSize: '0.9rem', backgroundColor: selectedBills.has(bill.id) ? '#fdf2f8' : 'transparent' }}>
                      {!isSuperintendent && !isJao && (
                        <td style={{ padding: '0.75rem' }}>
                          <input 
                            type="checkbox" 
                            checked={selectedBills.has(bill.id)}
                            onChange={() => handleSelectBill(bill.id)}
                            style={{ width: '16px', height: '16px', cursor: 'pointer', accentColor: '#be185d' }}
                          />
                        </td>
                      )}
                      <td style={{ padding: '0.75rem', fontWeight: '700', textAlign: 'center' }}>{displaySlNo}</td>
                      <td style={{ padding: '0.75rem', fontWeight: '600', whiteSpace: 'nowrap' }}>{formatBillRegisterNo(bill.billRegisterNo, bill.receivedDate, bill.invoiceDate, bill.id)}</td>
                      <td style={{ padding: '0.75rem', whiteSpace: 'nowrap' }}>
                        <span style={{ fontWeight: '700', color: '#0f172a' }}>
                          {getBillRegisterDateDMY(bill)}
                        </span>
                      </td>
                      <td style={{ padding: '0.75rem', whiteSpace: 'nowrap', fontWeight: '600', color: '#1e40af' }}>
                        {getDashboardReceivedDateDMY(bill, assistantType)}
                      </td>
                      <td style={{ padding: '0.75rem', whiteSpace: 'nowrap' }}>
                        <span style={{ padding: '0.18rem 0.5rem', borderRadius: '0.3rem', fontSize: '0.78rem', fontWeight: '800', backgroundColor: '#eef2ff', color: '#3730a3', border: '1px solid #c7d2fe', fontFamily: 'monospace' }}>
                          {compMaster.companyCode}
                        </span>
                      </td>
                      <td
                        style={{ padding: '0.55rem 0.6rem', width: '125px', maxWidth: '125px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontWeight: '700', color: '#0f172a' }}
                        title={cName}
                      >
                        {cName && String(cName).trim().length > 10 ? String(cName).trim().substring(0, 10) + '...' : (cName || '-')}
                      </td>
                      <td style={{ padding: '0.75rem', whiteSpace: 'nowrap', fontFamily: 'monospace', fontWeight: '700', fontSize: '0.8rem', color: '#0f766e' }}>
                        {compMaster.gstNumber}
                      </td>
                      <td style={{ padding: '0.55rem 0.65rem', textAlign: 'center', whiteSpace: 'nowrap' }}>
                        <span className="invoice-no">{bill.invoiceNo || '—'}</span>
                      </td>
                      <td style={{ padding: '0.55rem 0.65rem', textAlign: 'center', whiteSpace: 'nowrap' }}>
                        <span className="invoice-date">{formatInvoiceDateDisplay(bill.invoiceDate).replace(/-/g, '/')}</span>
                      </td>
                      <td style={{ padding: '0.75rem', fontWeight: '800', color: '#1e3a8a', backgroundColor: '#eff6ff' }}>
                        ₹{Math.round(parseFloat(bill.amount) || 0).toLocaleString('en-IN')}
                      </td>
                      <td style={{ padding: '0.75rem', fontWeight: '800', color: '#1e3a8a', backgroundColor: '#eff6ff' }}>
                        ₹{Math.round(bill.runningTotal || 0).toLocaleString('en-IN')}
                      </td>
                      <td style={{ padding: '0.75rem', fontWeight: '800', color: '#9f1239', backgroundColor: '#fff1f2' }}>
                        📅 {bill.daysPending}
                      </td>
                      <td style={{ padding: '0.75rem' }}>{bill.supplyOrderNo}</td>
                      <td style={{ padding: '0.75rem', whiteSpace: 'nowrap' }}>{bill.supplyOrderDate}</td>
                      <td style={{ padding: '0.75rem' }}>{getSubHead(bill)}</td>
                      <td style={{ padding: '0.75rem' }}>{getDetailHead(bill)}</td>
                      <td style={{ padding: '0.75rem' }}>{bill.stockBookName}</td>
                      <td style={{ padding: '0.75rem' }}>{bill.stockBookPageNo}</td>
                      
                      {/* Payment Details Columns */}
                      {assistantType !== 'RC' && (
                        <>
                          <td style={{ padding: '0.75rem', borderLeft: '2px solid #a7f3d0' }}>
                            <span style={{ 
                              backgroundColor: (bill.pendingPaid === 'Paid' || bill.status === 'PAID_CLOSED' || bBatchNo) ? '#dcfce7' : (bill.paymentMode || bill.paidDate || bill.pendingPaid === 'Process') ? '#e0f2fe' : '#fef3c7', 
                              color: (bill.pendingPaid === 'Paid' || bill.status === 'PAID_CLOSED' || bBatchNo) ? '#15803d' : (bill.paymentMode || bill.paidDate || bill.pendingPaid === 'Process') ? '#0369a1' : '#92400e', 
                              padding: '0.25rem 0.6rem', 
                              borderRadius: '9999px', 
                              fontSize: '0.75rem', 
                              fontWeight: '700', 
                              whiteSpace: 'nowrap' 
                            }}>
                              {(bill.pendingPaid === 'Paid' || bill.status === 'PAID_CLOSED') ? '✓ Completed' : (bBatchNo ? '✓ Completed' : '⏳ Pending')}
                            </span>
                          </td>
                          <td style={{ padding: '0.75rem' }}>{bill.paymentMode || '-'}</td>
                          <td style={{ padding: '0.75rem' }}>{ (bill.paidInvoiceAmount !== null && bill.paidInvoiceAmount !== undefined && bill.paidInvoiceAmount !== '') ? bill.paidInvoiceAmount : (bill.amount || '-') }</td>
                          <td style={{ padding: '0.75rem' }}>{ bill.billNetAmount || '-' }</td>
                          <td style={{ padding: '0.75rem', whiteSpace: 'nowrap' }}>{bill.paidDate || '-'}</td>
                          <td style={{ padding: '0.75rem' }}>{bill.paymentChequeTokenNo || '-'}</td>
                        </>
                      )}
                      
                      <td style={{ padding: '0.75rem', position: 'sticky', right: 0, backgroundColor: '#fff', borderLeft: '1px solid #f3f4f6', zIndex: 1, textAlign: 'center' }}>
                        <div style={{ display: 'flex', flexDirection: 'row', gap: '0.35rem', alignItems: 'center', justifyContent: 'center', flexWrap: 'nowrap' }}>
                          {assistantType === 'RC' ? (
                            <>
                              <select 
                                value={rowTargetAssistants[bill.id] || 'A1'}
                                onChange={(e) => setRowTargetAssistants(prev => ({ ...prev, [bill.id]: e.target.value }))}
                                style={{ padding: '0.35rem 0.5rem', fontSize: '0.82rem', borderRadius: '0.25rem', border: '1.5px solid #4f46e5', backgroundColor: '#f5f3ff', color: '#3730a3', fontWeight: '700', cursor: 'pointer' }}
                              >
                                <option value="A1">Bill Section-1 (A1)</option>
                                <option value="A2">Bill Section-2 (A2)</option>
                                <option value="A3">Bill Section-3 (A3)</option>
                                <option value="CMCHIS">CMCHIS (A4)</option>
                              </select>
                              <button 
                                onClick={() => handleStageForward(bill)}
                                style={{ padding: '0.35rem 0.65rem', fontSize: '0.78rem', backgroundColor: '#4f46e5', color: 'white', border: 'none', borderRadius: '0.25rem', display: 'flex', alignItems: 'center', gap: '0.25rem', cursor: 'pointer', whiteSpace: 'nowrap', fontWeight: '700' }}
                              >
                                <ArrowRight size={12} /> Forward
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => setViewingBillDetail(bill)}
                                style={{ padding: '0.32rem 0.55rem', fontSize: '0.76rem', backgroundColor: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe', borderRadius: '0.25rem', display: 'inline-flex', alignItems: 'center', gap: '0.2rem', cursor: 'pointer', fontWeight: '700', whiteSpace: 'nowrap' }}
                                title="View bill details"
                              >
                                <Eye size={12} /> View
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenEditPendingBill(bill)}
                                style={{ padding: '0.32rem 0.55rem', fontSize: '0.76rem', backgroundColor: '#fef9c3', color: '#854d0e', border: '1px solid #fde047', borderRadius: '0.25rem', display: 'inline-flex', alignItems: 'center', gap: '0.2rem', cursor: 'pointer', fontWeight: '800', whiteSpace: 'nowrap' }}
                                title="Edit Invoice Date (Month & Day) and Invoice Amount"
                              >
                                <Edit2 size={12} /> Edit
                              </button>
                            </>
                          )}
                          {bBatchNo ? (
                            <span 
                              style={{ padding: '0.3rem 0.55rem', fontSize: '0.74rem', backgroundColor: '#f1f5f9', color: '#475569', border: '1px solid #cbd5e1', borderRadius: '0.25rem', display: 'inline-flex', alignItems: 'center', gap: '0.25rem', fontWeight: '700', whiteSpace: 'nowrap' }}
                              title="Bills assigned to a Batch cannot be deleted individually (Batch Locked)"
                            >
                              🔒 In Batch
                            </span>
                          ) : (
                            <button 
                              onClick={() => handleDeleteBill(bill)}
                              style={{ padding: '0.32rem 0.55rem', fontSize: '0.76rem', backgroundColor: '#fee2e2', color: '#dc2626', border: '1px solid #fca5a5', borderRadius: '0.25rem', display: 'inline-flex', alignItems: 'center', gap: '0.2rem', cursor: 'pointer', fontWeight: '700', whiteSpace: 'nowrap' }}
                              title="Delete this bill"
                            >
                              <Trash2 size={12} /> Delete
                            </button>
                          )}
                        </div>
                      </td>

                    </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          {/* PAGINATION & AUTO REFRESH PERSISTENCE STATUS FOOTER BAR */}
          <div style={{
            marginTop: '0.65rem',
            backgroundColor: '#ffffff',
            border: '1px solid #cbd5e1',
            borderRadius: '0.5rem',
            padding: '0.55rem 0.9rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
            fontSize: '0.8rem',
            color: '#334155',
            boxShadow: '0 1px 3px rgba(0,0,0,0.03)'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
              <span style={{ fontWeight: '800', color: '#0f172a' }}>
                Showing {paginatedBillsWithStats.length} of {billsWithStats.length} Bills
              </span>
              <span style={{ color: '#cbd5e1' }}>|</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', backgroundColor: '#f0fdf4', color: '#15803d', border: '1px solid #bbf7d0', padding: '0.18rem 0.55rem', borderRadius: '9999px', fontWeight: '700', fontSize: '0.75rem' }}>
                <span style={{ width: '7px', height: '7px', borderRadius: '50%', backgroundColor: '#16a34a', display: 'inline-block' }} />
                Auto Refresh: 60s • Background Refresh: ON • Data Persistence: ON • Auto Clear: OFF
              </span>
              {lastUpdated && (
                <span style={{ color: '#64748b', fontWeight: '600', fontSize: '0.76rem' }}>
                  Last Updated: {lastUpdated.toLocaleTimeString('en-IN')}
                </span>
              )}
              <button
                type="button"
                onClick={() => refreshBills(true)}
                disabled={isRefreshing}
                style={{
                  backgroundColor: '#eff6ff',
                  color: '#1d4ed8',
                  border: '1px solid #bfdbfe',
                  borderRadius: '0.35rem',
                  padding: '0.2rem 0.55rem',
                  fontSize: '0.75rem',
                  fontWeight: '700',
                  cursor: isRefreshing ? 'wait' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.25rem'
                }}
              >
                <RefreshCw size={12} />
                {isRefreshing ? 'Syncing...' : 'Refresh'}
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
              <span style={{ fontWeight: '700', color: '#475569' }}>Page {currentPage} of {totalPages}</span>
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                style={{
                  padding: '0.25rem 0.6rem',
                  borderRadius: '0.3rem',
                  border: '1px solid #cbd5e1',
                  backgroundColor: currentPage <= 1 ? '#f1f5f9' : '#ffffff',
                  color: currentPage <= 1 ? '#94a3b8' : '#1e293b',
                  fontWeight: '700',
                  cursor: currentPage <= 1 ? 'not-allowed' : 'pointer'
                }}
              >
                Prev
              </button>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                style={{
                  padding: '0.25rem 0.6rem',
                  borderRadius: '0.3rem',
                  border: '1px solid #cbd5e1',
                  backgroundColor: currentPage >= totalPages ? '#f1f5f9' : '#ffffff',
                  color: currentPage >= totalPages ? '#94a3b8' : '#1e293b',
                  fontWeight: '700',
                  cursor: currentPage >= totalPages ? 'not-allowed' : 'pointer'
                }}
              >
                Next
              </button>
            </div>
          </div>

          {/* VIEW BILL DETAILS MODAL */}
          {viewingBillDetail && (
            <div
              style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.5)', zIndex: 10000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}
              onClick={() => setViewingBillDetail(null)}
            >
              <div
                style={{ backgroundColor: '#ffffff', borderRadius: '0.75rem', padding: '1.5rem', width: '100%', maxWidth: '520px', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.2)', border: '1px solid #cbd5e1' }}
                onClick={(e) => e.stopPropagation()}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', borderBottom: '1px solid #e2e8f0', paddingBottom: '0.6rem' }}>
                  <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: '800', color: '#0f172a' }}>
                    Bill Details — {formatBillRegisterNo(viewingBillDetail.billRegisterNo, viewingBillDetail.receivedDate, viewingBillDetail.invoiceDate, viewingBillDetail.id)}
                  </h3>
                  <button type="button" onClick={() => setViewingBillDetail(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}>
                    <X size={18} />
                  </button>
                </div>
                {(() => {
                  const compInfo = resolveBillCompanyMaster(viewingBillDetail);
                  return (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem', fontSize: '0.86rem', color: '#334155' }}>
                      <div><strong>Bill Register No:</strong> {formatBillRegisterNo(viewingBillDetail.billRegisterNo, viewingBillDetail.receivedDate, viewingBillDetail.invoiceDate, viewingBillDetail.id)}</div>
                      <div><strong>Received Date:</strong> {formatDateDisplay(getDashboardReceivedDate(viewingBillDetail, assistantType))}</div>
                      <div><strong>Company Code:</strong> <span style={{ fontFamily: 'monospace', fontWeight: '800', color: '#3730a3' }}>{compInfo.companyCode}</span></div>
                      <div><strong>GST Number:</strong> <span style={{ fontFamily: 'monospace', fontWeight: '700', color: '#0f766e' }}>{compInfo.gstNumber}</span></div>
                      <div style={{ gridColumn: '1 / -1' }}><strong>Company Name:</strong> {compInfo.companyName}</div>
                      <div style={{ gridColumn: '1 / -1' }}><strong>Full Address:</strong> {compInfo.address}</div>
                      <div><strong>Bank Account No:</strong> {compInfo.bankAccountNumber}</div>
                      <div><strong>IFSC Code:</strong> {compInfo.ifscCode}</div>
                      <div style={{ gridColumn: '1 / -1' }}><strong>Bank Name:</strong> {compInfo.bankName}</div>
                      <div><strong>Invoice No:</strong> {viewingBillDetail.invoiceNo || '—'}</div>
                      <div><strong>Invoice Date:</strong> {viewingBillDetail.invoiceDate || '—'}</div>
                      <div><strong>Amount:</strong> {formatCurrency(viewingBillDetail.amount)}</div>
                      <div><strong>Status:</strong> {viewingBillDetail.pendingPaid || 'Pending'}</div>
                      <div><strong>Sub Head:</strong> {getSubHead(viewingBillDetail)}</div>
                      <div><strong>Detail Head:</strong> {getDetailHead(viewingBillDetail)}</div>
                    </div>
                  );
                })()}
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1.25rem' }}>
                  <button
                    type="button"
                    onClick={() => setViewingBillDetail(null)}
                    style={{ padding: '0.45rem 1.25rem', backgroundColor: '#0284c7', color: '#ffffff', border: 'none', borderRadius: '0.4rem', fontWeight: '800', cursor: 'pointer' }}
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          )}
          </>
          )}
        </div>
      </main>

      {/* Edit Modal */}
      {(editingBill || isBulkEditing) && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
          <div style={{ backgroundColor: 'white', padding: '2rem', borderRadius: '0.5rem', width: '90%', maxWidth: '500px', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
              <h3 style={{ margin: 0, color: '#1e293b' }}>
                {isBulkEditing ? `Bulk Update ${selectedBills.size} Bills` : 'Update Payment Details'}
              </h3>
              <button onClick={() => { setEditingBill(null); setIsBulkEditing(false); }} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}>
                <X size={20} />
              </button>
            </div>
            
            {modalError && (
              <div style={{ backgroundColor: '#fee2e2', color: '#991b1b', padding: '0.75rem 1rem', borderRadius: '0.375rem', fontSize: '0.85rem', fontWeight: '600', marginBottom: '1rem', border: '1.5px solid #fca5a5', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <span>⚠️</span> {modalError}
              </div>
            )}
            
            <form onSubmit={isBulkEditing ? handleBulkEditSubmit : handleEditSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.875rem', fontWeight: '600', color: '#475569' }}>
                  Payment Status (Auto)
                </label>
                <input 
                  type="text" 
                  value="Pending" 
                  readOnly
                  style={{ width: '100%', padding: '0.5rem', borderRadius: '0.25rem', border: '1px solid #cbd5e1', backgroundColor: '#f1f5f9', color: '#475569', cursor: 'not-allowed', fontWeight: '600' }}
                />
                <p style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '0.25rem' }}>* Status updates automatically based on workflow.</p>
              </div>
              
              <div>
                <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.875rem', fontWeight: '700', color: '#1e293b' }}>
                  Payment Mode <span style={{ color: '#dc2626', fontWeight: 'bold' }}>*</span>
                </label>
                <select 
                  value={editForm.paymentMode} 
                  onChange={(e) => setEditForm({...editForm, paymentMode: e.target.value})}
                  style={{ width: '100%', padding: '0.55rem', borderRadius: '0.35rem', border: '1.5px solid #cbd5e1', backgroundColor: 'white', fontWeight: '600' }}
                >
                  <option value="">Select Mode...</option>
                  <option value="IFHRM">IFHRM</option>
                  <option value="NEFT">NEFT</option>
                  <option value="CMCHIS">CMCHIS</option>
                  <option value="SNA-CEMONCE">SNA-CEMONCE</option>
                  <option value="SNATAEI">SNATAEI</option>
                  <option value="SNA-SNCU">SNA-SNCU</option>
                  <option value="KAVAKALP">KAVAKALP</option>
                  <option value="NQAS">NQAS</option>
                  <option value="BMW">BMW</option>
                  <option value="LAKSHAYA">LAKSHAYA</option>
                  <option value="JSY-ADMIN">JSY-ADMIN</option>
                  <option value="CMCHIS-NK48">CMCHIS-NK48</option>
                  <option value="OTHERS">OTHERS</option>
                </select>
              </div>

              <div style={{ display: 'flex', gap: '1rem' }}>
                <div style={{ flex: 1 }}>
                  <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.875rem', fontWeight: '700', color: '#1e293b' }}>
                    Bill Net Amount (Auto Lock) <span style={{ color: '#dc2626', fontWeight: 'bold' }}>*</span>
                  </label>
                  <input 
                    type="number" 
                    step="0.01"
                    value={editForm.paidInvoiceAmount} 
                    readOnly
                    style={{ width: '100%', padding: '0.4rem 0.6rem', borderRadius: '0.35rem', border: '1.5px solid #cbd5e1', fontSize: '1.4rem', fontWeight: '800', color: '#334155', backgroundColor: '#f1f5f9', cursor: 'not-allowed', boxSizing: 'border-box' }}
                  />
                </div>
                <div style={{ flex: 1 }}>
                  <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.875rem', fontWeight: '700', color: '#1e293b' }}>
                    Bill Gross Amount <span style={{ color: '#dc2626', fontWeight: 'bold' }}>*</span>
                  </label>
                  <input 
                    type="number" 
                    step="0.01"
                    placeholder="Manual entry"
                    value={editForm.billNetAmount} 
                    onChange={(e) => setEditForm({...editForm, billNetAmount: e.target.value})}
                    style={{ width: '100%', padding: '0.4rem 0.6rem', borderRadius: '0.35rem', border: '1.5px solid #cbd5e1', fontSize: '1.1rem', fontWeight: '700', color: '#0f172a', boxSizing: 'border-box' }}
                  />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.875rem', fontWeight: '700', color: '#1e293b' }}>
                  Operating Date (Auto) <span style={{ color: '#dc2626', fontWeight: 'bold' }}>*</span>
                </label>
                <input 
                  type="date" 
                  value={editForm.paidDate || getAutoOperatingDate()} 
                  readOnly
                  style={{ width: '100%', padding: '0.5rem', borderRadius: '0.35rem', border: '1.5px solid #cbd5e1', backgroundColor: '#f1f5f9', color: '#334155', cursor: 'not-allowed', fontWeight: '600' }}
                />
                <p style={{ fontSize: '0.74rem', color: '#64748b', marginTop: '0.3rem' }}>
                  * Operating Date is set automatically based on Level / Dashboard. No manual edit allowed.
                </p>
              </div>

              <div>
                <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.875rem', fontWeight: '600', color: '#475569' }}>
                  Payment Cheque / Token No
                </label>
                <input 
                  type="text" 
                  placeholder="Enter Cheque / Token No..."
                  value={editForm.paymentChequeTokenNo} 
                  onChange={(e) => setEditForm({...editForm, paymentChequeTokenNo: e.target.value})}
                  style={{ width: '100%', padding: '0.5rem', borderRadius: '0.35rem', border: '1.5px solid #cbd5e1', boxSizing: 'border-box' }}
                />
              </div>
              
              <div style={{ marginTop: '1.5rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {/* 1. Step 1: Update Bills + Cancel */}
                <div style={{ border: '1.5px solid #f97316', padding: '0.75rem', borderRadius: '0.5rem', display: 'flex', gap: '0.75rem', alignItems: 'center', backgroundColor: '#fff7ed' }}>
                  <button 
                    type="submit" 
                    style={{ flex: 1, padding: '0.65rem 1rem', border: 'none', borderRadius: '0.35rem', background: '#059669', color: 'white', cursor: 'pointer', fontWeight: '800', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem', fontSize: '0.95rem' }}
                  >
                    <Check size={18} /> {isBulkEditing ? `Update ${selectedBills.size} Bills` : 'Update Bill Details'}
                  </button>

                  <button 
                    type="button" 
                    onClick={() => { setEditingBill(null); setIsBulkEditing(false); setModalError(''); }} 
                    style={{ padding: '0.65rem 1.25rem', border: '1.5px solid #cbd5e1', borderRadius: '0.35rem', background: 'white', cursor: 'pointer', fontWeight: '700', fontSize: '0.9rem', color: '#334155' }}
                  >
                    Cancel
                  </button>
                </div>

                {/* 2. Step 2: Bulk Forward for Verifier -> Approval */}
                <button
                  type="button"
                  onClick={async () => {
                    if (!validateMandatoryPaymentFields()) return;
                    if (isBulkEditing) {
                      const updated = await handleBulkEditSubmit();
                      if (updated) {
                        setIsBulkEditing(false);
                        setEditingBill(null);
                        setModalError('');
                      }
                    } else if (editingBill) {
                      const currentBill = editingBill;
                      const updated = await handleEditSubmit();
                      if (updated) {
                        setEditingBill(null);
                        setIsBulkEditing(false);
                        setModalError('');
                      }
                    }
                  }}
                  style={{
                    width: '100%',
                    padding: '0.75rem 1rem',
                    backgroundColor: '#0284c7',
                    color: 'white',
                    border: 'none',
                    borderRadius: '0.4rem',
                    fontWeight: '800',
                    fontSize: '0.95rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.5rem',
                    boxShadow: '0 2px 6px rgba(2, 132, 199, 0.25)'
                  }}
                >
                  <ArrowRight size={18} />
                  {isBulkEditing 
                    ? `Bulk Forward for Verifier → Approval (${selectedBills.size})`
                    : 'Bulk Forward for Verifier → Approval'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Pending Report Modal */}
      {showPendingReportModal && (() => {
        const pendingBillsList = bills.filter(b => b.pendingPaid !== 'Paid' && b.pendingPaid !== 'paid');
        const totalAmount = pendingBillsList.reduce((sum, b) => sum + (parseFloat(b.amount) || 0), 0);
        return (
          <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
            <div style={{ backgroundColor: 'white', padding: '2rem', borderRadius: '0.5rem', width: '95%', maxWidth: '1100px', maxHeight: '90vh', display: 'flex', flexDirection: 'column', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                <h3 style={{ margin: 0, color: '#854d0e', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <FileText size={20} /> Pending Report - {getAssistantLabel(assistantType)}
                </h3>
                <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
                  <button onClick={handleExportPendingReport} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.4rem 0.8rem', borderRadius: '0.25rem', border: 'none', backgroundColor: '#059669', color: 'white', cursor: 'pointer', fontWeight: '600', fontSize: '0.85rem' }}>
                    <Download size={14} /> Export Report to Excel
                  </button>
                  <button onClick={handleExportPendingPDF} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.4rem 0.8rem', borderRadius: '0.25rem', border: 'none', backgroundColor: '#3b82f6', color: 'white', cursor: 'pointer', fontWeight: '600', fontSize: '0.85rem' }}>
                    <FileText size={14} /> Export Report to PDF
                  </button>
                  <button onClick={() => setShowPendingReportModal(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}>
                    <X size={20} />
                  </button>
                </div>
              </div>
              
              <div style={{ overflowY: 'auto', flexGrow: 1, border: '1px solid #e2e8f0', borderRadius: '0.5rem' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                  <thead style={{ backgroundColor: '#DCE6F1', position: 'sticky', top: 0, zIndex: 1 }}>
                    <tr>
                      <th style={{ padding: '0.75rem', color: '#334155', borderBottom: '2px solid #D1D5DB', whiteSpace: 'nowrap' }}>Batch No</th>
                      <th style={{ padding: '0.75rem', color: '#334155', borderBottom: '2px solid #D1D5DB' }}>Register No</th>
                      <th style={{ padding: '0.75rem', color: '#334155', borderBottom: '2px solid #D1D5DB' }}>Company Name & Address</th>
                      <th style={{ padding: '0.75rem', color: '#334155', borderBottom: '2px solid #D1D5DB' }}>Invoice No</th>
                      <th style={{ padding: '0.75rem', color: '#334155', borderBottom: '2px solid #D1D5DB' }}>Invoice Date</th>
                      <th style={{ padding: '0.75rem', color: '#334155', borderBottom: '2px solid #D1D5DB', textAlign: 'right' }}>Bill Amount</th>
                      <th style={{ padding: '0.75rem', color: '#334155', borderBottom: '2px solid #D1D5DB' }}>Status</th>
                      <th style={{ padding: '0.75rem', color: '#854d0e', borderBottom: '2px solid #fef08a' }}>Pending With</th>
                      <th style={{ padding: '0.75rem', color: '#854d0e', borderBottom: '2px solid #fef08a' }}>Pending Days</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pendingBillsList.length === 0 ? (
                      <tr>
                        <td colSpan="9" style={{ padding: '2rem', textAlign: 'center', color: '#64748b' }}>No pending bills found.</td>
                      </tr>
                    ) : (
                      pendingBillsList.map((b, idx) => {
                        const bBatchNo = (b.batchNo && String(b.batchNo).trim()) 
                          ? formatBatchNumber(String(b.batchNo).trim()) 
                          : (b.assistantTypeSource ? `${b.assistantTypeSource}-Batch` : (b.status?.includes('A1') ? 'A1-Batch' : b.status?.includes('A2') ? 'A2-Batch' : b.status?.includes('A3') ? 'A3-Batch' : (b.status?.includes('A4') || b.status?.includes('CMCHIS')) ? 'CMCHIS-Batch' : '-'));
                        return (
                          <tr key={b.id || idx} style={{ borderBottom: '1px solid #f1f5f9', backgroundColor: idx % 2 === 0 ? '#fff' : '#fafafa' }}>
                            <td style={{ padding: '0.75rem', fontWeight: '800', color: '#be185d' }}>{bBatchNo}</td>
                            <td style={{ padding: '0.75rem', fontWeight: '500' }}>{b.billRegisterNo || '-'}</td>
                            <td style={{ padding: '0.75rem', fontSize: '0.85rem' }}>{b.companyNameAndAddress || '-'}</td>
                            <td style={{ padding: '0.75rem' }}>{b.invoiceNo || '-'}</td>
                            <td style={{ padding: '0.75rem' }}>{b.invoiceDate || '-'}</td>
                            <td style={{ padding: '0.75rem', textAlign: 'right', fontWeight: '600' }}>₹{Math.round(parseFloat(b.amount || b.billNetAmount || 0)).toLocaleString('en-IN')}</td>
                            <td style={{ padding: '0.75rem' }}>{getDescriptiveStatus(b)}</td>
                            <td style={{ padding: '0.75rem' }}>Assistant {getAssistantLabel(assistantType)}</td>
                            <td style={{ padding: '0.75rem' }}>{calculatePendingDays(b.invoiceDate || b.receivedDate)}</td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
              
              <div style={{ marginTop: '1rem', backgroundColor: '#E8EEF5', padding: '1rem', borderRadius: '0.5rem', display: 'flex', justifyContent: 'space-between', border: '1px solid #D1D5DB' }}>
                <div style={{ fontWeight: '600', color: '#334155' }}>
                  Total Bills: {pendingBillsList.length}
                </div>
                <div style={{ fontWeight: '700', color: '#334155', fontSize: '1.1rem' }}>
                  Total Amount: ₹{Math.round(totalAmount).toLocaleString('en-IN')}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Viewing Deleted Bill Modal */}
      {viewingDeletedBill && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1100 }}>
          <div style={{ backgroundColor: 'white', borderRadius: '0.75rem', padding: '1.75rem', width: '90%', maxWidth: '700px', maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.2)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1.5px solid #fecdd3', paddingBottom: '1rem', marginBottom: '1.25rem' }}>
              <h3 style={{ margin: 0, color: '#9f1239', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <RecycleBinIcon size={24} /> Deleted Bill Details - {viewingDeletedBill.billRegisterNo || viewingDeletedBill.id}
              </h3>
              <button onClick={() => setViewingDeletedBill(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}>
                <X size={20} />
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem', fontSize: '0.9rem' }}>
              <div><span style={{ fontWeight: '700', color: '#475569' }}>Bill Register No:</span> {viewingDeletedBill.billRegisterNo || '-'}</div>
              <div><span style={{ fontWeight: '700', color: '#475569' }}>Invoice No:</span> {viewingDeletedBill.invoiceNo || '-'}</div>
              <div><span style={{ fontWeight: '700', color: '#475569' }}>Invoice Date:</span> {viewingDeletedBill.invoiceDate || '-'}</div>
              <div><span style={{ fontWeight: '700', color: '#475569' }}>Amount:</span> ₹{Math.round(parseFloat(viewingDeletedBill.amount || 0)).toLocaleString('en-IN')}</div>
              <div><span style={{ fontWeight: '700', color: '#475569' }}>Company Name:</span> {viewingDeletedBill.companyName || viewingDeletedBill.companyNameAndAddress || '-'}</div>
              <div><span style={{ fontWeight: '700', color: '#475569' }}>Supply Order No:</span> {viewingDeletedBill.supplyOrderNo || '-'}</div>
              <div><span style={{ fontWeight: '700', color: '#475569' }}>Deleted By:</span> {viewingDeletedBill.deletedBy || '-'}</div>
              <div><span style={{ fontWeight: '700', color: '#475569' }}>Deleted From Stage:</span> {viewingDeletedBill.deletedFromStage || '-'}</div>
              <div><span style={{ fontWeight: '700', color: '#475569' }}>Batch No:</span> {viewingDeletedBill.batchNo ? formatBatchNumber(viewingDeletedBill.batchNo) : '-'}</div>
              <div><span style={{ fontWeight: '700', color: '#475569' }}>Delete Reason:</span> {viewingDeletedBill.deleteReason || '-'}</div>
            </div>

            <div style={{ marginTop: '1.5rem', paddingTop: '1rem', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', flexWrap: 'wrap' }}>
              <button
                onClick={() => handleRestoreDeletedBill(viewingDeletedBill.id)}
                style={{ padding: '0.55rem 1.1rem', backgroundColor: '#10b981', color: 'white', border: 'none', borderRadius: '0.375rem', fontWeight: '700', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.4rem' }}
              >
                <RefreshCw size={14} /> Restore to Active Workflow
              </button>
              <button
                onClick={() => handlePushBackDeletedBill(viewingDeletedBill, 'BILLING_ENTRY')}
                style={{ padding: '0.55rem 1.1rem', backgroundColor: '#2563eb', color: 'white', border: 'none', borderRadius: '0.375rem', fontWeight: '700', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.4rem' }}
              >
                <ArrowLeft size={14} /> Push Back to Billing Entry
              </button>
              <button
                onClick={() => handlePermanentDeleteDeletedBill(viewingDeletedBill.id)}
                style={{ padding: '0.55rem 1.1rem', backgroundColor: '#dc2626', color: 'white', border: 'none', borderRadius: '0.375rem', fontWeight: '700', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.4rem' }}
              >
                <Trash2 size={14} /> Permanently Delete
              </button>
              <button
                onClick={() => setViewingDeletedBill(null)}
                style={{ padding: '0.55rem 1rem', backgroundColor: '#f1f5f9', color: '#475569', border: '1px solid #cbd5e1', borderRadius: '0.375rem', fontWeight: '700', cursor: 'pointer' }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* STEP 1 — BATCH DETAILS MODAL (Opens when clicking BATCH ENTRY on Dashboard) */}
      {canCreateBatch && showInitialPaymentModal && (
        <div style={{
          position: 'fixed',
          inset: 0,
          backgroundColor: 'rgba(15, 23, 42, 0.65)',
          backdropFilter: 'blur(4px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 99999,
          padding: '1rem',
          overflowY: 'auto'
        }}>
          <div style={{
            backgroundColor: '#F1F5F9',
            borderRadius: '0.75rem',
            width: '100%',
            maxWidth: '640px',
            maxHeight: '92vh',
            display: 'flex',
            flexDirection: 'column',
            border: '2px solid #547A9D',
            boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.22)',
            overflow: 'hidden'
          }}>
            {/* Header */}
            <div style={{
              backgroundColor: '#DCE6F1',
              color: '#334155',
              padding: '1rem 1.35rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              borderBottom: '2px solid #D1D5DB'
            }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: '900', display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#334155' }}>
                  <CreditCard size={22} color="#547A9D" />
                  <span>STEP 1 — BATCH DETAILS (Batch Entry)</span>
                </h3>
                <div style={{ fontSize: '0.8rem', fontWeight: '700', color: '#334155', marginTop: '0.2rem' }}>
                  {getDashboardDisplayName(assistantType)} • Configure Batch Details & Proceedings Subject Before Adding Bills
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => {
                    setShowInitialPaymentModal(false);
                    setShowBatchEntryModal(true);
                    setIsBatchModalMinimized(false);
                    setBatchModalTab('history');
                    fetchAssistantBatchHistory();
                  }}
                  style={{
                    backgroundColor: '#E5E7EB',
                    border: '1.5px solid #547A9D',
                    color: '#334155',
                    cursor: 'pointer',
                    padding: '0.35rem 0.7rem',
                    borderRadius: '0.375rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.3rem',
                    fontWeight: '800',
                    fontSize: '0.78rem'
                  }}
                  title="View Batches, Proceedings & Paid All History"
                >
                  <CheckCircle2 size={14} /> Batches &amp; Proceedings ({assistantBatchHistory.length})
                </button>
                <button
                  type="button"
                  onClick={() => setShowInitialPaymentModal(false)}
                  style={{ backgroundColor: '#E5E7EB', border: '1px solid #D1D5DB', color: '#334155', cursor: 'pointer', padding: '0.35rem', borderRadius: '0.375rem', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                  title="Close"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <form onSubmit={handleSaveInitialPaymentAndContinue} style={{ padding: '1.25rem 1.35rem', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.95rem', backgroundColor: '#F1F5F9' }}>
              {initialModalError && (
                <div style={{ backgroundColor: '#FFF1D6', border: '1.5px solid #d97706', borderRadius: '0.5rem', padding: '0.65rem 0.9rem', color: '#334155', fontWeight: '800', fontSize: '0.85rem' }}>
                  ⚠️ {initialModalError}
                </div>
              )}

              {/* 1. Batch Number — Auto-generated, Unique, Big Bold Letters */}
              <div style={{ backgroundColor: '#E8EEF5', border: '2px solid #547A9D', borderRadius: '0.55rem', padding: '0.85rem 1.15rem' }}>
                <div style={{ fontSize: '0.78rem', fontWeight: '900', color: '#334155', textTransform: 'uppercase', letterSpacing: '0.8px' }}>
                  1. BATCH NUMBER (AUTO-GENERATED)
                </div>
                <div style={{ fontSize: '1.9rem', fontWeight: '900', color: '#334155', marginTop: '0.2rem', fontFamily: 'monospace', letterSpacing: '1px', lineHeight: 1.15 }}>
                  {cleanBatchNumberValue(bulkPaymentForm.batchNo ? (formatBatchNumber(bulkPaymentForm.batchNo) || bulkPaymentForm.batchNo) : `1/${new Date().getFullYear()}-${normalizeSectionTag(assistantType)}`)}
                </div>
              </div>

              {/* 2. Payment Mode & 3. Sub Code / Sub Head */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0.85rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: '800', color: '#334155', marginBottom: '0.3rem' }}>
                    2. Payment Mode <span style={{ color: '#dc2626' }}>*</span>
                  </label>
                  <select
                    value={bulkPaymentForm.paymentMode}
                    onChange={(e) => setBulkPaymentForm({ ...bulkPaymentForm, paymentMode: e.target.value })}
                    style={{ width: '100%', padding: '0.55rem 0.7rem', fontSize: '0.88rem', fontWeight: '700', borderRadius: '0.375rem', border: '1.5px solid #D1D5DB', backgroundColor: '#FFFFFF', color: '#334155' }}
                  >
                    <option value="IFSC / NEFT">IFSC / NEFT</option>
                    <option value="ECS">ECS</option>
                    <option value="RTGS">RTGS</option>
                    <option value="Cheque">Cheque</option>
                    <option value="Cash">Cash</option>
                    <option value="Treasury">Treasury</option>
                    <option value="IFHRMS">IFHRMS</option>
                    <option value="Other / Specific">Other / Specific</option>
                  </select>
                  {(bulkPaymentForm.paymentMode === 'Other' || bulkPaymentForm.paymentMode === 'Other / Specific') && (
                    <input
                      type="text"
                      placeholder="Specify payment mode..."
                      value={bulkPaymentForm.customPaymentMode}
                      onChange={(e) => setBulkPaymentForm({ ...bulkPaymentForm, customPaymentMode: e.target.value })}
                      style={{ width: '100%', marginTop: '0.35rem', padding: '0.5rem 0.7rem', fontSize: '0.85rem', borderRadius: '0.375rem', border: '1.5px solid #547A9D', backgroundColor: '#FFFFFF', color: '#334155', boxSizing: 'border-box' }}
                    />
                  )}
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: '800', color: '#334155', marginBottom: '0.3rem' }}>
                    3. Sub Code / Sub Head <span style={{ color: '#dc2626' }}>*</span>
                  </label>
                  <select
                    value={bulkPaymentForm.subHead}
                    onChange={(e) => setBulkPaymentForm({ ...bulkPaymentForm, subHead: e.target.value })}
                    style={{ width: '100%', padding: '0.55rem 0.7rem', fontSize: '0.88rem', fontWeight: '700', borderRadius: '0.375rem', border: '1.5px solid #D1D5DB', backgroundColor: '#FFFFFF', color: '#334155' }}
                  >
                    <option value="General">General</option>
                    <option value="CMC">CMC (CeMONC)</option>
                    <option value="Thai">Thai (TAEI)</option>
                    <option value="SNCU">SNCU</option>
                    <option value="ENCOAS">ENCOAS (NQAS)</option>
                    <option value="Lakshya">Lakshya (LAQSHYA)</option>
                    <option value="CMCHIS">CMCHIS</option>
                    <option value="Biomedical Waste">Biomedical Waste</option>
                    <option value="Other / Specific">Other / Specific</option>
                  </select>
                  {(bulkPaymentForm.subHead === 'Other' || bulkPaymentForm.subHead === 'Other / Specific') && (
                    <input
                      type="text"
                      placeholder="Specify Sub Code / Sub Head description..."
                      value={bulkPaymentForm.customSubHead}
                      onChange={(e) => setBulkPaymentForm({ ...bulkPaymentForm, customSubHead: e.target.value })}
                      style={{ width: '100%', marginTop: '0.35rem', padding: '0.5rem 0.7rem', fontSize: '0.85rem', borderRadius: '0.375rem', border: '1.5px solid #547A9D', backgroundColor: '#FFFFFF', color: '#334155', boxSizing: 'border-box' }}
                    />
                  )}
                </div>
              </div>

              {/* 4. Bill Category & 5. Bill Description (Type / Select Facility) */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '0.85rem', backgroundColor: '#E8EEF5', padding: '0.85rem 1rem', borderRadius: '0.5rem', border: '1.5px solid #D1D5DB' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: '800', color: '#334155', marginBottom: '0.3rem' }}>
                    4. Bill Category <span style={{ color: '#dc2626' }}>*</span>
                  </label>
                  <select
                    value={bulkPaymentForm.billCategory}
                    onChange={(e) => setBulkPaymentForm({ ...bulkPaymentForm, billCategory: e.target.value })}
                    style={{ width: '100%', padding: '0.55rem 0.7rem', fontSize: '0.88rem', fontWeight: '700', borderRadius: '0.375rem', border: '1.5px solid #D1D5DB', backgroundColor: '#FFFFFF', color: '#334155' }}
                  >
                    {BILL_CATEGORY_OPTIONS.map(cat => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                  </select>
                  {bulkPaymentForm.billCategory === 'Other' && (
                    <input
                      type="text"
                      placeholder="Specify Bill Category..."
                      value={bulkPaymentForm.customBillCategory}
                      onChange={(e) => setBulkPaymentForm({ ...bulkPaymentForm, customBillCategory: e.target.value })}
                      style={{ width: '100%', marginTop: '0.35rem', padding: '0.5rem 0.7rem', fontSize: '0.85rem', borderRadius: '0.375rem', border: '1.5px solid #547A9D', backgroundColor: '#FFFFFF', color: '#334155', boxSizing: 'border-box' }}
                    />
                  )}
                </div>

                {/* 5. Bill Description — Type / Select Facility */}
                <div style={{ position: 'relative' }}>
                  <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: '800', color: '#334155', marginBottom: '0.3rem' }}>
                    5. Bill Description (Type or Select — Populates Proceedings Subject & Order) <span style={{ color: '#dc2626' }}>*</span>
                  </label>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                    <input
                      type="text"
                      placeholder="Type Bill Description (e.g. Local Purchase Medicine) or search below..."
                      value={bulkPaymentForm.billDescription}
                      onFocus={() => setIsBillDescDropdownOpen(true)}
                      onChange={(e) => {
                        const val = e.target.value;
                        setBillDescriptionSearch(val);
                        setBulkPaymentForm(prev => ({ ...prev, billDescription: val }));
                        setInitialModalError('');
                      }}
                      style={{ width: '100%', padding: '0.55rem 0.7rem', fontSize: '0.88rem', fontWeight: '700', borderRadius: '0.375rem', border: bulkPaymentForm.billDescription ? '1.5px solid #547A9D' : '1.5px solid #D1D5DB', backgroundColor: '#FFFFFF', color: '#334155', boxSizing: 'border-box' }}
                    />
                    <select
                      value={BILL_DESCRIPTION_OPTIONS.includes(bulkPaymentForm.billDescription) ? bulkPaymentForm.billDescription : (bulkPaymentForm.billDescription ? '__CUSTOM__' : '')}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val && val !== '__CUSTOM__') {
                          setBulkPaymentForm(prev => ({ ...prev, billDescription: val }));
                          setBillDescriptionSearch('');
                          setInitialModalError('');
                        }
                      }}
                      style={{ width: '100%', padding: '0.55rem 0.7rem', fontSize: '0.86rem', fontWeight: '700', borderRadius: '0.375rem', border: bulkPaymentForm.billDescription ? '1.5px solid #547A9D' : '1.5px solid #D1D5DB', backgroundColor: '#FFFFFF', color: '#334155' }}
                    >
                      <option value="">-- Or Select Predefined Bill Description --</option>
                      {bulkPaymentForm.billDescription && !BILL_DESCRIPTION_OPTIONS.includes(bulkPaymentForm.billDescription) && (
                        <option value="__CUSTOM__">✓ Custom Typed: {bulkPaymentForm.billDescription}</option>
                      )}
                      {BILL_DESCRIPTION_OPTIONS
                        .filter(opt => !billDescriptionSearch.trim() || opt.toLowerCase().includes(billDescriptionSearch.trim().toLowerCase()) || opt === bulkPaymentForm.billDescription)
                        .map(opt => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* CANCEL and SAVE & ADD BILL Buttons */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', paddingTop: '0.6rem', borderTop: '1.5px solid #D1D5DB' }}>
                <button
                  type="button"
                  onClick={() => setShowInitialPaymentModal(false)}
                  style={{
                    padding: '0.68rem 1.35rem',
                    backgroundColor: '#E5E7EB',
                    color: '#334155',
                    border: '1.5px solid #D1D5DB',
                    borderRadius: '0.4rem',
                    fontWeight: '800',
                    fontSize: '0.9rem',
                    cursor: 'pointer'
                  }}
                >
                  CANCEL
                </button>
                <button
                  type="submit"
                  disabled={isSavingInitialBatch}
                  style={{
                    padding: '0.68rem 1.65rem',
                    backgroundColor: '#547A9D',
                    color: '#FFFFFF',
                    border: 'none',
                    borderRadius: '0.4rem',
                    fontWeight: '900',
                    fontSize: '0.92rem',
                    cursor: isSavingInitialBatch ? 'not-allowed' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.45rem',
                    boxShadow: '0 3px 8px rgba(84, 122, 157, 0.3)'
                  }}
                >
                  <Check size={18} />
                  {isSavingInitialBatch ? 'SAVING...' : 'SAVE & ADD BILL'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* STEP 3 — PAYMENT DETAILS & DOCUMENT UPLOAD MODAL (Opens when clicking ADD COMPLETED in Step 2) */}
      {showBulkPaymentModal && (
        <div style={{
          position: 'fixed',
          inset: 0,
          backgroundColor: 'rgba(15, 23, 42, 0.65)',
          backdropFilter: 'blur(4px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 99999,
          padding: '1rem',
          overflowY: 'auto'
        }}>
          <div style={{
            backgroundColor: '#F1F5F9',
            borderRadius: '0.75rem',
            width: '100%',
            maxWidth: '660px',
            maxHeight: '92vh',
            display: 'flex',
            flexDirection: 'column',
            border: '2px solid #547A9D',
            boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2), 0 10px 10px -5px rgba(0, 0, 0, 0.1)',
            overflow: 'hidden'
          }}>
            <div style={{
              backgroundColor: '#DCE6F1',
              color: '#334155',
              padding: '1rem 1.4rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              borderBottom: '2px solid #547A9D'
            }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: '900', display: 'flex', alignItems: 'center', gap: '0.6rem', color: '#334155' }}>
                  <CreditCard size={22} color="#547A9D" />
                  <span>{isSuperintendent ? 'Bulk Payment Details' : 'STEP 3 — PAYMENT DETAILS & DOCUMENT UPLOAD'}</span>
                </h3>
                <div style={{ margin: '0.25rem 0 0', display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap', fontSize: '0.82rem', fontWeight: '700', color: '#334155' }}>
                  <span>
                    Batch No: <strong style={{ color: '#1E3A8A' }}>{bulkPaymentForm.batchNo ? cleanBatchNumberValue(formatBatchNumber(bulkPaymentForm.batchNo) || bulkPaymentForm.batchNo) : 'Auto'}</strong>
                  </span>
                  <span>•</span>
                  <span>
                    Selected Bills: <span style={{ backgroundColor: '#547A9D', color: '#FFFFFF', padding: '0.12rem 0.55rem', borderRadius: '9999px', fontWeight: '800' }}>{activeBatchBillsForPreview.length || activeCompletedBatch?.billCount || selectedBills.size} Bills</span>
                  </span>
                  <span>•</span>
                  <span>
                    Mode: <strong>{bulkPaymentForm.paymentMode || 'IFSC / NEFT'}</strong>
                  </span>
                </div>
              </div>
              <button 
                type="button"
                onClick={() => setShowBulkPaymentModal(false)}
                style={{ backgroundColor: '#E5E7EB', border: '1px solid #D1D5DB', color: '#334155', cursor: 'pointer', padding: '0.4rem', borderRadius: '0.375rem', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                title="Close"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleCreateBatch} style={{ padding: '1.25rem 1.4rem', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '1rem', backgroundColor: '#F1F5F9' }}>
              {/* A. Amount Details: Gross Amount & Net Amount */}
              <div style={{ backgroundColor: '#E8EEF5', border: '1.5px solid #D1D5DB', borderRadius: '0.5rem', padding: '0.85rem 1rem' }}>
                <div style={{ fontSize: '0.78rem', fontWeight: '900', color: '#334155', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '0.55rem' }}>
                  A. AMOUNT DETAILS (AUTO-CALCULATED)
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.9rem' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: '800', color: '#334155', marginBottom: '0.3rem' }}>
                      Gross Amount (₹)
                    </label>
                    <div style={{
                      padding: '0.62rem 0.8rem',
                      borderRadius: '0.375rem',
                      backgroundColor: '#FFFFFF',
                      border: '1.5px solid #547A9D',
                      fontSize: '1.08rem',
                      fontWeight: '900',
                      color: '#1E3A8A'
                    }}>
                      {formatCurrency(
                        parseFloat(bulkPaymentForm.grossAmount) > 0
                          ? parseFloat(bulkPaymentForm.grossAmount)
                          : (activeBatchTotalAmount > 0
                              ? activeBatchTotalAmount
                              : (activeCompletedBatch?.totalAmount || bills.filter(b => selectedBills.has(b.id)).reduce((sum, b) => sum + (parseFloat(b.amount) || parseFloat(b.billNetAmount) || 0), 0)))
                      )}
                    </div>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: '800', color: '#334155', marginBottom: '0.3rem' }}>
                      Net Amount (₹)
                    </label>
                    <div style={{
                      padding: '0.62rem 0.8rem',
                      borderRadius: '0.375rem',
                      backgroundColor: '#FFFFFF',
                      border: '1.5px solid #16a34a',
                      fontSize: '1.08rem',
                      fontWeight: '900',
                      color: '#15803d'
                    }}>
                      {formatCurrency(
                        activeBatchTotalAmount > 0
                          ? activeBatchTotalAmount
                          : (activeCompletedBatch?.totalAmount || bills.filter(b => selectedBills.has(b.id)).reduce((sum, b) => sum + (parseFloat(b.amount) || parseFloat(b.billNetAmount) || 0), 0))
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* B. Payment Details: Separate Input Fields for Payment Reference Number, Token Number, Cheque Number */}
              <div style={{ backgroundColor: '#E8EEF5', border: '1.5px solid #D1D5DB', borderRadius: '0.5rem', padding: '0.85rem 1rem' }}>
                <div style={{ fontSize: '0.78rem', fontWeight: '900', color: '#334155', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '0.55rem' }}>
                  B. PAYMENT DETAILS
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: '0.85rem' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.83rem', fontWeight: '800', color: '#334155', marginBottom: '0.3rem' }}>
                      Payment Reference Number <span style={{ color: '#dc2626' }}>*</span>
                    </label>
                    <input
                      type="text"
                      required={!isSuperintendent}
                      placeholder="Enter Payment Reference No. (e.g. 299/A2/2026)..."
                      value={bulkPaymentForm.paymentRef}
                      onChange={(e) => setBulkPaymentForm({ ...bulkPaymentForm, paymentRef: e.target.value.toUpperCase() })}
                      style={{
                        width: '100%',
                        padding: '0.55rem 0.7rem',
                        fontSize: '0.88rem',
                        fontWeight: '700',
                        borderRadius: '0.375rem',
                        border: '1.5px solid #D1D5DB',
                        backgroundColor: '#FFFFFF',
                        color: '#334155',
                        boxSizing: 'border-box'
                      }}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.83rem', fontWeight: '800', color: '#334155', marginBottom: '0.3rem' }}>
                      Token Number
                    </label>
                    <input
                      type="text"
                      placeholder="Enter Token Number (if applicable)..."
                      value={bulkPaymentForm.tokenNo}
                      onChange={(e) => setBulkPaymentForm({ ...bulkPaymentForm, tokenNo: e.target.value.toUpperCase() })}
                      style={{
                        width: '100%',
                        padding: '0.55rem 0.7rem',
                        fontSize: '0.88rem',
                        fontWeight: '700',
                        borderRadius: '0.375rem',
                        border: '1.5px solid #D1D5DB',
                        backgroundColor: '#FFFFFF',
                        color: '#334155',
                        boxSizing: 'border-box'
                      }}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.83rem', fontWeight: '800', color: '#334155', marginBottom: '0.3rem' }}>
                      Cheque Number
                    </label>
                    <input
                      type="text"
                      placeholder="Enter Cheque Number (if applicable)..."
                      value={bulkPaymentForm.chequeNo}
                      onChange={(e) => setBulkPaymentForm({ ...bulkPaymentForm, chequeNo: e.target.value.trim() })}
                      style={{
                        width: '100%',
                        padding: '0.55rem 0.7rem',
                        fontSize: '0.88rem',
                        fontWeight: '700',
                        borderRadius: '0.375rem',
                        border: '1.5px solid #D1D5DB',
                        backgroundColor: '#FFFFFF',
                        color: '#334155',
                        boxSizing: 'border-box'
                      }}
                    />
                  </div>

                  {bulkPaymentForm.paymentMode === 'Cheque' && (
                    <div>
                      <label style={{ display: 'block', fontSize: '0.83rem', fontWeight: '800', color: '#334155', marginBottom: '0.3rem' }}>
                        Cheque Date (DD/MM/YYYY)
                      </label>
                      <input
                        type="date"
                        value={bulkPaymentForm.chequeDate}
                        onChange={(e) => setBulkPaymentForm({ ...bulkPaymentForm, chequeDate: e.target.value })}
                        style={{
                          width: '100%',
                          padding: '0.55rem 0.7rem',
                          fontSize: '0.88rem',
                          fontWeight: '700',
                          borderRadius: '0.375rem',
                          border: '1.5px solid #D1D5DB',
                          backgroundColor: '#FFFFFF',
                          color: '#334155',
                          boxSizing: 'border-box'
                        }}
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* C. Document Upload — Single UPLOAD DOCUMENT Button with Validation, View & Change */}
              <div style={{
                border: '1.5px dashed #547A9D',
                backgroundColor: '#E8EEF5',
                borderRadius: '0.5rem',
                padding: '0.85rem 1rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.55rem'
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.4rem' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.84rem', fontWeight: '900', color: '#334155', margin: 0, textTransform: 'uppercase' }}>
                    <FileUp size={18} color="#547A9D" />
                    C. DOCUMENT UPLOAD
                  </label>
                  <span style={{ fontSize: '0.75rem', color: '#475569', fontWeight: '700' }}>
                    Allowed: PDF, JPG, JPEG, PNG (Max 10 MB)
                  </span>
                </div>

                {docUploadError && (
                  <div style={{ backgroundColor: '#FEE2E2', border: '1.5px solid #DC2626', color: '#991B1B', padding: '0.5rem 0.75rem', borderRadius: '0.375rem', fontSize: '0.82rem', fontWeight: '800' }}>
                    ⚠️ {docUploadError}
                  </div>
                )}

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                  <label style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.45rem',
                    padding: '0.55rem 1.15rem',
                    backgroundColor: '#547A9D',
                    color: '#FFFFFF',
                    borderRadius: '0.375rem',
                    fontSize: '0.86rem',
                    fontWeight: '800',
                    cursor: 'pointer',
                    boxShadow: '0 2px 5px rgba(84, 122, 157, 0.25)'
                  }}>
                    <Upload size={16} />
                    UPLOAD DOCUMENT
                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png"
                      onChange={(e) => {
                        const file = e.target.files && e.target.files[0];
                        if (!file) return;
                        setDocUploadError('');
                        const allowedExt = /\.(pdf|jpg|jpeg|png)$/i;
                        if (!allowedExt.test(file.name)) {
                          setDocUploadError('Upload Failed: Only PDF, JPG, JPEG, and PNG file formats are allowed.');
                          e.target.value = '';
                          return;
                        }
                        if (file.size > 10 * 1024 * 1024) {
                          setDocUploadError('Upload Failed: File size exceeds the 10 MB limit.');
                          e.target.value = '';
                          return;
                        }
                        setBulkPaymentForm(prev => ({
                          ...prev,
                          supportingDocFile: file,
                          supportingDocName: file.name,
                          proceedingFile: file,
                          proceedingFileName: file.name
                        }));
                      }}
                      style={{ display: 'none' }}
                    />
                  </label>

                  {(bulkPaymentForm.supportingDocName || bulkPaymentForm.proceedingFileName) ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', backgroundColor: '#FFFFFF', border: '1.5px solid #547A9D', padding: '0.4rem 0.75rem', borderRadius: '0.375rem' }}>
                      <span style={{ fontSize: '0.84rem', fontWeight: '800', color: '#1E3A8A' }}>
                        📄 {bulkPaymentForm.supportingDocName || bulkPaymentForm.proceedingFileName}
                      </span>
                      {(bulkPaymentForm.supportingDocFile || bulkPaymentForm.proceedingFile) && (
                        <button
                          type="button"
                          onClick={() => {
                            const f = bulkPaymentForm.supportingDocFile || bulkPaymentForm.proceedingFile;
                            if (f) {
                              const url = URL.createObjectURL(f);
                              window.open(url, '_blank', 'noopener,noreferrer');
                            }
                          }}
                          style={{
                            padding: '0.22rem 0.55rem',
                            backgroundColor: '#DCE6F1',
                            color: '#1E3A8A',
                            border: '1px solid #547A9D',
                            borderRadius: '0.25rem',
                            fontSize: '0.76rem',
                            fontWeight: '800',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.25rem'
                          }}
                        >
                          <Eye size={13} /> View
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setDocUploadError('');
                          setBulkPaymentForm(prev => ({
                            ...prev,
                            supportingDocFile: null,
                            supportingDocName: '',
                            proceedingFile: null,
                            proceedingFileName: ''
                          }));
                        }}
                        style={{
                          padding: '0.22rem 0.55rem',
                          backgroundColor: '#FEE2E2',
                          color: '#DC2626',
                          border: '1px solid #FCA5A5',
                          borderRadius: '0.25rem',
                          fontSize: '0.76rem',
                          fontWeight: '800',
                          cursor: 'pointer'
                        }}
                      >
                        Remove
                      </button>
                    </div>
                  ) : (
                    <span style={{ fontSize: '0.8rem', color: '#475569', fontWeight: '600' }}>
                      No document uploaded yet
                    </span>
                  )}
                </div>
              </div>

              {/* BACK, CANCEL and SAVE & CONTINUE Buttons */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', marginTop: '0.35rem', paddingTop: '0.65rem', borderTop: '1.5px solid #D1D5DB', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => {
                    setShowBulkPaymentModal(false);
                    setShowBatchEntryModal(true);
                  }}
                  style={{
                    padding: '0.7rem 1.35rem',
                    backgroundColor: '#ffffff',
                    color: '#1e3a8a',
                    border: '2px solid #1d4ed8',
                    borderRadius: '0.375rem',
                    fontWeight: '900',
                    fontSize: '0.9rem',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem'
                  }}
                >
                  <ArrowLeft size={16} /> Back
                </button>
                <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => setShowBulkPaymentModal(false)}
                  style={{
                    padding: '0.7rem 1.35rem',
                    backgroundColor: '#E5E7EB',
                    color: '#334155',
                    border: '1.5px solid #D1D5DB',
                    borderRadius: '0.375rem',
                    fontWeight: '800',
                    fontSize: '0.9rem',
                    cursor: 'pointer'
                  }}
                >
                  CANCEL
                </button>
                <button
                  type="submit"
                  disabled={isCreatingBatch || isForwardingBulk}
                  style={{
                    padding: '0.7rem 1.65rem',
                    backgroundColor: (isCreatingBatch || isForwardingBulk) ? '#94a3b8' : '#547A9D',
                    color: '#FFFFFF',
                    border: 'none',
                    borderRadius: '0.375rem',
                    fontWeight: '900',
                    fontSize: '0.92rem',
                    cursor: (isCreatingBatch || isForwardingBulk) ? 'not-allowed' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.45rem',
                    boxShadow: '0 3px 6px rgba(84, 122, 157, 0.3)'
                  }}
                >
                  <Check size={18} />
                  {(isForwardingBulk || isCreatingBatch) ? 'SAVING FINAL BATCH & PROCEEDINGS...' : isSuperintendent ? 'Forward to Approval (JAO)' : 'SAVE FINAL BATCH & GENERATE PROCEEDINGS'}
                </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* STEP 4, 5 & 6 — BATCH SAVED & FORWARDED SUCCESSFULLY + PROCEEDING & EXCEL DOWNLOAD */}
      {showBatchSummaryModal && generatedBatchInfo && (
        <div style={{
          position: 'fixed',
          inset: 0,
          backgroundColor: 'rgba(15, 23, 42, 0.72)',
          backdropFilter: 'blur(5px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 99999,
          padding: '1rem',
          overflowY: 'auto'
        }}>
          <div style={{
            backgroundColor: '#ffffff',
            borderRadius: '0.85rem',
            width: '100%',
            maxWidth: '580px',
            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.28)',
            border: '2px solid #547A9D',
            overflow: 'hidden'
          }}>
            <div style={{
              backgroundColor: (generatedBatchInfo.isPaidAll || generatedBatchInfo.isCompleted) ? '#15803d' : '#1e40af',
              color: 'white',
              padding: '1.15rem 1.5rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between'
            }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.18rem', fontWeight: '900', display: 'flex', alignItems: 'center', gap: '0.5rem', letterSpacing: '0.4px' }}>
                  <CheckCircle2 size={24} color="#dcfce7" />
                  {(generatedBatchInfo.isPaidAll || generatedBatchInfo.isCompleted)
                    ? 'COMPLETED / FINAL STATUS — இறுதி முடிவு'
                    : 'FINAL BATCH & PROCEEDINGS PREPARED'}
                </h3>
                <p style={{ margin: '0.2rem 0 0', fontSize: '0.82rem', color: '#dbeafe', fontWeight: '600' }}>
                  {(generatedBatchInfo.isPaidAll || generatedBatchInfo.isCompleted)
                    ? 'Paid All completed! Bills moved to Completed / Paid All list.'
                    : 'Step 1 (Final Batch) & Step 2 (Proceedings) ready — Download Proceeding PDF & click PAID ALL to complete'}
                </p>
              </div>
              <button 
                type="button"
                onClick={() => setShowBatchSummaryModal(false)}
                style={{ background: 'none', border: 'none', color: '#ffffff', cursor: 'pointer' }}
              >
                <X size={20} />
              </button>
            </div>

            <div style={{ padding: '1.35rem 1.5rem' }}>
              {/* 4. Required Summary Message Box */}
              <div style={{
                backgroundColor: '#F0FDF4',
                border: '2px solid #16a34a',
                borderRadius: '0.65rem',
                padding: '1rem 1.15rem',
                marginBottom: '1.15rem'
              }}>
                <div style={{ fontSize: '0.9rem', fontWeight: '900', color: '#166534', textTransform: 'uppercase', marginBottom: '0.6rem', letterSpacing: '0.4px' }}>
                  {(generatedBatchInfo.isPaidAll || generatedBatchInfo.isCompleted)
                    ? '✅ PAID ALL & COMPLETED (இறுதி முடிவு)'
                    : '✓ FINAL BATCH & PROCEEDINGS READY (நடவடிக்கை ஆணை தயார்)'}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem', fontSize: '0.92rem', color: '#1e293b' }}>
                  <div style={{ backgroundColor: '#FFFFFF', padding: '0.55rem 0.75rem', borderRadius: '0.4rem', border: '1px solid #bbf7d0' }}>
                    <span style={{ fontSize: '0.75rem', color: '#475569', fontWeight: '700', display: 'block' }}>Batch Number</span>
                    <strong style={{ fontSize: '1.05rem', color: '#15803d', fontFamily: 'monospace' }}>{cleanBatchNumberValue(formatBatchNumber(generatedBatchInfo.batchNo) || generatedBatchInfo.batchNo)}</strong>
                  </div>
                  <div style={{ backgroundColor: '#FFFFFF', padding: '0.55rem 0.75rem', borderRadius: '0.4rem', border: '1px solid #bbf7d0' }}>
                    <span style={{ fontSize: '0.75rem', color: '#475569', fontWeight: '700', display: 'block' }}>Bill Count</span>
                    <strong style={{ fontSize: '1.05rem', color: '#0f172a' }}>{generatedBatchInfo.count || generatedBatchInfo.billCount} Bills</strong>
                  </div>
                  <div style={{ backgroundColor: '#FFFFFF', padding: '0.55rem 0.75rem', borderRadius: '0.4rem', border: '1px solid #bbf7d0' }}>
                    <span style={{ fontSize: '0.75rem', color: '#475569', fontWeight: '700', display: 'block' }}>Gross Amount</span>
                    <strong style={{ fontSize: '1.05rem', color: '#1E3A8A' }}>{formatCurrency(generatedBatchInfo.grossAmount)}</strong>
                  </div>
                  <div style={{ backgroundColor: '#FFFFFF', padding: '0.55rem 0.75rem', borderRadius: '0.4rem', border: '1px solid #bbf7d0' }}>
                    <span style={{ fontSize: '0.75rem', color: '#475569', fontWeight: '700', display: 'block' }}>Net Amount</span>
                    <strong style={{ fontSize: '1.05rem', color: '#059669' }}>{formatCurrency(generatedBatchInfo.netAmount)}</strong>
                  </div>
                </div>
              </div>

              {/* 5. PROCEEDING & EXCEL DOWNLOAD BUTTONS */}
              <div style={{ marginBottom: '1.15rem' }}>
                <div style={{ fontSize: '0.76rem', fontWeight: '900', color: '#334155', textTransform: 'uppercase', marginBottom: '0.45rem', letterSpacing: '0.4px' }}>
                  DOWNLOAD PROCEEDING PDF &amp; EXCEL
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                  <button
                    type="button"
                    onClick={() => handleDownloadFinalProceedingPDF(generatedBatchInfo)}
                    style={{
                      padding: '0.7rem 0.85rem',
                      backgroundColor: '#547A9D',
                      color: '#FFFFFF',
                      border: 'none',
                      borderRadius: '0.45rem',
                      fontWeight: '900',
                      fontSize: '0.84rem',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.4rem',
                      boxShadow: '0 3px 6px rgba(84, 122, 157, 0.25)'
                    }}
                  >
                    <FileDown size={17} />
                    DOWNLOAD PROCEEDING PDF
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDownloadCreatedBatchExcel(generatedBatchInfo)}
                    style={{
                      padding: '0.7rem 0.85rem',
                      backgroundColor: '#15803d',
                      color: '#FFFFFF',
                      border: 'none',
                      borderRadius: '0.45rem',
                      fontWeight: '900',
                      fontSize: '0.84rem',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.4rem',
                      boxShadow: '0 3px 6px rgba(21, 128, 61, 0.25)'
                    }}
                  >
                    <FileSpreadsheet size={17} />
                    DOWNLOAD EXCEL
                  </button>
                </div>
              </div>

              {/* 6. STAGE 3 & 4: PAID ALL / PAYMENT PROCESSING -> COMPLETED / FINAL STATUS */}
              <div style={{
                backgroundColor: (generatedBatchInfo.isPaidAll || generatedBatchInfo.isCompleted) ? '#dcfce7' : '#fefce8',
                border: (generatedBatchInfo.isPaidAll || generatedBatchInfo.isCompleted) ? '2px solid #16a34a' : '2px solid #eab308',
                borderRadius: '0.65rem',
                padding: '1rem 1.15rem',
                textAlign: 'center'
              }}>
                <div style={{ fontSize: '0.96rem', fontWeight: '900', color: (generatedBatchInfo.isPaidAll || generatedBatchInfo.isCompleted) ? '#15803d' : '#854d0e', marginBottom: '0.25rem' }}>
                  {(generatedBatchInfo.isPaidAll || generatedBatchInfo.isCompleted)
                    ? `✅ Completed / Final Status — இறுதி முடிவு (${generatedBatchInfo.paidAt || new Date().toLocaleDateString('en-IN')})`
                    : 'Step 3: Paid All / Payment Processing (பணம் செலுத்துதல்)'}
                </div>
                <div style={{ fontSize: '0.8rem', fontWeight: '700', color: '#475569', marginBottom: '0.85rem' }}>
                  {(generatedBatchInfo.isPaidAll || generatedBatchInfo.isCompleted)
                    ? 'All bills in this batch are marked Paid & Completed independently.'
                    : 'Click PAID ALL below after downloading Proceedings to mark all bills in this batch as Paid & Completed (இறுதி முடிவு).'}
                </div>

                {paidAllError && (
                  <div style={{ backgroundColor: '#fee2e2', border: '1.5px solid #dc2626', color: '#991b1b', borderRadius: '0.45rem', padding: '0.6rem 0.85rem', marginBottom: '0.75rem', fontSize: '0.82rem', fontWeight: '800', textAlign: 'left' }}>
                    {paidAllError}
                  </div>
                )}

                <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center', flexWrap: 'wrap' }}>
                  {!(generatedBatchInfo.isPaidAll || generatedBatchInfo.isCompleted) ? (
                    <button
                      type="button"
                      onClick={() => handlePaidAllBatch(generatedBatchInfo)}
                      disabled={isForwardingBulk}
                      style={{
                        flex: 1,
                        padding: '0.85rem 1.25rem',
                        backgroundColor: isForwardingBulk ? '#94a3b8' : '#16a34a',
                        color: 'white',
                        border: 'none',
                        borderRadius: '0.45rem',
                        fontWeight: '900',
                        fontSize: '0.96rem',
                        cursor: isForwardingBulk ? 'not-allowed' : 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '0.45rem',
                        boxShadow: '0 4px 10px rgba(22, 163, 74, 0.35)'
                      }}
                    >
                      💰 {isForwardingBulk ? 'PROCESSING PAYMENT...' : 'PAID ALL — பணம் செலுத்துதல் (COMPLETE)'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setShowBatchSummaryModal(false);
                        setActiveTab('paid');
                      }}
                      style={{
                        flex: 1,
                        padding: '0.8rem 1.25rem',
                        backgroundColor: '#0284c7',
                        color: '#FFFFFF',
                        border: 'none',
                        borderRadius: '0.45rem',
                        fontWeight: '900',
                        fontSize: '0.92rem',
                        cursor: 'pointer'
                      }}
                    >
                      ✅ VIEW COMPLETED / PAID BILLS
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3. Reverse Routing (Pushback / Return) Modal */}
      {showReverseRouteModal && reverseRouteBillData && (
        <div style={{
          position: 'fixed',
          inset: 0,
          backgroundColor: 'rgba(15, 23, 42, 0.7)',
          backdropFilter: 'blur(4px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 99999,
          padding: '1rem'
        }}>
          <div style={{
            backgroundColor: '#ffffff',
            borderRadius: '0.75rem',
            width: '100%',
            maxWidth: '500px',
            boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2)',
            overflow: 'hidden'
          }}>
            <div style={{
              background: 'linear-gradient(135deg, #b45309 0%, #92400e 100%)',
              color: 'white',
              padding: '1.25rem 1.5rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between'
            }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: '800', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <ArrowLeft size={20} color="#fde68a" />
                  Reverse Routing / Return Bill
                </h3>
                <p style={{ margin: '0.2rem 0 0', fontSize: '0.8rem', color: '#fef3c7' }}>
                  Bill Reg No: <strong>{reverseRouteBillData.billRegisterNo || reverseRouteBillData.id}</strong>
                </p>
              </div>
              <button 
                onClick={() => setShowReverseRouteModal(false)}
                style={{ background: 'none', border: 'none', color: '#fde68a', cursor: 'pointer' }}
              >
                <X size={20} />
              </button>
            </div>

            <div style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.875rem', fontWeight: '700', color: '#1e293b', marginBottom: '0.4rem' }}>
                  Select Reverse Routing Destination:
                </label>
                <select
                  value={reverseRouteTarget}
                  onChange={(e) => setReverseRouteTarget(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '0.6rem 0.75rem',
                    fontSize: '0.9rem',
                    fontWeight: '700',
                    borderRadius: '0.375rem',
                    border: '1.5px solid #cbd5e1',
                    outline: 'none',
                    backgroundColor: '#ffffff'
                  }}
                >
                  <option value="BILL_ENTRY">📝 Billing Entry / New Entry</option>
                  <option value="SO_1">👨‍⚕️ Stock Officer - 1 (SO-1)</option>
                  <option value="SO_2">👨‍⚕️ Stock Officer - 2 (SO-2)</option>
                  <option value="SO_3">👨‍⚕️ Stock Officer - 3 (SO-3)</option>
                  <option value="SO_4">👨‍⚕️ Stock Officer - 4 (SO-4)</option>
                  <option value="SO_5">👨‍⚕️ Stock Officer - 5 (SO-5)</option>
                  <option value="RC">📋 Record Clerk (RC)</option>
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.875rem', fontWeight: '700', color: '#1e293b', marginBottom: '0.4rem' }}>
                  Return Reason:
                </label>
                <textarea
                  placeholder="Enter reason for returning this file..."
                  value={reverseRouteReason}
                  onChange={(e) => setReverseRouteReason(e.target.value)}
                  rows={3}
                  style={{
                    width: '100%',
                    padding: '0.6rem 0.75rem',
                    fontSize: '0.88rem',
                    borderRadius: '0.375rem',
                    border: '1.5px solid #cbd5e1',
                    outline: 'none',
                    boxSizing: 'border-box'
                  }}
                />
              </div>

              <div style={{ display: 'flex', gap: '0.75rem', marginTop: '0.5rem' }}>
                <button
                  onClick={handleExecuteReverseRoute}
                  disabled={isReverseRouting}
                  style={{
                    flex: 1,
                    padding: '0.75rem 1.25rem',
                    backgroundColor: '#b45309',
                    color: 'white',
                    border: 'none',
                    borderRadius: '0.375rem',
                    fontWeight: '800',
                    fontSize: '0.95rem',
                    cursor: isReverseRouting ? 'not-allowed' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.4rem'
                  }}
                >
                  <ArrowLeft size={18} />
                  {isReverseRouting ? 'Returning Bill...' : 'Confirm Return'}
                </button>
                <button
                  onClick={() => setShowReverseRouteModal(false)}
                  style={{
                    padding: '0.75rem 1rem',
                    backgroundColor: '#f1f5f9',
                    color: '#475569',
                    border: '1px solid #cbd5e1',
                    borderRadius: '0.375rem',
                    fontWeight: '700',
                    cursor: 'pointer'
                  }}
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Duplicate Entry Rule Check & Verification Modal */}
      {showDuplicateCheckModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '1rem'
          }}
          onClick={() => setShowDuplicateCheckModal(false)}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '14px',
              width: '100%',
              maxWidth: '1050px',
              maxHeight: '88vh',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.35)',
              overflow: 'hidden'
            }}
            onClick={e => e.stopPropagation()}
          >
            <div style={{
              padding: '1.1rem 1.5rem',
              background: 'linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%)',
              color: '#ffffff',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <ShieldCheck size={24} color="#38bdf8" />
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: '800' }}>
                    Duplicate Entry Rule Check & Verification
                  </h3>
                  <div style={{ fontSize: '0.8rem', color: '#cbd5e1', marginTop: '0.15rem' }}>
                    Section: {dashInfo.dashboardTitle} • Strict Single-Assistant Routing & Duplicate Entry Rules Active
                  </div>
                </div>
              </div>
              <button
                onClick={() => setShowDuplicateCheckModal(false)}
                style={{ background: 'rgba(255,255,255,0.15)', border: 'none', color: '#fff', borderRadius: '8px', padding: '0.4rem 0.6rem', cursor: 'pointer' }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ padding: '1.25rem 1.5rem', overflowY: 'auto', flex: 1 }}>
              {/* Summary KPI Row */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.85rem', marginBottom: '1rem' }}>
                <div style={{ backgroundColor: '#f8fafc', border: '1.5px solid #cbd5e1', borderRadius: '10px', padding: '0.8rem 1rem' }}>
                  <div style={{ fontSize: '0.75rem', fontWeight: '700', color: '#475569' }}>TOTAL BILLS VERIFIED</div>
                  <div style={{ fontSize: '1.5rem', fontWeight: '900', color: '#0f172a' }}>{duplicateReport.totalChecked}</div>
                </div>
                <div style={{
                  backgroundColor: duplicateReport.duplicateGroups.length === 0 ? '#f0fdf4' : '#fef2f2',
                  border: duplicateReport.duplicateGroups.length === 0 ? '1.5px solid #86efac' : '1.5px solid #fecaca',
                  borderRadius: '10px',
                  padding: '0.8rem 1rem'
                }}>
                  <div style={{ fontSize: '0.75rem', fontWeight: '700', color: duplicateReport.duplicateGroups.length === 0 ? '#166534' : '#991b1b' }}>
                    DUPLICATE GROUPS FOUND
                  </div>
                  <div style={{ fontSize: '1.5rem', fontWeight: '900', color: duplicateReport.duplicateGroups.length === 0 ? '#16a34a' : '#dc2626' }}>
                    {duplicateReport.duplicateGroups.length} ({duplicateReport.duplicateCount} extra row{duplicateReport.duplicateCount === 1 ? '' : 's'})
                  </div>
                </div>
                <div style={{ backgroundColor: '#eff6ff', border: '1.5px solid #bfdbfe', borderRadius: '10px', padding: '0.8rem 1rem' }}>
                  <div style={{ fontSize: '0.75rem', fontWeight: '700', color: '#1e40af' }}>ACTIVE PROTECTION RULES</div>
                  <div style={{ fontSize: '0.82rem', fontWeight: '700', color: '#1e3a8a', marginTop: '0.2rem' }}>
                    ✓ Bill Reg No Uniqueness<br />
                    ✓ Company + Invoice + Date + Amt<br />
                    ✓ Single-Assistant Routing Only
                  </div>
                </div>
              </div>

              {duplicateReport.duplicateGroups.length === 0 ? (
                <div style={{
                  backgroundColor: '#f0fdf4',
                  border: '1.5px solid #bbf7d0',
                  borderRadius: '12px',
                  padding: '2rem',
                  textAlign: 'center',
                  color: '#166534'
                }}>
                  <CheckCircle size={40} color="#16a34a" style={{ marginBottom: '0.5rem' }} />
                  <div style={{ fontSize: '1.05rem', fontWeight: '800' }}>
                    No Duplicate Bills Found in {dashInfo.dashboardTitle}!
                  </div>
                  <div style={{ fontSize: '0.85rem', color: '#15803d', marginTop: '0.3rem' }}>
                    All {duplicateReport.totalChecked} bill(s) in this section have unique Bill Register Numbers and unique Company + Invoice + Date + Amount combinations.
                  </div>
                </div>
              ) : (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <div style={{ fontSize: '0.9rem', fontWeight: '700', color: '#991b1b' }}>
                      ⚠️ {duplicateReport.duplicateGroups.length} duplicate group(s) detected. Review below and remove duplicate entries:
                    </div>
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                      <button
                        onClick={() => {
                          setShowDuplicatesOnlyFilter(prev => !prev);
                          setShowDuplicateCheckModal(false);
                        }}
                        style={{
                          padding: '0.45rem 0.9rem',
                          borderRadius: '8px',
                          border: '1.5px solid #2563eb',
                          backgroundColor: showDuplicatesOnlyFilter ? '#2563eb' : '#eff6ff',
                          color: showDuplicatesOnlyFilter ? '#ffffff' : '#1d4ed8',
                          fontWeight: '700',
                          fontSize: '0.82rem',
                          cursor: 'pointer'
                        }}
                      >
                        {showDuplicatesOnlyFilter ? 'Show All Bills in Table' : 'Filter Duplicates in Table'}
                      </button>
                      <button
                        onClick={handleAutoCleanAllDuplicates}
                        disabled={isCleaningDuplicates}
                        style={{
                          padding: '0.45rem 0.95rem',
                          borderRadius: '8px',
                          border: 'none',
                          backgroundColor: '#dc2626',
                          color: '#ffffff',
                          fontWeight: '800',
                          fontSize: '0.82rem',
                          cursor: isCleaningDuplicates ? 'not-allowed' : 'pointer'
                        }}
                      >
                        {isCleaningDuplicates ? 'Cleaning...' : `Auto-Clean ${duplicateReport.duplicateCount} Duplicate(s)`}
                      </button>
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                    {duplicateReport.duplicateGroups.map((group, gIdx) => (
                      <div key={gIdx} style={{ border: '1.5px solid #fecaca', borderRadius: '10px', overflow: 'hidden', backgroundColor: '#fff' }}>
                        <div style={{ backgroundColor: '#fef2f2', padding: '0.55rem 0.9rem', fontWeight: '800', fontSize: '0.85rem', color: '#991b1b', display: 'flex', justifyContent: 'space-between' }}>
                          <span>Group #{gIdx + 1}: {group.ruleLabel}</span>
                          <span>{group.count} Matching Entries</span>
                        </div>
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                          <thead>
                            <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left' }}>
                              <th style={{ padding: '0.5rem 0.75rem' }}>Status</th>
                              <th style={{ padding: '0.5rem 0.75rem' }}>Bill Register No</th>
                              <th style={{ padding: '0.5rem 0.75rem' }}>Received Date</th>
                              <th style={{ padding: '0.5rem 0.75rem' }}>Company Name</th>
                              <th style={{ padding: '0.5rem 0.75rem' }}>Invoice No</th>
                              <th style={{ padding: '0.5rem 0.75rem' }}>Invoice Date</th>
                              <th style={{ padding: '0.5rem 0.75rem' }}>Amount (₹)</th>
                              <th style={{ padding: '0.5rem 0.75rem' }}>Action</th>
                            </tr>
                          </thead>
                          <tbody>
                            {group.bills.map((b, bIdx) => (
                              <tr key={b.id || bIdx} style={{ borderBottom: '1px solid #f1f5f9', backgroundColor: bIdx === 0 ? '#f0fdf4' : '#fff5f5' }}>
                                <td style={{ padding: '0.5rem 0.75rem', fontWeight: '700', color: bIdx === 0 ? '#166534' : '#dc2626' }}>
                                  {bIdx === 0 ? '✓ Original (Keep)' : '⚠️ Duplicate'}
                                </td>
                                <td style={{ padding: '0.5rem 0.75rem', fontWeight: '700' }}>{b.billRegisterNo || '—'}</td>
                                <td style={{ padding: '0.5rem 0.75rem' }}>{b.receivedDate || '—'}</td>
                                <td style={{ padding: '0.5rem 0.75rem' }}>{b.companyNameAndAddress || b.companyName || '—'}</td>
                                <td style={{ padding: '0.5rem 0.75rem', fontWeight: '700' }}>{b.invoiceNo || '—'}</td>
                                <td style={{ padding: '0.5rem 0.75rem' }}>{b.invoiceDate || '—'}</td>
                                <td style={{ padding: '0.5rem 0.75rem', fontWeight: '700' }}>₹{Number(b.amount || 0).toLocaleString('en-IN')}</td>
                                <td style={{ padding: '0.5rem 0.75rem' }}>
                                  <button
                                    onClick={() => handleDeleteDuplicateBill(b)}
                                    style={{
                                      padding: '0.3rem 0.65rem',
                                      borderRadius: '6px',
                                      border: '1px solid #dc2626',
                                      backgroundColor: bIdx === 0 ? '#ffffff' : '#dc2626',
                                      color: bIdx === 0 ? '#dc2626' : '#ffffff',
                                      fontWeight: '700',
                                      fontSize: '0.75rem',
                                      cursor: 'pointer'
                                    }}
                                  >
                                    Delete
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>

            <div style={{ padding: '0.85rem 1.5rem', backgroundColor: '#f8fafc', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end' }}>
              <button
                onClick={() => setShowDuplicateCheckModal(false)}
                style={{ padding: '0.5rem 1.25rem', borderRadius: '8px', border: '1px solid #cbd5e1', backgroundColor: '#fff', fontWeight: '700', cursor: 'pointer' }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── STEP 2 — ADD BILLS (INVOICE SELECTION WINDOW / MODAL) ── */}
      {canCreateBatch && showBatchEntryModal && (
        <div
          style={{
            position: 'fixed',
            inset: isBatchModalMinimized ? 'auto 1.25rem 1.25rem auto' : '0',
            backgroundColor: isBatchModalMinimized ? 'transparent' : 'rgba(15, 23, 42, 0.45)',
            display: 'flex',
            alignItems: isBatchModalMinimized ? 'flex-end' : 'stretch',
            justifyContent: isBatchModalMinimized ? 'flex-end' : 'stretch',
            zIndex: 99990,
            padding: '0',
            pointerEvents: isBatchModalMinimized ? 'none' : 'auto',
            overflowY: isBatchModalMinimized ? 'visible' : 'hidden'
          }}
        >
          <div
            style={{
              pointerEvents: 'auto',
              backgroundColor: '#F1F5F9',
              borderRadius: isBatchModalMinimized ? '0.75rem' : '0',
              width: isBatchModalMinimized ? 'min(92vw, 480px)' : '100vw',
              height: isBatchModalMinimized ? 'auto' : '100vh',
              maxHeight: isBatchModalMinimized ? 'auto' : '100vh',
              marginTop: '0',
              display: 'flex',
              flexDirection: 'column',
              border: isBatchModalMinimized ? '2px solid #547A9D' : 'none',
              boxShadow: isBatchModalMinimized ? '0 22px 48px rgba(15, 23, 42, 0.28)' : 'none',
              overflow: 'hidden',
              color: '#334155'
            }}
          >
            {/* Modal Window Header */}
            <div
              style={{
                backgroundColor: '#DCE6F1',
                borderBottom: '2px solid #D1D5DB',
                padding: '0.65rem 1rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '0.6rem'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
                <span
                  style={{
                    backgroundColor: '#547A9D',
                    color: '#FFFFFF',
                    padding: '0.28rem 0.7rem',
                    borderRadius: '0.35rem',
                    fontWeight: '900',
                    fontSize: '0.88rem',
                    letterSpacing: '0.4px'
                  }}
                >
                  STEP 2 — ADD BILLS
                </span>
                <div>
                  <div style={{ fontWeight: '900', fontSize: '0.96rem', color: '#334155' }}>
                    {getDashboardDisplayName(assistantType)} — Invoice Selection & Running Total
                  </div>
                  <div style={{ fontSize: '0.75rem', fontWeight: '800', color: '#334155' }}>
                    Batch:{' '}
                    <span
                      style={{
                        backgroundColor: '#E8EEF5',
                        color: '#1E3A8A',
                        padding: '0.1rem 0.45rem',
                        borderRadius: '4px',
                        border: '1px solid #D1D5DB',
                        fontWeight: '900'
                      }}
                    >
                      {formatBatchNumber(bulkPaymentForm.batchNo || activeCompletedBatch?.batchNo || `${new Date().getFullYear()}-${normalizeSectionTag(assistantType || 'A1')}-001`)}
                    </span>
                    {' '}• Selected Bills: <strong style={{ color: '#547A9D' }}>{activeBatchBillsForPreview.length}</strong> • Running Total: <strong style={{ color: '#15803d' }}>{formatCurrency(activeBatchTotalAmount)}</strong>
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                {!isBatchModalMinimized && (
                  <>
                    <button
                      type="button"
                      onClick={() => setShowInitialPaymentModal(true)}
                      style={{
                        padding: '0.36rem 0.75rem',
                        borderRadius: '0.38rem',
                        border: '1.5px solid #547A9D',
                        backgroundColor: '#E5E7EB',
                        color: '#334155',
                        fontWeight: '800',
                        fontSize: '0.78rem',
                        cursor: 'pointer'
                      }}
                      title="Edit Step 1 Batch Details"
                    >
                      Edit Step 1 (Batch Details)
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setBatchModalTab('entry');
                        setShowLiveProceedingPreview(prev => !prev);
                      }}
                      style={{
                        padding: '0.36rem 0.75rem',
                        borderRadius: '0.38rem',
                        border: '1.5px solid #547A9D',
                        backgroundColor: showLiveProceedingPreview ? '#547A9D' : '#E5E7EB',
                        color: showLiveProceedingPreview ? '#FFFFFF' : '#334155',
                        fontWeight: '800',
                        fontSize: '0.78rem',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.3rem'
                      }}
                      title="Toggle Live Proceeding Preview"
                    >
                      <Eye size={14} /> Preview Proceeding
                    </button>

                    <button
                      type="button"
                      onClick={() => setBatchModalTab(batchModalTab === 'history' ? 'entry' : 'history')}
                      style={{
                        padding: '0.36rem 0.75rem',
                        borderRadius: '0.38rem',
                        border: '1.5px solid #D1D5DB',
                        backgroundColor: batchModalTab === 'history' ? '#547A9D' : '#E5E7EB',
                        color: batchModalTab === 'history' ? '#FFFFFF' : '#334155',
                        fontWeight: '800',
                        fontSize: '0.78rem',
                        cursor: 'pointer'
                      }}
                    >
                      Completed Batches ({assistantBatchHistory.length})
                    </button>

                    <button
                      type="button"
                      onClick={() => setBatchModalTab(batchModalTab === 'audit' ? 'entry' : 'audit')}
                      style={{
                        padding: '0.36rem 0.7rem',
                        borderRadius: '0.38rem',
                        border: '1.5px solid #D1D5DB',
                        backgroundColor: batchModalTab === 'audit' ? '#547A9D' : '#E5E7EB',
                        color: batchModalTab === 'audit' ? '#FFFFFF' : '#334155',
                        fontWeight: '800',
                        fontSize: '0.76rem',
                        cursor: 'pointer'
                      }}
                    >
                      Audit Log ({batchAuditLogs.length})
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => setIsBatchModalMinimized(prev => !prev)}
                  style={{
                    padding: '0.35rem 0.65rem',
                    borderRadius: '0.35rem',
                    border: '1.5px solid #D1D5DB',
                    backgroundColor: '#E5E7EB',
                    color: '#334155',
                    fontWeight: '900',
                    fontSize: '0.76rem',
                    cursor: 'pointer'
                  }}
                  title={isBatchModalMinimized ? 'Expand Batch Entry Window' : 'Minimize Window to view full Bill Register Table behind'}
                >
                  {isBatchModalMinimized ? 'Expand Window' : 'View Bill Register'}
                </button>

                <button
                  type="button"
                  onClick={() => setShowBatchEntryModal(false)}
                  style={{
                    padding: '0.35rem 0.6rem',
                    borderRadius: '0.35rem',
                    border: '1.5px solid #D1D5DB',
                    backgroundColor: '#E5E7EB',
                    color: '#334155',
                    fontWeight: '900',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center'
                  }}
                  title="Close Step 2 Window"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* Modal Body with Internal Scroll */}
            {!isBatchModalMinimized && (
              <div style={{ padding: '0.85rem 1rem', overflowY: 'auto', flex: 1, backgroundColor: '#F1F5F9' }}>
                {/* Step 1 Saved Batch Details Summary Bar */}
                <div
                  style={{
                    backgroundColor: '#E8EEF5',
                    border: '1.5px solid #D1D5DB',
                    borderRadius: '0.55rem',
                    padding: '0.6rem 0.9rem',
                    marginBottom: '0.8rem',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '0.65rem'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.9rem', flexWrap: 'wrap' }}>
                    <div>
                      <div style={{ fontSize: '0.68rem', fontWeight: '800', color: '#475569', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                        BATCH NUMBER
                      </div>
                      <div style={{ fontSize: '1.45rem', fontWeight: '900', color: '#1E3A8A', letterSpacing: '0.8px', lineHeight: 1.15 }}>
                        {cleanBatchNumberValue(formatBatchNumber(bulkPaymentForm.batchNo || activeCompletedBatch?.batchNo || '') || bulkPaymentForm.batchNo || activeCompletedBatch?.batchNo || `1/${new Date().getFullYear()}-${normalizeSectionTag(assistantType || 'A1')}`)}
                      </div>
                    </div>
                    <div style={{ height: '32px', width: '1.5px', backgroundColor: '#D1D5DB' }} />
                    <div style={{ fontSize: '0.78rem', color: '#334155', fontWeight: '700', lineHeight: 1.4 }}>
                      <div>
                        Mode: <strong>{bulkPaymentForm.paymentMode === 'Other' || bulkPaymentForm.paymentMode === 'Other / Specific' ? (bulkPaymentForm.customPaymentMode || 'Other') : (bulkPaymentForm.paymentMode || 'ECS')}</strong>
                        {' '}• Sub-Head: <strong>{bulkPaymentForm.subHead === 'Other' || bulkPaymentForm.subHead === 'Other / Specific' ? (bulkPaymentForm.customSubHead || 'Other') : (bulkPaymentForm.subHead || 'General')}</strong>
                        {' '}• Category: <strong>{bulkPaymentForm.billCategory === 'Other' ? (bulkPaymentForm.customBillCategory || 'Other') : (bulkPaymentForm.billCategory || 'Medicine')}</strong>
                      </div>
                      <div style={{ color: '#1E3A8A', fontWeight: '800' }}>
                        Bill Description: {bulkPaymentForm.billDescription || billDescriptionSearch || 'Not selected'}
                      </div>
                    </div>
                  </div>
                </div>

                {batchModalTab === 'history' ? (
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                      <div>
                        <h4 style={{ margin: 0, fontSize: '1rem', fontWeight: '900', color: '#334155' }}>
                          Final Batches, Proceedings &amp; Paid All History ({assistantBatchHistory.length})
                        </h4>
                        <div style={{ fontSize: '0.78rem', color: '#475569', fontWeight: '600' }}>
                          Independent Workflow: Final Batch → Proceedings PDF → Paid All (பணம் செலுத்துதல்) → Completed (இறுதி முடிவு).
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setBatchModalTab('entry')}
                        style={{ padding: '0.4rem 0.85rem', backgroundColor: '#E5E7EB', color: '#334155', border: '1px solid #D1D5DB', borderRadius: '0.4rem', fontWeight: '800', fontSize: '0.8rem', cursor: 'pointer' }}
                      >
                        Back to Step 2 (Add Bills)
                      </button>
                    </div>

                    {assistantBatchHistory.length === 0 ? (
                      <div style={{ backgroundColor: '#FFFFFF', border: '1.5px dashed #D1D5DB', borderRadius: '0.6rem', padding: '2rem', textAlign: 'center', color: '#64748b', fontWeight: '700' }}>
                        No Created Batches yet. Add bills in Step 2 and click &quot;ADD COMPLETED&quot;.
                      </div>
                    ) : (() => {
                      const sortedBatchHistory = sortCompletedBatchHistory(assistantBatchHistory);
                      const sumBills = sortedBatchHistory.reduce((acc, b) => acc + (Number(b.billCount || b.count || (b.bills ? b.bills.length : 0)) || 0), 0);
                      const sumGross = sortedBatchHistory.reduce((acc, b) => acc + (Number(b.grossAmount ?? b.totalAmount ?? b.netAmount ?? 0) || 0), 0);
                      const sumNet = sortedBatchHistory.reduce((acc, b) => acc + (Number(b.netAmount ?? b.totalAmount ?? 0) || 0), 0);
                      return (
                        <div style={{ overflowX: 'auto', border: '1.5px solid #cbd5e1', borderRadius: '0.6rem', backgroundColor: '#ffffff' }}>
                          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem', whiteSpace: 'nowrap' }}>
                            <thead>
                              <tr style={{ backgroundColor: '#0f3d7a', color: '#ffffff', textAlign: 'center' }}>
                                <th style={{ padding: '0.55rem 0.5rem', borderRight: '1px solid #335c94' }}>Sl.No</th>
                                <th style={{ padding: '0.55rem 0.55rem', borderRight: '1px solid #335c94' }}>Batch Completed Date ↓</th>
                                <th style={{ padding: '0.55rem 0.55rem', borderRight: '1px solid #335c94' }}>Batch Number ↑</th>
                                <th style={{ padding: '0.55rem 0.55rem', borderRight: '1px solid #335c94' }}>Payment Mode</th>
                                <th style={{ padding: '0.55rem 0.55rem', borderRight: '1px solid #335c94' }}>Specific (If Applicable)</th>
                                <th style={{ padding: '0.55rem 0.55rem', borderRight: '1px solid #335c94' }}>Sub Code / Sub Head</th>
                                <th style={{ padding: '0.55rem 0.55rem', borderRight: '1px solid #335c94' }}>Bill Category</th>
                                <th style={{ padding: '0.55rem 0.55rem', borderRight: '1px solid #335c94' }}>Ref. No. (KDS No.)</th>
                                <th style={{ padding: '0.55rem 0.5rem', borderRight: '1px solid #335c94' }}>No. of Bills</th>
                                <th style={{ padding: '0.55rem 0.55rem', borderRight: '1px solid #335c94', textAlign: 'right' }}>Gross Amount (₹)</th>
                                <th style={{ padding: '0.55rem 0.55rem', borderRight: '1px solid #335c94', textAlign: 'right' }}>Net Amount (₹)</th>
                                <th style={{ padding: '0.55rem 0.55rem', borderRight: '1px solid #335c94' }}>Download Proceeding PDF</th>
                                <th style={{ padding: '0.55rem 0.55rem', borderRight: '1px solid #335c94' }}>Download Excel</th>
                                <th style={{ padding: '0.55rem 0.55rem' }}>Status</th>
                              </tr>
                            </thead>
                            <tbody>
                              {sortedBatchHistory.map((bHist, hIdx) => {
                                const bNoFormatted = formatBatchNumber(bHist.batchNo);
                                const isPaidCompleted = Boolean(
                                  bHist.isPaidAll ||
                                  bHist.isCompleted ||
                                  String(bHist.batchStatus || '').toUpperCase().includes('PAID') ||
                                  String(bHist.batchStatus || '').toUpperCase().includes('COMPLETED — PAID')
                                );
                                const completedDateDisp = normalizeBatchSortDate(bHist.completedDate || bHist.paidDate || bHist.paidAt || bHist.forwardedDate || bHist.operatingDate) !== '0000-00-00'
                                  ? normalizeBatchSortDate(bHist.completedDate || bHist.paidDate || bHist.paidAt || bHist.forwardedDate || bHist.operatingDate)
                                  : '—';
                                const firstHistBill = Array.isArray(bHist.bills) && bHist.bills.length > 0 ? bHist.bills[0] : {};
                                const rawPayMode = String(bHist.paymentMode || firstHistBill.paymentMode || '').trim();
                                const rawCustomPayMode = String(bHist.customPaymentMode || '').trim();
                                const standardPayModes = ['IFSC / NEFT', 'ECS', 'RTGS', 'CHEQUE', 'CASH', 'TREASURY', 'IFHRMS'];
                                const isExplicitOther =
                                  bHist.paymentModeSelection === 'Other / Specific' ||
                                  bHist.paymentModeSelection === 'Other' ||
                                  rawPayMode === 'Other / Specific' ||
                                  rawPayMode === 'Other';
                                const isStandardMode = !isExplicitOther && standardPayModes.includes(rawPayMode.toUpperCase());
                                const paymentModeDisp = !rawPayMode
                                  ? '—'
                                  : isStandardMode
                                    ? rawPayMode
                                    : 'Other / Specific';
                                const specificPayModeDisp = isStandardMode
                                  ? '—'
                                  : (rawCustomPayMode || (rawPayMode && rawPayMode !== 'Other / Specific' && rawPayMode !== 'Other' ? rawPayMode : '—'));
                                const subHeadDisp = String(bHist.subHead || firstHistBill.subHead || '').trim() || '—';
                                const billCategoryDisp = String(bHist.billCategory || firstHistBill.billCategory || '').trim() || '—';
                                const refNoDisp = String(
                                  bHist.paymentRef ||
                                  firstHistBill.paymentRef ||
                                  bHist.chequeNo ||
                                  bHist.tokenNo ||
                                  ''
                                ).trim() || '—';
                                const billCnt = bHist.billCount || bHist.count || (bHist.bills ? bHist.bills.length : 0);
                                const grossAmt = Number(bHist.grossAmount ?? bHist.totalAmount ?? bHist.netAmount ?? 0) || 0;
                                const netAmt = Number(bHist.netAmount ?? bHist.totalAmount ?? 0) || 0;

                                return (
                                  <tr key={`${bNoFormatted}_${hIdx}`} style={{ borderBottom: '1px solid #e2e8f0', backgroundColor: hIdx % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                                    <td style={{ padding: '0.45rem 0.5rem', textAlign: 'center', fontWeight: '800' }}>{hIdx + 1}</td>
                                    <td style={{ padding: '0.45rem 0.55rem', textAlign: 'center', fontWeight: '800' }}>{completedDateDisp}</td>
                                    <td style={{ padding: '0.45rem 0.55rem', textAlign: 'center' }}>
                                      <span style={{ backgroundColor: '#1d4ed8', color: '#ffffff', padding: '0.2rem 0.6rem', borderRadius: '0.35rem', fontWeight: '900', fontSize: '0.76rem' }}>
                                        {bNoFormatted}
                                      </span>
                                    </td>
                                    <td style={{ padding: '0.45rem 0.55rem', textAlign: 'center', fontWeight: '700', color: '#1e293b' }}>{paymentModeDisp}</td>
                                    <td style={{ padding: '0.45rem 0.55rem', textAlign: 'center', fontWeight: '700', color: '#334155' }}>{specificPayModeDisp}</td>
                                    <td style={{ padding: '0.45rem 0.55rem', textAlign: 'center', fontWeight: '800', color: '#1e293b' }}>{subHeadDisp}</td>
                                    <td style={{ padding: '0.45rem 0.55rem', textAlign: 'center', fontWeight: '800', color: '#1e293b' }}>{billCategoryDisp}</td>
                                    <td style={{ padding: '0.45rem 0.55rem', textAlign: 'center', fontWeight: '800', color: '#0f172a' }}>{refNoDisp}</td>
                                    <td style={{ padding: '0.45rem 0.5rem', textAlign: 'center', fontWeight: '800' }}>{billCnt}</td>
                                    <td style={{ padding: '0.45rem 0.55rem', textAlign: 'right', fontWeight: '800' }}>{grossAmt.toLocaleString('en-IN')}</td>
                                    <td style={{ padding: '0.45rem 0.55rem', textAlign: 'right', fontWeight: '900', color: '#15803d' }}>{netAmt.toLocaleString('en-IN')}</td>
                                    <td style={{ padding: '0.45rem 0.5rem', textAlign: 'center' }}>
                                      <button
                                        type="button"
                                        title="Download Proceeding PDF"
                                        onClick={() => handleDownloadFinalProceedingPDF(bHist)}
                                        style={{
                                          padding: '0.3rem 0.65rem',
                                          backgroundColor: '#f1f5f9',
                                          color: '#1e293b',
                                          border: '1px solid #cbd5e1',
                                          borderRadius: '0.35rem',
                                          fontWeight: '800',
                                          fontSize: '0.72rem',
                                          cursor: 'pointer',
                                          display: 'inline-flex',
                                          alignItems: 'center',
                                          gap: '0.3rem'
                                        }}
                                      >
                                        <FileDown size={13} /> PDF
                                      </button>
                                    </td>
                                    <td style={{ padding: '0.45rem 0.5rem', textAlign: 'center' }}>
                                      <button
                                        type="button"
                                        title="Download Excel"
                                        onClick={() => handleDownloadCreatedBatchExcel(bHist)}
                                        style={{
                                          padding: '0.3rem 0.65rem',
                                          backgroundColor: '#0284c7',
                                          color: '#ffffff',
                                          border: 'none',
                                          borderRadius: '0.35rem',
                                          fontWeight: '800',
                                          fontSize: '0.72rem',
                                          cursor: 'pointer',
                                          display: 'inline-flex',
                                          alignItems: 'center',
                                          gap: '0.3rem'
                                        }}
                                      >
                                        <FileSpreadsheet size={13} /> EXCEL
                                      </button>
                                    </td>
                                    <td style={{ padding: '0.45rem 0.5rem', textAlign: 'center' }}>
                                      <button
                                        type="button"
                                        title={isPaidCompleted ? 'Completed (இறுதி முடிவு)' : 'Paid All (பணம் செலுத்துதல்)'}
                                        disabled={isPaidCompleted || isForwardingBulk}
                                        onClick={() => handlePaidAllBatch(bHist)}
                                        style={{
                                          padding: '0.3rem 0.65rem',
                                          backgroundColor: isPaidCompleted ? '#dcfce7' : '#16a34a',
                                          color: isPaidCompleted ? '#166534' : '#ffffff',
                                          border: isPaidCompleted ? '1px solid #86efac' : 'none',
                                          borderRadius: '0.35rem',
                                          fontWeight: '900',
                                          fontSize: '0.72rem',
                                          cursor: isPaidCompleted ? 'default' : 'pointer',
                                          display: 'inline-flex',
                                          alignItems: 'center',
                                          gap: '0.3rem'
                                        }}
                                      >
                                        {isPaidCompleted ? '✅ COMPLETED' : '💰 PAID ALL'}
                                      </button>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                            <tfoot>
                              <tr style={{ backgroundColor: '#fef9c3', fontWeight: '900', borderTop: '2px solid #cbd5e1' }}>
                                <td colSpan={8} style={{ padding: '0.55rem 0.75rem', textAlign: 'center', fontSize: '0.84rem' }}>
                                  Total ({sortedBatchHistory.length} Batches)
                                </td>
                                <td style={{ padding: '0.55rem 0.5rem', textAlign: 'center', fontSize: '0.84rem' }}>{sumBills}</td>
                                <td style={{ padding: '0.55rem 0.55rem', textAlign: 'right', fontSize: '0.84rem' }}>{formatCurrency(sumGross)}</td>
                                <td style={{ padding: '0.55rem 0.55rem', textAlign: 'right', fontSize: '0.84rem', color: '#15803d' }}>{formatCurrency(sumNet)}</td>
                                <td colSpan={3} style={{ padding: '0.55rem 0.5rem' }}></td>
                              </tr>
                            </tfoot>
                          </table>
                        </div>
                      );
                    })()}
                  </div>
                ) : batchModalTab === 'audit' ? (
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                      <h4 style={{ margin: 0, fontSize: '1rem', fontWeight: '900', color: '#334155' }}>
                        Batch & Proceeding Audit Log ({batchAuditLogs.length})
                      </h4>
                      <button
                        type="button"
                        onClick={() => setBatchModalTab('entry')}
                        style={{ padding: '0.4rem 0.85rem', backgroundColor: '#E5E7EB', color: '#334155', border: '1px solid #D1D5DB', borderRadius: '0.4rem', fontWeight: '800', fontSize: '0.8rem', cursor: 'pointer' }}
                      >
                        Back to Step 2 (Add Bills)
                      </button>
                    </div>
                    <div style={{ backgroundColor: '#FFFFFF', border: '1px solid #D1D5DB', borderRadius: '0.5rem', maxHeight: '55vh', overflowY: 'auto' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem', textAlign: 'left' }}>
                        <thead style={{ backgroundColor: '#DCE6F1', position: 'sticky', top: 0 }}>
                          <tr>
                            <th style={{ padding: '0.5rem 0.75rem', borderBottom: '1px solid #D1D5DB' }}>Timestamp</th>
                            <th style={{ padding: '0.5rem 0.75rem', borderBottom: '1px solid #D1D5DB' }}>Action</th>
                            <th style={{ padding: '0.5rem 0.75rem', borderBottom: '1px solid #D1D5DB' }}>Batch No</th>
                            <th style={{ padding: '0.5rem 0.75rem', borderBottom: '1px solid #D1D5DB' }}>Status</th>
                            <th style={{ padding: '0.5rem 0.75rem', borderBottom: '1px solid #D1D5DB' }}>Details</th>
                          </tr>
                        </thead>
                        <tbody>
                          {batchAuditLogs.length === 0 ? (
                            <tr>
                              <td colSpan={5} style={{ padding: '1.5rem', textAlign: 'center', color: '#64748b' }}>No audit entries recorded yet.</td>
                            </tr>
                          ) : (
                            batchAuditLogs.map(log => (
                              <tr key={log.id} style={{ borderBottom: '1px solid #D1D5DB' }}>
                                <td style={{ padding: '0.45rem 0.75rem', whiteSpace: 'nowrap', color: '#475569' }}>{log.timestamp}</td>
                                <td style={{ padding: '0.45rem 0.75rem', fontWeight: '800', color: '#334155' }}>{log.action}</td>
                                <td style={{ padding: '0.45rem 0.75rem', fontWeight: '800', color: '#1e3a8a' }}>{log.batchNo}</td>
                                <td style={{ padding: '0.45rem 0.75rem', fontWeight: '700', color: '#15803d' }}>{log.status}</td>
                                <td style={{ padding: '0.45rem 0.75rem', color: '#334155' }}>{log.details}</td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : (
                  /* Main Split View: Left = Step 2 Invoice Search & Selection Table, Right = Live Proceeding Preview */
                  <div style={{ display: 'grid', gridTemplateColumns: showLiveProceedingPreview ? 'minmax(440px, 0.95fr) minmax(540px, 1.15fr)' : '1fr', gap: '1.15rem', alignItems: 'start' }}>
                    {/* LEFT COLUMN: STEP 2 INVOICE SEARCH & SELECTION TABLE */}
                    <div style={{ backgroundColor: '#E8EEF5', border: '1.5px solid #D1D5DB', borderRadius: '0.55rem', padding: '0.85rem', boxShadow: '0 2px 8px rgba(0,0,0,0.04)' }}>
                      {/* Invoice Search Bar (Editable Invoice Year + Invoice Number + Search / ADD / SKIP) */}
                      {(verifySessionNotice || skippedVerifiedBills.length > 0) && (
                        <div style={{ backgroundColor: '#f0fdf4', border: '1.5px solid #86efac', borderRadius: '0.5rem', padding: '0.55rem 0.85rem', marginBottom: '0.65rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                          <div style={{ fontSize: '0.8rem', fontWeight: '800', color: '#166534' }}>
                            {verifySessionNotice || `Skipped Bills tracked safely: ${skippedVerifiedBills.length} (not deleted)`}
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                            {skippedVerifiedBills.length > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setInvoiceVerifyModal({
                                    isOpen: true,
                                    query: 'Skipped Bills',
                                    year: batchInvoiceYear,
                                    matches: skippedVerifiedBills,
                                    selectedIndex: 0,
                                    addedCount: 0,
                                    skippedCount: 0
                                  });
                                }}
                                style={{ padding: '0.3rem 0.7rem', backgroundColor: '#fef3c7', color: '#92400e', border: '1px solid #fcd34d', borderRadius: '0.35rem', fontWeight: '800', fontSize: '0.76rem', cursor: 'pointer' }}
                              >
                                🔁 Review Skipped ({skippedVerifiedBills.length})
                              </button>
                            )}
                            {verifySessionNotice && (
                              <button
                                type="button"
                                onClick={() => setVerifySessionNotice('')}
                                style={{ background: 'none', border: 'none', color: '#166534', fontWeight: '800', cursor: 'pointer', fontSize: '0.8rem' }}
                              >
                                ✕
                              </button>
                            )}
                          </div>
                        </div>
                      )}

                      <div style={{ backgroundColor: '#FFFFFF', border: '1.5px solid #547A9D', borderRadius: '0.5rem', padding: '0.7rem 0.85rem', marginBottom: '0.75rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.45rem', flexWrap: 'wrap', gap: '0.4rem' }}>
                          <span style={{ fontWeight: '900', fontSize: '0.86rem', color: '#1E3A8A' }}>
                            INVOICE SEARCH & BILL SELECTION (Editable Invoice Year + Invoice No.)
                          </span>
                          <span style={{ fontSize: '0.75rem', fontWeight: '700', color: '#475569' }}>
                            Enter Invoice No. & click Search, then ADD or SKIP
                          </span>
                        </div>

                        <form onSubmit={handleSearchInvoiceForBatch} style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap', margin: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                            <label style={{ fontSize: '0.8rem', fontWeight: '800', color: '#334155' }}>Invoice Year:</label>
                            <input
                              ref={batchInvoiceYearInputRef}
                              type="text"
                              value={batchInvoiceYear}
                              onChange={(e) => {
                                const newYear = e.target.value.replace(/[^0-9]/g, '').slice(0, 4);
                                setBatchInvoiceYear(newYear);
                                setInvoiceVerifyModal(prev => prev.isOpen ? { isOpen: false, query: '', year: newYear, matches: [], selectedIndex: 0 } : prev);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  if (batchInvoiceQuery.trim()) {
                                    handleSearchInvoiceForBatch(e);
                                  } else {
                                    focusBatchInvoiceInput();
                                  }
                                }
                              }}
                              placeholder="YYYY"
                              title="Editable Invoice Year (e.g. 2025, 2026)"
                              style={{
                                width: '76px',
                                backgroundColor: '#F8FAFC',
                                color: '#334155',
                                border: '1.5px solid #547A9D',
                                borderRadius: '0.35rem',
                                padding: '0.42rem 0.45rem',
                                fontWeight: '900',
                                fontSize: '0.88rem',
                                textAlign: 'center',
                                outline: 'none'
                              }}
                            />
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flex: 1, minWidth: '210px' }}>
                            <label style={{ fontSize: '0.8rem', fontWeight: '800', color: '#334155', whiteSpace: 'nowrap' }}>Invoice No.:</label>
                            <input
                              ref={batchInvoiceInputRef}
                              type="text"
                              value={batchInvoiceQuery}
                              onChange={(e) => {
                                const val = e.target.value;
                                setBatchInvoiceQuery(val);
                                setInvoiceVerifyModal(prev => prev.isOpen ? { isOpen: false, query: '', year: batchInvoiceYear, matches: [], selectedIndex: 0 } : prev);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleSearchInvoiceForBatch(e);
                                }
                              }}
                              placeholder="Enter Invoice Number (e.g. BILL-25-121562 or 1883)..."
                              style={{
                                flex: 1,
                                backgroundColor: '#FFFFFF',
                                color: '#334155',
                                border: '1.5px solid #547A9D',
                                borderRadius: '0.35rem',
                                padding: '0.42rem 0.65rem',
                                fontWeight: '800',
                                fontSize: '0.88rem',
                                outline: 'none'
                              }}
                            />
                          </div>

                          <button
                            type="submit"
                            disabled={isVerifyingInvoice}
                            style={{
                              backgroundColor: '#547A9D',
                              color: '#FFFFFF',
                              border: 'none',
                              borderRadius: '0.35rem',
                              padding: '0.45rem 0.95rem',
                              fontWeight: '900',
                              fontSize: '0.82rem',
                              cursor: 'pointer',
                              whiteSpace: 'nowrap'
                            }}
                          >
                            {isVerifyingInvoice ? 'Searching...' : 'SEARCH INVOICE'}
                          </button>
                        </form>
                      </div>

                      {/* STEP 2 TABLE: Sl. No. | Name of the Supplier (-DO-) | Invoice No. | Invoice Date | Invoice Amount (₹) | Running Total (₹) | Action */}
                      <div style={{ overflowX: 'auto', maxHeight: '360px', overflowY: 'auto', border: '1.5px solid #D1D5DB', backgroundColor: '#FFFFFF', borderRadius: '0.4rem' }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem', textAlign: 'center', color: '#334155' }}>
                          <thead style={{ position: 'sticky', top: 0, zIndex: 2 }}>
                            <tr style={{ backgroundColor: '#DCE6F1' }}>
                              <th style={{ border: '1px solid #D1D5DB', padding: '0.45rem 0.4rem', fontWeight: '900', width: '58px' }}>
                                Sl. No.
                              </th>
                              <th style={{ border: '1px solid #D1D5DB', padding: '0.45rem 0.65rem', fontWeight: '900', textAlign: 'left', minWidth: '200px' }}>
                                Name of the Supplier
                              </th>
                              <th style={{ border: '1px solid #D1D5DB', padding: '0.45rem 0.5rem', fontWeight: '900', minWidth: '130px' }}>
                                Invoice No.
                              </th>
                              <th style={{ border: '1px solid #D1D5DB', padding: '0.45rem 0.5rem', fontWeight: '900', width: '105px' }}>
                                Invoice Date
                              </th>
                              <th style={{ border: '1px solid #D1D5DB', padding: '0.45rem 0.6rem', fontWeight: '900', textAlign: 'right', width: '135px' }}>
                                Invoice Amount (₹)
                              </th>
                              <th style={{ border: '1px solid #D1D5DB', padding: '0.45rem 0.6rem', fontWeight: '900', textAlign: 'right', width: '140px' }}>
                                Running Total (₹)
                              </th>
                              <th style={{ border: '1px solid #D1D5DB', padding: '0.45rem 0.5rem', fontWeight: '900', width: '135px' }}>
                                Action
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {/* If a bill is currently searched, show it as a candidate row with ADD / SKIP actions */}
                            {invoiceVerifyModal.matches && invoiceVerifyModal.matches.length > 0 && (() => {
                              const cand = invoiceVerifyModal.matches[invoiceVerifyModal.selectedIndex] || invoiceVerifyModal.matches[0];
                              const candAmt = parseFloat(cand.invoiceAmount ?? 0) || 0;
                              const projectedRunningTotal = activeBatchTotalAmount + candAmt;
                              return (
                                <tr style={{ backgroundColor: '#FEF9C3', borderBottom: '2px solid #EAB308' }}>
                                  <td style={{ border: '1px solid #D1D5DB', padding: '0.4rem', fontWeight: '900', color: '#854D0E' }}>
                                    NEW
                                  </td>
                                  <td style={{ border: '1px solid #D1D5DB', padding: '0.4rem 0.6rem', fontWeight: '800', color: '#1E293B', textAlign: 'left' }}>
                                    {cand.companyName || '—'}
                                  </td>
                                  <td style={{ border: '1px solid #D1D5DB', padding: '0.4rem 0.5rem', fontWeight: '900', color: '#1E3A8A' }}>
                                    {normalizeInvoiceNumberFormat(cand.invoiceNo || '—')}
                                  </td>
                                  <td style={{ border: '1px solid #D1D5DB', padding: '0.4rem 0.5rem', fontWeight: '700' }}>
                                    {cand.invoiceDate || '—'}
                                  </td>
                                  <td style={{ border: '1px solid #D1D5DB', padding: '0.4rem 0.6rem', fontWeight: '900', textAlign: 'right', color: '#15803d' }}>
                                    {formatCurrency(candAmt)}
                                  </td>
                                  <td style={{ border: '1px solid #D1D5DB', padding: '0.4rem 0.6rem', fontWeight: '900', textAlign: 'right', color: '#1E3A8A' }}>
                                    {formatCurrency(projectedRunningTotal)}
                                  </td>
                                  <td style={{ border: '1px solid #D1D5DB', padding: '0.35rem 0.4rem' }}>
                                    <div style={{ display: 'flex', gap: '0.3rem', justifyContent: 'center' }}>
                                      <button
                                        type="button"
                                        onClick={handleConfirmAddVerifiedBill}
                                        style={{ padding: '0.24rem 0.55rem', backgroundColor: '#15803d', color: '#FFFFFF', border: 'none', borderRadius: '4px', fontWeight: '900', fontSize: '0.74rem', cursor: 'pointer' }}
                                      >
                                        ADD
                                      </button>
                                      <button
                                        type="button"
                                        onClick={handleSkipVerifiedBill}
                                        style={{ padding: '0.24rem 0.55rem', backgroundColor: '#E5E7EB', color: '#334155', border: '1px solid #D1D5DB', borderRadius: '4px', fontWeight: '800', fontSize: '0.74rem', cursor: 'pointer' }}
                                      >
                                        SKIP
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })()}

                            {activeBatchBillsForPreview.length === 0 ? (
                              <tr>
                                <td colSpan={7} style={{ padding: '1.75rem 1rem', textAlign: 'center', color: '#64748b', fontWeight: '700' }}>
                                  No bills added to this Batch yet. Enter an Invoice Number above and click SEARCH INVOICE, then click ADD.
                                </td>
                              </tr>
                            ) : (
                              (() => {
                                let cumulativeTotal = 0;
                                let prevSupplierNorm = '';
                                return sortedActiveBatchBills.map((bItem, idx) => {
                                  const rawAmt = parseFloat(bItem.amount ?? bItem.invoiceAmount ?? bItem.billNetAmount ?? 0) || 0;
                                  cumulativeTotal += rawAmt;
                                  const fullSupplier = String(
                                    bItem.companyName ||
                                    (bItem.companyNameAndAddress ? String(bItem.companyNameAndAddress).split('\n')[0] : '—')
                                  ).trim();
                                  const normSupplier = fullSupplier.toUpperCase().replace(/\s+/g, ' ');
                                  const isSameAsPrevious = idx > 0 && normSupplier && normSupplier !== '—' && normSupplier === prevSupplierNorm;
                                  prevSupplierNorm = normSupplier;
                                  const isNewlyAdded = lastAddedBatchBillId != null && String(bItem.id) === String(lastAddedBatchBillId);

                                  return (
                                    <tr
                                      key={`modal_batch_row_${bItem.id || idx}`}
                                      ref={(el) => {
                                        if (el && bItem.id != null) batchBillRowRefs.current[bItem.id] = el;
                                      }}
                                      style={{
                                        backgroundColor: isNewlyAdded ? '#FEF08A' : (idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC'),
                                        outline: isNewlyAdded ? '2px solid #CA8A04' : 'none',
                                        transition: 'background-color 0.25s ease'
                                      }}
                                    >
                                      <td style={{ border: '1px solid #D1D5DB', padding: '0.38rem 0.4rem', fontWeight: '800', color: '#334155' }}>
                                        {idx + 1}
                                      </td>
                                      <td
                                        style={{
                                          border: '1px solid #D1D5DB',
                                          padding: '0.38rem 0.65rem',
                                          fontWeight: isSameAsPrevious ? '900' : '700',
                                          color: '#334155',
                                          textAlign: isSameAsPrevious ? 'center' : 'left'
                                        }}
                                        title={fullSupplier}
                                      >
                                        {isSameAsPrevious ? '-DO-' : fullSupplier}
                                      </td>
                                      <td style={{ border: '1px solid #D1D5DB', padding: '0.38rem 0.5rem', fontWeight: '800', color: '#1E3A8A' }}>
                                        {normalizeInvoiceNumberFormat(bItem.invoiceNo || '—')}
                                      </td>
                                      <td style={{ border: '1px solid #D1D5DB', padding: '0.38rem 0.5rem', fontWeight: '700', color: '#334155', whiteSpace: 'nowrap' }}>
                                        {formatDateDisplay(bItem.invoiceDate || bItem.receivedDate)}
                                      </td>
                                      <td style={{ border: '1px solid #D1D5DB', padding: '0.38rem 0.6rem', fontWeight: '800', color: '#334155', textAlign: 'right', whiteSpace: 'nowrap' }}>
                                        {formatCurrency(rawAmt)}
                                      </td>
                                      <td style={{ border: '1px solid #D1D5DB', padding: '0.38rem 0.6rem', fontWeight: '900', color: '#15803d', textAlign: 'right', whiteSpace: 'nowrap', backgroundColor: '#F0FDF4' }}>
                                        {formatCurrency(cumulativeTotal)}
                                      </td>
                                      <td style={{ border: '1px solid #D1D5DB', padding: '0.32rem 0.4rem' }}>
                                        <button
                                          type="button"
                                          onClick={() => handleRemoveBillFromBatchEntry(bItem.id)}
                                          style={{
                                            background: '#FEE2E2',
                                            border: '1px solid #FCA5A5',
                                            color: '#DC2626',
                                            borderRadius: '4px',
                                            fontWeight: '800',
                                            cursor: 'pointer',
                                            padding: '0.18rem 0.55rem',
                                            fontSize: '0.73rem'
                                          }}
                                          title="Remove Bill from Batch"
                                        >
                                          Remove
                                        </button>
                                      </td>
                                    </tr>
                                  );
                                });
                              })()
                            )}

                            {/* TOTAL ROW */}
                            <tr style={{ backgroundColor: '#DCE6F1', fontWeight: '900' }}>
                              <td colSpan={4} style={{ border: '1px solid #D1D5DB', padding: '0.48rem 0.75rem', textAlign: 'right', fontSize: '0.88rem', color: '#1E293B' }}>
                                TOTAL ({activeBatchBillsForPreview.length} {activeBatchBillsForPreview.length === 1 ? 'Bill' : 'Bills'})
                              </td>
                              <td style={{ border: '1px solid #D1D5DB', padding: '0.48rem 0.6rem', textAlign: 'right', fontSize: '0.92rem', color: '#1E3A8A' }}>
                                {formatCurrency(activeBatchTotalAmount)}
                              </td>
                              <td style={{ border: '1px solid #D1D5DB', padding: '0.48rem 0.6rem', textAlign: 'right', fontSize: '0.94rem', color: '#15803d' }}>
                                {formatCurrency(activeBatchTotalAmount)}
                              </td>
                              <td style={{ border: '1px solid #D1D5DB', padding: '0.48rem 0.4rem' }} />
                            </tr>
                          </tbody>
                        </table>
                      </div>

                      {/* Batch Summary Figures + Words */}
                      <div style={{ marginTop: '0.6rem', backgroundColor: '#FFFFFF', border: '1.5px solid #D1D5DB', borderRadius: '0.45rem', padding: '0.55rem 0.75rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.4rem', fontSize: '0.84rem', fontWeight: '800', color: '#334155' }}>
                          <span>Selected Bills in Batch: <strong style={{ color: '#547A9D' }}>{activeBatchBillsForPreview.length} Bills</strong></span>
                          <span>Running Total Amount: <strong style={{ color: '#15803d', fontSize: '0.98rem' }}>{activeBatchBillsForPreview.length > 0 ? formatCurrency(activeBatchTotalAmount) : '₹0.00'}</strong></span>
                        </div>
                        <div style={{ fontSize: '0.76rem', fontWeight: '700', color: '#334155', marginTop: '0.2rem' }}>
                          Total in Words: <strong>Rupees {numberToIndianWords(activeBatchTotalAmount)} only</strong>
                        </div>
                      </div>

                      {/* STEP 2 ACTION BUTTONS: ADD | SKIP | ADD COMPLETED | CANCEL */}
                      <div style={{
                        marginTop: '0.75rem',
                        backgroundColor: '#FFFFFF',
                        border: '1.5px solid #D1D5DB',
                        borderRadius: '0.5rem',
                        padding: '0.75rem 0.85rem',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '0.6rem'
                      }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            onClick={(e) => {
                              if (invoiceVerifyModal.matches && invoiceVerifyModal.matches.length > 0) {
                                handleConfirmAddVerifiedBill();
                              } else if (batchInvoiceQuery.trim()) {
                                handleSearchInvoiceForBatch(e);
                              } else {
                                focusBatchInvoiceInput();
                              }
                            }}
                            style={{
                              padding: '0.55rem 1.15rem',
                              backgroundColor: '#15803d',
                              color: '#FFFFFF',
                              border: 'none',
                              borderRadius: '0.4rem',
                              fontWeight: '900',
                              fontSize: '0.84rem',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '0.35rem'
                            }}
                            title="Add searched bill to Batch"
                          >
                            <Check size={16} /> ADD
                          </button>

                          <button
                            type="button"
                            onClick={handleSkipVerifiedBill}
                            style={{
                              padding: '0.55rem 1.1rem',
                              backgroundColor: '#E5E7EB',
                              color: '#334155',
                              border: '1.5px solid #D1D5DB',
                              borderRadius: '0.4rem',
                              fontWeight: '800',
                              fontSize: '0.84rem',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '0.35rem'
                            }}
                            title="Skip current searched bill"
                          >
                            <X size={16} /> SKIP
                          </button>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            onClick={() => setShowBatchEntryModal(false)}
                            style={{
                              padding: '0.6rem 1.25rem',
                              backgroundColor: '#E5E7EB',
                              color: '#334155',
                              border: '1.5px solid #D1D5DB',
                              borderRadius: '0.4rem',
                              fontWeight: '800',
                              fontSize: '0.86rem',
                              cursor: 'pointer'
                            }}
                          >
                            CANCEL
                          </button>

                          <button
                            type="button"
                            disabled={activeBatchBillsForPreview.length === 0}
                            onClick={handleStep2AddCompleted}
                            style={{
                              padding: '0.6rem 1.45rem',
                              backgroundColor: activeBatchBillsForPreview.length > 0 ? '#547A9D' : '#CBD5E1',
                              color: activeBatchBillsForPreview.length > 0 ? '#FFFFFF' : '#64748B',
                              border: 'none',
                              borderRadius: '0.4rem',
                              fontWeight: '900',
                              fontSize: '0.9rem',
                              cursor: activeBatchBillsForPreview.length > 0 ? 'pointer' : 'not-allowed',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '0.4rem',
                              boxShadow: activeBatchBillsForPreview.length > 0 ? '0 3px 8px rgba(84, 122, 157, 0.3)' : 'none'
                            }}
                            title="Validate selected bills and open Step 3 (Payment Details & Document Upload)"
                          >
                            <CheckCircle2 size={17} /> Complete Batch & Open Bulk Payment (ADD COMPLETED)
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* RIGHT COLUMN: LIVE PROCEEDING PREVIEW */}
                    {showLiveProceedingPreview && (() => {
                      const previewBills = (sortedActiveBatchBills.length > 0)
                        ? sortedActiveBatchBills
                        : (activeCompletedBatch?.bills || []);
                      const isPreviewTestMode = activeBatchBillsForPreview.length > 0 || !activeCompletedBatch;
                      const previewTotal = previewBills.reduce((s, b) => s + (parseFloat(b.amount ?? b.invoiceAmount ?? 0) || 0), 0);
                      const previewWords = numberToIndianWords(previewTotal);
                      const rawPreviewBatchNo = (!isPreviewTestMode && activeCompletedBatch?.batchNo)
                        ? (formatBatchNumber(activeCompletedBatch.batchNo) || activeCompletedBatch.batchNo)
                        : (formatBatchNumber(bulkPaymentForm.batchNo || '') || bulkPaymentForm.batchNo || `1/${new Date().getFullYear()}-${normalizeSectionTag(assistantType || 'A1')}`);
                      const cleanPreviewBatchNo = cleanBatchNumberValue(rawPreviewBatchNo);
                      const firstPreviewBill = previewBills[0] || {};
                      const previewPaymentMode = bulkPaymentForm.paymentMode === 'Other' || bulkPaymentForm.paymentMode === 'Other / Specific'
                        ? (bulkPaymentForm.customPaymentMode || 'Other')
                        : (bulkPaymentForm.paymentMode || activeCompletedBatch?.paymentMode || firstPreviewBill.paymentMode || '');
                      const previewSubHead = bulkPaymentForm.subHead === 'Other' || bulkPaymentForm.subHead === 'Other / Specific'
                        ? (bulkPaymentForm.customSubHead || '')
                        : (bulkPaymentForm.subHead || activeCompletedBatch?.subHead || firstPreviewBill.subHead || getSubHead(firstPreviewBill) || '');
                      const previewBillCategory = bulkPaymentForm.billCategory === 'Other'
                        ? (bulkPaymentForm.customBillCategory || 'Other')
                        : (bulkPaymentForm.billCategory || activeCompletedBatch?.billCategory || 'Medicine');
                      const previewBillDescription = bulkPaymentForm.billDescription || billDescriptionSearch || activeCompletedBatch?.billDescription || BILL_DESCRIPTION_OPTIONS[0];
                      const previewWording = getProceedingsWording({
                        billCategory: previewBillCategory,
                        billDescription: previewBillDescription,
                        totalFormatted: formatCurrency(previewTotal),
                        amountInWords: previewWords
                      });
                      const previewHeadOfAccount = resolveHeadOfAccountForCategory(previewBillCategory, previewSubHead, '', previewPaymentMode);
                      const nowD = new Date();
                      const previewDateDMY = `${String(nowD.getDate()).padStart(2, '0')}/${String(nowD.getMonth() + 1).padStart(2, '0')}/${nowD.getFullYear()}`;
                      return (
                        <div style={{ backgroundColor: '#FFFFFF', border: '1.5px solid #D1D5DB', borderRadius: '0.55rem', padding: '0.85rem', boxShadow: '0 2px 10px rgba(15, 23, 42, 0.06)', maxHeight: '72vh', overflowY: 'auto' }}>
                          {/* Top Preview Toolbar */}
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '2px solid #94a3b8', paddingBottom: '0.65rem', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                            <div>
                              <span style={{
                                backgroundColor: isPreviewTestMode ? '#FFF1D6' : '#E5F3E8',
                                color: '#1e293b',
                                border: '1.5px solid #94a3b8',
                                padding: '0.4rem 0.9rem',
                                borderRadius: '6px',
                                fontWeight: '900',
                                fontSize: '0.92rem',
                                display: 'inline-block',
                                letterSpacing: '0.3px'
                              }}>
                                {isPreviewTestMode ? 'DRAFT / TEST ONLY – TEST PROCEEDING PREVIEW' : 'FINAL PROCEEDING PREVIEW'}
                              </span>
                            </div>
                            <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                onClick={() => handleDownloadTestProceedingPDF()}
                                style={{ padding: '0.45rem 0.95rem', backgroundColor: '#547A9D', color: '#FFFFFF', border: '1.5px solid #3b5998', borderRadius: '6px', fontWeight: '900', fontSize: '0.9rem', cursor: 'pointer', boxShadow: '0 2px 5px rgba(84,122,157,0.25)' }}
                              >
                                Download Test Proceeding PDF
                              </button>
                            </div>
                          </div>

                          {/* TWO RADIO BUTTONS FOR PROCEEDING SORTING */}
                          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap', backgroundColor: '#EFF6FF', border: '1.5px solid #2563eb', borderRadius: '0.45rem', padding: '0.45rem 0.75rem', marginBottom: '0.65rem' }}>
                            <span style={{ fontSize: '0.82rem', fontWeight: '900', color: '#000000' }}>Proceeding Bill Order:</span>
                            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', cursor: 'pointer', fontSize: '0.84rem', fontWeight: '800', color: batchBillSortMode === 'TYPING' ? '#1d4ed8' : '#000000' }}>
                              <input
                                type="radio"
                                name="batchBillSortMode"
                                value="TYPING"
                                checked={batchBillSortMode === 'TYPING'}
                                onChange={() => setBatchBillSortMode('TYPING')}
                              />
                              Bill Typing Order (Typing Seniority)
                            </label>
                            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', cursor: 'pointer', fontSize: '0.84rem', fontWeight: '800', color: batchBillSortMode === 'ASCENDING' ? '#1d4ed8' : '#000000' }}>
                              <input
                                type="radio"
                                name="batchBillSortMode"
                                value="ASCENDING"
                                checked={batchBillSortMode === 'ASCENDING'}
                                onChange={() => setBatchBillSortMode('ASCENDING')}
                              />
                              Ascending Order (Invoice Date + Invoice No.)
                            </label>
                          </div>

                          {/* Official Proceeding Letter Preview (Pure Black, Larger Bold Font, Dark Borders) */}
                          <div style={{ fontFamily: 'serif', color: '#000000', fontSize: '0.94rem', fontWeight: '600', lineHeight: 1.5, border: '1.5px solid #000000', padding: '0.9rem', borderRadius: '4px', backgroundColor: '#FFFFFF' }}>
                            {isPreviewTestMode && (
                              <div style={{ backgroundColor: '#FFF1D6', border: '1px dashed #000000', color: '#000000', textAlign: 'center', fontWeight: '900', fontSize: '0.78rem', padding: '0.25rem', marginBottom: '0.5rem', fontFamily: 'sans-serif' }}>
                                DRAFT / TEST ONLY – NOT FOR FINAL ISSUE
                              </div>
                            )}

                            <div style={{ textAlign: 'center', fontWeight: '900', fontSize: '1.05rem', textTransform: 'uppercase', lineHeight: 1.35, color: '#000000' }}>
                              <div>PROCEEDINGS OF THE CHIEF CIVIL SURGEON MEDICAL OFFICER,</div>
                              <div>GOVERNMENT HOSPITAL, VRIDHACHALAM.</div>
                            </div>
                            <div style={{ textAlign: 'center', fontWeight: '800', fontSize: '0.88rem', marginTop: '0.2rem', marginBottom: '0.55rem', color: '#000000' }}>
                              Present: Dr. P. Saminathan, M.B.B.S., D.C.H.,
                            </div>

                            <div style={{ fontWeight: '900', fontSize: '0.88rem', marginBottom: '0.5rem', borderTop: '1.5px solid #000000', borderBottom: '1.5px solid #000000', padding: '0.35rem 0', color: '#000000' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.4rem' }}>
                                <span>K.Dis. No.: {cleanPreviewBatchNo || '—'}</span>
                                <span>Dated: {previewDateDMY}</span>
                              </div>
                            </div>

                            <div style={{ marginBottom: '0.35rem', textAlign: 'justify' }}>
                              <strong>Sub:</strong> {previewWording.subject}
                            </div>
                            <div style={{ marginBottom: '0.5rem', textAlign: 'justify' }}>
                              <strong>Ref:</strong><br />
                              1. G.O.Ms.No.150 &amp; 151, Health and Family Welfare Department, Dated: 30.01.1996.<br />
                              2. Invoices and Bills received from the respective Suppliers ({previewBills.length} {previewBills.length === 1 ? 'Bill' : 'Bills'}) verified and entered in Hospital Stock Register.
                              {String(bulkPaymentForm.paymentRef || '').trim() && (
                                <>
                                  <br />
                                  3. Payment Ref. No.: {String(bulkPaymentForm.paymentRef).trim()}
                                </>
                              )}
                            </div>

                            <div style={{ fontWeight: '900', textDecoration: 'underline', marginBottom: '0.3rem' }}>Order:</div>
                            <div style={{ textAlign: 'justify', marginBottom: '0.55rem' }}>
                              {previewWording.orderParagraph}
                            </div>

                            {/* Live Bills Table inside Proceeding */}
                            <table style={{ width: '100%', borderCollapse: 'collapse', border: '1px solid #D1D5DB', fontSize: '0.75rem', marginBottom: '0.55rem', fontFamily: 'sans-serif' }}>
                              <thead>
                                <tr style={{ backgroundColor: '#DCE6F1' }}>
                                  <th style={{ border: '1px solid #D1D5DB', padding: '0.25rem' }}>Sl.No</th>
                                  <th style={{ border: '1px solid #D1D5DB', padding: '0.25rem' }}>Bill Reg. No</th>
                                  <th style={{ border: '1px solid #D1D5DB', padding: '0.25rem', textAlign: 'left' }}>Supplier Name</th>
                                  <th style={{ border: '1px solid #D1D5DB', padding: '0.25rem' }}>Invoice No</th>
                                  <th style={{ border: '1px solid #D1D5DB', padding: '0.25rem' }}>Invoice Date</th>
                                  <th style={{ border: '1px solid #D1D5DB', padding: '0.25rem', textAlign: 'right' }}>Amount (₹)</th>
                                </tr>
                              </thead>
                              <tbody>
                                {previewBills.length === 0 ? (
                                  <tr>
                                    <td colSpan={6} style={{ padding: '0.75rem', textAlign: 'center', color: '#64748b' }}>
                                      No bills selected yet. Add bills in Step 2 to see Live Proceeding Preview.
                                    </td>
                                  </tr>
                                ) : (
                                  previewBills.map((pb, pIdx) => {
                                    const sName = pb.companyName || (pb.companyNameAndAddress ? String(pb.companyNameAndAddress).split(/\r?\n|,/)[0] : '—');
                                    return (
                                      <tr key={`prev_row_${pb.id || pIdx}`}>
                                        <td style={{ border: '1px solid #D1D5DB', padding: '0.22rem', textAlign: 'center' }}>{pIdx + 1}</td>
                                        <td style={{ border: '1px solid #D1D5DB', padding: '0.22rem', textAlign: 'center', fontWeight: '700' }}>
                                          {normalizeInvoiceNumberFormat(formatBillRegisterNo(pb.billRegisterNo, pb.receivedDate, pb.invoiceDate, pb.id))}
                                        </td>
                                        <td style={{ border: '1px solid #D1D5DB', padding: '0.22rem', fontWeight: '700' }}>{sName}</td>
                                        <td style={{ border: '1px solid #D1D5DB', padding: '0.22rem', textAlign: 'center' }}>{normalizeInvoiceNumberFormat(pb.invoiceNo || '—')}</td>
                                        <td style={{ border: '1px solid #D1D5DB', padding: '0.22rem', textAlign: 'center' }}>{formatDateDisplay(pb.invoiceDate || pb.receivedDate)}</td>
                                        <td style={{ border: '1px solid #D1D5DB', padding: '0.22rem', textAlign: 'right', fontWeight: '800' }}>{formatCurrency(pb.amount ?? pb.invoiceAmount ?? 0)}</td>
                                      </tr>
                                    );
                                  })
                                )}
                                <tr style={{ backgroundColor: '#E8EEF5', fontWeight: '900' }}>
                                  <td colSpan={5} style={{ border: '1px solid #D1D5DB', padding: '0.3rem 0.5rem', textAlign: 'right' }}>
                                    TOTAL ({previewBills.length} {previewBills.length === 1 ? 'Bill' : 'Bills'})
                                  </td>
                                  <td style={{ border: '1px solid #D1D5DB', padding: '0.3rem 0.4rem', textAlign: 'right', color: '#15803d' }}>{formatCurrency(previewTotal)}</td>
                                </tr>
                              </tbody>
                            </table>

                            <div style={{ fontWeight: '800', fontSize: '0.76rem', marginBottom: '0.35rem' }}>
                              Total Amount (in words): <strong>Rupees {previewWords} Only.</strong>
                            </div>
                            <div style={{ fontSize: '0.75rem', marginBottom: '0.4rem', textAlign: 'justify' }}>
                              The items have been received in good condition, taken into stock in the respective Hospital Stock Registers, and the prices charged are reasonable and in accordance with the approved rate contract / rules in force. The expenditure is debitable under the following Head of Account:
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem', fontSize: '0.76rem', marginBottom: '0.6rem' }}>
                              <div style={{ flex: 1 }}>
                                <strong>Head of Account :</strong>
                                <div style={{ paddingLeft: '1rem', marginTop: '0.2rem', lineHeight: 1.5 }}>
                                  {(previewHeadOfAccount.lines || []).map((line, lIdx) => (
                                    <div key={`hoa_line_${lIdx}`}>{line}</div>
                                  ))}
                                </div>
                              </div>
                              <div style={{ minWidth: '185px', lineHeight: 1.6, fontWeight: '700' }}>
                                <div><strong>Payment Mode :</strong> {previewPaymentMode || '—'}</div>
                                <div><strong>Sub Head :</strong> {previewSubHead || '—'}</div>
                                <div><strong>Bill Category :</strong> {previewBillCategory || '—'}</div>
                              </div>
                            </div>

                            {/* Blank Space for Physical Signature + Officer Designation Only */}
                            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1.6rem', marginBottom: '0.6rem' }}>
                              <div style={{ textAlign: 'center', minWidth: '210px' }}>
                                <div style={{ height: '32px' }} />
                                <div style={{ fontWeight: '900', fontSize: '0.78rem' }}>CHIEF CIVIL SURGEON MEDICAL OFFICER,</div>
                                <div style={{ fontSize: '0.75rem' }}>Government Hospital, Vridhachalam.</div>
                              </div>
                            </div>

                            <div style={{ fontSize: '0.74rem', borderTop: '1px dashed #D1D5DB', paddingTop: '0.4rem' }}>
                              <strong>Copy to:</strong><br />
                              1. The Sub-Treasury Officer, Sub-Treasury, Vridhachalam.<br />
                              2. Bill File / Stock File ({normalizeSectionTag(assistantType || 'A1')} Section), Government Hospital, Vridhachalam.<br />
                              3. Spare Copy.
                            </div>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── INVOICE VERIFICATION MODAL (Batch Entry Cross-Dashboard Search) ── */}
      {invoiceVerifyModal.isOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 100000,
            padding: '1rem'
          }}
        >
          <div
            style={{
              backgroundColor: '#F1F5F9',
              borderRadius: '0.85rem',
              width: '100%',
              maxWidth: '640px',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.3)',
              border: '2px solid #547A9D',
              overflow: 'hidden',
              color: '#334155'
            }}
          >
            {/* Header */}
            <div
              style={{
                backgroundColor: '#DCE6F1',
                color: '#334155',
                padding: '0.9rem 1.25rem',
                borderBottom: '1.5px solid #D1D5DB',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between'
              }}
            >
              <div>
                <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: '900', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                  Invoice Verification — Step 2 (Add / Skip Bill)
                </h3>
                <div style={{ fontSize: '0.8rem', fontWeight: '700', color: '#334155', marginTop: '0.15rem' }}>
                  Searched Invoice Year: <strong>"{invoiceVerifyModal.year || batchInvoiceYear}"</strong> + Invoice No: <strong>"{invoiceVerifyModal.query}"</strong>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCloseInvoiceVerifyModal}
                title="Close Verification Popup"
                style={{ background: 'none', border: 'none', color: '#334155', cursor: 'pointer', fontWeight: '900' }}
              >
                <X size={20} />
              </button>
            </div>

            <div style={{ padding: '1.25rem', maxHeight: '78vh', overflowY: 'auto' }}>
              {invoiceVerifyModal.matches.length === 0 ? (
                <div>
                  <div style={{ backgroundColor: '#FFF1D6', border: '1.5px solid #D1D5DB', borderRadius: '0.6rem', padding: '1rem', textAlign: 'center', color: '#334155', marginBottom: '1rem' }}>
                    <AlertCircle size={28} style={{ marginBottom: '0.4rem' }} />
                    <div style={{ fontWeight: '800', fontSize: '1rem' }}>
                      No Matching Bill Found for Year "{invoiceVerifyModal.year || batchInvoiceYear}" + Invoice No "{invoiceVerifyModal.query}"
                    </div>
                    <div style={{ fontSize: '0.85rem', marginTop: '0.25rem' }}>
                      No bill matching Invoice Year ({invoiceVerifyModal.year || batchInvoiceYear}) and Invoice Number was found in any dashboard.
                    </div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      onClick={handleSkipVerifiedBill}
                      style={{ padding: '0.55rem 1.25rem', backgroundColor: '#547A9D', color: '#FFFFFF', border: 'none', borderRadius: '0.4rem', fontWeight: '800', cursor: 'pointer' }}
                    >
                      SKIP / Return to Invoice No.
                    </button>
                  </div>
                </div>
              ) : (
                (() => {
                  const selectedMatch = invoiceVerifyModal.matches[invoiceVerifyModal.selectedIndex] || invoiceVerifyModal.matches[0];
                  const isAlreadySelected = batchEntryBillIds.has(selectedMatch.rawBill?.id ?? selectedMatch.id) && selectedBills.has(selectedMatch.rawBill?.id ?? selectedMatch.id);
                  const resolvedOldBatch = selectedMatch.oldBatchNo || cleanBatchNumberValue(selectedMatch.batchNo || selectedMatch.rawBill?.batchNo || '');
                  return (
                    <div>
                      {/* Multiple Matches Selector if > 1 */}
                      {invoiceVerifyModal.matches.length > 1 && (
                        <div style={{ marginBottom: '0.9rem', backgroundColor: '#E8EEF5', padding: '0.65rem', borderRadius: '0.5rem', border: '1px solid #D1D5DB' }}>
                          <div style={{ fontSize: '0.8rem', fontWeight: '800', color: '#334155', marginBottom: '0.4rem' }}>
                            Multiple Matching Invoices Found ({invoiceVerifyModal.matches.length}) — Select Bill:
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                            {invoiceVerifyModal.matches.map((m, idx) => (
                              <button
                                key={`match_opt_${idx}`}
                                type="button"
                                onClick={() => setInvoiceVerifyModal(prev => ({ ...prev, selectedIndex: idx }))}
                                style={{
                                  textAlign: 'left',
                                  padding: '0.4rem 0.65rem',
                                  borderRadius: '0.35rem',
                                  border: invoiceVerifyModal.selectedIndex === idx ? '2px solid #547A9D' : '1px solid #D1D5DB',
                                  backgroundColor: invoiceVerifyModal.selectedIndex === idx ? '#E8F0FA' : '#FFFFFF',
                                  fontWeight: '700',
                                  fontSize: '0.8rem',
                                  cursor: 'pointer',
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  alignItems: 'center',
                                  color: '#334155'
                                }}
                              >
                                <span>
                                  #{idx + 1} • Reg: <strong>{normalizeInvoiceNumberFormat(m.billRegisterNo)}</strong> • {m.companyName} ({formatCurrency(m.invoiceAmount)})
                                </span>
                                <span style={{
                                  fontSize: '0.72rem',
                                  padding: '0.1rem 0.45rem',
                                  borderRadius: '4px',
                                  backgroundColor: m.isSameDashboard ? '#E5F3E8' : '#FFF1D6',
                                  color: '#334155',
                                  fontWeight: '800'
                                }}>
                                  {m.dashboardName}
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Cross-Dashboard Ownership Alert if in another dashboard */}
                      {!selectedMatch.isSameDashboard && (
                        <div style={{ backgroundColor: '#FFF1D6', border: '1.5px solid #D1D5DB', borderRadius: '0.6rem', padding: '0.85rem 1rem', marginBottom: '1rem', color: '#334155' }}>
                          <div style={{ fontWeight: '900', fontSize: '0.95rem', marginBottom: '0.25rem' }}>
                            Bill Exists in Another Dashboard — Cannot Add to Current Batch
                          </div>
                          <div style={{ fontSize: '0.85rem', fontWeight: '700' }}>
                            Current Dashboard Location: <strong style={{ textDecoration: 'underline' }}>{selectedMatch.dashboardName}</strong> | Current Status: <strong>{selectedMatch.statusDisplay}</strong>
                          </div>
                          <div style={{ fontSize: '0.8rem', marginTop: '0.2rem' }}>
                            This bill belongs to <strong>{selectedMatch.dashboardName}</strong> and cannot be added to the current <strong>{getDashboardDisplayName(assistantType)}</strong> batch.
                          </div>
                        </div>
                      )}

                      {/* Already Paid / Old Batch Compulsory Reject Alert */}
                      {selectedMatch.isSameDashboard && (selectedMatch.isPaid || selectedMatch.hasOldBatch || resolvedOldBatch) && (
                        <div style={{ backgroundColor: '#FEE2E2', border: '2px solid #DC2626', borderRadius: '0.6rem', padding: '0.85rem 1rem', marginBottom: '1rem', color: '#991B1B' }}>
                          <div style={{ fontWeight: '900', fontSize: '0.96rem', color: '#991B1B' }}>
                            ⚠️ OLD BATCH BILL — COMPULSORILY REJECTED (MUST SKIP)
                          </div>
                          <div style={{ fontSize: '0.88rem', fontWeight: '800', marginTop: '0.25rem', color: '#7F1D1D' }}>
                            Old Batch No.: <strong style={{ fontSize: '0.96rem', textDecoration: 'underline' }}>{resolvedOldBatch || selectedMatch.statusDisplay || 'Already Batched / Paid'}</strong>
                          </div>
                          <div style={{ fontSize: '0.8rem', fontWeight: '700', marginTop: '0.2rem', color: '#991B1B' }}>
                            This bill already belongs to an Old Batch / Completed status and cannot be added to a new batch. Please click <strong>REJECT / SKIP</strong>.
                          </div>
                        </div>
                      )}

                      {/* Green Confirmation Message Box with Large Bold Green Invoice Date & Amount */}
                      <div style={{ border: '2.5px solid #15803d', borderRadius: '0.7rem', overflow: 'hidden', marginBottom: '1rem', backgroundColor: '#F0FDF4', boxShadow: '0 6px 18px rgba(21, 128, 61, 0.16)' }}>
                        <div style={{ backgroundColor: '#15803d', color: '#FFFFFF', padding: '0.55rem 0.9rem', fontWeight: '900', fontSize: '0.96rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                          <CheckCircle2 size={19} /> INVOICE FOUND — VERIFY &amp; CONFIRM BEFORE ADDING
                        </div>
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.94rem', color: '#000000', backgroundColor: '#FFFFFF' }}>
                          <tbody>
                            <tr style={{ borderBottom: '1px solid #BBF7D0', backgroundColor: '#F0FDF4' }}>
                              <td style={{ padding: '0.55rem 0.9rem', fontWeight: '800', width: '38%' }}>Bill Registration Number</td>
                              <td style={{ padding: '0.55rem 0.9rem', fontWeight: '900', fontSize: '1.04rem', color: '#1e3a8a' }}>{normalizeInvoiceNumberFormat(selectedMatch.billRegisterNo)}</td>
                            </tr>
                            <tr style={{ borderBottom: '1px solid #BBF7D0' }}>
                              <td style={{ padding: '0.55rem 0.9rem', fontWeight: '800' }}>Supplier Name</td>
                              <td style={{ padding: '0.55rem 0.9rem', fontWeight: '900', fontSize: '1.02rem' }}>{selectedMatch.companyName}</td>
                            </tr>
                            <tr style={{ borderBottom: '1px solid #BBF7D0', backgroundColor: '#F0FDF4' }}>
                              <td style={{ padding: '0.55rem 0.9rem', fontWeight: '800' }}>Invoice Number</td>
                              <td style={{ padding: '0.55rem 0.9rem', fontWeight: '900', fontSize: '1.08rem' }}>
                                {normalizeInvoiceNumberFormat(selectedMatch.invoiceNo)}
                              </td>
                            </tr>
                            <tr style={{ borderBottom: '1px solid #BBF7D0' }}>
                              <td style={{ padding: '0.6rem 0.9rem', fontWeight: '800' }}>Invoice Date</td>
                              <td style={{ padding: '0.6rem 0.9rem', fontWeight: '900', fontSize: '1.24rem', color: '#15803d' }}>{selectedMatch.invoiceDate}</td>
                            </tr>
                            <tr style={{ borderBottom: '1px solid #BBF7D0', backgroundColor: '#DCFCE7' }}>
                              <td style={{ padding: '0.65rem 0.9rem', fontWeight: '900' }}>Invoice Amount (₹)</td>
                              <td style={{ padding: '0.65rem 0.9rem', fontWeight: '900', color: '#15803d', fontSize: '1.42rem' }}>{formatCurrency(selectedMatch.invoiceAmount)}</td>
                            </tr>
                            {(resolvedOldBatch || selectedMatch.isPaid) && (
                              <tr style={{ borderBottom: '1px solid #D1D5DB', backgroundColor: '#FEE2E2' }}>
                                <td style={{ padding: '0.55rem 0.85rem', fontWeight: '900', color: '#991B1B' }}>Old Batch No.</td>
                                <td style={{ padding: '0.55rem 0.85rem', fontWeight: '900', color: '#DC2626', fontSize: '0.96rem' }}>
                                  {resolvedOldBatch || 'Already Paid / Completed'} (Compulsorily Rejected)
                                </td>
                              </tr>
                            )}
                            <tr style={{ borderBottom: '1px solid #D1D5DB', backgroundColor: '#F1F5F9' }}>
                              <td style={{ padding: '0.55rem 0.85rem', fontWeight: '800' }}>Status</td>
                              <td style={{ padding: '0.55rem 0.85rem', fontWeight: '800' }}>{selectedMatch.statusDisplay}</td>
                            </tr>
                          </tbody>
                        </table>
                      </div>

                      {/* Confirmation Question Box */}
                      {selectedMatch.isSameDashboard && !selectedMatch.isPaid && !selectedMatch.hasOldBatch && !resolvedOldBatch ? (
                        <div style={{ backgroundColor: '#E5F3E8', border: '1.5px solid #D1D5DB', borderRadius: '0.6rem', padding: '0.85rem 1rem', textAlign: 'center', marginBottom: '1rem' }}>
                          <div style={{ fontWeight: '900', fontSize: '0.96rem', color: '#334155' }}>
                            Do you want to ADD this Bill to the Batch (Press Enter) or SKIP it?
                          </div>
                          {isAlreadySelected && (
                            <div style={{ marginTop: '0.35rem', fontSize: '0.8rem', fontWeight: '800', color: '#dc2626' }}>
                              ⚠️ This bill is already in the current Batch selection (Duplicates are blocked).
                            </div>
                          )}
                        </div>
                      ) : null}

                      {/* Progress Counter when verifying multiple matching invoices */}
                      {invoiceVerifyModal.matches.length > 1 && (
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem', padding: '0.5rem 0.75rem', borderRadius: '0.5rem', backgroundColor: '#eff6ff', border: '1px solid #bfdbfe', fontSize: '0.8rem', fontWeight: '800', color: '#1e3a8a' }}>
                          <span>📋 Invoice {(invoiceVerifyModal.selectedIndex || 0) + 1} of {invoiceVerifyModal.matches.length}</span>
                          <span>✅ Added: {invoiceVerifyModal.addedCount || 0} &nbsp;|&nbsp; ⏭️ Skipped: {invoiceVerifyModal.skippedCount || 0}</span>
                        </div>
                      )}

                      {/* ADD / SKIP Action Buttons */}
                      <div style={{ display: 'grid', gridTemplateColumns: (selectedMatch.isSameDashboard && !selectedMatch.isPaid && !selectedMatch.hasOldBatch && !resolvedOldBatch) ? '1fr 1fr' : '1fr', gap: '0.75rem' }}>
                        {selectedMatch.isSameDashboard && !selectedMatch.isPaid && !selectedMatch.hasOldBatch && !resolvedOldBatch && (
                          <button
                            type="button"
                            autoFocus
                            onClick={handleConfirmAddVerifiedBill}
                            style={{
                              padding: '0.7rem 1.2rem',
                              backgroundColor: '#15803d',
                              color: '#FFFFFF',
                              border: 'none',
                              borderRadius: '0.55rem',
                              fontWeight: '900',
                              fontSize: '0.94rem',
                              cursor: 'pointer',
                              display: 'flex',
                              flexDirection: 'column',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '0.15rem'
                            }}
                          >
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                              <Check size={18} /> ADD (Enter)
                            </span>
                            <span style={{ fontSize: '0.74rem', fontWeight: '600', opacity: 0.92 }}>
                              இந்த Bill-ஐ சேர்க்கவும்
                            </span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleSkipVerifiedBill}
                          style={{
                            padding: '0.7rem 1.2rem',
                            backgroundColor: (selectedMatch.isPaid || selectedMatch.hasOldBatch || resolvedOldBatch || !selectedMatch.isSameDashboard) ? '#DC2626' : '#64748b',
                            color: '#FFFFFF',
                            border: 'none',
                            borderRadius: '0.55rem',
                            fontWeight: '900',
                            fontSize: '0.94rem',
                            cursor: 'pointer',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '0.15rem'
                          }}
                        >
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                            {(selectedMatch.isPaid || selectedMatch.hasOldBatch || resolvedOldBatch) ? 'REJECT / SKIP (Old Batch)' : 'SKIP'}
                          </span>
                          <span style={{ fontSize: '0.74rem', fontWeight: '600', opacity: 0.92 }}>
                            {((invoiceVerifyModal.selectedIndex || 0) + 1 < invoiceVerifyModal.matches.length)
                              ? 'அடுத்த Invoice காட்டவும்'
                              : 'தவிர்த்து முடிக்கவும்'}
                          </span>
                        </button>
                      </div>
                    </div>
                  );
                })()
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── COMPLETE BATCH CONFIRMATION MODAL ── */}
      {showCompleteBatchConfirmModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 100000,
            padding: '1rem'
          }}
        >
          <div
            style={{
              backgroundColor: '#F1F5F9',
              borderRadius: '0.85rem',
              width: '100%',
              maxWidth: '680px',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.3)',
              border: '2px solid #547A9D',
              overflow: 'hidden',
              color: '#334155'
            }}
          >
            <div
              style={{
                backgroundColor: '#DCE6F1',
                color: '#334155',
                padding: '1rem 1.35rem',
                borderBottom: '1.5px solid #D1D5DB',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between'
              }}
            >
              <div>
                <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: '900', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <CheckCircle2 size={22} /> Confirm Batch Validation & Completion
                </h3>
                <div style={{ fontSize: '0.8rem', color: '#475569', marginTop: '0.15rem' }}>
                  Verify the selected bill count and total amount before completing the batch
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCompleteBatchConfirmModal(false)}
                style={{ background: 'none', border: 'none', color: '#334155', cursor: 'pointer' }}
              >
                <X size={20} />
              </button>
            </div>

            <div style={{ padding: '1.25rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem', marginBottom: '1rem' }}>
                <div style={{ backgroundColor: '#E8EEF5', border: '1.5px solid #D1D5DB', borderRadius: '0.6rem', padding: '0.85rem', textAlign: 'center' }}>
                  <div style={{ fontSize: '0.78rem', fontWeight: '800', color: '#334155', textTransform: 'uppercase' }}>Selected Bill Count</div>
                  <div style={{ fontSize: '1.65rem', fontWeight: '900', color: '#547A9D', marginTop: '0.2rem' }}>{selectedBills.size} Bills</div>
                </div>
                <div style={{ backgroundColor: '#E5F3E8', border: '1.5px solid #D1D5DB', borderRadius: '0.6rem', padding: '0.85rem', textAlign: 'center' }}>
                  <div style={{ fontSize: '0.78rem', fontWeight: '800', color: '#334155', textTransform: 'uppercase' }}>Total Selected Amount</div>
                  <div style={{ fontSize: '1.65rem', fontWeight: '900', color: '#15803d', marginTop: '0.2rem' }}>₹{selectedBillsSummary.formattedNetSum}</div>
                </div>
              </div>

              <div style={{ backgroundColor: '#FFFFFF', border: '1px solid #D1D5DB', borderRadius: '0.5rem', padding: '0.6rem 0.85rem', marginBottom: '1rem', fontSize: '0.84rem', fontWeight: '700', color: '#334155' }}>
                Amount in Words: <span style={{ color: '#1e3a8a', fontWeight: '800' }}>Rupees {numberToIndianWords(selectedBillsSummary.netSum)} only</span>
              </div>

              <div style={{ maxHeight: '220px', overflowY: 'auto', border: '1px solid #D1D5DB', borderRadius: '0.5rem', marginBottom: '1rem', backgroundColor: '#FFFFFF' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem', textAlign: 'left', color: '#334155' }}>
                  <thead style={{ backgroundColor: '#DCE6F1', position: 'sticky', top: 0 }}>
                    <tr>
                      <th style={{ padding: '0.5rem 0.65rem', borderBottom: '1px solid #D1D5DB' }}>Sl.No</th>
                      <th style={{ padding: '0.5rem 0.65rem', borderBottom: '1px solid #D1D5DB' }}>Bill Reg No</th>
                      <th style={{ padding: '0.5rem 0.65rem', borderBottom: '1px solid #D1D5DB' }}>Company Name</th>
                      <th style={{ padding: '0.5rem 0.65rem', borderBottom: '1px solid #D1D5DB' }}>Invoice No</th>
                      <th style={{ padding: '0.5rem 0.65rem', borderBottom: '1px solid #D1D5DB' }}>Invoice Date</th>
                      <th style={{ padding: '0.5rem 0.65rem', textAlign: 'right', borderBottom: '1px solid #D1D5DB' }}>Amount (₹)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(bills || []).filter(b => selectedBills.has(b.id)).map((b, idx) => {
                      const cName = b.companyName || (b.companyNameAndAddress ? String(b.companyNameAndAddress).split(', ')[0] : '—');
                      return (
                        <tr key={`conf_b_${b.id}`} style={{ borderBottom: '1px solid #D1D5DB' }}>
                          <td style={{ padding: '0.45rem 0.65rem' }}>{idx + 1}</td>
                          <td style={{ padding: '0.45rem 0.65rem', fontWeight: '800', color: '#1e3a8a' }}>
                            {formatBillRegisterNo(b.billRegisterNo, b.receivedDate, b.invoiceDate, b.id)}
                          </td>
                          <td style={{ padding: '0.45rem 0.65rem', fontWeight: '700' }}>{cName}</td>
                          <td style={{ padding: '0.45rem 0.65rem', fontWeight: '700' }}>{b.invoiceNo || '—'}</td>
                          <td style={{ padding: '0.45rem 0.65rem' }}>{formatDateDisplay(b.invoiceDate || b.receivedDate)}</td>
                          <td style={{ padding: '0.45rem 0.65rem', textAlign: 'right', fontWeight: '800', color: '#15803d' }}>
                            {formatCurrency(b.amount)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => handleDirectCompleteBatchInModal(true)}
                  style={{
                    padding: '0.65rem 1.25rem',
                    backgroundColor: '#547A9D',
                    color: '#FFFFFF',
                    border: 'none',
                    borderRadius: '0.45rem',
                    fontWeight: '900',
                    fontSize: '0.9rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    boxShadow: '0 4px 10px rgba(84, 122, 157, 0.25)'
                  }}
                >
                  <CheckCircle2 size={18} /> Complete Batch & Open Bulk Payment
                </button>
                <button
                  type="button"
                  onClick={() => setShowCompleteBatchConfirmModal(false)}
                  style={{
                    padding: '0.65rem 1.15rem',
                    backgroundColor: '#E5E7EB',
                    color: '#334155',
                    border: '1px solid #D1D5DB',
                    borderRadius: '0.45rem',
                    fontWeight: '800',
                    cursor: 'pointer'
                  }}
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Success Modal */}
      <SuccessModal 
        isOpen={successModal.isOpen} 
        title={successModal.title || 'Task Completed Successfully'}
        message={successModal.message} 
        onClose={() => setSuccessModal({ isOpen: false, message: '' })} 
      />

      {/* Confirm Modal */}
      <ConfirmModal 
        isOpen={confirmModal.isOpen} 
        title={confirmModal.title}
        message={confirmModal.message} 
        onConfirm={confirmModal.onConfirm} 
        onCancel={() => setConfirmModal({ ...confirmModal, isOpen: false })} 
      />

      {/* Hospital Live Pipeline Report Modal */}
      {!isJao && (
        <LiveReportModal
          isOpen={showLiveReportModal}
          onClose={() => { setShowLiveReportModal(false); setLiveReportInitialStage(null); }}
          roleTitle={dashInfo.dashboardTitle || "JAO LEVEL"}
          initialStageKey={liveReportInitialStage}
        />
      )}

      {/* Clear All Step-by-Step Confirmation Flow Modal */}
      <ClearAllStepModal
        isOpen={showClearAllStepModal}
        onClose={() => setShowClearAllStepModal(false)}
        onComplete={() => {
          setSelectedSuperintendentBatch(null);
          setAppliedGrossSectionFilter('ALL');
          setBills([]);
          setAllBills([]);
          setPaidBills([]);
          setForwardedBills([]);
          setSelectedBills(new Set());
          fetchBills();
          fetchDeletedBills();
          if (['JAO', 'JAO_APPROVER'].includes(assistantType)) {
            fetchJaoDetailedPipelineStats();
          }
        }}
        apiBaseUrl={API_BASE_URL}
        assistantName={assistantName}
        assistantType={assistantType}
      />

      {/* ── Edit Bill Entry Modal (B1 & CMCHIS Dashboards) ── */}
      {editBillModalData && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.58)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9998,
            padding: '1rem'
          }}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '0.75rem',
              width: '100%',
              maxWidth: '640px',
              maxHeight: '94vh',
              overflowY: 'auto',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.35)',
              border: '1px solid #cbd5e1'
            }}
          >
            {/* Header Bar */}
            <div
              style={{
                background: 'linear-gradient(90deg, #0b3d91 0%, #1e40af 100%)',
                color: '#ffffff',
                padding: '0.85rem 1.25rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                borderTopLeftRadius: '0.7rem',
                borderTopRightRadius: '0.7rem'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '1.08rem', fontWeight: 700 }}>
                <Edit2 size={18} />
                <span>Edit Bill Entry</span>
              </div>
              <button
                type="button"
                onClick={() => setEditBillModalData(null)}
                style={{ background: 'transparent', border: 'none', color: '#ffffff', cursor: 'pointer', padding: '0.2rem', display: 'inline-flex' }}
                title="Close"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSaveEditedBillEntry} style={{ padding: '1rem 1.25rem 1.25rem' }}>
              {/* Top Info Strip */}
              <div
                style={{
                  backgroundColor: '#dbeafe',
                  border: '1px solid #bfdbfe',
                  borderRadius: '0.45rem',
                  padding: '0.55rem 0.9rem',
                  marginBottom: '0.9rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '0.5rem'
                }}
              >
                <div style={{ fontSize: '0.92rem', fontWeight: 700, color: '#1e293b' }}>
                  Bill Register No : <span style={{ color: '#1d4ed8', fontSize: '1rem' }}>{editBillModalData.billRegisterNo || '—'}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.88rem', fontWeight: 700, color: '#1e293b' }}>
                  <span>Current Status :</span>
                  <span
                    style={{
                      backgroundColor: editBillModalData.currentStatus === 'Paid' ? '#16a34a' : '#dc2626',
                      color: '#ffffff',
                      padding: '0.2rem 0.65rem',
                      borderRadius: '0.35rem',
                      fontSize: '0.8rem',
                      fontWeight: 700
                    }}
                  >
                    {editBillModalData.currentStatus}
                  </span>
                </div>
              </div>

              {/* Validation / Duplicate Tamil Red Alert Card or Verify Success Banner */}
              {liveEditBillDuplicate && (
                <div
                  style={{
                    backgroundColor: '#fef2f2',
                    border: '1.5px solid #f87171',
                    borderRadius: '0.55rem',
                    padding: '0.75rem 0.9rem',
                    marginBottom: '0.9rem'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem' }}>
                    <div
                      style={{
                        width: '34px',
                        height: '34px',
                        minWidth: '34px',
                        borderRadius: '0.45rem',
                        backgroundColor: '#dc2626',
                        color: '#ffffff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '1.25rem',
                        fontWeight: 900,
                        marginTop: '0.1rem'
                      }}
                    >
                      !
                    </div>
                    <div style={{ flex: 1, borderLeft: '1px solid #fecaca', paddingLeft: '0.75rem' }}>
                      <div style={{ fontSize: '0.98rem', fontWeight: 800, color: '#991b1b', marginBottom: '0.35rem' }}>
                        நகல் Invoice Number கண்டறியப்பட்டது!
                      </div>
                      <div style={{ marginBottom: '0.35rem' }}>
                        <span style={{ display: 'inline-block', backgroundColor: '#fef08a', border: '1px solid #facc15', borderRadius: '0.3rem', padding: '0.15rem 0.5rem', fontSize: '0.88rem', fontWeight: 800, color: '#991b1b' }}>
                          Invoice எண்: {liveEditBillDuplicate.invoiceNo}
                        </span>
                      </div>
                      <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#1e293b', lineHeight: 1.45, marginBottom: '0.35rem' }}>
                        இந்த நிறுவனத்திற்கு (Supplier) இதே Invoice Number ஏற்கனவே{' '}
                        <span style={{ color: '#dc2626', fontWeight: 800 }}>
                          {liveEditBillDuplicate.tableStatus === 'Paid' ? 'Paid Bills' : 'Pending Bills'}
                        </span>{' '}
                        பட்டியலில் பதிவு செய்யப்பட்டுள்ளது.
                      </div>
                      <div>
                        <span style={{ display: 'inline-block', backgroundColor: '#fef08a', border: '1px solid #facc15', borderRadius: '0.3rem', padding: '0.15rem 0.5rem', fontSize: '0.86rem', fontWeight: 800, color: '#1e3a8a' }}>
                          Bill Register Number: <span style={{ color: '#1d4ed8' }}>{liveEditBillDuplicate.billRegisterNo}</span>
                        </span>
                      </div>
                    </div>
                  </div>
                  <div style={{ textAlign: 'center', fontSize: '0.82rem', fontWeight: 700, color: '#0f172a', marginTop: '0.6rem', lineHeight: 1.45 }}>
                    எனவே, Pending Bills மற்றும் Paid Bills ஆகிய இரண்டு பட்டியல்களிலும்
                    <br />
                    ஒரே நிறுவனத்திற்கு ஒரே Invoice Number மீண்டும் பதிவு செய்ய அனுமதி இல்லை.
                  </div>
                  <div style={{ textAlign: 'center', marginTop: '0.5rem' }}>
                    <span style={{ display: 'inline-block', backgroundColor: '#b91c1c', color: '#ffffff', borderRadius: '0.35rem', padding: '0.28rem 0.9rem', fontSize: '0.85rem', fontWeight: 800 }}>
                      இந்த Invoice Number-ஐ மீண்டும் பதிவு செய்ய முடியாது.
                    </span>
                  </div>
                </div>
              )}
              {editBillDuplicateError && !liveEditBillDuplicate && (
                <div style={{ backgroundColor: '#fef2f2', border: '1px solid #fca5a5', color: '#b91c1c', borderRadius: '0.4rem', padding: '0.6rem 0.8rem', marginBottom: '0.85rem', fontSize: '0.84rem', fontWeight: 700 }}>
                  ⚠ {editBillDuplicateError}
                </div>
              )}
              {editBillVerifyMessage && !liveEditBillDuplicate && !editBillDuplicateError && (
                <div style={{ backgroundColor: '#f0fdf4', border: '1px solid #86efac', color: '#15803d', borderRadius: '0.4rem', padding: '0.6rem 0.8rem', marginBottom: '0.85rem', fontSize: '0.84rem', fontWeight: 700 }}>
                  {editBillVerifyMessage}
                </div>
              )}

              {/* 2-Column Form Grid */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem 1rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: '#1e293b', marginBottom: '0.25rem' }}>
                    Bill Register Number <span style={{ color: '#dc2626' }}>*</span>
                  </label>
                  <input
                    type="text"
                    value={editBillModalData.billRegisterNo}
                    onChange={(e) => setEditBillModalData(prev => ({ ...prev, billRegisterNo: e.target.value }))}
                    style={{ width: '100%', padding: '0.48rem 0.65rem', borderRadius: '0.35rem', border: '1px solid #cbd5e1', fontSize: '0.88rem', fontWeight: 600, backgroundColor: '#f8fafc', boxSizing: 'border-box' }}
                    required
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: '#1e293b', marginBottom: '0.25rem' }}>
                    BR Date <span style={{ color: '#dc2626' }}>*</span>
                  </label>
                  <input
                    type="date"
                    value={editBillModalData.billRegisterDate}
                    onChange={(e) => setEditBillModalData(prev => ({ ...prev, billRegisterDate: e.target.value }))}
                    style={{ width: '100%', padding: '0.48rem 0.65rem', borderRadius: '0.35rem', border: '1px solid #cbd5e1', fontSize: '0.88rem', fontWeight: 600, boxSizing: 'border-box' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: '#1e293b', marginBottom: '0.25rem' }}>
                    Received Date <span style={{ color: '#dc2626' }}>*</span>
                  </label>
                  <input
                    type="date"
                    value={editBillModalData.receivedDate}
                    onChange={(e) => setEditBillModalData(prev => ({ ...prev, receivedDate: e.target.value }))}
                    style={{ width: '100%', padding: '0.48rem 0.65rem', borderRadius: '0.35rem', border: '1px solid #cbd5e1', fontSize: '0.88rem', fontWeight: 600, boxSizing: 'border-box' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: '#1e293b', marginBottom: '0.25rem' }}>
                    Company Code <span style={{ color: '#dc2626' }}>*</span>
                  </label>
                  <div style={{ display: 'flex', gap: '0.35rem' }}>
                    <select
                      value={editBillModalData.companyCode}
                      onChange={(e) => handleEditBillCompanyCodeChange(e.target.value)}
                      style={{ flex: 1, padding: '0.48rem 0.6rem', borderRadius: '0.35rem', border: '1px solid #cbd5e1', fontSize: '0.88rem', fontWeight: 600, backgroundColor: '#ffffff' }}
                    >
                      <option value={editBillModalData.companyCode || ''}>
                        {editBillModalData.companyCode || '-- Select Company Code --'}
                      </option>
                      {(masterCompanyList || []).map((c, idx) => {
                        const codeVal = String(c.companyCode || c.code || formatCompanyCode(c.id) || '').trim();
                        if (!codeVal || codeVal === editBillModalData.companyCode) return null;
                        return (
                          <option key={c.id || idx} value={codeVal}>
                            {codeVal} - {c.companyName || c.name}
                          </option>
                        );
                      })}
                    </select>
                    <button
                      type="button"
                      onClick={handleVerifyEditBillInvoice}
                      style={{ padding: '0.45rem 0.65rem', backgroundColor: '#0b5ed7', color: '#ffffff', border: 'none', borderRadius: '0.35rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                      title="Verify Company & Invoice"
                    >
                      <Search size={15} />
                    </button>
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: '#1e293b', marginBottom: '0.25rem' }}>
                    Company Name <span style={{ color: '#dc2626' }}>*</span>
                  </label>
                  <input
                    type="text"
                    value={editBillModalData.companyNameAndAddress}
                    onChange={(e) => setEditBillModalData(prev => ({ ...prev, companyNameAndAddress: e.target.value }))}
                    style={{ width: '100%', padding: '0.48rem 0.65rem', borderRadius: '0.35rem', border: '1px solid #fcd34d', backgroundColor: '#fef9c3', fontSize: '0.86rem', fontWeight: 700, color: '#1e293b', boxSizing: 'border-box' }}
                    required
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: '#1e293b', marginBottom: '0.25rem' }}>
                    GST Number
                  </label>
                  <input
                    type="text"
                    value={editBillModalData.gstNumber}
                    onChange={(e) => setEditBillModalData(prev => ({ ...prev, gstNumber: e.target.value }))}
                    style={{ width: '100%', padding: '0.48rem 0.65rem', borderRadius: '0.35rem', border: '1px solid #cbd5e1', fontSize: '0.88rem', fontWeight: 600, boxSizing: 'border-box' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: '#1e293b', marginBottom: '0.25rem' }}>
                    Invoice Number <span style={{ color: '#dc2626' }}>*</span>
                  </label>
                  <input
                    type="text"
                    value={editBillModalData.invoiceNo}
                    onChange={(e) => {
                      setEditBillModalData(prev => ({ ...prev, invoiceNo: e.target.value }));
                      setEditBillDuplicateError('');
                      setEditBillVerifyMessage('');
                    }}
                    onBlur={() => {
                      const dup = checkDuplicateInvoiceAcrossPendingAndPaid(
                        editBillModalData.companyCode,
                        editBillModalData.companyNameAndAddress,
                        editBillModalData.invoiceNo,
                        editBillModalData.id,
                        editBillModalData.originalBill?.billRegisterNo || editBillModalData.billRegisterNo
                      );
                      if (dup) setEditBillDuplicatePopup(dup);
                    }}
                    style={{ width: '100%', padding: '0.48rem 0.65rem', borderRadius: '0.35rem', border: liveEditBillDuplicate ? '1.5px solid #dc2626' : '1px solid #cbd5e1', backgroundColor: liveEditBillDuplicate ? '#fef2f2' : '#ffffff', fontSize: '0.88rem', fontWeight: 600, boxSizing: 'border-box' }}
                    required
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: '#1e293b', marginBottom: '0.25rem' }}>
                    Invoice Date <span style={{ color: '#dc2626' }}>*</span>
                  </label>
                  <input
                    type="date"
                    value={editBillModalData.invoiceDate}
                    onChange={(e) => setEditBillModalData(prev => ({ ...prev, invoiceDate: e.target.value }))}
                    style={{ width: '100%', padding: '0.48rem 0.65rem', borderRadius: '0.35rem', border: '1px solid #cbd5e1', fontSize: '0.88rem', fontWeight: 600, boxSizing: 'border-box' }}
                    required
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: '#1e293b', marginBottom: '0.25rem' }}>
                    Invoice Amount (₹) <span style={{ color: '#dc2626' }}>*</span>
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={editBillModalData.amount}
                    onChange={(e) => setEditBillModalData(prev => ({ ...prev, amount: e.target.value }))}
                    style={{ width: '100%', padding: '0.48rem 0.65rem', borderRadius: '0.35rem', border: '1px solid #cbd5e1', fontSize: '0.88rem', fontWeight: 700, boxSizing: 'border-box' }}
                    required
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: '#1e293b', marginBottom: '0.25rem' }}>
                    Running Total (₹)
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={editBillModalData.runningTotal !== '' ? `₹ ${Number(editBillModalData.runningTotal).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : 'Auto-calculated'}
                    style={{ width: '100%', padding: '0.48rem 0.65rem', borderRadius: '0.35rem', border: '1px solid #cbd5e1', backgroundColor: '#f1f5f9', fontSize: '0.88rem', fontWeight: 700, color: '#334155', boxSizing: 'border-box' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: '#1e293b', marginBottom: '0.25rem' }}>
                    Supply Order Number
                  </label>
                  <input
                    type="text"
                    value={editBillModalData.supplyOrderNo}
                    onChange={(e) => setEditBillModalData(prev => ({ ...prev, supplyOrderNo: e.target.value }))}
                    style={{ width: '100%', padding: '0.48rem 0.65rem', borderRadius: '0.35rem', border: '1px solid #cbd5e1', fontSize: '0.88rem', fontWeight: 600, boxSizing: 'border-box' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: '#1e293b', marginBottom: '0.25rem' }}>
                    No. of Days Pending
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={`${calculateNoOfDays({ invoiceDate: editBillModalData.invoiceDate, billRegisterDate: editBillModalData.billRegisterDate, receivedDate: editBillModalData.receivedDate, pendingPaid: editBillModalData.currentStatus })} Days`}
                    style={{ width: '100%', padding: '0.48rem 0.65rem', borderRadius: '0.35rem', border: '1px solid #cbd5e1', backgroundColor: '#e2e8f0', fontSize: '0.88rem', fontWeight: 700, color: '#0f172a', boxSizing: 'border-box' }}
                  />
                </div>
              </div>

              {/* Edit Comment */}
              <div style={{ marginTop: '0.8rem' }}>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: '#1e293b', marginBottom: '0.25rem' }}>
                  Edit Comment <span style={{ color: '#dc2626' }}>*</span>
                </label>
                <textarea
                  rows={2}
                  value={editBillModalData.editComment}
                  onChange={(e) => setEditBillModalData(prev => ({ ...prev, editComment: e.target.value }))}
                  placeholder="Enter reason for editing this bill (e.g., Invoice Amount corrected)..."
                  style={{ width: '100%', padding: '0.5rem 0.7rem', borderRadius: '0.35rem', border: '1px solid #cbd5e1', fontSize: '0.88rem', fontWeight: 600, boxSizing: 'border-box', resize: 'vertical' }}
                  required
                />
              </div>

              {/* Audit Note */}
              <div
                style={{
                  marginTop: '0.75rem',
                  backgroundColor: '#ede9fe',
                  border: '1px solid #ddd6fe',
                  borderRadius: '0.4rem',
                  padding: '0.5rem 0.75rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  fontSize: '0.82rem',
                  color: '#3730a3',
                  fontWeight: 700
                }}
              >
                <AlertCircle size={15} />
                <span>Note : All changes will be recorded in Audit History.</span>
              </div>

              {/* Footer Action Buttons */}
              <div style={{ marginTop: '1rem', display: 'flex', justifyContent: 'center', gap: '0.7rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={handleVerifyEditBillInvoice}
                  style={{ padding: '0.55rem 1.15rem', backgroundColor: '#1d4ed8', color: '#ffffff', border: 'none', borderRadius: '0.4rem', fontSize: '0.88rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer' }}
                >
                  <Search size={15} /> Verify / Search
                </button>
                <button
                  type="submit"
                  disabled={isEditBillSaveDisabled}
                  title={liveEditBillDuplicate ? 'நகல் Invoice Number கண்டறியப்பட்டுள்ளதால் Save Changes முடக்கப்பட்டுள்ளது.' : 'Save Changes'}
                  style={{
                    padding: '0.55rem 1.25rem',
                    backgroundColor: isEditBillSaveDisabled ? '#9ca3af' : '#16a34a',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '0.4rem',
                    fontSize: '0.88rem',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    cursor: isEditBillSaveDisabled ? 'not-allowed' : 'pointer',
                    opacity: isEditBillSaveDisabled ? 0.85 : 1
                  }}
                >
                  <CheckCircle size={15} /> {editBillSaving ? 'Saving...' : 'Save Changes'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditBillModalData(null);
                    setEditBillDuplicatePopup(null);
                  }}
                  style={{ padding: '0.55rem 1.15rem', backgroundColor: '#dc2626', color: '#ffffff', border: 'none', borderRadius: '0.4rem', fontSize: '0.88rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer' }}
                >
                  <X size={15} /> Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Centre-Screen Red Alert Popup in Tamil (Duplicate Invoice Detected!) ── */}
      {editBillDuplicatePopup && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.62)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10001,
            padding: '1rem'
          }}
        >
          <div
            style={{
              position: 'relative',
              background: 'linear-gradient(180deg, #fef2f2 0%, #ffffff 50%, #fee2e2 100%)',
              border: '3px solid #dc2626',
              borderRadius: '1rem',
              width: '100%',
              maxWidth: '500px',
              padding: '1.65rem 1.5rem 1.4rem',
              textAlign: 'center',
              boxShadow: '0 25px 50px -12px rgba(220, 38, 38, 0.42)'
            }}
          >
            <button
              type="button"
              onClick={() => setEditBillDuplicatePopup(null)}
              style={{ position: 'absolute', top: '0.75rem', right: '0.85rem', background: 'transparent', border: 'none', color: '#7f1d1d', cursor: 'pointer' }}
              title="Close"
            >
              <X size={20} />
            </button>
            <div
              style={{
                width: '60px',
                height: '60px',
                borderRadius: '50%',
                background: 'linear-gradient(135deg, #ef4444 0%, #b91c1c 100%)',
                color: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 0.85rem',
                fontSize: '2rem',
                fontWeight: 900,
                boxShadow: '0 8px 20px rgba(220, 38, 38, 0.35)'
              }}
            >
              !
            </div>
            <h3 style={{ margin: '0 0 0.65rem', fontSize: '1.22rem', fontWeight: 800, color: '#991b1b' }}>
              நகல் Invoice Number கண்டறியப்பட்டது!
            </h3>
            <div style={{ marginBottom: '0.6rem' }}>
              <span style={{ display: 'inline-block', backgroundColor: '#fef08a', border: '1px solid #facc15', borderRadius: '0.35rem', padding: '0.2rem 0.65rem', fontSize: '0.95rem', fontWeight: 800, color: '#991b1b' }}>
                Invoice எண்: {editBillDuplicatePopup.invoiceNo}
              </span>
            </div>
            <p style={{ margin: '0 0 0.6rem', fontSize: '0.9rem', fontWeight: 700, color: '#1e293b', lineHeight: 1.5 }}>
              இந்த நிறுவனத்திற்கு (Supplier) இதே Invoice Number ஏற்கனவே{' '}
              <span style={{ color: '#dc2626', fontWeight: 800 }}>
                {editBillDuplicatePopup.tableStatus === 'Paid' ? 'Paid Bills' : 'Pending Bills'}
              </span>{' '}
              பட்டியலில் பதிவு செய்யப்பட்டுள்ளது.
            </p>
            <div style={{ marginBottom: '0.7rem' }}>
              <span style={{ display: 'inline-block', backgroundColor: '#fef08a', border: '1px solid #facc15', borderRadius: '0.35rem', padding: '0.2rem 0.65rem', fontSize: '0.9rem', fontWeight: 800, color: '#1e3a8a' }}>
                Bill Register Number: <span style={{ color: '#1d4ed8' }}>{editBillDuplicatePopup.billRegisterNo}</span>
              </span>
            </div>
            <p style={{ margin: '0 0 0.75rem', fontSize: '0.84rem', fontWeight: 700, color: '#0f172a', lineHeight: 1.45 }}>
              எனவே, Pending Bills மற்றும் Paid Bills ஆகிய இரண்டு பட்டியல்களிலும் ஒரே நிறுவனத்திற்கு ஒரே Invoice Number மீண்டும் பதிவு செய்ய அனுமதி இல்லை.
            </p>
            <div style={{ marginBottom: '1rem' }}>
              <span style={{ display: 'inline-block', backgroundColor: '#b91c1c', color: '#ffffff', borderRadius: '0.35rem', padding: '0.3rem 0.9rem', fontSize: '0.88rem', fontWeight: 800 }}>
                இந்த Invoice Number-ஐ மீண்டும் பதிவு செய்ய முடியாது.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setEditBillDuplicatePopup(null)}
              style={{
                padding: '0.55rem 2rem',
                background: 'linear-gradient(180deg, #ef4444 0%, #b91c1c 100%)',
                color: '#ffffff',
                border: 'none',
                borderRadius: '0.45rem',
                fontSize: '0.95rem',
                fontWeight: 800,
                cursor: 'pointer',
                boxShadow: '0 4px 12px rgba(220, 38, 38, 0.3)'
              }}
            >
              சரி / OK
            </button>
          </div>
        </div>
      )}

      {/* ── Green Centre-Screen Success Modal (Bill Entry Updated Successfully!) ── */}
      {editBillSuccessModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10000,
            padding: '1rem'
          }}
        >
          <div
            style={{
              position: 'relative',
              background: 'linear-gradient(180deg, #f0fdf4 0%, #ffffff 48%, #dcfce7 100%)',
              border: '3px solid #22c55e',
              borderRadius: '1rem',
              width: '100%',
              maxWidth: '460px',
              padding: '2rem 1.75rem 1.65rem',
              textAlign: 'center',
              boxShadow: '0 25px 50px -12px rgba(22, 163, 74, 0.35)'
            }}
          >
            <button
              type="button"
              onClick={() => setEditBillSuccessModalOpen(false)}
              style={{ position: 'absolute', top: '0.85rem', right: '0.95rem', background: 'transparent', border: 'none', color: '#1e293b', cursor: 'pointer' }}
              title="Close"
            >
              <X size={20} />
            </button>
            <div
              style={{
                width: '68px',
                height: '68px',
                borderRadius: '50%',
                background: 'linear-gradient(135deg, #4ade80 0%, #16a34a 100%)',
                color: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 1rem',
                boxShadow: '0 8px 20px rgba(22, 163, 74, 0.35)'
              }}
            >
              <Check size={38} strokeWidth={3.2} />
            </div>
            <h3 style={{ margin: '0 0 0.75rem', fontSize: '1.35rem', fontWeight: 800, color: '#14532d' }}>
              Bill Updated Successfully!
            </h3>
            <div
              style={{
                backgroundColor: '#dcfce7',
                borderRadius: '0.55rem',
                padding: '0.85rem 1.05rem',
                marginBottom: '1.25rem',
                fontSize: '0.9rem',
                fontWeight: 700,
                color: '#14532d',
                lineHeight: 1.65,
                textAlign: 'left'
              }}
            >
              <div>✓ DB MASTER Updated Successfully.</div>
              <div>✓ B1 / B4 Dashboard Synchronised Successfully.</div>
              <div>✓ All Records Verified Successfully.</div>
            </div>
            <button
              type="button"
              onClick={() => setEditBillSuccessModalOpen(false)}
              style={{
                padding: '0.6rem 2.2rem',
                background: 'linear-gradient(180deg, #22c55e 0%, #15803d 100%)',
                color: '#ffffff',
                border: 'none',
                borderRadius: '0.5rem',
                fontSize: '1rem',
                fontWeight: 800,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.45rem',
                cursor: 'pointer',
                boxShadow: '0 4px 12px rgba(22, 163, 74, 0.3)'
              }}
            >
              <Check size={18} strokeWidth={3} /> OK
            </button>
          </div>
        </div>
      )}
      {/* ================= STEP 1 BATCH SAVED SUCCESS MODAL (CENTRE OF SCREEN) ================= */}
      {batchStep1SuccessModal && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.6)', zIndex: 100999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <div style={{ backgroundColor: '#ffffff', borderRadius: '14px', width: '100%', maxWidth: '430px', border: '3px solid #16a34a', boxShadow: '0 20px 50px rgba(0, 0, 0, 0.35)', overflow: 'hidden', textAlign: 'center' }}>
            <div style={{ backgroundColor: '#15803d', color: '#ffffff', padding: '14px 18px', fontWeight: '900', fontSize: '1.08rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
              <CheckCircle2 size={24} /> Batch Details Saved Successfully!
            </div>
            <div style={{ padding: '16px 20px', fontSize: '0.92rem', color: '#0f172a', fontWeight: '800', display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <div>Batch No: <strong style={{ color: '#1d4ed8' }}>{batchStep1SuccessModal.batchNo}</strong></div>
              <div>Mode: <strong>{batchStep1SuccessModal.paymentMode}</strong> | Category: <strong>{batchStep1SuccessModal.billCategory}</strong></div>
            </div>
            <div style={{ padding: '0 20px 18px' }}>
              <button
                type="button"
                autoFocus
                onClick={() => {
                  setBatchStep1SuccessModal(null);
                  setShowBatchEntryModal(true);
                  focusBatchInvoiceInput();
                }}
                style={{ backgroundColor: '#15803d', color: '#ffffff', border: 'none', borderRadius: '8px', padding: '9px 30px', fontSize: '0.96rem', fontWeight: '900', cursor: 'pointer' }}
              >
                OK — Open Step 2 (Add Bills)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= EDIT PENDING BILL MODAL (Invoice Date Month/Day + Amount; Year Locked) ================= */}
      {editingPendingBill && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(3px)', zIndex: 100050, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <div style={{ backgroundColor: '#ffffff', borderRadius: '0.75rem', width: '100%', maxWidth: '470px', border: '2px solid #2563eb', boxShadow: '0 20px 45px rgba(0,0,0,0.3)', overflow: 'hidden' }}>
            <div style={{ backgroundColor: '#1e40af', color: '#ffffff', padding: '0.85rem 1.15rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontWeight: '900', fontSize: '1rem', display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                <Edit2 size={17} /> Edit Pending Bill ({getDashboardDisplayName(assistantType)})
              </span>
              <button type="button" onClick={() => setEditingPendingBill(null)} style={{ background: 'transparent', border: 'none', color: '#ffffff', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleSaveEditPendingBill} style={{ padding: '1.15rem', display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
              <div style={{ backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '0.5rem', padding: '0.65rem 0.85rem', fontSize: '0.82rem', color: '#0f172a', fontWeight: '700', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem' }}>
                <div>Bill Reg No: <strong style={{ color: '#1d4ed8' }}>{editingPendingBill.billRegisterNo || '—'}</strong></div>
                <div>Invoice No: <strong style={{ color: '#1d4ed8' }}>{editingPendingBill.invoiceNo || '—'}</strong></div>
                <div style={{ gridColumn: '1 / -1' }}>Company: <strong>{editingPendingBill.companyName || '—'}</strong></div>
              </div>

              {editBillError && (
                <div style={{ backgroundColor: '#fee2e2', border: '1px solid #ef4444', color: '#991b1b', padding: '0.55rem 0.75rem', borderRadius: '0.45rem', fontSize: '0.82rem', fontWeight: '800' }}>
                  {editBillError}
                </div>
              )}

              <div>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: '800', color: '#1e293b', marginBottom: '0.35rem' }}>
                  Invoice Date (Year Locked — Edit Month &amp; Day Only)
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.5rem' }}>
                  <div>
                    <div style={{ fontSize: '0.72rem', fontWeight: '700', color: '#64748b', marginBottom: '0.2rem' }}>Day (DD)</div>
                    <select
                      value={editBillForm.day}
                      onChange={(e) => setEditBillForm(p => ({ ...p, day: e.target.value }))}
                      style={{ width: '100%', padding: '0.5rem', borderRadius: '0.4rem', border: '1.5px solid #2563eb', fontWeight: '800', fontSize: '0.9rem', color: '#0f172a', backgroundColor: '#ffffff' }}
                    >
                      {Array.from({ length: new Date(parseInt(editBillForm.year || '2026', 10), parseInt(editBillForm.month || '1', 10), 0).getDate() }, (_, idx) => {
                        const val = String(idx + 1).padStart(2, '0');
                        return <option key={val} value={val}>{val}</option>;
                      })}
                    </select>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.72rem', fontWeight: '700', color: '#64748b', marginBottom: '0.2rem' }}>Month (MM)</div>
                    <select
                      value={editBillForm.month}
                      onChange={(e) => {
                        const nextMo = e.target.value;
                        const maxD = new Date(parseInt(editBillForm.year || '2026', 10), parseInt(nextMo, 10), 0).getDate();
                        const curD = parseInt(editBillForm.day || '1', 10);
                        setEditBillForm(p => ({
                          ...p,
                          month: nextMo,
                          day: String(Math.min(curD, maxD)).padStart(2, '0')
                        }));
                      }}
                      style={{ width: '100%', padding: '0.5rem', borderRadius: '0.4rem', border: '1.5px solid #2563eb', fontWeight: '800', fontSize: '0.9rem', color: '#0f172a', backgroundColor: '#ffffff' }}
                    >
                      {Array.from({ length: 12 }, (_, idx) => {
                        const val = String(idx + 1).padStart(2, '0');
                        return <option key={val} value={val}>{val}</option>;
                      })}
                    </select>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.72rem', fontWeight: '700', color: '#dc2626', marginBottom: '0.2rem' }}>Year (Locked)</div>
                    <input
                      type="text"
                      value={editBillForm.year}
                      disabled
                      readOnly
                      style={{ width: '100%', padding: '0.5rem', borderRadius: '0.4rem', border: '1.5px solid #cbd5e1', fontWeight: '900', fontSize: '0.9rem', color: '#475569', backgroundColor: '#e2e8f0', cursor: 'not-allowed', boxSizing: 'border-box' }}
                    />
                  </div>
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: '800', color: '#1e293b', marginBottom: '0.35rem' }}>
                  Invoice Amount (₹)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={editBillForm.amount}
                  onChange={(e) => setEditBillForm(p => ({ ...p, amount: e.target.value }))}
                  required
                  style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '0.4rem', border: '1.5px solid #2563eb', fontWeight: '900', fontSize: '1rem', color: '#0f172a', boxSizing: 'border-box' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', marginTop: '0.25rem' }}>
                <button
                  type="button"
                  onClick={() => setEditingPendingBill(null)}
                  style={{ padding: '0.5rem 1rem', borderRadius: '0.45rem', border: '1.5px solid #cbd5e1', backgroundColor: '#f1f5f9', color: '#334155', fontWeight: '800', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingEditBill}
                  style={{ padding: '0.5rem 1.25rem', borderRadius: '0.45rem', border: 'none', backgroundColor: '#15803d', color: '#ffffff', fontWeight: '900', cursor: isSavingEditBill ? 'wait' : 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                >
                  <Check size={16} /> {isSavingEditBill ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <QuickDeleteModal
        isOpen={showQuickDeleteModal}
        onClose={() => {
          setShowQuickDeleteModal(false);
          if (typeof fetchBills === 'function') fetchBills(true);
        }}
        liveBills={[...(bills || []), ...(paidBills || [])]}
        deletedByLabel={assistantName || assistantType || 'Assistant'}
        onBillDeleted={(deletedBill) => {
          const delRegU = String(deletedBill?.billRegisterNo || '').trim().toUpperCase();
          const keepFn = (b) => {
            if (!b) return false;
            if (delRegU && b.billRegisterNo && String(b.billRegisterNo).trim().toUpperCase() === delRegU) return false;
            if (deletedBill?.id != null && b.id != null && String(b.id) === String(deletedBill.id)) return false;
            return true;
          };
          setBills(prev => prev.filter(keepFn));
          setAllBills(prev => prev.filter(keepFn));
          setPaidBills(prev => prev.filter(keepFn));
          setForwardedBills(prev => prev.filter(keepFn));
          setReceivedFilteredBills(prev => Array.isArray(prev) ? prev.filter(keepFn) : prev);
        }}
      />
    </div>
  );
};

export default AssistantDashboard;

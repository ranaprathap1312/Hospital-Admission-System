import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, FileText, Archive, ClipboardList, Database,
  LogOut, Search, Trash2, Edit3, CheckCircle, AlertTriangle,
  FileSpreadsheet, FileDown, Users, Settings, RefreshCw, BookOpen,
  Calendar, Building2, Briefcase, Layers, Save, RotateCcw, Printer, List, Plus, Eye, X, Upload
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import tnLogo from '../../asserts/tn_logo.jpg';
import CaseSheetReceivedPanel from '../components/recordroom/CaseSheetReceivedPanel';
import CaseSheetIssueReturnPanel from '../components/recordroom/CaseSheetIssueReturnPanel';
import BulkUploadRegisterPanel from '../components/recordroom/BulkUploadRegisterPanel';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'https://api.ghvdm.org';

const DEFAULT_DEPARTMENTS = [
  'Laboratory',
  'Pharmacy',
  'Nursing',
  'Administration',
  'Office',
  'Medical Records',
  'Casualty / Emergency',
  'Operation Theatre',
  'Stores / Central Store',
  'CMCHIS',
  'OPD / IPD',
  'Radiology / X-Ray'
];

const DEFAULT_REGISTERS = [
  'Patient Blood Sample Register',
  'Drug Issue Register',
  'Nursing Duty Register',
  'Attendance Register',
  'Cash Book',
  'Stock Register',
  'In-Patient Admission Register',
  'Out-Patient Register',
  'Birth & Death Register',
  'Bill Register',
  'Despatch Register',
  'Personal Register'
];

const DEFAULT_DESIGNATIONS = [
  'Lab Technician',
  'Pharmacist',
  'Nursing Supdt.',
  'Office Superintendent',
  'Accountant',
  'Junior Administrative Officer',
  'Assistant',
  'Junior Assistant',
  'Record Clerk',
  'Staff Nurse',
  'Medical Officer',
  'Chief Pharmacist'
];

const RETENTION_OPTIONS = [
  '1 Year',
  '3 Years',
  '5 Years',
  '10 Years',
  '15 Years',
  '20 Years',
  'Permanent'
];

const STORAGE_KEYS = {
  ENTRIES: 'ghvdm_rr_register_receiving_entries_v1',
  DEPARTMENTS: 'ghvdm_rr_departments_v1',
  REGISTERS: 'ghvdm_rr_registers_v1',
  AUDIT: 'ghvdm_rr_audit_trails_v2'
};

const formatDateDMY = (val) => {
  if (!val) return '—';
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const [y, m, d] = s.substring(0, 10).split('-');
    return `${d}/${m}/${y}`;
  }
  return s;
};

const computeDestructionDate = (periodTo, retentionPeriod) => {
  const ret = String(retentionPeriod || '').trim();
  if (!ret) return '—';
  if (ret.toLowerCase().includes('permanent') || ret.includes('நிரந்தரம்')) {
    return 'நிரந்தரம் (Permanent)';
  }
  const yearsMatch = ret.match(/(\d+)/);
  if (!yearsMatch) return ret;
  const yrs = parseInt(yearsMatch[1], 10);
  if (!periodTo || !/^\d{4}-\d{2}-\d{2}/.test(String(periodTo))) {
    return `${yrs} ஆண்டுகளுக்குப் பிறகு`;
  }
  const [y, m, d] = String(periodTo).substring(0, 10).split('-').map(Number);
  return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y + yrs}`;
};

const generateNextRefNo = (list) => {
  const year = new Date().getFullYear();
  const prefix = `RR/${year}/`;
  let maxSeq = 0;
  (list || []).forEach((item) => {
    const ref = String(item.refNo || '');
    const match = ref.match(/RR\/\d{4}\/(\d+)/);
    if (match) {
      const n = parseInt(match[1], 10);
      if (!isNaN(n) && n > maxSeq) maxSeq = n;
    }
  });
  return `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;
};

const RecordRoomDashboard = () => {
  const navigate = useNavigate();

  // Default to REGISTER_RECEIVING (Image 2 Design)
  const [activeTab, setActiveTab] = useState('REGISTER_RECEIVING');
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);

  const [entries, setEntries] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.ENTRIES) || '[]');
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });

  const [departments, setDepartments] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.DEPARTMENTS) || 'null');
      return Array.isArray(saved) && saved.length > 0 ? saved : DEFAULT_DEPARTMENTS;
    } catch {
      return DEFAULT_DEPARTMENTS;
    }
  });

  const [registers, setRegisters] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.REGISTERS) || 'null');
      return Array.isArray(saved) && saved.length > 0 ? saved : DEFAULT_REGISTERS;
    } catch {
      return DEFAULT_REGISTERS;
    }
  });

  const [auditTrails, setAuditTrails] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.AUDIT) || '[]');
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });

  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(() => ({
    refNo: generateNextRefNo([]),
    receivedDate: new Date().toISOString().split('T')[0],
    department: DEFAULT_DEPARTMENTS[0],
    registerName: DEFAULT_REGISTERS[0],
    periodFrom: `${new Date().getFullYear() - 1}-04-01`,
    periodTo: `${new Date().getFullYear()}-03-31`,
    submittedBy: '',
    designation: DEFAULT_DESIGNATIONS[0],
    rackNo: '',
    shelfNo: '',
    retentionPeriod: '5 Years'
  }));

  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [backupPage, setBackupPage] = useState(1);
  const pageSize = 10;

  const [toast, setToast] = useState({ type: '', text: '' });
  const [selectedAckRecord, setSelectedAckRecord] = useState(null);

  // Master Setup inputs & table inline edit states
  const [newDeptName, setNewDeptName] = useState('');
  const [newRegisterName, setNewRegisterName] = useState('');
  const [editingDeptIdx, setEditingDeptIdx] = useState(null);
  const [editingDeptVal, setEditingDeptVal] = useState('');
  const [editingRegIdx, setEditingRegIdx] = useState(null);
  const [editingRegVal, setEditingRegVal] = useState('');

  // Admin-Only Default Password Settings (Temporary – Testing Only)
  const isRecordRoomAdmin = user?.role === 'ADMIN' && user?.username === 'Admin';
  const [adminPwForm, setAdminPwForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [adminPwMsg, setAdminPwMsg] = useState({ type: '', text: '' });

  const showToast = (type, text) => {
    setToast({ type, text });
    setTimeout(() => setToast({ type: '', text: '' }), 3800);
  };

  const safeSetStorage = (key, value) => {
    try {
      localStorage.setItem(key, value);
    } catch {}
  };

  const logAudit = (action, details) => {
    const entry = {
      id: Date.now() + Math.random(),
      timestamp: new Date().toLocaleString('en-IN'),
      user: user?.username || localStorage.getItem('recordRoomUsername') || 'Admin',
      action,
      details
    };
    setAuditTrails((prev) => {
      const next = [entry, ...prev].slice(0, 500);
      safeSetStorage(STORAGE_KEYS.AUDIT, JSON.stringify(next));
      return next;
    });
  };

  // Initial Auth Check & Sync
  useEffect(() => {
    const savedToken = localStorage.getItem('recordRoomToken');
    const savedUsername = localStorage.getItem('recordRoomUsername');
    const savedRole = localStorage.getItem('recordRoomRole');
    const savedName = localStorage.getItem('recordRoomName');

    if (!savedToken) {
      navigate('/record-room-login');
      return;
    }

    setToken(savedToken);
    setUser({ username: savedUsername, role: savedRole, name: savedName });

    try {
      localStorage.removeItem('ghvdm_rr_audit_trails_v1');
      localStorage.removeItem('ghvdm_rr_audit_v1');
    } catch {}
    // Sync with Shared Master PostgreSQL DB (Received records for Dashboard + Pending Inventory for Bulk Upload)
    fetch(`/api/tenders-sql?route=record-room-inventory&includeReceived=true`)
      .then((r) => (r.ok ? r.json() : fetch(`${API_BASE_URL}/api/tenders-sql?route=record-room-inventory&includeReceived=true`).then((r2) => (r2.ok ? r2.json() : null))))
      .then((data) => {
        if (data && Array.isArray(data.records)) {
          setEntries(data.records);
          safeSetStorage(STORAGE_KEYS.ENTRIES, JSON.stringify(data.records));
        }
        if (data && Array.isArray(data.inventoryRecords)) {
          setPendingInventoryEntries(data.inventoryRecords);
        }
      })
      .catch(() => {});
  }, [navigate]);

  // Keep auto Ref No synced when not editing
  useEffect(() => {
    if (!editingId) {
      setForm((prev) => ({ ...prev, refNo: generateNextRefNo(entries) }));
    }
  }, [entries, editingId]);

  const persistEntries = (nextList) => {
    setEntries(nextList);
    safeSetStorage(STORAGE_KEYS.ENTRIES, JSON.stringify(nextList));
  };

  // B – Record Room Receive & Rack Entry (Strict 3-Screen Sequential Workflow: SEARCH -> RESULTS -> INPUT)
  const [rrStep, setRrStep] = useState('SEARCH');
  const [pendingInventoryEntries, setPendingInventoryEntries] = useState([]);
  const [rrResultsPage, setRrResultsPage] = useState(1);
  const [rrResultsPerPage, setRrResultsPerPage] = useState(10);
  const [rrScrollRatio, setRrScrollRatio] = useState(0);
  const rrResultsScrollRef = useRef(null);
  const [rrEditModalRow, setRrEditModalRow] = useState(null);
  const [rrEditForm, setRrEditForm] = useState(null);
  const [rrEditSaving, setRrEditSaving] = useState(false);
  const [rrCenterNotice, setRrCenterNotice] = useState(null); // { type: 'success' | 'error', title, message }
  const [showBulkUploadPanel, setShowBulkUploadPanel] = useState(false);
  const [rrShowNoDataModal, setRrShowNoDataModal] = useState(false);
  const [rrShowSuccessModal, setRrShowSuccessModal] = useState(null);
  const [fetchAutoNoQuery, setFetchAutoNoQuery] = useState('');
  const [fetchedRecord, setFetchedRecord] = useState(null);
  const [rackEntry, setRackEntry] = useState({ receivedDate: '', receivedIdNo: '', boxNo: '', rackNo: '', shelfNo: '', retentionPeriod: '5 Years' });
  const [savingRack, setSavingRack] = useState(false);
  const [viewingRecord, setViewingRecord] = useState(null);

  // Temporary Received & Issued Register Management (Max 2 Days + Issue Letter + Return + Report + Excel + Audit)
  const TEMP_STORAGE_KEY = 'ghvdm_rr_temp_registers_v1';
  const TEMP_AUDIT_KEY = 'ghvdm_rr_temp_audit_v1';
  const [tempTransactions, setTempTransactions] = useState(() => {
    try {
      const raw = localStorage.getItem(TEMP_STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [tempAuditList, setTempAuditList] = useState(() => {
    try {
      const raw = localStorage.getItem(TEMP_AUDIT_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [tempIssueModalOpen, setTempIssueModalOpen] = useState(false);
  const [tempReturnTarget, setTempReturnTarget] = useState(null);
  const [tempLetterModalTx, setTempLetterModalTx] = useState(null);
  const [tempSuccessModal, setTempSuccessModal] = useState(null);
  const [tempDuplicateWarningModal, setTempDuplicateWarningModal] = useState(null);
  const [tempModalError, setTempModalError] = useState('');
  const [tempSaving, setTempSaving] = useState(false);

  const getTodayIso = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const addDaysIso = (isoStr, days) => {
    const d = new Date(isoStr || getTodayIso());
    if (isNaN(d.getTime())) return getTodayIso();
    d.setDate(d.getDate() + days);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const formatNowIstStamp = () => {
    const d = new Date();
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()} ${d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true })}`;
  };

  const [tempIssueForm, setTempIssueForm] = useState(() => {
    const today = getTodayIso();
    return {
      receiverName: '',
      receiverDesignation: '',
      receiverAddress: '',
      receiverInstitution: '',
      phoneNumber: '',
      aadhaarNumber: '',
      remarks: '',
      registerRecordId: '',
      registerAutoNo: '',
      registerName: '',
      referenceNo: '',
      numberOfRegisters: 1,
      issueDate: today,
      expectedReturnDate: addDaysIso(today, 2),
      issuedBy: localStorage.getItem('recordRoomName') || 'Record Room Officer',
      issuedByDesignation: localStorage.getItem('recordRoomRole') || 'Record Clerk',
      issuedByOffice: 'Record Room, Government Hospital, Virudhachalam',
    };
  });
  const [tempReturnForm, setTempReturnForm] = useState({
    returnedBy: '',
    receivedBy: localStorage.getItem('recordRoomName') || 'Record Room Officer',
    returnRemarks: '',
  });

  const refreshTempTransactions = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/tenders-sql?route=record-room-inventory&action=temporary_list`);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.records) && Array.isArray(data.audit)) {
          setTempTransactions(data.records);
          safeSetStorage(TEMP_STORAGE_KEY, JSON.stringify(data.records));
          setTempAuditList(data.audit);
          safeSetStorage(TEMP_AUDIT_KEY, JSON.stringify(data.audit));
          return data.records;
        }
      }
    } catch {}
    return null;
  };

  useEffect(() => {
    refreshTempTransactions();
  }, []);

  useEffect(() => {
    if (activeTab === 'SEARCH' || activeTab === 'BACKUP') {
      refreshTempTransactions();
    }
  }, [activeTab]);

  const computeTempStatus = (tx) => {
    if (!tx) return 'Issued';
    if (String(tx.status || '').toLowerCase() === 'returned') return 'Returned';
    const todayIso = getTodayIso();
    const exp = String(tx.expectedReturnDate || '');
    if (exp && todayIso > exp) return 'Overdue';
    if (exp && todayIso === exp) return 'Pending Return';
    return 'Issued';
  };

  const activeTempOutList = useMemo(
    () => tempTransactions.filter((tx) => String(tx.status || '').toLowerCase() !== 'returned'),
    [tempTransactions]
  );
  const totalTempOutCount = useMemo(
    () => activeTempOutList.reduce((sum, tx) => sum + (Number(tx.numberOfRegisters) || 1), 0),
    [activeTempOutList]
  );

  const findActiveTempOut = (row) => {
    if (!row) return null;
    const rRef = String(row.refNo || '').trim().toLowerCase();
    const rAuto = String(row.autoNo || '').trim().toLowerCase();
    const rId = String(row.id || '').trim();
    return (
      activeTempOutList.find((tx) => {
        const txRef = String(tx.referenceNo || '').trim().toLowerCase();
        const txAuto = String(tx.registerAutoNo || '').trim().toLowerCase();
        const txId = String(tx.registerRecordId || '').trim();
        return (
          (rId && txId && rId === txId) ||
          (rRef && txRef && rRef === txRef) ||
          (rAuto && txAuto && rAuto === txAuto)
        );
      }) || null
    );
  };

  const openTempIssueForm = (prefillRow = null) => {
    const alreadyOut = findActiveTempOut(prefillRow);
    if (alreadyOut) {
      setTempDuplicateWarningModal({ row: prefillRow, tx: alreadyOut });
      return;
    }
    const today = getTodayIso();
    const refVal = prefillRow ? (prefillRow.refNo || prefillRow.autoNo || '') : '';
    const idxInEntries = prefillRow ? entries.findIndex((x) => x.id === prefillRow.id) : -1;
    const autoVal = prefillRow ? (prefillRow.autoNo || (idxInEntries >= 0 ? `REG-${String(idxInEntries + 1).padStart(6, '0')}` : '')) : '';
    setTempIssueForm({
      receiverName: '',
      receiverDesignation: '',
      receiverAddress: '',
      receiverInstitution: '',
      phoneNumber: '',
      aadhaarNumber: '',
      remarks: '',
      registerRecordId: prefillRow ? String(prefillRow.id || '') : '',
      registerAutoNo: autoVal,
      registerName: prefillRow ? (prefillRow.registerName || '') : '',
      referenceNo: refVal,
      numberOfRegisters: 1,
      issueDate: today,
      expectedReturnDate: addDaysIso(today, 2),
      issuedBy: localStorage.getItem('recordRoomName') || 'Record Room Officer',
      issuedByDesignation: localStorage.getItem('recordRoomRole') || 'Record Clerk',
      issuedByOffice: 'Record Room, Government Hospital, Virudhachalam',
    });
    setTempModalError('');
    setTempIssueModalOpen(true);
  };

  const handleSubmitTempIssue = async (e) => {
    e.preventDefault();
    if (tempSaving) return;
    setTempModalError('');
    const refClean = String(tempIssueForm.referenceNo || '').trim();
    if (!tempIssueForm.receiverName.trim() || !tempIssueForm.receiverDesignation.trim() || !tempIssueForm.receiverAddress.trim() || !tempIssueForm.receiverInstitution.trim() || !tempIssueForm.phoneNumber.trim()) {
      const msg = 'தயவுசெய்து A. Receiver Details பகுதியில் Name, Designation, Full Address, Institution Address மற்றும் Phone Number விவரங்களை உள்ளிடவும்.';
      setTempModalError(msg);
      showToast('error', msg);
      return;
    }
    if (!refClean || !tempIssueForm.registerName.trim() || !tempIssueForm.issuedBy.trim()) {
      const msg = 'தயவுசெய்து Register Name, Reference Number மற்றும் Issued By விவரங்களை உள்ளிடவும்.';
      setTempModalError(msg);
      showToast('error', msg);
      return;
    }
    const alreadyOut = tempTransactions.find(
      (tx) => String(tx.status || '').toLowerCase() !== 'returned' && String(tx.referenceNo || '').trim().toLowerCase() === refClean.toLowerCase()
    );
    if (alreadyOut) {
      const msg = `Register ${refClean} ஏற்கனவே தற்காலிகமாக வழங்கப்பட்டுள்ளது (${alreadyOut.receiverName}). திரும்பப் பெற்ற பிறகே மீண்டும் வழங்க முடியும்.`;
      setTempModalError(msg);
      setTempDuplicateWarningModal({ row: null, tx: alreadyOut });
      showToast('error', msg);
      return;
    }
    const d1 = new Date(tempIssueForm.issueDate);
    const d2 = new Date(tempIssueForm.expectedReturnDate);
    const diffDays = Math.round((d2 - d1) / (1000 * 60 * 60 * 24));
    if (isNaN(diffDays) || diffDays < 0 || diffDays > 2) {
      const msg = 'அதிகபட்ச தற்காலிக காலம் 2 நாட்கள் மட்டுமே (Maximum Temporary Period: 2 Days).';
      setTempModalError(msg);
      showToast('error', msg);
      return;
    }
    const txId = `TMP-${Date.now()}`;
    const issuedAt = formatNowIstStamp();
    const payload = {
      ...tempIssueForm,
      referenceNo: refClean,
      transactionId: txId,
      issuedAt,
      maxTempDays: 2,
      status: 'Issued',
    };
    setTempSaving(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/tenders-sql?route=record-room-inventory&action=temporary_issue`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'temporary_issue', ...payload }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data || !data.record || !data.record.transactionId) {
        const msg = data?.error || `Database save failed (HTTP ${res.status}). Please try again.`;
        setTempModalError(msg);
        showToast('error', msg);
        return;
      }
      const savedRec = data.record;
      const nextTx = [savedRec, ...tempTransactions];
      setTempTransactions(nextTx);
      safeSetStorage(TEMP_STORAGE_KEY, JSON.stringify(nextTx));
      const auditEntry = {
        id: Date.now(),
        transactionId: savedRec.transactionId || txId,
        action: 'TEMPORARY_ISSUE',
        actorName: payload.issuedBy,
        actorDesignation: payload.issuedByDesignation,
        details: `Issued ${refClean} (${payload.registerName}) to ${payload.receiverName} (${payload.receiverDesignation}). Return by ${formatDateDMY(payload.expectedReturnDate)}`,
        createdAt: issuedAt,
      };
      const nextAudit = [auditEntry, ...tempAuditList];
      setTempAuditList(nextAudit);
      safeSetStorage(TEMP_AUDIT_KEY, JSON.stringify(nextAudit));
      logAudit('TEMP_REGISTER_ISSUE', auditEntry.details);
      setTempIssueModalOpen(false);
      setTempSuccessModal({
        type: 'ISSUED',
        record: savedRec,
      });
      showToast('success', `✓ Temporary Register Issued (${savedRec.transactionId}) — Database-ல் சேமிக்கப்பட்டது.`);
    } catch (err) {
      const msg = `Network / Server error while saving to Database: ${err?.message || 'Unknown error'}`;
      setTempModalError(msg);
      showToast('error', msg);
    } finally {
      setTempSaving(false);
    }
  };

  const handleSubmitTempReturn = async (e) => {
    e.preventDefault();
    if (tempSaving || !tempReturnTarget) return;
    setTempModalError('');
    if (!tempReturnForm.returnedBy.trim() || !tempReturnForm.receivedBy.trim()) {
      const msg = 'Returned By மற்றும் Received By பெயர்களை உள்ளிடவும்.';
      setTempModalError(msg);
      showToast('error', msg);
      return;
    }
    const returnedAt = formatNowIstStamp();
    const payload = {
      transactionId: tempReturnTarget.transactionId,
      returnedBy: tempReturnForm.returnedBy.trim(),
      receivedBy: tempReturnForm.receivedBy.trim(),
      returnedAt,
      returnRemarks: tempReturnForm.returnRemarks.trim() || 'Returned in good condition',
    };
    setTempSaving(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/tenders-sql?route=record-room-inventory&action=temporary_return`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'temporary_return', ...payload }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data || !data.record) {
        const msg = data?.error || `Database return update failed (HTTP ${res.status}). Please try again.`;
        setTempModalError(msg);
        showToast('error', msg);
        return;
      }
      const savedRec = data.record;
      const nextTx = tempTransactions.map((tx) =>
        tx.transactionId === tempReturnTarget.transactionId ? savedRec : tx
      );
      setTempTransactions(nextTx);
      safeSetStorage(TEMP_STORAGE_KEY, JSON.stringify(nextTx));
      const auditEntry = {
        id: Date.now(),
        transactionId: tempReturnTarget.transactionId,
        action: 'TEMPORARY_RETURN',
        actorName: payload.receivedBy,
        actorDesignation: 'Record Room Officer',
        details: `Returned ${tempReturnTarget.referenceNo} by ${payload.returnedBy}, received by ${payload.receivedBy} at ${returnedAt}`,
        createdAt: returnedAt,
      };
      const nextAudit = [auditEntry, ...tempAuditList];
      setTempAuditList(nextAudit);
      safeSetStorage(TEMP_AUDIT_KEY, JSON.stringify(nextAudit));
      logAudit('TEMP_REGISTER_RETURN', auditEntry.details);
      setTempReturnTarget(null);
      setTempSuccessModal({
        type: 'RETURNED',
        record: savedRec,
      });
      showToast('success', `✓ Register ${tempReturnTarget.referenceNo} திரும்பப் பெறப்பட்டது (Available Status).`);
    } catch (err) {
      const msg = `Network / Server error while recording return: ${err?.message || 'Unknown error'}`;
      setTempModalError(msg);
      showToast('error', msg);
    } finally {
      setTempSaving(false);
    }
  };

  const handleDownloadTempExcel = () => {
    if (!tempTransactions || tempTransactions.length === 0) {
      showToast('error', 'Download செய்ய Temporary Register பதிவுகள் இல்லை.');
      return;
    }
    const rows = tempTransactions.map((tx, idx) => ({
      'Sl. No.': idx + 1,
      'Transaction ID': tx.transactionId,
      'Register Name': tx.registerName,
      'Reference Number': tx.referenceNo,
      'Receiver Name': tx.receiverName,
      'Designation': tx.receiverDesignation,
      'Institution / Department': tx.receiverInstitution,
      'Number of Registers': Number(tx.numberOfRegisters) || 1,
      'Issued Date': formatDateDMY(tx.issueDate),
      'Expected Return Date': formatDateDMY(tx.expectedReturnDate),
      'Returned Date': tx.returnedAt || '—',
      'Issued By': tx.issuedBy,
      'Received By': tx.receivedBy || '—',
      'Status': computeTempStatus(tx),
      'Return Remarks': tx.returnRemarks || '',
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Temporary Registers');
    XLSX.writeFile(wb, `GHVDM_Temporary_Register_Report_${getTodayIso()}.xlsx`);
    showToast('success', `✓ Temporary Register Report Excel (${rows.length} rows) Downloaded.`);
  };

  const printTempIssueLetter = (tx) => {
    if (!tx) return;
    const win = window.open('', '_blank', 'width=900,height=800');
    if (!win) {
      showToast('error', 'Popup blocked. Please allow popups to print/save PDF.');
      return;
    }
    win.document.write(`<!DOCTYPE html><html><head><title>Temporary Register Issue Letter - ${tx.referenceNo}</title>
      <style>
        body { font-family: 'Segoe UI', Arial, sans-serif; padding: 28px; color: #0f172a; }
        .box { max-width: 780px; margin: 0 auto; border: 2.5px solid #1e3a8a; padding: 26px; border-radius: 8px; }
        .hdr { text-align: center; border-bottom: 2px solid #1e3a8a; padding-bottom: 12px; margin-bottom: 16px; }
        .hdr h1 { margin: 0; font-size: 20px; color: #0f1e4a; }
        .hdr h2 { margin: 4px 0 0; font-size: 14px; color: #7a0c3b; }
        .meta { display: flex; justify-content: space-between; font-weight: 800; font-size: 13px; margin-bottom: 14px; background: #f8fafc; padding: 8px 12px; border: 1px solid #cbd5e1; border-radius: 6px; }
        table { width: 100%; border-collapse: collapse; margin: 14px 0; font-size: 13px; }
        th, td { border: 1px solid #94a3b8; padding: 8px 10px; text-align: left; }
        th { background: #eff6ff; color: #1e3a8a; width: 34%; }
        .sigs { display: flex; justify-content: space-between; margin-top: 48px; font-size: 13px; font-weight: 800; }
        .sig-box { text-align: center; min-width: 210px; }
        .sig-line { border-top: 1.5px solid #0f172a; padding-top: 6px; margin-top: 38px; }
        @media print { .no-print { display: none; } }
      </style></head><body>
      <div class="no-print" style="text-align:right; margin-bottom:12px;">
        <button onclick="window.print()" style="background:#1d4ed8;color:#fff;border:none;padding:8px 18px;border-radius:6px;font-weight:800;cursor:pointer;">Print / Save PDF</button>
      </div>
      <div class="box">
        <div class="hdr">
          <h1>GOVERNMENT HOSPITAL, VIRUDHACHALAM</h1>
          <h2>RECORD ROOM — TEMPORARY REGISTER ISSUE LETTER (தற்காலிக பதிவேடு வழங்கல் கடிதம்)</h2>
        </div>
        <div class="meta">
          <span>Transaction ID: ${tx.transactionId}</span>
          <span>Issued Date &amp; Time: ${tx.issuedAt || formatDateDMY(tx.issueDate)}</span>
        </div>
        <table>
          <tr><th>Receiver Name &amp; Designation</th><td><strong>${tx.receiverName}</strong> (${tx.receiverDesignation || '—'})</td></tr>
          <tr><th>Receiver Address</th><td>${tx.receiverAddress || '—'}</td></tr>
          <tr><th>Institution / Department</th><td>${tx.receiverInstitution || '—'}</td></tr>
          <tr><th>Register Name</th><td><strong>${tx.registerName}</strong></td></tr>
          <tr><th>Register Reference Number</th><td><strong>${tx.referenceNo}</strong></td></tr>
          <tr><th>Number of Registers</th><td>${Number(tx.numberOfRegisters) || 1}</td></tr>
          <tr><th>Issue Date</th><td>${formatDateDMY(tx.issueDate)}</td></tr>
          <tr><th>Expected Return Date (Max 2 Days)</th><td style="color:#b91c1c;font-weight:900;">${formatDateDMY(tx.expectedReturnDate)}</td></tr>
          <tr><th>Issued By Officer</th><td>${tx.issuedBy} (${tx.issuedByDesignation || 'Record Room'})<br/>${tx.issuedByOffice || ''}</td></tr>
        </table>
        <p style="font-size:13px;line-height:1.6;">
          The above-mentioned Register(s) is/are issued temporarily for official reference for a maximum period of <strong>2 days</strong>. The receiver undertakes to return the register(s) safely to the Record Room on or before <strong>${formatDateDMY(tx.expectedReturnDate)}</strong>.
        </p>
        <div class="sigs">
          <div class="sig-box"><div class="sig-line">Signature of Receiver<br/>${tx.receiverName} (${tx.receiverDesignation || ''})</div></div>
          <div class="sig-box"><div class="sig-line">Issued By (Record Room Officer)<br/>${tx.issuedBy} (${tx.issuedByDesignation || ''})</div></div>
        </div>
      </div></body></html>`);
    win.document.close();
  };
  const rrDateInputRef = useRef(null);
  const rrBoxInputRef = useRef(null);
  const rrRackInputRef = useRef(null);
  const rrShelfInputRef = useRef(null);
  const rrRetentionSelectRef = useRef(null);
  const rrSaveBtnRef = useRef(null);
  const [rrFilter, setRrFilter] = useState({
    department: '',
    employeeName: '',
    designation: '',
    registerName: '',
    fromDate: '',
    toDate: '',
    totalPages: '',
    bookSize: '',
    registerNo: ''
  });
  const [searchExecuted, setSearchExecuted] = useState(false);
  const [selectedSearchRegister, setSelectedSearchRegister] = useState(null);

  const rrDistinctOptions = useMemo(() => ({
    departments: Array.from(new Set(entries.map((e) => e.department || e.departmentOrWard).filter(Boolean))).sort(),
    employees: Array.from(new Set(entries.map((e) => e.employeeName || e.submittedBy).filter(Boolean))).sort(),
    designations: Array.from(new Set(entries.map((e) => e.designation).filter(Boolean))).sort(),
    registers: Array.from(new Set(entries.map((e) => e.registerName).filter(Boolean))).sort(),
    sizes: Array.from(new Set(['A4 Size Book', 'A3 Size Book', 'Legal Size Book', 'Foolscap', ...entries.map((e) => e.bookSize).filter(Boolean)]))
  }), [entries]);

  const isInventoryRemoved = (r) =>
    Boolean(r?.inventoryReceived) || String(r?.inventoryStatus || '').toUpperCase() === 'REMOVED';

  const rrInventoryPendingEntries = useMemo(
    () => entries.filter((e) => !isInventoryRemoved(e)),
    [entries]
  );

  const generateNextReceivedIdNo = (isoDateStr) => {
    const cleanIso = String(isoDateStr || getTodayIso()).slice(0, 10);
    const parts = cleanIso.split('-');
    const ddmmyyyy = parts.length === 3 ? `${parts[2]}${parts[1]}${parts[0]}` : '01012026';
    let maxSeq = 0;
    entries.forEach((item) => {
      const m = String(item.receivedIdNo || '').trim().match(/^(\d+)\/\d{8}$/);
      if (m) {
        const n = parseInt(m[1], 10);
        if (!isNaN(n) && n > maxSeq) maxSeq = n;
      }
    });
    return `${String(maxSeq + 1).padStart(2, '0')}/${ddmmyyyy}`;
  };

  const rrSearchResults = useMemo(() => {
    return entries.filter((r) => {
      if (rrFilter.department && (r.department || r.departmentOrWard) !== rrFilter.department) return false;
      if (rrFilter.employeeName && (r.employeeName || r.submittedBy) !== rrFilter.employeeName) return false;
      if (rrFilter.designation && r.designation !== rrFilter.designation) return false;
      if (rrFilter.registerName && r.registerName !== rrFilter.registerName) return false;
      if (rrFilter.bookSize && (r.bookSize || 'A4 Size Book') !== rrFilter.bookSize) return false;
      if (rrFilter.totalPages.trim() && String(r.totalPages || '') !== rrFilter.totalPages.trim()) return false;
      if (rrFilter.registerNo.trim()) {
        const q = rrFilter.registerNo.trim().toLowerCase();
        const hay = `${r.refNo || ''} ${r.autoNo || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (rrFilter.fromDate) {
        const fDmy = formatDateDMY(rrFilter.fromDate);
        if (formatDateDMY(r.periodFrom) !== fDmy && r.periodFrom !== rrFilter.fromDate) return false;
      }
      if (rrFilter.toDate) {
        const tDmy = formatDateDMY(rrFilter.toDate);
        if (formatDateDMY(r.periodTo) !== tDmy && r.periodTo !== rrFilter.toDate) return false;
      }
      return true;
    });
  }, [entries, rrFilter, activeTab]);

  const handleRrSearch = (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (rrSearchResults.length === 0) {
      setRrShowNoDataModal(true);
    } else {
      setRrShowNoDataModal(false);
      setRrResultsPage(1);
      setRrScrollRatio(0);
      setRrStep('RESULTS');
    }
  };

  const toIsoDateInput = (val) => {
    if (!val) return '';
    const s = String(val).trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    const dmy = s.match(/^(\d{2})[/-](\d{2})[/-](\d{4})$/);
    if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
    return '';
  };

  const showCenterNotice = (type, title, message, autoCloseMs = 0) => {
    setRrCenterNotice({ type, title, message });
    if (autoCloseMs > 0) {
      setTimeout(() => {
        setRrCenterNotice((prev) => (prev?.title === title && prev?.message === message ? null : prev));
      }, autoCloseMs);
    }
  };

  const openRrEditModal = (row, slNo) => {
    setRrEditModalRow(row);
    setRrEditForm({
      slNo: String(slNo || ''),
      autoNo: String(row.autoNo || row.refNo || ''),
      department: String(row.department || row.departmentOrWard || ''),
      employeeName: String(row.employeeName || row.submittedBy || ''),
      designation: String(row.designation || ''),
      registerName: String(row.registerName || ''),
      periodFrom: toIsoDateInput(row.periodFrom),
      periodTo: toIsoDateInput(row.periodTo),
      totalPages: String(Number(row.totalPages) || 0),
      bookSize: String(row.bookSize || 'A4 Size Book'),
      receivedDate: toIsoDateInput(row.receivedDate) || getTodayIso(),
      receivedIdNo: String(row.receivedIdNo || ''),
      boxNo: String(row.boxNo || ''),
      rackNo: String(row.rackNo || ''),
      shelfNo: String(row.shelfNo || ''),
      retentionPeriod: String(row.retentionPeriod || '5 Years'),
      manualRefNo: String(row.manualRefNo || row.refNo || '')
    });
  };

  const handleSaveRrEditUpdate = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!rrEditModalRow || !rrEditForm || rrEditSaving) return;

    const regNo = String(rrEditForm.autoNo || '').trim();
    const dept = String(rrEditForm.department || '').trim();
    const emp = String(rrEditForm.employeeName || '').trim();
    const desig = String(rrEditForm.designation || '').trim();
    const regName = String(rrEditForm.registerName || '').trim();
    const pFrom = String(rrEditForm.periodFrom || '').trim();
    const pTo = String(rrEditForm.periodTo || '').trim();
    const tPages = parseInt(String(rrEditForm.totalPages || '').trim(), 10);
    const size = String(rrEditForm.bookSize || '').trim();
    const recDate = String(rrEditForm.receivedDate || '').trim();
    const recId = String(rrEditForm.receivedIdNo || '').trim();
    const box = String(rrEditForm.boxNo || '').trim();
    const rack = String(rrEditForm.rackNo || '').trim();
    const shelf = String(rrEditForm.shelfNo || '').trim();
    const retention = String(rrEditForm.retentionPeriod || '').trim();
    const manualRef = String(rrEditForm.manualRefNo || '').trim();

    if (!regNo || !dept || !emp || !desig || !regName || !size || !retention) {
      showCenterNotice('error', 'VALIDATION ERROR', 'Please fill in all required Register, Department, Employee, Designation, Size, and Retention Period fields.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(pFrom) || !/^\d{4}-\d{2}-\d{2}$/.test(pTo) || !/^\d{4}-\d{2}-\d{2}$/.test(recDate)) {
      showCenterNotice('error', 'INVALID DATE FORMAT', 'Please select valid From Date, To Date, and Received Date.');
      return;
    }
    if (!Number.isFinite(tPages) || tPages <= 0) {
      showCenterNotice('error', 'INVALID TOTAL PAGES', 'Total Pages must be a positive number.');
      return;
    }
    const isInvalidLoc = (v) => !v || v === '0' || v === '-' || v === '—';
    if (isInvalidLoc(box) || isInvalidLoc(rack) || isInvalidLoc(shelf)) {
      showCenterNotice('error', 'LOCATION REQUIRED', 'Valid Box Number, Rack Number, and Shelf Number (not 0, -, or empty) are required.');
      return;
    }

    const dupReg = entries.find(
      (item) =>
        item.id !== rrEditModalRow.id &&
        String(item.autoNo || '').trim().toUpperCase() === regNo.toUpperCase()
    );
    if (dupReg) {
      showCenterNotice('error', 'DUPLICATE REGISTER NUMBER', `Register Number "${regNo}" is already assigned to another record.`);
      return;
    }

    const savedScrollLeft = rrResultsScrollRef.current ? rrResultsScrollRef.current.scrollLeft : 0;
    const finalRecId = recId || rrEditModalRow.receivedIdNo || generateNextReceivedIdNo(recDate);

    setRrEditSaving(true);
    try {
      const payload = {
        id: rrEditModalRow.id,
        autoNo: regNo,
        registerNumber: regNo,
        department: dept,
        departmentOrWard: dept,
        employeeName: emp,
        submittedBy: emp,
        designation: desig,
        registerName: regName,
        periodFrom: pFrom,
        periodTo: pTo,
        totalPages: tPages,
        bookSize: size,
        receivedDate: recDate,
        receivedIdNo: finalRecId,
        boxNo: box,
        rackNo: rack,
        shelfNo: shelf,
        retentionPeriod: retention,
        manualRefNo: manualRef,
        inventoryReceived: true,
        inventoryStatus: 'REMOVED'
      };

      const endpoints = [
        `/api/tenders-sql?route=record-room-inventory`,
        ...(API_BASE_URL ? [`${API_BASE_URL}/api/tenders-sql?route=record-room-inventory`] : []),
        ...(API_BASE_URL ? [`${API_BASE_URL}/api/record-room-inventory/${rrEditModalRow.id}`] : [])
      ];

      let ok = false;
      let errMsg = 'Failed to update record in Database.';
      for (const ep of endpoints) {
        try {
          const res = await fetch(ep, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
          const data = await res.json().catch(() => ({}));
          if (res.ok && data?.success !== false) {
            ok = true;
            break;
          }
          if (data?.error) errMsg = data.error;
        } catch (err) {
          errMsg = err?.message || errMsg;
        }
      }

      if (!ok) {
        showCenterNotice('error', 'UPDATE FAILED', errMsg);
        return;
      }

      const updatedRow = {
        ...rrEditModalRow,
        ...payload
      };
      const nextEntries = entries.map((item) =>
        item.id === rrEditModalRow.id ? updatedRow : item
      );
      persistEntries(nextEntries);
      logAudit('EDIT_REGISTER_LIST', `Updated ${regNo} — Box: ${box}, Rack: ${rack}, Shelf: ${shelf}, Retention: ${retention}, Ref: ${manualRef}`);

      setRrEditModalRow(null);
      setRrEditForm(null);
      showCenterNotice('success', 'UPDATED SUCCESSFULLY!', 'Register Receiving Details Updated Successfully.', 2000);

      setTimeout(() => {
        if (rrResultsScrollRef.current) {
          rrResultsScrollRef.current.scrollLeft = savedScrollLeft;
        }
      }, 30);
    } finally {
      setRrEditSaving(false);
    }
  };

  const handleSelectSearchRow = (row) => {
    setFetchedRecord(row);
    setFetchAutoNoQuery(row.refNo || row.autoNo || '');
    const initDate = (row.receivedDate && /^\d{4}-\d{2}-\d{2}/.test(String(row.receivedDate)))
      ? String(row.receivedDate).slice(0, 10)
      : getTodayIso();
    const initIdNo = row.receivedIdNo || generateNextReceivedIdNo(initDate);
    setRackEntry({
      receivedDate: initDate,
      receivedIdNo: initIdNo,
      boxNo: row.boxNo || '',
      rackNo: row.rackNo || '',
      shelfNo: row.shelfNo || '',
      retentionPeriod: row.retentionPeriod || '5 Years'
    });
    setRrStep('INPUT');
    setTimeout(() => {
      if (rrBoxInputRef.current) {
        rrBoxInputRef.current.focus();
        rrBoxInputRef.current.select();
      }
    }, 60);
  };

  const handlePrintRegisterStorageLabel = () => {
    const safeBox = String(rackEntry.boxNo || '1').replace(/[<>&"]/g, '');
    const safeCup = String(rackEntry.rackNo || '1').replace(/[<>&"]/g, '');
    const safeLay = String(rackEntry.shelfNo || '1').replace(/[<>&"]/g, '');
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8" /><title>STORAGE LABEL</title>
      <style>
        @page { size: A4 landscape; margin: 12mm; }
        * { box-sizing: border-box; }
        body { margin: 0; padding: 16px; font-family: 'Segoe UI', Arial, sans-serif; display: flex; justify-content: center; align-items: center; min-height: 100vh; }
        .card { width: 100%; max-width: 920px; border: 4px solid #0a2472; border-radius: 16px; padding: 20px; display: flex; flex-direction: column; gap: 18px; }
        .hdr { background: #062170; color: #fff; text-align: center; font-size: 38px; font-weight: 900; padding: 16px; border-radius: 12px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        .row { border: 3px solid #0a2472; border-radius: 14px; padding: 16px 22px; display: grid; grid-template-columns: 1fr 1.1fr; align-items: center; gap: 20px; }
        .lbl { background: #e0f2fe; padding: 14px 20px; border-radius: 10px; font-size: 34px; font-weight: 900; color: #062170; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        .val { border: 3px solid #0a2472; border-radius: 14px; padding: 12px 24px; text-align: center; font-size: 72px; font-weight: 900; color: #062170; }
      </style></head><body>
      <div class="card">
        <div class="hdr">PATIENT CASE SHEET – STORAGE LABEL</div>
        <div class="row"><div class="lbl">BOX NO.</div><div class="val">${safeBox}</div></div>
        <div class="row"><div class="lbl">CUPBOARD NO.</div><div class="val">${safeCup}</div></div>
        <div class="row"><div class="lbl">LAYER NO.</div><div class="val">${safeLay}</div></div>
      </div>
      <script>window.onload = function(){ setTimeout(function(){ window.print(); }, 180); };</script>
      </body></html>`;
    const win = window.open('', '_blank', 'width=1020,height=720');
    if (win) { win.document.open(); win.document.write(html); win.document.close(); }
  };

  const handleFetchByAutoNo = async () => {
    const q = String(fetchAutoNoQuery || '').trim().toUpperCase();
    if (!q) {
      showToast('error', 'Auto Number (அல்லது Ref. No.) உள்ளிட்டு "பெறு / Fetch" அழுத்தவும்.');
      return;
    }
    const findInList = (list) => {
      const qDigits = q.replace(/[^0-9]/g, '');
      return (list || []).find((r, idx) => {
        const autoU = String(r.autoNo || `REG-${String(idx + 1).padStart(6, '0')}`).trim().toUpperCase();
        const refU = String(r.refNo || '').trim().toUpperCase();
        if (autoU === q || refU === q) return true;
        if (qDigits && qDigits.length >= 1) {
          const autoNum = parseInt(autoU.replace(/[^0-9]/g, ''), 10);
          const refParts = refU.split('/');
          const refSeq = parseInt(refParts[refParts.length - 1] || '', 10);
          const qNum = parseInt(qDigits, 10);
          if (!isNaN(qNum) && (autoNum === qNum || refSeq === qNum)) return true;
        }
        return false;
      });
    };

    let matched = findInList(entries);
    if (!matched) {
      try {
        const res = await fetch(`/api/tenders-sql?route=record-room-inventory&includeReceived=true`);
        if (res.ok) {
          const data = await res.json();
          if (data && Array.isArray(data.records)) {
            persistEntries(data.records);
            matched = findInList(data.records);
          }
        }
      } catch {}
    }

    if (!matched) {
      setFetchedRecord(null);
      showToast('error', `Auto Number "${fetchAutoNoQuery.trim()}" A-பதிவேட்டில் கண்டறியப்படவில்லை.`);
      return;
    }

    setFetchedRecord(matched);
    setRackEntry({
      rackNo: matched.rackNo || '',
      shelfNo: matched.shelfNo || '',
      retentionPeriod: matched.retentionPeriod || '5 Years'
    });
    showToast('success', `✓ விவரங்கள் பெறப்பட்டன: ${matched.autoNo || matched.refNo} (${matched.registerName})`);
  };

  const handleClearRackEntry = () => {
    setFetchAutoNoQuery('');
    setFetchedRecord(null);
    setRackEntry({ receivedDate: '', receivedIdNo: '', boxNo: '', rackNo: '', shelfNo: '', retentionPeriod: '5 Years' });
    setRrStep('SEARCH');
  };

  const handleRrSuccessOk = () => {
    setRrShowSuccessModal(null);
    setFetchAutoNoQuery('');
    setFetchedRecord(null);
    setRackEntry({ receivedDate: '', receivedIdNo: '', boxNo: '', rackNo: '', shelfNo: '', retentionPeriod: '5 Years' });
    setRrFilter({ department: '', employeeName: '', designation: '', registerName: '', fromDate: '', toDate: '', totalPages: '', bookSize: '', registerNo: '' });
    setRrStep('SEARCH');
  };

  const handleSaveRackEntry = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (savingRack) return;
    if (!fetchedRecord) {
      showToast('error', 'Please select a Register from Search Results first.');
      return;
    }
    if (String(fetchedRecord.recordType || '').trim().toLowerCase() !== 'completed') {
      showToast('error', 'Only Completed registers can be received in Record Room.');
      return;
    }
    if (!String(rackEntry.receivedDate || '').trim()) {
      showToast('error', 'Please select Received Date (DD/MM/YYYY).');
      return;
    }
    const boxVal = String(rackEntry.boxNo || '').trim();
    if (!boxVal || boxVal === '0' || boxVal === '-' || boxVal === '—') {
      showToast('error', 'Please enter a valid Box Number (cannot be 0, -, or empty).');
      return;
    }
    const rackVal = String(rackEntry.rackNo || '').trim();
    if (!rackVal || rackVal === '0' || rackVal === '-' || rackVal === '—') {
      showToast('error', 'Please enter a valid Rack Number (cannot be 0, -, or empty).');
      return;
    }
    const shelfVal = String(rackEntry.shelfNo || '').trim();
    if (!shelfVal || shelfVal === '0' || shelfVal === '-' || shelfVal === '—') {
      showToast('error', 'Please enter a valid Shelf Number (cannot be 0, -, or empty).');
      return;
    }
    if (!String(rackEntry.retentionPeriod || '').trim()) {
      showToast('error', 'Please select Retention Period.');
      return;
    }

    const finalReceivedDate = String(rackEntry.receivedDate).trim();
    const finalReceivedIdNo = String(rackEntry.receivedIdNo || generateNextReceivedIdNo(finalReceivedDate)).trim();

    setSavingRack(true);
    try {
      const updatedFields = {
        ...fetchedRecord,
        receivedDate: finalReceivedDate,
        receivedIdNo: finalReceivedIdNo,
        inventoryReceived: true,
        inventoryStatus: 'REMOVED',
        boxNo: String(rackEntry.boxNo || '').trim(),
        rackNo: String(rackEntry.rackNo).trim(),
        shelfNo: String(rackEntry.shelfNo).trim(),
        retentionPeriod: String(rackEntry.retentionPeriod).trim()
      };
      const reqPayload = JSON.stringify({
        id: fetchedRecord.id,
        autoNo: fetchedRecord.autoNo || '',
        registerNumber: fetchedRecord.autoNo || fetchedRecord.refNo || '',
        receivedDate: updatedFields.receivedDate,
        receivedIdNo: updatedFields.receivedIdNo,
        inventoryReceived: true,
        inventoryStatus: 'REMOVED',
        strictTransfer: true,
        boxNo: updatedFields.boxNo,
        rackNo: updatedFields.rackNo,
        shelfNo: updatedFields.shelfNo,
        retentionPeriod: updatedFields.retentionPeriod
      });
      let res = null;
      let lastErr = null;
      const endpoints = [
        `${API_BASE_URL}/api/tenders-sql?route=record-room-inventory`,
        `/api/tenders-sql?route=record-room-inventory`
      ];
      for (const ep of endpoints) {
        try {
          res = await fetch(ep, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: reqPayload
          });
          if (res.ok) break;
        } catch (err) {
          lastErr = err;
        }
      }
      if (!res) {
        throw lastErr || new Error('Network connection failed');
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        showToast('error', data?.error || `Failed to save to Database (HTTP ${res.status}). Please try again.`);
        return;
      }
      const nextList = entries.map((item) =>
        item.id === fetchedRecord.id ? updatedFields : item
      );
      persistEntries(nextList);
      logAudit('RECEIVE_RACK', `${updatedFields.refNo || updatedFields.autoNo} — Received Date: ${formatDateDMY(updatedFields.receivedDate)}, Received ID: ${updatedFields.receivedIdNo}, Box: ${updatedFields.boxNo}, Rack: ${updatedFields.rackNo}, Shelf: ${updatedFields.shelfNo}, Retention: ${updatedFields.retentionPeriod}`);
      setRrShowSuccessModal({
        refNo: updatedFields.refNo || updatedFields.autoNo,
        receivedDateDmy: formatDateDMY(updatedFields.receivedDate),
        receivedIdNo: updatedFields.receivedIdNo,
      });
    } catch (err) {
      showToast('error', `Connection error: ${err?.message || 'Please try again.'}`);
    } finally {
      setSavingRack(false);
    }
  };

  const handleClearForm = () => {
    setEditingId(null);
    setForm({
      refNo: generateNextRefNo(entries),
      receivedDate: new Date().toISOString().split('T')[0],
      department: departments[0] || '',
      registerName: registers[0] || '',
      periodFrom: `${new Date().getFullYear() - 1}-04-01`,
      periodTo: `${new Date().getFullYear()}-03-31`,
      submittedBy: '',
      designation: DEFAULT_DESIGNATIONS[0],
      rackNo: '',
      shelfNo: '',
      retentionPeriod: '5 Years'
    });
  };

  const validateForm = () => {
    if (!form.receivedDate) return 'Received Date / பெற்ற தேதி தேவை.';
    if (!form.department.trim()) return 'Department / பிரிவு பெயர் தேவை.';
    if (!form.registerName.trim()) return 'Register Name / பதிவேடு பெயர் தேவை.';
    if (!form.periodFrom || !form.periodTo) return 'Period From & Period To தேதிகள் தேவை.';
    if (!form.submittedBy.trim()) return 'Submitted By (Name) / வழங்கியவர் பெயர் தேவை.';
    if (!form.designation.trim()) return 'Designation / பதவி தேவை.';
    if (!String(form.rackNo).trim()) return 'Rack No. / ரேக் நம்பர் தேவை.';
    if (!String(form.shelfNo).trim()) return 'Shelf No. / அடுக்கு நம்பர் தேவை.';
    if (!form.retentionPeriod) return 'Retention Period / பாதுகாப்பு காலம் தேவை.';
    return null;
  };

  const handleSaveNew = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (editingId) {
      showToast('error', 'தற்போது Edit நிலையில் உள்ளது. புதுப்பிக்க "Update / புதுப்பி" பொத்தானை அழுத்தவும்.');
      return;
    }
    const err = validateForm();
    if (err) {
      showToast('error', err);
      return;
    }
    let newRecord = {
      id: Date.now(),
      ...form,
      employeeName: form.submittedBy,
      departmentOrWard: form.department,
      recordType: 'DEPARTMENT',
      source: 'RECORD_ROOM',
      refNo: form.refNo || generateNextRefNo(entries),
      createdAt: new Date().toISOString()
    };
    try {
      const res = await fetch(`${API_BASE_URL}/api/record-room-inventory`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newRecord)
      });
      if (res.ok) {
        const data = await res.json();
        if (data && data.record) newRecord = { ...newRecord, ...data.record };
      }
    } catch {}
    const nextList = [newRecord, ...entries];
    persistEntries(nextList);
    logAudit('SAVE_REGISTER', `Saved ${newRecord.refNo} (${newRecord.department} - ${newRecord.registerName}, Rack ${newRecord.rackNo}, Shelf ${newRecord.shelfNo})`);
    showToast('success', `பதிவு வெற்றிகரமாக Master Database-ல் சேமிக்கப்பட்டது! (${newRecord.refNo})`);
    handleClearForm();
  };

  const handleUpdateExisting = async () => {
    if (!editingId) {
      showToast('error', 'புதுப்பிக்க கீழே உள்ள பட்டியலில் Edit (பென்சில்) பொத்தானைத் தேர்ந்தெடுக்கவும்.');
      return;
    }
    const err = validateForm();
    if (err) {
      showToast('error', err);
      return;
    }
    try {
      await fetch(`${API_BASE_URL}/api/record-room-inventory`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: editingId, ...form, employeeName: form.submittedBy, departmentOrWard: form.department })
      });
    } catch {}
    const nextList = entries.map((item) =>
      item.id === editingId ? { ...item, ...form, updatedAt: new Date().toISOString() } : item
    );
    persistEntries(nextList);
    logAudit('UPDATE_REGISTER', `Updated ${form.refNo} (${form.department} - ${form.registerName}, Rack ${form.rackNo}, Shelf ${form.shelfNo})`);
    showToast('success', `பதிவு வெற்றிகரமாகப் புதுப்பிக்கப்பட்டது! (${form.refNo})`);
    handleClearForm();
  };

  const handleEditRow = (row) => {
    setEditingId(row.id);
    setForm({
      refNo: row.refNo || '',
      receivedDate: row.receivedDate || '',
      department: row.department || '',
      registerName: row.registerName || '',
      periodFrom: row.periodFrom || '',
      periodTo: row.periodTo || '',
      submittedBy: row.submittedBy || '',
      designation: row.designation || '',
      rackNo: row.rackNo || '',
      shelfNo: row.shelfNo || '',
      retentionPeriod: row.retentionPeriod || '5 Years'
    });
    setActiveTab('REGISTER_RECEIVING');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDeleteRow = async (row) => {
    if (!window.confirm(`"${row.refNo} — ${row.registerName}" பதிவை நீக்க வேண்டுமா?`)) return;
    try {
      await fetch(`${API_BASE_URL}/api/record-room-inventory?id=${encodeURIComponent(row.id)}`, { method: 'DELETE' });
    } catch {}
    const nextList = entries.filter((item) => item.id !== row.id);
    persistEntries(nextList);
    if (editingId === row.id) handleClearForm();
    logAudit('DELETE_REGISTER', `Deleted ${row.refNo} (${row.department} - ${row.registerName})`);
    showToast('success', `${row.refNo} பதிவு நீக்கப்பட்டது.`);
  };

  const handleLogout = () => {
    localStorage.removeItem('recordRoomToken');
    localStorage.removeItem('recordRoomUsername');
    localStorage.removeItem('recordRoomRole');
    localStorage.removeItem('recordRoomName');
    navigate('/record-room-login');
  };

  // Filtered & Paginated List
  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((item) =>
      [
        item.refNo,
        item.department,
        item.registerName,
        item.submittedBy,
        item.designation,
        item.rackNo,
        item.shelfNo,
        item.retentionPeriod
      ]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [entries, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredEntries.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedEntries = filteredEntries.slice((safePage - 1) * pageSize, safePage * pageSize);

  // Reports Export (PDF & Excel — Exact 17-Column Sequence)
  const handleExportExcel = () => {
    if (filteredEntries.length === 0) {
      showToast('error', 'Download செய்ய எந்த பதிவும் இல்லை.');
      return;
    }
    const rows = filteredEntries.map((r, i) => ({
      'Sl. No.': i + 1,
      'Ref. No.': r.refNo || '',
      'Type': r.recordType === 'WARD' ? 'Ward-wise' : 'Department-wise',
      'Department / Ward': r.department || r.departmentOrWard || '',
      'Register Name': r.registerName || '',
      'From Date': formatDateDMY(r.periodFrom),
      'To Date': formatDateDMY(r.periodTo),
      'Total Pages': Number(r.totalPages) || 0,
      'Size': r.bookSize || 'A4 Size Book',
      'Register Maintained Allowed (Auto) No.': r.autoNo || `REG-${String(i + 1).padStart(6, '0')}`,
      'Employee Name': r.employeeName || r.submittedBy || '',
      'Designation': r.designation || '',
      'Register Maintained Allowed Date': formatDateDMY(r.maintainedAllowedDate || r.receivedDate || r.createdAt),
      'Rack No.': r.rackNo || '',
      'Shelf No.': r.shelfNo || '',
      'Retention Period (Years)': r.retentionPeriod || '5 Years',
      'Received Date': formatDateDMY(r.receivedDate || r.createdAt)
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Register_Receiving');
    XLSX.writeFile(wb, `GHVDM_Record_Room_Registers_${new Date().toISOString().slice(0, 10)}.xlsx`);
    logAudit('EXPORT_EXCEL', `Exported ${filteredEntries.length} registers (17 columns) to Excel`);
  };

  const handleExportPDF = () => {
    if (filteredEntries.length === 0) {
      showToast('error', 'Download செய்ய எந்த பதிவும் இல்லை.');
      return;
    }
    const doc = new jsPDF('l', 'mm', 'a4');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text('GOVERNMENT HOSPITAL, VIRUDHACHALAM', 148.5, 13, { align: 'center' });
    doc.setFontSize(11);
    doc.text('Record Room - Register Receiving Report (17-Column Format)', 148.5, 19, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(`Generated Date: ${formatDateDMY(new Date().toISOString().slice(0, 10))} | Total Registers: ${filteredEntries.length}`, 148.5, 24.5, { align: 'center' });

    autoTable(doc, {
      startY: 28,
      showHead: 'everyPage',
      head: [[
        'Sl. No.', 'Ref. No.', 'Type', 'Department / Ward', 'Register Name',
        'From Date', 'To Date', 'Total Pages', 'Size', 'Register Maintained Allowed (Auto) No.',
        'Employee Name', 'Designation', 'Register Maintained Allowed Date',
        'Rack No.', 'Shelf No.', 'Retention Period (Years)', 'Received Date'
      ]],
      body: filteredEntries.map((r, i) => [
        i + 1,
        r.refNo || '',
        r.recordType === 'WARD' ? 'Ward-wise' : 'Department-wise',
        r.department || r.departmentOrWard || '',
        r.registerName || '',
        formatDateDMY(r.periodFrom),
        formatDateDMY(r.periodTo),
        Number(r.totalPages) || 0,
        r.bookSize || 'A4 Size Book',
        r.autoNo || `REG-${String(i + 1).padStart(6, '0')}`,
        r.employeeName || r.submittedBy || '',
        r.designation || '',
        formatDateDMY(r.maintainedAllowedDate || r.receivedDate || r.createdAt),
        r.rackNo || '',
        r.shelfNo || '',
        r.retentionPeriod || '5 Years',
        formatDateDMY(r.receivedDate || r.createdAt)
      ]),
      styles: { fontSize: 5.8, cellPadding: 1.2, textColor: [0, 0, 0] },
      headStyles: { fillColor: [11, 28, 54], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 5.8 }
    });
    doc.save(`GHVDM_Record_Room_Registers_${new Date().toISOString().slice(0, 10)}.pdf`);
    logAudit('EXPORT_PDF', `Exported ${filteredEntries.length} registers (17 columns) to PDF`);
  };

  // Backup & Restore (Preserves ALL 17 Fields in JSON & Restores to PostgreSQL DB)
  const normalize17Entry = (r, idx) => ({
    id: r.id,
    slNo: idx + 1,
    refNo: r.refNo || '',
    recordType: r.recordType || 'DEPARTMENT',
    departmentOrWard: r.departmentOrWard || r.department || '',
    department: r.department || r.departmentOrWard || '',
    registerName: r.registerName || '',
    periodFrom: r.periodFrom || '',
    periodTo: r.periodTo || '',
    totalPages: Number(r.totalPages) || 0,
    bookSize: r.bookSize || 'A4 Size Book',
    autoNo: r.autoNo || `REG-${String(idx + 1).padStart(6, '0')}`,
    employeeName: r.employeeName || r.submittedBy || '',
    submittedBy: r.submittedBy || r.employeeName || '',
    designation: r.designation || '',
    maintainedAllowedDate: r.maintainedAllowedDate || r.receivedDate || r.createdAt || '',
    rackNo: r.rackNo || '',
    shelfNo: r.shelfNo || '',
    retentionPeriod: r.retentionPeriod || '5 Years',
    receivedDate: r.receivedDate || '',
    lockStatus: r.lockStatus || 'Unlocked',
    source: r.source || 'RECORD_ROOM',
    createdAt: r.createdAt || ''
  });

  const handleDownloadJsonBackup = () => {
    const normalized17 = entries.map((r, i) => normalize17Entry(r, i));
    const payload = {
      exportedAt: new Date().toISOString(),
      schemaVersion: '17-column-v1',
      total: normalized17.length,
      entries: normalized17,
      records: normalized17,
      departments,
      registers,
      auditTrails,
      temporaryTransactions: tempTransactions,
      tempAuditList
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `GHVDM_RecordRoom_Backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    logAudit('BACKUP_JSON', `Downloaded 17-field JSON backup (${normalized17.length} records)`);
  };

  const handleDownloadBackupExcel = () => {
    const normalized17 = entries.map((r, i) => normalize17Entry(r, i));
    if (normalized17.length === 0) {
      showToast('error', 'Download செய்ய DP Database பதிவுகள் இல்லை.');
      return;
    }
    const excelRows = normalized17.map((r, idx) => ({
      'Sl. No.': idx + 1,
      'Ref. No.': r.refNo || '',
      'Type': r.recordType === 'WARD' ? 'Ward-wise' : 'Department-wise',
      'Department / Ward': r.department || r.departmentOrWard || '',
      'Register Name': r.registerName || '',
      'From Date': formatDateDMY(r.periodFrom),
      'To Date': formatDateDMY(r.periodTo),
      'Total Pages': Number(r.totalPages) || 0,
      'Size': r.bookSize || 'A4 Size Book',
      'Register Maintained Allowed (Auto) No.': r.autoNo || `REG-${String(idx + 1).padStart(6, '0')}`,
      'Employee Name': r.employeeName || r.submittedBy || '',
      'Designation': r.designation || '',
      'Register Maintained Allowed Date': formatDateDMY(r.maintainedAllowedDate || r.receivedDate || r.createdAt),
      'Rack No.': r.rackNo || '',
      'Shelf No.': r.shelfNo || '',
      'Retention Period (Years)': r.retentionPeriod || '5 Years',
      'Received Date': formatDateDMY(r.receivedDate || r.createdAt),
    }));
    const ws = XLSX.utils.json_to_sheet(excelRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'DP Database Backup');
    const loanExcelRows = (tempTransactions || []).map((tx, idx) => ({
      'Sl. No.': idx + 1,
      'Transaction ID': tx.transactionId || '',
      'Register Reference Number': tx.referenceNo || '',
      'Register Name': tx.registerName || '',
      'Register Auto Number': tx.registerAutoNo || '',
      'Loan Received By': tx.receiverName || '',
      'Designation': tx.receiverDesignation || '',
      'Office Address': tx.receiverAddress || tx.receiverInstitution || '',
      'Phone Number': tx.phoneNumber || '',
      'Aadhaar Number': tx.aadhaarNumber || '',
      'Loan Issued Date': formatDateDMY(tx.issueDate),
      'Expected Return Date': formatDateDMY(tx.expectedReturnDate),
      'Actual Return Date': tx.returnedAt || '—',
      'Returned By': tx.returnedBy || '—',
      'Received By': tx.receivedBy || '—',
      'Transaction Status': computeTempStatus(tx),
      'Remarks': tx.remarks || tx.returnRemarks || '',
    }));
    const wsLoan = XLSX.utils.json_to_sheet(loanExcelRows.length > 0 ? loanExcelRows : [{ 'Info': 'No Loan & Return Records' }]);
    XLSX.utils.book_append_sheet(wb, wsLoan, 'Loan & Return Records');
    XLSX.writeFile(wb, `GHVDM_RecordRoom_Database_${new Date().toISOString().slice(0, 10)}.xlsx`);
    logAudit('BACKUP_EXCEL', `Downloaded 17-field Excel backup (${excelRows.length} records)`);
    showToast('success', `✓ Excel Downloaded (${excelRows.length} DP Database records).`);
  };

  const handleRestoreJsonBackup = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const parsed = JSON.parse(ev.target.result);
        const list = Array.isArray(parsed.entries)
          ? parsed.entries
          : (Array.isArray(parsed.records) ? parsed.records : null);
        if (list) {
          const normalized = list.map((r, i) => normalize17Entry(r, i));
          let mergedRecords = null;
          try {
            const res = await fetch(`${API_BASE_URL}/api/record-room-inventory/restore`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ entries: normalized })
            });
            if (res.ok) {
              const data = await res.json();
              if (data && Array.isArray(data.records)) {
                mergedRecords = data.records;
              }
            }
          } catch {}
          if (mergedRecords) {
            persistEntries(mergedRecords);
          } else {
            // Merge preserving existing records if offline
            const byRef = new Map(entries.map((x) => [x.refNo || String(x.id), x]));
            normalized.forEach((x) => byRef.set(x.refNo || String(x.id), x));
            persistEntries(Array.from(byRef.values()));
          }
          if (Array.isArray(parsed.departments)) {
            setDepartments(parsed.departments);
            localStorage.setItem(STORAGE_KEYS.DEPARTMENTS, JSON.stringify(parsed.departments));
          }
          if (Array.isArray(parsed.registers)) {
            setRegisters(parsed.registers);
            localStorage.setItem(STORAGE_KEYS.REGISTERS, JSON.stringify(parsed.registers));
          }
          if (Array.isArray(parsed.temporaryTransactions) && parsed.temporaryTransactions.length > 0) {
            try {
              const tRes = await fetch(`${API_BASE_URL}/api/tenders-sql?route=record-room-inventory&action=temporary_restore`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'temporary_restore', records: parsed.temporaryTransactions }),
              });
              if (tRes.ok) {
                const tData = await tRes.json();
                if (Array.isArray(tData.records)) {
                  setTempTransactions(tData.records);
                  localStorage.setItem(TEMP_STORAGE_KEY, JSON.stringify(tData.records));
                }
              }
            } catch {
              const byTx = new Map(tempTransactions.map((t) => [t.transactionId, t]));
              parsed.temporaryTransactions.forEach((t) => {
                if (t && t.transactionId && !byTx.has(t.transactionId)) byTx.set(t.transactionId, t);
              });
              const mergedTx = Array.from(byTx.values());
              setTempTransactions(mergedTx);
              localStorage.setItem(TEMP_STORAGE_KEY, JSON.stringify(mergedTx));
            }
          }
          logAudit('RESTORE_BACKUP', `Restored ${normalized.length} 17-field records & Loan/Return history from backup into PostgreSQL`);
          showToast('success', `Backup வெற்றிகரமாக Restore செய்யப்பட்டது (${normalized.length} பதிவுகள் — 17 Fields).`);
        } else {
          showToast('error', 'தவறான Backup கோப்பு / Invalid JSON backup file.');
        }
      } catch {
        showToast('error', 'தவறான Backup கோப்பு / Invalid JSON backup file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  // Admin-Only Password Update
  const handleUpdateAdminDefaultPassword = (e) => {
    e.preventDefault();
    if (!isRecordRoomAdmin) {
      setAdminPwMsg({ type: 'error', text: 'Admin-க்கு மட்டுமே Default Password Settings அனுமதி உள்ளது.' });
      return;
    }
    const activePw = localStorage.getItem('recordRoomAdminPassword') || 'Admin';
    if (adminPwForm.currentPassword !== activePw) {
      setAdminPwMsg({ type: 'error', text: 'தற்போதைய கடவுச்சொல் தவறானது (Case-sensitive) / Current password does not match.' });
      return;
    }
    if (!adminPwForm.newPassword || adminPwForm.newPassword.length < 4) {
      setAdminPwMsg({ type: 'error', text: 'புதிய கடவுச்சொல் குறைந்தது 4 எழுத்துக்கள் இருக்க வேண்டும்.' });
      return;
    }
    if (adminPwForm.newPassword !== adminPwForm.confirmPassword) {
      setAdminPwMsg({ type: 'error', text: 'புதிய கடவுச்சொற்கள் பொருந்தவில்லை / New passwords do not match.' });
      return;
    }
    localStorage.setItem('recordRoomAdminPassword', adminPwForm.newPassword);
    setAdminPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    setAdminPwMsg({ type: 'success', text: 'Admin Default Password வெற்றிகரமாக மாற்றப்பட்டது! (Case-sensitive)' });
    logAudit('PASSWORD_CHANGE', 'Admin updated Default Password Settings');
  };

  const handleResetAdminDefaultPassword = () => {
    if (!isRecordRoomAdmin) return;
    localStorage.setItem('recordRoomAdminPassword', 'Admin');
    setAdminPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    setAdminPwMsg({ type: 'success', text: 'Default Password மீண்டும் "Admin" (Temporary – Testing Only) என அமைக்கப்பட்டது.' });
    logAudit('PASSWORD_RESET', 'Admin reset Default Password to Admin');
  };

  const navItems = [
    { key: 'DASHBOARD', label: 'Dashboard', sub: '', icon: LayoutDashboard },
    { key: 'REGISTER_RECEIVING', label: 'Register Receiving', sub: '(பதிவு & Rack)', icon: ClipboardList },
    { key: 'CASE_SHEET_RECEIVED', label: 'Patient Case Sheet Received', sub: '(மருத்துவச் சீட்டு பெறுதல்)', icon: BookOpen },
    { key: 'ACKNOWLEDGEMENT', label: 'Acknowledgement Letter', sub: '(ஒப்புதல்கடிதம்)', icon: FileText },
    { key: 'SEARCH', label: 'Search Register', sub: '(பதிவேடு தேடல்)', icon: Search },
    { key: 'PATIENT_SEARCH', label: 'Patient Search', sub: '(பேஷண்ட் தேடல்)', icon: Users },
    { key: 'REPORTS', label: 'Reports', sub: '(அறிக்கைகள்)', icon: FileSpreadsheet },
    { key: 'MASTERS', label: 'Master Setup', sub: '', icon: Settings },
    { key: 'AUDIT_TRAIL', label: 'Audit Trails', sub: '', icon: Archive },
    { key: 'BACKUP', label: 'Backup & Restore', sub: '', icon: Database },
    ...(isRecordRoomAdmin ? [{ key: 'PASSWORD_SETTINGS', label: 'Default Password Settings', sub: '', icon: Settings }] : [])
  ];

  // Stats for Dashboard Overview (Clean Register Receiving summary — NO old Almirah Grid)
  const distinctDepartmentsCount = new Set(entries.map((e) => e.department).filter(Boolean)).size;
  const distinctRacksCount = new Set(entries.map((e) => e.rackNo).filter(Boolean)).size;

  const inputStyle = {
    width: '100%',
    padding: '0.46rem 0.65rem',
    borderRadius: '0.4rem',
    border: '1.5px solid #cbd5e1',
    fontSize: '0.88rem',
    fontWeight: 600,
    color: '#0f172a',
    backgroundColor: '#ffffff',
    boxSizing: 'border-box',
    outline: 'none'
  };

  const labelStyle = {
    display: 'block',
    fontSize: '0.8rem',
    fontWeight: 800,
    color: '#0f294a',
    marginBottom: '0.28rem',
    lineHeight: 1.25
  };

  return (
    <div style={{ display: 'flex', minHeight: '100vh', backgroundColor: '#0b1c36', fontFamily: "'Segoe UI', Roboto, Arial, sans-serif" }}>
      {/* LEFT DARK SIDEBAR */}
      <aside
        style={{
          width: '235px',
          minWidth: '235px',
          backgroundColor: '#112138',
          color: '#e2e8f0',
          display: 'flex',
          flexDirection: 'column',
          borderRight: '1px solid #1e3a5f',
          padding: '1rem 0.75rem',
          boxSizing: 'border-box'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', padding: '0.35rem 0.5rem 1rem', borderBottom: '1px solid #1e3a5f', marginBottom: '0.85rem' }}>
          <Archive size={20} style={{ color: '#38bdf8' }} />
          <span style={{ fontSize: '0.98rem', fontWeight: 900, letterSpacing: '0.06em', color: '#38bdf8' }}>RECORD ROOM</span>
        </div>

        <nav style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', flex: 1 }}>
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.65rem',
                  width: '100%',
                  textAlign: 'left',
                  padding: '0.62rem 0.8rem',
                  borderRadius: '0.55rem',
                  border: 'none',
                  cursor: 'pointer',
                  background: active ? 'linear-gradient(90deg, #0284c7 0%, #0ea5e9 100%)' : 'transparent',
                  color: active ? '#ffffff' : '#cbd5e1',
                  fontWeight: active ? 800 : 600,
                  fontSize: '0.86rem',
                  boxShadow: active ? '0 4px 12px rgba(2, 132, 199, 0.35)' : 'none',
                  transition: 'all 0.15s ease'
                }}
              >
                <Icon size={17} style={{ minWidth: '17px' }} />
                <span style={{ lineHeight: 1.25 }}>
                  {item.label}
                  {item.sub && <span style={{ display: 'block', fontSize: '0.74rem', opacity: active ? 0.95 : 0.78 }}>{item.sub}</span>}
                </span>
              </button>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={handleLogout}
          style={{
            marginTop: '1rem',
            padding: '0.65rem 0.8rem',
            borderRadius: '0.5rem',
            border: '1px solid #334155',
            backgroundColor: '#1e293b',
            color: '#f87171',
            display: 'flex',
            alignItems: 'center',
            gap: '0.6rem',
            cursor: 'pointer',
            fontWeight: 700,
            fontSize: '0.86rem'
          }}
        >
          <LogOut size={16} /> Log Out
        </button>
      </aside>

      {/* RIGHT MAIN AREA */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        {/* TOP DARK HEADER BAR */}
        <header
          style={{
            backgroundColor: '#0b1c36',
            padding: '0.7rem 1.25rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderBottom: '1px solid #1e3a5f',
            gap: '1rem',
            flexWrap: 'wrap'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
            <img
              src={tnLogo}
              alt="Tamil Nadu Government Emblem"
              style={{ width: '44px', height: '44px', borderRadius: '50%', objectFit: 'cover', border: '2px solid #facc15', backgroundColor: '#ffffff' }}
            />
            <div>
              <h1 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 900, color: '#ffffff', letterSpacing: '0.01em' }}>
                Government Hospital, Virudhachalam
              </h1>
              <p style={{ margin: 0, fontSize: '0.82rem', color: '#93c5fd', fontWeight: 600 }}>
                Digital Record Room Management System (பதிவறை மேலாண்மை)
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
            <a
              href="/register-input"
              target="_blank"
              rel="noreferrer"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                backgroundColor: '#facc15',
                color: '#0b1c36',
                padding: '0.42rem 0.9rem',
                borderRadius: '999px',
                fontSize: '0.82rem',
                fontWeight: 900,
                textDecoration: 'none'
              }}
            >
              <BookOpen size={14} /> Register Input (QR / Link)
            </a>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.5rem',
                backgroundColor: '#172d4d',
                border: '1px solid #2b4c7e',
                padding: '0.45rem 0.95rem',
                borderRadius: '999px',
                color: '#e2e8f0',
                fontSize: '0.86rem',
                fontWeight: 700
              }}
            >
              <Users size={15} style={{ color: '#38bdf8' }} />
              <span>{user?.name || 'Admin'} ({user?.role || 'ADMIN'})</span>
            </div>
          </div>
        </header>

        {/* WORKSPACE BODY */}
        <main style={{ flex: 1, padding: '0.9rem 1.1rem 1.5rem', overflowY: 'auto' }}>
          {/* Toast Notification */}
          {toast.text && (
            <div
              style={{
                marginBottom: '0.8rem',
                padding: '0.65rem 1rem',
                borderRadius: '0.5rem',
                fontWeight: 700,
                fontSize: '0.88rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                backgroundColor: toast.type === 'success' ? '#dcfce7' : '#fee2e2',
                color: toast.type === 'success' ? '#14532d' : '#991b1b',
                border: `1.5px solid ${toast.type === 'success' ? '#22c55e' : '#ef4444'}`
              }}
            >
              {toast.type === 'success' ? <CheckCircle size={17} /> : <AlertTriangle size={17} />}
              <span>{toast.text}</span>
            </div>
          )}

          {/* DASHBOARD OVERVIEW (Clean summary + quick button to Register Receiving) */}
          {activeTab === 'DASHBOARD' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.9rem' }}>
                <div style={{ backgroundColor: '#ffffff', borderRadius: '0.75rem', padding: '1rem 1.2rem', border: '2px solid #93c5fd', display: 'flex', alignItems: 'center', gap: '0.9rem' }}>
                  <div style={{ width: '46px', height: '46px', borderRadius: '0.65rem', backgroundColor: '#dbeafe', color: '#1d4ed8', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <BookOpen size={22} />
                  </div>
                  <div>
                    <div style={{ fontSize: '1.6rem', fontWeight: 900, color: '#0f172a', lineHeight: 1.1 }}>{entries.length}</div>
                    <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#475569' }}>Total Registers Received</div>
                  </div>
                </div>

                <div style={{ backgroundColor: '#ffffff', borderRadius: '0.75rem', padding: '1rem 1.2rem', border: '2px solid #93c5fd', display: 'flex', alignItems: 'center', gap: '0.9rem' }}>
                  <div style={{ width: '46px', height: '46px', borderRadius: '0.65rem', backgroundColor: '#dcfce7', color: '#15803d', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Building2 size={22} />
                  </div>
                  <div>
                    <div style={{ fontSize: '1.6rem', fontWeight: 900, color: '#0f172a', lineHeight: 1.1 }}>{distinctDepartmentsCount}</div>
                    <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#475569' }}>Departments Covered</div>
                  </div>
                </div>

                <div style={{ backgroundColor: '#ffffff', borderRadius: '0.75rem', padding: '1rem 1.2rem', border: '2px solid #93c5fd', display: 'flex', alignItems: 'center', gap: '0.9rem' }}>
                  <div style={{ width: '46px', height: '46px', borderRadius: '0.65rem', backgroundColor: '#fef3c7', color: '#b45309', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Layers size={22} />
                  </div>
                  <div>
                    <div style={{ fontSize: '1.6rem', fontWeight: 900, color: '#0f172a', lineHeight: 1.1 }}>{distinctRacksCount}</div>
                    <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#475569' }}>Active Racks Used</div>
                  </div>
                </div>
              </div>

              <div style={{ backgroundColor: '#ffffff', borderRadius: '0.85rem', padding: '1.25rem', border: '2px solid #93c5fd', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem' }}>
                <div>
                  <h2 style={{ margin: '0 0 0.25rem', fontSize: '1.1rem', fontWeight: 900, color: '#0f294a' }}>
                    Register Receiving Entry – Record Room (பதிவேடு பெறுதல் பதிவு)
                  </h2>
                  <p style={{ margin: 0, fontSize: '0.86rem', color: '#475569', fontWeight: 600 }}>
                    புதிய பதிவேடுகளை Rack No., Shelf No., மற்றும் Retention Period விவரங்களுடன் பதிவு செய்யவும்.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('REGISTER_RECEIVING')}
                  style={{ padding: '0.65rem 1.35rem', borderRadius: '0.5rem', border: 'none', backgroundColor: '#15803d', color: '#ffffff', fontWeight: 800, fontSize: '0.9rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}
                >
                  <Plus size={18} /> Open Register Receiving
                </button>
              </div>
            </div>
          )}

          {/* NEW: PATIENT CASE SHEET RECEIVED (2 -> 3 -> 4 -> 2 Receiving Data Entry) */}
          {activeTab === 'CASE_SHEET_RECEIVED' && (
            <CaseSheetReceivedPanel
              onClose={() => setActiveTab('REGISTER_RECEIVING')}
              onOpenPatientSearch={() => setActiveTab('PATIENT_SEARCH')}
            />
          )}

          {/* PATIENT SEARCH — READ-ONLY PATIENT DETAILS + TEMPORARY ISSUE / RETURN / HISTORY */}
          {activeTab === 'PATIENT_SEARCH' && (
            <CaseSheetIssueReturnPanel onClose={() => setActiveTab('REGISTER_RECEIVING')} />
          )}

          {/* B – RECORD ROOM DASHBOARD: RECEIVE & RACK ENTRY + REGISTERED RECORDS LIST */}
          {(activeTab === 'REGISTER_RECEIVING' || activeTab === 'SEARCH') && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.95rem' }}>
              {/* CARD 1: Strict 3-Screen Sequential Record Room – Register Inventory Workflow */}
              {activeTab === 'REGISTER_RECEIVING' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem', minHeight: '72vh' }}>
                  {/* SCREEN 1: SEARCH SCREEN (Full Width — Shown ONLY when rrStep === 'SEARCH') */}
                  {rrStep === 'SEARCH' && (
                    <form onSubmit={handleRrSearch} style={{ backgroundColor: '#ffffff', borderRadius: '0.85rem', border: '2px solid #93c5fd', overflow: 'hidden', display: 'flex', flexDirection: 'column', boxShadow: '0 8px 22px rgba(0,0,0,0.16)', flex: 1 }}>
                      <div style={{ background: 'linear-gradient(90deg, #1d4ed8 0%, #2563eb 100%)', color: '#ffffff', padding: '0.7rem 1.1rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.6rem', fontWeight: 900, fontSize: '1.02rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                          <span style={{ width: '28px', height: '28px', borderRadius: '50%', backgroundColor: '#be123c', color: '#ffffff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.88rem', fontWeight: 900 }}>1</span>
                          <span>Search – Register Inventory</span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                          <button
                            type="button"
                            onClick={() => setShowBulkUploadPanel((prev) => !prev)}
                            style={{
                              background: 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)',
                              color: '#ffffff',
                              border: '2px solid #fecaca',
                              borderRadius: '8px',
                              padding: '0.32rem 0.85rem',
                              fontWeight: 900,
                              fontSize: '0.84rem',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.4rem',
                              boxShadow: '0 3px 10px rgba(220, 38, 38, 0.35)'
                            }}
                          >
                            <Upload size={15} />
                            <span>Bulk Upload in Excel</span>
                          </button>
                          <span style={{ fontSize: '0.8rem', fontWeight: 800, backgroundColor: 'rgba(255,255,255,0.18)', padding: '0.22rem 0.7rem', borderRadius: '999px' }}>
                            Total Records: {entries.length}
                          </span>
                        </div>
                      </div>

                      {showBulkUploadPanel && (
                        <div style={{ padding: '0 1.25rem' }}>
                          <BulkUploadRegisterPanel
                            records={pendingInventoryEntries}
                            currentLocationValues={rackEntry}
                            apiBaseUrl={API_BASE_URL}
                            showToast={showToast}
                            logAudit={logAudit}
                            onClose={() => setShowBulkUploadPanel(false)}
                            onBulkUpdateSaved={async () => {
                              try {
                                let r = await fetch(`/api/tenders-sql?route=record-room-inventory&includeReceived=true`);
                                if (!r.ok && API_BASE_URL) {
                                  r = await fetch(`${API_BASE_URL}/api/tenders-sql?route=record-room-inventory&includeReceived=true`);
                                }
                                if (!r.ok && API_BASE_URL) {
                                  r = await fetch(`${API_BASE_URL}/api/record-room-inventory`);
                                }
                                if (r.ok) {
                                  const d = await r.json();
                                  if (d && Array.isArray(d.records)) persistEntries(d.records);
                                  if (d && Array.isArray(d.inventoryRecords)) setPendingInventoryEntries(d.inventoryRecords);
                                }
                              } catch {}
                            }}
                          />
                        </div>
                      )}

                      <div style={{ padding: '1.35rem 1.25rem', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '1.25rem', flex: 1 }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.05rem' }}>
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '0.85rem' }}>
                            <div>
                              <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 800, color: '#1e293b', marginBottom: '5px' }}>Department / Ward</label>
                              <select value={rrFilter.department} onChange={(e) => setRrFilter((p) => ({ ...p, department: e.target.value }))} style={{ ...inputStyle, padding: '0.52rem 0.6rem', fontSize: '0.88rem' }}>
                                <option value="">Select</option>
                                {rrDistinctOptions.departments.map((d) => <option key={d} value={d}>{d}</option>)}
                              </select>
                            </div>
                            <div>
                              <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 800, color: '#1e293b', marginBottom: '5px' }}>Employee Name</label>
                              <select value={rrFilter.employeeName} onChange={(e) => setRrFilter((p) => ({ ...p, employeeName: e.target.value }))} style={{ ...inputStyle, padding: '0.52rem 0.6rem', fontSize: '0.88rem' }}>
                                <option value="">Select</option>
                                {rrDistinctOptions.employees.map((n) => <option key={n} value={n}>{n}</option>)}
                              </select>
                            </div>
                            <div>
                              <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 800, color: '#1e293b', marginBottom: '5px' }}>Designation</label>
                              <select value={rrFilter.designation} onChange={(e) => setRrFilter((p) => ({ ...p, designation: e.target.value }))} style={{ ...inputStyle, padding: '0.52rem 0.6rem', fontSize: '0.88rem' }}>
                                <option value="">Select</option>
                                {rrDistinctOptions.designations.map((d) => <option key={d} value={d}>{d}</option>)}
                              </select>
                            </div>
                            <div>
                              <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 800, color: '#1e293b', marginBottom: '5px' }}>Register Name</label>
                              <select value={rrFilter.registerName} onChange={(e) => setRrFilter((p) => ({ ...p, registerName: e.target.value }))} style={{ ...inputStyle, padding: '0.52rem 0.6rem', fontSize: '0.88rem' }}>
                                <option value="">Select</option>
                                {rrDistinctOptions.registers.map((r) => <option key={r} value={r}>{r}</option>)}
                              </select>
                            </div>
                          </div>

                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: '0.85rem' }}>
                            <div>
                              <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 800, color: '#1e293b', marginBottom: '5px' }}>From Date</label>
                              <input type="date" value={rrFilter.fromDate} onChange={(e) => setRrFilter((p) => ({ ...p, fromDate: e.target.value }))} style={{ ...inputStyle, padding: '0.5rem 0.55rem', fontSize: '0.86rem' }} />
                            </div>
                            <div>
                              <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 800, color: '#1e293b', marginBottom: '5px' }}>To Date</label>
                              <input type="date" value={rrFilter.toDate} onChange={(e) => setRrFilter((p) => ({ ...p, toDate: e.target.value }))} style={{ ...inputStyle, padding: '0.5rem 0.55rem', fontSize: '0.86rem' }} />
                            </div>
                            <div>
                              <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 800, color: '#1e293b', marginBottom: '5px' }}>Total Pages</label>
                              <input type="text" value={rrFilter.totalPages} onChange={(e) => setRrFilter((p) => ({ ...p, totalPages: e.target.value.replace(/\D/g, '') }))} placeholder="Enter" style={{ ...inputStyle, padding: '0.52rem 0.6rem', fontSize: '0.88rem' }} />
                            </div>
                            <div>
                              <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 800, color: '#1e293b', marginBottom: '5px' }}>Size</label>
                              <select value={rrFilter.bookSize} onChange={(e) => setRrFilter((p) => ({ ...p, bookSize: e.target.value }))} style={{ ...inputStyle, padding: '0.52rem 0.55rem', fontSize: '0.86rem' }}>
                                <option value="">Select</option>
                                {rrDistinctOptions.sizes.map((s) => <option key={s} value={s}>{s}</option>)}
                              </select>
                            </div>
                            <div>
                              <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 800, color: '#1e293b', marginBottom: '5px' }}>Register Number</label>
                              <input type="text" value={rrFilter.registerNo} onChange={(e) => setRrFilter((p) => ({ ...p, registerNo: e.target.value }))} placeholder="Enter" style={{ ...inputStyle, padding: '0.52rem 0.6rem', fontSize: '0.88rem' }} />
                            </div>
                          </div>
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'center', gap: '1rem', paddingTop: '1rem', borderTop: '1.5px solid #e2e8f0' }}>
                          <button type="submit" style={{ padding: '0.68rem 2.4rem', borderRadius: '8px', border: 'none', backgroundColor: '#15803d', color: '#ffffff', fontWeight: 900, fontSize: '0.96rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '7px' }}>
                            <Search size={17} /> Search
                          </button>
                          <button type="button" onClick={() => setRrFilter({ department: '', employeeName: '', designation: '', registerName: '', fromDate: '', toDate: '', totalPages: '', bookSize: '', registerNo: '' })} style={{ padding: '0.66rem 2rem', borderRadius: '8px', border: '2px solid #93c5fd', backgroundColor: '#ffffff', color: '#1d4ed8', fontWeight: 900, fontSize: '0.96rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '7px' }}>
                            <RotateCcw size={16} /> Clear
                          </button>
                        </div>
                      </div>
                    </form>
                  )}

                  {/* SCREEN 2: SEARCH RESULTS TABLE (Full Width — 17 Columns + Pagination + Scroll Controls) */}
                  {rrStep === 'RESULTS' && (() => {
                    const totalRecords = rrSearchResults.length;
                    const totalPagesCount = Math.max(1, Math.ceil(totalRecords / rrResultsPerPage));
                    const safePage = Math.min(Math.max(1, rrResultsPage), totalPagesCount);
                    const startIdx = (safePage - 1) * rrResultsPerPage;
                    const pagedRows = rrSearchResults.slice(startIdx, startIdx + rrResultsPerPage);

                    const buildPageNumbers = () => {
                      if (totalPagesCount <= 6) {
                        return Array.from({ length: totalPagesCount }, (_, i) => i + 1);
                      }
                      const pages = [1];
                      const startP = Math.max(2, safePage - 1);
                      const endP = Math.min(totalPagesCount - 1, safePage + 2);
                      if (startP > 2) pages.push('...');
                      for (let p = startP; p <= endP; p++) pages.push(p);
                      if (endP < totalPagesCount - 1) pages.push('...');
                      pages.push(totalPagesCount);
                      return pages;
                    };

                    const handleScrollSync = () => {
                      const el = rrResultsScrollRef.current;
                      if (!el) return;
                      const maxScroll = Math.max(1, el.scrollWidth - el.clientWidth);
                      setRrScrollRatio(Math.min(1, Math.max(0, el.scrollLeft / maxScroll)));
                    };

                    const scrollTableToRatio = (ratio) => {
                      const el = rrResultsScrollRef.current;
                      if (!el) return;
                      const clamped = Math.min(1, Math.max(0, ratio));
                      const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
                      el.scrollTo({ left: clamped * maxScroll, behavior: 'smooth' });
                      setRrScrollRatio(clamped);
                    };

                    const scrollTableBy = (delta) => {
                      const el = rrResultsScrollRef.current;
                      if (!el) return;
                      el.scrollBy({ left: delta, behavior: 'smooth' });
                      setTimeout(handleScrollSync, 180);
                    };

                    const renderPaginationBar = () => (
                      <div style={{
                        padding: '0.55rem 0.9rem',
                        backgroundColor: '#f8fafc',
                        borderTop: '1px solid #cbd5e1',
                        borderBottom: '1px solid #cbd5e1',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: '0.6rem'
                      }}>
                        <button
                          type="button"
                          disabled={safePage <= 1}
                          onClick={() => setRrResultsPage((p) => Math.max(1, p - 1))}
                          style={{
                            padding: '0.4rem 1.05rem',
                            borderRadius: '999px',
                            border: '2px solid #93c5fd',
                            background: safePage <= 1 ? '#94a3b8' : 'linear-gradient(135deg, #1d4ed8 0%, #1e40af 100%)',
                            color: '#ffffff',
                            fontWeight: 900,
                            fontSize: '0.84rem',
                            cursor: safePage <= 1 ? 'not-allowed' : 'pointer',
                            boxShadow: '0 2px 6px rgba(29, 78, 216, 0.25)'
                          }}
                        >
                          &lt;&lt;&lt; Previous
                        </button>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', fontSize: '0.84rem', fontWeight: 800, color: '#0f172a' }}>
                          <span>Page {safePage} of {totalPagesCount}</span>
                          <span style={{ color: '#94a3b8' }}>|</span>
                          <span>Total Records: {totalRecords}</span>
                          <span style={{ color: '#94a3b8' }}>|</span>
                          <span>Records per Page:</span>
                          <select
                            value={rrResultsPerPage}
                            onChange={(e) => {
                              setRrResultsPerPage(Number(e.target.value) || 10);
                              setRrResultsPage(1);
                            }}
                            style={{ padding: '0.24rem 0.5rem', borderRadius: '6px', border: '1.5px solid #94a3b8', fontWeight: 800, fontSize: '0.82rem', backgroundColor: '#ffffff' }}
                          >
                            {[10, 20, 50, 100].map((n) => (
                              <option key={n} value={n}>{n}</option>
                            ))}
                          </select>

                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', marginLeft: '0.35rem' }}>
                            <button type="button" disabled={safePage <= 1} onClick={() => setRrResultsPage(1)} style={{ padding: '0.24rem 0.5rem', borderRadius: '5px', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', fontWeight: 800, cursor: safePage <= 1 ? 'not-allowed' : 'pointer' }}>&laquo;</button>
                            <button type="button" disabled={safePage <= 1} onClick={() => setRrResultsPage((p) => Math.max(1, p - 1))} style={{ padding: '0.24rem 0.5rem', borderRadius: '5px', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', fontWeight: 800, cursor: safePage <= 1 ? 'not-allowed' : 'pointer' }}>&lsaquo;</button>
                            {buildPageNumbers().map((item, i) =>
                              item === '...' ? (
                                <span key={`dots-${i}`} style={{ padding: '0 0.25rem', fontWeight: 800, color: '#64748b' }}>...</span>
                              ) : (
                                <button
                                  key={item}
                                  type="button"
                                  onClick={() => setRrResultsPage(item)}
                                  style={{
                                    padding: '0.24rem 0.6rem',
                                    borderRadius: '5px',
                                    border: safePage === item ? '2px solid #f59e0b' : '1px solid #cbd5e1',
                                    backgroundColor: safePage === item ? '#1d4ed8' : '#ffffff',
                                    color: safePage === item ? '#ffffff' : '#0f172a',
                                    fontWeight: 900,
                                    cursor: 'pointer'
                                  }}
                                >
                                  {item}
                                </button>
                              )
                            )}
                            <button type="button" disabled={safePage >= totalPagesCount} onClick={() => setRrResultsPage((p) => Math.min(totalPagesCount, p + 1))} style={{ padding: '0.24rem 0.5rem', borderRadius: '5px', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', fontWeight: 800, cursor: safePage >= totalPagesCount ? 'not-allowed' : 'pointer' }}>&rsaquo;</button>
                            <button type="button" disabled={safePage >= totalPagesCount} onClick={() => setRrResultsPage(totalPagesCount)} style={{ padding: '0.24rem 0.5rem', borderRadius: '5px', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', fontWeight: 800, cursor: safePage >= totalPagesCount ? 'not-allowed' : 'pointer' }}>&raquo;</button>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={safePage >= totalPagesCount}
                          onClick={() => setRrResultsPage((p) => Math.min(totalPagesCount, p + 1))}
                          style={{
                            padding: '0.4rem 1.15rem',
                            borderRadius: '999px',
                            border: '2px solid #93c5fd',
                            background: safePage >= totalPagesCount ? '#94a3b8' : 'linear-gradient(135deg, #1d4ed8 0%, #1e40af 100%)',
                            color: '#ffffff',
                            fontWeight: 900,
                            fontSize: '0.84rem',
                            cursor: safePage >= totalPagesCount ? 'not-allowed' : 'pointer',
                            boxShadow: '0 2px 6px rgba(29, 78, 216, 0.25)'
                          }}
                        >
                          Next &gt;&gt;&gt;
                        </button>
                      </div>
                    );

                    return (
                      <section style={{ backgroundColor: '#ffffff', borderRadius: '0.85rem', border: '2px solid #93c5fd', overflow: 'hidden', display: 'flex', flexDirection: 'column', boxShadow: '0 8px 22px rgba(0,0,0,0.16)', flex: 1 }}>
                        <div style={{ background: 'linear-gradient(90deg, #1d4ed8 0%, #1e40af 100%)', color: '#ffffff', padding: '0.7rem 1.1rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', fontWeight: 900, fontSize: '1.02rem' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                            <span style={{ width: '28px', height: '28px', borderRadius: '50%', backgroundColor: '#be123c', color: '#ffffff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.88rem', fontWeight: 900 }}>2</span>
                            <span>Search Results – Register List (Click Register Number to view / update)</span>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                            <span style={{ fontSize: '0.8rem', fontWeight: 800, backgroundColor: 'rgba(255,255,255,0.18)', padding: '0.22rem 0.7rem', borderRadius: '999px' }}>
                              {totalRecords} Records
                            </span>
                            <button type="button" onClick={() => setRrStep('SEARCH')} style={{ padding: '0.38rem 0.9rem', borderRadius: '6px', border: 'none', backgroundColor: '#ffffff', color: '#1e3a8a', fontWeight: 900, fontSize: '0.82rem', cursor: 'pointer' }}>
                              Back to Search
                            </button>
                          </div>
                        </div>

                        <div
                          ref={rrResultsScrollRef}
                          onScroll={handleScrollSync}
                          style={{ overflowX: 'auto', flex: 1, overflowY: 'auto' }}
                        >
                          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem', minWidth: '1830px' }}>
                            <thead style={{ position: 'sticky', top: 0, zIndex: 5 }}>
                              <tr style={{ backgroundColor: '#1e3a8a', color: '#ffffff' }}>
                                {[
                                  'Sl. No.',
                                  'Register Number',
                                  'Department / Ward',
                                  'Employee Name',
                                  'Designation',
                                  'Register Name',
                                  'From Date',
                                  'To Date',
                                  'Total Pages',
                                  'Size',
                                  'Received Date',
                                  'Received ID Number',
                                  'Box Number',
                                  'Rack Number',
                                  'Shelf Number',
                                  'Retention Period',
                                  'Reference Number (Manual)',
                                  'Action'
                                ].map((col, cIdx) => (
                                  <th
                                    key={col}
                                    style={{
                                      padding: '0.62rem 0.55rem',
                                      border: '1px solid #3b82f6',
                                      whiteSpace: 'nowrap',
                                      textAlign: cIdx === 0 || cIdx === 6 || cIdx === 7 || cIdx === 8 || cIdx === 10 || cIdx === 12 || cIdx === 13 || cIdx === 14 || cIdx === 17 ? 'center' : 'left'
                                    }}
                                  >
                                    {col}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {pagedRows.map((row, idx) => {
                                const slNo = startIdx + idx + 1;
                                return (
                                  <tr
                                    key={row.id || slNo}
                                    onClick={() => handleSelectSearchRow(row)}
                                    style={{ backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafc', cursor: 'pointer', borderBottom: '1px solid #cbd5e1' }}
                                    onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = '#fef9c3'; }}
                                    onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = idx % 2 === 0 ? '#ffffff' : '#f8fafc'; }}
                                  >
                                    <td style={{ padding: '0.56rem 0.55rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 800 }}>{slNo}</td>
                                    <td style={{ padding: '0.56rem 0.6rem', border: '1px solid #e2e8f0', color: '#1d4ed8', fontWeight: 900, textDecoration: 'underline', whiteSpace: 'nowrap' }}>{row.autoNo || row.refNo || '—'}</td>
                                    <td style={{ padding: '0.56rem 0.6rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap', fontWeight: 700 }}>{row.department || row.departmentOrWard || '—'}</td>
                                    <td style={{ padding: '0.56rem 0.6rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap', fontWeight: 700 }}>{row.employeeName || row.submittedBy || '—'}</td>
                                    <td style={{ padding: '0.56rem 0.6rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap' }}>{row.designation || '—'}</td>
                                    <td style={{ padding: '0.56rem 0.6rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap', fontWeight: 800 }}>{row.registerName || '—'}</td>
                                    <td style={{ padding: '0.56rem 0.55rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap', textAlign: 'center' }}>{formatDateDMY(row.periodFrom)}</td>
                                    <td style={{ padding: '0.56rem 0.55rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap', textAlign: 'center' }}>{formatDateDMY(row.periodTo)}</td>
                                    <td style={{ padding: '0.56rem 0.55rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 800 }}>{Number(row.totalPages) || 0}</td>
                                    <td style={{ padding: '0.56rem 0.6rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap' }}>{row.bookSize || 'A4 Size Book'}</td>
                                    <td style={{ padding: '0.56rem 0.55rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap', textAlign: 'center', fontWeight: 700 }}>{row.receivedDate ? formatDateDMY(row.receivedDate) : '—'}</td>
                                    <td style={{ padding: '0.56rem 0.6rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap', fontWeight: 800, color: '#15803d' }}>{row.receivedIdNo || '—'}</td>
                                    <td style={{ padding: '0.56rem 0.55rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 800 }}>{row.boxNo || '—'}</td>
                                    <td style={{ padding: '0.56rem 0.55rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 800 }}>{row.rackNo || '—'}</td>
                                    <td style={{ padding: '0.56rem 0.55rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 800 }}>{row.shelfNo || '—'}</td>
                                    <td style={{ padding: '0.56rem 0.6rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap', fontWeight: 700 }}>{row.retentionPeriod || '5 Years'}</td>
                                    <td style={{ padding: '0.56rem 0.6rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap', fontWeight: 800 }}>{row.manualRefNo || row.refNo || '—'}</td>
                                    <td style={{ padding: '0.45rem 0.6rem', border: '1px solid #e2e8f0', textAlign: 'center', whiteSpace: 'nowrap' }}>
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          openRrEditModal(row, slNo);
                                        }}
                                        style={{
                                          padding: '0.28rem 0.75rem',
                                          borderRadius: '6px',
                                          border: '1.5px solid #2563eb',
                                          backgroundColor: '#eff6ff',
                                          color: '#1d4ed8',
                                          fontWeight: 900,
                                          fontSize: '0.78rem',
                                          cursor: 'pointer'
                                        }}
                                      >
                                        Edit
                                      </button>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>

                        {/* Horizontal Column Scroll Controls (Columns 1-10 vs 11-17) */}
                        <div style={{ padding: '0.55rem 0.9rem', backgroundColor: '#ffffff', borderTop: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-around', alignItems: 'center', fontSize: '0.82rem', fontWeight: 900, color: '#dc2626' }}>
                            <button
                              type="button"
                              onClick={() => scrollTableToRatio(0)}
                              style={{ background: 'none', border: 'none', color: '#dc2626', fontWeight: 900, cursor: 'pointer', fontSize: '0.82rem' }}
                            >
                              &larr; View Earlier Columns (1 – 10)
                            </button>
                            <button
                              type="button"
                              onClick={() => scrollTableToRatio(1)}
                              style={{ background: 'none', border: 'none', color: '#dc2626', fontWeight: 900, cursor: 'pointer', fontSize: '0.82rem' }}
                            >
                              View Later Columns (11 – 17) &rarr;
                            </button>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                            <button
                              type="button"
                              onClick={() => scrollTableBy(-360)}
                              style={{
                                padding: '0.35rem 0.9rem',
                                borderRadius: '999px',
                                border: '2px solid #93c5fd',
                                background: 'linear-gradient(135deg, #1d4ed8 0%, #1e40af 100%)',
                                color: '#ffffff',
                                fontWeight: 900,
                                fontSize: '0.8rem',
                                cursor: 'pointer',
                                whiteSpace: 'nowrap'
                              }}
                            >
                              &#9664; Scroll Left
                            </button>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              value={Math.round(rrScrollRatio * 100)}
                              onChange={(e) => scrollTableToRatio(Number(e.target.value) / 100)}
                              style={{ flex: 1, accentColor: '#2563eb', cursor: 'pointer' }}
                            />
                            <button
                              type="button"
                              onClick={() => scrollTableBy(360)}
                              style={{
                                padding: '0.35rem 0.9rem',
                                borderRadius: '999px',
                                border: '2px solid #93c5fd',
                                background: 'linear-gradient(135deg, #1d4ed8 0%, #1e40af 100%)',
                                color: '#ffffff',
                                fontWeight: 900,
                                fontSize: '0.8rem',
                                cursor: 'pointer',
                                whiteSpace: 'nowrap'
                              }}
                            >
                              Scroll Right &#9654;
                            </button>
                          </div>
                        </div>

                        {renderPaginationBar()}
                      </section>
                    );
                  })()}

                  {/* EDIT REGISTER RECEIVING DETAILS MODAL (ALL 17 FIELDS) */}
                  {rrEditModalRow && rrEditForm && (() => {
                    const deptOptions = Array.from(new Set([rrEditForm.department, ...departments, ...rrDistinctOptions.departments].filter(Boolean)));
                    const desigOptions = Array.from(new Set([rrEditForm.designation, ...DEFAULT_DESIGNATIONS, ...rrDistinctOptions.designations].filter(Boolean)));
                    const regNameOptions = Array.from(new Set([rrEditForm.registerName, ...registers, ...rrDistinctOptions.registers].filter(Boolean)));
                    const sizeOptions = Array.from(new Set([rrEditForm.bookSize, ...rrDistinctOptions.sizes].filter(Boolean)));
                    const boxOptions = Array.from(new Set([
                      rrEditForm.boxNo,
                      ...entries.map((x) => x.boxNo).filter(Boolean),
                      ...Array.from({ length: 30 }, (_, i) => `B${String(i + 1).padStart(3, '0')}`),
                      ...Array.from({ length: 30 }, (_, i) => String(i + 1))
                    ].filter(Boolean)));
                    const rackOptions = Array.from(new Set([
                      rrEditForm.rackNo,
                      ...entries.map((x) => x.rackNo).filter(Boolean),
                      ...Array.from({ length: 20 }, (_, i) => `R${String(i + 1).padStart(2, '0')}`),
                      ...Array.from({ length: 20 }, (_, i) => String(i + 1))
                    ].filter(Boolean)));
                    const shelfOptions = Array.from(new Set([
                      rrEditForm.shelfNo,
                      ...entries.map((x) => x.shelfNo).filter(Boolean),
                      ...Array.from({ length: 12 }, (_, i) => `S${String(i + 1).padStart(2, '0')}`),
                      ...Array.from({ length: 12 }, (_, i) => String(i + 1))
                    ].filter(Boolean)));
                    const retentionOptions = Array.from(new Set([rrEditForm.retentionPeriod, ...RETENTION_OPTIONS].filter(Boolean)));

                    return (
                      <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.62)', zIndex: 28000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
                        <form
                          onSubmit={handleSaveRrEditUpdate}
                          style={{
                            backgroundColor: '#ffffff',
                            borderRadius: '14px',
                            maxWidth: '940px',
                            width: '100%',
                            maxHeight: '90vh',
                            display: 'flex',
                            flexDirection: 'column',
                            overflow: 'hidden',
                            border: '2px solid #2563eb',
                            boxShadow: '0 24px 50px rgba(15, 23, 42, 0.35)'
                          }}
                        >
                          <div style={{ background: 'linear-gradient(90deg, #1e3a8a 0%, #2563eb 100%)', color: '#ffffff', padding: '0.85rem 1.2rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontWeight: 900, fontSize: '1.05rem' }}>
                            <span>EDIT REGISTER RECEIVING DETAILS</span>
                            <button
                              type="button"
                              onClick={() => { setRrEditModalRow(null); setRrEditForm(null); }}
                              style={{ background: 'rgba(255,255,255,0.2)', border: 'none', borderRadius: '6px', color: '#ffffff', padding: '0.25rem 0.65rem', cursor: 'pointer', fontWeight: 900 }}
                            >
                              ✕
                            </button>
                          </div>

                          <div style={{ padding: '1.15rem 1.25rem', overflowY: 'auto', display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.85rem' }}>
                            {/* 1. Sl. No. */}
                            <div>
                              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 800, color: '#0f172a', marginBottom: '4px' }}>1. Sl. No.</label>
                              <input type="text" value={rrEditForm.slNo} onChange={(e) => setRrEditForm((p) => ({ ...p, slNo: e.target.value }))} style={{ ...inputStyle, padding: '0.48rem 0.6rem', fontWeight: 800 }} />
                            </div>

                            {/* 2. Register Number */}
                            <div>
                              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 800, color: '#0f172a', marginBottom: '4px' }}>2. Register Number <span style={{ color: '#dc2626' }}>*</span></label>
                              <input type="text" value={rrEditForm.autoNo} onChange={(e) => setRrEditForm((p) => ({ ...p, autoNo: e.target.value }))} style={{ ...inputStyle, padding: '0.48rem 0.6rem', fontWeight: 900, color: '#1d4ed8' }} />
                            </div>

                            {/* 3. Department / Ward (Dropdown) */}
                            <div>
                              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 800, color: '#0f172a', marginBottom: '4px' }}>3. Department / Ward <span style={{ color: '#dc2626' }}>*</span></label>
                              <select value={rrEditForm.department} onChange={(e) => setRrEditForm((p) => ({ ...p, department: e.target.value }))} style={{ ...inputStyle, padding: '0.48rem 0.6rem', fontWeight: 700 }}>
                                {deptOptions.map((opt) => <option key={opt} value={opt}>{opt}</option>)}
                              </select>
                            </div>

                            {/* 4. Employee Name */}
                            <div>
                              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 800, color: '#0f172a', marginBottom: '4px' }}>4. Employee Name <span style={{ color: '#dc2626' }}>*</span></label>
                              <input type="text" value={rrEditForm.employeeName} onChange={(e) => setRrEditForm((p) => ({ ...p, employeeName: e.target.value }))} style={{ ...inputStyle, padding: '0.48rem 0.6rem', fontWeight: 700 }} />
                            </div>

                            {/* 5. Designation (Dropdown) */}
                            <div>
                              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 800, color: '#0f172a', marginBottom: '4px' }}>5. Designation <span style={{ color: '#dc2626' }}>*</span></label>
                              <select value={rrEditForm.designation} onChange={(e) => setRrEditForm((p) => ({ ...p, designation: e.target.value }))} style={{ ...inputStyle, padding: '0.48rem 0.6rem', fontWeight: 700 }}>
                                {desigOptions.map((opt) => <option key={opt} value={opt}>{opt}</option>)}
                              </select>
                            </div>

                            {/* 6. Register Name (Dropdown) */}
                            <div>
                              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 800, color: '#0f172a', marginBottom: '4px' }}>6. Register Name <span style={{ color: '#dc2626' }}>*</span></label>
                              <select value={rrEditForm.registerName} onChange={(e) => setRrEditForm((p) => ({ ...p, registerName: e.target.value }))} style={{ ...inputStyle, padding: '0.48rem 0.6rem', fontWeight: 700 }}>
                                {regNameOptions.map((opt) => <option key={opt} value={opt}>{opt}</option>)}
                              </select>
                            </div>

                            {/* 7. From Date */}
                            <div>
                              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 800, color: '#0f172a', marginBottom: '4px' }}>7. From Date <span style={{ color: '#dc2626' }}>*</span></label>
                              <input type="date" value={rrEditForm.periodFrom} onChange={(e) => setRrEditForm((p) => ({ ...p, periodFrom: e.target.value }))} style={{ ...inputStyle, padding: '0.46rem 0.6rem', fontWeight: 700 }} />
                            </div>

                            {/* 8. To Date */}
                            <div>
                              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 800, color: '#0f172a', marginBottom: '4px' }}>8. To Date <span style={{ color: '#dc2626' }}>*</span></label>
                              <input type="date" value={rrEditForm.periodTo} onChange={(e) => setRrEditForm((p) => ({ ...p, periodTo: e.target.value }))} style={{ ...inputStyle, padding: '0.46rem 0.6rem', fontWeight: 700 }} />
                            </div>

                            {/* 9. Total Pages */}
                            <div>
                              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 800, color: '#0f172a', marginBottom: '4px' }}>9. Total Pages <span style={{ color: '#dc2626' }}>*</span></label>
                              <input type="number" min="1" value={rrEditForm.totalPages} onChange={(e) => setRrEditForm((p) => ({ ...p, totalPages: e.target.value }))} style={{ ...inputStyle, padding: '0.48rem 0.6rem', fontWeight: 800 }} />
                            </div>

                            {/* 10. Size (Dropdown) */}
                            <div>
                              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 800, color: '#0f172a', marginBottom: '4px' }}>10. Size <span style={{ color: '#dc2626' }}>*</span></label>
                              <select value={rrEditForm.bookSize} onChange={(e) => setRrEditForm((p) => ({ ...p, bookSize: e.target.value }))} style={{ ...inputStyle, padding: '0.48rem 0.6rem', fontWeight: 700 }}>
                                {sizeOptions.map((opt) => <option key={opt} value={opt}>{opt}</option>)}
                              </select>
                            </div>

                            {/* 11. Received Date */}
                            <div>
                              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 800, color: '#0f172a', marginBottom: '4px' }}>11. Received Date <span style={{ color: '#dc2626' }}>*</span></label>
                              <input type="date" value={rrEditForm.receivedDate} onChange={(e) => setRrEditForm((p) => ({ ...p, receivedDate: e.target.value }))} style={{ ...inputStyle, padding: '0.46rem 0.6rem', fontWeight: 700 }} />
                            </div>

                            {/* 12. Received ID Number */}
                            <div>
                              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 800, color: '#0f172a', marginBottom: '4px' }}>12. Received ID Number</label>
                              <input type="text" value={rrEditForm.receivedIdNo} onChange={(e) => setRrEditForm((p) => ({ ...p, receivedIdNo: e.target.value }))} placeholder="Auto / Enter ID" style={{ ...inputStyle, padding: '0.48rem 0.6rem', fontWeight: 800, color: '#15803d' }} />
                            </div>

                            {/* 13. Box Number (Dropdown) */}
                            <div>
                              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 800, color: '#0f172a', marginBottom: '4px' }}>13. Box Number <span style={{ color: '#dc2626' }}>*</span></label>
                              <select value={rrEditForm.boxNo} onChange={(e) => setRrEditForm((p) => ({ ...p, boxNo: e.target.value }))} style={{ ...inputStyle, padding: '0.48rem 0.6rem', fontWeight: 800 }}>
                                {!rrEditForm.boxNo && <option value="">Select Box Number</option>}
                                {boxOptions.map((opt) => <option key={opt} value={opt}>{opt}</option>)}
                              </select>
                            </div>

                            {/* 14. Rack Number (Dropdown) */}
                            <div>
                              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 800, color: '#0f172a', marginBottom: '4px' }}>14. Rack Number <span style={{ color: '#dc2626' }}>*</span></label>
                              <select value={rrEditForm.rackNo} onChange={(e) => setRrEditForm((p) => ({ ...p, rackNo: e.target.value }))} style={{ ...inputStyle, padding: '0.48rem 0.6rem', fontWeight: 800 }}>
                                {!rrEditForm.rackNo && <option value="">Select Rack Number</option>}
                                {rackOptions.map((opt) => <option key={opt} value={opt}>{opt}</option>)}
                              </select>
                            </div>

                            {/* 15. Shelf Number (Dropdown) */}
                            <div>
                              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 800, color: '#0f172a', marginBottom: '4px' }}>15. Shelf Number <span style={{ color: '#dc2626' }}>*</span></label>
                              <select value={rrEditForm.shelfNo} onChange={(e) => setRrEditForm((p) => ({ ...p, shelfNo: e.target.value }))} style={{ ...inputStyle, padding: '0.48rem 0.6rem', fontWeight: 800 }}>
                                {!rrEditForm.shelfNo && <option value="">Select Shelf Number</option>}
                                {shelfOptions.map((opt) => <option key={opt} value={opt}>{opt}</option>)}
                              </select>
                            </div>

                            {/* 16. Retention Period (Dropdown) */}
                            <div>
                              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 800, color: '#0f172a', marginBottom: '4px' }}>16. Retention Period <span style={{ color: '#dc2626' }}>*</span></label>
                              <select value={rrEditForm.retentionPeriod} onChange={(e) => setRrEditForm((p) => ({ ...p, retentionPeriod: e.target.value }))} style={{ ...inputStyle, padding: '0.48rem 0.6rem', fontWeight: 800 }}>
                                {retentionOptions.map((opt) => <option key={opt} value={opt}>{opt}</option>)}
                              </select>
                            </div>

                            {/* 17. Reference Number (Manual) */}
                            <div style={{ gridColumn: 'span 2' }}>
                              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 800, color: '#0f172a', marginBottom: '4px' }}>17. Reference Number (Manual)</label>
                              <input type="text" value={rrEditForm.manualRefNo} onChange={(e) => setRrEditForm((p) => ({ ...p, manualRefNo: e.target.value }))} placeholder="Enter Reference Number" style={{ ...inputStyle, padding: '0.48rem 0.6rem', fontWeight: 800 }} />
                            </div>
                          </div>

                          <div style={{ padding: '0.85rem 1.25rem', backgroundColor: '#f8fafc', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                            <button
                              type="button"
                              onClick={() => { setRrEditModalRow(null); setRrEditForm(null); }}
                              style={{ padding: '0.55rem 1.35rem', borderRadius: '8px', border: '1.5px solid #cbd5e1', backgroundColor: '#ffffff', color: '#0f172a', fontWeight: 900, fontSize: '0.9rem', cursor: 'pointer' }}
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              disabled={rrEditSaving}
                              style={{ padding: '0.55rem 1.55rem', borderRadius: '8px', border: 'none', background: rrEditSaving ? '#86efac' : 'linear-gradient(135deg, #16a34a 0%, #15803d 100%)', color: '#ffffff', fontWeight: 900, fontSize: '0.9rem', cursor: rrEditSaving ? 'not-allowed' : 'pointer' }}
                            >
                              {rrEditSaving ? 'Saving...' : 'Save Update'}
                            </button>
                          </div>
                        </form>
                      </div>
                    );
                  })()}

                  {/* CENTER SCREEN SUCCESS / ERROR MESSAGE BOX */}
                  {rrCenterNotice && (
                    <div
                      onClick={() => setRrCenterNotice(null)}
                      style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.45)', zIndex: 29000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}
                    >
                      <div
                        onClick={(e) => e.stopPropagation()}
                        style={{
                          backgroundColor: '#ffffff',
                          borderRadius: '16px',
                          border: `3px solid ${rrCenterNotice.type === 'success' ? '#16a34a' : '#dc2626'}`,
                          boxShadow: '0 24px 50px rgba(15, 23, 42, 0.3)',
                          padding: '1.8rem 2.2rem',
                          maxWidth: '460px',
                          width: '100%',
                          textAlign: 'center',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          gap: '0.75rem'
                        }}
                      >
                        <div style={{
                          width: '56px',
                          height: '56px',
                          borderRadius: '50%',
                          backgroundColor: rrCenterNotice.type === 'success' ? '#dcfce7' : '#fee2e2',
                          color: rrCenterNotice.type === 'success' ? '#16a34a' : '#dc2626',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '1.8rem',
                          fontWeight: 900
                        }}>
                          {rrCenterNotice.type === 'success' ? '✓' : '✕'}
                        </div>
                        <div style={{ fontSize: '1.25rem', fontWeight: 900, color: rrCenterNotice.type === 'success' ? '#15803d' : '#b91c1c' }}>
                          {rrCenterNotice.type === 'success' ? `✓ ${rrCenterNotice.title}` : rrCenterNotice.title}
                        </div>
                        <div style={{ fontSize: '0.96rem', fontWeight: 700, color: '#334155' }}>
                          {rrCenterNotice.message}
                        </div>
                        <button
                          type="button"
                          onClick={() => setRrCenterNotice(null)}
                          style={{
                            marginTop: '0.35rem',
                            padding: '0.42rem 1.2rem',
                            borderRadius: '8px',
                            border: 'none',
                            backgroundColor: rrCenterNotice.type === 'success' ? '#16a34a' : '#dc2626',
                            color: '#ffffff',
                            fontWeight: 900,
                            fontSize: '0.84rem',
                            cursor: 'pointer'
                          }}
                        >
                          OK
                        </button>
                      </div>
                    </div>
                  )}

                  {/* SCREEN 3: SELECTED REGISTER DETAILS & INPUT (Full Width — Shown ONLY when rrStep === 'INPUT') */}
                  {rrStep === 'INPUT' && fetchedRecord && (
                    <section style={{ backgroundColor: '#ffffff', borderRadius: '0.85rem', border: '2px solid #93c5fd', overflow: 'hidden', boxShadow: '0 8px 22px rgba(0,0,0,0.16)', flex: 1, display: 'flex', flexDirection: 'column' }}>
                      <div style={{ background: 'linear-gradient(90deg, #1d4ed8 0%, #2563eb 100%)', color: '#ffffff', padding: '0.7rem 1.1rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.6rem', fontWeight: 900, fontSize: '1.02rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                          <span style={{ width: '28px', height: '28px', borderRadius: '50%', backgroundColor: '#be123c', color: '#ffffff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.88rem', fontWeight: 900 }}>3</span>
                          <span>Register Details – Update Location &amp; Retention</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowBulkUploadPanel((prev) => !prev)}
                          style={{
                            background: 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)',
                            color: '#ffffff',
                            border: '2px solid #fecaca',
                            borderRadius: '8px',
                            padding: '0.38rem 0.9rem',
                            fontWeight: 900,
                            fontSize: '0.88rem',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.45rem',
                            boxShadow: '0 3px 10px rgba(220, 38, 38, 0.35)'
                          }}
                        >
                          <Upload size={16} />
                          <span>Bulk Upload in Excel</span>
                        </button>
                      </div>

                      {showBulkUploadPanel && (
                        <div style={{ padding: '0 1.25rem' }}>
                          <BulkUploadRegisterPanel
                            records={pendingInventoryEntries}
                            currentLocationValues={rackEntry}
                            apiBaseUrl={API_BASE_URL}
                            showToast={showToast}
                            logAudit={logAudit}
                            onClose={() => setShowBulkUploadPanel(false)}
                            onBulkUpdateSaved={async () => {
                              try {
                                let r = await fetch(`/api/tenders-sql?route=record-room-inventory&includeReceived=true`);
                                if (!r.ok && API_BASE_URL) {
                                  r = await fetch(`${API_BASE_URL}/api/tenders-sql?route=record-room-inventory&includeReceived=true`);
                                }
                                if (!r.ok && API_BASE_URL) {
                                  r = await fetch(`${API_BASE_URL}/api/record-room-inventory`);
                                }
                                if (r.ok) {
                                  const d = await r.json();
                                  if (d && Array.isArray(d.records)) persistEntries(d.records);
                                  if (d && Array.isArray(d.inventoryRecords)) setPendingInventoryEntries(d.inventoryRecords);
                                }
                              } catch {}
                            }}
                          />
                        </div>
                      )}

                      <form onSubmit={handleSaveRackEntry} style={{ padding: '1.35rem 1.25rem', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '1.25rem', flex: 1 }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '0.85rem' }}>
                            {[
                              ['Register Number', fetchedRecord.autoNo || fetchedRecord.refNo || '—'],
                              ['Department / Ward', fetchedRecord.department || fetchedRecord.departmentOrWard || '—'],
                              ['Employee Name', fetchedRecord.employeeName || fetchedRecord.submittedBy || '—'],
                              ['Designation', fetchedRecord.designation || '—']
                            ].map(([lbl, val]) => (
                              <div key={lbl}>
                                <div style={{ fontSize: '0.8rem', fontWeight: 800, color: '#334155', marginBottom: '4px' }}>{lbl}</div>
                                <input disabled value={val} style={{ ...inputStyle, backgroundColor: '#e2e8f0', color: '#0f172a', fontWeight: 800, cursor: 'not-allowed', padding: '0.52rem 0.65rem' }} />
                              </div>
                            ))}
                          </div>

                          <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr 1fr 0.8fr 1fr', gap: '0.85rem' }}>
                            {[
                              ['Register Name', fetchedRecord.registerName || '—'],
                              ['From Date', formatDateDMY(fetchedRecord.periodFrom)],
                              ['To Date', formatDateDMY(fetchedRecord.periodTo)],
                              ['Total Pages', String(Number(fetchedRecord.totalPages) || 0)],
                              ['Size', fetchedRecord.bookSize || 'A4 Size Book']
                            ].map(([lbl, val]) => (
                              <div key={lbl}>
                                <div style={{ fontSize: '0.8rem', fontWeight: 800, color: '#334155', marginBottom: '4px' }}>{lbl}</div>
                                <input disabled value={val} style={{ ...inputStyle, backgroundColor: '#e2e8f0', color: '#0f172a', fontWeight: 800, cursor: 'not-allowed', padding: '0.52rem 0.65rem' }} />
                              </div>
                            ))}
                          </div>

                          {/* RECEIVED DATE (PINK) & RECEIVED ID NO. (GREEN AUTO GENERATED) */}
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '0.95rem' }}>
                            <div
                              style={{
                                backgroundColor: '#fdf2f8',
                                border: '2px solid #ec4899',
                                borderRadius: '0.7rem',
                                padding: '0.65rem 0.9rem',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: '0.75rem',
                                flexWrap: 'wrap',
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                <Calendar size={22} style={{ color: '#db2777', flexShrink: 0 }} />
                                <div>
                                  <span style={{ fontSize: '0.95rem', fontWeight: 900, color: '#1e293b' }}>
                                    Received Date <span style={{ color: '#dc2626' }}>*</span>
                                  </span>
                                  <span style={{ fontSize: '0.82rem', fontWeight: 700, color: '#475569', marginLeft: '0.35rem' }}>
                                    (DD/MM/YYYY)
                                  </span>
                                </div>
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', backgroundColor: '#ffffff', border: '2px solid #be185d', borderRadius: '0.5rem', padding: '0.28rem 0.65rem', position: 'relative' }}>
                                <span style={{ fontSize: '1.15rem', fontWeight: 900, color: '#0f172a', letterSpacing: '0.03em', minWidth: '108px' }}>
                                  {formatDateDMY(rackEntry.receivedDate)}
                                </span>
                                <input
                                  ref={rrDateInputRef}
                                  type="date"
                                  required
                                  aria-label="Received Date"
                                  value={rackEntry.receivedDate}
                                  onChange={(e) => {
                                    const nextIso = e.target.value;
                                    setRackEntry((p) => ({
                                      ...p,
                                      receivedDate: nextIso,
                                      receivedIdNo: fetchedRecord?.receivedIdNo || generateNextReceivedIdNo(nextIso),
                                    }));
                                  }}
                                  style={{
                                    position: 'absolute',
                                    opacity: 0,
                                    pointerEvents: 'none',
                                    width: '1px',
                                    height: '1px',
                                  }}
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (rrDateInputRef.current?.showPicker) {
                                      rrDateInputRef.current.showPicker();
                                    } else {
                                      rrDateInputRef.current?.focus();
                                      rrDateInputRef.current?.click();
                                    }
                                  }}
                                  title="Select Received Date"
                                  style={{
                                    background: 'none',
                                    border: 'none',
                                    padding: '2px',
                                    cursor: 'pointer',
                                    color: '#1d4ed8',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                  }}
                                >
                                  <Calendar size={19} />
                                </button>
                              </div>
                            </div>

                            <div
                              style={{
                                backgroundColor: '#dcfce7',
                                border: '2px solid #22c55e',
                                borderRadius: '0.7rem',
                                padding: '0.65rem 0.9rem',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: '0.75rem',
                                flexWrap: 'wrap',
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                <FileText size={22} style={{ color: '#15803d', flexShrink: 0 }} />
                                <div>
                                  <span style={{ fontSize: '0.95rem', fontWeight: 900, color: '#14532d' }}>
                                    Received ID No. <span style={{ color: '#dc2626' }}>*</span>
                                  </span>
                                  <span style={{ fontSize: '0.82rem', fontWeight: 700, color: '#166534', marginLeft: '0.35rem' }}>
                                    (Auto Generated)
                                  </span>
                                </div>
                              </div>
                              <input
                                type="text"
                                readOnly
                                value={rackEntry.receivedIdNo || generateNextReceivedIdNo(rackEntry.receivedDate)}
                                style={{
                                  backgroundColor: '#ffffff',
                                  border: '2px solid #16a34a',
                                  borderRadius: '0.5rem',
                                  padding: '0.32rem 0.9rem',
                                  fontSize: '1.15rem',
                                  fontWeight: 900,
                                  color: '#b91c1c',
                                  textAlign: 'center',
                                  width: '155px',
                                  cursor: 'not-allowed',
                                }}
                              />
                            </div>
                          </div>

                          <div style={{ fontSize: '0.9rem', fontWeight: 900, color: '#3730a3', backgroundColor: '#ede9fe', border: '1.5px solid #c4b5fd', padding: '0.5rem 0.85rem', borderRadius: '8px' }}>
                            Update Location &amp; Retention (Editable Fields)
                          </div>

                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '0.9rem' }}>
                            <div>
                              <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 900, color: '#0f172a', marginBottom: '5px' }}>Box Number <span style={{ color: '#dc2626' }}>*</span></label>
                              <input
                                ref={rrBoxInputRef}
                                type="text"
                                value={rackEntry.boxNo}
                                onChange={(e) => setRackEntry((p) => ({ ...p, boxNo: e.target.value }))}
                                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); rrRackInputRef.current?.focus(); } }}
                                placeholder="e.g. BX-001"
                                style={{ ...inputStyle, border: '2px solid #6366f1', fontWeight: 800, padding: '0.6rem 0.7rem', fontSize: '0.95rem' }}
                              />
                            </div>
                            <div>
                              <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 900, color: '#0f172a', marginBottom: '5px' }}>Rack Number <span style={{ color: '#dc2626' }}>*</span></label>
                              <input
                                ref={rrRackInputRef}
                                type="text"
                                value={rackEntry.rackNo}
                                onChange={(e) => setRackEntry((p) => ({ ...p, rackNo: e.target.value }))}
                                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); rrShelfInputRef.current?.focus(); } }}
                                placeholder="e.g. RK-02"
                                style={{ ...inputStyle, border: '2px solid #d97706', fontWeight: 800, padding: '0.6rem 0.7rem', fontSize: '0.95rem' }}
                              />
                            </div>
                            <div>
                              <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 900, color: '#0f172a', marginBottom: '5px' }}>Shelf Number <span style={{ color: '#dc2626' }}>*</span></label>
                              <input
                                ref={rrShelfInputRef}
                                type="text"
                                value={rackEntry.shelfNo}
                                onChange={(e) => setRackEntry((p) => ({ ...p, shelfNo: e.target.value }))}
                                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); rrRetentionSelectRef.current?.focus(); } }}
                                placeholder="e.g. SH-05"
                                style={{ ...inputStyle, border: '2px solid #16a34a', fontWeight: 800, padding: '0.6rem 0.7rem', fontSize: '0.95rem' }}
                              />
                            </div>
                            <div>
                              <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 900, color: '#0f172a', marginBottom: '5px' }}>Retention Period <span style={{ color: '#dc2626' }}>*</span></label>
                              <select
                                ref={rrRetentionSelectRef}
                                value={rackEntry.retentionPeriod}
                                onChange={(e) => {
                                  setRackEntry((p) => ({ ...p, retentionPeriod: e.target.value }));
                                  setTimeout(() => rrSaveBtnRef.current?.focus(), 20);
                                }}
                                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); rrSaveBtnRef.current?.focus(); } }}
                                style={{ ...inputStyle, border: '2px solid #7c3aed', fontWeight: 800, padding: '0.6rem 0.7rem', fontSize: '0.95rem' }}
                              >
                                {RETENTION_OPTIONS.map((opt) => <option key={opt} value={opt}>{opt}</option>)}
                              </select>
                            </div>
                          </div>
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'center', gap: '1rem', flexWrap: 'wrap', paddingTop: '1rem', borderTop: '1.5px solid #e2e8f0' }}>
                          <button ref={rrSaveBtnRef} type="submit" disabled={savingRack} style={{ minWidth: '150px', padding: '0.68rem 2rem', borderRadius: '8px', border: 'none', backgroundColor: '#15803d', color: '#ffffff', fontWeight: 900, fontSize: '0.96rem', cursor: savingRack ? 'wait' : 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '7px' }}>
                            <Save size={17} /> {savingRack ? 'Saving...' : 'Save'}
                          </button>
                          <button type="button" onClick={handlePrintRegisterStorageLabel} style={{ minWidth: '165px', padding: '0.65rem 1.8rem', borderRadius: '8px', border: '2px solid #eab308', backgroundColor: '#facc15', color: '#0f172a', fontWeight: 900, fontSize: '0.96rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '7px' }}>
                            <Printer size={17} /> Label Print
                          </button>
                          <button type="button" onClick={handleClearRackEntry} style={{ minWidth: '140px', padding: '0.65rem 1.8rem', borderRadius: '8px', border: '2px solid #93c5fd', backgroundColor: '#ffffff', color: '#1e40af', fontWeight: 900, fontSize: '0.96rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '7px' }}>
                            <RotateCcw size={16} /> Revert
                          </button>
                        </div>
                      </form>
                    </section>
                  )}

                  {/* NO DATA AVAILABLE MODAL */}
                  {rrShowNoDataModal && (
                    <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.58)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
                      <div style={{ backgroundColor: '#ffffff', borderRadius: '14px', border: '2px solid #93c5fd', boxShadow: '0 24px 60px rgba(0,0,0,0.35)', maxWidth: '420px', width: '100%', padding: '2rem 1.6rem', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.85rem' }}>
                        <div style={{ fontSize: '1.35rem', fontWeight: 900, color: '#0f172a' }}>No Data Available</div>
                        <div style={{ fontSize: '0.94rem', fontWeight: 600, color: '#475569' }}>No records found for the given search criteria.</div>
                        <button type="button" onClick={() => { setRrShowNoDataModal(false); setRrStep('SEARCH'); }} style={{ marginTop: '0.4rem', backgroundColor: '#2563eb', color: '#ffffff', border: 'none', borderRadius: '8px', padding: '0.62rem 2.6rem', fontWeight: 900, fontSize: '0.96rem', cursor: 'pointer' }}>
                          OK
                        </button>
                      </div>
                    </div>
                  )}

                  {/* SUCCESS CONFIRMATION MODAL */}
                  {rrShowSuccessModal && (
                    <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(3px)', zIndex: 100050, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
                      <div style={{ backgroundColor: '#ffffff', borderRadius: '14px', border: '2.5px solid #22c55e', boxShadow: '0 24px 60px rgba(0,0,0,0.35)', maxWidth: '580px', width: '100%', padding: '1.25rem 1.4rem', position: 'relative', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                        <button
                          type="button"
                          onClick={handleRrSuccessOk}
                          style={{ position: 'absolute', top: '0.7rem', right: '0.8rem', background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', padding: '0.2rem' }}
                        >
                          <X size={20} />
                        </button>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.75rem' }}>
                          <div style={{ width: '44px', height: '44px', borderRadius: '999px', backgroundColor: '#16a34a', color: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                            <CheckCircle size={26} />
                          </div>
                          <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#15803d' }}>
                            Register Saved Successfully!
                          </div>
                        </div>

                        <div style={{ backgroundColor: '#fefce8', border: '1.5px solid #fde047', borderRadius: '0.6rem', padding: '0.65rem 0.9rem', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', alignItems: 'center' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', borderRight: '1.5px solid #cbd5e1', paddingRight: '0.5rem' }}>
                            <Calendar size={22} style={{ color: '#1d4ed8', flexShrink: 0 }} />
                            <div>
                              <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#1e3a8a' }}>Received Date :</div>
                              <div style={{ fontSize: '1.12rem', fontWeight: 900, color: '#dc2626' }}>{rrShowSuccessModal.receivedDateDmy}</div>
                            </div>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                            <FileText size={22} style={{ color: '#15803d', flexShrink: 0 }} />
                            <div>
                              <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#1e3a8a' }}>Received ID No. :</div>
                              <div style={{ fontSize: '1.12rem', fontWeight: 900, color: '#dc2626' }}>{rrShowSuccessModal.receivedIdNo}</div>
                            </div>
                          </div>
                        </div>

                        <div style={{ backgroundColor: '#dbeafe', border: '1.5px solid #93c5fd', borderRadius: '0.6rem', padding: '0.75rem 0.9rem', fontSize: '0.86rem', color: '#0f172a', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                          <div style={{ fontWeight: 800 }}>
                            <span style={{ color: '#1d4ed8', marginRight: '0.35rem' }}>ℹ️</span>
                            <strong>Action Completed:</strong> The register{' '}
                            <span style={{ color: '#dc2626', fontWeight: 900 }}>({rrShowSuccessModal.refNo})</span> has been successfully saved.
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 700, paddingLeft: '1.1rem' }}>
                            <CheckCircle size={15} style={{ color: '#16a34a', flexShrink: 0 }} />
                            <span>The selected register has been removed from the <strong style={{ color: '#1d4ed8' }}>Register Inventory</strong> list only.</span>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 700, paddingLeft: '1.1rem' }}>
                            <CheckCircle size={15} style={{ color: '#16a34a', flexShrink: 0 }} />
                            <span>It will continue to be available in the <strong style={{ color: '#1d4ed8' }}>Record Room Dashboard</strong>.</span>
                          </div>
                        </div>

                        <div style={{ textAlign: 'center', paddingTop: '0.15rem' }}>
                          <button
                            type="button"
                            onClick={handleRrSuccessOk}
                            style={{ backgroundColor: '#15803d', color: '#ffffff', border: 'none', borderRadius: '8px', padding: '0.58rem 2.6rem', fontWeight: 900, fontSize: '0.96rem', cursor: 'pointer', boxShadow: '0 4px 12px rgba(21, 128, 61, 0.35)' }}
                          >
                            ✓ OK
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* FULL-PAGE SEARCH REGISTER – REGISTER INVENTORY | (பதிவேடு தேடல்) */}
              {activeTab === 'SEARCH' && (
              <>
              <section
                style={{
                  backgroundColor: '#ffffff',
                  borderRadius: '0.85rem',
                  border: '2px solid #2563eb',
                  overflow: 'hidden',
                  boxShadow: '0 8px 24px rgba(15, 23, 42, 0.16)',
                }}
              >
                <div
                  style={{
                    background: 'linear-gradient(90deg, #1d4ed8 0%, #2563eb 100%)',
                    color: '#ffffff',
                    padding: '0.7rem 1.15rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.55rem',
                    fontWeight: 900,
                    fontSize: '1.02rem',
                  }}
                >
                  <Search size={18} />
                  <span>Search Register – Register Inventory | (பதிவேடு தேடல்)</span>
                </div>
                <div style={{ padding: '1rem 1.15rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.75rem' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#0f172a', marginBottom: '4px' }}>Department / Ward</label>
                      <select
                        value={rrFilter.department}
                        onChange={(e) => setRrFilter((p) => ({ ...p, department: e.target.value }))}
                        style={{ width: '100%', padding: '0.48rem 0.65rem', borderRadius: '0.4rem', border: '1.5px solid #cbd5e1', fontSize: '0.83rem', fontWeight: 600, backgroundColor: '#ffffff' }}
                      >
                        <option value="">Select</option>
                        {rrDistinctOptions.departments.map((d) => (
                          <option key={d} value={d}>{d}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#0f172a', marginBottom: '4px' }}>Employee Name</label>
                      <select
                        value={rrFilter.employeeName}
                        onChange={(e) => setRrFilter((p) => ({ ...p, employeeName: e.target.value }))}
                        style={{ width: '100%', padding: '0.48rem 0.65rem', borderRadius: '0.4rem', border: '1.5px solid #cbd5e1', fontSize: '0.83rem', fontWeight: 600, backgroundColor: '#ffffff' }}
                      >
                        <option value="">Select</option>
                        {rrDistinctOptions.employees.map((emp) => (
                          <option key={emp} value={emp}>{emp}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#0f172a', marginBottom: '4px' }}>Designation</label>
                      <select
                        value={rrFilter.designation}
                        onChange={(e) => setRrFilter((p) => ({ ...p, designation: e.target.value }))}
                        style={{ width: '100%', padding: '0.48rem 0.65rem', borderRadius: '0.4rem', border: '1.5px solid #cbd5e1', fontSize: '0.83rem', fontWeight: 600, backgroundColor: '#ffffff' }}
                      >
                        <option value="">Select</option>
                        {rrDistinctOptions.designations.map((des) => (
                          <option key={des} value={des}>{des}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#0f172a', marginBottom: '4px' }}>Register Name</label>
                      <select
                        value={rrFilter.registerName}
                        onChange={(e) => setRrFilter((p) => ({ ...p, registerName: e.target.value }))}
                        style={{ width: '100%', padding: '0.48rem 0.65rem', borderRadius: '0.4rem', border: '1.5px solid #cbd5e1', fontSize: '0.83rem', fontWeight: 600, backgroundColor: '#ffffff' }}
                      >
                        <option value="">Select</option>
                        {rrDistinctOptions.registers.map((reg) => (
                          <option key={reg} value={reg}>{reg}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '0.75rem' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#0f172a', marginBottom: '4px' }}>From Date</label>
                      <input
                        type="date"
                        value={rrFilter.fromDate}
                        onChange={(e) => setRrFilter((p) => ({ ...p, fromDate: e.target.value }))}
                        style={{ width: '100%', padding: '0.45rem 0.65rem', borderRadius: '0.4rem', border: '1.5px solid #cbd5e1', fontSize: '0.83rem', fontWeight: 600, boxSizing: 'border-box' }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#0f172a', marginBottom: '4px' }}>To Date</label>
                      <input
                        type="date"
                        value={rrFilter.toDate}
                        onChange={(e) => setRrFilter((p) => ({ ...p, toDate: e.target.value }))}
                        style={{ width: '100%', padding: '0.45rem 0.65rem', borderRadius: '0.4rem', border: '1.5px solid #cbd5e1', fontSize: '0.83rem', fontWeight: 600, boxSizing: 'border-box' }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#0f172a', marginBottom: '4px' }}>Total Pages</label>
                      <input
                        type="text"
                        placeholder="Enter"
                        value={rrFilter.totalPages}
                        onChange={(e) => setRrFilter((p) => ({ ...p, totalPages: e.target.value }))}
                        style={{ width: '100%', padding: '0.45rem 0.65rem', borderRadius: '0.4rem', border: '1.5px solid #cbd5e1', fontSize: '0.83rem', fontWeight: 600, boxSizing: 'border-box' }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#0f172a', marginBottom: '4px' }}>Size</label>
                      <select
                        value={rrFilter.bookSize}
                        onChange={(e) => setRrFilter((p) => ({ ...p, bookSize: e.target.value }))}
                        style={{ width: '100%', padding: '0.48rem 0.65rem', borderRadius: '0.4rem', border: '1.5px solid #cbd5e1', fontSize: '0.83rem', fontWeight: 600, backgroundColor: '#ffffff' }}
                      >
                        <option value="">Select</option>
                        {rrDistinctOptions.sizes.map((sz) => (
                          <option key={sz} value={sz}>{sz}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#0f172a', marginBottom: '4px' }}>Register Number</label>
                      <input
                        type="text"
                        placeholder="Enter"
                        value={rrFilter.registerNo}
                        onChange={(e) => setRrFilter((p) => ({ ...p, registerNo: e.target.value }))}
                        style={{ width: '100%', padding: '0.45rem 0.65rem', borderRadius: '0.4rem', border: '1.5px solid #cbd5e1', fontSize: '0.83rem', fontWeight: 600, boxSizing: 'border-box' }}
                      />
                    </div>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'center', gap: '0.75rem', paddingTop: '0.25rem' }}>
                    <button
                      type="button"
                      onClick={() => {
                        setSearchExecuted(true);
                        setSelectedSearchRegister(null);
                      }}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', padding: '0.52rem 2rem', borderRadius: '0.45rem', border: 'none', backgroundColor: '#15803d', color: '#ffffff', fontWeight: 900, fontSize: '0.88rem', cursor: 'pointer', boxShadow: '0 3px 10px rgba(21,128,61,0.28)' }}
                    >
                      <Search size={15} /> Search
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRrFilter({
                          department: '',
                          employeeName: '',
                          designation: '',
                          registerName: '',
                          fromDate: '',
                          toDate: '',
                          totalPages: '',
                          bookSize: '',
                          registerNo: '',
                        });
                        setSearchExecuted(false);
                        setSelectedSearchRegister(null);
                      }}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', padding: '0.52rem 1.65rem', borderRadius: '0.45rem', border: '1.5px solid #94a3b8', backgroundColor: '#ffffff', color: '#1e293b', fontWeight: 800, fontSize: '0.88rem', cursor: 'pointer' }}
                    >
                      <RotateCcw size={15} /> Clear
                    </button>
                  </div>
                </div>
              </section>

              {searchExecuted && (
                <section
                  style={{
                    backgroundColor: '#ffffff',
                    borderRadius: '0.85rem',
                    border: '2px solid #60a5fa',
                    overflow: 'hidden',
                    boxShadow: '0 8px 24px rgba(15, 23, 42, 0.16)',
                    marginTop: '1rem',
                  }}
                >
                  <div
                    style={{
                      background: 'linear-gradient(90deg, #eff6ff 0%, #dbeafe 100%)',
                      borderBottom: '1.5px solid #bfdbfe',
                      padding: '0.65rem 1.1rem',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: '0.6rem',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                      <div style={{ width: '30px', height: '30px', borderRadius: '0.45rem', backgroundColor: '#1d4ed8', color: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <List size={16} />
                      </div>
                      <h3 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 900, color: '#0f294a' }}>
                        Search Results – Registered Records (முடிவுகள்)
                      </h3>
                    </div>
                    <span style={{ backgroundColor: '#2563eb', color: '#ffffff', padding: '0.28rem 0.85rem', borderRadius: '999px', fontSize: '0.78rem', fontWeight: 900 }}>
                      Total Records: {rrSearchResults.length}
                    </span>
                  </div>

                  {selectedSearchRegister && (() => {
                    const selectedActiveOut = findActiveTempOut(selectedSearchRegister);
                    return (
                    <div
                      style={{
                        backgroundColor: selectedActiveOut ? '#fff7ed' : '#f0fdf4',
                        borderBottom: selectedActiveOut ? '2px solid #f97316' : '1.5px solid #86efac',
                        padding: '0.65rem 1.1rem',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: '0.75rem',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', fontSize: '0.86rem', fontWeight: 900, color: selectedActiveOut ? '#9a3412' : '#14532d', flexWrap: 'wrap' }}>
                        <CheckCircle size={18} style={{ color: selectedActiveOut ? '#ea580c' : '#16a34a' }} />
                        <span>
                          Selected Register : {selectedSearchRegister.refNo} – {selectedSearchRegister.registerName} | Department : {selectedSearchRegister.department || selectedSearchRegister.departmentOrWard} | Register No. : {selectedSearchRegister.autoNo || `REG-${String(selectedSearchRegister.id || 1).padStart(6, '0')}`}
                        </span>
                        {selectedActiveOut && (
                          <span style={{ backgroundColor: '#dc2626', color: '#ffffff', padding: '0.18rem 0.65rem', borderRadius: '999px', fontSize: '0.74rem', fontWeight: 900 }}>
                            ALREADY ISSUED TO: {selectedActiveOut.receiverName}
                          </span>
                        )}
                      </div>
                      <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          aria-disabled={Boolean(selectedActiveOut)}
                          title={selectedActiveOut ? `Already issued to ${selectedActiveOut.receiverName}` : 'Temporary Register Issued'}
                          onClick={() => {
                            if (selectedActiveOut) {
                              setTempDuplicateWarningModal({ row: selectedSearchRegister, tx: selectedActiveOut });
                              return;
                            }
                            openTempIssueForm(selectedSearchRegister);
                          }}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.35rem',
                            padding: '0.48rem 0.95rem',
                            borderRadius: '0.45rem',
                            border: selectedActiveOut ? '1.5px solid #cbd5e1' : 'none',
                            backgroundColor: selectedActiveOut ? '#94a3b8' : '#d97706',
                            color: '#ffffff',
                            fontWeight: 900,
                            fontSize: '0.79rem',
                            cursor: selectedActiveOut ? 'not-allowed' : 'pointer',
                            opacity: selectedActiveOut ? 0.78 : 1,
                            boxShadow: selectedActiveOut ? 'none' : '0 2px 6px rgba(217,119,6,0.3)',
                          }}
                        >
                          <Plus size={14} /> Temporary Register Issued (தற்காலிக வழங்கல்)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const activeOut = findActiveTempOut(selectedSearchRegister);
                            if (!activeOut) {
                              showToast('error', `Register ${selectedSearchRegister.autoNo || selectedSearchRegister.refNo} தற்போது Temporary Issued நிலையில் இல்லை.`);
                              return;
                            }
                            setTempModalError('');
                            setTempReturnTarget(activeOut);
                            setTempReturnForm({
                              returnedBy: activeOut.receiverName || '',
                              receivedBy: localStorage.getItem('recordRoomName') || 'Record Room Officer',
                              returnRemarks: '',
                            });
                          }}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', padding: '0.48rem 0.95rem', borderRadius: '0.45rem', border: 'none', backgroundColor: '#15803d', color: '#ffffff', fontWeight: 900, fontSize: '0.79rem', cursor: 'pointer', boxShadow: '0 2px 6px rgba(21,128,61,0.3)' }}
                        >
                          <RotateCcw size={14} /> Temporary Register Received (திரும்பப் பெறுதல்)
                        </button>
                      </div>
                    </div>
                    );
                  })()}

                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem', minWidth: '1150px' }}>
                      <thead>
                        <tr style={{ backgroundColor: '#0f294a', color: '#ffffff', textAlign: 'left' }}>
                          <th style={{ padding: '0.55rem 0.6rem', border: '1px solid #1e3a5f', width: '34px', textAlign: 'center' }}></th>
                          {['Sl. No.', 'Ref. No.', 'Type', 'Department / Ward', 'Register Name', 'From Date', 'To Date', 'Total Pages', 'Size', 'Register No. (Auto)', 'Employee Name', 'Designation', 'Action'].map((h) => (
                            <th key={h} style={{ padding: '0.55rem 0.6rem', border: '1px solid #1e3a5f', fontWeight: 800, whiteSpace: 'nowrap' }}>{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {rrSearchResults.length === 0 ? (
                          <tr>
                            <td colSpan={14} style={{ padding: '1.5rem', textAlign: 'center', color: '#64748b', fontWeight: 700 }}>
                              No matching records found in DP Database.
                            </td>
                          </tr>
                        ) : (
                          rrSearchResults.map((row, idx) => {
                            const sl = idx + 1;
                            const displayAuto = row.autoNo || `REG-${String(sl).padStart(6, '0')}`;
                            const isSel = selectedSearchRegister && selectedSearchRegister.id === row.id;
                            const rowActiveOut = findActiveTempOut(row);
                            const rowBg = rowActiveOut
                              ? isSel
                                ? '#fde047'
                                : '#fed7aa'
                              : isSel
                              ? '#dcfce7'
                              : idx % 2 === 0
                              ? '#ffffff'
                              : '#f8fafc';
                            return (
                              <tr
                                key={row.id || sl}
                                onClick={() => setSelectedSearchRegister(row)}
                                style={{
                                  backgroundColor: rowBg,
                                  outline: rowActiveOut ? '2px solid #ea580c' : undefined,
                                  cursor: 'pointer',
                                }}
                              >
                                <td style={{ padding: '0.48rem 0.6rem', border: '1px solid #cbd5e1', textAlign: 'center' }}>
                                  <input
                                    type="radio"
                                    name="selectedSearchRegisterRadio"
                                    checked={Boolean(isSel)}
                                    onChange={() => setSelectedSearchRegister(row)}
                                  />
                                </td>
                                <td style={{ padding: '0.48rem 0.6rem', border: '1px solid #cbd5e1', fontWeight: 800 }}>{sl}</td>
                                <td style={{ padding: '0.48rem 0.6rem', border: '1px solid #cbd5e1', fontWeight: 900, color: '#1d4ed8', whiteSpace: 'nowrap' }}>{row.refNo}</td>
                                <td style={{ padding: '0.48rem 0.6rem', border: '1px solid #cbd5e1', fontWeight: 700 }}>{row.recordType === 'WARD' ? 'Ward-wise' : 'Department-wise'}</td>
                                <td style={{ padding: '0.48rem 0.6rem', border: '1px solid #cbd5e1', fontWeight: 800 }}>{row.department || row.departmentOrWard}</td>
                                <td style={{ padding: '0.48rem 0.6rem', border: '1px solid #cbd5e1', fontWeight: 800 }}>{row.registerName}</td>
                                <td style={{ padding: '0.48rem 0.6rem', border: '1px solid #cbd5e1', fontWeight: 700, whiteSpace: 'nowrap' }}>{formatDateDMY(row.periodFrom)}</td>
                                <td style={{ padding: '0.48rem 0.6rem', border: '1px solid #cbd5e1', fontWeight: 700, whiteSpace: 'nowrap' }}>{formatDateDMY(row.periodTo)}</td>
                                <td style={{ padding: '0.48rem 0.6rem', border: '1px solid #cbd5e1', textAlign: 'center', fontWeight: 800 }}>{Number(row.totalPages) || 0}</td>
                                <td style={{ padding: '0.48rem 0.6rem', border: '1px solid #cbd5e1', fontWeight: 700 }}>{row.bookSize || 'A4 Size Book'}</td>
                                <td style={{ padding: '0.48rem 0.6rem', border: '1px solid #cbd5e1', fontWeight: 800, color: '#1e3a8a', whiteSpace: 'nowrap' }}>{displayAuto}</td>
                                <td style={{ padding: '0.48rem 0.6rem', border: '1px solid #cbd5e1', fontWeight: 700 }}>{row.employeeName || row.submittedBy}</td>
                                <td style={{ padding: '0.48rem 0.6rem', border: '1px solid #cbd5e1', fontWeight: 700 }}>{row.designation}</td>
                                <td style={{ padding: '0.48rem 0.6rem', border: '1px solid #cbd5e1', whiteSpace: 'nowrap' }}>
                                  <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setViewingRecord({ ...row, displaySl: sl, displayAuto });
                                      }}
                                      style={{ display: 'inline-flex', alignItems: 'center', gap: '0.22rem', padding: '0.3rem 0.6rem', borderRadius: '0.35rem', border: 'none', backgroundColor: '#1d4ed8', color: '#ffffff', fontWeight: 800, fontSize: '0.74rem', cursor: 'pointer' }}
                                    >
                                      <Eye size={12} /> View
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setSelectedSearchRegister(row);
                                      }}
                                      style={{ display: 'inline-flex', alignItems: 'center', gap: '0.22rem', padding: '0.3rem 0.6rem', borderRadius: '0.35rem', border: 'none', backgroundColor: '#16a34a', color: '#ffffff', fontWeight: 800, fontSize: '0.74rem', cursor: 'pointer' }}
                                    >
                                      ✓ Select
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
                </section>
              )}

              {viewingRecord && (() => {
                const rRef = String(viewingRecord.refNo || '').trim().toLowerCase();
                const rAuto = String(viewingRecord.autoNo || viewingRecord.displayAuto || '').trim().toLowerCase();
                const rId = String(viewingRecord.id || '').trim();
                const latestTx =
                  tempTransactions.find((tx) => {
                    const txRef = String(tx.referenceNo || '').trim().toLowerCase();
                    const txAuto = String(tx.registerAutoNo || '').trim().toLowerCase();
                    const txId = String(tx.registerRecordId || '').trim();
                    return (rId && txId && rId === txId) || (rRef && txRef && rRef === txRef) || (rAuto && txAuto && rAuto === txAuto);
                  }) || null;
                const isIssuedOut = latestTx && String(latestTx.status || '').toLowerCase() !== 'returned';
                const isReturnedTx = latestTx && String(latestTx.status || '').toLowerCase() === 'returned';
                return (
                <div
                  role="dialog"
                  aria-modal="true"
                  onClick={() => setViewingRecord(null)}
                  style={{
                    position: 'fixed',
                    inset: 0,
                    zIndex: 100020,
                    backgroundColor: 'rgba(15, 23, 42, 0.7)',
                    backdropFilter: 'blur(3px)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '1rem',
                  }}
                >
                  <div
                    onClick={(e) => e.stopPropagation()}
                    style={{
                      width: '100%',
                      maxWidth: '940px',
                      backgroundColor: '#ffffff',
                      borderRadius: '0.95rem',
                      border: '2.5px solid #1d4ed8',
                      overflow: 'hidden',
                      boxShadow: '0 24px 60px rgba(15, 23, 42, 0.42)',
                    }}
                  >
                    <div
                      style={{
                        background: 'linear-gradient(135deg, #071b44 0%, #1d4ed8 100%)',
                        color: '#ffffff',
                        padding: '0.9rem 1.25rem',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', fontWeight: 900, fontSize: '1.15rem' }}>
                        <Eye size={22} />
                        <span>
                          Register Details –{' '}
                          <span style={{ color: '#fde047' }}>{viewingRecord.displayAuto || viewingRecord.refNo}</span>
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setViewingRecord(null)}
                        style={{
                          backgroundColor: '#dc2626',
                          border: '1.5px solid #ffffff',
                          color: '#ffffff',
                          borderRadius: '0.45rem',
                          padding: '0.3rem 0.55rem',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                        }}
                      >
                        <X size={20} />
                      </button>
                    </div>

                    <div
                      style={{
                        padding: '1rem 1.2rem',
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
                        gap: '1rem',
                        maxHeight: '74vh',
                        overflowY: 'auto',
                        backgroundColor: '#f8fafc',
                      }}
                    >
                      {/* LEFT COLUMN: REGISTER FULL DETAILS (17 FIELDS) */}
                      <div
                        style={{
                          backgroundColor: '#ffffff',
                          border: '2px solid #2563eb',
                          borderRadius: '0.75rem',
                          overflow: 'hidden',
                          boxShadow: '0 4px 12px rgba(37, 99, 235, 0.1)',
                        }}
                      >
                        <div
                          style={{
                            background: 'linear-gradient(90deg, #1d4ed8 0%, #2563eb 100%)',
                            color: '#ffffff',
                            padding: '0.65rem 1rem',
                            fontWeight: 900,
                            fontSize: '1.02rem',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.5rem',
                          }}
                        >
                          <BookOpen size={18} />
                          <span>Register Full Details</span>
                        </div>
                        <div style={{ padding: '0.35rem 0' }}>
                          {[
                            ['1. Sl. No.', String(viewingRecord.displaySl || '—')],
                            ['2. Ref. No.', viewingRecord.refNo || '—'],
                            ['3. Type', viewingRecord.recordType === 'WARD' ? 'Ward-wise' : 'Department-wise'],
                            ['4. Department / Ward', viewingRecord.department || viewingRecord.departmentOrWard || '—'],
                            ['5. Register Name', viewingRecord.registerName || '—'],
                            ['6. From Date', formatDateDMY(viewingRecord.periodFrom)],
                            ['7. To Date', formatDateDMY(viewingRecord.periodTo)],
                            ['8. Total Pages', String(Number(viewingRecord.totalPages) || 0)],
                            ['9. Size', viewingRecord.bookSize || 'A4 Size Book'],
                            ['10. Auto No.', viewingRecord.autoNo || viewingRecord.displayAuto || '—'],
                            ['11. Employee Name', viewingRecord.employeeName || viewingRecord.submittedBy || '—'],
                            ['12. Designation', viewingRecord.designation || '—'],
                            ['13. Maintained Date', formatDateDMY(viewingRecord.maintainedAllowedDate || viewingRecord.receivedDate || viewingRecord.createdAt)],
                            ['14. Rack No.', viewingRecord.rackNo || '—'],
                            ['15. Shelf No.', viewingRecord.shelfNo || '—'],
                            ['16. Retention Period (Years)', viewingRecord.retentionPeriod || '5 Years'],
                            ['17. Received Date', formatDateDMY(viewingRecord.receivedDate || viewingRecord.createdAt)],
                          ].map(([lbl, val], rIdx) => (
                            <div
                              key={lbl}
                              style={{
                                display: 'grid',
                                gridTemplateColumns: '175px 1fr',
                                gap: '0.5rem',
                                padding: '0.45rem 0.9rem',
                                backgroundColor: rIdx % 2 === 0 ? '#ffffff' : '#eff6ff',
                                borderBottom: '1px solid #e2e8f0',
                                fontSize: '0.9rem',
                                alignItems: 'center',
                              }}
                            >
                              <div style={{ fontWeight: 800, color: '#1e3a8a' }}>{lbl}</div>
                              <div style={{ fontWeight: 900, color: '#0f172a', wordBreak: 'break-word' }}>: &nbsp;{val}</div>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* RIGHT COLUMN: TEMPORARY REGISTER ISSUED + RECEIVED */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                        {/* TEMPORARY REGISTER ISSUED */}
                        <div
                          style={{
                            backgroundColor: '#ffffff',
                            border: '2px solid #ea580c',
                            borderRadius: '0.75rem',
                            overflow: 'hidden',
                            boxShadow: '0 4px 12px rgba(234, 88, 12, 0.12)',
                          }}
                        >
                          <div
                            style={{
                              background: 'linear-gradient(90deg, #c2410c 0%, #ea580c 100%)',
                              color: '#ffffff',
                              padding: '0.65rem 1rem',
                              fontWeight: 900,
                              fontSize: '1.02rem',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                            }}
                          >
                            <span>Temporary Register Issued</span>
                            <span
                              style={{
                                backgroundColor: isIssuedOut ? '#fde047' : '#ffffff',
                                color: isIssuedOut ? '#7c2d12' : '#475569',
                                padding: '0.15rem 0.7rem',
                                borderRadius: '999px',
                                fontSize: '0.78rem',
                                fontWeight: 900,
                              }}
                            >
                              {isIssuedOut ? 'Issued' : latestTx ? 'Previously Issued' : 'Available'}
                            </span>
                          </div>
                          <div style={{ padding: '0.4rem 0' }}>
                            {[
                              ['Received By', latestTx?.receiverName || '—', false],
                              ['Designation', latestTx?.receiverDesignation || '—', false],
                              ['Office / Address', latestTx?.receiverInstitution || latestTx?.receiverAddress || '—', false],
                              ['Issued Date', latestTx ? formatDateDMY(latestTx.issueDate) : '—', false],
                              ['Return Date', latestTx ? formatDateDMY(latestTx.expectedReturnDate) : '—', Boolean(isIssuedOut)],
                              ['Phone', latestTx?.phoneNumber || '—', false],
                            ].map(([lbl, val, highlightRed], idx2) => (
                              <div
                                key={lbl}
                                style={{
                                  display: 'grid',
                                  gridTemplateColumns: '145px 1fr',
                                  gap: '0.5rem',
                                  padding: '0.48rem 0.9rem',
                                  backgroundColor: idx2 % 2 === 0 ? '#ffffff' : '#fff7ed',
                                  borderBottom: '1px solid #fed7aa',
                                  fontSize: '0.9rem',
                                }}
                              >
                                <div style={{ fontWeight: 800, color: '#9a3412' }}>{lbl}</div>
                                <div style={{ fontWeight: 900, color: highlightRed ? '#dc2626' : '#0f172a' }}>: &nbsp;{val}</div>
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* TEMPORARY REGISTER RECEIVED */}
                        <div
                          style={{
                            backgroundColor: '#ffffff',
                            border: '2px solid #16a34a',
                            borderRadius: '0.75rem',
                            overflow: 'hidden',
                            boxShadow: '0 4px 12px rgba(22, 163, 74, 0.12)',
                          }}
                        >
                          <div
                            style={{
                              background: 'linear-gradient(90deg, #15803d 0%, #16a34a 100%)',
                              color: '#ffffff',
                              padding: '0.65rem 1rem',
                              fontWeight: 900,
                              fontSize: '1.02rem',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                            }}
                          >
                            <span>Temporary Register Received</span>
                            <span
                              style={{
                                backgroundColor: isReturnedTx ? '#bbf7d0' : '#ffffff',
                                color: isReturnedTx ? '#14532d' : '#475569',
                                padding: '0.15rem 0.7rem',
                                borderRadius: '999px',
                                fontSize: '0.78rem',
                                fontWeight: 900,
                              }}
                            >
                              {isReturnedTx ? 'Received' : isIssuedOut ? 'Pending Return' : 'In Stock'}
                            </span>
                          </div>
                          <div style={{ padding: '0.4rem 0' }}>
                            {[
                              ['Issued By', latestTx?.issuedBy || '—'],
                              ['Returned By', latestTx?.returnedBy || '—'],
                              ['Received By', latestTx?.receivedBy || '—'],
                              ['Received Date', latestTx?.returnedAt || '—'],
                              ['Remarks', latestTx?.returnRemarks || latestTx?.remarks || '—'],
                            ].map(([lbl, val], idx3) => (
                              <div
                                key={lbl}
                                style={{
                                  display: 'grid',
                                  gridTemplateColumns: '145px 1fr',
                                  gap: '0.5rem',
                                  padding: '0.48rem 0.9rem',
                                  backgroundColor: idx3 % 2 === 0 ? '#ffffff' : '#f0fdf4',
                                  borderBottom: '1px solid #bbf7d0',
                                  fontSize: '0.9rem',
                                }}
                              >
                                <div style={{ fontWeight: 800, color: '#166534' }}>{lbl}</div>
                                <div style={{ fontWeight: 900, color: '#0f172a' }}>: &nbsp;{val}</div>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div
                      style={{
                        padding: '0.75rem 1.25rem',
                        borderTop: '1.5px solid #cbd5e1',
                        backgroundColor: '#f1f5f9',
                        display: 'flex',
                        justifyContent: 'flex-end',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => setViewingRecord(null)}
                        style={{
                          padding: '0.55rem 1.75rem',
                          borderRadius: '0.5rem',
                          border: 'none',
                          backgroundColor: '#1d4ed8',
                          color: '#ffffff',
                          fontWeight: 900,
                          fontSize: '0.92rem',
                          cursor: 'pointer',
                          boxShadow: '0 4px 10px rgba(29, 78, 216, 0.25)',
                        }}
                      >
                        ✕ Close
                      </button>
                    </div>
                  </div>
                </div>
                );
              })()}

              {/* DUPLICATE ISSUE WARNING MODAL: REGISTER NOT AVAILABLE! */}
              {tempDuplicateWarningModal && (
                <div
                  role="dialog"
                  aria-modal="true"
                  style={{
                    position: 'fixed',
                    inset: 0,
                    zIndex: 100060,
                    backgroundColor: 'rgba(15, 23, 42, 0.72)',
                    backdropFilter: 'blur(3px)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '1rem',
                  }}
                >
                  <div
                    style={{
                      width: '100%',
                      maxWidth: '610px',
                      backgroundColor: '#fff5f5',
                      borderRadius: '0.95rem',
                      border: '3px solid #dc2626',
                      boxShadow: '0 24px 60px rgba(185, 28, 28, 0.45)',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        background: 'linear-gradient(135deg, #b91c1c 0%, #ef4444 100%)',
                        color: '#ffffff',
                        padding: '0.95rem 1.25rem',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '0.65rem',
                      }}
                    >
                      <AlertTriangle size={28} />
                      <span style={{ fontSize: '1.25rem', fontWeight: 900, letterSpacing: '0.02em' }}>
                        ⚠️ REGISTER NOT AVAILABLE!
                      </span>
                    </div>
                    <div style={{ padding: '1.1rem 1.25rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                      <p style={{ margin: 0, textAlign: 'center', fontSize: '0.98rem', fontWeight: 900, color: '#0f172a' }}>
                        This register has already been temporarily issued to another person.
                      </p>

                      <div
                        style={{
                          backgroundColor: '#eff6ff',
                          border: '1.5px solid #93c5fd',
                          borderRadius: '0.65rem',
                          padding: '0.85rem 1rem',
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
                          gap: '0.55rem 1rem',
                          fontSize: '0.88rem',
                          color: '#0f172a',
                        }}
                      >
                        <div>
                          <span style={{ fontWeight: 800, color: '#1e3a8a' }}>Register Name: </span>
                          <strong>{tempDuplicateWarningModal.tx?.registerName || tempDuplicateWarningModal.row?.registerName || '—'}</strong>
                        </div>
                        <div>
                          <span style={{ fontWeight: 800, color: '#1e3a8a' }}>Previously Issued To: </span>
                          <strong>{tempDuplicateWarningModal.tx?.receiverName || '—'}</strong>
                        </div>
                        <div>
                          <span style={{ fontWeight: 800, color: '#1e3a8a' }}>Register Reference No.: </span>
                          <strong>{tempDuplicateWarningModal.tx?.referenceNo || tempDuplicateWarningModal.row?.refNo || '—'}</strong>
                        </div>
                        <div>
                          <span style={{ fontWeight: 800, color: '#1e3a8a' }}>Issue Date: </span>
                          <strong>{formatDateDMY(tempDuplicateWarningModal.tx?.issueDate)}</strong>
                        </div>
                        <div>
                          <span style={{ fontWeight: 800, color: '#1e3a8a' }}>Register Auto Number: </span>
                          <strong>{tempDuplicateWarningModal.tx?.registerAutoNo || tempDuplicateWarningModal.row?.autoNo || '—'}</strong>
                        </div>
                        <div>
                          <span style={{ fontWeight: 800, color: '#1e3a8a' }}>Expected Return Date: </span>
                          <strong style={{ color: '#dc2626' }}>{formatDateDMY(tempDuplicateWarningModal.tx?.expectedReturnDate)}</strong>
                        </div>
                      </div>

                      <div
                        style={{
                          backgroundColor: '#dc2626',
                          color: '#ffffff',
                          borderRadius: '0.5rem',
                          padding: '0.55rem 0.9rem',
                          textAlign: 'center',
                          fontWeight: 900,
                          fontSize: '0.9rem',
                          letterSpacing: '0.02em',
                        }}
                      >
                        🔴 CURRENT STATUS: <span style={{ color: '#fde047' }}>ALREADY ISSUED</span> – NOT AVAILABLE IN STOCK.
                      </div>

                      <div style={{ textAlign: 'center', paddingTop: '0.15rem' }}>
                        <button
                          type="button"
                          onClick={() => setTempDuplicateWarningModal(null)}
                          style={{
                            backgroundColor: '#1d4ed8',
                            color: '#ffffff',
                            border: 'none',
                            borderRadius: '0.5rem',
                            padding: '0.6rem 2.6rem',
                            fontSize: '0.95rem',
                            fontWeight: 900,
                            cursor: 'pointer',
                            boxShadow: '0 4px 12px rgba(29, 78, 216, 0.35)',
                          }}
                        >
                          ✓ OK
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* CARD 3: TEMPORARY RECEIVED & ISSUED REGISTER REPORT + COUNT + AUDIT TRAIL */}
              <section
                style={{
                  backgroundColor: '#ffffff',
                  borderRadius: '0.85rem',
                  border: '2px solid #f59e0b',
                  overflow: 'hidden',
                  boxShadow: '0 10px 25px rgba(0, 0, 0, 0.18)',
                  marginTop: '1rem',
                }}
              >
                <div
                  style={{
                    background: 'linear-gradient(90deg, #fffbeb 0%, #fef3c7 100%)',
                    borderBottom: '1.5px solid #fde68a',
                    padding: '0.75rem 1.1rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '0.75rem',
                  }}
                >
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 900, color: '#78350f' }}>
                      Temporary Register Received &amp; Issued — Report (அதிகபட்சம் 2 நாட்கள்)
                    </h3>
                    <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#92400e', marginTop: '2px' }}>
                      Total Registered: <strong>{entries.length}</strong> | Currently Out (Issued): <strong style={{ color: '#b91c1c' }}>{totalTempOutCount}</strong> | Available: <strong style={{ color: '#15803d' }}>{Math.max(0, entries.length - totalTempOutCount)}</strong> | Returned History: <strong>{tempTransactions.filter((t) => String(t.status || '').toLowerCase() === 'returned').length}</strong>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={handleDownloadTempExcel}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', padding: '0.45rem 0.9rem', borderRadius: '0.45rem', border: 'none', backgroundColor: '#0f766e', color: '#ffffff', fontWeight: 900, fontSize: '0.78rem', cursor: 'pointer' }}
                    >
                      <FileSpreadsheet size={14} /> Download Excel (.xlsx)
                    </button>
                  </div>
                </div>

                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.79rem', minWidth: '1200px' }}>
                    <thead>
                      <tr style={{ backgroundColor: '#0f294a', color: '#ffffff', textAlign: 'left' }}>
                        {[
                          'Sl. No.',
                          'Register Reference Number',
                          'Register Name',
                          'Register Auto Number',
                          'Loan Received By',
                          'Designation',
                          'Office Address',
                          'Phone Number',
                          'Aadhaar Number',
                          'Loan Issued Date',
                          'Expected Return Date',
                          'Actual Return Date',
                          'Returned By',
                          'Received By',
                          'Transaction Status',
                          'Remarks',
                          'Action',
                        ].map((h) => (
                          <th key={h} style={{ padding: '0.58rem 0.65rem', border: '1px solid #1e3a5f', fontWeight: 800, whiteSpace: 'nowrap' }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {tempTransactions.length === 0 ? (
                        <tr>
                          <td colSpan={17} style={{ padding: '1.25rem', textAlign: 'center', color: '#64748b', fontWeight: 700 }}>
                            Temporary Register Issued பதிவுகள் எதுவும் இல்லை. மேலே உள்ள &quot;Temporary Register Issued&quot; பட்டனை Click செய்து பதிவு செய்யவும்.
                          </td>
                        </tr>
                      ) : (
                        tempTransactions.map((tx, idx) => {
                          const st = computeTempStatus(tx);
                          const stColor =
                            st === 'Returned'
                              ? { bg: '#dcfce7', text: '#15803d', border: '#86efac' }
                              : st === 'Overdue'
                              ? { bg: '#fee2e2', text: '#b91c1c', border: '#fca5a5' }
                              : st === 'Pending Return'
                              ? { bg: '#fef3c7', text: '#b45309', border: '#fcd34d' }
                              : { bg: '#dbeafe', text: '#1d4ed8', border: '#93c5fd' };
                          return (
                            <tr key={tx.transactionId || idx} style={{ backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                              <td style={{ padding: '0.5rem 0.65rem', border: '1px solid #cbd5e1', fontWeight: 800 }}>{idx + 1}</td>
                              <td style={{ padding: '0.5rem 0.65rem', border: '1px solid #cbd5e1', fontWeight: 900, color: '#1d4ed8', whiteSpace: 'nowrap' }}>{tx.referenceNo}</td>
                              <td style={{ padding: '0.5rem 0.65rem', border: '1px solid #cbd5e1', fontWeight: 800, color: '#0f172a' }}>{tx.registerName}</td>
                              <td style={{ padding: '0.5rem 0.65rem', border: '1px solid #cbd5e1', fontWeight: 800, color: '#4c1d95', whiteSpace: 'nowrap' }}>{tx.registerAutoNo || '—'}</td>
                              <td style={{ padding: '0.5rem 0.65rem', border: '1px solid #cbd5e1', fontWeight: 800 }}>{tx.receiverName}</td>
                              <td style={{ padding: '0.5rem 0.65rem', border: '1px solid #cbd5e1', fontWeight: 700 }}>{tx.receiverDesignation || '—'}</td>
                              <td style={{ padding: '0.5rem 0.65rem', border: '1px solid #cbd5e1', fontWeight: 600 }}>{tx.receiverAddress || tx.receiverInstitution || '—'}</td>
                              <td style={{ padding: '0.5rem 0.65rem', border: '1px solid #cbd5e1', fontWeight: 700, whiteSpace: 'nowrap' }}>{tx.phoneNumber || '—'}</td>
                              <td style={{ padding: '0.5rem 0.65rem', border: '1px solid #cbd5e1', fontWeight: 700, whiteSpace: 'nowrap' }}>{tx.aadhaarNumber || '—'}</td>
                              <td style={{ padding: '0.5rem 0.65rem', border: '1px solid #cbd5e1', fontWeight: 700, whiteSpace: 'nowrap' }}>{formatDateDMY(tx.issueDate)}</td>
                              <td style={{ padding: '0.5rem 0.65rem', border: '1px solid #cbd5e1', fontWeight: 800, color: '#b45309', whiteSpace: 'nowrap' }}>{formatDateDMY(tx.expectedReturnDate)}</td>
                              <td style={{ padding: '0.5rem 0.65rem', border: '1px solid #cbd5e1', fontWeight: 700, whiteSpace: 'nowrap' }}>{tx.returnedAt || '—'}</td>
                              <td style={{ padding: '0.5rem 0.65rem', border: '1px solid #cbd5e1', fontWeight: 700 }}>{tx.returnedBy || '—'}</td>
                              <td style={{ padding: '0.5rem 0.65rem', border: '1px solid #cbd5e1', fontWeight: 700 }}>{tx.receivedBy || '—'}</td>
                              <td style={{ padding: '0.5rem 0.65rem', border: '1px solid #cbd5e1', whiteSpace: 'nowrap' }}>
                                <span style={{ display: 'inline-block', padding: '2px 8px', borderRadius: '999px', fontWeight: 900, fontSize: '0.73rem', backgroundColor: stColor.bg, color: stColor.text, border: `1px solid ${stColor.border}` }}>
                                  {st}
                                </span>
                              </td>
                              <td style={{ padding: '0.5rem 0.65rem', border: '1px solid #cbd5e1', fontWeight: 600 }}>{tx.remarks || tx.returnRemarks || '—'}</td>
                              <td style={{ padding: '0.5rem 0.65rem', border: '1px solid #cbd5e1', whiteSpace: 'nowrap' }}>
                                <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                                  <button
                                    type="button"
                                    onClick={() => setTempLetterModalTx(tx)}
                                    style={{ backgroundColor: '#1d4ed8', color: '#ffffff', border: 'none', borderRadius: '0.35rem', padding: '0.3rem 0.6rem', fontSize: '0.73rem', fontWeight: 800, cursor: 'pointer' }}
                                  >
                                    📄 Letter
                                  </button>
                                  {st !== 'Returned' && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setTempReturnTarget(tx);
                                        setTempReturnForm({
                                          returnedBy: tx.receiverName || '',
                                          receivedBy: localStorage.getItem('recordRoomName') || 'Record Room Officer',
                                          returnRemarks: '',
                                        });
                                      }}
                                      style={{ backgroundColor: '#15803d', color: '#ffffff', border: 'none', borderRadius: '0.35rem', padding: '0.3rem 0.6rem', fontSize: '0.73rem', fontWeight: 800, cursor: 'pointer' }}
                                    >
                                      ↩ Return
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                {tempAuditList.length > 0 && (
                  <div style={{ padding: '0.75rem 1.1rem', borderTop: '1px solid #e2e8f0', backgroundColor: '#f8fafc' }}>
                    <div style={{ fontSize: '0.8rem', fontWeight: 900, color: '#0f294a', marginBottom: '0.4rem' }}>
                      Temporary Register Audit Trail ({tempAuditList.length})
                    </div>
                    <div style={{ maxHeight: '140px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.75rem' }}>
                      {tempAuditList.slice(0, 30).map((a, idx) => (
                        <div key={a.id || idx} style={{ padding: '0.35rem 0.6rem', backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '0.35rem', display: 'flex', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap' }}>
                          <span><strong>[{a.transactionId}] {a.action}</strong> — {a.details}</span>
                          <span style={{ color: '#64748b', fontWeight: 700 }}>{a.actorName} • {String(a.createdAt || '')}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>

              {/* MODAL 1: TEMPORARY RECEIVED & ISSUED ENTRY FORM */}
              {tempIssueModalOpen && (
                <div role="dialog" aria-modal="true" style={{ position: 'fixed', inset: 0, zIndex: 100030, backgroundColor: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
                  <form noValidate onSubmit={handleSubmitTempIssue} style={{ width: '100%', maxWidth: '760px', backgroundColor: '#ffffff', borderRadius: '0.9rem', border: '2px solid #b45309', overflow: 'hidden', boxShadow: '0 24px 55px rgba(15,23,42,0.35)' }}>
                    <div style={{ background: 'linear-gradient(135deg, #78350f 0%, #b45309 100%)', color: '#ffffff', padding: '0.85rem 1.2rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span style={{ fontWeight: 900, fontSize: '1rem' }}>Temporary Register Received &amp; Issued Entry Form (Max 2 Days)</span>
                      <button type="button" onClick={() => setTempIssueModalOpen(false)} style={{ background: 'rgba(255,255,255,0.2)', border: 'none', color: '#fff', borderRadius: '0.35rem', padding: '0.25rem 0.5rem', cursor: 'pointer' }}><X size={18} /></button>
                    </div>
                    <div style={{ padding: '1rem 1.2rem', maxHeight: '74vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.9rem', fontSize: '0.82rem' }}>
                      {/* A. RECEIVER DETAILS */}
                      <div style={{ border: '1px solid #cbd5e1', borderRadius: '0.6rem', padding: '0.75rem', backgroundColor: '#f8fafc' }}>
                        <div style={{ fontWeight: 900, color: '#1e3a8a', marginBottom: '0.5rem' }}>A. Receiver Details (பதிவேட்டைப் பெறுபவரின் விவரங்கள்)</div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.6rem' }}>
                          <div>
                            <label style={{ display: 'block', fontWeight: 800, marginBottom: '2px' }}>1. Name *</label>
                            <input required type="text" value={tempIssueForm.receiverName} onChange={(e) => setTempIssueForm((p) => ({ ...p, receiverName: e.target.value }))} style={{ width: '100%', padding: '0.42rem 0.6rem', borderRadius: '0.4rem', border: '1px solid #94a3b8', boxSizing: 'border-box' }} />
                          </div>
                          <div>
                            <label style={{ display: 'block', fontWeight: 800, marginBottom: '2px' }}>2. Designation *</label>
                            <input required type="text" value={tempIssueForm.receiverDesignation} onChange={(e) => setTempIssueForm((p) => ({ ...p, receiverDesignation: e.target.value }))} style={{ width: '100%', padding: '0.42rem 0.6rem', borderRadius: '0.4rem', border: '1px solid #94a3b8', boxSizing: 'border-box' }} />
                          </div>
                          <div>
                            <label style={{ display: 'block', fontWeight: 800, marginBottom: '2px' }}>3. Full Address *</label>
                            <input required type="text" value={tempIssueForm.receiverAddress} onChange={(e) => setTempIssueForm((p) => ({ ...p, receiverAddress: e.target.value }))} style={{ width: '100%', padding: '0.42rem 0.6rem', borderRadius: '0.4rem', border: '1px solid #94a3b8', boxSizing: 'border-box' }} />
                          </div>
                          <div>
                            <label style={{ display: 'block', fontWeight: 800, marginBottom: '2px' }}>4. Institution / Department Address *</label>
                            <input required type="text" value={tempIssueForm.receiverInstitution} onChange={(e) => setTempIssueForm((p) => ({ ...p, receiverInstitution: e.target.value }))} style={{ width: '100%', padding: '0.42rem 0.6rem', borderRadius: '0.4rem', border: '1px solid #94a3b8', boxSizing: 'border-box' }} />
                          </div>
                          <div>
                            <label style={{ display: 'block', fontWeight: 800, marginBottom: '2px' }}>Phone Number *</label>
                            <input required type="tel" placeholder="10-digit mobile" value={tempIssueForm.phoneNumber} onChange={(e) => setTempIssueForm((p) => ({ ...p, phoneNumber: e.target.value }))} style={{ width: '100%', padding: '0.42rem 0.6rem', borderRadius: '0.4rem', border: '1px solid #94a3b8', boxSizing: 'border-box' }} />
                          </div>
                        </div>
                      </div>

                      {/* B. REGISTER DETAILS */}
                      <div style={{ border: '1px solid #fcd34d', borderRadius: '0.6rem', padding: '0.75rem', backgroundColor: '#fffbeb' }}>
                        <div style={{ fontWeight: 900, color: '#92400e', marginBottom: '0.5rem' }}>B. Register Details (பதிவேட்டு விவரங்கள்)</div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.6rem' }}>
                          <div style={{ gridColumn: '1 / -1' }}>
                            <label style={{ display: 'block', fontWeight: 800, marginBottom: '2px' }}>Select from Registered Master List (Optional Auto-Fill)</label>
                            <select
                              value={tempIssueForm.registerRecordId}
                              onChange={(e) => {
                                const recIdx = entries.findIndex((x) => String(x.id) === e.target.value);
                                const rec = recIdx >= 0 ? entries[recIdx] : null;
                                if (rec) {
                                  setTempIssueForm((p) => ({
                                    ...p,
                                    registerRecordId: String(rec.id),
                                    registerAutoNo: rec.autoNo || `REG-${String(recIdx + 1).padStart(6, '0')}`,
                                    registerName: rec.registerName || '',
                                    referenceNo: rec.refNo || rec.autoNo || '',
                                  }));
                                }
                              }}
                              style={{ width: '100%', padding: '0.42rem 0.6rem', borderRadius: '0.4rem', border: '1px solid #d97706', backgroundColor: '#ffffff', fontWeight: 700 }}
                            >
                              <option value="">-- Select Registered Record --</option>
                              {entries.map((r) => (
                                <option key={r.id} value={r.id}>
                                  {r.autoNo || r.refNo} — {r.registerName} ({r.department || r.departmentOrWard})
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label style={{ display: 'block', fontWeight: 800, marginBottom: '2px' }}>5. Register Name *</label>
                            <input required type="text" value={tempIssueForm.registerName} onChange={(e) => setTempIssueForm((p) => ({ ...p, registerName: e.target.value }))} style={{ width: '100%', padding: '0.42rem 0.6rem', borderRadius: '0.4rem', border: '1px solid #94a3b8', boxSizing: 'border-box' }} />
                          </div>
                          <div>
                            <label style={{ display: 'block', fontWeight: 800, marginBottom: '2px' }}>6. Register Reference Number *</label>
                            <input required type="text" value={tempIssueForm.referenceNo} onChange={(e) => setTempIssueForm((p) => ({ ...p, referenceNo: e.target.value }))} style={{ width: '100%', padding: '0.42rem 0.6rem', borderRadius: '0.4rem', border: '1px solid #94a3b8', boxSizing: 'border-box' }} />
                          </div>
                          <div>
                            <label style={{ display: 'block', fontWeight: 800, marginBottom: '2px' }}>7. Number of Registers *</label>
                            <input required type="number" min="1" value={tempIssueForm.numberOfRegisters} onChange={(e) => setTempIssueForm((p) => ({ ...p, numberOfRegisters: Math.max(1, Number(e.target.value || 1)) }))} style={{ width: '100%', padding: '0.42rem 0.6rem', borderRadius: '0.4rem', border: '1px solid #94a3b8', boxSizing: 'border-box' }} />
                          </div>
                          <div>
                            <label style={{ display: 'block', fontWeight: 800, marginBottom: '2px' }}>8. Issue Date *</label>
                            <input
                              required
                              type="date"
                              value={tempIssueForm.issueDate}
                              onChange={(e) => setTempIssueForm((p) => ({ ...p, issueDate: e.target.value, expectedReturnDate: addDaysIso(e.target.value, 2) }))}
                              style={{ width: '100%', padding: '0.42rem 0.6rem', borderRadius: '0.4rem', border: '1px solid #94a3b8', boxSizing: 'border-box' }}
                            />
                          </div>
                          <div>
                            <label style={{ display: 'block', fontWeight: 800, marginBottom: '2px' }}>9. Expected Return Date (Max 2 Days) *</label>
                            <input
                              required
                              type="date"
                              min={tempIssueForm.issueDate}
                              max={addDaysIso(tempIssueForm.issueDate, 2)}
                              value={tempIssueForm.expectedReturnDate}
                              onChange={(e) => setTempIssueForm((p) => ({ ...p, expectedReturnDate: e.target.value }))}
                              style={{ width: '100%', padding: '0.42rem 0.6rem', borderRadius: '0.4rem', border: '1px solid #94a3b8', boxSizing: 'border-box' }}
                            />
                          </div>
                          <div>
                            <label style={{ display: 'block', fontWeight: 800, marginBottom: '2px' }}>Register Auto Number</label>
                            <input type="text" value={tempIssueForm.registerAutoNo} onChange={(e) => setTempIssueForm((p) => ({ ...p, registerAutoNo: e.target.value }))} style={{ width: '100%', padding: '0.42rem 0.6rem', borderRadius: '0.4rem', border: '1px solid #94a3b8', boxSizing: 'border-box' }} />
                          </div>
                          <div>
                            <label style={{ display: 'block', fontWeight: 800, marginBottom: '2px' }}>10. Maximum Temporary Period</label>
                            <input readOnly type="text" value="அதிகபட்சம் 2 நாட்கள் (Max 2 Days)" style={{ width: '100%', padding: '0.42rem 0.6rem', borderRadius: '0.4rem', border: '1px solid #cbd5e1', backgroundColor: '#f1f5f9', fontWeight: 900, color: '#b91c1c', boxSizing: 'border-box' }} />
                          </div>
                          <div style={{ gridColumn: '1 / -1' }}>
                            <label style={{ display: 'block', fontWeight: 800, marginBottom: '2px' }}>Remarks</label>
                            <input type="text" placeholder="Optional loan remarks..." value={tempIssueForm.remarks} onChange={(e) => setTempIssueForm((p) => ({ ...p, remarks: e.target.value }))} style={{ width: '100%', padding: '0.42rem 0.6rem', borderRadius: '0.4rem', border: '1px solid #94a3b8', boxSizing: 'border-box' }} />
                          </div>
                        </div>
                      </div>

                      {/* C. ISSUED BY DETAILS */}
                      <div style={{ border: '1px solid #a7f3d0', borderRadius: '0.6rem', padding: '0.75rem', backgroundColor: '#ecfdf5' }}>
                        <div style={{ fontWeight: 900, color: '#065f46', marginBottom: '0.5rem' }}>C. Issued By Details (ஒப்படைத்த அலுவலரின் விவரங்கள்)</div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.6rem' }}>
                          <div>
                            <label style={{ display: 'block', fontWeight: 800, marginBottom: '2px' }}>11. Issued By *</label>
                            <input required type="text" value={tempIssueForm.issuedBy} onChange={(e) => setTempIssueForm((p) => ({ ...p, issuedBy: e.target.value }))} style={{ width: '100%', padding: '0.42rem 0.6rem', borderRadius: '0.4rem', border: '1px solid #94a3b8', boxSizing: 'border-box' }} />
                          </div>
                          <div>
                            <label style={{ display: 'block', fontWeight: 800, marginBottom: '2px' }}>12. Designation *</label>
                            <input required type="text" value={tempIssueForm.issuedByDesignation} onChange={(e) => setTempIssueForm((p) => ({ ...p, issuedByDesignation: e.target.value }))} style={{ width: '100%', padding: '0.42rem 0.6rem', borderRadius: '0.4rem', border: '1px solid #94a3b8', boxSizing: 'border-box' }} />
                          </div>
                          <div>
                            <label style={{ display: 'block', fontWeight: 800, marginBottom: '2px' }}>13. Office Address *</label>
                            <input required type="text" value={tempIssueForm.issuedByOffice} onChange={(e) => setTempIssueForm((p) => ({ ...p, issuedByOffice: e.target.value }))} style={{ width: '100%', padding: '0.42rem 0.6rem', borderRadius: '0.4rem', border: '1px solid #94a3b8', boxSizing: 'border-box' }} />
                          </div>
                          <div>
                            <label style={{ display: 'block', fontWeight: 800, marginBottom: '2px' }}>14. Issued Date &amp; Time</label>
                            <input readOnly type="text" value={formatNowIstStamp()} style={{ width: '100%', padding: '0.42rem 0.6rem', borderRadius: '0.4rem', border: '1px solid #cbd5e1', backgroundColor: '#f1f5f9', fontWeight: 700, boxSizing: 'border-box' }} />
                          </div>
                        </div>
                      </div>
                    </div>
                    {tempModalError && (
                      <div style={{ margin: '0 1.2rem 0.65rem', padding: '0.55rem 0.85rem', borderRadius: '0.45rem', backgroundColor: '#fef2f2', border: '1.5px solid #ef4444', color: '#991b1b', fontWeight: 800, fontSize: '0.82rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                        <AlertTriangle size={16} style={{ flexShrink: 0 }} />
                        <span>{tempModalError}</span>
                      </div>
                    )}
                    <div style={{ padding: '0.75rem 1.2rem', borderTop: '1px solid #e2e8f0', backgroundColor: '#f8fafc', display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
                      <button type="button" onClick={() => setTempIssueModalOpen(false)} style={{ padding: '0.5rem 1.1rem', borderRadius: '0.45rem', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', fontWeight: 800, cursor: 'pointer' }}>Cancel</button>
                      <button type="submit" disabled={tempSaving} style={{ padding: '0.5rem 1.25rem', borderRadius: '0.45rem', border: 'none', backgroundColor: '#b45309', color: '#ffffff', fontWeight: 900, cursor: 'pointer' }}>
                        {tempSaving ? 'Saving...' : '✓ Save & Generate Temporary Issue Letter'}
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {/* MODAL 2: REGISTER RETURN CONFIRMATION */}
              {tempReturnTarget && (
                <div role="dialog" aria-modal="true" style={{ position: 'fixed', inset: 0, zIndex: 100035, backgroundColor: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
                  <form onSubmit={handleSubmitTempReturn} style={{ width: '100%', maxWidth: '500px', backgroundColor: '#ffffff', borderRadius: '0.9rem', border: '2px solid #15803d', overflow: 'hidden', boxShadow: '0 24px 55px rgba(15,23,42,0.35)' }}>
                    <div style={{ background: 'linear-gradient(135deg, #14532d 0%, #15803d 100%)', color: '#ffffff', padding: '0.8rem 1.15rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span style={{ fontWeight: 900, fontSize: '0.96rem' }}>Temporary Register Return — {tempReturnTarget.referenceNo}</span>
                      <button type="button" onClick={() => setTempReturnTarget(null)} style={{ background: 'rgba(255,255,255,0.2)', border: 'none', color: '#fff', borderRadius: '0.35rem', padding: '0.2rem 0.45rem', cursor: 'pointer' }}><X size={17} /></button>
                    </div>
                    <div style={{ padding: '1rem 1.15rem', display: 'flex', flexDirection: 'column', gap: '0.7rem', fontSize: '0.82rem' }}>
                      <div style={{ backgroundColor: '#f0fdf4', border: '1px solid #86efac', borderRadius: '0.45rem', padding: '0.55rem 0.75rem', fontWeight: 800, color: '#14532d' }}>
                        Register: {tempReturnTarget.registerName} ({tempReturnTarget.referenceNo})
                      </div>
                      <div>
                        <label style={{ display: 'block', fontWeight: 800, marginBottom: '2px' }}>Returned By (திரும்ப ஒப்படைத்தவர்) *</label>
                        <input required type="text" value={tempReturnForm.returnedBy} onChange={(e) => setTempReturnForm((p) => ({ ...p, returnedBy: e.target.value }))} style={{ width: '100%', padding: '0.45rem 0.6rem', borderRadius: '0.4rem', border: '1px solid #94a3b8', boxSizing: 'border-box' }} />
                      </div>
                      <div>
                        <label style={{ display: 'block', fontWeight: 800, marginBottom: '2px' }}>Received By (திரும்பப் பெற்ற அலுவலர்) *</label>
                        <input required type="text" value={tempReturnForm.receivedBy} onChange={(e) => setTempReturnForm((p) => ({ ...p, receivedBy: e.target.value }))} style={{ width: '100%', padding: '0.45rem 0.6rem', borderRadius: '0.4rem', border: '1px solid #94a3b8', boxSizing: 'border-box' }} />
                      </div>
                      <div>
                        <label style={{ display: 'block', fontWeight: 800, marginBottom: '2px' }}>Returned Date &amp; Time</label>
                        <input readOnly type="text" value={formatNowIstStamp()} style={{ width: '100%', padding: '0.45rem 0.6rem', borderRadius: '0.4rem', border: '1px solid #cbd5e1', backgroundColor: '#f1f5f9', boxSizing: 'border-box' }} />
                      </div>
                      <div>
                        <label style={{ display: 'block', fontWeight: 800, marginBottom: '2px' }}>Return Remarks</label>
                        <input type="text" placeholder="Good condition / verified..." value={tempReturnForm.returnRemarks} onChange={(e) => setTempReturnForm((p) => ({ ...p, returnRemarks: e.target.value }))} style={{ width: '100%', padding: '0.45rem 0.6rem', borderRadius: '0.4rem', border: '1px solid #94a3b8', boxSizing: 'border-box' }} />
                      </div>
                    </div>
                    <div style={{ padding: '0.75rem 1.15rem', borderTop: '1px solid #e2e8f0', backgroundColor: '#f8fafc', display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
                      <button type="button" onClick={() => setTempReturnTarget(null)} style={{ padding: '0.48rem 1rem', borderRadius: '0.45rem', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', fontWeight: 800, cursor: 'pointer' }}>Cancel</button>
                      <button type="submit" disabled={tempSaving} style={{ padding: '0.48rem 1.2rem', borderRadius: '0.45rem', border: 'none', backgroundColor: '#15803d', color: '#ffffff', fontWeight: 900, cursor: 'pointer' }}>
                        {tempSaving ? 'Confirming...' : '✓ Return Confirmation'}
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {/* MODAL 3: TEMPORARY ISSUE LETTER PREVIEW & PRINT / PDF */}
              {/* CENTRE-SCREEN SUCCESS MODAL: REGISTER SUCCESSFULLY ISSUED / RECEIVED */}
              {tempSuccessModal && (
                <div
                  role="dialog"
                  aria-modal="true"
                  style={{
                    position: 'fixed',
                    inset: 0,
                    zIndex: 100050,
                    backgroundColor: 'rgba(15, 23, 42, 0.68)',
                    backdropFilter: 'blur(3px)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '1rem',
                  }}
                >
                  <div
                    style={{
                      width: '100%',
                      maxWidth: '560px',
                      backgroundColor: '#ffffff',
                      borderRadius: '0.85rem',
                      border: '2px solid #15803d',
                      boxShadow: '0 24px 60px rgba(6, 78, 59, 0.42)',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        background: 'linear-gradient(135deg, #0b6e3b 0%, #15803d 100%)',
                        color: '#ffffff',
                        padding: '1rem 1.25rem',
                        textAlign: 'center',
                      }}
                    >
                      <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '36px', height: '36px', borderRadius: '999px', border: '2px solid #ffffff', color: '#ffffff', marginBottom: '0.4rem' }}>
                        <CheckCircle size={22} />
                      </div>
                      <div style={{ fontSize: '1.15rem', fontWeight: 900, letterSpacing: '0.02em' }}>
                        {tempSuccessModal.type === 'ISSUED'
                          ? '🟢 REGISTER SUCCESSFULLY ISSUED!'
                          : '🟢 REGISTER SUCCESSFULLY RECEIVED!'}
                      </div>
                      <div style={{ fontSize: '0.82rem', fontWeight: 700, opacity: 0.95, marginTop: '2px' }}>
                        {tempSuccessModal.type === 'ISSUED'
                          ? 'The register entry has been successfully saved in the DB Master and Database File.'
                          : 'The register return entry has been successfully saved in the DB Master and Database File.'}
                      </div>
                    </div>
                    <div style={{ padding: '1rem 1.25rem', display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
                      <div style={{ fontSize: '0.88rem', fontWeight: 900, color: '#0f172a' }}>
                        {tempSuccessModal.type === 'ISSUED' ? 'Register Issue Details' : 'Register Return Details'}
                      </div>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                        <thead>
                          <tr style={{ borderBottom: '1px solid #e2e8f0', color: '#475569', textAlign: 'left' }}>
                            <th style={{ padding: '0.42rem 0.25rem', fontWeight: 800, width: '48%' }}>Field</th>
                            <th style={{ padding: '0.42rem 0.25rem', fontWeight: 800 }}>Details</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(tempSuccessModal.type === 'ISSUED'
                            ? [
                                ['Register Name', tempSuccessModal.record?.registerName || '—'],
                                ['Register Reference Number', tempSuccessModal.record?.referenceNo || '—'],
                                ['Number of Registers', String(Number(tempSuccessModal.record?.numberOfRegisters) || 1)],
                                ['Register Auto Number', tempSuccessModal.record?.registerAutoNo || '—'],
                                ['Issue Date', formatDateDMY(tempSuccessModal.record?.issueDate)],
                                ['Expected Return Date', formatDateDMY(tempSuccessModal.record?.expectedReturnDate)],
                                ['Issued By', tempSuccessModal.record?.issuedBy || '—'],
                                ['Issued Date & Time', tempSuccessModal.record?.issuedAt || '—'],
                                ['Status', 'ISSUED'],
                              ]
                            : [
                                ['Register Name', tempSuccessModal.record?.registerName || '—'],
                                ['Register Reference Number', tempSuccessModal.record?.referenceNo || '—'],
                                ['Returned By', tempSuccessModal.record?.returnedBy || '—'],
                                ['Received By', tempSuccessModal.record?.receivedBy || '—'],
                                ['Actual Return Date', tempSuccessModal.record?.returnedAt || '—'],
                                ['Remarks', tempSuccessModal.record?.returnRemarks || tempSuccessModal.record?.remarks || '—'],
                                ['Status', 'RETURNED'],
                              ]
                          ).map(([fld, val]) => (
                            <tr key={fld} style={{ borderBottom: '1px solid #f1f5f9' }}>
                              <td style={{ padding: '0.45rem 0.25rem', fontWeight: 700, color: '#334155' }}>{fld}</td>
                              <td style={{ padding: '0.45rem 0.25rem', fontWeight: 800, color: '#0f172a' }}>{val}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>

                      <div>
                        <span style={{ display: 'inline-block', backgroundColor: '#dcfce7', color: '#15803d', fontWeight: 800, fontSize: '0.76rem', padding: '0.2rem 0.7rem', borderRadius: '999px', border: '1px solid #86efac' }}>
                          Successfully Saved
                        </span>
                      </div>
                      <p style={{ margin: 0, textAlign: 'center', fontSize: '0.86rem', fontWeight: 800, color: '#15803d' }}>
                        {tempSuccessModal.type === 'ISSUED'
                          ? 'The register entry has been successfully saved in the DB Master and Database File.'
                          : 'The register return entry has been successfully saved in the DB Master and Database File.'}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setTempSuccessModal(null);
                          setTempIssueModalOpen(false);
                          setTempReturnTarget(null);
                          refreshTempTransactions();
                        }}
                        style={{
                          width: '100%',
                          backgroundColor: '#15803d',
                          color: '#ffffff',
                          border: 'none',
                          borderRadius: '0.45rem',
                          padding: '0.68rem 1.5rem',
                          fontSize: '0.92rem',
                          fontWeight: 900,
                          cursor: 'pointer',
                        }}
                      >
                        OK
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* MODAL 3: TEMPORARY ISSUE LETTER PREVIEW & PRINT / PDF */}
              {tempLetterModalTx && (
                <div role="dialog" aria-modal="true" style={{ position: 'fixed', inset: 0, zIndex: 100040, backgroundColor: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
                  <div style={{ width: '100%', maxWidth: '680px', backgroundColor: '#ffffff', borderRadius: '0.9rem', border: '2px solid #1d4ed8', overflow: 'hidden', boxShadow: '0 24px 55px rgba(15,23,42,0.35)' }}>
                    <div style={{ background: 'linear-gradient(135deg, #071b44 0%, #1d4ed8 100%)', color: '#ffffff', padding: '0.8rem 1.15rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span style={{ fontWeight: 900, fontSize: '0.98rem' }}>Temporary Register Issue Letter — {tempLetterModalTx.transactionId}</span>
                      <button type="button" onClick={() => setTempLetterModalTx(null)} style={{ background: 'rgba(255,255,255,0.2)', border: 'none', color: '#fff', borderRadius: '0.35rem', padding: '0.2rem 0.45rem', cursor: 'pointer' }}><X size={17} /></button>
                    </div>
                    <div style={{ padding: '1.1rem 1.25rem', maxHeight: '72vh', overflowY: 'auto', fontSize: '0.84rem', color: '#0f172a' }}>
                      <div style={{ textAlign: 'center', borderBottom: '2px solid #1e3a8a', paddingBottom: '0.55rem', marginBottom: '0.75rem' }}>
                        <div style={{ fontSize: '1.1rem', fontWeight: 900, color: '#0f1e4a' }}>GOVERNMENT HOSPITAL, VIRUDHACHALAM</div>
                        <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#7a0c3b' }}>RECORD ROOM — TEMPORARY REGISTER ISSUE LETTER</div>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem', backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '0.5rem', padding: '0.65rem 0.85rem', marginBottom: '0.75rem' }}>
                        <div><strong>Receiver:</strong> {tempLetterModalTx.receiverName} ({tempLetterModalTx.receiverDesignation})</div>
                        <div><strong>Institution:</strong> {tempLetterModalTx.receiverInstitution}</div>
                        <div><strong>Register:</strong> {tempLetterModalTx.registerName}</div>
                        <div><strong>Reference No.:</strong> {tempLetterModalTx.referenceNo}</div>
                        <div><strong>No. of Registers:</strong> {Number(tempLetterModalTx.numberOfRegisters) || 1}</div>
                        <div><strong>Issued Date:</strong> {formatDateDMY(tempLetterModalTx.issueDate)}</div>
                        <div><strong>Expected Return (Max 2 Days):</strong> <span style={{ color: '#b91c1c', fontWeight: 900 }}>{formatDateDMY(tempLetterModalTx.expectedReturnDate)}</span></div>
                        <div><strong>Issued By:</strong> {tempLetterModalTx.issuedBy} ({tempLetterModalTx.issuedByDesignation})</div>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '1.5rem', paddingTop: '0.75rem', borderTop: '1px dashed #94a3b8', fontSize: '0.78rem', fontWeight: 800 }}>
                        <span>Receiver Signature: _______________</span>
                        <span>Issued By Signature: _______________</span>
                      </div>
                    </div>
                    {tempModalError && (
                      <div style={{ margin: '0 1.2rem 0.65rem', padding: '0.55rem 0.85rem', borderRadius: '0.45rem', backgroundColor: '#fef2f2', border: '1.5px solid #ef4444', color: '#991b1b', fontWeight: 800, fontSize: '0.82rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                        <AlertTriangle size={16} style={{ flexShrink: 0 }} />
                        <span>{tempModalError}</span>
                      </div>
                    )}
                    <div style={{ padding: '0.75rem 1.2rem', borderTop: '1px solid #e2e8f0', backgroundColor: '#f8fafc', display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
                      <button type="button" onClick={() => setTempLetterModalTx(null)} style={{ padding: '0.48rem 1rem', borderRadius: '0.45rem', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', fontWeight: 800, cursor: 'pointer' }}>Close</button>
                      <button type="button" onClick={() => printTempIssueLetter(tempLetterModalTx)} style={{ padding: '0.48rem 1.2rem', borderRadius: '0.45rem', border: 'none', backgroundColor: '#1d4ed8', color: '#ffffff', fontWeight: 900, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                        <Printer size={15} /> Print / Save PDF
                      </button>
                    </div>
                  </div>
                </div>
              )}
              </>
              )}
            </div>
          )}

          {/* ACKNOWLEDGEMENT LETTER (அழகான தமிழ் ஒப்புதல் கடிதம் + பாதுகாக்க வேண்டிய காலம் & அழிக்கப்படும் காலம்) */}
          {activeTab === 'ACKNOWLEDGEMENT' && (
            <div style={{ backgroundColor: '#ffffff', borderRadius: '0.85rem', border: '2px solid #60a5fa', padding: '1.25rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1rem' }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: '1.12rem', fontWeight: 900, color: '#0f294a' }}>
                    Acknowledgement Letter (பதிவேடுகள் பெற்றமைக்கான ஒப்புதல் கடிதம்)
                  </h2>
                  <p style={{ margin: 0, fontSize: '0.84rem', color: '#475569', fontWeight: 600 }}>
                    பாதுகாக்க வேண்டிய காலம் &amp; அழிக்கப்படும் காலம் விவரங்களுடன் அழகான வடிவில் ஒப்புதல் கடிதம்.
                  </p>
                </div>
                <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center', flexWrap: 'wrap' }}>
                  <select
                    value={selectedAckRecord?.id || ''}
                    onChange={(e) => setSelectedAckRecord(entries.find((x) => String(x.id) === e.target.value) || null)}
                    style={{ ...inputStyle, width: '320px' }}
                  >
                    <option value="">-- Select Register Entry --</option>
                    {entries.map((r) => (
                      <option key={r.id} value={r.id}>{r.refNo} — {r.department || r.departmentOrWard} — {r.registerName}</option>
                    ))}
                  </select>
                  {selectedAckRecord && (
                    <button
                      type="button"
                      onClick={() => window.print()}
                      style={{ padding: '0.5rem 1.15rem', borderRadius: '0.45rem', border: 'none', backgroundColor: '#1d4ed8', color: '#ffffff', fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                    >
                      <Printer size={16} /> Print / Save PDF
                    </button>
                  )}
                </div>
              </div>

              {selectedAckRecord ? (() => {
                // Include all registers submitted by the same employee on the same received date (or just the selected one)
                const relatedRows = entries.filter(
                  (r) =>
                    r.id === selectedAckRecord.id ||
                    (selectedAckRecord.submittedBy &&
                      r.submittedBy === selectedAckRecord.submittedBy &&
                      r.receivedDate === selectedAckRecord.receivedDate)
                );
                const letterRows = relatedRows.length > 0 ? relatedRows : [selectedAckRecord];
                return (
                  <div
                    id="rr-ack-letter-sheet"
                    style={{
                      maxWidth: '790px',
                      margin: '0 auto',
                      padding: '8px',
                      border: '3px solid #1e3a8a',
                      borderRadius: '6px',
                      backgroundColor: '#ffffff',
                      boxShadow: '0 8px 28px rgba(15,23,42,0.12)'
                    }}
                  >
                    <div
                      style={{
                        border: '1.5px solid #1e3a8a',
                        borderRadius: '4px',
                        padding: '1.35rem 1.6rem 1.8rem',
                        color: '#0f172a',
                        backgroundColor: '#ffffff'
                      }}
                    >
                      {/* Top Title & Record Room Pill */}
                      <div style={{ textAlign: 'center', marginBottom: '0.75rem' }}>
                        <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#0f1e4a', letterSpacing: '0.02em', marginBottom: '0.4rem' }}>
                          அரசு மருத்துவமனை, விருத்தாசலம்
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                          <img src={tnLogo} alt="TN Emblem" style={{ width: '48px', height: '48px', borderRadius: '50%', objectFit: 'cover', border: '1.5px solid #1e3a8a' }} />
                          <div
                            style={{
                              backgroundColor: '#7a0c3b',
                              color: '#ffffff',
                              padding: '0.35rem 2.2rem',
                              borderRadius: '999px',
                              fontSize: '1.15rem',
                              fontWeight: 900,
                              letterSpacing: '0.08em',
                              boxShadow: '0 3px 8px rgba(122,12,59,0.3)'
                            }}
                          >
                            ( RECORD ROOM )
                          </div>
                        </div>
                      </div>

                      <div style={{ borderTop: '2px solid #9f1239', margin: '0.65rem 0 0.85rem' }} />

                      {/* Peach Title Banner */}
                      <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '1rem' }}>
                        <div
                          style={{
                            background: 'linear-gradient(180deg, #ffedd5 0%, #fed7aa 100%)',
                            border: '1.5px solid #c2410c',
                            borderRadius: '0.75rem',
                            padding: '0.45rem 1.8rem',
                            textAlign: 'center',
                            boxShadow: '0 2px 6px rgba(194,65,12,0.15)'
                          }}
                        >
                          <div style={{ fontSize: '1.05rem', fontWeight: 900, color: '#0f1e4a' }}>
                            பதிவேடுகள் பெற்றமைக்கான ஒப்புதல் கடிதம்
                          </div>
                          <div style={{ fontSize: '0.92rem', fontWeight: 800, color: '#7c2d12' }}>
                            (வழங்குதல் தொடர்பாக)
                          </div>
                        </div>
                      </div>

                      {/* Ref No & Dates */}
                      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', borderBottom: '1.5px solid #cbd5e1', paddingBottom: '0.45rem', marginBottom: '0.75rem', fontSize: '0.92rem', fontWeight: 800 }}>
                        <div>
                          குறிப்பு எண் : <span style={{ color: '#b91c1c' }}>{selectedAckRecord.refNo}</span>
                        </div>
                        <div>
                          தேதி : <span style={{ color: '#b91c1c' }}>{formatDateDMY(new Date().toISOString().slice(0, 10))}</span>
                        </div>
                      </div>

                      {/* Recipient & Received Date */}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.9rem', fontSize: '0.9rem' }}>
                        <div style={{ lineHeight: 1.55 }}>
                          <div style={{ fontWeight: 800 }}>பெறுநர்,</div>
                          <div style={{ paddingLeft: '1.2rem', fontWeight: 900, color: '#1e3a8a', fontSize: '0.98rem' }}>
                            {selectedAckRecord.submittedBy || selectedAckRecord.employeeName},
                          </div>
                          <div style={{ paddingLeft: '1.2rem', fontWeight: 700 }}>
                            {selectedAckRecord.designation}{selectedAckRecord.department ? ` (${selectedAckRecord.department})` : ''},
                          </div>
                          <div style={{ paddingLeft: '1.2rem', fontWeight: 700 }}>அரசு மருத்துவமனை,</div>
                          <div style={{ paddingLeft: '1.2rem', fontWeight: 700 }}>விருத்தாசலம்.</div>
                        </div>
                        <div style={{ fontWeight: 800, fontSize: '0.92rem' }}>
                          பெறப்பட்ட தேதி : <span style={{ color: '#b91c1c' }}>{formatDateDMY(selectedAckRecord.receivedDate)}</span>
                        </div>
                      </div>

                      {/* Subject Pill Box */}
                      <div
                        style={{
                          background: 'linear-gradient(90deg, #fff7ed 0%, #ffedd5 100%)',
                          border: '1.5px solid #fdba74',
                          borderRadius: '0.65rem',
                          padding: '0.55rem 1rem',
                          marginBottom: '0.7rem',
                          fontSize: '0.9rem',
                          fontWeight: 800,
                          color: '#0f172a',
                          display: 'flex',
                          gap: '0.6rem'
                        }}
                      >
                        <span style={{ color: '#1e3a8a', whiteSpace: 'nowrap' }}>பொருள் :</span>
                        <span>பதிவறையில் வழங்கிய பதிவேடுகள் மற்றும் ஆவணங்கள் பெறுதல் – ஒப்புதல் கடிதம் வழங்குதல் தொடர்பாக.</span>
                      </div>

                      <div style={{ textAlign: 'center', fontWeight: 900, letterSpacing: '0.2em', color: '#475569', marginBottom: '0.6rem' }}>
                        --- *** ---
                      </div>

                      {/* Opening Body Paragraph */}
                      <p style={{ margin: '0 0 0.85rem', fontSize: '0.9rem', lineHeight: 1.65, fontWeight: 700, textIndent: '2.2rem', textAlign: 'justify' }}>
                        விருத்தாசலம் அரசு மருத்துவமனையில் பதிவறையில், தாங்கள் வழங்கிய கீழ்க்கண்ட பதிவேடுகள் மற்றும் ஆவணங்கள் பெறப்பட்டு முறையாக ஒழுங்குபடுத்தி, குறிப்பிட்ட ரேக் மற்றும் அடுக்கில் பாதுகாப்பாக அடுக்கி வைத்து உள்ளேன் என்பதை இதன் மூலம் தெரிவித்துக் கொள்கிறேன்.
                      </p>

                      {/* Registers Table with பாதுகாக்க வேண்டிய காலம் & அழிக்கப்படும் காலம் */}
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem', marginBottom: '1rem' }}>
                        <thead>
                          <tr style={{ backgroundColor: '#bfdbfe', color: '#0f1e4a' }}>
                            <th style={{ padding: '0.45rem 0.35rem', border: '1px solid #334155', textAlign: 'center', fontWeight: 900 }}>வ.எண்</th>
                            <th style={{ padding: '0.45rem 0.45rem', border: '1px solid #334155', textAlign: 'left', fontWeight: 900 }}>பதிவேட்டின் பெயர்</th>
                            <th style={{ padding: '0.45rem 0.35rem', border: '1px solid #334155', textAlign: 'center', fontWeight: 900 }}>தொடக்கம்<br />(Period From)</th>
                            <th style={{ padding: '0.45rem 0.35rem', border: '1px solid #334155', textAlign: 'center', fontWeight: 900 }}>முடிவு<br />(Period To)</th>
                            <th style={{ padding: '0.45rem 0.35rem', border: '1px solid #334155', textAlign: 'center', fontWeight: 900 }}>ரேக் எண்<br />(Rack - Shelf)</th>
                            <th style={{ padding: '0.45rem 0.35rem', border: '1px solid #334155', textAlign: 'center', fontWeight: 900 }}>பாதுகாக்க வேண்டிய<br />காலம்</th>
                            <th style={{ padding: '0.45rem 0.35rem', border: '1px solid #334155', textAlign: 'center', fontWeight: 900 }}>அழிக்கப்படும்<br />காலம்</th>
                          </tr>
                        </thead>
                        <tbody>
                          {letterRows.map((row, idx) => (
                            <tr key={row.id || idx}>
                              <td style={{ padding: '0.45rem 0.35rem', border: '1px solid #334155', textAlign: 'center', fontWeight: 800 }}>{idx + 1}.</td>
                              <td style={{ padding: '0.45rem 0.45rem', border: '1px solid #334155', fontWeight: 800 }}>{row.registerName}</td>
                              <td style={{ padding: '0.45rem 0.35rem', border: '1px solid #334155', textAlign: 'center', fontWeight: 700, whiteSpace: 'nowrap' }}>{formatDateDMY(row.periodFrom)}</td>
                              <td style={{ padding: '0.45rem 0.35rem', border: '1px solid #334155', textAlign: 'center', fontWeight: 700, whiteSpace: 'nowrap' }}>{formatDateDMY(row.periodTo)}</td>
                              <td style={{ padding: '0.45rem 0.35rem', border: '1px solid #334155', textAlign: 'center', fontWeight: 900, whiteSpace: 'nowrap' }}>
                                {row.rackNo || '—'}{row.shelfNo ? ` - ${row.shelfNo}` : ''}
                              </td>
                              <td style={{ padding: '0.45rem 0.35rem', border: '1px solid #334155', textAlign: 'center', fontWeight: 800, color: '#1e3a8a', whiteSpace: 'nowrap' }}>
                                {row.retentionPeriod || '—'}
                              </td>
                              <td style={{ padding: '0.45rem 0.35rem', border: '1px solid #334155', textAlign: 'center', fontWeight: 800, color: '#b91c1c', whiteSpace: 'nowrap' }}>
                                {computeDestructionDate(row.periodTo, row.retentionPeriod)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>

                      {/* Closing Paragraph */}
                      <p style={{ margin: '0 0 2.2rem', fontSize: '0.88rem', lineHeight: 1.65, fontWeight: 700, textIndent: '2.2rem', textAlign: 'justify' }}>
                        மேற்கண்ட பதிவேடுகள் மற்றும் ஆவணங்கள் பதிவறையில் முறையாகப் பெறப்பட்டு பாதுகாப்பாக வைத்துள்ளோம். மேற்கண்ட பதிவேடுகள் தேவைப்படும்பட்சத்தில், இக்கடிதத்தில் குறிப்பிட்ட குறிப்பு எண் மூலம் தொடர்பு கொள்ளுமாறு தெரிவிக்கின்றேன்.
                      </p>

                      {/* Right-aligned Signature Block */}
                      <div style={{ display: 'flex', justifyContent: 'flex-end', paddingRight: '1.2rem' }}>
                        <div style={{ textAlign: 'center', fontWeight: 900, fontSize: '0.92rem', lineHeight: 1.55, color: '#0f1e4a' }}>
                          <div>பதிவறை எழுத்தர்</div>
                          <div>அரசு மருத்துவமனை,</div>
                          <div>விருத்தாசலம்.</div>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })() : (
                <div style={{ textAlign: 'center', padding: '2rem', color: '#64748b', fontWeight: 700 }}>
                  மேலே உள்ள பட்டியலில் ஒரு பதிவேட்டைத் தேர்ந்தெடுக்கவும்.
                </div>
              )}
            </div>
          )}

          {/* REPORTS (அறிக்கைகள்) */}
          {activeTab === 'REPORTS' && (
            <div style={{ backgroundColor: '#ffffff', borderRadius: '0.85rem', border: '2px solid #60a5fa', padding: '1.35rem' }}>
              <h2 style={{ margin: '0 0 0.4rem', fontSize: '1.15rem', fontWeight: 900, color: '#0f294a' }}>
                Reports (அறிக்கைகள்) — Total Registers: {entries.length}
              </h2>
              <p style={{ margin: '0 0 1.2rem', fontSize: '0.86rem', color: '#475569', fontWeight: 600 }}>
                பெறப்பட்ட பதிவேடுகள் பட்டியலை PDF அல்லது Excel வடிவில் பதிவிறக்கம் செய்யவும்.
              </p>
              <div style={{ display: 'flex', gap: '0.9rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={handleExportPDF}
                  style={{ padding: '0.65rem 1.4rem', borderRadius: '0.5rem', border: 'none', backgroundColor: '#dc2626', color: '#ffffff', fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}
                >
                  <FileDown size={17} /> Download PDF Report
                </button>
                <button
                  type="button"
                  onClick={handleExportExcel}
                  style={{ padding: '0.65rem 1.4rem', borderRadius: '0.5rem', border: 'none', backgroundColor: '#15803d', color: '#ffffff', fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}
                >
                  <FileSpreadsheet size={17} /> Download Excel Report
                </button>
              </div>
            </div>
          )}

          {/* MASTER SETUP — Proper Table-Based Master Management (No Chip Style) */}
          {activeTab === 'MASTERS' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))', gap: '1rem' }}>
              {/* Department Master Table */}
              <div style={{ backgroundColor: '#ffffff', borderRadius: '0.85rem', border: '2px solid #60a5fa', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                <div style={{ backgroundColor: '#0f294a', color: '#ffffff', padding: '0.7rem 1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <h3 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 900 }}>Departments Master (பிரிவுகள்)</h3>
                  <span style={{ fontSize: '0.78rem', fontWeight: 800, backgroundColor: 'rgba(255,255,255,0.18)', padding: '2px 10px', borderRadius: '999px' }}>Total: {departments.length}</span>
                </div>
                <div style={{ padding: '0.85rem 1rem', borderBottom: '1px solid #e2e8f0', display: 'flex', gap: '0.5rem' }}>
                  <input
                    type="text"
                    value={newDeptName}
                    onChange={(e) => setNewDeptName(e.target.value)}
                    placeholder="Add new department..."
                    style={inputStyle}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const v = newDeptName.trim();
                      if (!v || departments.includes(v)) return;
                      const next = [...departments, v];
                      setDepartments(next);
                      localStorage.setItem(STORAGE_KEYS.DEPARTMENTS, JSON.stringify(next));
                      setNewDeptName('');
                      showToast('success', `Department "${v}" சேர்க்கப்பட்டது.`);
                    }}
                    style={{ padding: '0.45rem 1rem', borderRadius: '0.4rem', border: 'none', backgroundColor: '#1d4ed8', color: '#ffffff', fontWeight: 800, cursor: 'pointer', whiteSpace: 'nowrap' }}
                  >
                    + Add
                  </button>
                </div>
                <div style={{ overflowX: 'auto', maxHeight: '55vh', overflowY: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
                    <thead style={{ position: 'sticky', top: 0, zIndex: 10 }}>
                      <tr style={{ backgroundColor: '#e0e7ff', color: '#0f294a' }}>
                        <th style={{ padding: '0.5rem 0.6rem', border: '1px solid #c7d2fe', width: '64px', textAlign: 'center' }}>Sl. No.</th>
                        <th style={{ padding: '0.5rem 0.7rem', border: '1px solid #c7d2fe', textAlign: 'left' }}>Department Name</th>
                        <th style={{ padding: '0.5rem 0.6rem', border: '1px solid #c7d2fe', width: '145px', textAlign: 'center' }}>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {departments.length === 0 ? (
                        <tr><td colSpan={3} style={{ padding: '1.2rem', textAlign: 'center', color: '#64748b', fontWeight: 700 }}>No departments found.</td></tr>
                      ) : (
                        departments.map((d, idx) => (
                          <tr key={`${d}-${idx}`} style={{ backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                            <td style={{ padding: '0.48rem 0.6rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 800 }}>{idx + 1}</td>
                            <td style={{ padding: '0.48rem 0.7rem', border: '1px solid #e2e8f0', fontWeight: 700, color: '#0f172a' }}>
                              {editingDeptIdx === idx ? (
                                <input
                                  type="text"
                                  value={editingDeptVal}
                                  onChange={(e) => setEditingDeptVal(e.target.value)}
                                  style={{ ...inputStyle, padding: '0.3rem 0.55rem', fontSize: '0.84rem' }}
                                  autoFocus
                                />
                              ) : (
                                d
                              )}
                            </td>
                            <td style={{ padding: '0.42rem 0.5rem', border: '1px solid #e2e8f0', textAlign: 'center', whiteSpace: 'nowrap' }}>
                              {editingDeptIdx === idx ? (
                                <div style={{ display: 'inline-flex', gap: '0.3rem' }}>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const v = editingDeptVal.trim();
                                      if (!v) return;
                                      const next = departments.map((item, i) => (i === idx ? v : item));
                                      setDepartments(next);
                                      localStorage.setItem(STORAGE_KEYS.DEPARTMENTS, JSON.stringify(next));
                                      setEditingDeptIdx(null);
                                      setEditingDeptVal('');
                                      showToast('success', `Department updated to "${v}".`);
                                    }}
                                    style={{ padding: '0.28rem 0.55rem', borderRadius: '0.35rem', border: 'none', backgroundColor: '#16a34a', color: '#ffffff', fontWeight: 800, fontSize: '0.75rem', cursor: 'pointer' }}
                                  >
                                    Save
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => { setEditingDeptIdx(null); setEditingDeptVal(''); }}
                                    style={{ padding: '0.28rem 0.55rem', borderRadius: '0.35rem', border: '1px solid #94a3b8', backgroundColor: '#ffffff', color: '#334155', fontWeight: 700, fontSize: '0.75rem', cursor: 'pointer' }}
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                                  <button
                                    type="button"
                                    onClick={() => { setEditingDeptIdx(idx); setEditingDeptVal(d); }}
                                    style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', padding: '0.28rem 0.55rem', borderRadius: '0.35rem', border: 'none', backgroundColor: '#16a34a', color: '#ffffff', fontWeight: 800, fontSize: '0.75rem', cursor: 'pointer' }}
                                  >
                                    <Edit3 size={12} /> Edit
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (!window.confirm(`Delete department "${d}"?`)) return;
                                      const next = departments.filter((_, i) => i !== idx);
                                      setDepartments(next);
                                      localStorage.setItem(STORAGE_KEYS.DEPARTMENTS, JSON.stringify(next));
                                      showToast('success', `Department "${d}" நீக்கப்பட்டது.`);
                                    }}
                                    style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', padding: '0.28rem 0.55rem', borderRadius: '0.35rem', border: 'none', backgroundColor: '#dc2626', color: '#ffffff', fontWeight: 800, fontSize: '0.75rem', cursor: 'pointer' }}
                                  >
                                    <Trash2 size={12} /> Delete
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Register Names Master Table */}
              <div style={{ backgroundColor: '#ffffff', borderRadius: '0.85rem', border: '2px solid #60a5fa', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                <div style={{ backgroundColor: '#14532d', color: '#ffffff', padding: '0.7rem 1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <h3 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 900 }}>Register Names Master (பதிவேடுகள்)</h3>
                  <span style={{ fontSize: '0.78rem', fontWeight: 800, backgroundColor: 'rgba(255,255,255,0.18)', padding: '2px 10px', borderRadius: '999px' }}>Total: {registers.length}</span>
                </div>
                <div style={{ padding: '0.85rem 1rem', borderBottom: '1px solid #e2e8f0', display: 'flex', gap: '0.5rem' }}>
                  <input
                    type="text"
                    value={newRegisterName}
                    onChange={(e) => setNewRegisterName(e.target.value)}
                    placeholder="Add new register name..."
                    style={inputStyle}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const v = newRegisterName.trim();
                      if (!v || registers.includes(v)) return;
                      const next = [...registers, v];
                      setRegisters(next);
                      localStorage.setItem(STORAGE_KEYS.REGISTERS, JSON.stringify(next));
                      setNewRegisterName('');
                      showToast('success', `Register "${v}" சேர்க்கப்பட்டது.`);
                    }}
                    style={{ padding: '0.45rem 1rem', borderRadius: '0.4rem', border: 'none', backgroundColor: '#15803d', color: '#ffffff', fontWeight: 800, cursor: 'pointer', whiteSpace: 'nowrap' }}
                  >
                    + Add
                  </button>
                </div>
                <div style={{ overflowX: 'auto', maxHeight: '55vh', overflowY: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
                    <thead style={{ position: 'sticky', top: 0, zIndex: 10 }}>
                      <tr style={{ backgroundColor: '#dcfce7', color: '#14532d' }}>
                        <th style={{ padding: '0.5rem 0.6rem', border: '1px solid #86efac', width: '64px', textAlign: 'center' }}>Sl. No.</th>
                        <th style={{ padding: '0.5rem 0.7rem', border: '1px solid #86efac', textAlign: 'left' }}>Register Name</th>
                        <th style={{ padding: '0.5rem 0.6rem', border: '1px solid #86efac', width: '145px', textAlign: 'center' }}>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {registers.length === 0 ? (
                        <tr><td colSpan={3} style={{ padding: '1.2rem', textAlign: 'center', color: '#64748b', fontWeight: 700 }}>No register names found.</td></tr>
                      ) : (
                        registers.map((r, idx) => (
                          <tr key={`${r}-${idx}`} style={{ backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                            <td style={{ padding: '0.48rem 0.6rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 800 }}>{idx + 1}</td>
                            <td style={{ padding: '0.48rem 0.7rem', border: '1px solid #e2e8f0', fontWeight: 700, color: '#0f172a' }}>
                              {editingRegIdx === idx ? (
                                <input
                                  type="text"
                                  value={editingRegVal}
                                  onChange={(e) => setEditingRegVal(e.target.value)}
                                  style={{ ...inputStyle, padding: '0.3rem 0.55rem', fontSize: '0.84rem' }}
                                  autoFocus
                                />
                              ) : (
                                r
                              )}
                            </td>
                            <td style={{ padding: '0.42rem 0.5rem', border: '1px solid #e2e8f0', textAlign: 'center', whiteSpace: 'nowrap' }}>
                              {editingRegIdx === idx ? (
                                <div style={{ display: 'inline-flex', gap: '0.3rem' }}>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const v = editingRegVal.trim();
                                      if (!v) return;
                                      const next = registers.map((item, i) => (i === idx ? v : item));
                                      setRegisters(next);
                                      localStorage.setItem(STORAGE_KEYS.REGISTERS, JSON.stringify(next));
                                      setEditingRegIdx(null);
                                      setEditingRegVal('');
                                      showToast('success', `Register updated to "${v}".`);
                                    }}
                                    style={{ padding: '0.28rem 0.55rem', borderRadius: '0.35rem', border: 'none', backgroundColor: '#16a34a', color: '#ffffff', fontWeight: 800, fontSize: '0.75rem', cursor: 'pointer' }}
                                  >
                                    Save
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => { setEditingRegIdx(null); setEditingRegVal(''); }}
                                    style={{ padding: '0.28rem 0.55rem', borderRadius: '0.35rem', border: '1px solid #94a3b8', backgroundColor: '#ffffff', color: '#334155', fontWeight: 700, fontSize: '0.75rem', cursor: 'pointer' }}
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                                  <button
                                    type="button"
                                    onClick={() => { setEditingRegIdx(idx); setEditingRegVal(r); }}
                                    style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', padding: '0.28rem 0.55rem', borderRadius: '0.35rem', border: 'none', backgroundColor: '#16a34a', color: '#ffffff', fontWeight: 800, fontSize: '0.75rem', cursor: 'pointer' }}
                                  >
                                    <Edit3 size={12} /> Edit
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (!window.confirm(`Delete register "${r}"?`)) return;
                                      const next = registers.filter((_, i) => i !== idx);
                                      setRegisters(next);
                                      localStorage.setItem(STORAGE_KEYS.REGISTERS, JSON.stringify(next));
                                      showToast('success', `Register "${r}" நீக்கப்பட்டது.`);
                                    }}
                                    style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', padding: '0.28rem 0.55rem', borderRadius: '0.35rem', border: 'none', backgroundColor: '#dc2626', color: '#ffffff', fontWeight: 800, fontSize: '0.75rem', cursor: 'pointer' }}
                                  >
                                    <Trash2 size={12} /> Delete
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* AUDIT TRAILS */}
          {activeTab === 'AUDIT_TRAIL' && (
            <div style={{ backgroundColor: '#ffffff', borderRadius: '0.85rem', border: '2px solid #60a5fa', padding: '1.15rem' }}>
              <h2 style={{ margin: '0 0 0.85rem', fontSize: '1.1rem', fontWeight: 900, color: '#0f294a' }}>Audit Trails</h2>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#e0e7ff', color: '#0f294a' }}>
                      <th style={{ padding: '0.5rem', border: '1px solid #c7d2fe' }}>Date / Time</th>
                      <th style={{ padding: '0.5rem', border: '1px solid #c7d2fe' }}>User</th>
                      <th style={{ padding: '0.5rem', border: '1px solid #c7d2fe' }}>Action</th>
                      <th style={{ padding: '0.5rem', border: '1px solid #c7d2fe' }}>Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {auditTrails.length === 0 ? (
                      <tr><td colSpan={4} style={{ padding: '1.5rem', textAlign: 'center', color: '#64748b', fontWeight: 700 }}>No audit logs recorded yet.</td></tr>
                    ) : (
                      auditTrails.map((a) => (
                        <tr key={a.id}>
                          <td style={{ padding: '0.45rem', border: '1px solid #e2e8f0', whiteSpace: 'nowrap' }}>{a.timestamp}</td>
                          <td style={{ padding: '0.45rem', border: '1px solid #e2e8f0', fontWeight: 700 }}>{a.user}</td>
                          <td style={{ padding: '0.45rem', border: '1px solid #e2e8f0', fontWeight: 800, color: '#1d4ed8' }}>{a.action}</td>
                          <td style={{ padding: '0.45rem', border: '1px solid #e2e8f0' }}>{a.details}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* BACKUP & RESTORE (Full Page + DP Database Table + Download Excel + Pagination) */}
          {activeTab === 'BACKUP' && (() => {
            const BACKUP_PAGE_SIZE = 10;
            const totalBackupPages = Math.max(1, Math.ceil(entries.length / BACKUP_PAGE_SIZE));
            const safeBackupPage = Math.min(backupPage, totalBackupPages);
            const pagedBackupRows = entries.slice((safeBackupPage - 1) * BACKUP_PAGE_SIZE, safeBackupPage * BACKUP_PAGE_SIZE);
            return (
              <div style={{ backgroundColor: '#ffffff', borderRadius: '0.85rem', border: '2px solid #2563eb', overflow: 'hidden', boxShadow: '0 8px 24px rgba(15, 23, 42, 0.16)' }}>
                <div style={{ background: 'linear-gradient(90deg, #1d4ed8 0%, #2563eb 100%)', color: '#ffffff', padding: '0.75rem 1.2rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.6rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', fontWeight: 900, fontSize: '1.05rem' }}>
                    <Database size={18} />
                    <span>Backup &amp; Restore (காப்புப்பிரதி மற்றும் மீட்டமைப்பு)</span>
                  </div>
                  <span style={{ backgroundColor: 'rgba(255,255,255,0.2)', padding: '0.25rem 0.85rem', borderRadius: '999px', fontSize: '0.78rem', fontWeight: 800 }}>
                    Total DP Records: {entries.length}
                  </span>
                </div>

                <div style={{ padding: '1rem 1.2rem' }}>
                  <p style={{ margin: '0 0 1rem', fontSize: '0.85rem', color: '#475569', fontWeight: 700 }}>
                    Record Room Register Database-ஐ பாதுகாப்பாக காப்புப்பிரதி எடுத்து (Backup) வைத்தலும், தேவையின் போது மீட்டமைத்தலும் (Restore) இங்கு செய்யலாம்.
                  </p>
                  <div style={{ display: 'flex', gap: '0.85rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '1rem' }}>
                    <button
                      type="button"
                      onClick={handleDownloadJsonBackup}
                      style={{ padding: '0.58rem 1.25rem', borderRadius: '0.5rem', border: 'none', backgroundColor: '#1d4ed8', color: '#ffffff', fontWeight: 800, fontSize: '0.85rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.45rem', boxShadow: '0 2px 8px rgba(29,78,216,0.28)' }}
                    >
                      <Database size={16} /> Download Backup (JSON)
                    </button>
                    <label style={{ padding: '0.58rem 1.25rem', borderRadius: '0.5rem', border: 'none', backgroundColor: '#15803d', color: '#ffffff', fontWeight: 800, fontSize: '0.85rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.45rem', boxShadow: '0 2px 8px rgba(21,128,61,0.28)' }}>
                      <RefreshCw size={16} /> Restore Backup (JSON)
                      <input type="file" accept=".json" onChange={handleRestoreJsonBackup} style={{ display: 'none' }} />
                    </label>
                    <button
                      type="button"
                      onClick={handleDownloadBackupExcel}
                      style={{ padding: '0.56rem 1.25rem', borderRadius: '0.5rem', border: '2px solid #dc2626', backgroundColor: '#ffffff', color: '#14532d', fontWeight: 900, fontSize: '0.85rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}
                    >
                      <FileSpreadsheet size={16} style={{ color: '#15803d' }} /> Download Excel
                    </button>
                  </div>

                  <div style={{ overflowX: 'auto', border: '1px solid #cbd5e1', borderRadius: '0.55rem' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem', minWidth: '1350px' }}>
                      <thead>
                        <tr style={{ backgroundColor: '#0f294a', color: '#ffffff', textAlign: 'left' }}>
                          {[
                            'Sl. No.',
                            'Ref. No.',
                            'Type',
                            'Department / Ward',
                            'Register Name',
                            'From Date',
                            'To Date',
                            'Total Pages',
                            'Size',
                            'Register Maintained Allowed (Auto) No.',
                            'Employee Name',
                            'Designation',
                            'Rack No.',
                            'Shelf No.',
                            'Retention Period',
                            'Received Date',
                          ].map((h) => (
                            <th key={h} style={{ padding: '0.55rem 0.65rem', border: '1px solid #1e3a5f', fontWeight: 800, whiteSpace: 'nowrap' }}>{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {pagedBackupRows.length === 0 ? (
                          <tr>
                            <td colSpan={16} style={{ padding: '1.5rem', textAlign: 'center', color: '#64748b', fontWeight: 700 }}>
                              No DP Database records found.
                            </td>
                          </tr>
                        ) : (
                          pagedBackupRows.map((row, idx) => {
                            const sl = (safeBackupPage - 1) * BACKUP_PAGE_SIZE + idx + 1;
                            const displayAuto = row.autoNo || `REG-${String(sl).padStart(6, '0')}`;
                            return (
                              <tr key={row.id || sl} style={{ backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                                <td style={{ padding: '0.48rem 0.65rem', border: '1px solid #e2e8f0', fontWeight: 800 }}>{sl}</td>
                                <td style={{ padding: '0.48rem 0.65rem', border: '1px solid #e2e8f0', fontWeight: 900, color: '#1d4ed8', whiteSpace: 'nowrap' }}>{row.refNo}</td>
                                <td style={{ padding: '0.48rem 0.65rem', border: '1px solid #e2e8f0', fontWeight: 700 }}>{row.recordType === 'WARD' ? 'Ward-wise' : 'Department-wise'}</td>
                                <td style={{ padding: '0.48rem 0.65rem', border: '1px solid #e2e8f0', fontWeight: 800 }}>{row.department || row.departmentOrWard}</td>
                                <td style={{ padding: '0.48rem 0.65rem', border: '1px solid #e2e8f0', fontWeight: 800 }}>{row.registerName}</td>
                                <td style={{ padding: '0.48rem 0.65rem', border: '1px solid #e2e8f0', fontWeight: 700, whiteSpace: 'nowrap' }}>{formatDateDMY(row.periodFrom)}</td>
                                <td style={{ padding: '0.48rem 0.65rem', border: '1px solid #e2e8f0', fontWeight: 700, whiteSpace: 'nowrap' }}>{formatDateDMY(row.periodTo)}</td>
                                <td style={{ padding: '0.48rem 0.65rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 800 }}>{Number(row.totalPages) || 0}</td>
                                <td style={{ padding: '0.48rem 0.65rem', border: '1px solid #e2e8f0', fontWeight: 700 }}>{row.bookSize || 'A4 Size Book'}</td>
                                <td style={{ padding: '0.48rem 0.65rem', border: '1px solid #e2e8f0', fontWeight: 800, color: '#1e3a8a', whiteSpace: 'nowrap' }}>{displayAuto}</td>
                                <td style={{ padding: '0.48rem 0.65rem', border: '1px solid #e2e8f0', fontWeight: 700 }}>{row.employeeName || row.submittedBy}</td>
                                <td style={{ padding: '0.48rem 0.65rem', border: '1px solid #e2e8f0', fontWeight: 700 }}>{row.designation}</td>
                                <td style={{ padding: '0.48rem 0.65rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 800 }}>{row.rackNo || '—'}</td>
                                <td style={{ padding: '0.48rem 0.65rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 800 }}>{row.shelfNo || '—'}</td>
                                <td style={{ padding: '0.48rem 0.65rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 700 }}>{row.retentionPeriod || '5 Years'}</td>
                                <td style={{ padding: '0.48rem 0.65rem', border: '1px solid #e2e8f0', fontWeight: 700, whiteSpace: 'nowrap' }}>{formatDateDMY(row.receivedDate || row.createdAt)}</td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* Pagination */}
                  <div style={{ padding: '0.75rem 0.25rem 0.1rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.6rem', fontSize: '0.8rem', fontWeight: 700, color: '#334155' }}>
                    <span>
                      Showing {entries.length === 0 ? 0 : (safeBackupPage - 1) * BACKUP_PAGE_SIZE + 1} to {Math.min(safeBackupPage * BACKUP_PAGE_SIZE, entries.length)} of {entries.length} entries
                    </span>
                    <div style={{ display: 'flex', gap: '0.3rem', alignItems: 'center' }}>
                      <button type="button" disabled={safeBackupPage === 1} onClick={() => setBackupPage(1)} style={{ padding: '0.28rem 0.55rem', borderRadius: '0.3rem', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', cursor: safeBackupPage === 1 ? 'not-allowed' : 'pointer', fontWeight: 700 }}>«</button>
                      <button type="button" disabled={safeBackupPage === 1} onClick={() => setBackupPage((p) => Math.max(1, p - 1))} style={{ padding: '0.28rem 0.55rem', borderRadius: '0.3rem', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', cursor: safeBackupPage === 1 ? 'not-allowed' : 'pointer', fontWeight: 700 }}>‹</button>
                      {Array.from({ length: totalBackupPages }, (_, i) => i + 1).slice(Math.max(0, safeBackupPage - 3), safeBackupPage + 2).map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setBackupPage(p)}
                          style={{
                            padding: '0.28rem 0.65rem',
                            borderRadius: '0.3rem',
                            border: '1px solid #cbd5e1',
                            backgroundColor: safeBackupPage === p ? '#1d4ed8' : '#ffffff',
                            color: safeBackupPage === p ? '#ffffff' : '#0f172a',
                            cursor: 'pointer',
                            fontWeight: 800,
                          }}
                        >
                          {p}
                        </button>
                      ))}
                      <button type="button" disabled={safeBackupPage === totalBackupPages} onClick={() => setBackupPage((p) => Math.min(totalBackupPages, p + 1))} style={{ padding: '0.28rem 0.55rem', borderRadius: '0.3rem', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', cursor: safeBackupPage === totalBackupPages ? 'not-allowed' : 'pointer', fontWeight: 700 }}>›</button>
                      <button type="button" disabled={safeBackupPage === totalBackupPages} onClick={() => setBackupPage(totalBackupPages)} style={{ padding: '0.28rem 0.55rem', borderRadius: '0.3rem', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', cursor: safeBackupPage === totalBackupPages ? 'not-allowed' : 'pointer', fontWeight: 700 }}>»</button>
                    </div>
                  </div>

                  {/* Shared DP Database: Register Loan & Return Records Table */}
                  <div style={{ marginTop: '1.25rem', border: '1.5px solid #f59e0b', borderRadius: '0.65rem', overflow: 'hidden' }}>
                    <div style={{ background: 'linear-gradient(90deg, #fffbeb 0%, #fef3c7 100%)', padding: '0.6rem 1rem', borderBottom: '1px solid #fde68a', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                      <span style={{ fontWeight: 900, fontSize: '0.92rem', color: '#78350f' }}>
                        DP Database – Register Loan &amp; Return Records ({tempTransactions.length})
                      </span>
                      <span style={{ fontSize: '0.75rem', fontWeight: 800, color: '#92400e' }}>
                        Single Shared Database with Search Register
                      </span>
                    </div>
                    <div style={{ overflowX: 'auto' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem', minWidth: '1450px' }}>
                        <thead>
                          <tr style={{ backgroundColor: '#0f294a', color: '#ffffff', textAlign: 'left' }}>
                            {[
                              'Sl. No.',
                              'Register Reference Number',
                              'Register Name',
                              'Register Auto Number',
                              'Loan Received By',
                              'Designation',
                              'Office Address',
                              'Phone Number',
                              'Aadhaar Number',
                              'Loan Issued Date',
                              'Expected Return Date',
                              'Actual Return Date',
                              'Returned By',
                              'Received By',
                              'Transaction Status',
                              'Remarks',
                            ].map((h) => (
                              <th key={h} style={{ padding: '0.5rem 0.6rem', border: '1px solid #1e3a5f', fontWeight: 800, whiteSpace: 'nowrap' }}>{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {tempTransactions.length === 0 ? (
                            <tr>
                              <td colSpan={16} style={{ padding: '1.2rem', textAlign: 'center', color: '#64748b', fontWeight: 700 }}>
                                No Loan &amp; Return records in DP Database yet.
                              </td>
                            </tr>
                          ) : (
                            tempTransactions.map((tx, idx) => {
                              const st = computeTempStatus(tx);
                              return (
                                <tr key={tx.transactionId || idx} style={{ backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                                  <td style={{ padding: '0.45rem 0.6rem', border: '1px solid #e2e8f0', fontWeight: 800 }}>{idx + 1}</td>
                                  <td style={{ padding: '0.45rem 0.6rem', border: '1px solid #e2e8f0', fontWeight: 900, color: '#1d4ed8', whiteSpace: 'nowrap' }}>{tx.referenceNo}</td>
                                  <td style={{ padding: '0.45rem 0.6rem', border: '1px solid #e2e8f0', fontWeight: 800 }}>{tx.registerName}</td>
                                  <td style={{ padding: '0.45rem 0.6rem', border: '1px solid #e2e8f0', fontWeight: 800, color: '#4c1d95', whiteSpace: 'nowrap' }}>{tx.registerAutoNo || '—'}</td>
                                  <td style={{ padding: '0.45rem 0.6rem', border: '1px solid #e2e8f0', fontWeight: 800 }}>{tx.receiverName}</td>
                                  <td style={{ padding: '0.45rem 0.6rem', border: '1px solid #e2e8f0', fontWeight: 700 }}>{tx.receiverDesignation || '—'}</td>
                                  <td style={{ padding: '0.45rem 0.6rem', border: '1px solid #e2e8f0', fontWeight: 600 }}>{tx.receiverAddress || tx.receiverInstitution || '—'}</td>
                                  <td style={{ padding: '0.45rem 0.6rem', border: '1px solid #e2e8f0', fontWeight: 700, whiteSpace: 'nowrap' }}>{tx.phoneNumber || '—'}</td>
                                  <td style={{ padding: '0.45rem 0.6rem', border: '1px solid #e2e8f0', fontWeight: 700, whiteSpace: 'nowrap' }}>{tx.aadhaarNumber || '—'}</td>
                                  <td style={{ padding: '0.45rem 0.6rem', border: '1px solid #e2e8f0', fontWeight: 700, whiteSpace: 'nowrap' }}>{formatDateDMY(tx.issueDate)}</td>
                                  <td style={{ padding: '0.45rem 0.6rem', border: '1px solid #e2e8f0', fontWeight: 800, color: '#b45309', whiteSpace: 'nowrap' }}>{formatDateDMY(tx.expectedReturnDate)}</td>
                                  <td style={{ padding: '0.45rem 0.6rem', border: '1px solid #e2e8f0', fontWeight: 700, whiteSpace: 'nowrap' }}>{tx.returnedAt || '—'}</td>
                                  <td style={{ padding: '0.45rem 0.6rem', border: '1px solid #e2e8f0', fontWeight: 700 }}>{tx.returnedBy || '—'}</td>
                                  <td style={{ padding: '0.45rem 0.6rem', border: '1px solid #e2e8f0', fontWeight: 700 }}>{tx.receivedBy || '—'}</td>
                                  <td style={{ padding: '0.45rem 0.6rem', border: '1px solid #e2e8f0', fontWeight: 900 }}>{st}</td>
                                  <td style={{ padding: '0.45rem 0.6rem', border: '1px solid #e2e8f0', fontWeight: 600 }}>{tx.remarks || tx.returnRemarks || '—'}</td>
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
            );
          })()}

          {/* ADMIN-ONLY DEFAULT PASSWORD SETTINGS */}
          {activeTab === 'PASSWORD_SETTINGS' && isRecordRoomAdmin && (
            <div style={{ maxWidth: '560px', backgroundColor: '#ffffff', borderRadius: '0.85rem', padding: '1.5rem', border: '2px solid #60a5fa' }}>
              <h2 style={{ margin: '0 0 0.4rem', fontSize: '1.2rem', fontWeight: 900, color: '#0f294a' }}>
                Admin Default Password Settings
              </h2>
              <p style={{ margin: '0 0 1rem', fontSize: '0.84rem', color: '#475569', fontWeight: 600 }}>
                Temporary – Testing Only (Admin-க்கு மட்டுமே அனுமதி • Username &amp; Password இரண்டும் Case-sensitive)
              </p>
              {adminPwMsg.text && (
                <div style={{
                  padding: '0.65rem 0.85rem',
                  borderRadius: '0.45rem',
                  marginBottom: '1rem',
                  fontSize: '0.86rem',
                  fontWeight: 700,
                  backgroundColor: adminPwMsg.type === 'success' ? '#f0fdf4' : '#fef2f2',
                  color: adminPwMsg.type === 'success' ? '#15803d' : '#b91c1c',
                  border: `1px solid ${adminPwMsg.type === 'success' ? '#86efac' : '#fca5a5'}`
                }}>
                  {adminPwMsg.text}
                </div>
              )}
              <form onSubmit={handleUpdateAdminDefaultPassword} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                <div>
                  <label style={labelStyle}>Current Password (Case-sensitive) *</label>
                  <input
                    type="password"
                    value={adminPwForm.currentPassword}
                    onChange={(e) => setAdminPwForm((p) => ({ ...p, currentPassword: e.target.value }))}
                    placeholder="Enter current password (default: Admin)"
                    style={inputStyle}
                    required
                  />
                </div>
                <div>
                  <label style={labelStyle}>New Password (Case-sensitive) *</label>
                  <input
                    type="password"
                    value={adminPwForm.newPassword}
                    onChange={(e) => setAdminPwForm((p) => ({ ...p, newPassword: e.target.value }))}
                    placeholder="Enter new password"
                    style={inputStyle}
                    required
                  />
                </div>
                <div>
                  <label style={labelStyle}>Confirm New Password *</label>
                  <input
                    type="password"
                    value={adminPwForm.confirmPassword}
                    onChange={(e) => setAdminPwForm((p) => ({ ...p, confirmPassword: e.target.value }))}
                    placeholder="Re-enter new password"
                    style={inputStyle}
                    required
                  />
                </div>
                <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                  <button type="submit" style={{ padding: '0.55rem 1.25rem', borderRadius: '0.45rem', border: 'none', backgroundColor: '#15803d', color: '#ffffff', fontWeight: 800, cursor: 'pointer' }}>
                    Update Default Password
                  </button>
                  <button type="button" onClick={handleResetAdminDefaultPassword} style={{ padding: '0.55rem 1.25rem', borderRadius: '0.45rem', border: '1.5px solid #64748b', backgroundColor: '#ffffff', color: '#334155', fontWeight: 800, cursor: 'pointer' }}>
                    Reset to Default (Admin)
                  </button>
                </div>
              </form>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};

export default RecordRoomDashboard;

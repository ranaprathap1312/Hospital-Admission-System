import React, { useState, useRef, useMemo, useEffect } from 'react';
import * as XLSX from 'xlsx';
import ExcelJS from 'exceljs';
import {
  Upload,
  Download,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  FileSpreadsheet,
  X,
  Eye,
  Search,
  CheckSquare,
  Square,
  Lock,
  PlusCircle
} from 'lucide-react';

const EXCEL_COLUMNS = [
  'Sl. No.',
  'Register Number',
  'Received Date',
  'Received ID Number',
  'Box Number',
  'Rack Number',
  'Shelf Number',
  'Retention Period'
];

const TEMPLATE_EXCEL_COLUMNS = [
  'Select for Upload',
  ...EXCEL_COLUMNS
];

function isRowSelectedForUpload(rawFlag) {
  const s = String(rawFlag ?? '').trim();
  if (!s) return false;
  if (s.includes('☑') || s.includes('✓') || s.includes('✔')) return true;
  const upper = s.toUpperCase();
  return upper === 'YES' || upper === 'Y' || upper === 'TRUE' || upper === '1' || upper === 'SELECTED';
}

function getTodayIso() {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function formatDateDMY(val) {
  if (!val) return '';
  const s = String(val).trim();
  if (!s) return '';
  const dmy = s.match(/^(\d{2})[/-](\d{2})[/-](\d{4})$/);
  if (dmy) return `${dmy[1]}/${dmy[2]}/${dmy[3]}`;
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  return s;
}

function normalizeDateToIso(val) {
  if (val === null || val === undefined || val === '') return getTodayIso();
  if (typeof val === 'number' && Number.isFinite(val)) {
    const utcDays = Math.floor(val - 25569);
    const dt = new Date(utcDays * 86400 * 1000);
    if (!isNaN(dt.getTime())) return dt.toISOString().slice(0, 10);
  }
  const s = String(val).trim();
  if (!s) return getTodayIso();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  if (/^\d{5}$/.test(s)) {
    const serial = parseInt(s, 10);
    const utcDays = Math.floor(serial - 25569);
    const dt = new Date(utcDays * 86400 * 1000);
    if (!isNaN(dt.getTime())) return dt.toISOString().slice(0, 10);
  }
  return getTodayIso();
}

function getRegisterNumberDisplay(rec) {
  return String(rec?.autoNo || rec?.refNo || `REG-${String(rec?.id || '').padStart(6, '0')}`).trim();
}

function matchRegisterRecord(rawRegVal, records) {
  if (!Array.isArray(records)) return null;
  const s = String(rawRegVal ?? '').trim();
  if (!s) return null;
  const upper = s.toUpperCase();

  const exact = records.find(
    (r) =>
      String(r.autoNo || '').trim().toUpperCase() === upper ||
      String(r.refNo || '').trim().toUpperCase() === upper
  );
  if (exact) return exact;

  const numMatch = upper.match(/^(?:REG-?)?0*(\d+)$/);
  if (numMatch) {
    const num = parseInt(numMatch[1], 10);
    const byAutoNum = records.find((r) => {
      const m = String(r.autoNo || '').trim().toUpperCase().match(/^REG-0*(\d+)$/);
      return m && parseInt(m[1], 10) === num;
    });
    if (byAutoNum) return byAutoNum;
    return records.find((r) => Number(r.id) === num) || null;
  }

  return null;
}

function normalizeHeaderKey(k) {
  return String(k || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function getRowField(row, candidates) {
  const keys = Object.keys(row || {});
  for (const cand of candidates) {
    const normCand = normalizeHeaderKey(cand);
    const foundKey = keys.find((k) => normalizeHeaderKey(k) === normCand);
    if (foundKey !== undefined) return row[foundKey];
  }
  return '';
}

function computeMaxReceivedIdSeq(records) {
  let maxSeq = 0;
  (records || []).forEach((item) => {
    const m = String(item.receivedIdNo || '').trim().match(/^(\d+)\/\d{8}$/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (!isNaN(n) && n > maxSeq) maxSeq = n;
    }
  });
  return maxSeq;
}

function formatReceivedId(seq, isoDateStr) {
  const cleanIso = String(isoDateStr || getTodayIso()).slice(0, 10);
  const parts = cleanIso.split('-');
  const ddmmyyyy = parts.length === 3 ? `${parts[2]}${parts[1]}${parts[0]}` : '01012026';
  return `${String(seq).padStart(2, '0')}/${ddmmyyyy}`;
}

export default function BulkUploadRegisterPanel({
  records = [],
  onBulkUpdateSaved,
  onClose,
  apiBaseUrl,
  showToast,
  logAudit
}) {
  const fileInputRef = useRef(null);

  // Step 1: Register Selection
  const [searchQuery, setSearchQuery] = useState('');
  const [selectionFilter, setSelectionFilter] = useState('UNASSIGNED'); // 'ALL' | 'UNASSIGNED' | 'SELECTED'
  const [selectedIds, setSelectedIds] = useState(() => {
    const unassigned = (records || [])
      .filter((r) => !String(r.boxNo || '').trim() && !r.inventoryReceived)
      .map((r) => r.id);
    return new Set(unassigned);
  });

  // Step 2 & 5: Box / Rack / Shelf Input Popup & Active Download Session
  const [showLocationModal, setShowLocationModal] = useState(false);
  const [modalBoxNo, setModalBoxNo] = useState('');
  const [modalRackNo, setModalRackNo] = useState('');
  const [modalShelfNo, setModalShelfNo] = useState('');
  const [isDownloading, setIsDownloading] = useState(false);

  // Locked Session Info after Download (STEP 5)
  const [activeTemplateSession, setActiveTemplateSession] = useState(null);
  // { templateId, boxNo, rackNo, shelfNo, selectedRegisterNumbers, status }

  // Step 6-10: Upload, Validation, Summary & Final Table State
  const [uploadedFile, setUploadedFile] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [uploadErrorBanner, setUploadErrorBanner] = useState('');
  const [uploadSummary, setUploadSummary] = useState(null);
  // { totalInExcel, validCount, alreadyReceivedRejectedCount, invalidCount, successfullyUploadedCount }
  const [rejectedRecords, setRejectedRecords] = useState([]);
  const [invalidRecords, setInvalidRecords] = useState([]);
  const [finalUploadedRows, setFinalUploadedRows] = useState([]);
  const [detailModal, setDetailModal] = useState(null); // 'REJECTED' | 'INVALID' | null

  const filteredSelectionRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (records || []).filter((r) => {
      const isAlreadyReceived = Boolean(String(r.boxNo || '').trim()) || Boolean(r.inventoryReceived);
      if (selectionFilter === 'UNASSIGNED' && isAlreadyReceived) return false;
      if (selectionFilter === 'SELECTED' && !selectedIds.has(r.id)) return false;
      if (!q) return true;
      const hay = [
        getRegisterNumberDisplay(r),
        r.refNo,
        r.autoNo,
        r.departmentOrWard || r.department,
        r.employeeName || r.submittedBy,
        r.registerName
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [records, searchQuery, selectionFilter, selectedIds]);

  const toggleSelectId = (id) => {
    if (activeTemplateSession && activeTemplateSession.status === 'DOWNLOADED') return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllUnassigned = () => {
    if (activeTemplateSession && activeTemplateSession.status === 'DOWNLOADED') return;
    const ids = (records || [])
      .filter((r) => !String(r.boxNo || '').trim() && !r.inventoryReceived)
      .map((r) => r.id);
    setSelectedIds(new Set(ids));
  };

  const selectAllVisible = () => {
    if (activeTemplateSession && activeTemplateSession.status === 'DOWNLOADED') return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      filteredSelectionRecords.forEach((r) => next.add(r.id));
      return next;
    });
  };

  const clearSelection = () => {
    if (activeTemplateSession && activeTemplateSession.status === 'DOWNLOADED') return;
    setSelectedIds(new Set());
  };

  // Backend helper: Create Bulk Template ID
  const createBulkTemplateInDb = async (payload) => {
    const endpoints = [
      `/api/tenders-sql?route=record-room-inventory&action=bulk_template_create`,
      ...(apiBaseUrl ? [`${apiBaseUrl}/api/tenders-sql?route=record-room-inventory&action=bulk_template_create`] : []),
      ...(apiBaseUrl ? [`${apiBaseUrl}/api/record-room-inventory/bulk-templates`] : [])
    ];
    for (const url of endpoints) {
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data?.success && data?.template) {
          return { ok: true, template: data.template };
        }
      } catch {}
    }
    return { ok: false, error: 'Failed to generate Template ID in Database.' };
  };

  // Backend helper: Fetch Bulk Template by ID
  const fetchBulkTemplateFromDb = async (templateId) => {
    const enc = encodeURIComponent(templateId);
    const endpoints = [
      `/api/tenders-sql?route=record-room-inventory&action=bulk_template_get&templateId=${enc}`,
      ...(apiBaseUrl ? [`${apiBaseUrl}/api/tenders-sql?route=record-room-inventory&action=bulk_template_get&templateId=${enc}`] : []),
      ...(apiBaseUrl ? [`${apiBaseUrl}/api/record-room-inventory/bulk-templates/${enc}`] : [])
    ];
    for (const url of endpoints) {
      try {
        const res = await fetch(url);
        const data = await res.json().catch(() => ({}));
        if (res.ok && data?.success && data?.template) {
          let sel = data.template.selectedRegisterNumbers;
          if (!Array.isArray(sel) && data.template.selectedRegisterNumbersJson) {
            try { sel = JSON.parse(data.template.selectedRegisterNumbersJson); } catch { sel = []; }
          }
          return { ok: true, template: { ...data.template, selectedRegisterNumbers: sel || [] } };
        }
        if (res.status === 404) {
          return { ok: false, error: data?.error || `Template ID "${templateId}" not found in Database.` };
        }
      } catch {}
    }
    return { ok: false, error: `Could not verify Template ID "${templateId}" with Database.` };
  };

  // Backend helper: Mark Bulk Template Completed
  const completeBulkTemplateInDb = async (templateId, rejectedList) => {
    const enc = encodeURIComponent(templateId);
    const endpoints = [
      {
        url: `/api/tenders-sql?route=record-room-inventory&action=bulk_template_complete`,
        body: { templateId, rejectedRecords: rejectedList }
      },
      ...(apiBaseUrl
        ? [{
            url: `${apiBaseUrl}/api/tenders-sql?route=record-room-inventory&action=bulk_template_complete`,
            body: { templateId, rejectedRecords: rejectedList }
          }]
        : []),
      ...(apiBaseUrl
        ? [{
            url: `${apiBaseUrl}/api/record-room-inventory/bulk-templates/${enc}/complete`,
            body: { rejectedRecords: JSON.stringify(rejectedList || []) }
          }]
        : [])
    ];
    for (const ep of endpoints) {
      try {
        const res = await fetch(ep.url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(ep.body)
        });
        if (res.ok) return true;
      } catch {}
    }
    return false;
  };

  // Persist a single valid record to DB
  const saveRecordToDatabase = async (payload) => {
    const endpoints = [
      { url: `/api/tenders-sql?route=record-room-inventory`, method: 'PUT' },
      ...(apiBaseUrl ? [{ url: `${apiBaseUrl}/api/tenders-sql?route=record-room-inventory`, method: 'PUT' }] : []),
      ...(apiBaseUrl ? [{ url: `${apiBaseUrl}/api/record-room-inventory/${payload.id}`, method: 'PUT' }] : [])
    ];
    let lastError = null;
    for (const ep of endpoints) {
      try {
        const res = await fetch(ep.url, {
          method: ep.method,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        if (res.ok) {
          const data = await res.json().catch(() => ({}));
          if (data?.success !== false) return { ok: true, record: data?.record || null };
        }
        lastError = `HTTP ${res.status}`;
      } catch (err) {
        lastError = err?.message || 'Network error';
      }
    }
    return { ok: false, error: lastError || 'Failed to save record' };
  };

  // STEP 1: Open Box/Rack/Shelf Input Popup (Never download directly!)
  const handleOpenDownloadPopup = () => {
    if (selectedIds.size === 0) {
      showToast?.('error', 'Please select at least one Register Number before downloading the Excel Template.');
      return;
    }
    setModalBoxNo('');
    setModalRackNo('');
    setModalShelfNo('');
    setShowLocationModal(true);
  };

  // Start a new Download Session (STEP 5)
  const handleStartNewSession = () => {
    setActiveTemplateSession(null);
    setUploadedFile(null);
    setUploadErrorBanner('');
    setUploadSummary(null);
    setRejectedRecords([]);
    setInvalidRecords([]);
    setFinalUploadedRows([]);
  };

  // STEP 2, 3, 4, 5: OK & Download -> Generate Unique Template ID -> Save in DB -> Generate 8-Col Protected Excel
  const handleConfirmDownloadTemplate = async () => {
    const boxNo = modalBoxNo.trim();
    const rackNo = modalRackNo.trim();
    const shelfNo = modalShelfNo.trim();
    if (!boxNo || !rackNo || !shelfNo) {
      showToast?.('error', 'Box Number, Rack Number, and Shelf Number are mandatory.');
      return;
    }

    const selectedList = (records || []).filter((r) => selectedIds.has(r.id));
    if (selectedList.length === 0) {
      showToast?.('error', 'No Register Numbers selected.');
      return;
    }

    const selectedRegNumbers = selectedList.map((r) => getRegisterNumberDisplay(r));

    setIsDownloading(true);
    try {
      const dbRes = await createBulkTemplateInDb({
        boxNo,
        rackNo,
        shelfNo,
        selectedRegisterNumbers: selectedRegNumbers
      });

      if (!dbRes.ok) {
        showToast?.('error', dbRes.error);
        setIsDownloading(false);
        return;
      }

      const tpl = dbRes.template;
      const templateId = tpl.templateId;

      // Build 9-Column Protected Excel (Col 1: Select for Upload editable with ☑/☐ dropdown) + Hidden Column 10 (Template ID) + VeryHidden Metadata Sheet
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet('Bulk_Register_Template');

      // Only Column 1 (Select for Upload) is Editable; all other columns are Read-only
      const editableCols = new Set([1]);
      const headers = [...TEMPLATE_EXCEL_COLUMNS, 'Template ID'];

      ws.columns = headers.map((header, i) => ({
        header,
        key: `col_${i + 1}`,
        width:
          i === 0 ? 18 :
          i === 1 ? 10 :
          i === 2 ? 20 :
          i === 3 ? 16 :
          i === 4 ? 22 :
          i === 5 || i === 6 || i === 7 ? 16 :
          i === 8 ? 18 : 22,
        hidden: i === 9 // Hide Column 10 (Template ID)
      }));

      const headerRow = ws.getRow(1);
      headerRow.height = 26;
      headerRow.eachCell((cell, colNumber) => {
        const isEditable = editableCols.has(colNumber);
        cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: isEditable ? 'FF15803D' : 'FF1E3A8A' }
        };
        cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
        cell.border = {
          top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          right: { style: 'thin', color: { argb: 'FFCBD5E1' } }
        };
        cell.protection = { locked: true };
      });

      selectedList.forEach((rec, idx) => {
        const rowValues = [
          '☐',
          idx + 1,
          getRegisterNumberDisplay(rec),
          formatDateDMY(getTodayIso()),
          '(Auto-Generated)',
          boxNo,
          rackNo,
          shelfNo,
          rec.retentionPeriod || '5 Years',
          templateId
        ];
        const row = ws.addRow(rowValues);
        row.height = 21;
        row.eachCell((cell, colNumber) => {
          const isEditable = editableCols.has(colNumber);
          cell.protection = { locked: !isEditable };
          if (colNumber === 1) {
            cell.dataValidation = {
              type: 'list',
              allowBlank: false,
              formulae: ['"☑,☐"'],
              showErrorMessage: true,
              errorTitle: 'Select for Upload',
              error: 'Please select ☑ (Selected for Upload) or ☐ (Not Selected).'
            };
          }
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: isEditable ? 'FFFEFCE8' : 'FFF1F5F9' }
          };
          cell.font = {
            size: colNumber === 1 ? 12 : 10,
            bold: colNumber === 1 || colNumber === 3,
            color: { argb: colNumber === 5 ? 'FF64748B' : 'FF0F172A' },
            italic: colNumber === 5
          };
          cell.alignment = {
            vertical: 'middle',
            horizontal: colNumber === 1 || colNumber === 2 || colNumber === 6 || colNumber === 7 || colNumber === 8 ? 'center' : 'left'
          };
          cell.border = {
            top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            right: { style: 'thin', color: { argb: 'FFCBD5E1' } }
          };
        });
      });

      await ws.protect('', {
        selectLockedCells: true,
        selectUnlockedCells: true,
        formatCells: false,
        insertRows: false,
        deleteRows: false
      });

      // Add veryHidden metadata sheet for extra security
      const metaSheet = wb.addWorksheet('_TemplateMeta', { state: 'veryHidden' });
      metaSheet.addRow(['key', 'value']);
      metaSheet.addRow(['templateId', templateId]);
      metaSheet.addRow(['boxNo', boxNo]);
      metaSheet.addRow(['rackNo', rackNo]);
      metaSheet.addRow(['shelfNo', shelfNo]);
      metaSheet.addRow(['selectedRegisterNumbers', JSON.stringify(selectedRegNumbers)]);

      const buffer = await wb.xlsx.writeBuffer();
      const blob = new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${templateId}_Bulk_Register_Template.xlsx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      // Lock active download session (STEP 5)
      setActiveTemplateSession({
        templateId,
        boxNo,
        rackNo,
        shelfNo,
        selectedRegisterNumbers: selectedRegNumbers,
        status: 'DOWNLOADED'
      });
      setShowLocationModal(false);
      setUploadErrorBanner('');
      setUploadSummary(null);
      setFinalUploadedRows([]);
      setRejectedRecords([]);
      setInvalidRecords([]);
      logAudit?.('BULK_TEMPLATE_DOWNLOAD', `Downloaded Bulk Template ${templateId} (${selectedRegNumbers.length} Register(s)) — Box: ${boxNo}, Rack: ${rackNo}, Shelf: ${shelfNo}`);
      showToast?.('success', `Template ${templateId} downloaded (${selectedRegNumbers.length} register(s)). Box/Rack/Shelf locked for this session.`);
    } catch (err) {
      showToast?.('error', 'Failed to generate Excel template: ' + (err?.message || 'Unknown error'));
    } finally {
      setIsDownloading(false);
    }
  };

  // Extract Template Metadata from Uploaded Workbook
  const extractTemplateMetaFromWorkbook = (wb, rows) => {
    // 1. Check _TemplateMeta sheet
    const metaWs = wb.Sheets['_TemplateMeta'];
    if (metaWs) {
      const metaRows = XLSX.utils.sheet_to_json(metaWs, { defval: '', raw: false });
      const tidRow = metaRows.find((r) => String(r.key || '').trim() === 'templateId');
      if (tidRow && String(tidRow.value || '').trim()) {
        return String(tidRow.value).trim();
      }
    }
    // 2. Fallback to hidden "Template ID" column in first sheet
    for (const r of rows) {
      const tid = String(getRowField(r, ['Template ID', 'TemplateId']) || '').trim();
      if (tid) return tid;
    }
    return '';
  };

  // STEP 6, 7, 8, 9, 10, 11: Upload Excel File -> Mandatory Template Validation -> Duplicate Validation -> Auto ID -> DB Save -> Final Table
  const processAndUploadExcel = async (file) => {
    if (!file) return;
    setIsProcessing(true);
    setUploadErrorBanner('');

    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array', raw: false });
      const firstSheet = wb.SheetNames.find((n) => n !== '_TemplateMeta') || wb.SheetNames[0];
      if (!firstSheet) {
        setUploadErrorBanner('Uploaded Excel file has no sheets.');
        setIsProcessing(false);
        return;
      }

      const sheet = wb.Sheets[firstSheet];
      const rows = XLSX.utils.sheet_to_json(sheet, { defval: '', raw: false });
      const nonEmptyRows = rows.filter((row) =>
        Object.values(row).some((v) => String(v ?? '').trim() !== '')
      );

      setUploadedFile({
        name: file.name,
        sizeKb: Math.max(1, Math.round(file.size / 1024))
      });

      if (nonEmptyRows.length === 0) {
        setUploadErrorBanner('Uploaded Excel file contains no data rows.');
        setIsProcessing(false);
        return;
      }

      // STEP 6: Mandatory Template ID Validation
      const fileTemplateId = extractTemplateMetaFromWorkbook(wb, nonEmptyRows);
      if (!fileTemplateId) {
        const msg = 'Upload Rejected: External or unverified Excel file! Only system-downloaded Excel templates with a valid Template ID are allowed.';
        setUploadErrorBanner(msg);
        showToast?.('error', msg);
        setIsProcessing(false);
        return;
      }

      // If an active session is open and user tries uploading a different template file
      if (
        activeTemplateSession &&
        activeTemplateSession.status === 'DOWNLOADED' &&
        activeTemplateSession.templateId.toUpperCase() !== fileTemplateId.toUpperCase()
      ) {
        const msg = `Upload Rejected: Uploaded file belongs to Template "${fileTemplateId}", which does not match current session Template "${activeTemplateSession.templateId}".`;
        setUploadErrorBanner(msg);
        showToast?.('error', msg);
        setIsProcessing(false);
        return;
      }

      const tplRes = await fetchBulkTemplateFromDb(fileTemplateId);
      if (!tplRes.ok) {
        setUploadErrorBanner(`Upload Rejected: ${tplRes.error}`);
        showToast?.('error', tplRes.error);
        setIsProcessing(false);
        return;
      }

      const dbTemplate = tplRes.template;
      if (String(dbTemplate.status || '').toUpperCase() === 'COMPLETED') {
        const msg = `Upload Rejected: Template "${dbTemplate.templateId}" has already been used (Status: COMPLETED). Duplicate template uploads are not allowed.`;
        setUploadErrorBanner(msg);
        showToast?.('error', msg);
        setIsProcessing(false);
        return;
      }

      const allowedSet = new Set(
        (dbTemplate.selectedRegisterNumbers || []).map((x) => String(x || '').trim().toUpperCase())
      );

      const validCandidates = [];
      const rejectedDupList = [];
      const invalidList = [];
      const seenRegIdsInExcel = new Set();
      let selectedCount = 0;
      let notSelectedCount = 0;

      nonEmptyRows.forEach((row, idx) => {
        const excelRowNum = idx + 2;
        const selectFlag = getRowField(row, ['Select for Upload', 'Select', 'Upload']);
        if (!isRowSelectedForUpload(selectFlag)) {
          notSelectedCount += 1;
          return;
        }
        selectedCount += 1;

        const rawRegNo = String(getRowField(row, ['Register Number', 'Register_No', 'Register No']) || '').trim();
        const rowBox = String(getRowField(row, ['Box Number', 'Box No']) || '').trim();
        const rowRack = String(getRowField(row, ['Rack Number', 'Rack No']) || '').trim();
        const rowShelf = String(getRowField(row, ['Shelf Number', 'Shelf No']) || '').trim();
        const rowReceivedDate = getRowField(row, ['Received Date']);
        const rowRetention = String(getRowField(row, ['Retention Period']) || '').trim();

        // Check Box/Rack/Shelf match Template metadata
        if (
          rowBox !== String(dbTemplate.boxNo).trim() ||
          rowRack !== String(dbTemplate.rackNo).trim() ||
          rowShelf !== String(dbTemplate.shelfNo).trim()
        ) {
          invalidList.push({
            excelRowNum,
            registerNumber: rawRegNo || '(Empty)',
            reason: `Box/Rack/Shelf (${rowBox}/${rowRack}/${rowShelf}) does not match Template ${dbTemplate.templateId} (${dbTemplate.boxNo}/${dbTemplate.rackNo}/${dbTemplate.shelfNo}).`
          });
          return;
        }

        const matched = matchRegisterRecord(rawRegNo, records);
        if (!matched) {
          invalidList.push({
            excelRowNum,
            registerNumber: rawRegNo || '(Empty)',
            reason: 'Register Number not found in Inventory Database (new records cannot be created here).'
          });
          return;
        }

        const regDisplay = getRegisterNumberDisplay(matched);

        // STEP 6 Rule 6 & 7: Must belong to this Template's Selected Register Numbers
        if (!allowedSet.has(regDisplay.toUpperCase()) && !allowedSet.has(rawRegNo.toUpperCase())) {
          invalidList.push({
            excelRowNum,
            registerNumber: regDisplay,
            reason: `Register Number "${regDisplay}" was not selected in Template ${dbTemplate.templateId}. Extra rows are rejected.`
          });
          return;
        }

        // STEP 7: Duplicate / Already Received Check
        const existingBox = String(matched.boxNo || '').trim();
        if (existingBox !== '' || Boolean(matched.inventoryReceived)) {
          rejectedDupList.push({
            excelRowNum,
            registerNumber: regDisplay,
            registerName: matched.registerName || '',
            existingBoxNo: existingBox || 'Assigned',
            existingRackNo: matched.rackNo || '—',
            existingShelfNo: matched.shelfNo || '—',
            reason: 'Rejected – Already Received (Box Number already assigned in Database)'
          });
          return;
        }

        if (seenRegIdsInExcel.has(matched.id)) {
          rejectedDupList.push({
            excelRowNum,
            registerNumber: regDisplay,
            registerName: matched.registerName || '',
            existingBoxNo: 'Duplicate Row',
            existingRackNo: '—',
            existingShelfNo: '—',
            reason: 'Duplicate Register Number within Excel file.'
          });
          return;
        }
        seenRegIdsInExcel.add(matched.id);

        if (!String(rowReceivedDate || '').trim() || !rowRetention) {
          invalidList.push({
            excelRowNum,
            registerNumber: regDisplay,
            reason: 'Received Date and Retention Period are required.'
          });
          return;
        }

        validCandidates.push({
          excelRowNum,
          record: matched,
          receivedDateIso: normalizeDateToIso(rowReceivedDate),
          boxNo: dbTemplate.boxNo,
          rackNo: dbTemplate.rackNo,
          shelfNo: dbTemplate.shelfNo,
          retentionPeriod: rowRetention
        });
      });

      // STEP 10 & 11: Auto-Generate Unique Received ID & Save ONLY Valid Records
      let nextSeq = computeMaxReceivedIdSeq(records) + 1;
      const uploadedRows = [];
      const saveFailures = [];

      for (const item of validCandidates) {
        const rec = item.record;
        const generatedReceivedId = formatReceivedId(nextSeq, item.receivedDateIso);
        nextSeq += 1;

        const payload = {
          id: rec.id,
          autoNo: rec.autoNo || '',
          registerNumber: getRegisterNumberDisplay(rec),
          receivedDate: item.receivedDateIso,
          receivedIdNo: generatedReceivedId,
          boxNo: item.boxNo,
          rackNo: item.rackNo,
          shelfNo: item.shelfNo,
          retentionPeriod: item.retentionPeriod,
          inventoryReceived: true,
          inventoryStatus: 'REMOVED',
          strictTransfer: true
        };

        const saveRes = await saveRecordToDatabase(payload);
        if (saveRes.ok) {
          uploadedRows.push({
            id: rec.id,
            registerNumber: getRegisterNumberDisplay(rec),
            receivedDate: formatDateDMY(item.receivedDateIso),
            receivedIdNo: generatedReceivedId,
            boxNo: item.boxNo,
            rackNo: item.rackNo,
            shelfNo: item.shelfNo,
            retentionPeriod: item.retentionPeriod
          });
        } else {
          saveFailures.push({
            excelRowNum: item.excelRowNum,
            registerNumber: getRegisterNumberDisplay(rec),
            reason: `Database save failed: ${saveRes.error}`
          });
        }
      }

      const allInvalid = [...invalidList, ...saveFailures];

      // Mark Template Status as COMPLETED & log Audit Trail
      await completeBulkTemplateInDb(dbTemplate.templateId, rejectedDupList);
      setActiveTemplateSession((prev) =>
        prev ? { ...prev, status: 'COMPLETED' } : { ...dbTemplate, status: 'COMPLETED' }
      );

      if (rejectedDupList.length > 0) {
        const rejListText = rejectedDupList.map((r) => `${r.registerNumber} (Existing Box ${r.existingBoxNo})`).join(', ');
        logAudit?.(
          'BULK_UPLOAD_REJECTED',
          `Template ${dbTemplate.templateId}: Rejected ${rejectedDupList.length} already-received register(s): ${rejListText}`
        );
      }
      logAudit?.(
        'BULK_UPLOAD_COMPLETED',
        `Template ${dbTemplate.templateId}: Uploaded ${uploadedRows.length} valid register(s), Rejected ${rejectedDupList.length}, Invalid ${allInvalid.length}.`
      );

      setRejectedRecords(rejectedDupList);
      setInvalidRecords(allInvalid);
      setFinalUploadedRows(uploadedRows);
      setUploadSummary({
        totalInExcel: nonEmptyRows.length,
        selectedCount,
        notSelectedCount,
        successfullyUploadedCount: uploadedRows.length,
        duplicateRejectedCount: rejectedDupList.length,
        invalidCount: allInvalid.length
      });

      if (selectedCount === 0) {
        const msg = 'No rows selected for upload! Please tick ☑ in the "Select for Upload" column for the required records.';
        setUploadErrorBanner(msg);
        showToast?.('warning', msg);
        setIsProcessing(false);
        return;
      }

      if (uploadedRows.length > 0 && onBulkUpdateSaved) {
        await onBulkUpdateSaved();
      }

      if (uploadedRows.length > 0 && rejectedDupList.length > 0) {
        showToast?.('warning', `Uploaded ${uploadedRows.length} record(s). Rejected ${rejectedDupList.length} already-received record(s).`);
      } else if (uploadedRows.length > 0) {
        showToast?.('success', `Template ${dbTemplate.templateId} completed: ${uploadedRows.length} record(s) uploaded!`);
      } else if (rejectedDupList.length > 0) {
        showToast?.('warning', `All ${rejectedDupList.length} record(s) were already received and rejected.`);
      } else {
        showToast?.('error', 'No valid records uploaded. Please review Invalid Records.');
      }
    } catch (err) {
      setUploadErrorBanner('Failed to read Excel file: ' + (err?.message || 'Invalid file'));
      showToast?.('error', 'Failed to read Excel file.');
    } finally {
      setIsProcessing(false);
    }
  };

  // Download Rejected Records as Excel
  const handleDownloadRejected = () => {
    if (rejectedRecords.length === 0) return;
    const rows = rejectedRecords.map((d, i) => ({
      'Sl. No.': i + 1,
      'Excel Row': d.excelRowNum,
      'Register Number': d.registerNumber,
      'Register Name': d.registerName,
      'Existing Box Number': d.existingBoxNo,
      'Existing Rack Number': d.existingRackNo,
      'Existing Shelf Number': d.existingShelfNo,
      'Status': d.reason
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [
      { wch: 8 },
      { wch: 11 },
      { wch: 18 },
      { wch: 24 },
      { wch: 18 },
      { wch: 18 },
      { wch: 18 },
      { wch: 48 }
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Rejected_Records');
    XLSX.writeFile(wb, `Rejected_Register_Records_${getTodayIso()}.xlsx`);
  };

  return (
    <div style={{
      backgroundColor: '#f8fafc',
      border: '2px solid #2563eb',
      borderRadius: '0.85rem',
      overflow: 'hidden',
      boxShadow: '0 10px 28px rgba(15, 23, 42, 0.16)',
      marginTop: '0.75rem',
      marginBottom: '0.75rem'
    }}>
      {/* Header */}
      <div style={{
        background: 'linear-gradient(90deg, #1e3a8a 0%, #2563eb 100%)',
        color: '#ffffff',
        padding: '0.65rem 1rem',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', fontWeight: 900, fontSize: '1.02rem' }}>
          <Upload size={20} />
          <span>Register Receiving – Bulk Excel Upload</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          style={{
            background: 'rgba(255,255,255,0.18)',
            border: 'none',
            borderRadius: '6px',
            color: '#ffffff',
            padding: '0.25rem 0.6rem',
            cursor: 'pointer',
            fontWeight: 800
          }}
        >
          ✕ Close
        </button>
      </div>

      <div style={{ padding: '0.9rem 1rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
        {/* Strict Sequence Flow Bar */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: '0.5rem' }}>
          {[
            ['1', 'Download Template', 'Box / Rack / Shelf Popup'],
            ['2', 'Unique Template ID', 'Selected Registers Only'],
            ['3', 'Fill Excel Fields', 'Received Date & Retention'],
            ['4', 'Upload & Validate', 'Template ID & Duplicates'],
            ['5', 'Auto ID & Save', 'Final Table Auto Display']
          ].map(([num, title, sub]) => (
            <div
              key={num}
              style={{
                backgroundColor: '#ffffff',
                border: '1.5px solid #bfdbfe',
                borderRadius: '9px',
                padding: '0.42rem 0.55rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.45rem'
              }}
            >
              <span style={{ width: '22px', height: '22px', borderRadius: '50%', backgroundColor: '#1d4ed8', color: '#ffffff', fontWeight: 900, fontSize: '0.76rem', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                {num}
              </span>
              <div>
                <div style={{ fontSize: '0.74rem', fontWeight: 900, color: '#0f172a', lineHeight: 1.15 }}>{title}</div>
                <div style={{ fontSize: '0.67rem', fontWeight: 700, color: '#475569' }}>{sub}</div>
              </div>
            </div>
          ))}
        </div>

        {/* Active Download Session Status Bar (STEP 5: Disabled Box/Rack/Shelf) */}
        {activeTemplateSession && (
          <div style={{
            backgroundColor: activeTemplateSession.status === 'COMPLETED' ? '#f0fdf4' : '#eff6ff',
            border: `1.5px solid ${activeTemplateSession.status === 'COMPLETED' ? '#22c55e' : '#3b82f6'}`,
            borderRadius: '9px',
            padding: '0.55rem 0.85rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.6rem'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap', fontSize: '0.8rem', fontWeight: 800, color: '#0f172a' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', color: '#1d4ed8', fontWeight: 900 }}>
                <Lock size={15} />
                Template ID: {activeTemplateSession.templateId}
              </span>
              <span>| Selected: {activeTemplateSession.selectedRegisterNumbers.length}</span>
              <span style={{ backgroundColor: '#e2e8f0', padding: '2px 8px', borderRadius: '5px', color: '#334155' }}>
                Box: {activeTemplateSession.boxNo} (Locked)
              </span>
              <span style={{ backgroundColor: '#e2e8f0', padding: '2px 8px', borderRadius: '5px', color: '#334155' }}>
                Rack: {activeTemplateSession.rackNo} (Locked)
              </span>
              <span style={{ backgroundColor: '#e2e8f0', padding: '2px 8px', borderRadius: '5px', color: '#334155' }}>
                Shelf: {activeTemplateSession.shelfNo} (Locked)
              </span>
              <span style={{
                backgroundColor: activeTemplateSession.status === 'COMPLETED' ? '#15803d' : '#d97706',
                color: '#ffffff',
                padding: '2px 8px',
                borderRadius: '999px',
                fontSize: '0.72rem'
              }}>
                {activeTemplateSession.status}
              </span>
            </div>
            <button
              type="button"
              onClick={handleStartNewSession}
              style={{
                backgroundColor: '#1e3a8a',
                color: '#ffffff',
                border: 'none',
                borderRadius: '7px',
                padding: '0.35rem 0.7rem',
                fontSize: '0.76rem',
                fontWeight: 800,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.3rem'
              }}
            >
              <PlusCircle size={14} /> New Download Session
            </button>
          </div>
        )}

        {/* 3 Columns: Step 1 Register Selection & Download | Step 6 Upload Excel File | Step 9 Upload Result */}
        <div style={{ display: 'grid', gridTemplateColumns: '1.35fr 1fr 1.15fr', gap: '0.85rem', alignItems: 'stretch' }}>
          {/* Col 1: Select Registers & Step 1 Download Button */}
          <div style={{ backgroundColor: '#ffffff', border: '1.5px solid #93c5fd', borderRadius: '10px', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
            <div style={{ backgroundColor: '#1d4ed8', color: '#ffffff', padding: '0.42rem 0.75rem', fontWeight: 900, fontSize: '0.86rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>1. Select Register Numbers &amp; Download</span>
              <span style={{ fontSize: '0.74rem', backgroundColor: 'rgba(255,255,255,0.2)', padding: '2px 8px', borderRadius: '999px' }}>
                Selected: {selectedIds.size}
              </span>
            </div>

            <div style={{ padding: '0.55rem 0.65rem', display: 'flex', flexDirection: 'column', gap: '0.45rem', flex: 1 }}>
              <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center' }}>
                <div style={{ position: 'relative', flex: 1 }}>
                  <Search size={14} style={{ position: 'absolute', left: '8px', top: '50%', transform: 'translateY(-50%)', color: '#64748b' }} />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter Register No / Ward / Name..."
                    style={{ width: '100%', padding: '0.32rem 0.5rem 0.32rem 1.75rem', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '0.76rem', fontWeight: 600 }}
                  />
                </div>
                <select
                  value={selectionFilter}
                  onChange={(e) => setSelectionFilter(e.target.value)}
                  style={{ padding: '0.32rem 0.45rem', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '0.74rem', fontWeight: 700 }}
                >
                  <option value="UNASSIGNED">Pending Only</option>
                  <option value="ALL">All ({records.length})</option>
                  <option value="SELECTED">Selected ({selectedIds.size})</option>
                </select>
              </div>

              <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                <button type="button" onClick={selectAllUnassigned} disabled={activeTemplateSession?.status === 'DOWNLOADED'} style={{ fontSize: '0.7rem', fontWeight: 800, padding: '2px 7px', borderRadius: '5px', border: '1px solid #93c5fd', backgroundColor: '#eff6ff', color: '#1d4ed8', cursor: 'pointer' }}>
                  Select Pending
                </button>
                <button type="button" onClick={selectAllVisible} disabled={activeTemplateSession?.status === 'DOWNLOADED'} style={{ fontSize: '0.7rem', fontWeight: 800, padding: '2px 7px', borderRadius: '5px', border: '1px solid #cbd5e1', backgroundColor: '#f8fafc', color: '#0f172a', cursor: 'pointer' }}>
                  Select Visible
                </button>
                <button type="button" onClick={clearSelection} disabled={activeTemplateSession?.status === 'DOWNLOADED'} style={{ fontSize: '0.7rem', fontWeight: 800, padding: '2px 7px', borderRadius: '5px', border: '1px solid #fecaca', backgroundColor: '#fef2f2', color: '#dc2626', cursor: 'pointer' }}>
                  Clear
                </button>
              </div>

              <div style={{ maxHeight: '138px', overflowY: 'auto', border: '1px solid #e2e8f0', borderRadius: '6px' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.74rem' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#eff6ff', color: '#0f2d5c', position: 'sticky', top: 0 }}>
                      <th style={{ padding: '4px 6px', textAlign: 'center', width: '28px' }}>✓</th>
                      <th style={{ padding: '4px 6px', textAlign: 'left' }}>Register No</th>
                      <th style={{ padding: '4px 6px', textAlign: 'left' }}>Department / Ward</th>
                      <th style={{ padding: '4px 6px', textAlign: 'left' }}>Register Name</th>
                      <th style={{ padding: '4px 6px', textAlign: 'center' }}>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredSelectionRecords.length === 0 ? (
                      <tr>
                        <td colSpan={5} style={{ padding: '0.75rem', textAlign: 'center', color: '#64748b' }}>No matching registers</td>
                      </tr>
                    ) : (
                      filteredSelectionRecords.map((r) => {
                        const checked = selectedIds.has(r.id);
                        const hasBox = Boolean(String(r.boxNo || '').trim()) || Boolean(r.inventoryReceived);
                        return (
                          <tr
                            key={r.id}
                            onClick={() => toggleSelectId(r.id)}
                            style={{ cursor: 'pointer', borderBottom: '1px solid #f1f5f9', backgroundColor: checked ? '#eff6ff' : '#ffffff' }}
                          >
                            <td style={{ padding: '3px 6px', textAlign: 'center' }}>
                              {checked ? <CheckSquare size={14} color="#1d4ed8" /> : <Square size={14} color="#94a3b8" />}
                            </td>
                            <td style={{ padding: '3px 6px', fontWeight: 900, color: '#1e3a8a', whiteSpace: 'nowrap' }}>
                              {getRegisterNumberDisplay(r)}
                            </td>
                            <td style={{ padding: '3px 6px', fontWeight: 600 }}>{r.departmentOrWard || r.department}</td>
                            <td style={{ padding: '3px 6px', fontWeight: 600 }}>{r.registerName}</td>
                            <td style={{ padding: '3px 6px', textAlign: 'center' }}>
                              {hasBox ? (
                                <span style={{ backgroundColor: '#fef3c7', color: '#92400e', padding: '1px 6px', borderRadius: '999px', fontSize: '0.68rem', fontWeight: 800 }}>
                                  Box {r.boxNo || 'Assigned'}
                                </span>
                              ) : (
                                <span style={{ backgroundColor: '#dcfce7', color: '#166534', padding: '1px 6px', borderRadius: '999px', fontSize: '0.68rem', fontWeight: 800 }}>
                                  Pending
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              <button
                type="button"
                disabled={activeTemplateSession?.status === 'DOWNLOADED'}
                onClick={handleOpenDownloadPopup}
                style={{
                  backgroundColor: activeTemplateSession?.status === 'DOWNLOADED' ? '#94a3b8' : '#1d4ed8',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '8px',
                  padding: '0.5rem 0.85rem',
                  fontWeight: 900,
                  fontSize: '0.84rem',
                  cursor: activeTemplateSession?.status === 'DOWNLOADED' ? 'not-allowed' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.45rem'
                }}
              >
                <Download size={16} />
                <span>
                  {activeTemplateSession?.status === 'DOWNLOADED'
                    ? `Downloaded (${activeTemplateSession.templateId})`
                    : `Download Excel Template (${selectedIds.size})`}
                </span>
              </button>
            </div>
          </div>

          {/* Col 2: Upload Excel File */}
          <div style={{ backgroundColor: '#ffffff', border: '1.5px solid #93c5fd', borderRadius: '10px', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
            <div style={{ backgroundColor: '#1d4ed8', color: '#ffffff', padding: '0.42rem 0.75rem', fontWeight: 900, fontSize: '0.86rem' }}>
              2. Upload Excel File
            </div>
            <div style={{ padding: '0.65rem', flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '0.5rem' }}>
              <div
                onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f) processAndUploadExcel(f);
                }}
                style={{
                  flex: 1,
                  border: `2px dashed ${isDragging ? '#2563eb' : '#93c5fd'}`,
                  backgroundColor: isDragging ? '#eff6ff' : '#f8fafc',
                  borderRadius: '10px',
                  padding: '0.75rem',
                  textAlign: 'center',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.4rem'
                }}
              >
                <Upload size={26} color="#2563eb" />
                <div style={{ fontSize: '0.8rem', fontWeight: 800, color: '#334155' }}>
                  {isProcessing ? 'Validating Template & Uploading...' : 'Drag & Drop Excel File Here\nor'}
                </div>
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() => fileInputRef.current?.click()}
                  style={{
                    backgroundColor: isProcessing ? '#93c5fd' : '#2563eb',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '7px',
                    padding: '0.42rem 0.95rem',
                    fontWeight: 900,
                    fontSize: '0.82rem',
                    cursor: isProcessing ? 'not-allowed' : 'pointer'
                  }}
                >
                  {isProcessing ? 'Processing...' : 'Choose Excel File'}
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) processAndUploadExcel(f);
                    e.target.value = '';
                  }}
                />
                <div style={{ fontSize: '0.69rem', color: '#475569', fontWeight: 700, marginTop: '2px' }}>
                  Only system-downloaded Template files are accepted
                </div>
              </div>

              {uploadedFile && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#f0fdf4', border: '1px solid #86efac', borderRadius: '7px', padding: '0.35rem 0.6rem', fontSize: '0.76rem', fontWeight: 800, color: '#166534' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                    <FileSpreadsheet size={15} />
                    <span>{uploadedFile.name} ({uploadedFile.sizeKb} KB)</span>
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Col 3: Step 9 Final Upload Result Summary */}
          <div style={{ backgroundColor: '#ffffff', border: '1.5px solid #f59e0b', borderRadius: '10px', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
            <div style={{ backgroundColor: '#b45309', color: '#ffffff', padding: '0.42rem 0.75rem', fontWeight: 900, fontSize: '0.86rem' }}>
              3. Upload Result Summary
            </div>
            <div style={{ padding: '0.55rem 0.7rem', flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                <thead>
                  <tr style={{ backgroundColor: '#fef3c7', color: '#78350f' }}>
                    <th style={{ padding: '5px 8px', textAlign: 'left', borderBottom: '1px solid #fde68a' }}>Description</th>
                    <th style={{ padding: '5px 8px', textAlign: 'right', borderBottom: '1px solid #fde68a' }}>Count</th>
                  </tr>
                </thead>
                <tbody>
                  <tr style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '5px 8px', fontWeight: 800 }}>Total Records in Excel</td>
                    <td style={{ padding: '5px 8px', textAlign: 'right', fontWeight: 900 }}>{uploadSummary ? uploadSummary.totalInExcel : '—'}</td>
                  </tr>
                  <tr style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '5px 8px', fontWeight: 800, color: '#15803d' }}>Selected Records</td>
                    <td style={{ padding: '5px 8px', textAlign: 'right', fontWeight: 900, color: '#15803d' }}>{uploadSummary ? uploadSummary.selectedCount : '—'}</td>
                  </tr>
                  <tr style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '5px 8px', fontWeight: 800, color: '#64748b' }}>Not Selected</td>
                    <td style={{ padding: '5px 8px', textAlign: 'right', fontWeight: 900, color: '#64748b' }}>{uploadSummary ? uploadSummary.notSelectedCount : '—'}</td>
                  </tr>
                  <tr style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '5px 8px', fontWeight: 800, color: '#1d4ed8' }}>Successfully Uploaded</td>
                    <td style={{ padding: '5px 8px', textAlign: 'right', fontWeight: 900, color: '#1d4ed8' }}>{uploadSummary ? uploadSummary.successfullyUploadedCount : '—'}</td>
                  </tr>
                  <tr style={{ borderBottom: uploadSummary?.invalidCount > 0 ? '1px solid #f1f5f9' : 'none' }}>
                    <td style={{ padding: '5px 8px', fontWeight: 800, color: '#b45309' }}>
                      Duplicate – Rejected
                      {rejectedRecords.length > 0 && (
                        <span style={{ marginLeft: '6px', display: 'inline-flex', gap: '4px' }}>
                          <button type="button" onClick={() => setDetailModal('REJECTED')} style={{ background: 'none', border: 'none', color: '#2563eb', fontWeight: 900, fontSize: '0.72rem', cursor: 'pointer', padding: 0 }}>[View]</button>
                          <button type="button" onClick={handleDownloadRejected} style={{ background: 'none', border: 'none', color: '#15803d', fontWeight: 900, fontSize: '0.72rem', cursor: 'pointer', padding: 0 }}>[Download]</button>
                        </span>
                      )}
                    </td>
                    <td style={{ padding: '5px 8px', textAlign: 'right', fontWeight: 900, color: '#b45309' }}>{uploadSummary ? uploadSummary.duplicateRejectedCount : '—'}</td>
                  </tr>
                  {uploadSummary?.invalidCount > 0 && (
                    <tr>
                      <td style={{ padding: '5px 8px', fontWeight: 800, color: '#dc2626' }}>
                        Invalid Records
                        <button type="button" onClick={() => setDetailModal('INVALID')} style={{ marginLeft: '6px', background: 'none', border: 'none', color: '#2563eb', fontWeight: 900, fontSize: '0.72rem', cursor: 'pointer', padding: 0 }}>[View]</button>
                      </td>
                      <td style={{ padding: '5px 8px', textAlign: 'right', fontWeight: 900, color: '#dc2626' }}>{uploadSummary.invalidCount}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Template / File Validation Error Banner */}
        {uploadErrorBanner && (
          <div style={{
            backgroundColor: '#fef2f2',
            border: '2px solid #ef4444',
            borderRadius: '10px',
            padding: '0.75rem 1rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.65rem',
            color: '#991b1b',
            fontWeight: 800,
            fontSize: '0.84rem'
          }}>
            <XCircle size={20} color="#dc2626" style={{ flexShrink: 0 }} />
            <span>{uploadErrorBanner}</span>
          </div>
        )}

        {/* Rejected Records Warning Banner */}
        {rejectedRecords.length > 0 && (
          <div style={{
            backgroundColor: '#fffbeb',
            border: '2px solid #f59e0b',
            borderRadius: '10px',
            padding: '0.75rem 1rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '1rem',
            flexWrap: 'wrap'
          }}>
            <div style={{ display: 'flex', gap: '0.65rem', alignItems: 'center' }}>
              <AlertTriangle size={20} color="#d97706" style={{ flexShrink: 0 }} />
              <div style={{ fontSize: '0.82rem', color: '#78350f', fontWeight: 700 }}>
                <strong>{rejectedRecords.length} Already Received Register(s) Rejected Individually.</strong> Existing Box / Rack / Shelf records were not modified, and remaining valid records continued uploading.
              </div>
            </div>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button type="button" onClick={() => setDetailModal('REJECTED')} style={{ backgroundColor: '#f59e0b', color: '#ffffff', border: 'none', borderRadius: '7px', padding: '0.38rem 0.75rem', fontWeight: 800, fontSize: '0.76rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                <Eye size={14} /> View Rejected
              </button>
              <button type="button" onClick={handleDownloadRejected} style={{ backgroundColor: '#15803d', color: '#ffffff', border: 'none', borderRadius: '7px', padding: '0.38rem 0.75rem', fontWeight: 800, fontSize: '0.76rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                <Download size={14} /> Download Rejected
              </button>
            </div>
          </div>
        )}

        {/* STEP 10: Automatic Final Table Display (8 Columns) */}
        {finalUploadedRows.length > 0 && (
          <div style={{ backgroundColor: '#ffffff', border: '2px solid #15803d', borderRadius: '10px', overflow: 'hidden' }}>
            <div style={{ backgroundColor: '#15803d', color: '#ffffff', padding: '0.5rem 0.85rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontWeight: 900, fontSize: '0.9rem' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                <CheckCircle2 size={18} />
                Uploaded Registers – Final Table ({finalUploadedRows.length} Record(s) Saved)
              </span>
              <span style={{ fontSize: '0.74rem', backgroundColor: 'rgba(255,255,255,0.2)', padding: '2px 10px', borderRadius: '999px' }}>
                Template Completed &amp; Saved to Database
              </span>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                <thead>
                  <tr style={{ backgroundColor: '#0f294a', color: '#ffffff', textAlign: 'left' }}>
                    {EXCEL_COLUMNS.map((col) => (
                      <th key={col} style={{ padding: '0.52rem 0.65rem', border: '1px solid #1e3a5f', fontWeight: 800, whiteSpace: 'nowrap' }}>
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {finalUploadedRows.map((r, idx) => (
                    <tr key={`${r.id}-${idx}`} style={{ backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                      <td style={{ padding: '0.48rem 0.65rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 800 }}>{idx + 1}</td>
                      <td style={{ padding: '0.48rem 0.65rem', border: '1px solid #e2e8f0', fontWeight: 900, color: '#1d4ed8', whiteSpace: 'nowrap' }}>{r.registerNumber}</td>
                      <td style={{ padding: '0.48rem 0.65rem', border: '1px solid #e2e8f0', fontWeight: 700, whiteSpace: 'nowrap' }}>{r.receivedDate}</td>
                      <td style={{ padding: '0.48rem 0.65rem', border: '1px solid #e2e8f0', fontWeight: 900, color: '#15803d', whiteSpace: 'nowrap' }}>{r.receivedIdNo}</td>
                      <td style={{ padding: '0.48rem 0.65rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 900 }}>{r.boxNo}</td>
                      <td style={{ padding: '0.48rem 0.65rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 900 }}>{r.rackNo}</td>
                      <td style={{ padding: '0.48rem 0.65rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 900 }}>{r.shelfNo}</td>
                      <td style={{ padding: '0.48rem 0.65rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 700 }}>{r.retentionPeriod}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* STEP 2: BOX / RACK / SHELF INPUT POPUP WINDOW */}
      {showLocationModal && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.6)', zIndex: 27500, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <div style={{ backgroundColor: '#ffffff', borderRadius: '14px', maxWidth: '440px', width: '100%', overflow: 'hidden', border: '2px solid #2563eb', boxShadow: '0 20px 40px rgba(15, 23, 42, 0.28)' }}>
            <div style={{ background: 'linear-gradient(90deg, #1e3a8a 0%, #2563eb 100%)', color: '#ffffff', padding: '0.8rem 1rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontWeight: 900, fontSize: '0.96rem' }}>
              <span>Enter Box / Rack / Shelf Details</span>
              <button type="button" onClick={() => setShowLocationModal(false)} style={{ background: 'none', border: 'none', color: '#ffffff', cursor: 'pointer', fontWeight: 900 }}>
                <X size={18} />
              </button>
            </div>
            <div style={{ padding: '1.1rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#334155', backgroundColor: '#eff6ff', padding: '0.5rem 0.7rem', borderRadius: '7px', border: '1px solid #bfdbfe' }}>
                Selected Registers: <strong>{selectedIds.size}</strong>. All 3 location fields are mandatory to generate your unique Template ID and Excel file.
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 800, color: '#0f172a', marginBottom: '4px' }}>
                  1. Box Number <span style={{ color: '#dc2626' }}>*</span>
                </label>
                <input
                  type="text"
                  autoFocus
                  value={modalBoxNo}
                  onChange={(e) => setModalBoxNo(e.target.value)}
                  placeholder="Enter Box Number (e.g. 10)"
                  style={{ width: '100%', padding: '0.52rem 0.65rem', border: '1.5px solid #93c5fd', borderRadius: '8px', fontSize: '0.88rem', fontWeight: 700 }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 800, color: '#0f172a', marginBottom: '4px' }}>
                  2. Rack Number <span style={{ color: '#dc2626' }}>*</span>
                </label>
                <input
                  type="text"
                  value={modalRackNo}
                  onChange={(e) => setModalRackNo(e.target.value)}
                  placeholder="Enter Rack Number (e.g. 20)"
                  style={{ width: '100%', padding: '0.52rem 0.65rem', border: '1.5px solid #93c5fd', borderRadius: '8px', fontSize: '0.88rem', fontWeight: 700 }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 800, color: '#0f172a', marginBottom: '4px' }}>
                  3. Shelf Number <span style={{ color: '#dc2626' }}>*</span>
                </label>
                <input
                  type="text"
                  value={modalShelfNo}
                  onChange={(e) => setModalShelfNo(e.target.value)}
                  placeholder="Enter Shelf Number (e.g. 3)"
                  style={{ width: '100%', padding: '0.52rem 0.65rem', border: '1.5px solid #93c5fd', borderRadius: '8px', fontSize: '0.88rem', fontWeight: 700 }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', marginTop: '0.35rem' }}>
                <button
                  type="button"
                  onClick={() => setShowLocationModal(false)}
                  style={{ backgroundColor: '#e2e8f0', color: '#0f172a', border: 'none', borderRadius: '8px', padding: '0.5rem 1rem', fontWeight: 800, fontSize: '0.84rem', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!modalBoxNo.trim() || !modalRackNo.trim() || !modalShelfNo.trim() || isDownloading}
                  onClick={handleConfirmDownloadTemplate}
                  style={{
                    backgroundColor: (!modalBoxNo.trim() || !modalRackNo.trim() || !modalShelfNo.trim() || isDownloading) ? '#93c5fd' : '#15803d',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '8px',
                    padding: '0.5rem 1.1rem',
                    fontWeight: 900,
                    fontSize: '0.84rem',
                    cursor: (!modalBoxNo.trim() || !modalRackNo.trim() || !modalShelfNo.trim() || isDownloading) ? 'not-allowed' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.4rem'
                  }}
                >
                  <Download size={15} />
                  <span>{isDownloading ? 'Generating...' : 'OK & Download'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal for Rejected or Invalid Records */}
      {detailModal && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.55)', zIndex: 27000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <div style={{ backgroundColor: '#ffffff', borderRadius: '14px', maxWidth: '820px', width: '100%', maxHeight: '82vh', display: 'flex', flexDirection: 'column', overflow: 'hidden', border: '2px solid #2563eb' }}>
            <div style={{ backgroundColor: detailModal === 'REJECTED' ? '#b45309' : '#dc2626', color: '#ffffff', padding: '0.75rem 1rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontWeight: 900 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                {detailModal === 'REJECTED' ? <AlertTriangle size={18} /> : <XCircle size={18} />}
                {detailModal === 'REJECTED'
                  ? `Already Received – Rejected Records (${rejectedRecords.length})`
                  : `Invalid Records (${invalidRecords.length})`}
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                {detailModal === 'REJECTED' && (
                  <button
                    type="button"
                    onClick={handleDownloadRejected}
                    style={{ backgroundColor: '#ffffff', color: '#78350f', border: 'none', borderRadius: '6px', padding: '0.25rem 0.65rem', fontWeight: 800, fontSize: '0.76rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                  >
                    <Download size={14} /> Download Excel
                  </button>
                )}
                <button type="button" onClick={() => setDetailModal(null)} style={{ background: 'none', border: 'none', color: '#ffffff', fontWeight: 900, fontSize: '1.1rem', cursor: 'pointer' }}>
                  <X size={18} />
                </button>
              </div>
            </div>
            <div style={{ padding: '1rem', overflowY: 'auto', fontSize: '0.82rem' }}>
              {detailModal === 'REJECTED' && (
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#fef3c7', color: '#78350f' }}>
                      <th style={{ padding: '6px 8px', textAlign: 'left', borderBottom: '1px solid #fde68a' }}>Row</th>
                      <th style={{ padding: '6px 8px', textAlign: 'left', borderBottom: '1px solid #fde68a' }}>Register No</th>
                      <th style={{ padding: '6px 8px', textAlign: 'left', borderBottom: '1px solid #fde68a' }}>Register Name</th>
                      <th style={{ padding: '6px 8px', textAlign: 'center', borderBottom: '1px solid #fde68a' }}>Existing Box</th>
                      <th style={{ padding: '6px 8px', textAlign: 'center', borderBottom: '1px solid #fde68a' }}>Existing Rack</th>
                      <th style={{ padding: '6px 8px', textAlign: 'center', borderBottom: '1px solid #fde68a' }}>Existing Shelf</th>
                      <th style={{ padding: '6px 8px', textAlign: 'left', borderBottom: '1px solid #fde68a' }}>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rejectedRecords.map((d, i) => (
                      <tr key={i} style={{ borderBottom: '1px solid #e2e8f0' }}>
                        <td style={{ padding: '6px 8px', fontWeight: 700 }}>{d.excelRowNum}</td>
                        <td style={{ padding: '6px 8px', fontWeight: 900, color: '#1d4ed8' }}>{d.registerNumber}</td>
                        <td style={{ padding: '6px 8px', fontWeight: 700 }}>{d.registerName}</td>
                        <td style={{ padding: '6px 8px', textAlign: 'center', fontWeight: 800 }}>{d.existingBoxNo}</td>
                        <td style={{ padding: '6px 8px', textAlign: 'center', fontWeight: 800 }}>{d.existingRackNo}</td>
                        <td style={{ padding: '6px 8px', textAlign: 'center', fontWeight: 800 }}>{d.existingShelfNo}</td>
                        <td style={{ padding: '6px 8px', color: '#b45309', fontWeight: 700 }}>{d.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {detailModal === 'INVALID' && (
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#fef2f2', color: '#991b1b' }}>
                      <th style={{ padding: '6px 8px', textAlign: 'left', borderBottom: '1px solid #fecaca' }}>Excel Row</th>
                      <th style={{ padding: '6px 8px', textAlign: 'left', borderBottom: '1px solid #fecaca' }}>Register No</th>
                      <th style={{ padding: '6px 8px', textAlign: 'left', borderBottom: '1px solid #fecaca' }}>Reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invalidRecords.map((f, i) => (
                      <tr key={i} style={{ borderBottom: '1px solid #e2e8f0' }}>
                        <td style={{ padding: '6px 8px', fontWeight: 800 }}>Row {f.excelRowNum}</td>
                        <td style={{ padding: '6px 8px', fontWeight: 900, color: '#dc2626' }}>{f.registerNumber}</td>
                        <td style={{ padding: '6px 8px', color: '#475569' }}>{f.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

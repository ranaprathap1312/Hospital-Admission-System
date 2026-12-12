// Tender Management System – Quotation Date Settings, SQL Backup (pg_dump) & Append-Only Audit History Service
const API_BASE =
  (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_API_BASE_URL) ||
  '';

async function fetchTenderApi(path, options = {}) {
  // Try relative path first (hits Vercel serverless SQL endpoint /api/tenders-sql directly on same origin)
  try {
    const relResp = await fetch(path, options);
    const contentType = relResp.headers.get('content-type') || '';
    if (relResp.ok && (contentType.includes('application/json') || path.includes('pg-dump'))) {
      return relResp;
    }
  } catch {}
  // Fallback to configured API_BASE if different from empty string
  if (API_BASE) {
    return fetch(`${API_BASE}${path}`, options);
  }
  throw new Error(`Failed to fetch ${path}`);
}

export const QUOTATION_DATE_SETTINGS_STORAGE_KEY = 'ghvdm_quotation_date_settings_sql_v1';
export const QUOTATION_DATE_BACKUP_STORAGE_KEY = 'ghvdm_quotation_date_settings_backup_sql_v1';
export const TENDER_AUDIT_HISTORY_STORAGE_KEY = 'ghvdm_tender_audit_history_append_only_v1';
export const QUOTATION_COMPANY_LIST_SQL_STORAGE_KEY = 'ghvdm_quotation_company_list_sql_v1';
export const REJECTED_DELETED_REFERENCES_STORAGE_KEY = 'ghvdm_rejected_deleted_references_v1';

export const FINANCIAL_YEAR_OPTIONS = [
  '2025-2026',
  '2026-2027',
  '2027-2028',
  '2028-2029',
];

// Quotation Period List Box Options (Half-Yearly H1-H2 & Quarter-wise Q1-Q4 based on Financial Year April to March)
export const FINANCIAL_QUOTATION_PERIOD_OPTIONS = [
  // Half-Yearly Selection
  {
    code: 'H1',
    group: 'Half-Yearly Selection',
    value: 'H1 – April to September',
    shortLabel: 'H1 (Apr – Sep)',
    quarterBadge: 'Half-Year – 1 (H1: April to September)',
    quarterKey: 'H1',
    supplyPeriodTamil: (fy) => {
      const { fromDate, toDate } = computeFinancialYearPeriodDates(fy, 'H1');
      return `${fromDate.replace(/-/g, '.')} முதல் ${toDate.replace(/-/g, '.')} வரை`;
    },
  },
  {
    code: 'H2',
    group: 'Half-Yearly Selection',
    value: 'H2 – October to March',
    shortLabel: 'H2 (Oct – Mar)',
    quarterBadge: 'Half-Year – 2 (H2: October to March)',
    quarterKey: 'H2',
    supplyPeriodTamil: (fy) => {
      const { fromDate, toDate } = computeFinancialYearPeriodDates(fy, 'H2');
      return `${fromDate.replace(/-/g, '.')} முதல் ${toDate.replace(/-/g, '.')} வரை`;
    },
  },
  // Quarter-wise Selection
  {
    code: 'Q1',
    group: 'Quarter-wise Selection',
    value: 'Q1 – April to June',
    shortLabel: 'Q1 (Apr – Jun)',
    quarterBadge: 'Quarter – 1 (Q1: April to June)',
    quarterKey: 'Q1',
    supplyPeriodTamil: (fy) => {
      const { fromDate, toDate } = computeFinancialYearPeriodDates(fy, 'Q1');
      return `${fromDate.replace(/-/g, '.')} முதல் ${toDate.replace(/-/g, '.')} வரை`;
    },
  },
  {
    code: 'Q2',
    group: 'Quarter-wise Selection',
    value: 'Q2 – July to September',
    shortLabel: 'Q2 (Jul – Sep)',
    quarterBadge: 'Quarter – 2 (Q2: July to September)',
    quarterKey: 'Q2',
    supplyPeriodTamil: (fy) => {
      const { fromDate, toDate } = computeFinancialYearPeriodDates(fy, 'Q2');
      return `${fromDate.replace(/-/g, '.')} முதல் ${toDate.replace(/-/g, '.')} வரை`;
    },
  },
  {
    code: 'Q3',
    group: 'Quarter-wise Selection',
    value: 'Q3 – October to December',
    shortLabel: 'Q3 (Oct – Dec)',
    quarterBadge: 'Quarter – 3 (Q3: October to December)',
    quarterKey: 'Q3',
    supplyPeriodTamil: (fy) => {
      const { fromDate, toDate } = computeFinancialYearPeriodDates(fy, 'Q3');
      return `${fromDate.replace(/-/g, '.')} முதல் ${toDate.replace(/-/g, '.')} வரை`;
    },
  },
  {
    code: 'Q4',
    group: 'Quarter-wise Selection',
    value: 'Q4 – January to March',
    shortLabel: 'Q4 (Jan – Mar)',
    quarterBadge: 'Quarter – 4 (Q4: January to March)',
    quarterKey: 'Q4',
    supplyPeriodTamil: (fy) => {
      const { fromDate, toDate } = computeFinancialYearPeriodDates(fy, 'Q4');
      return `${fromDate.replace(/-/g, '.')} முதல் ${toDate.replace(/-/g, '.')} வரை`;
    },
  },
];

export function normalizeQuotationPeriodValue(rawVal) {
  if (!rawVal) return 'Q1 – April to June';
  const str = String(rawVal).trim();
  const exact = FINANCIAL_QUOTATION_PERIOD_OPTIONS.find(
    (o) => o.value === str || o.code.toLowerCase() === str.toLowerCase()
  );
  if (exact) return exact.value;
  const upper = str.toUpperCase();
  if (upper.startsWith('H1')) return 'H1 – April to September';
  if (upper.startsWith('H2')) return 'H2 – October to March';
  if (upper.includes('APR') && upper.includes('JUN')) return 'Q1 – April to June';
  if (upper.includes('JUL') && upper.includes('SEP')) return 'Q2 – July to September';
  if (upper.includes('OCT') && upper.includes('DEC')) return 'Q3 – October to December';
  if (upper.includes('JAN') && upper.includes('MAR')) return 'Q4 – January to March';
  if (upper.startsWith('Q1') || upper.includes('QUOTE 1')) return 'Q1 – April to June';
  if (upper.startsWith('Q2') || upper.includes('QUOTE 2')) return 'Q2 – April to June'.replace('Q2 – April to June', 'Q2 – July to September');
  if (upper.startsWith('Q3') || upper.includes('QUOTE 3')) return 'Q3 – October to December';
  if (upper.startsWith('Q4') || upper.includes('QUOTE 4')) return 'Q4 – January to March';
  return 'Q1 – April to June';
}

export function extractPeriodCode(periodValue) {
  const norm = normalizeQuotationPeriodValue(periodValue);
  const found = FINANCIAL_QUOTATION_PERIOD_OPTIONS.find((o) => o.value === norm);
  return found ? found.code : 'Q1';
}

export function deriveFinancialYearFromRefOrDate(referenceNo, dateStr) {
  // Check if dateStr (DD-MM-YYYY) has month & year
  if (dateStr) {
    const clean = String(dateStr).trim().replace(/[/.]/g, '-');
    const parts = clean.split('-');
    if (parts.length === 3) {
      const mm = Number(parts[1]);
      const yyyy = Number(parts[2].length === 4 ? parts[2] : parts[0]);
      if (!isNaN(yyyy) && yyyy >= 2020 && yyyy <= 2035) {
        if (!isNaN(mm) && mm >= 1 && mm <= 3) {
          return `${yyyy - 1}-${yyyy}`;
        }
        return `${yyyy}-${yyyy + 1}`;
      }
    }
  }
  const refMatch = String(referenceNo || '').match(/(20\d{2})/);
  if (refMatch) {
    const yr = Number(refMatch[1]);
    return `${yr}-${yr + 1}`;
  }
  return '2026-2027';
}

export function computeFinancialYearPeriodDates(financialYear, periodValue) {
  const fyStr = String(financialYear || '2026-2027').trim();
  const match = fyStr.match(/(\d{4})/);
  const startYr = match ? Number(match[1]) : 2026;
  const endYr = startYr + 1;
  const code = extractPeriodCode(periodValue);

  switch (code) {
    case 'H1':
      return { fromDate: `01-04-${startYr}`, toDate: `30-09-${startYr}`, code: 'H1' };
    case 'H2':
      return { fromDate: `01-10-${startYr}`, toDate: `31-03-${endYr}`, code: 'H2' };
    case 'Q1':
      return { fromDate: `01-04-${startYr}`, toDate: `30-06-${startYr}`, code: 'Q1' };
    case 'Q2':
      return { fromDate: `01-07-${startYr}`, toDate: `30-09-${startYr}`, code: 'Q2' };
    case 'Q3':
      return { fromDate: `01-10-${startYr}`, toDate: `31-12-${startYr}`, code: 'Q3' };
    case 'Q4':
    default:
      return { fromDate: `01-01-${endYr}`, toDate: `31-03-${endYr}`, code: 'Q4' };
  }
}

export function formatNowDdMmYyyyTime() {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  const sec = String(d.getSeconds()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${min}:${sec}`;
}

export function normalizeDdMmYyyy(rawDate) {
  if (!rawDate) return '';
  const str = String(rawDate).trim().replace(/[/.]/g, '-');
  const parts = str.split('-');
  if (parts.length === 3) {
    if (parts[0].length === 4) {
      return `${parts[2].padStart(2, '0')}-${parts[1].padStart(2, '0')}-${parts[0]}`;
    }
    return `${parts[0].padStart(2, '0')}-${parts[1].padStart(2, '0')}-${parts[2]}`;
  }
  return str;
}

// ─────────────────────────────────────────────────────────────────────────────
// QUOTATION DATE SETTINGS & SQL BACKUP FUNCTIONS
// ─────────────────────────────────────────────────────────────────────────────

export function loadLocalQuotationDateSettings() {
  try {
    const raw = localStorage.getItem(QUOTATION_DATE_SETTINGS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter((r) => r && !isReferenceRejectedOrDeleted(r.referenceNo));
      }
    }
  } catch {}
  return [];
}

export function saveLocalQuotationDateSettings(list) {
  try {
    localStorage.setItem(QUOTATION_DATE_SETTINGS_STORAGE_KEY, JSON.stringify(list));
  } catch {}
}

export function loadLocalQuotationDateBackups() {
  try {
    const raw = localStorage.getItem(QUOTATION_DATE_BACKUP_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return [];
}

export function appendLocalQuotationDateBackup(existingRecord, backupUser, backupAction) {
  if (!existingRecord) return null;
  const backups = loadLocalQuotationDateBackups();
  const nextBackupId = backups.reduce((maxId, b) => Math.max(maxId, Number(b.backupId || 0)), 0) + 1;
  const snap = {
    backupId: nextBackupId,
    originalRecordId: existingRecord.id || nextBackupId,
    backupDateTime: formatNowDdMmYyyyTime(),
    backupUser: backupUser || 'Authorised Officer',
    backupAction: backupAction || 'BEFORE_UPDATE',
    ...existingRecord,
  };
  const nextList = [snap, ...backups];
  try {
    localStorage.setItem(QUOTATION_DATE_BACKUP_STORAGE_KEY, JSON.stringify(nextList));
  } catch {}
  return snap;
}

export async function fetchQuotationDateSettingsFromSql() {
  try {
    const resp = await fetchTenderApi(`/api/tenders/quotation-date-settings`, {
      headers: { Accept: 'application/json' },
    });
    if (resp.ok) {
      const serverRows = await resp.json();
      if (Array.isArray(serverRows)) {
        const localRows = loadLocalQuotationDateSettings();
        const byKey = new Map();
        localRows.forEach((r) => {
          if (r && r.referenceNo) {
            byKey.set(`${r.referenceNo}__${r.financialYear || '2026-2027'}`, r);
          }
        });
        serverRows.forEach((r) => {
          if (r && r.referenceNo && !isReferenceRejectedOrDeleted(r.referenceNo)) {
            byKey.set(`${r.referenceNo}__${r.financialYear || '2026-2027'}`, r);
          }
        });
        const merged = Array.from(byKey.values());
        saveLocalQuotationDateSettings(merged);
        return merged;
      }
    }
  } catch {}
  return loadLocalQuotationDateSettings();
}

export async function saveQuotationDateSettingToSql(payload) {
  const referenceNo = String(payload.referenceNo || payload.uniqueNo || payload.permanentNo || payload.primaryNo || '').trim();
  const uniqueNo = String(payload.uniqueNo || referenceNo).trim();
  const permanentNo = String(payload.permanentNo || referenceNo).trim();
  const primaryNo = String(payload.primaryNo || referenceNo).trim();
  const financialYear = String(payload.financialYear || '2026-2027').trim();
  const quotationPeriod = normalizeQuotationPeriodValue(payload.quotationPeriod);
  const autoDates = computeFinancialYearPeriodDates(financialYear, quotationPeriod);
  const periodFromDate = normalizeDdMmYyyy(payload.periodFromDate) || autoDates.fromDate;
  const periodToDate = normalizeDdMmYyyy(payload.periodToDate) || autoDates.toDate;
  const quotationCallDate = normalizeDdMmYyyy(payload.quotationCallDate || payload.quotationDate);
  const lastDateForReceipt = normalizeDdMmYyyy(payload.lastDateForReceipt);
  const comparativeStatementDate = normalizeDdMmYyyy(payload.comparativeStatementDate || payload.comparativeDate);
  const tenderOpenDate = normalizeDdMmYyyy(payload.tenderOpenDate || comparativeStatementDate);
  const quotationPeriodDisplay = formatDynamicQuotationPeriodDisplay({
    quotationPeriod,
    financialYear,
    periodFromDate,
    periodToDate,
    explicitDisplay: payload.quotationPeriodDisplay,
  });

  const currentList = loadLocalQuotationDateSettings();
  const existingIdx = currentList.findIndex(
    (r) => String(r.referenceNo || r.uniqueNo || r.permanentNo || r.primaryNo || '').trim().toLowerCase() === referenceNo.toLowerCase()
  );

  let prevSnapshotStr = '';
  if (existingIdx >= 0) {
    const existing = currentList[existingIdx];
    prevSnapshotStr = JSON.stringify(existing);
    appendLocalQuotationDateBackup(existing, payload.savedBy || 'Tender Assistant', 'BEFORE_UPDATE');
  }

  const nextId =
    existingIdx >= 0
      ? currentList[existingIdx].id
      : currentList.reduce((m, r) => Math.max(m, Number(r.id || 0)), 0) + 1;

  const newRecord = {
    id: nextId,
    referenceNo,
    uniqueNo,
    permanentNo,
    primaryNo,
    wardId: payload.wardId || 'M1',
    wardName: payload.wardName || 'Female Ward - 1',
    financialYear,
    quotationPeriod,
    quotationPeriodCode: autoDates.code,
    periodFromDate,
    periodToDate,
    quotationPeriodFrom: periodFromDate,
    quotationPeriodTo: periodToDate,
    quotationPeriodDisplay,
    quotationCallDate,
    lastDateForReceipt,
    quotationLastDate: lastDateForReceipt,
    comparativeStatementDate,
    tenderOpenDate,
    saveStatus: payload.saveStatus || 'Saved',
    lockStatus: Boolean(payload.lockStatus),
    hiddenStatus: Boolean(payload.hiddenStatus),
    savedBy: payload.savedBy || 'Tender Assistant',
    savedDateTime: formatNowDdMmYyyyTime(),
    remarks: payload.remarks || `Period ${quotationPeriodDisplay} (${financialYear}) Saved & Locked`,
  };

  const nextList = [...currentList];
  if (existingIdx >= 0) {
    nextList[existingIdx] = newRecord;
  } else {
    nextList.unshift(newRecord);
  }
  saveLocalQuotationDateSettings(nextList);

  // Record in Append-Only Audit History
  recordTenderAuditEvent({
    referenceNo,
    userName: newRecord.savedBy,
    userRole: payload.userRole || 'Tender Assistant',
    action: payload.lockStatus ? 'Saved & Locked (To Be Red Round – Top Section)' : existingIdx >= 0 ? 'Saved' : 'Created',
    actionType: payload.lockStatus ? 'Saved & Locked (To Be Red Round – Top Section)' : existingIdx >= 0 ? 'Saved' : 'Created',
    previousData: prevSnapshotStr || 'New Quotation Date Setting',
    updatedData: `Ref/Unique/Permanent/Primary No.: ${referenceNo} | Ward: ${newRecord.wardName} | Period: ${quotationPeriod} (${periodFromDate} to ${periodToDate}) | Call: ${quotationCallDate} | Last Date: ${lastDateForReceipt} | CS Date: ${comparativeStatementDate} | Open Date: ${tenderOpenDate}`,
    status: payload.lockStatus ? 'Saved & Locked' : 'Saved',
    remarks: newRecord.remarks,
  });

  try {
    const resp = await fetchTenderApi(`/api/tenders/quotation-date-settings/save`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...newRecord,
        authorisedOverride: Boolean(payload.authorisedOverride),
      }),
    });
    if (resp.ok) {
      const serverSaved = await resp.json();
      if (serverSaved && serverSaved.referenceNo) {
        const updatedList = loadLocalQuotationDateSettings().map((r) =>
          String(r.referenceNo).trim().toLowerCase() === referenceNo.toLowerCase() ? { ...newRecord, ...serverSaved } : r
        );
        saveLocalQuotationDateSettings(updatedList);
        return { ...newRecord, ...serverSaved };
      }
    }
  } catch {}

  return newRecord;
}

export async function updateQuotationDateLockInSql({ referenceNo, financialYear, lockStatus, savedBy, userRole, remarks }) {
  const list = loadLocalQuotationDateSettings();
  const idx = list.findIndex(
    (r) =>
      String(r.referenceNo).trim() === String(referenceNo).trim() &&
      (!financialYear || String(r.financialYear).trim() === String(financialYear).trim())
  );
  let prevStr = '';
  if (idx >= 0) {
    prevStr = `Lock Status: ${list[idx].lockStatus ? 'Locked' : 'Unlocked'}`;
    appendLocalQuotationDateBackup(list[idx], savedBy, lockStatus ? 'BEFORE_LOCK' : 'BEFORE_UNLOCK');
    list[idx] = {
      ...list[idx],
      lockStatus: Boolean(lockStatus),
      savedBy: savedBy || 'Authorised Officer',
      savedDateTime: formatNowDdMmYyyyTime(),
      remarks: remarks || (lockStatus ? 'Locked Quotation Date Fields & Period' : 'Authorised Unlock'),
    };
    saveLocalQuotationDateSettings(list);
  }

  recordTenderAuditEvent({
    referenceNo,
    userName: savedBy || 'Authorised Officer',
    userRole: userRole || 'Tender Assistant',
    action: lockStatus ? 'Locked' : 'Unlocked',
    previousData: prevStr || `Lock Status: ${!lockStatus ? 'Locked' : 'Unlocked'}`,
    updatedData: `Lock Status: ${lockStatus ? 'Locked' : 'Unlocked'}`,
    remarks: remarks || (lockStatus ? 'Locked Quotation Date Fields & Quotation Period' : 'Authorised Unlock of Quotation Dates'),
  });

  try {
    await fetchTenderApi(`/api/tenders/quotation-date-settings/lock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ referenceNo, lockStatus, savedBy, userRole, remarks }),
    });
  } catch {}

  return idx >= 0 ? list[idx] : null;
}

export async function updateQuotationDateHiddenInSql({ referenceNo, financialYear, hiddenStatus, savedBy, userRole, remarks }) {
  const list = loadLocalQuotationDateSettings();
  const idx = list.findIndex(
    (r) =>
      String(r.referenceNo).trim() === String(referenceNo).trim() &&
      (!financialYear || String(r.financialYear).trim() === String(financialYear).trim())
  );
  let prevStr = '';
  if (idx >= 0) {
    prevStr = `Hidden Status: ${list[idx].hiddenStatus ? 'Hidden' : 'Visible'}`;
    appendLocalQuotationDateBackup(list[idx], savedBy, hiddenStatus ? 'BEFORE_HIDE' : 'BEFORE_RESTORE');
    list[idx] = {
      ...list[idx],
      hiddenStatus: Boolean(hiddenStatus),
      savedBy: savedBy || 'Authorised Officer',
      savedDateTime: formatNowDdMmYyyyTime(),
      remarks: remarks || (hiddenStatus ? 'Date Section Hidden in UI (Saved in SQL)' : 'Hidden Date Section Restored by Authorised User'),
    };
    saveLocalQuotationDateSettings(list);
  }

  recordTenderAuditEvent({
    referenceNo,
    userName: savedBy || 'Authorised Officer',
    userRole: userRole || 'Tender Assistant',
    action: hiddenStatus ? 'Hidden' : 'Restored',
    previousData: prevStr || `Hidden Status: ${!hiddenStatus ? 'Hidden' : 'Visible'}`,
    updatedData: `Hidden Status: ${hiddenStatus ? 'Hidden (Data Preserved in SQL)' : 'Visible (Restored)'}`,
    remarks: remarks || (hiddenStatus ? 'Quotation Date fields hidden from UI' : 'Quotation Date fields restored by Authorised User'),
  });

  try {
    await fetchTenderApi(`/api/tenders/quotation-date-settings/hide`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ referenceNo, hiddenStatus, savedBy, userRole, remarks }),
    });
  } catch {}

  return idx >= 0 ? list[idx] : null;
}

export async function restoreQuotationDateSettingFromBackupId(backupRecord, restoredBy = 'Authorised Administrator') {
  if (!backupRecord) return null;
  const list = loadLocalQuotationDateSettings();
  const idx = list.findIndex(
    (r) =>
      String(r.referenceNo).trim() === String(backupRecord.referenceNo).trim() &&
      String(r.financialYear || '2026-2027').trim() === String(backupRecord.financialYear || '2026-2027').trim()
  );
  if (idx >= 0) {
    appendLocalQuotationDateBackup(list[idx], restoredBy, `BEFORE_RESTORE_FROM_BACKUP_${backupRecord.backupId}`);
  }
  const restoredItem = {
    ...backupRecord,
    saveStatus: 'Restored',
    savedBy: restoredBy,
    savedDateTime: formatNowDdMmYyyyTime(),
    remarks: `Restored from SQL Backup #${backupRecord.backupId}`,
  };
  delete restoredItem.backupId;
  delete restoredItem.originalRecordId;
  delete restoredItem.backupDateTime;
  delete restoredItem.backupUser;
  delete restoredItem.backupAction;

  if (idx >= 0) {
    list[idx] = restoredItem;
  } else {
    list.unshift(restoredItem);
  }
  saveLocalQuotationDateSettings(list);

  recordTenderAuditEvent({
    referenceNo: restoredItem.referenceNo,
    userName: restoredBy,
    userRole: 'JAO / Hospital Superintendent',
    action: 'Unlocked',
    previousData: `Backup ID #${backupRecord.backupId}`,
    updatedData: `Restored Period: ${restoredItem.quotationPeriod} | Call: ${restoredItem.quotationCallDate}`,
    remarks: restoredItem.remarks,
  });

  if (backupRecord.backupId) {
    try {
      await fetchTenderApi(`/api/tenders/quotation-date-settings/restore/${backupRecord.backupId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ restoredBy }),
      });
    } catch {}
  }
  return restoredItem;
}

export async function downloadPostgreSqlPgDumpBackup(userName = 'Authorised Administrator') {
  try {
    const resp = await fetchTenderApi(`/api/tenders/quotation-date-settings/pg-dump`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userName, userRole: 'Administrator' }),
    });
    if (resp.ok) {
      const text = await resp.text();
      if (text && text.includes('CREATE TABLE')) {
        triggerSqlFileDownload(text);
        return true;
      }
    }
  } catch {}

  // Fallback client-side PostgreSQL pg_dump compatible SQL script generator
  const settings = loadLocalQuotationDateSettings();
  const backups = loadLocalQuotationDateBackups();
  const audits = loadTenderAuditHistory();
  const esc = (v) => {
    if (v === null || v === undefined) return 'NULL';
    if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
    if (typeof v === 'number') return String(v);
    return `'${String(v).replace(/'/g, "''")}'`;
  };
  const toIsoDate = (ddmmyyyy) => {
    const norm = normalizeDdMmYyyy(ddmmyyyy);
    const p = norm.split('-');
    return p.length === 3 ? `'${p[2]}-${p[1]}-${p[0]}'` : 'NULL';
  };

  let sql = `-- ============================================================================\n`;
  sql += `-- PostgreSQL database dump (pg_dump format)\n`;
  sql += `-- Government Hospital, Virudhachalam – Tender Management System\n`;
  sql += `-- Generated At: ${new Date().toISOString()} by ${userName}\n`;
  sql += `-- ============================================================================\n\n`;
  sql += `CREATE TABLE IF NOT EXISTS quotation_date_settings (\n`;
  sql += `    id BIGSERIAL PRIMARY KEY,\n    reference_no VARCHAR(255) NOT NULL,\n    ward_id VARCHAR(100),\n    ward_name VARCHAR(255),\n`;
  sql += `    financial_year VARCHAR(50) NOT NULL,\n    quotation_period VARCHAR(100) NOT NULL,\n    period_from_date DATE,\n    period_to_date DATE,\n`;
  sql += `    quotation_call_date DATE,\n    last_date_for_receipt DATE,\n    comparative_statement_date DATE,\n    tender_open_date DATE,\n`;
  sql += `    save_status VARCHAR(50),\n    lock_status BOOLEAN DEFAULT FALSE,\n    hidden_status BOOLEAN DEFAULT FALSE,\n`;
  sql += `    saved_by VARCHAR(255),\n    saved_date_time TIMESTAMP WITH TIME ZONE,\n    remarks TEXT\n);\n\n`;

  settings.forEach((s, idx) => {
    sql += `INSERT INTO quotation_date_settings (id, reference_no, ward_id, ward_name, financial_year, quotation_period, period_from_date, period_to_date, quotation_call_date, last_date_for_receipt, comparative_statement_date, tender_open_date, save_status, lock_status, hidden_status, saved_by, saved_date_time, remarks) VALUES (${Number(s.id || idx + 1)}, ${esc(s.referenceNo)}, ${esc(s.wardId)}, ${esc(s.wardName)}, ${esc(s.financialYear)}, ${esc(s.quotationPeriod)}, ${toIsoDate(s.periodFromDate)}, ${toIsoDate(s.periodToDate)}, ${toIsoDate(s.quotationCallDate)}, ${toIsoDate(s.lastDateForReceipt)}, ${toIsoDate(s.comparativeStatementDate)}, ${toIsoDate(s.tenderOpenDate)}, ${esc(s.saveStatus)}, ${esc(Boolean(s.lockStatus))}, ${esc(Boolean(s.hiddenStatus))}, ${esc(s.savedBy)}, CURRENT_TIMESTAMP, ${esc(s.remarks)});\n`;
  });

  sql += `\nCREATE TABLE IF NOT EXISTS quotation_date_settings_backup (\n`;
  sql += `    backup_id BIGSERIAL PRIMARY KEY,\n    original_record_id BIGINT,\n    backup_date_time TIMESTAMP WITH TIME ZONE,\n    backup_user VARCHAR(255),\n    backup_action VARCHAR(100),\n    reference_no VARCHAR(255),\n    ward_name VARCHAR(255),\n    financial_year VARCHAR(50),\n    quotation_period VARCHAR(100),\n    period_from_date DATE,\n    period_to_date DATE,\n    quotation_call_date DATE,\n    last_date_for_receipt DATE,\n    comparative_statement_date DATE,\n    tender_open_date DATE,\n    save_status VARCHAR(50),\n    lock_status BOOLEAN,\n    hidden_status BOOLEAN,\n    saved_by VARCHAR(255),\n    remarks TEXT\n);\n\n`;

  backups.forEach((b, idx) => {
    sql += `INSERT INTO quotation_date_settings_backup (backup_id, original_record_id, backup_date_time, backup_user, backup_action, reference_no, ward_name, financial_year, quotation_period, period_from_date, period_to_date, quotation_call_date, last_date_for_receipt, comparative_statement_date, tender_open_date, save_status, lock_status, hidden_status, saved_by, remarks) VALUES (${Number(b.backupId || idx + 1)}, ${Number(b.originalRecordId || 1)}, CURRENT_TIMESTAMP, ${esc(b.backupUser)}, ${esc(b.backupAction)}, ${esc(b.referenceNo)}, ${esc(b.wardName)}, ${esc(b.financialYear)}, ${esc(b.quotationPeriod)}, ${toIsoDate(b.periodFromDate)}, ${toIsoDate(b.periodToDate)}, ${toIsoDate(b.quotationCallDate)}, ${toIsoDate(b.lastDateForReceipt)}, ${toIsoDate(b.comparativeStatementDate)}, ${toIsoDate(b.tenderOpenDate)}, ${esc(b.saveStatus)}, ${esc(Boolean(b.lockStatus))}, ${esc(Boolean(b.hiddenStatus))}, ${esc(b.savedBy)}, ${esc(b.remarks)});\n`;
  });

  sql += `\nCREATE TABLE IF NOT EXISTS tender_audit_history (\n`;
  sql += `    audit_id BIGSERIAL PRIMARY KEY,\n    reference_no VARCHAR(255) NOT NULL,\n    user_name VARCHAR(255) NOT NULL,\n    user_role VARCHAR(255) NOT NULL,\n    action VARCHAR(255) NOT NULL,\n    previous_data TEXT,\n    updated_data TEXT,\n    date_time TIMESTAMP WITH TIME ZONE NOT NULL,\n    remarks TEXT,\n    ip_address VARCHAR(100)\n);\n\n`;

  audits.forEach((a, idx) => {
    sql += `INSERT INTO tender_audit_history (audit_id, reference_no, user_name, user_role, action, previous_data, updated_data, date_time, remarks, ip_address) VALUES (${Number(a.auditId || idx + 1)}, ${esc(a.referenceNo)}, ${esc(a.userName)}, ${esc(a.userRole)}, ${esc(a.action)}, ${esc(a.previousData)}, ${esc(a.updatedData)}, CURRENT_TIMESTAMP, ${esc(a.remarks)}, ${esc(a.ipAddress)});\n`;
  });

  triggerSqlFileDownload(sql);
  return true;
}

function triggerSqlFileDownload(sqlContent) {
  const blob = new Blob([sqlContent], { type: 'application/sql;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const d = new Date();
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}_${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
  a.href = url;
  a.download = `ghvdm_quotation_date_settings_pg_dump_${stamp}.sql`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ─────────────────────────────────────────────────────────────────────────────
// APPEND-ONLY AUDIT HISTORY SERVICE (tender_audit_history)
// ─────────────────────────────────────────────────────────────────────────────

let cachedClientIp = '103.168.44.12';
if (typeof window !== 'undefined') {
  try {
    const savedIp = sessionStorage.getItem('ghvdm_client_ip');
    if (savedIp) cachedClientIp = savedIp;
  } catch {}
}

export function loadTenderAuditHistory() {
  try {
    const raw = localStorage.getItem(TENDER_AUDIT_HISTORY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return [];
}

export function deriveAuditStatusLabel(action, explicitStatus) {
  if (explicitStatus && String(explicitStatus).trim()) {
    return String(explicitStatus).trim();
  }
  const a = String(action || '').toLowerCase();
  if (a.includes('forward')) return 'Forwarded to Chief Pharmacist';
  if (a.includes('approv')) return 'Approved';
  if (a.includes('reject') || a.includes('delet')) return 'Rejected';
  if (a.includes('return')) return 'Returned';
  if (a.includes('lock')) return 'Saved & Locked';
  if (a.includes('draft')) return 'Draft Saved';
  if (a.includes('upload')) return 'File Uploaded';
  if (a.includes('view')) return 'Viewed';
  if (a.includes('new') || a.includes('creat')) return 'Created';
  if (a.includes('updat') || a.includes('modif') || a.includes('add') || a.includes('remov')) return 'Updated';
  if (a.includes('save')) return 'Saved';
  return 'Recorded';
}

/**
 * Append-Only Audit Logger.
 * Never edits or deletes existing entries.
 */
export function recordTenderAuditEvent({
  referenceNo = 'N/A',
  userName = 'Authorised User',
  userRole = 'Ward Medical Officer',
  action = 'Save / Update',
  actionType = '',
  previousData = '—',
  updatedData = '—',
  status = '',
  remarks = '',
  ipAddress = '',
}) {
  const existing = loadTenderAuditHistory();
  const nextAuditId = existing.reduce((maxId, e) => Math.max(maxId, Number(e.auditId || 0)), 1000) + 1;
  const nowStr = formatNowDdMmYyyyTime();
  const resolvedAction = String(actionType || action || 'Save / Update').trim();
  const resolvedStatus = deriveAuditStatusLabel(resolvedAction, status);
  const entry = Object.freeze({
    auditId: nextAuditId,
    referenceNo: String(referenceNo || 'N/A').split(/\s+Dated:/i)[0].trim() || 'N/A',
    userName: String(userName || 'Authorised User').trim(),
    userRole: String(userRole || 'Ward Medical Officer').trim(),
    action: resolvedAction,
    actionType: resolvedAction,
    previousData: typeof previousData === 'object' ? JSON.stringify(previousData) : String(previousData || '—'),
    updatedData: typeof updatedData === 'object' ? JSON.stringify(updatedData) : String(updatedData || '—'),
    dateTime: nowStr,
    dateTimeIso: new Date().toISOString(),
    status: resolvedStatus,
    remarks: String(remarks || '—').trim(),
    ipAddress: ipAddress || cachedClientIp || '103.168.44.12',
    syncedToSql: false,
  });

  const nextList = [entry, ...existing];
  try {
    localStorage.setItem(TENDER_AUDIT_HISTORY_STORAGE_KEY, JSON.stringify(nextList));
    window.dispatchEvent(new CustomEvent('ghvdm-tender-audit-updated', { detail: entry }));
  } catch {}

  // Persist asynchronously to SQL backend table `tender_audit_history`
  try {
    fetchTenderApi(`/api/tenders/audit-history`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(entry),
    })
      .then((res) => (res && res.ok ? res.json() : null))
      .then((savedRow) => {
        if (!savedRow) return;
        try {
          const current = loadTenderAuditHistory();
          const updated = current.map((item) =>
            item.auditId === entry.auditId && item.dateTimeIso === entry.dateTimeIso
              ? {
                  ...item,
                  dbAuditId: savedRow.auditId,
                  status: savedRow.status || item.status,
                  syncedToSql: true,
                }
              : item
          );
          localStorage.setItem(TENDER_AUDIT_HISTORY_STORAGE_KEY, JSON.stringify(updated));
          window.dispatchEvent(new CustomEvent('ghvdm-tender-audit-updated', { detail: savedRow }));
        } catch {}
      })
      .catch(() => {});
  } catch {}

  return entry;
}

export async function syncAuditHistoryWithServer() {
  try {
    const localList = loadTenderAuditHistory();
    // Push any unsynced local entries to SQL first
    const unsynced = localList.filter((item) => item && item.syncedToSql === false);
    for (const item of unsynced.slice(0, 25)) {
      try {
        const postResp = await fetchTenderApi(`/api/tenders/audit-history`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(item),
        });
        if (postResp.ok) {
          item.syncedToSql = true;
        }
      } catch {}
    }

    const resp = await fetchTenderApi(`/api/tenders/audit-history`, {
      headers: { Accept: 'application/json' },
    });
    if (resp.ok) {
      const serverList = await resp.json();
      if (Array.isArray(serverList)) {
        const map = new Map();
        serverList.forEach((item) => {
          const normDt = String(item.dateTime || '').replace(/-/g, '/');
          const key = `${item.referenceNo}__${item.action}__${normDt.slice(0, 16)}__${String(item.updatedData || '').slice(0, 40)}`;
          map.set(key, {
            ...item,
            actionType: item.actionType || item.action,
            dateTime: normDt || item.dateTime,
            status: item.status || deriveAuditStatusLabel(item.action, ''),
            syncedToSql: true,
          });
        });
        localList.forEach((item) => {
          const normDt = String(item.dateTime || '').replace(/-/g, '/');
          const key = `${item.referenceNo}__${item.action}__${normDt.slice(0, 16)}__${String(item.updatedData || '').slice(0, 40)}`;
          if (!map.has(key)) {
            map.set(key, {
              ...item,
              actionType: item.actionType || item.action,
              dateTime: normDt || item.dateTime,
              status: item.status || deriveAuditStatusLabel(item.action, ''),
            });
          }
        });
        const merged = Array.from(map.values()).sort((a, b) => {
          const tA = a.dateTimeIso ? new Date(a.dateTimeIso).getTime() : 0;
          const tB = b.dateTimeIso ? new Date(b.dateTimeIso).getTime() : 0;
          if (tB !== tA) return tB - tA;
          return Number(b.auditId || 0) - Number(a.auditId || 0);
        });
        localStorage.setItem(TENDER_AUDIT_HISTORY_STORAGE_KEY, JSON.stringify(merged));
        window.dispatchEvent(new CustomEvent('ghvdm-tender-audit-updated'));
        return merged;
      }
    }
  } catch {}
  return loadTenderAuditHistory();
}

export async function syncWmoRequisitionToSql(payload) {
  try {
    const resp = await fetchTenderApi(`/api/tenders/workflow/wmo-requisition`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (resp.ok) {
      return await resp.json();
    }
  } catch {}
  return null;
}

export async function fetchWmoRequisitionsFromSql(referenceNo = '') {
  try {
    const qs = referenceNo ? `?referenceNo=${encodeURIComponent(referenceNo)}` : '';
    const resp = await fetchTenderApi(`/api/tenders/workflow/wmo-requisition${qs}`, {
      headers: { Accept: 'application/json' },
    });
    if (resp.ok) {
      const data = await resp.json();
      if (Array.isArray(data)) return data;
    }
  } catch {}
  return [];
}

export async function fetchEtenderRequirementsFromSql(role = 'ALL') {
  try {
    const qs = role ? `?role=${encodeURIComponent(role)}` : '';
    const resp = await fetchTenderApi(`/api/tenders/etender/requirements${qs}`, {
      headers: { Accept: 'application/json' },
    });
    if (resp.ok) {
      const data = await resp.json();
      if (Array.isArray(data)) return data;
    }
  } catch {}
  return [];
}

export async function syncEtenderRequirementToSql(payload) {
  try {
    const resp = await fetchTenderApi(`/api/tenders/etender/requirements`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (resp.ok) {
      return await resp.json();
    }
  } catch {}
  return null;
}

export async function transitionEtenderWorkflowInSql(requirementId, payload) {
  try {
    const resp = await fetchTenderApi(
      `/api/tenders/etender/requirements/${encodeURIComponent(requirementId)}/workflow-transition`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    );
    if (resp.ok) {
      return await resp.json();
    }
  } catch {}
  return null;
}

export async function syncCpVerificationToSql(payload) {
  try {
    const resp = await fetchTenderApi(`/api/tenders/workflow/cp-verification`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (resp.ok) {
      return await resp.json();
    }
  } catch {}
  return null;
}

export async function syncTaFileToSql(payload) {
  try {
    const resp = await fetchTenderApi(`/api/tenders/workflow/ta-file`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || data?.success === false) {
      return { success: false, error: data?.error || `HTTP ${resp.status}` };
    }
    return { success: true, ...data };
  } catch (err) {
    return { success: false, error: err?.message || 'Network error' };
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// QUOTATION COMPANY LIST SQL STORAGE (Company ID, Name, Full Address, Email ID linked with Reference No.)
// ─────────────────────────────────────────────────────────────────────────────

export function loadLocalQuotationCompanySqlMap() {
  try {
    const raw = localStorage.getItem(QUOTATION_COMPANY_LIST_SQL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {}
  return {};
}

export function saveLocalQuotationCompanySqlMap(mapObj) {
  try {
    localStorage.setItem(QUOTATION_COMPANY_LIST_SQL_STORAGE_KEY, JSON.stringify(mapObj));
  } catch {}
}

export function getSavedQuotationCompaniesForRef(referenceNo) {
  const cleanRef = String(referenceNo || '').split(/\s+Dated:/i)[0].trim();
  if (!cleanRef) return [];
  const map = loadLocalQuotationCompanySqlMap();
  return Array.isArray(map[cleanRef]) ? map[cleanRef] : [];
}

const FULL_MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function parseDatePartsForPeriod(dateStr) {
  const raw = String(dateStr || '').trim();
  if (!raw) return null;
  const dmy = raw.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (dmy) {
    const day = parseInt(dmy[1], 10);
    const month = parseInt(dmy[2], 10);
    const year = parseInt(dmy[3], 10);
    if (month >= 1 && month <= 12 && year >= 1990 && year <= 2100) return { day, month, year };
  }
  const ymd = raw.match(/^(\d{4})[./-](\d{1,2})[./-](\d{1,2})/);
  if (ymd) {
    const year = parseInt(ymd[1], 10);
    const month = parseInt(ymd[2], 10);
    const day = parseInt(ymd[3], 10);
    if (month >= 1 && month <= 12 && year >= 1990 && year <= 2100) return { day, month, year };
  }
  return null;
}

export function formatDynamicQuotationPeriodDisplay({
  quotationPeriod = '',
  financialYear = '2026-2027',
  periodFromDate = '',
  periodToDate = '',
  explicitDisplay = '',
} = {}) {
  const pad2 = (n) => String(n).padStart(2, '0');
  // 1. Explicit valid periodFromDate and periodToDate from PostgreSQL database / form take highest priority (DD/MM/YYYY to DD/MM/YYYY)
  const fromParts = parseDatePartsForPeriod(periodFromDate);
  const toParts = parseDatePartsForPeriod(periodToDate);
  if (fromParts && toParts) {
    return `${pad2(fromParts.day)}/${pad2(fromParts.month)}/${fromParts.year} to ${pad2(toParts.day)}/${pad2(toParts.month)}/${toParts.year}`;
  }

  // 2. Fallback to explicitDisplay if already formatted as "DD/MM/YYYY to DD/MM/YYYY"
  const explicit = String(explicitDisplay || '').trim();
  const explicitMatch = explicit.match(/(\d{2}[/-]\d{2}[/-]\d{4})\s*to\s*(\d{2}[/-]\d{2}[/-]\d{4})/i);
  if (explicitMatch) {
    return `${explicitMatch[1].replace(/-/g, '/')} to ${explicitMatch[2].replace(/-/g, '/')}`;
  }
  const fyMatch = String(financialYear || '2026-2027').match(/(\d{4})\D+(\d{4})/);
  const startYr = fyMatch ? parseInt(fyMatch[1], 10) : 2026;
  const endYr = fyMatch ? parseInt(fyMatch[2], 10) : startYr + 1;
  const qp = String(quotationPeriod || '');
  if (/October\s*to\s*March/i.test(qp) || /\bH2\b/i.test(qp)) {
    return `01/10/${startYr} to 31/03/${endYr}`;
  }
  if (/April\s*to\s*September/i.test(qp) || /\bH1\b/i.test(qp)) {
    return `01/04/${startYr} to 30/09/${startYr}`;
  }
  if (/April\s*to\s*June/i.test(qp) || /\bQ1\b/i.test(qp)) {
    return `01/04/${startYr} to 30/06/${startYr}`;
  }
  if (/July\s*to\s*September/i.test(qp) || /\bQ2\b/i.test(qp)) {
    return `01/07/${startYr} to 30/09/${startYr}`;
  }
  if (/October\s*to\s*December/i.test(qp) || /\bQ3\b/i.test(qp)) {
    return `01/10/${startYr} to 31/12/${startYr}`;
  }
  if (/January\s*to\s*March/i.test(qp) || /\bQ4\b/i.test(qp)) {
    return `01/01/${endYr} to 31/03/${endYr}`;
  }
  if (/Full\s*Year|April\s*to\s*March/i.test(qp)) {
    return `01/04/${startYr} to 31/03/${endYr}`;
  }
  if (explicit) return explicit;
  return `01/10/${startYr} to 31/03/${endYr}`;
}

export function sanitizeEmailAddressClient(raw) {
  return String(raw || '')
    .trim()
    .replace(/\s*@\s*/g, '@')
    .replace(/\s*\.\s*/g, '.')
    .replace(/\s+/g, '')
    .toLowerCase();
}

export async function fetchQuotationCompaniesFromSql(referenceNo = '') {
  const cleanRef = String(referenceNo || '').split(/\s+Dated:/i)[0].trim();
  try {
    const qs = cleanRef ? `?referenceNo=${encodeURIComponent(cleanRef)}` : '';
    const resp = await fetchTenderApi(`/api/tenders/quotation-companies${qs}`, {
      headers: { Accept: 'application/json' },
    });
    if (resp.ok) {
      const rows = await resp.json();
      if (Array.isArray(rows) && rows.length > 0) {
        const localMap = loadLocalQuotationCompanySqlMap();
        const groupedByRef = {};
        for (const r of rows) {
          const rRef = String(r.referenceNo || cleanRef || '').split(/\s+Dated:/i)[0].trim();
          if (!rRef) continue;
          if (!groupedByRef[rRef]) groupedByRef[rRef] = [];
          groupedByRef[rRef].push(r);
        }

        for (const [rRef, refRows] of Object.entries(groupedByRef)) {
          const usedIds = new Set();
          localMap[rRef] = refRows.map((r, idx) => {
            let compId = String(r.companyId || r.id || '').trim();
            if (!compId || usedIds.has(compId.toLowerCase())) {
              let seq = idx + 1;
              while (usedIds.has(`comp-${String(seq).padStart(3, '0')}`)) seq += 1;
              compId = `COMP-${String(seq).padStart(3, '0')}`;
            }
            usedIds.add(compId.toLowerCase());
            const compName = String(r.companyName || r.name || '').trim();
            const cleanEmail = sanitizeEmailAddressClient(r.companyEmail || r.email || '');
            return {
              id: compId,
              companyId: compId,
              referenceNo: rRef,
              label: r.companySlotLabel || r.label || `Company ${idx + 1}`,
              companySlotLabel: r.companySlotLabel || r.label || `Company ${idx + 1}`,
              name: compName,
              companyName: compName,
              shortHeaderName: compName.slice(0, 10),
              address: r.companyAddress || r.address || '',
              companyAddress: r.companyAddress || r.address || '',
              email: cleanEmail,
              companyEmail: cleanEmail,
              gstin: r.gstin || '',
              pan: r.pan || '',
              phone: r.phone || '',
              letterNumber: r.letterNumber || `${rRef}/${compId}`,
              generatedAt: r.generatedAt || '',
              downloadedAt: r.downloadedAt || '',
              sentAt: r.sentAt || '',
              emailStatus: r.emailStatus || (r.sentAt ? 'Sent' : 'Pending'),
              dispatchStatus: r.dispatchStatus || (r.sentAt ? 'Dispatched' : r.downloadedAt ? 'Downloaded' : 'Letter Generated'),
              pdfFilePath: r.pdfFilePath || `/quotations/${rRef.replace(/[^a-zA-Z0-9_-]/g, '_')}/${compId}_${compName.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`,
              errorMessage: r.errorMessage || '',
              retryCount: Number(r.retryCount || 0),
              enclosureSnapshot: r.enclosureSnapshot || null,
            };
          });
        }
        saveLocalQuotationCompanySqlMap(localMap);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('ghvdm-quotation-companies-updated', { detail: { referenceNo: cleanRef } }));
        }
        return cleanRef ? localMap[cleanRef] || [] : rows;
      }
    }
  } catch {}
  return cleanRef ? getSavedQuotationCompaniesForRef(cleanRef) : [];
}

export async function syncQuotationCompaniesToSql({
  referenceNo,
  companies = [],
  wardName = '',
  financialYear = '2026-2027',
  quotationPeriod = 'Q1 – April to June',
  savedBy = 'Tender Assistant',
  action = 'Saved Quotation Company List & Addresses',
  remarks = '',
}) {
  const cleanRef = String(referenceNo || '').split(/\s+Dated:/i)[0].trim();
  if (!cleanRef || cleanRef.startsWith('--')) return [];

  const usedIds = new Set();
  const normalizedList = (Array.isArray(companies) ? companies : []).map((c, idx) => {
    let compId = String(c.companyId || c.id || '').trim();
    if (!compId || usedIds.has(compId.toLowerCase())) {
      let seq = idx + 1;
      while (usedIds.has(`comp-${String(seq).padStart(3, '0')}`)) seq += 1;
      compId = `COMP-${String(seq).padStart(3, '0')}`;
    }
    usedIds.add(compId.toLowerCase());

    const compName = String(c.name || c.companyName || '').trim();
    const compAddress = String(c.address || c.companyAddress || '').trim();
    const compEmail = sanitizeEmailAddressClient(c.email || c.companyEmail || '');
    return {
      id: compId,
      companyId: compId,
      referenceNo: cleanRef,
      uniqueNo: cleanRef,
      permanentNo: cleanRef,
      primaryNo: cleanRef,
      label: `Company ${idx + 1}`,
      companySlotLabel: `Company ${idx + 1}`,
      name: compName,
      companyName: compName,
      shortHeaderName: compName.slice(0, 10),
      address: compAddress,
      companyAddress: compAddress,
      email: compEmail || 'company@gmail.com',
      companyEmail: compEmail || 'company@gmail.com',
      gstin: c.gstin || '',
      pan: c.pan || '',
      phone: c.phone || '',
      letterNumber: c.letterNumber || `${cleanRef}/${compId}`,
      generatedAt: c.generatedAt || formatNowDdMmYyyyTime(),
      downloadedAt: c.downloadedAt || '',
      sentAt: c.sentAt || '',
      emailStatus: c.emailStatus || (c.sentAt ? 'Sent' : 'Pending'),
      dispatchStatus: c.dispatchStatus || (c.sentAt ? 'Dispatched' : c.downloadedAt ? 'Downloaded' : 'Letter Generated'),
      pdfFilePath:
        c.pdfFilePath ||
        `/quotations/${cleanRef.replace(/[^a-zA-Z0-9_-]/g, '_')}/${compId}_${compName.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`,
      errorMessage: c.errorMessage || '',
      retryCount: Number(c.retryCount || 0),
      enclosureSnapshot: c.enclosureSnapshot || null,
      wardName,
      financialYear,
      quotationPeriod,
      savedBy,
      savedAt: formatNowDdMmYyyyTime(),
    };
  });

  const localMap = loadLocalQuotationCompanySqlMap();
  localMap[cleanRef] = normalizedList;
  saveLocalQuotationCompanySqlMap(localMap);

  try {
    const resp = await fetchTenderApi(`/api/tenders/quotation-companies/save`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        referenceNo: cleanRef,
        uniqueNo: cleanRef,
        permanentNo: cleanRef,
        primaryNo: cleanRef,
        wardName,
        financialYear,
        quotationPeriod,
        savedBy,
        action,
        remarks:
          remarks ||
          `Linked ${normalizedList.length} companies (Company ID, Name, Full Address, Email ID) with ${cleanRef}`,
        companies: normalizedList,
      }),
    });
    if (resp.ok) {
      const data = await resp.json();
      if (data && Array.isArray(data.companies) && data.companies.length > 0) {
        localMap[cleanRef] = data.companies;
        saveLocalQuotationCompanySqlMap(localMap);
        return data.companies;
      }
    }
  } catch {}

  return normalizedList;
}

export async function recordQuotationLetterDispatchToSql(payload) {
  try {
    const resp = await fetchTenderApi(`/api/tenders/quotation-letter-dispatch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (resp.ok) {
      return await resp.json();
    }
  } catch {}
  return null;
}

export async function fetchQuotationEmailLogsFromSql(referenceNo = '') {
  const cleanRef = String(referenceNo || '').split(/\s+Dated:/i)[0].trim();
  try {
    const qs = cleanRef ? `?referenceNo=${encodeURIComponent(cleanRef)}` : '';
    const resp = await fetchTenderApi(`/api/tenders/quotation-email-logs${qs}`, {
      headers: { Accept: 'application/json' },
    });
    if (resp.ok) {
      const rows = await resp.json();
      if (Array.isArray(rows)) return rows;
    }
  } catch {}
  return [];
}

export async function fetchQuotationDatabaseBackupsFromSql(referenceNo = '') {
  const cleanRef = String(referenceNo || '').split(/\s+Dated:/i)[0].trim();
  try {
    const qs = cleanRef ? `?referenceNo=${encodeURIComponent(cleanRef)}` : '';
    const resp = await fetchTenderApi(`/api/tenders/quotation-db-backup${qs}`, {
      headers: { Accept: 'application/json' },
    });
    if (resp.ok) {
      const rows = await resp.json();
      if (Array.isArray(rows)) return rows;
    }
  } catch {}
  return [];
}

export async function createQuotationDatabaseBackupInSql({ referenceNo, backupLabel = 'MANUAL_VERIFIED_BACKUP', createdBy = 'Tender Assistant' }) {
  const cleanRef = String(referenceNo || '').split(/\s+Dated:/i)[0].trim();
  if (!cleanRef) return null;
  try {
    const resp = await fetchTenderApi(`/api/tenders/quotation-db-backup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'CREATE_BACKUP',
        referenceNo: cleanRef,
        backupLabel,
        createdBy,
      }),
    });
    if (resp.ok) {
      return await resp.json();
    }
  } catch {}
  return null;
}

export async function restoreQuotationDatabaseBackupInSql({ referenceNo, backupId = null, restoredBy = 'Tender Assistant' }) {
  const cleanRef = String(referenceNo || '').split(/\s+Dated:/i)[0].trim();
  try {
    const resp = await fetchTenderApi(`/api/tenders/quotation-db-backup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'RESTORE_BACKUP',
        referenceNo: cleanRef,
        backupId,
        restoredBy,
      }),
    });
    if (resp.ok) {
      return await resp.json();
    }
  } catch {}
  return null;
}

// ─────────────────────────────────────────────────────────────────────────────
// REJECT / DELETE QUOTATION REFERENCE (Works for Draft, Saved, Locked & Approved Records; Preserves Audit History)
// ─────────────────────────────────────────────────────────────────────────────

export function normalizeRefKeyForRejection(raw) {
  if (!raw) return '';
  return String(raw).split(/\s+Dated:/i)[0].trim().toLowerCase();
}

export function loadRejectedDeletedReferences() {
  try {
    const raw = localStorage.getItem(REJECTED_DELETED_REFERENCES_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {}
  return {};
}

export function saveRejectedDeletedReferences(mapObj) {
  try {
    localStorage.setItem(REJECTED_DELETED_REFERENCES_STORAGE_KEY, JSON.stringify(mapObj));
  } catch {}
}

export function isReferenceRejectedOrDeleted(refIdOrRefNo, secondCandidate = '') {
  const map = loadRejectedDeletedReferences();
  const k1 = normalizeRefKeyForRejection(refIdOrRefNo);
  const k2 = normalizeRefKeyForRejection(secondCandidate);
  if (k1 && map[k1]) return true;
  if (k2 && map[k2]) return true;
  return false;
}

export function clearReferenceRejectedStatus(refIdOrRefNo, secondCandidate = '') {
  const map = loadRejectedDeletedReferences();
  const k1 = normalizeRefKeyForRejection(refIdOrRefNo);
  const k2 = normalizeRefKeyForRejection(secondCandidate);
  let changed = false;
  if (k1 && map[k1]) {
    delete map[k1];
    changed = true;
  }
  if (k2 && map[k2]) {
    delete map[k2];
    changed = true;
  }
  if (changed) saveRejectedDeletedReferences(map);
}

/**
 * Rejects or deletes a Quotation Reference (including Saved, Locked, and Approved references):
 * 1. Records the rejection/deletion in Audit History (User Name, Role, Reference No., Date & Time, Reason) — NEVER deletes historical audit data.
 * 2. Removes the reference from active `quotation_date_settings`, `quotation_company_list`, `ghvdm_manual_tenders_v1`, `ghvdm_etender_files`, and pre-reset snapshots.
 * 3. Calls the SQL backend `/api/tenders/reference/reject-delete` endpoint to remove/cancel active database records across dashboards.
 */
export async function rejectOrDeleteQuotationReferenceInSql({
  refId = '',
  referenceNo = '',
  wardName = '',
  financialYear = '2026-2027',
  quotationPeriod = '',
  actionType = 'Rejected / Deleted Quotation Reference',
  userName = 'Tender Assistant',
  userRole = 'Tender Assistant',
  reason = '',
  previousDataSummary = '',
}) {
  const cleanRef = String(referenceNo || refId || '').split(/\s+Dated:/i)[0].trim();
  const cleanRefId = String(refId || cleanRef).trim();
  const resolvedReason = String(reason || 'Incorrect / Duplicate Quotation Reference').trim();
  const nowStr = formatNowDdMmYyyyTime();

  // 1. Register in persistent rejected/deleted registry so snapshots/sync never resurrect it
  const rejMap = loadRejectedDeletedReferences();
  const metaRecord = {
    refId: cleanRefId,
    referenceNo: cleanRef,
    wardName,
    financialYear,
    quotationPeriod,
    actionType,
    userName,
    userRole,
    reason: resolvedReason,
    deletedAt: nowStr,
  };
  if (cleanRef) rejMap[normalizeRefKeyForRejection(cleanRef)] = metaRecord;
  if (cleanRefId) rejMap[normalizeRefKeyForRejection(cleanRefId)] = metaRecord;
  saveRejectedDeletedReferences(rejMap);
  recordPermanentAllocatedSerial(cleanRef);
  recordPermanentAllocatedSerial(cleanRefId);

  // 2. Snapshot & remove from local quotation_date_settings (retaining backup snapshot)
  try {
    const rawSettings = localStorage.getItem(QUOTATION_DATE_SETTINGS_STORAGE_KEY);
    const settingsArr = rawSettings ? JSON.parse(rawSettings) : [];
    if (Array.isArray(settingsArr)) {
      const remaining = [];
      settingsArr.forEach((row) => {
        if (!row) return;
        const rowRefKey = normalizeRefKeyForRejection(row.referenceNo);
        if (rowRefKey === normalizeRefKeyForRejection(cleanRef) || rowRefKey === normalizeRefKeyForRejection(cleanRefId)) {
          appendLocalQuotationDateBackup(row, userName, 'PRE_REJECT_DELETE_BACKUP');
        } else {
          remaining.push(row);
        }
      });
      saveLocalQuotationDateSettings(remaining);
    }
  } catch {}

  // 3. Remove from local quotation_company_list
  try {
    const compMap = loadLocalQuotationCompanySqlMap();
    if (compMap[cleanRef]) {
      delete compMap[cleanRef];
      saveLocalQuotationCompanySqlMap(compMap);
    }
  } catch {}

  // 4. Remove from local manual tenders storage (`ghvdm_manual_tenders_v1`)
  try {
    const manualRaw = localStorage.getItem('ghvdm_manual_tenders_v1');
    if (manualRaw) {
      const manualMap = JSON.parse(manualRaw);
      if (manualMap && typeof manualMap === 'object') {
        Object.keys(manualMap).forEach((k) => {
          const rec = manualMap[k];
          const recRef = normalizeRefKeyForRejection(rec?.referenceNo || k);
          if (
            k === cleanRefId ||
            normalizeRefKeyForRejection(k) === normalizeRefKeyForRejection(cleanRef) ||
            recRef === normalizeRefKeyForRejection(cleanRef)
          ) {
            delete manualMap[k];
          }
        });
        localStorage.setItem('ghvdm_manual_tenders_v1', JSON.stringify(manualMap));
      }
    }
  } catch {}

  // 5. Mark as deleted / remove from `ghvdm_etender_files` across all dashboards (WMO, CP, TA, Sup, JAO)
  try {
    const filesRaw = localStorage.getItem('ghvdm_etender_files');
    if (filesRaw) {
      const filesArr = JSON.parse(filesRaw);
      if (Array.isArray(filesArr)) {
        const updatedFiles = filesArr.map((t) => {
          if (!t) return t;
          const tIdKey = normalizeRefKeyForRejection(t.id || t.requirementId);
          const tRefKey = normalizeRefKeyForRejection(t.originalRefNo || t.tenderFileNo || t.quotationRefNo);
          if (
            tIdKey === normalizeRefKeyForRejection(cleanRefId) ||
            tIdKey === normalizeRefKeyForRejection(cleanRef) ||
            tRefKey === normalizeRefKeyForRejection(cleanRef)
          ) {
            return {
              ...t,
              isDeleted: true,
              status: 'REJECTED_DELETED',
              workflowStatus: 'REJECTED_DELETED',
              comparativeStatementApproved: false,
              jaoApproved: false,
              supForwardedToJAO: false,
              taForwardedToSuperintendent: false,
              deletedAt: nowStr,
              deletedBy: `${userName} (${userRole})`,
              deletedReason: resolvedReason,
            };
          }
          return t;
        });
        localStorage.setItem('ghvdm_etender_files', JSON.stringify(updatedFiles));
      }
    }
  } catch {}

  // 6. Also clean `ghvdm_etender_pre_reset_backup_snapshot_v1` so snapshot recovery never resurrects this deleted reference
  try {
    const snapRaw = localStorage.getItem('ghvdm_etender_pre_reset_backup_snapshot_v1');
    if (snapRaw) {
      const snap = JSON.parse(snapRaw);
      if (snap && snap.keys && typeof snap.keys === 'object') {
        if (snap.keys['ghvdm_manual_tenders_v1']) {
          const mObj = JSON.parse(snap.keys['ghvdm_manual_tenders_v1'] || '{}');
          Object.keys(mObj).forEach((k) => {
            const recRef = normalizeRefKeyForRejection(mObj[k]?.referenceNo || k);
            if (
              k === cleanRefId ||
              normalizeRefKeyForRejection(k) === normalizeRefKeyForRejection(cleanRef) ||
              recRef === normalizeRefKeyForRejection(cleanRef)
            ) {
              delete mObj[k];
            }
          });
          snap.keys['ghvdm_manual_tenders_v1'] = JSON.stringify(mObj);
        }
        if (snap.keys['ghvdm_etender_files']) {
          const fArr = JSON.parse(snap.keys['ghvdm_etender_files'] || '[]');
          if (Array.isArray(fArr)) {
            const filteredF = fArr.filter((t) => {
              if (!t) return false;
              const tIdKey = normalizeRefKeyForRejection(t.id || t.requirementId);
              const tRefKey = normalizeRefKeyForRejection(t.originalRefNo || t.tenderFileNo || t.quotationRefNo);
              return (
                tIdKey !== normalizeRefKeyForRejection(cleanRefId) &&
                tIdKey !== normalizeRefKeyForRejection(cleanRef) &&
                tRefKey !== normalizeRefKeyForRejection(cleanRef)
              );
            });
            snap.keys['ghvdm_etender_files'] = JSON.stringify(filteredF);
          }
        }
        if (snap.keys['ghvdm_approved_rate_master_v1']) {
          const aArr = JSON.parse(snap.keys['ghvdm_approved_rate_master_v1'] || '[]');
          if (Array.isArray(aArr)) {
            const filteredA = aArr.filter(
              (r) => normalizeRefKeyForRejection(r?.referenceNo) !== normalizeRefKeyForRejection(cleanRef)
            );
            snap.keys['ghvdm_approved_rate_master_v1'] = JSON.stringify(filteredA);
          }
        }
        localStorage.setItem('ghvdm_etender_pre_reset_backup_snapshot_v1', JSON.stringify(snap));
      }
    }
  } catch {}

  // 7. Record append-only Audit History entry locally + sync to SQL (`tender_audit_history` is NEVER deleted)
  const auditEntry = recordTenderAuditEvent({
    referenceNo: cleanRef,
    userName,
    userRole,
    action: actionType,
    previousData:
      previousDataSummary ||
      `Reference No.: ${cleanRef}, Ward: ${wardName || '—'}, Period: ${quotationPeriod || '—'} (FY ${financialYear})`,
    updatedData: 'Rejected / Deleted — Removed from Active Reference No. Dropdown, Comparative Statement & Workflow',
    remarks: `Reason: ${resolvedReason} (By ${userName} - ${userRole} at ${nowStr})`,
  });

  // 8. Execute SQL backend database removal/cancellation
  let sqlSynced = false;
  let serverResponse = null;
  try {
    const resp = await fetchTenderApi(`/api/tenders/reference/reject-delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        refId: cleanRefId,
        referenceNo: cleanRef,
        wardName,
        financialYear,
        quotationPeriod,
        actionType,
        userName,
        userRole,
        reason: resolvedReason,
        previousData: previousDataSummary,
      }),
    });
    if (resp.ok) {
      serverResponse = await resp.json();
      sqlSynced = Boolean(serverResponse?.success);
    }
  } catch {}

  // Notify all active components & dashboards immediately
  try {
    window.dispatchEvent(
      new CustomEvent('ghvdm-reference-rejected-deleted', {
        detail: {
          refId: cleanRefId,
          referenceNo: cleanRef,
          actionType,
          userName,
          userRole,
          reason: resolvedReason,
          deletedAt: nowStr,
          sqlSynced,
        },
      })
    );
  } catch {}

  return {
    success: true,
    sqlSynced,
    referenceNo: cleanRef,
    refId: cleanRefId,
    auditEntry,
    serverResponse,
    message: `✓ Reference "${cleanRef}" has been ${
      actionType.toLowerCase().includes('reject') ? 'Rejected & Removed' : 'Deleted & Removed'
    } from active workflow and SQL database. Historical Audit History preserved.`,
  };
}

// ─── 8. WMO CUSTOM METADATA (Custom Wards "Other", Category Titles, Custom Units) ───

export async function fetchWmoMetadataFromSql() {
  try {
    const resp = await fetchTenderApi(`/api/tenders/workflow/wmo-metadata`);
    if (resp.ok) {
      return await resp.json();
    }
  } catch {}
  return null;
}

export async function saveWmoMetadataToSql({
  metaKey,
  metaValue,
  referenceNo = 'WMO-MASTER',
  userName = 'Ward Medical Officer',
  userRole = 'Ward Medical Officer',
  actionType = 'Save / Update',
  previousData = 'Previous Value',
  updatedData = 'Updated Value',
  remarks = 'Saved permanently in SQL database',
  status = 'Saved in SQL',
  skipAudit = false,
}) {
  if (!skipAudit) {
    recordTenderAuditEvent({
      referenceNo,
      userName,
      userRole,
      action: actionType,
      previousData,
      updatedData,
      remarks,
      status,
    });
  }
  try {
    const resp = await fetchTenderApi(`/api/tenders/workflow/wmo-metadata`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        metaKey,
        metaValue,
        referenceNo,
        userName,
        userRole,
        actionType,
        previousData,
        updatedData,
        remarks,
        status,
        skipAudit: true,
      }),
    });
    if (resp.ok) {
      return await resp.json();
    }
  } catch {}
  return null;
}

// ─── 9. APPROVED RATE MASTER & TENDER ASSISTANT FILES SQL SYNC ───

export async function fetchTaFilesFromSql(referenceNo = '') {
  try {
    const qs = referenceNo ? `?referenceNo=${encodeURIComponent(referenceNo)}` : '';
    const resp = await fetchTenderApi(`/api/tenders/workflow/ta-file${qs}`, {
      headers: { Accept: 'application/json' },
    });
    if (resp.ok) {
      const data = await resp.json();
      if (Array.isArray(data)) return data;
    }
  } catch {}
  return [];
}

export async function fetchApprovedRateMasterFromSql(referenceNo = '') {
  try {
    const qs = referenceNo ? `?referenceNo=${encodeURIComponent(referenceNo)}` : '';
    const resp = await fetchTenderApi(`/api/tenders/approved-rates${qs}`, {
      headers: { Accept: 'application/json' },
    });
    if (resp.ok) {
      const data = await resp.json();
      if (Array.isArray(data)) {
        return data;
      }
    }
  } catch {}
  return [];
}

export async function syncApprovedRateMasterToSql(items = [], referenceNo = '') {
  if (!Array.isArray(items) || items.length === 0) return [];
  try {
    const resp = await fetchTenderApi(`/api/tenders/approved-rates`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        referenceNo: String(referenceNo || '').split(/\s+Dated:/i)[0].trim(),
        items,
      }),
    });
    if (resp.ok) {
      const data = await resp.json();
      if (data && Array.isArray(data.items)) {
        return data.items;
      }
    }
  } catch {}
  return items;
}

export async function fetchServerTimeIst() {
  try {
    const resp = await fetchTenderApi(`/api/tenders-sql?route=server-time`);
    if (resp.ok) {
      const data = await resp.json();
      if (data && data.serverDateIst) return data;
    }
  } catch {}
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const get = (t) => parts.find((p) => p.type === t)?.value || '';
  return {
    serverDateIst: `${get('day')}/${get('month')}/${get('year')}`,
    serverDateIso: `${get('year')}-${get('month')}-${get('day')}`,
    serverTimeIst: `${get('hour')}:${get('minute')}:${get('second')}`,
    timezone: 'Asia/Kolkata',
    fallbackLocal: true,
  };
}

export async function confirmLapsedQuotationPeriodInSql(payload = {}) {
  try {
    const resp = await fetchTenderApi(`/api/tenders-sql?route=confirm-lapsed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || data?.success === false) {
      return { success: false, error: data?.error || `HTTP ${resp.status}` };
    }
    return { success: true, ...data };
  } catch (err) {
    return { success: false, error: err?.message || 'Network error' };
  }
}

// ─── 10. GLOBAL SERIAL NUMBER GENERATOR & DUPLICATE PREVENTION SERVICE ───

export const GLOBAL_SERIAL_COUNTER_STORAGE_KEY = 'ghvdm_etender_global_serial_v1';
export const ALLOCATED_GLOBAL_SERIALS_STORAGE_KEY = 'ghvdm_etender_allocated_serials_permanent_v1';

export function extractSerialNumberFromRefString(refStr) {
  if (!refStr) return 0;
  const clean = String(refStr).split(/\s+Dated:/i)[0].trim();
  const m = clean.match(/R\.?\s*No\.?\s*[:.]?\s*0*(\d+)\s*\/\s*(?:Indent|Quotation)\s*\//i);
  if (m && m[1]) {
    const n = parseInt(m[1], 10);
    if (!Number.isNaN(n) && n > 0 && n < 1000000) return n;
  }
  return 0;
}

export function loadPermanentAllocatedSerialsMap() {
  try {
    const raw = localStorage.getItem(ALLOCATED_GLOBAL_SERIALS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {}
  return {};
}

export function recordPermanentAllocatedSerial(refOrSerial, meta = {}) {
  try {
    let serialNum = 0;
    let cleanRef = '';
    if (typeof refOrSerial === 'number') {
      serialNum = refOrSerial;
    } else if (typeof refOrSerial === 'string') {
      cleanRef = refOrSerial.split(/\s+Dated:/i)[0].trim();
      serialNum = extractSerialNumberFromRefString(cleanRef);
      if (!serialNum && /^\d+$/.test(cleanRef)) {
        serialNum = parseInt(cleanRef, 10);
      }
    }
    if (!serialNum || Number.isNaN(serialNum) || serialNum <= 0 || serialNum >= 1000000) return 0;

    const map = loadPermanentAllocatedSerialsMap();
    const key = String(serialNum);
    map[key] = {
      serial: serialNum,
      serialFormatted: String(serialNum).padStart(3, '0'),
      referenceNo: cleanRef || map[key]?.referenceNo || '',
      wardCode: meta.wardCode || map[key]?.wardCode || '',
      entryType: meta.entryType || map[key]?.entryType || '',
      recordId: meta.recordId || map[key]?.recordId || '',
      recordedAt: map[key]?.recordedAt || new Date().toISOString(),
    };
    localStorage.setItem(ALLOCATED_GLOBAL_SERIALS_STORAGE_KEY, JSON.stringify(map));

    const prevGlobal = parseInt(localStorage.getItem(GLOBAL_SERIAL_COUNTER_STORAGE_KEY) || '0', 10) || 0;
    if (serialNum > prevGlobal) {
      localStorage.setItem(GLOBAL_SERIAL_COUNTER_STORAGE_KEY, String(serialNum));
    }
    const prevIndent = parseInt(localStorage.getItem('ghvdm_etender_indent_serial_v1') || '0', 10) || 0;
    if (serialNum > prevIndent) {
      localStorage.setItem('ghvdm_etender_indent_serial_v1', String(serialNum));
    }
    const prevQuot = parseInt(localStorage.getItem('ghvdm_etender_quotation_serial_v1') || '0', 10) || 0;
    if (serialNum > prevQuot) {
      localStorage.setItem('ghvdm_etender_quotation_serial_v1', String(serialNum));
    }
    return serialNum;
  } catch {}
  return 0;
}

export function getMaxPermanentAllocatedSerial() {
  let maxVal = 0;
  try {
    const g = parseInt(localStorage.getItem(GLOBAL_SERIAL_COUNTER_STORAGE_KEY) || '0', 10);
    if (!Number.isNaN(g) && g > maxVal && g < 1000000) maxVal = g;
    const ind = parseInt(localStorage.getItem('ghvdm_etender_indent_serial_v1') || '0', 10);
    if (!Number.isNaN(ind) && ind > maxVal && ind < 1000000) maxVal = ind;
    const quot = parseInt(localStorage.getItem('ghvdm_etender_quotation_serial_v1') || '0', 10);
    if (!Number.isNaN(quot) && quot > maxVal && quot < 1000000) maxVal = quot;

    const map = loadPermanentAllocatedSerialsMap();
    Object.keys(map).forEach((k) => {
      const n = parseInt(k, 10);
      if (!Number.isNaN(n) && n > maxVal && n < 1000000) maxVal = n;
    });

    const rejMap = loadRejectedDeletedReferences();
    Object.values(rejMap).forEach((r) => {
      const n1 = extractSerialNumberFromRefString(r?.referenceNo);
      const n2 = extractSerialNumberFromRefString(r?.refId);
      if (n1 > maxVal) maxVal = n1;
      if (n2 > maxVal) maxVal = n2;
    });
  } catch {}
  return maxVal;
}

export async function fetchGlobalSerialStateFromSql() {
  try {
    const resp = await fetchTenderApi(`/api/tenders/workflow/global-serial`, {
      headers: { Accept: 'application/json' },
    });
    if (resp.ok) {
      const data = await resp.json();
      if (data && typeof data === 'object') {
        const maxSerial = Number(data.maxSerial || 0);
        if (maxSerial > 0) {
          recordPermanentAllocatedSerial(maxSerial);
        }
        if (Array.isArray(data.usedReferences)) {
          data.usedReferences.forEach((r) => {
            if (r?.referenceNo) {
              recordPermanentAllocatedSerial(r.referenceNo, {
                wardCode: r.wardCode,
                entryType: r.entryType,
                recordId: r.recordId,
              });
            } else if (r?.globalSerial) {
              recordPermanentAllocatedSerial(Number(r.globalSerial));
            }
          });
        }
        return data;
      }
    }
  } catch {}
  return null;
}

export async function allocateGlobalSerialInSql({
  entryType = 'Indent',
  wardCode = 'M1',
  wardName = '',
  year = new Date().getFullYear(),
  recordId = '',
  requestedSerial = 0,
  referenceNo = '',
  status = 'CREATED',
  createdBy = 'Ward Medical Officer',
} = {}) {
  try {
    const resp = await fetchTenderApi(`/api/tenders/workflow/global-serial`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entryType,
        wardCode,
        wardName,
        year,
        recordId,
        requestedSerial,
        referenceNo,
        status,
        createdBy,
      }),
    });
    if (resp.ok) {
      const data = await resp.json();
      if (data && data.globalSerial) {
        recordPermanentAllocatedSerial(data.referenceNo || Number(data.globalSerial), {
          wardCode: data.wardCode || wardCode,
          entryType: data.entryType || entryType,
          recordId,
        });
      }
      return data;
    }
  } catch {}
  return null;
}





import { DB_MASTER_521_RECORDS } from '../data/dbMaster521Records';

const STORAGE_KEY = 'ghvdm_db_master_auto_save_v3_482';
const CHANNEL_NAME = 'ghvdm_db_master_sync';

const normReg = (v) => String(v || '').trim().toUpperCase();
const normInv = (v) => String(v || '').trim().replace(/\s+/g, '').replace(/[|/]/g, '-').toUpperCase();
const normComp = (v) => String(v || '').split(',')[0].trim().toUpperCase().replace(/[^A-Z0-9]/g, '');

const formatNowDMYTime = () => {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}-${mm}-${yyyy} ${hh}:${min}`;
};

const formatDMY = (dateStr) => {
  if (!dateStr) return '';
  const s = String(dateStr).trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[3]}-${iso[2]}-${iso[1]}`;
  return s.substring(0, 10);
};

const calcDaysPendingFromDMY = (dmyStr, fallbackDays = 0) => {
  if (!dmyStr) return fallbackDays;
  const s = String(dmyStr).trim();
  let dt = null;
  const dmy = s.match(/^(\d{2})[-/.](\d{2})[-/.](\d{4})$/);
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (dmy) {
    dt = new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]));
  } else if (iso) {
    dt = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
  }
  if (!dt || Number.isNaN(dt.getTime())) return fallbackDays;
  const now = new Date();
  const diff = Math.floor((now.getTime() - dt.getTime()) / (1000 * 60 * 60 * 24));
  return diff >= 0 ? diff : 0;
};

const recalcRunning = (list) => {
  let run = 0;
  return list.map((r, i) => {
    const amt = Number(r.invoiceAmount) || 0;
    run += amt;
    return { ...r, slNo: i + 1, invoiceAmount: amt, runningTotal: run };
  });
};

const broadcastDbMasterChange = (type, meta = {}) => {
  try {
    const bc = new BroadcastChannel(CHANNEL_NAME);
    bc.postMessage({ type, ...meta, ts: Date.now() });
    bc.close();
  } catch (e) {}
  try {
    window.dispatchEvent(new CustomEvent('ghvdm_db_master_updated', { detail: { type, ...meta } }));
  } catch (e) {}
};

export const getDbMasterRecords = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (e) {}
  const initial = DB_MASTER_521_RECORDS.map((r) => ({ ...r, forwardedDate: r.forwardedDate || '' }));
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
  } catch (e) {}
  return initial;
};

const saveDbMasterRecords = (records, eventType, meta = {}) => {
  const normalized = recalcRunning(records);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
  } catch (e) {}
  broadcastDbMasterChange(eventType, meta);
  return normalized;
};

const matchesBill = (dbRow, target) => {
  if (!dbRow || !target) return false;
  const r1 = normReg(dbRow.billRegisterNo);
  const r2 = normReg(target.billRegisterNo);
  if (r1 && r2 && r1 === r2) return true;

  const i1 = normInv(dbRow.invoiceNo);
  const i2 = normInv(target.invoiceNo);
  if (!i1 || !i2 || i1 !== i2) return false;

  const c1 = normComp(dbRow.companyCode || dbRow.companyName);
  const c2 = normComp(target.companyCode || target.companyName || target.companyNameAndAddress);
  const n1 = normComp(dbRow.companyName);
  const n2 = normComp(target.companyName || target.companyNameAndAddress);
  return (c1 && c2 && c1 === c2) || (n1 && n2 && n1 === n2);
};

const insertAlphabeticallyByCompany = (list, newRow) => {
  const targetName = String(newRow.companyName || '').trim().toUpperCase();
  let insertIdx = list.length;
  for (let i = 0; i < list.length; i += 1) {
    const rowName = String(list[i]?.companyName || '').trim().toUpperCase();
    if (rowName.localeCompare(targetName) > 0) {
      insertIdx = i;
      break;
    }
  }
  const copy = [...list];
  copy.splice(insertIdx, 0, newRow);
  return copy;
};

/**
 * Auto Save on Upload / Entry (inserts ONLY if not already in DB MASTER, in alphabetical Company Name order)
 */
export const autoSaveToDbMaster = (newBills = []) => {
  if (!Array.isArray(newBills) || newBills.length === 0) return getDbMasterRecords();
  let current = getDbMasterRecords();
  let added = 0;

  for (const b of newBills) {
    if (!b) continue;
    if (current.some((row) => matchesBill(row, b))) continue;
    const compName = String(b.companyName || String(b.companyNameAndAddress || '').split(',')[0] || 'UNKNOWN').trim().toUpperCase();
    const invDateDMY = formatDMY(b.invoiceDate);
    const newRow = {
      slNo: current.length + 1,
      billRegisterNo: String(b.billRegisterNo || '').trim(),
      companyCode: String(b.companyCode || '—').trim().toUpperCase(),
      companyName: compName,
      invoiceNo: String(b.invoiceNo || '').trim(),
      invoiceDate: invDateDMY,
      invoiceAmount: Math.round(Number(b.amount || b.invoiceAmount) || 0),
      runningTotal: 0,
      daysPending: calcDaysPendingFromDMY(invDateDMY, 0),
      assistantSection: String(b.assistantSection || 'Pending'),
      status: 'Pending',
      forwardedDate: '',
    };
    current = insertAlphabeticallyByCompany(current, newRow);
    added += 1;
  }

  if (added > 0) {
    return saveDbMasterRecords(current, 'AUTO_SAVED', { added });
  }
  return current;
};

/**
 * நிகழ்வு A: On Forward ->
 * - NEVER insert a duplicate row into DB MASTER
 * - NEVER delete from DB MASTER
 * - ONLY update Status = 'Forwarded' & Forwarded_Date = current timestamp
 */
export const markForwardedInDbMaster = (forwardedBills = [], targetSectionLabel = '') => {
  if (!Array.isArray(forwardedBills) || forwardedBills.length === 0) return getDbMasterRecords();
  const current = getDbMasterRecords();
  const fwdDateStr = formatNowDMYTime();
  let updatedCount = 0;

  const next = current.map((row) => {
    const matched = forwardedBills.some((fb) => matchesBill(row, fb));
    if (!matched) return row;
    updatedCount += 1;
    return {
      ...row,
      status: 'Forwarded',
      forwardedDate: fwdDateStr,
      assistantSection: targetSectionLabel || row.assistantSection,
    };
  });

  if (updatedCount > 0) {
    return saveDbMasterRecords(next, 'FORWARDED_STATUS_UPDATED', { updatedCount, fwdDateStr });
  }
  return current;
};

/**
 * நிகழ்வு B: On Manual Delete from Active Table ->
 * - Permanently DELETE matching record(s) from DB MASTER as well
 */
export const deleteFromDbMaster = (deletedBills = []) => {
  if (!Array.isArray(deletedBills) || deletedBills.length === 0) return { records: getDbMasterRecords(), deletedCount: 0 };
  const current = getDbMasterRecords();
  const remaining = current.filter((row) => !deletedBills.some((db) => matchesBill(row, db)));
  const deletedCount = current.length - remaining.length;

  const saved = saveDbMasterRecords(remaining, 'MANUAL_DELETED', { deletedCount });
  return { records: saved, deletedCount };
};

/**
 * FIRST-STEP Duplicate Check directly against DB MASTER — Auto Save Registry
 * Checks Same Company (Company Code or Company Name) + Same Invoice Number (normalized)
 */
export const findDuplicateInDbMaster = ({ companyCode = '', companyName = '', companyNameAndAddress = '', invoiceNo = '' } = {}) => {
  const targetInv = normInv(invoiceNo);
  if (!targetInv) return null;
  const targetCode = String(companyCode || '').trim().toUpperCase().replace(/^(COMP-|C)0*(\d+)$/, 'C$2');
  const targetComp = normComp(companyName || companyNameAndAddress);

  const current = getDbMasterRecords();
  for (const row of current) {
    if (!row) continue;
    const rowInv = normInv(row.invoiceNo);
    if (!rowInv || rowInv !== targetInv) continue;

    const rowCode = String(row.companyCode || '').trim().toUpperCase().replace(/^(COMP-|C)0*(\d+)$/, 'C$2');
    const rowComp = normComp(row.companyName);
    const sameCompany =
      (targetCode && rowCode && targetCode === rowCode) ||
      (targetComp && rowComp && targetComp === rowComp);

    if (sameCompany) {
      return {
        invoiceNo: String(row.invoiceNo || invoiceNo).trim(),
        billRegisterNo: String(row.billRegisterNo || '—').trim(),
        assistantSection: String(row.assistantSection || 'Pending').trim(),
        status: String(row.status || 'Pending').trim(),
        companyName: String(row.companyName || '').trim(),
        companyCode: String(row.companyCode || '').trim(),
        invoiceDate: String(row.invoiceDate || '').trim(),
        invoiceAmount: Number(row.invoiceAmount) || 0,
        source: 'DB_MASTER',
      };
    }
  }
  return null;
};

/**
 * Edit Sync: Update an existing Bill in DB MASTER in-place (NEVER creates duplicates or changes total count)
 * Recalculates Running Total and notifies all open views/tabs immediately.
 */
export const updateInDbMaster = (originalBill = {}, updatedBill = {}) => {
  const current = getDbMasterRecords();
  let updatedCount = 0;

  const extractCompName = (b) => {
    const raw = b?.companyName || String(b?.companyNameAndAddress || '').split(',')[0] || '';
    return String(raw).trim().toUpperCase();
  };

  const next = current.map((row) => {
    const isMatch = matchesBill(row, originalBill) || matchesBill(row, updatedBill);
    if (!isMatch || updatedCount > 0) return row;

    updatedCount += 1;
    const nextReg = String(updatedBill.billRegisterNo || row.billRegisterNo || '').trim();
    const nextCode = String(updatedBill.companyCode || row.companyCode || '').trim().toUpperCase();
    const nextComp = extractCompName(updatedBill) || row.companyName;
    const nextInv = String(updatedBill.invoiceNo || row.invoiceNo || '').trim();
    const nextDate = updatedBill.invoiceDate ? formatDMY(updatedBill.invoiceDate) : row.invoiceDate;
    const rawAmt = updatedBill.amount ?? updatedBill.invoiceAmount;
    const nextAmt = rawAmt != null && Number.isFinite(Number(rawAmt))
      ? Math.round(Number(rawAmt))
      : (Number(row.invoiceAmount) || 0);
    const nextDays = nextDate !== row.invoiceDate
      ? calcDaysPendingFromDMY(nextDate, row.daysPending)
      : row.daysPending;

    return {
      ...row,
      billRegisterNo: nextReg,
      companyCode: nextCode || row.companyCode,
      companyName: nextComp,
      invoiceNo: nextInv,
      invoiceDate: nextDate,
      invoiceAmount: nextAmt,
      daysPending: nextDays,
    };
  });

  if (updatedCount > 0) {
    return saveDbMasterRecords(next, 'BILL_EDITED', {
      updatedCount,
      billRegisterNo: updatedBill.billRegisterNo || originalBill.billRegisterNo || '',
    });
  }
  return current;
};

/**
 * PostgreSQL Source-of-Truth Reconcile:
 * 1. Syncs edits from live PostgreSQL tables (a1, a4, new_bill_details) into existing DB MASTER rows.
 * 2. Auto-inserts any newly created live Billing Entry pending bills (pendingBills) into DB MASTER
 *    in alphabetical Company Name order with Status = 'Pending' (NEVER duplicates).
 * 3. If a Pending Billing Entry bill has been forwarded to B1/CMCHIS in PostgreSQL, updates Status = 'Forwarded' & Assistant Section.
 */
export const reconcileDbMasterFromPostgres = (
  liveBills = [],
  livePendingBills = [],
  a1RegSet = new Set(),
  a4RegSet = new Set(),
  liveA1Bills = [],
  liveA4Bills = []
) => {
  if (!Array.isArray(liveBills) || liveBills.length === 0) return getDbMasterRecords();
  let current = getDbMasterRecords();

  const byReg = new Map();
  const byInvComp = new Map();

  for (const b of liveBills) {
    if (!b) continue;
    const regKey = normReg(b.billRegisterNo);
    if (regKey && !byReg.has(regKey)) {
      byReg.set(regKey, b);
    }
    const invKey = normInv(b.invoiceNo);
    const compKey = normComp(b.companyName || b.companyNameAndAddress);
    if (invKey && compKey) {
      const composite = `${invKey}__${compKey}`;
      if (!byInvComp.has(composite)) {
        byInvComp.set(composite, b);
      }
    }
  }

  let changedCount = 0;

  let next = current.map((row) => {
    const regKey = normReg(row.billRegisterNo);
    const invKey = normInv(row.invoiceNo);
    const compKey = normComp(row.companyName);
    const live = (regKey && byReg.get(regKey)) || (invKey && compKey && byInvComp.get(`${invKey}__${compKey}`)) || null;
    if (!live) return row;

    const liveReg = String(live.billRegisterNo || '').trim() || row.billRegisterNo;
    const liveCode = String(live.companyCode || '').trim().toUpperCase() || row.companyCode;
    const liveCompRaw = String(live.companyName || String(live.companyNameAndAddress || '').split(',')[0] || '').trim().toUpperCase();
    const liveComp = liveCompRaw || row.companyName;
    const liveInv = String(live.invoiceNo || '').trim() || row.invoiceNo;
    const liveDate = live.invoiceDate ? formatDMY(live.invoiceDate) : row.invoiceDate;
    const liveAmt = live.amount != null && Number.isFinite(Number(live.amount))
      ? Math.round(Number(live.amount))
      : (Number(row.invoiceAmount) || 0);
    const liveDays = liveDate !== row.invoiceDate
      ? calcDaysPendingFromDMY(liveDate, row.daysPending)
      : row.daysPending;

    // If a newly entered Billing Entry / Pending bill was forwarded to B1 or B4 CMCHIS, update its section & status
    let nextSection = row.assistantSection;
    let nextStatus = row.status;
    let nextFwdDate = row.forwardedDate || '';
    const isUnassigned = !nextSection || nextSection === 'Pending' || nextSection === 'Billing Entry';
    if (isUnassigned && (a1RegSet.has(normReg(liveReg)) || a4RegSet.has(normReg(liveReg)))) {
      nextSection = a4RegSet.has(normReg(liveReg)) ? 'B4 (CMCHIS)' : 'B1 (Assistant-1)';
      nextStatus = 'Forwarded';
      if (!nextFwdDate) nextFwdDate = formatNowDMYTime();
    }

    const isChanged =
      liveReg !== row.billRegisterNo ||
      liveCode !== row.companyCode ||
      liveComp !== row.companyName ||
      liveInv !== row.invoiceNo ||
      liveDate !== row.invoiceDate ||
      liveAmt !== (Number(row.invoiceAmount) || 0) ||
      nextSection !== row.assistantSection ||
      nextStatus !== row.status;

    if (!isChanged) return row;
    changedCount += 1;

    return {
      ...row,
      billRegisterNo: liveReg,
      companyCode: liveCode,
      companyName: liveComp,
      invoiceNo: liveInv,
      invoiceDate: liveDate,
      invoiceAmount: liveAmt,
      daysPending: liveDays,
      assistantSection: nextSection,
      status: nextStatus,
      forwardedDate: nextFwdDate,
    };
  });

  // Auto-add any live B1 (a1) bills from PostgreSQL missing in DB MASTER (ensures B1 Dashboard == DB MASTER B1 100%, ZERO duplicates)
  if (Array.isArray(liveA1Bills) && liveA1Bills.length > 0) {
    for (const b1 of liveA1Bills) {
      if (!b1) continue;
      if (next.some((row) => matchesBill(row, b1))) continue;
      const compName = String(b1.companyName || String(b1.companyNameAndAddress || '').split(',')[0] || 'UNKNOWN').trim().toUpperCase();
      const invDateDMY = formatDMY(b1.invoiceDate);
      const newRow = {
        slNo: next.length + 1,
        billRegisterNo: String(b1.billRegisterNo || '').trim(),
        companyCode: String(b1.companyCode || '—').trim().toUpperCase(),
        companyName: compName,
        invoiceNo: String(b1.invoiceNo || '').trim(),
        invoiceDate: invDateDMY,
        invoiceAmount: Math.round(Number(b1.amount || b1.invoiceAmount) || 0),
        runningTotal: 0,
        daysPending: calcDaysPendingFromDMY(invDateDMY, 0),
        assistantSection: 'B1 (Assistant-1)',
        status: 'Pending',
        forwardedDate: '',
      };
      next = insertAlphabeticallyByCompany(next, newRow);
      changedCount += 1;
    }
  }

  // Auto-add any live B4 CMCHIS (a4) bills from PostgreSQL missing in DB MASTER (ensures CMCHIS == DB MASTER B4 100%, ZERO duplicates)
  if (Array.isArray(liveA4Bills) && liveA4Bills.length > 0) {
    for (const b4 of liveA4Bills) {
      if (!b4) continue;
      if (next.some((row) => matchesBill(row, b4))) continue;
      const compName = String(b4.companyName || String(b4.companyNameAndAddress || '').split(',')[0] || 'UNKNOWN').trim().toUpperCase();
      const invDateDMY = formatDMY(b4.invoiceDate);
      const newRow = {
        slNo: next.length + 1,
        billRegisterNo: String(b4.billRegisterNo || '').trim(),
        companyCode: String(b4.companyCode || '—').trim().toUpperCase(),
        companyName: compName,
        invoiceNo: String(b4.invoiceNo || '').trim(),
        invoiceDate: invDateDMY,
        invoiceAmount: Math.round(Number(b4.amount || b4.invoiceAmount) || 0),
        runningTotal: 0,
        daysPending: calcDaysPendingFromDMY(invDateDMY, 0),
        assistantSection: 'B4 (CMCHIS)',
        status: 'Pending',
        forwardedDate: '',
      };
      next = insertAlphabeticallyByCompany(next, newRow);
      changedCount += 1;
    }
  }

  // Auto-add any live newly-entered Billing Entry Pending Bills from PostgreSQL not yet in DB MASTER
  if (Array.isArray(livePendingBills) && livePendingBills.length > 0) {
    for (const pb of livePendingBills) {
      if (!pb) continue;
      if (next.some((row) => matchesBill(row, pb))) continue;
      const compName = String(pb.companyName || String(pb.companyNameAndAddress || '').split(',')[0] || 'UNKNOWN').trim().toUpperCase();
      const invDateDMY = formatDMY(pb.invoiceDate);
      const newRow = {
        slNo: next.length + 1,
        billRegisterNo: String(pb.billRegisterNo || '').trim(),
        companyCode: String(pb.companyCode || '—').trim().toUpperCase(),
        companyName: compName,
        invoiceNo: String(pb.invoiceNo || '').trim(),
        invoiceDate: invDateDMY,
        invoiceAmount: Math.round(Number(pb.amount || pb.invoiceAmount) || 0),
        runningTotal: 0,
        daysPending: calcDaysPendingFromDMY(invDateDMY, 0),
        assistantSection: 'Pending',
        status: 'Pending',
        forwardedDate: '',
      };
      next = insertAlphabeticallyByCompany(next, newRow);
      changedCount += 1;
    }
  }

  if (changedCount > 0) {
    return saveDbMasterRecords(next, 'POSTGRES_SYNCED', { changedCount });
  }
  return current;
};

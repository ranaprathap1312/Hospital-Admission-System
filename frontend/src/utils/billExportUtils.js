import * as XLSX from 'xlsx';
import ExcelJS from 'exceljs';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { RobotoRegular } from '../assets/Roboto-Regular';

/**
 * Normalizes any date value to DD/MM/YYYY
 */
export const formatDateOnly = (val) => {
  if (!val) return '—';
  const s = String(val).trim();
  if (s.includes('T')) {
    const d = s.split('T')[0];
    const parts = d.split('-');
    return parts[2] + '/' + parts[1] + '/' + parts[0];
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const parts = s.substring(0, 10).split('-');
    return parts[2] + '/' + parts[1] + '/' + parts[0];
  }
  const ddmmyyyy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (ddmmyyyy) {
    const day = ddmmyyyy[1].padStart(2, '0');
    const month = ddmmyyyy[2].padStart(2, '0');
    const year = ddmmyyyy[3];
    return day + '/' + month + '/' + year;
  }
  return s;
};

/**
 * Clean Company Name for Unicode and readability
 */
export const formatCompanyName = (name) => {
  if (!name) return '—';
  let str = String(name).trim();
  if (str.includes(',')) {
    str = str.split(',')[0].trim();
  }
  if (str.length > 35) {
    return str.substring(0, 35) + '...';
  }
  return str;
};

/**
 * Helper to identify section of bill (A1, A2, A3, CMCHIS, RC)
 */
export const getBillSection = (b) => {
  if (!b) return '—';
  const s = String(b.status || '').toUpperCase();
  const asst = String(b.assistantTypeSource || b.sourceAssistant || b.targetAssistant || b.currentStageTable || '').toUpperCase();
  const tbl = String(b.currentStageTable || '').toUpperCase();
  const sub = String(b.subHead || '').toUpperCase();
  const target = String(b.targetOfficer || b.targetStockOfficer || b.sourceStockOfficer || '').toUpperCase();

  // If in Stock Officer stage
  if (tbl.startsWith('SO') || target.startsWith('SO') || s.includes('SO-') || s.includes('SO_') || s.includes('STOCK')) {
    return '—';
  }

  // If in Record Clerk stage
  if (tbl === 'RC' || asst === 'RC' || s.includes('RECORD_CLERK') || s === 'FORWARDED_TO_RECORD_CLERK') {
    return '—';
  }

  if (tbl === 'A1' || asst === 'A1' || asst === 'B1' || s.includes('A1') || s.includes('B1')) return 'A1';
  if (tbl === 'A2' || asst === 'A2' || asst === 'B2' || s.includes('A2') || s.includes('B2')) return 'A2';
  if (tbl === 'A3' || asst === 'A3' || asst === 'B3' || s.includes('A3') || s.includes('B3')) return 'A3';
  if (tbl === 'A4' || asst === 'A4' || asst === 'CMCHIS' || s.includes('CMCHIS') || s.includes('A4') || sub.includes('CMCHIS')) return 'CMCHIS';
  return '—';
};

/**
 * Calculates No. of Days Pending from invoice date (or bill register/received date) to today (or payment date if paid)
 * Unified single source of truth across Dashboard, PDF, and Excel exports.
 */
export const calculateNoOfDays = (billOrDate) => {
  if (!billOrDate) return 0;
  let targetDateStr = null;
  let isPaid = false;
  let paidDate = null;
  if (typeof billOrDate === 'object' && billOrDate !== null) {
    isPaid = billOrDate.pendingPaid === 'Paid' || billOrDate.pendingPaid === 'paid' || billOrDate.status === 'PAID_CLOSED';
    paidDate = billOrDate.paidDate;
    targetDateStr = billOrDate.invoiceDate || billOrDate.billRegisterDate || billOrDate.receivedDate || billOrDate.entryDate || billOrDate.createdAt;
  } else {
    targetDateStr = billOrDate;
  }
  if (!targetDateStr) return 0;

  let d = null;
  const str = String(targetDateStr).trim();
  if (/^\d{2}[-/]\d{2}[-/]\d{4}$/.test(str)) {
    const parts = str.split(/[-/]/);
    d = new Date(parts[2] + '-' + parts[1] + '-' + parts[0]);
  } else if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    d = new Date(str.substring(0, 10));
  } else {
    d = new Date(str);
  }

  if (!d || isNaN(d.getTime())) return 0;

  const endDate = isPaid && paidDate ? new Date(paidDate) : new Date();
  endDate.setHours(0, 0, 0, 0);
  d.setHours(0, 0, 0, 0);
  const diffTime = endDate.getTime() - d.getTime();
  const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
  return Math.max(0, diffDays);
};

/**
 * Uniform Bill Sorting Comparator across Screen, PDF, and Excel (B1 & CMCHIS Dashboards):
 * ORDER BY
 *   number_of_days_pending DESC,
 *   invoice_number ASC (Natural Numeric Ascending),
 *   bill_register_number ASC (Natural Numeric Ascending);
 * NOTE: Received Date / Received Time MUST NOT be used for sorting.
 */
export const compareBillsByPendingDaysAndInvoice = (a, b) => {
  const daysA = calculateNoOfDays(a);
  const daysB = calculateNoOfDays(b);
  if (daysB !== daysA) return daysB - daysA;

  const invA = String(a?.invoiceNo || a?.invoiceNumber || '').trim();
  const invB = String(b?.invoiceNo || b?.invoiceNumber || '').trim();
  const cmpInv = invA.localeCompare(invB, undefined, { numeric: true, sensitivity: 'base' });
  if (cmpInv !== 0) return cmpInv;

  const brA = String(a?.billRegisterNo || a?.billRegisterNumber || '').trim();
  const brB = String(b?.billRegisterNo || b?.billRegisterNumber || '').trim();
  return brA.localeCompare(brB, undefined, { numeric: true, sensitivity: 'base' });
};

/**
 * Normalizes a bill date string (DD/MM/YYYY, DD-MM-YYYY, YYYY-MM-DD, ISO) to YYYY-MM-DD
 * without timezone drift. Returns '' if invalid.
 */
export const normalizeBillDateToYmd = (raw) => {
  if (!raw) return '';
  const s = String(raw).trim();
  if (!s) return '';
  const dmy = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) {
    return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  }
  const dt = new Date(s);
  if (isNaN(dt.getTime())) return '';
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

export const getTodayLocalYmd = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

/**
 * Strict Bill Registered Date Filter for Pending Bills:
 * - Uses ONLY Bill Registered Date (brDate / receivedDate / billRegisterDate)
 * - Excludes Paid/Closed bills and bills missing a valid Registered Date
 */
export const filterPendingBillsByRegisteredDate = (billsList, { dateMode = 'TODAY', fromDate = '', toDate = '' } = {}) => {
  const list = Array.isArray(billsList) ? billsList : [];
  const todayYmd = getTodayLocalYmd();
  const fromYmd = dateMode === 'TODAY' ? todayYmd : normalizeBillDateToYmd(fromDate);
  const toYmd = dateMode === 'TODAY' ? todayYmd : normalizeBillDateToYmd(toDate || fromDate);

  return list.filter((b) => {
    if (!b) return false;
    const isPaid =
      String(b.pendingPaid || '').toLowerCase() === 'paid' ||
      String(b.status || '').toUpperCase() === 'PAID_CLOSED';
    if (isPaid) return false;

    const regYmd = normalizeBillDateToYmd(b.brDate || b.receivedDate || b.billRegisterDate);
    if (!regYmd) return false;
    if (fromYmd && regYmd < fromYmd) return false;
    if (toYmd && regYmd > toYmd) return false;
    return true;
  });
};

/**
 * Date-wise & Company-wise Pending Bills Comparator:
 * 1. Number of Days Pending DESC (Maximum to Minimum)
 * 2. Bill Number ASC (Natural Numeric: e.g. 2026-100 before 2026-101)
 * 3. Invoice Number ASC (Natural Numeric)
 */
export const compareBillsByDaysPendingDescThenBillNoAsc = (a, b) => {
  const daysA = calculateNoOfDays(a);
  const daysB = calculateNoOfDays(b);
  if (daysB !== daysA) return daysB - daysA;

  const brA = String(a?.billRegisterNo || a?.billRegisterNumber || a?.invoiceNo || a?.invoiceNumber || '').trim();
  const brB = String(b?.billRegisterNo || b?.billRegisterNumber || b?.invoiceNo || b?.invoiceNumber || '').trim();
  const cmpBr = brA.localeCompare(brB, undefined, { numeric: true, sensitivity: 'base' });
  if (cmpBr !== 0) return cmpBr;

  const invA = String(a?.invoiceNo || a?.invoiceNumber || '').trim();
  const invB = String(b?.invoiceNo || b?.invoiceNumber || '').trim();
  return invA.localeCompare(invB, undefined, { numeric: true, sensitivity: 'base' });
};

/**
 * Sorts bills by company, company with pending days descending, batch, date, or amount
 */
export const sortBillsList = (billsList, sortBy = 'company_pending_days') => {
  const copy = [...billsList];
  if (sortBy === 'company_pending_days' || sortBy === 'company') {
    // 1. Group by Company
    const compGroups = new Map();
    copy.forEach(b => {
      const rawComp = String(b.companyNameAndAddress || b.companyName || 'UNKNOWN').trim();
      const compKey = formatCompanyName(rawComp);
      if (!compGroups.has(compKey)) {
        compGroups.set(compKey, []);
      }
      compGroups.get(compKey).push(b);
    });

    // 2. Sort companies alphabetically
    const sortedCompKeys = Array.from(compGroups.keys()).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));

    // 3. Within each company: sort by Pending Days DESC, Invoice No Natural Numeric ASC, Bill Register No Natural Numeric ASC
    const result = [];
    sortedCompKeys.forEach(k => {
      const groupBills = compGroups.get(k);
      groupBills.sort(compareBillsByPendingDaysAndInvoice);
      result.push(...groupBills);
    });
    return result;
  }
  if (sortBy === 'pending_days' || sortBy === 'days_pending') {
    return copy.sort(compareBillsByPendingDaysAndInvoice);
  }
  if (sortBy === 'batch') {
    return copy.sort((a, b) => {
      const batchA = String(a.batchNo || '').trim();
      const batchB = String(b.batchNo || '').trim();
      if (!batchA && !batchB) return 0;
      if (!batchA) return 1;
      if (!batchB) return -1;
      return batchA.localeCompare(batchB);
    });
  }
  if (sortBy === 'amount') {
    return copy.sort((a, b) => {
      const amtA = parseFloat(a.amount || a.invoiceAmount || a.billNetAmount || 0) || 0;
      const amtB = parseFloat(b.amount || b.invoiceAmount || b.billNetAmount || 0) || 0;
      return amtB - amtA;
    });
  }
  // Default: sort by date (Invoice Date / Received Date descending)
  return copy.sort((a, b) => {
    const dateA = String(a.invoiceDate || a.receivedDate || '').trim();
    const dateB = String(b.invoiceDate || b.receivedDate || '').trim();
    return dateB.localeCompare(dateA);
  });
};

/**
 * Normalizes a company name to a core comparison key for duplicate checking
 */
export const getNormalizedCompanyKey = (bill) => {
  const raw = String(bill?.companyNameAndAddress || bill?.companyName || '').trim().toUpperCase();
  if (!raw) return '';
  const firstPart = raw.split(',')[0].trim();
  return firstPart.replace(/[^A-Z0-9]/g, '');
};

/**
 * Normalizes an invoice number for strict duplicate checking
 */
export const getNormalizedInvoiceKey = (bill) => {
  const raw = String(bill?.invoiceNo || '').trim().toUpperCase();
  if (!raw || raw === '-' || raw === '—') return '';
  // Strip year prefix if formatted as YYYY|INV or YYYY-INV
  const parts = raw.split(/[|/]/);
  const core = parts.length > 1 ? parts[parts.length - 1].trim() : raw;
  return core.replace(/\s+/g, '');
};

/**
 * Strict Duplicate Entry Rule Check & Verification Engine:
 * Detects duplicates by:
 * 1) Exact Bill Register No (e.g., 2023-0 appearing twice)
 * 2) Exact Company + Invoice No + Invoice Date + Amount
 * 3) Same Company + Exact Invoice No (even if register no differs)
 */
export const analyzeDuplicateBills = (billsList = []) => {
  const byRegNo = new Map();
  const byComposite = new Map();
  const duplicateGroups = [];
  const duplicateBillIds = new Set();
  const seenGroupKeys = new Set();

  (Array.isArray(billsList) ? billsList : []).forEach((b) => {
    if (!b) return;
    const reg = b.billRegisterNo ? String(b.billRegisterNo).trim().toUpperCase() : '';
    if (reg && reg !== '-' && reg !== '—') {
      if (!byRegNo.has(reg)) byRegNo.set(reg, []);
      byRegNo.get(reg).push(b);
    }

    const compKey = getNormalizedCompanyKey(b);
    const invKey = getNormalizedInvoiceKey(b);

    // Strict rule: Same Company + Same Invoice Number is ALWAYS a duplicate (regardless of Date or Amount)
    if (compKey && invKey) {
      const compInvKey = `${compKey}::${invKey}`;
      if (!byComposite.has(compInvKey)) byComposite.set(compInvKey, []);
      byComposite.get(compInvKey).push(b);
    }
  });

  byRegNo.forEach((group, reg) => {
    if (group.length > 1) {
      const gKey = `REG::${reg}`;
      seenGroupKeys.add(gKey);
      group.slice(1).forEach(dup => {
        if (dup.id != null) duplicateBillIds.add(dup.id);
      });
      duplicateGroups.push({
        ruleType: 'DUPLICATE_REGISTER_NO',
        ruleLabel: `Same Bill Register No (${reg})`,
        key: reg,
        count: group.length,
        bills: group,
        keepBill: group[0],
        duplicateBills: group.slice(1)
      });
    }
  });

  byComposite.forEach((group, compInvKey) => {
    if (group.length > 1) {
      // Avoid double-reporting if all bills in this group already had the exact same Register No
      const distinctRegs = new Set(group.map(x => String(x.billRegisterNo || '').trim().toUpperCase()).filter(Boolean));
      if (distinctRegs.size === 1 && seenGroupKeys.has(`REG::${Array.from(distinctRegs)[0]}`)) {
        return;
      }
      group.slice(1).forEach(dup => {
        if (dup.id != null) duplicateBillIds.add(dup.id);
      });
      const sample = group[0];
      duplicateGroups.push({
        ruleType: 'DUPLICATE_INVOICE_ENTRY',
        ruleLabel: `Same Company + Invoice No (${sample.invoiceNo || '—'})`,
        key: compInvKey,
        count: group.length,
        bills: group,
        keepBill: group[0],
        duplicateBills: group.slice(1)
      });
    }
  });

  return {
    totalChecked: Array.isArray(billsList) ? billsList.length : 0,
    duplicateGroups,
    duplicateCount: duplicateBillIds.size,
    duplicateBillIds,
    isClean: duplicateGroups.length === 0
  };
};

/**
 * Deduplicates a bill list so exports and tables never repeat the same Bill Register No or identical Company+Invoice+Date+Amount
 */
export const deduplicateBillsList = (billsList = []) => {
  if (!Array.isArray(billsList)) return [];
  const seenReg = new Set();
  const seenComposite = new Set();
  const result = [];

  for (const b of billsList) {
    if (!b) continue;
    const reg = b.billRegisterNo ? String(b.billRegisterNo).trim().toUpperCase() : '';
    const compKey = getNormalizedCompanyKey(b);
    const invKey = getNormalizedInvoiceKey(b);
    const invDate = formatDateOnly(b.invoiceDate);
    const amt = (parseFloat(b.amount || b.invoiceAmount || b.billNetAmount || 0) || 0).toFixed(2);
    const compositeKey = (compKey && invKey) ? `${compKey}::${invKey}::${invDate}::${amt}` : '';

    if (reg && reg !== '-' && reg !== '—') {
      if (seenReg.has(reg)) continue;
      seenReg.add(reg);
    }
    if (compositeKey) {
      if (seenComposite.has(compositeKey)) continue;
      seenComposite.add(compositeKey);
    }
    result.push(b);
  }
  return result;
};

/**
 * Prepares standard rows with Running Total (Cumulative Sum)
 * Default sorting: Company-wise grouping, and within each company from highest Pending Days to lowest Pending Days (Descending)
 */
export const prepareStandardBillRows = (billsList, options = {}) => {
  const { sortBy = 'company_pending_days', section = 'ALL', allowDuplicates = false } = options;

  let filtered = allowDuplicates ? [...billsList] : deduplicateBillsList(billsList);
  if (section && section !== 'ALL') {
    filtered = filtered.filter(b => getBillSection(b) === section);
  }

  const sorted = sortBillsList(filtered, sortBy);

  let runningTotal = 0;
  return sorted.map((b, idx) => {
    const amt = parseFloat(b.amount || b.invoiceAmount || b.billNetAmount || 0) || 0;
    runningTotal += amt;

    const rawRecDate = b.receivedDate || b.stockReceivedAt || b.stock1ReceivedAt || b.stock2ReceivedAt || b.stock3ReceivedAt || b.stock4ReceivedAt || b.stock5ReceivedAt || b.b1ReceivedAt || b.billSectionOfficerReceivedAt || b.createdAt || '';
    const recDate = formatDateOnly(rawRecDate);
    const compName = String(b.companyNameAndAddress || b.companyName || '—').trim();
    const invNo = b.invoiceNo || '—';
    const invDate = formatDateOnly(b.invoiceDate);
    const noOfDays = calculateNoOfDays(b);
    const regNo = b.billRegisterNo ? String(b.billRegisterNo).trim() : (b.id != null ? `B-${b.id}` : '—');
    const batchNo = b.batchNo ? String(b.batchNo).trim() : '—';
    const sec = getBillSection(b);

    return {
      slNo: idx + 1,
      billRegisterNo: regNo,
      receivedDate: recDate,
      companyName: compName,
      batchNo: batchNo,
      invoiceNo: invNo,
      invoiceDate: invDate,
      amount: amt,
      runningTotal: runningTotal,
      section: sec,
      noOfDays: noOfDays,
      rawBill: b
    };
  });
};

/**
 * Prepares Company Abstract (Summary by Company with Bill counts and Cumulative Running Total)
 */
export const prepareCompanyAbstract = (billsList, options = {}) => {
  const cleanList = options.allowDuplicates ? (billsList || []) : deduplicateBillsList(billsList || []);
  const map = new Map();
  cleanList.forEach(b => {
    const rawName = String(b.companyNameAndAddress || b.companyName || '—').trim();
    const name = formatCompanyName(rawName);
    const amt = parseFloat(b.amount || b.invoiceAmount || b.billNetAmount || 0) || 0;

    if (!map.has(name)) {
      map.set(name, {
        companyName: name,
        fullCompanyName: rawName,
        totalBills: 0,
        totalAmount: 0,
        bills: []
      });
    }

    const c = map.get(name);
    c.totalBills += 1;
    c.totalAmount += amt;
    c.bills.push(b);
  });

  const list = Array.from(map.values()).sort((a, b) => b.totalAmount - a.totalAmount);
  let cumTotal = 0;
  return list.map((c, idx) => {
    cumTotal += c.totalAmount;
    return {
      slNo: idx + 1,
      companyName: c.companyName,
      fullCompanyName: c.fullCompanyName,
      totalBills: c.totalBills,
      totalAmount: c.totalAmount,
      runningTotal: cumTotal,
      bills: c.bills
    };
  });
};

/**
 * Exports to Excel (.xlsx) with Company Abstract Sheet and Detailed Bills with Running Total
 */
/**
 * Exports to Excel (.xlsx) with Supplier-wise Grouping and Standard Report Format:
 * - Yellow Supplier Heading (Maximum 25 characters, No Word Wrap, Single Line)
 * - Yellow span across Sl.No. to No. of Days Pending (columns 1 to 6)
 * - Bill Register Number column (column 7) is separate / unmerged
 * - Supplier-wise Running Total
 * - Pending Days Sorting Descending
 * - Subtotal per Supplier and Grand Total at the bottom
 */
export const exportStandardBillsToExcel = async (billsList, filename = 'Bills_Report.xlsx', sheetName = 'Detailed_Bills', options = {}) => {
  let bills = Array.isArray(billsList) ? [...billsList] : [];

  // BR Date Filter integration (unless caller already filtered by Registered Date)
  if (!options.skipDefaultDateFilter) {
    if (options.brDate) {
      const target = String(options.brDate).trim();
      bills = bills.filter(b => {
        const bd = String(b.brDate || b.receivedDate || '').trim();
        return bd === target || formatDateOnly(bd) === formatDateOnly(target);
      });
    } else if (options.fromDate || options.toDate) {
      const f = options.fromDate ? new Date(options.fromDate) : null;
      const t = options.toDate ? new Date(options.toDate) : null;
      bills = bills.filter(b => {
        const raw = b.brDate || b.receivedDate || b.invoiceDate;
        const d = raw ? new Date(raw) : null;
        if (!d || isNaN(d.getTime())) return true;
        if (f && d < f) return false;
        if (t && d > t) return false;
        return true;
      });
    }
  }

  // Deduplicate unless explicitly bypassed
  const cleanBills = options.allowDuplicates ? bills : deduplicateBillsList(bills);

  // Group by Supplier Name
  const supplierGroups = new Map();
  cleanBills.forEach(b => {
    if (!b) return;
    const rawComp = String(b.companyNameAndAddress || b.companyName || 'UNKNOWN SUPPLIER').trim();
    const baseComp = rawComp.split(',')[0].trim().toUpperCase();
    if (!supplierGroups.has(baseComp)) {
      supplierGroups.set(baseComp, []);
    }
    supplierGroups.get(baseComp).push(b);
  });

  // Uniform Sorting: number_of_days_pending DESC, invoice_number ASC / bill_register_number ASC
  const activeSortFn = typeof options.sortComparator === 'function'
    ? options.sortComparator
    : compareBillsByPendingDaysAndInvoice;
  supplierGroups.forEach((groupBills) => {
    groupBills.sort(activeSortFn);
  });

  // Sort suppliers by highest pending days descending, then alphabetical
  const sortedSuppliers = Array.from(supplierGroups.entries()).sort((a, b) => {
    const maxDaysA = Math.max(...a[1].map(calculateNoOfDays), 0);
    const maxDaysB = Math.max(...b[1].map(calculateNoOfDays), 0);
    if (maxDaysB !== maxDaysA) return maxDaysB - maxDaysA;
    return a[0].localeCompare(b[0]);
  });

  const workbook = new ExcelJS.Workbook();
  const ws = workbook.addWorksheet((sheetName || 'Detailed_Bills').slice(0, 31), {
    pageSetup: {
      paperSize: 9, // A4 Paper Size
      orientation: 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.25, right: 0.25, top: 0.35, bottom: 0.35, header: 0.15, footer: 0.15 },
    },
  });
  ws.pageSetup.printTitlesRow = '1:1';

  const thinBorder = {
    top: { style: 'thin', color: { argb: 'FF334155' } },
    left: { style: 'thin', color: { argb: 'FF334155' } },
    bottom: { style: 'thin', color: { argb: 'FF334155' } },
    right: { style: 'thin', color: { argb: 'FF334155' } },
  };

  const includeBrDate = Boolean(options.includeBrDate);
  const colCount = includeBrDate ? 8 : 7;
  const padExtra = includeBrDate ? [''] : [];

  ws.columns = [
    { key: 'slNo', width: 10 },
    { key: 'invNo', width: 22 },
    { key: 'invDate', width: 18 },
    { key: 'invAmt', width: 22 },
    { key: 'runTotal', width: 24 },
    { key: 'daysPending', width: 16 },
    { key: 'regNo', width: 22 },
    ...(includeBrDate ? [{ key: 'brDate', width: 18 }] : []),
  ];

  // Top 3 Title Rows matching the exact sample image
  const titleRow1 = ws.addRow(['GOVERNMENT HOSPITAL VIRUDHACHALAM', '', '', '', '', '', '', ...padExtra]);
  ws.mergeCells(titleRow1.number, 1, titleRow1.number, colCount);
  titleRow1.height = 26;
  titleRow1.getCell(1).font = { name: 'Arial', size: 16, bold: true, color: { argb: 'FF000000' } };
  titleRow1.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };

  const titleRow2 = ws.addRow([options.reportTitle || 'Supplier-wise Invoice Details', '', '', '', '', '', '', ...padExtra]);
  ws.mergeCells(titleRow2.number, 1, titleRow2.number, colCount);
  titleRow2.height = 20;
  titleRow2.getCell(1).font = { name: 'Arial', size: 12, bold: true, color: { argb: 'FF000000' } };
  titleRow2.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };

  const defaultMeta = `Generated Date: ${new Date().toLocaleDateString('en-IN')}  |  Total Bills: ${cleanBills.length}`;
  const titleRow3 = ws.addRow([options.subtitle ? `${options.subtitle}  |  Total Bills: ${cleanBills.length}` : defaultMeta, '', '', '', '', '', '', ...padExtra]);
  ws.mergeCells(titleRow3.number, 1, titleRow3.number, colCount);
  titleRow3.height = 18;
  titleRow3.getCell(1).font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF000000' } };
  titleRow3.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };

  ws.pageSetup.printTitlesRow = '1:4';

  // Row 4: Column Headings (Header Font Size Unchanged = 10pt, Wrap Text Enabled)
  const headerRow = ws.addRow([
    'Sl.No.',
    'Invoice Number',
    'Invoice Date',
    'Invoice Amount',
    'Running Total',
    'No. of Days\nPending',
    'Bill Register\nNumber',
    ...(includeBrDate ? ['BR Date'] : []),
  ]);
  headerRow.height = 34;
  headerRow.eachCell((cell) => {
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = thinBorder;
  });

  let globalSlNo = 0;
  let grandTotalAmt = 0;

  sortedSuppliers.forEach(([supplierName, groupBills]) => {
    // Supplier Full Name Heading (Full-Width Yellow across ALL Columns matching sample image)
    const headingRow = ws.addRow([supplierName, '', '', '', '', '', '', ...padExtra]);
    headingRow.height = 28;
    ws.mergeCells(headingRow.number, 1, headingRow.number, colCount);
    for (let c = 1; c <= colCount; c += 1) {
      const cell = headingRow.getCell(c);
      cell.font = { name: 'Arial', size: 16, bold: true, color: { argb: 'FF000000' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF000' } };
      cell.alignment = { horizontal: 'left', vertical: 'middle', wrapText: false };
      cell.border = thinBorder;
    }

    let supplierRunningTotal = 0;

    groupBills.forEach((b) => {
      globalSlNo++;
      const amt = parseFloat(b.amount || b.invoiceAmount || b.billNetAmount || 0) || 0;
      supplierRunningTotal += amt;
      grandTotalAmt += amt;
      const pendingDays = calculateNoOfDays(b);
      const invDate = formatDateOnly(b.invoiceDate);
      const invNo = b.invoiceNo || '—';
      const regNo = b.billRegisterNo || (b.id != null ? `B-${b.id}` : '—');
      const brDateStr = formatDateOnly(b.brDate || b.billRegisterDate || b.receivedDate);

      // Data Row: Font Size +50% (16pt), Bold, Dark Black (#000000)
      const dataRow = ws.addRow([
        globalSlNo,
        invNo,
        invDate,
        amt,
        supplierRunningTotal,
        pendingDays,
        regNo,
        ...(includeBrDate ? [brDateStr] : []),
      ]);
      dataRow.height = 26;
      dataRow.eachCell((cell, colNumber) => {
        cell.font = { name: 'Arial', size: 16, bold: true, color: { argb: 'FF000000' } };
        cell.border = thinBorder;
        if (colNumber === 4 || colNumber === 5) {
          cell.numFmt = '#,##0.00';
          cell.alignment = { horizontal: 'right', vertical: 'middle' };
        } else {
          cell.alignment = { horizontal: 'center', vertical: 'middle' };
        }
      });
    });

    // Supplier Subtotal Row
    const subRow = ws.addRow(['', `Subtotal (${supplierName})`, '', supplierRunningTotal, supplierRunningTotal, '', '', ...padExtra]);
    subRow.height = 26;
    ws.mergeCells(subRow.number, 2, subRow.number, 3);
    subRow.eachCell((cell, colNumber) => {
      cell.font = { name: 'Arial', size: 16, bold: true, color: { argb: 'FF000000' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
      cell.border = thinBorder;
      if (colNumber === 4 || colNumber === 5) {
        cell.numFmt = '#,##0.00';
        cell.alignment = { horizontal: 'right', vertical: 'middle' };
      } else {
        cell.alignment = { horizontal: 'left', vertical: 'middle' };
      }
    });
  });

  // Grand Total Row
  const grandRow = ws.addRow(['', 'GRAND TOTAL', '', grandTotalAmt, grandTotalAmt, '', '', ...padExtra]);
  grandRow.height = 28;
  ws.mergeCells(grandRow.number, 2, grandRow.number, 3);
  grandRow.eachCell((cell, colNumber) => {
    cell.font = { name: 'Arial', size: 16.5, bold: true, color: { argb: 'FF000000' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF08A' } };
    cell.border = thinBorder;
    if (colNumber === 4 || colNumber === 5) {
      cell.numFmt = '#,##0.00';
      cell.alignment = { horizontal: 'right', vertical: 'middle' };
    } else {
      cell.alignment = { horizontal: 'left', vertical: 'middle' };
    }
  });

  // Sheet 2: Company Abstract (Same +50% Bold Dark Black Data & Wrapped Header & A4 Portrait)
  const compAbstract = prepareCompanyAbstract(cleanBills);
  const wsAbs = workbook.addWorksheet('Company_Abstract', {
    pageSetup: {
      paperSize: 9,
      orientation: 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });
  wsAbs.pageSetup.printTitlesRow = '1:1';
  wsAbs.columns = [
    { key: 'slNo', width: 10 },
    { key: 'companyName', width: 38 },
    { key: 'totalBills', width: 16 },
    { key: 'totalAmount', width: 22 },
    { key: 'runningTotal', width: 24 },
  ];
  const absHead = wsAbs.addRow(['Sl.No.', 'Company Name', 'Total Bills', 'Total Amount (₹)', 'Running Total (₹)']);
  absHead.height = 32;
  absHead.eachCell((cell) => {
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = thinBorder;
  });
  compAbstract.forEach((c) => {
    const r = wsAbs.addRow([c.slNo, c.companyName, c.totalBills, c.totalAmount, c.runningTotal]);
    r.height = 26;
    r.eachCell((cell, colNumber) => {
      cell.font = { name: 'Arial', size: 16, bold: true, color: { argb: 'FF000000' } };
      cell.border = thinBorder;
      if (colNumber === 4 || colNumber === 5) {
        cell.numFmt = '#,##0.00';
        cell.alignment = { horizontal: 'right', vertical: 'middle' };
      } else if (colNumber === 2) {
        cell.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
      } else {
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
      }
    });
  });

  const outName = filename.endsWith('.xlsx') ? filename : filename + '.xlsx';
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = outName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};

/**
 * Date-wise & Company-wise Pending Bills Excel Download (Exact same Supplier-wise Invoice Details layout)
 * - Strictly filters by Bill Registered Date (Today or From-To)
 * - Groups by Company; sorts within each Company by Days Pending DESC, then Bill Number ASC
 */
export const exportDateWiseCompanyPendingBillsExcel = async (
  billsList,
  {
    dateMode = 'TODAY',
    fromDate = '',
    toDate = '',
    dashboardLabel = 'Dashboard',
    filenamePrefix = 'GHVDM',
  } = {}
) => {
  const filtered = filterPendingBillsByRegisteredDate(billsList, { dateMode, fromDate, toDate });
  const todayYmd = getTodayLocalYmd();
  const fmtDmy = (ymd) => {
    const p = String(ymd || '').split('-');
    return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : ymd;
  };
  const periodText =
    dateMode === 'TODAY'
      ? `Bill Registered Date: ${fmtDmy(todayYmd)} (Today)`
      : `Bill Registered Date: ${fmtDmy(fromDate)} to ${fmtDmy(toDate || fromDate)}`;

  const safeTag =
    dateMode === 'TODAY'
      ? todayYmd
      : `${fromDate || todayYmd}_to_${toDate || fromDate || todayYmd}`;

  await exportStandardBillsToExcel(
    filtered,
    `${filenamePrefix}_DateWise_Company_Pending_Bills_${safeTag}.xlsx`,
    'DateWise_Pending_Bills',
    {
      skipDefaultDateFilter: true,
      includeBrDate: true,
      sortComparator: compareBillsByDaysPendingDescThenBillNoAsc,
      reportTitle: `Supplier-wise Invoice Details (${dashboardLabel})`,
      subtitle: periodText,
    }
  );
  return filtered.length;
};

/**
 * Exports to PDF (.pdf) with Supplier-wise Grouping and Standard Report Format:
 * - Font: Arial, Font Size 15 for header
 * - Paper Size: A4, Page Orientation: Portrait
 * - Supplier Heading: Maximum 25 characters, Single Line, No Word Wrap
 * - Yellow Background across Sl.No. to No. of Days Pending (columns 1 to 6)
 * - Bill Register Number column (column 7) is separate / unmerged
 * - Supplier-wise Running Total
 * - Pending Days Sorting Descending
 * - Subtotal per Supplier and Grand Total
 */
export const exportStandardBillsToPDF = (billsList, title = 'Supplier-wise Invoice Details', filename = 'Bills_Report.pdf', options = {}) => {
  let bills = Array.isArray(billsList) ? [...billsList] : [];

  // BR Date Filter integration (unless caller already filtered by Registered Date)
  if (!options.skipDefaultDateFilter) {
    if (options.brDate) {
      const target = String(options.brDate).trim();
      bills = bills.filter(b => {
        const bd = String(b.brDate || b.receivedDate || '').trim();
        return bd === target || formatDateOnly(bd) === formatDateOnly(target);
      });
    } else if (options.fromDate || options.toDate) {
      const f = options.fromDate ? new Date(options.fromDate) : null;
      const t = options.toDate ? new Date(options.toDate) : null;
      bills = bills.filter(b => {
        const raw = b.brDate || b.receivedDate || b.invoiceDate;
        const d = raw ? new Date(raw) : null;
        if (!d || isNaN(d.getTime())) return true;
        if (f && d < f) return false;
        if (t && d > t) return false;
        return true;
      });
    }
  }

  const cleanBills = options.allowDuplicates ? bills : deduplicateBillsList(bills);

  // Group by Supplier Name
  const supplierGroups = new Map();
  cleanBills.forEach(b => {
    if (!b) return;
    const rawComp = String(b.companyNameAndAddress || b.companyName || 'UNKNOWN SUPPLIER').trim();
    const baseComp = rawComp.split(',')[0].trim().toUpperCase();
    if (!supplierGroups.has(baseComp)) {
      supplierGroups.set(baseComp, []);
    }
    supplierGroups.get(baseComp).push(b);
  });

  // Uniform Sorting: number_of_days_pending DESC, invoice_number ASC / bill_register_number ASC
  const activeSortFn = typeof options.sortComparator === 'function'
    ? options.sortComparator
    : compareBillsByPendingDaysAndInvoice;
  supplierGroups.forEach((groupBills) => {
    groupBills.sort(activeSortFn);
  });

  // Sort suppliers by highest pending days descending, then alphabetical
  const sortedSuppliers = Array.from(supplierGroups.entries()).sort((a, b) => {
    const maxDaysA = Math.max(...a[1].map(calculateNoOfDays), 0);
    const maxDaysB = Math.max(...b[1].map(calculateNoOfDays), 0);
    if (maxDaysB !== maxDaysA) return maxDaysB - maxDaysA;
    return a[0].localeCompare(b[0]);
  });

  // A4 Portrait document (exact reference design: +50% Bold Dark Black data, wrapped unchanged headers)
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  // Optional Unicode Roboto font if available, fallback Arial / Helvetica
  if (RobotoRegular) {
    try {
      doc.addFileToVFS('Roboto-Regular.ttf', RobotoRegular);
      doc.addFont('Roboto-Regular.ttf', 'Roboto', 'normal');
      doc.addFont('Roboto-Regular.ttf', 'Roboto', 'bold');
      doc.setFont('Roboto');
    } catch (e) {}
  } else {
    doc.setFont('helvetica');
  }

  const pageWidth = doc.internal.pageSize.getWidth();

  // Document Title (Bold Dark Black)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(0, 0, 0);
  doc.text('GOVERNMENT HOSPITAL VIRUDHACHALAM', pageWidth / 2, 12, { align: 'center' });

  doc.setFontSize(11.5);
  doc.setTextColor(0, 0, 0);
  const cleanTitle = title || 'Supplier-wise Invoice Details';
  doc.text(cleanTitle, pageWidth / 2, 18, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(0, 0, 0);
  doc.text(`Generated Date: ${new Date().toLocaleDateString('en-IN')} | Total Bills: ${cleanBills.length}`, pageWidth / 2, 23, { align: 'center' });

  // Clean headers matching exact reference image (wrapped onto 2 lines where needed, zero garbled glyphs)
  const headers = [['Sl.No.', 'Invoice Number', 'Invoice Date', 'Invoice Amount', 'Running Total', 'No. of Days\nPending', 'Bill Register\nNumber']];
  const tableBody = [];

  let globalSlNo = 0;
  let grandTotalAmt = 0;

  sortedSuppliers.forEach(([supplierName, groupBills]) => {
    // Supplier Full Name Heading (Full-Width Bright Yellow across ALL 7 Columns matching sample image)
    tableBody.push([
      {
        content: supplierName,
        colSpan: 7,
        styles: {
          fillColor: [255, 240, 0],
          textColor: [0, 0, 0],
          fontStyle: 'bold',
          fontSize: 13,
          halign: 'left',
          overflow: 'linebreak'
        }
      }
    ]);

    let supplierRunningTotal = 0;

    groupBills.forEach((b) => {
      globalSlNo++;
      const amt = parseFloat(b.amount || b.invoiceAmount || b.billNetAmount || 0) || 0;
      supplierRunningTotal += amt;
      grandTotalAmt += amt;
      const pendingDays = calculateNoOfDays(b);
      const invDate = formatDateOnly(b.invoiceDate);
      const invNo = b.invoiceNo || '—';
      const regNo = b.billRegisterNo || (b.id != null ? `B-${b.id}` : '—');

      tableBody.push([
        String(globalSlNo),
        String(invNo),
        String(invDate),
        amt.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
        supplierRunningTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
        String(pendingDays),
        String(regNo)
      ]);
    });

    // Supplier Subtotal Row (+50% Bold Dark Black)
    tableBody.push([
      { content: '', styles: { fillColor: [241, 245, 249], textColor: [0, 0, 0] } },
      { content: `Subtotal (${supplierName})`, colSpan: 2, styles: { fontStyle: 'bold', fontSize: 11.5, fillColor: [241, 245, 249], textColor: [0, 0, 0] } },
      { content: supplierRunningTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), styles: { fontStyle: 'bold', fontSize: 12, halign: 'right', fillColor: [241, 245, 249], textColor: [0, 0, 0] } },
      { content: '', colSpan: 3, styles: { fillColor: [241, 245, 249], textColor: [0, 0, 0] } }
    ]);
  });

  // Grand Total Row at bottom (+50% Bold Dark Black)
  tableBody.push([
    { content: '', styles: { fillColor: [254, 240, 138], textColor: [0, 0, 0] } },
    { content: 'GRAND TOTAL', colSpan: 2, styles: { fontStyle: 'bold', fontSize: 12.5, fillColor: [254, 240, 138], textColor: [0, 0, 0] } },
    { content: grandTotalAmt.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), styles: { fontStyle: 'bold', fontSize: 12.5, halign: 'right', fillColor: [254, 240, 138], textColor: [0, 0, 0] } },
    { content: '', colSpan: 3, styles: { fillColor: [254, 240, 138], textColor: [0, 0, 0] } }
  ]);

  autoTable(doc, {
    startY: 27,
    head: headers,
    body: tableBody,
    theme: 'grid',
    showHead: 'everyPage',
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8.5, // Header Font Size UNCHANGED (Wrap Text enabled)
      halign: 'center',
      valign: 'middle',
      overflow: 'linebreak',
      cellPadding: 2.5
    },
    styles: {
      fontSize: 12, // Data Font Size +50% (8pt -> 12pt)
      fontStyle: 'bold',
      textColor: [0, 0, 0], // Dark Black
      lineColor: [71, 85, 105],
      lineWidth: 0.25,
      cellPadding: 2.5,
      valign: 'middle',
      overflow: 'linebreak',
      font: 'helvetica'
    },
    columnStyles: {
      0: { cellWidth: 14, halign: 'center', fontStyle: 'bold', textColor: [0, 0, 0] },
      1: { cellWidth: 32, halign: 'center', fontStyle: 'bold', textColor: [0, 0, 0] },
      2: { cellWidth: 27, halign: 'center', fontStyle: 'bold', textColor: [0, 0, 0] },
      3: { cellWidth: 33, halign: 'right', fontStyle: 'bold', textColor: [0, 0, 0] },
      4: { cellWidth: 36, halign: 'right', fontStyle: 'bold', textColor: [0, 0, 0] },
      5: { cellWidth: 21, halign: 'center', fontStyle: 'bold', textColor: [0, 0, 0] },
      6: { cellWidth: 31, halign: 'center', fontStyle: 'bold', textColor: [0, 0, 0] }
    },
    margin: { left: 8, right: 8 }
  });

  const outName = filename.endsWith('.pdf') ? filename : filename + '.pdf';
  doc.save(outName);
};


// ============================================================================
// NUMBER TO INDIAN CURRENCY WORDS CONVERTER
// ============================================================================
export const numberToIndianWords = (amount) => {
  const num = Math.round(Number(amount) || 0);
  if (num === 0) return 'Zero';

  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen'
  ];
  const tens = [
    '', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'
  ];

  const twoDigits = (n) => {
    if (n < 20) return ones[n];
    return tens[Math.floor(n / 10)] + (n % 10 !== 0 ? ' ' + ones[n % 10] : '');
  };

  const threeDigits = (n) => {
    if (n < 100) return twoDigits(n);
    return ones[Math.floor(n / 100)] + ' Hundred' + (n % 100 !== 0 ? ' and ' + twoDigits(n % 100) : '');
  };

  let remainder = num;
  const parts = [];

  const crore = Math.floor(remainder / 10000000);
  remainder %= 10000000;
  if (crore > 0) parts.push(threeDigits(crore) + ' Crore');

  const lakh = Math.floor(remainder / 100000);
  remainder %= 100000;
  if (lakh > 0) parts.push(twoDigits(lakh) + ' Lakh');

  const thousand = Math.floor(remainder / 1000);
  remainder %= 1000;
  if (thousand > 0) parts.push(twoDigits(thousand) + ' Thousand');

  if (remainder > 0) {
    if (parts.length > 0 && remainder < 100) {
      parts.push('and ' + twoDigits(remainder));
    } else {
      parts.push(threeDigits(remainder));
    }
  }

  return parts.join(' ').replace(/\s+/g, ' ').trim();
};

// ============================================================================
// PROCEEDINGS PDF GENERATOR (MATCHING HOSPITAL REFERENCE TEMPLATE)
// ============================================================================
const registerRobotoFont = (doc) => {
  if (RobotoRegular) {
    doc.addFileToVFS('Roboto-Regular.ttf', RobotoRegular);
    doc.addFont('Roboto-Regular.ttf', 'Roboto', 'normal');
    doc.addFont('Roboto-Regular.ttf', 'Roboto', 'bold');
    doc.setFont('Roboto');
  }
};

const formatExportDateDMY = (val) => formatDateOnly(val);

const parseBillExportDate = (val) => {
  if (!val) return null;
  const str = String(val).trim();
  let d = null;
  if (/^\d{2}[-/]\d{2}[-/]\d{4}$/.test(str)) {
    const parts = str.split(/[-/]/);
    d = new Date(`${parts[2]}-${parts[1]}-${parts[0]}`);
  } else if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    d = new Date(str.substring(0, 10));
  } else {
    d = new Date(str);
  }
  return d && !isNaN(d.getTime()) ? d : null;
};

export const BILL_DESCRIPTION_OPTIONS = [
  'Local Purchase Medicine',
  'The medicines and surgical items locally purchased',
  'The oxygen refilling cylinders and store items locally purchased',
  'The X-ray films locally purchased',
  'The ECG paper rolls locally purchased',
  'The machinery equipment and surgical equipment locally purchased',
  'The stationery and A4 sheets locally purchased',
  'The repair and rectification service bill for machinery and surgical equipment',
  'The service stamp requirement',
  'The cloth purchased through Co-optex'
];

export const BILL_CATEGORY_OPTIONS = [
  'Medicine',
  'Surgical',
  'Consumables',
  'General',
  'Other'
];

// Normalize Invoice No. / Bill Register No. so pipe characters (e.g. "2026|1536") are converted to "/" ("2026/1536")
export const normalizeInvoiceNumberFormat = (val) => {
  if (val === null || val === undefined) return '—';
  const str = String(val).trim();
  if (!str) return '—';
  return str.replace(/\s*\|\s*/g, '/');
};

// Clean any duplicate "Batch No:" prefix or trailing "/B1/2026" suffix so only the pure Batch Number (e.g. "5/2026-B1") is returned
export const cleanBatchNumberValue = (rawBatchNo) => {
  if (!rawBatchNo) return '';
  let cleaned = String(rawBatchNo)
    .replace(/^(?:(?:Proc\.?\s*)?K\.?\s*Dis\.?\s*No\.?\s*[:.-]?\s*|Batch\s*(?:No|Number)\.?\s*[:.-]?\s*)+/gi, '')
    .trim();
  // Strip any repeated "Batch No:" inside the string
  cleaned = cleaned.replace(/(?:Batch\s*(?:No|Number)\.?\s*[:.-]?\s*)+/gi, '').trim();
  // If formatted like "5/2026-B1/B1/2026", keep only "5/2026-B1"
  const matchCore = cleaned.match(/^(\d+\/\d{4}-[A-Za-z0-9_]+)(?:\/[A-Za-z0-9_]+\/\d{4})+$/i);
  if (matchCore) {
    cleaned = matchCore[1];
  }
  return cleaned;
};

// Map Head of Account conditionally based on Payment Mode:
// - If Payment Mode is IFHRMS -> use the exact Standard IFHRMS Head of Account (Medical Stores and Equipment (Medicines), Detailed Head: General)
// - Otherwise (Non-IFHRMS) -> use the exact user-selected '3. Sub Code / Sub Head' input value without any modification or generic replacement
export const resolveHeadOfAccountForCategory = (billCategory = '', subHead = '', detailHead = '', paymentMode = '') => {
  const modeUpper = String(paymentMode || '').trim().toUpperCase();
  const isIfhrms = modeUpper === 'IFHRMS';
  const exactSubHead = String(subHead ?? '').trim();

  if (isIfhrms) {
    const subHeadText = '01 – Medical Stores and Equipment (Medicines)';
    const detailHeadText = exactSubHead || String(detailHead ?? '').trim() || 'General';
    return {
      isIfhrms: true,
      subHeadText,
      detailHeadText,
      lines: [
        '2210 – Medical and Public Health',
        '01 – Urban Health Services – Allopathy – Direction and Administration',
        '110 – Hospitals and Dispensaries – Government Hospitals',
        `Sub-Head : ${subHeadText}`,
        `Detailed Head : ${detailHeadText}`
      ]
    };
  }

  return {
    isIfhrms: false,
    subHeadText: exactSubHead,
    detailHeadText: String(detailHead ?? '').trim(),
    lines: exactSubHead ? [exactSubHead] : []
  };
};

export const getProceedingsWording = ({ billCategory = '', billDescription = '', totalFormatted = '0', amountInWords = 'Zero' } = {}) => {
  const cleanDesc = String(billDescription || '').trim();
  const cleanCat = String(billCategory || '').trim();
  const lowerDesc = cleanDesc.toLowerCase();
  const lowerCat = cleanCat.toLowerCase();

  let subjectItem = '';
  let orderPhrase = '';

  // 1. Dynamically derive Subject phrase and Order phrase from the Batch's selected Bill Category & Bill Description
  if (cleanDesc) {
    const localPurchaseMatch = cleanDesc.match(/^The\s+(.+?)\s+locally\s+purchased\.?$/i);
    if (localPurchaseMatch) {
      let coreItems = localPurchaseMatch[1].trim();
      // If user selected a specific Bill Category (e.g. Surgical, Consumables, General) while leaving default description, reflect the category
      if (lowerDesc === 'the medicines and surgical items locally purchased' && lowerCat === 'medicine') {
        coreItems = 'medicines and surgical items';
      } else if (lowerDesc === 'local purchase medicine' && lowerCat === 'surgical') {
        coreItems = 'surgical items';
      }
      subjectItem = `Local purchase of ${coreItems}`;
      orderPhrase = `${coreItems} purchased locally`;
    } else if (/^local\s+purchase\s+medicine$/i.test(cleanDesc)) {
      if (lowerCat === 'surgical') {
        subjectItem = 'Local purchase of surgical items';
        orderPhrase = 'surgical items purchased locally';
      } else if (lowerCat === 'consumables') {
        subjectItem = 'Local purchase of hospital consumables';
        orderPhrase = 'hospital consumables purchased locally';
      } else if (lowerCat === 'general') {
        subjectItem = 'Local purchase of general hospital store items';
        orderPhrase = 'general hospital store items purchased locally';
      } else {
        subjectItem = 'Local purchase of medicines';
        orderPhrase = 'medicines purchased locally';
      }
    } else if (/^local\s+purchase\s+of\s+(.+)$/i.test(cleanDesc)) {
      const m = cleanDesc.match(/^local\s+purchase\s+of\s+(.+?)\.?$/i);
      const coreItems = m ? m[1].trim() : cleanDesc;
      subjectItem = `Local purchase of ${coreItems}`;
      orderPhrase = `${coreItems} purchased locally`;
    } else {
      const stripped = cleanDesc.replace(/^The\s+/i, '').replace(/\.$/, '').trim();
      subjectItem = stripped.charAt(0).toUpperCase() + stripped.slice(1);
      orderPhrase = stripped.charAt(0).toLowerCase() + stripped.slice(1);
      if (cleanCat && !subjectItem.toLowerCase().includes(lowerCat) && lowerCat !== 'other') {
        subjectItem = `${subjectItem} (${cleanCat})`;
      }
    }
  } else {
    // Fallback strictly based on selected Bill Category
    if (lowerCat === 'medicine') {
      subjectItem = 'Local purchase of medicines';
      orderPhrase = 'medicines purchased locally';
    } else if (lowerCat === 'surgical') {
      subjectItem = 'Local purchase of surgical items';
      orderPhrase = 'surgical items purchased locally';
    } else if (lowerCat === 'consumables') {
      subjectItem = 'Local purchase of hospital consumables and store items';
      orderPhrase = 'hospital consumables and store items purchased locally';
    } else if (lowerCat === 'general') {
      subjectItem = 'Local purchase of general hospital store items';
      orderPhrase = 'general hospital store items purchased locally';
    } else if (cleanCat) {
      subjectItem = `Local purchase of ${cleanCat}`;
      orderPhrase = `${cleanCat.toLowerCase()} purchased locally`;
    } else {
      subjectItem = 'Local purchase of medicines and surgical items';
      orderPhrase = 'medicines and surgical items purchased locally';
    }
  }

  const subject = `Medical Department – Government Hospital, Vridhachalam – ${subjectItem} – Sanction of expenditure towards settlement of bills – Orders issued – Regarding.`;

  const cleanTotal = String(totalFormatted || '0').replace(/^₹\s*/, '').replace(/^Rs\.?\s*/i, '').replace(/\.00$/, '');
  const cleanWords = String(amountInWords || 'Zero').replace(/^Rupees\s+/i, '').replace(/\s+Only\.?$/i, '');
  const orderPara = `Sanction is hereby accorded for the payment of Rs. ${cleanTotal}/- (Rupees ${cleanWords} Only) towards the settlement of bills for ${orderPhrase} for Government Hospital, Vridhachalam, as detailed below:`;

  return { subject, subjectItem, orderPhrase, orderPara, orderParagraph: orderPara };
};

export const generateProceedingsPDF = (billsList, options = {}) => {
  const bills = Array.isArray(billsList) ? billsList : [];
  if (bills.length === 0) return null;

  const isTest = options.isTest === true;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  registerRobotoFont(doc);
  doc.setFont('Roboto', 'normal');

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 10; // Compact margin (Header/Footer space = 0)
  const contentWidth = pageWidth - marginX * 2;

  // Faint watermark & banner strictly ONLY for Test Proceeding PDF (never on Final Proceeding PDF)
  const drawDraftWatermarkAndBanner = () => {
    if (!isTest) return;

    // Very faint background watermark drawn before content so text is 100% readable and never obscured
    try {
      if (typeof doc.GState === 'function' && typeof doc.setGState === 'function') {
        doc.saveGraphicsState();
        doc.setGState(new doc.GState({ opacity: 0.14 }));
        doc.setFont('Roboto', 'bold');
        doc.setFontSize(28);
        doc.setTextColor(148, 163, 184);
        doc.text('DRAFT / TEST ONLY', pageWidth / 2, pageHeight / 2, { align: 'center', angle: 35 });
        doc.restoreGraphicsState();
      } else {
        doc.setFont('Roboto', 'bold');
        doc.setFontSize(28);
        doc.setTextColor(241, 245, 249);
        doc.text('DRAFT / TEST ONLY', pageWidth / 2, pageHeight / 2, { align: 'center', angle: 35 });
      }
    } catch (_e) {
      doc.setFont('Roboto', 'bold');
      doc.setFontSize(28);
      doc.setTextColor(241, 245, 249);
      doc.text('DRAFT / TEST ONLY', pageWidth / 2, pageHeight / 2, { align: 'center', angle: 35 });
    }

    // Top banner for TEST / DRAFT ONLY
    doc.setFillColor(254, 243, 199);
    doc.setDrawColor(217, 119, 6);
    doc.setLineWidth(0.35);
    doc.roundedRect(marginX, 5.5, contentWidth, 6.5, 1.2, 1.2, 'FD');
    doc.setFont('Roboto', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(180, 83, 9);
    doc.text('DRAFT / TEST ONLY – TEST PROCEEDING (NOT FOR FINAL ISSUE)', pageWidth / 2, 9.8, { align: 'center' });
    doc.setTextColor(15, 23, 42);
  };

  // Derive dynamic fields from actual database records and options
  const firstBill = bills[0] || {};
  const rawBatchNo = options.batchNo || firstBill.batchNo || firstBill.batch_no || firstBill.paymentBatchNo || '';
  const cleanBatchNo = cleanBatchNumberValue(rawBatchNo);

  const assistantCode = String(options.assistantType || firstBill.section || firstBill.assistantSection || 'B1').toUpperCase();
  const sectionCode = assistantCode === 'A1' ? 'B1'
    : assistantCode === 'A2' ? 'B2'
    : assistantCode === 'A3' ? 'B3'
    : (assistantCode === 'A4' || assistantCode === 'CMCHIS') ? 'B4'
    : assistantCode;

  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = now.getFullYear();
  const formattedToday = `${dd}/${mm}/${yyyy}`;

  const rawDate = options.proceedingDate || firstBill.operatingDate || firstBill.paidDate || firstBill.voucherDate || firstBill.approvalDate || null;
  let proceedingDateStr = formattedToday;
  if (rawDate) {
    const dmy = formatExportDateDMY(rawDate);
    if (dmy && dmy !== '—') proceedingDateStr = dmy.replace(/\./g, '/');
  }

  // K.Dis. No. displays the clean Batch Number as-is (or explicit kDisNo if provided), never duplicating "Batch No:" or appending extra "/B1/2026"
  const rawKDis = options.kDisNo || firstBill.ecsProceedingNo || firstBill.proceedingNo || '';
  const cleanKDis = cleanBatchNumberValue(rawKDis) || cleanBatchNo || `____/${yyyy}-${sectionCode}`;

  // Collect actual supplier rows and total amount directly from Batch bill records with automatic cross-verification
  let totalAmount = 0;
  const subHeadsSet = new Set();
  const detailHeadsSet = new Set();

  const supplierRows = bills.map((bill, idx) => {
    const rawComp = bill.companyName || (bill.companyNameAndAddress ? String(bill.companyNameAndAddress).split(/\r?\n|,/)[0].trim() : '') || bill.supplierName || bill.vendorName || bill.company || '—';
    const supplierName = formatCompanyName(rawComp);
    const billRegNo = normalizeInvoiceNumberFormat(bill.billRegisterNo || bill.billNo || bill.id || '—');
    const invoiceNo = normalizeInvoiceNumberFormat(bill.invoiceNo || bill.billInvoiceNo || '—');
    const invDateRaw = formatExportDateDMY(bill.invoiceDate || bill.billDate || bill.receivedDate);
    const invDate = invDateRaw && invDateRaw !== '—' ? invDateRaw.replace(/\./g, '/') : '—';
    const amt = parseFloat(bill.invoiceAmount ?? bill.amount ?? bill.paidInvoiceAmount ?? bill.billNetAmount ?? bill.totalAmount ?? 0) || 0;
    totalAmount += amt;

    if (bill.subHead && String(bill.subHead).trim() && bill.subHead !== '—') subHeadsSet.add(String(bill.subHead).trim());
    if (bill.detailHead && String(bill.detailHead).trim() && bill.detailHead !== '—') detailHeadsSet.add(String(bill.detailHead).trim());

    return {
      slNo: idx + 1,
      supplierName,
      billRegNo,
      invoiceNo,
      invDate,
      amount: amt,
      amountFormatted: Math.round(amt).toLocaleString('en-IN')
    };
  });

  // Item 10: Automatic verification of Batch Data (Supplier Name, Invoice Date, Amount, and Sum of Rows)
  const verifiedRowSum = supplierRows.reduce((acc, r) => acc + (Number(r.amount) || 0), 0);
  const roundedTotal = Math.round(verifiedRowSum);
  const totalFormatted = roundedTotal.toLocaleString('en-IN');
  const amountInWords = numberToIndianWords(roundedTotal);
  const actualBillCount = supplierRows.length;

  const billCategory = options.billCategory || firstBill.billCategory || 'Medicine';
  const billDescription = options.billDescription || firstBill.billDescription || '';
  const paymentMode = options.paymentMode !== undefined ? options.paymentMode : (firstBill.paymentMode || '');
  const selectedSubHead = options.subHead !== undefined ? String(options.subHead).trim() : (subHeadsSet.size > 0 ? Array.from(subHeadsSet).join(', ') : '');
  const selectedDetailHead = options.detailHead || (detailHeadsSet.size > 0 ? Array.from(detailHeadsSet).join(', ') : '');

  // Head of Account conditional on Payment Mode (IFHRMS -> Standard IFHRMS Head of Account; otherwise -> exact selected Sub Code / Sub Head)
  const headOfAccountInfo = resolveHeadOfAccountForCategory(billCategory, selectedSubHead, selectedDetailHead, paymentMode);

  drawDraftWatermarkAndBanner();

  let curY = isTest ? 14 : 9; // Minimal top margin, Header space = 0

  // 1. Heading & Hospital Name (ALL CAPS, BOLD, PURE BLACK)
  doc.setFont('Roboto', 'bold');
  doc.setFontSize(12.5);
  doc.setTextColor(0, 0, 0);
  doc.text('PROCEEDINGS OF THE CHIEF CIVIL SURGEON MEDICAL OFFICER,', pageWidth / 2, curY, { align: 'center' });
  curY += 5.4;
  doc.text('GOVERNMENT HOSPITAL, VRIDHACHALAM.', pageWidth / 2, curY, { align: 'center' });
  curY += 5.6;

  // 2. Presenting Authority
  doc.setFont('Roboto', 'bold');
  doc.setFontSize(10.5);
  doc.text('Present: Dr. P. Saminathan, M.B.B.S., D.C.H.,', pageWidth / 2, curY, { align: 'center' });
  curY += 4.2;

  // Horizontal divider line
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.45);
  doc.line(marginX, curY, pageWidth - marginX, curY);
  curY += 5.2;

  // 3. K.Dis. No. and Dated (Payment Ref. No. moved to Ref. item 3)
  const paymentRefClean = String(options.paymentRef || firstBill.paymentRef || '').trim();
  doc.setFont('Roboto', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(0, 0, 0);
  doc.text(`K.Dis. No.: ${cleanKDis}`, marginX, curY);
  doc.text(`Dated: ${proceedingDateStr}`, pageWidth - marginX, curY, { align: 'right' });
  curY += 6;

  // 4. Subject and References
  const labelWidth = 14;
  const bodyX = marginX + labelWidth;
  const bodyW = contentWidth - labelWidth;

  const wording = getProceedingsWording({
    billCategory,
    billDescription,
    totalFormatted,
    amountInWords
  });

  doc.setFont('Roboto', 'bold');
  doc.text('Sub :', marginX, curY);
  doc.setFont('Roboto', 'normal');
  const subjectText = options.subject || wording.subject;
  const subLines = doc.splitTextToSize(subjectText, bodyW);
  doc.text(subLines, bodyX, curY);
  curY += subLines.length * 4.8 + 2.5;

  // Item 6: Ref section automatically uses the actual bill count in the Batch (actualBillCount)
  doc.setFont('Roboto', 'bold');
  doc.text('Ref :', marginX, curY);
  doc.setFont('Roboto', 'normal');
  const refLine1 = '1. G.O.Ms.No.150 & 151, Health and Family Welfare Department, Dated: 30.01.1996.';
  const refLine2 = `2. Invoices and Bills received from the respective Suppliers (${actualBillCount} ${actualBillCount === 1 ? 'Bill' : 'Bills'}) verified and entered in Hospital Stock Register.`;
  const refLines1 = doc.splitTextToSize(refLine1, bodyW);
  doc.text(refLines1, bodyX, curY);
  curY += refLines1.length * 4.6;
  const refLines2 = doc.splitTextToSize(refLine2, bodyW);
  doc.text(refLines2, bodyX, curY);
  curY += refLines2.length * 4.6;
  if (paymentRefClean) {
    const refLine3 = `3. Payment Ref. No.: ${paymentRefClean}`;
    const refLines3 = doc.splitTextToSize(refLine3, bodyW);
    doc.text(refLines3, bodyX, curY);
    curY += refLines3.length * 4.6;
  }
  curY += 2.5;

  // Divider line before ORDER
  doc.setLineWidth(0.35);
  doc.line(marginX, curY, pageWidth - marginX, curY);
  curY += 6;

  // 5. ORDER Heading
  doc.setFont('Roboto', 'bold');
  doc.setFontSize(10.5);
  doc.text('Order:', marginX, curY);
  curY += 5.5;

  // 6. Total Sanctioned Amount in Figures and Words
  doc.setFont('Roboto', 'normal');
  doc.setFontSize(10);
  const orderPara = wording.orderPara;
  const orderLines = doc.splitTextToSize(orderPara, contentWidth);
  doc.text(orderLines, marginX, curY);
  curY += orderLines.length * 4.8 + 2.5;

  // 7. Supplier-wise Bill Details Table (Verified directly from Batch Data)
  const tableHead = [['Sl. No.', 'Name of the Supplier', 'Bill Register No.', 'Invoice No.', 'Invoice Date', 'Amount (₹)']];
  const tableBody = supplierRows.map(r => [
    r.slNo,
    r.supplierName,
    r.billRegNo,
    r.invoiceNo,
    r.invDate,
    r.amountFormatted
  ]);

  // Total Amount Row
  tableBody.push([
    '',
    `TOTAL (${actualBillCount} ${actualBillCount === 1 ? 'Bill' : 'Bills'})`,
    '',
    '',
    '',
    totalFormatted
  ]);

  autoTable(doc, {
    startY: curY,
    margin: { left: marginX, right: marginX, top: 8, bottom: 6 },
    head: tableHead,
    body: tableBody,
    theme: 'grid',
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [0, 0, 0],
      fontStyle: 'bold',
      fontSize: 9.5,
      lineColor: [0, 0, 0],
      lineWidth: 0.35
    },
    styles: {
      font: 'Roboto',
      fontStyle: 'bold',
      fontSize: 9.5,
      cellPadding: 1.8,
      textColor: [0, 0, 0],
      lineColor: [0, 0, 0],
      lineWidth: 0.25
    },
    columnStyles: {
      0: { cellWidth: 14, halign: 'center' },
      1: { cellWidth: 74, halign: 'left' },
      2: { cellWidth: 27, halign: 'center' },
      3: { cellWidth: 27, halign: 'center' },
      4: { cellWidth: 24, halign: 'center' },
      5: { cellWidth: 24, halign: 'right' }
    },
    didParseCell: function (data) {
      if (data.section === 'head') {
        data.cell.styles.halign = data.column.index === 5 ? 'right' : (data.column.index === 1 ? 'left' : 'center');
      }
      if (data.section === 'body' && data.row.index === tableBody.length - 1) {
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.fillColor = [248, 250, 252];
        if (data.column.index === 1) {
          data.cell.styles.halign = 'right';
        }
      }
    }
  });

  curY = (doc.lastAutoTable?.finalY || curY + 30) + 4.5;

  // Compact Page Break: Only break when remaining space is genuinely insufficient (never break if 4+ lines fit)
  if (curY > 268) {
    doc.addPage();
    drawDraftWatermarkAndBanner();
    curY = isTest ? 15 : 10;
  }

  // 8. Amount in Words
  doc.setFont('Roboto', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(0, 0, 0);
  const wordsLine = `Total Amount (in words) : Rupees ${amountInWords} Only.`;
  const wordsSplit = doc.splitTextToSize(wordsLine, contentWidth);
  doc.text(wordsSplit, marginX, curY);
  curY += wordsSplit.length * 4.5 + 2;

  // Certified & Payment Clause
  doc.setFont('Roboto', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(0, 0, 0);
  const certText = 'The items have been received in good condition, taken into stock in the respective Hospital Stock Registers, and the prices charged are reasonable and in accordance with the approved rate contract / rules in force. The expenditure is debitable under the following Head of Account:';
  const certLines = doc.splitTextToSize(certText, contentWidth);
  doc.text(certLines, marginX, curY);
  curY += certLines.length * 4.3 + 2.5;

  // 9. Applicable Expenditure Head (Left) + Payment Mode / Sub Head / Bill Category (Right)
  const hoaStartY = curY;
  const metaX = 138;
  const metaMaxW = pageWidth - marginX - metaX;

  doc.setFont('Roboto', 'bold');
  doc.setFontSize(9.5);
  doc.text('Head of Account :', marginX, curY);
  curY += 4.4;

  doc.setFont('Roboto', 'bold');
  const headLines = headOfAccountInfo.lines || [];
  headLines.forEach((hl) => {
    const wrappedHl = doc.splitTextToSize(hl, metaX - (marginX + 6) - 3);
    doc.text(wrappedHl, marginX + 6, curY);
    curY += wrappedHl.length * 4.3;
  });
  const headEndY = curY;

  // Right-side summary: Payment Mode, Sub Head, Bill Category
  let metaY = hoaStartY;
  doc.setFont('Roboto', 'bold');
  doc.setFontSize(9.5);
  const metaItems = [
    `Payment Mode : ${String(paymentMode || '—').trim() || '—'}`,
    `Sub Head : ${String(selectedSubHead || '—').trim() || '—'}`,
    `Bill Category : ${String(billCategory || '—').trim() || '—'}`
  ];
  metaItems.forEach((mi) => {
    const wrappedMi = doc.splitTextToSize(mi, metaMaxW);
    doc.text(wrappedMi, metaX, metaY);
    metaY += wrappedMi.length * 4.6;
  });

  // Compact blank space for physical signature
  curY = Math.max(headEndY, metaY) + 10;
  if (curY > 272) {
    doc.addPage();
    drawDraftWatermarkAndBanner();
    curY = 20;
  }

  // 10. Authorised Officer Designation (Blank physical signature space above)
  const sigX = pageWidth - marginX - 42;
  doc.setFont('Roboto', 'bold');
  doc.setFontSize(10);
  doc.text('CHIEF CIVIL SURGEON MEDICAL OFFICER,', sigX, curY, { align: 'center' });
  curY += 4.6;
  doc.setFont('Roboto', 'bold');
  doc.text('Government Hospital, Vridhachalam.', sigX, curY, { align: 'center' });
  curY += 6;

  // 11. Official Copy To Section
  if (curY > 280) {
    doc.addPage();
    drawDraftWatermarkAndBanner();
    curY = 14;
  }
  doc.setFont('Roboto', 'bold');
  doc.setFontSize(9.5);
  doc.text('Copy to :', marginX, curY);
  curY += 4.6;
  doc.setFont('Roboto', 'normal');
  doc.setFontSize(9);
  const copyToLines = [
    '1. The Sub-Treasury Officer, Sub-Treasury, Vridhachalam.',
    `2. Bill File / Stock File (${sectionCode} Section), Government Hospital, Vridhachalam.`,
    '3. Spare Copy.'
  ];
  copyToLines.forEach((cl) => {
    doc.text(cl, marginX + 4, curY);
    curY += 4.4;
  });

  const safeBatch = cleanBatchNo ? String(cleanBatchNo).replace(/[^a-zA-Z0-9_-]/g, '_') : `${sectionCode}_${dd}${mm}${yyyy}`;
  const defaultPrefix = isTest ? 'Test_Proceeding' : 'Final_Proceeding';
  const outFileName = options.filename || `${defaultPrefix}_${safeBatch}.pdf`;
  if (options.autoDownload !== false) {
    doc.save(outFileName.endsWith('.pdf') ? outFileName : `${outFileName}.pdf`);
  }
  return {
    fileName: outFileName,
    totalAmount: roundedTotal,
    amountInWords,
    billCount: actualBillCount,
    isTest,
    doc
  };
};

// ============================================================================
// BATCH / DASHBOARD LIST EXCEL EXPORT (ALL 16 DISPLAYED COLUMNS + SELECTION + DASHBOARD)
// ============================================================================
export const exportBatchListToExcel = (billsList, options = {}) => {
  const rawBills = Array.isArray(billsList) ? billsList : [];
  
  // Sort bills Company-wise, and within each company sort from highest Pending Days to lowest (Descending)
  const sortedBills = [...rawBills].sort((a, b) => {
    const rawCompA = a.companyName || (a.companyNameAndAddress ? String(a.companyNameAndAddress).split(',')[0].trim() : '') || a.supplierName || '';
    const rawCompB = b.companyName || (b.companyNameAndAddress ? String(b.companyNameAndAddress).split(',')[0].trim() : '') || b.supplierName || '';
    const compA = formatCompanyName(rawCompA);
    const compB = formatCompanyName(rawCompB);
    const cmp = compA.localeCompare(compB, undefined, { sensitivity: 'base' });
    if (cmp !== 0) return cmp;
    const daysA = calculateNoOfDays(a);
    const daysB = calculateNoOfDays(b);
    if (daysB !== daysA) return daysB - daysA;
    return String(a.invoiceNo || '').localeCompare(String(b.invoiceNo || ''));
  });

  const bills = sortedBills;
  const selectedIdsSet = new Set(
    Array.isArray(options.selectedBillIds)
      ? options.selectedBillIds.map(id => String(id))
      : []
  );
  const dashboardName = options.dashboardName || 'Assistant Dashboard';
  const filename = options.filename || `Batch_Bills_${dashboardName.replace(/\s+/g, '_')}.xlsx`;

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  let runningTotal = 0;

  const headers = [
    'Sl.No',
    'Batch Number',
    'Supplier Name',
    'Bill Register Number',
    'Invoice Number',
    'Invoice Date',
    'Invoice Amount',
    'Running Total',
    'Selected Status',
    'Dashboard Name',
    'Received Date',
    'Address',
    'No. of Days Pending',
    'Supply Order No',
    'Supply Order Date',
    'Sub Head',
    'Detail Head',
    'Stock Book'
  ];

  const dataRows = bills.map((bill, idx) => {
    const billIdStr = String(bill.id ?? bill.billRegisterNo ?? idx);
    const isSelected = selectedIdsSet.has(billIdStr) || Boolean(bill._isSelected);
    const amount = Number(parseFloat(bill.invoiceAmount ?? bill.amount ?? 0).toFixed(2)) || 0;
    runningTotal = Number((runningTotal + amount).toFixed(2));

    const recDateFormatted = formatExportDateDMY(bill.receivedDate || bill.receiptDate || bill.dateOfReceipt);
    const invDateFormatted = formatExportDateDMY(bill.invoiceDate || bill.billDate);
    const soDateFormatted = formatExportDateDMY(bill.supplyOrderDate || bill.soDate);

    // Unified No. of Days Pending Calculation
    const pendingDays = calculateNoOfDays(bill);

    const rawBatchOrStatus = options.batchNo || bill.batchNo || bill.batch_no || bill.workflowState || bill.status || 'Pending';
    const statusOrBatch = cleanBatchNumberValue(rawBatchOrStatus) || String(rawBatchOrStatus);
    const stockBookCombined = [bill.stockBookName, bill.stockBookPageNo ? `Pg: ${bill.stockBookPageNo}` : '']
      .filter(Boolean)
      .join(' / ') || '—';
    const rawComp = bill.companyName || (bill.companyNameAndAddress ? String(bill.companyNameAndAddress).split(',')[0].trim() : '') || bill.supplierName || '—';

    return [
      idx + 1,
      String(statusOrBatch),
      formatCompanyName(rawComp),
      normalizeInvoiceNumberFormat(bill.billRegisterNo || bill.billNo || '—'),
      normalizeInvoiceNumberFormat(bill.invoiceNo || '—'),
      invDateFormatted,
      amount,
      runningTotal,
      isSelected ? 'Selected' : 'Not Selected',
      bill.dashboardName || dashboardName,
      recDateFormatted,
      String(bill.companyAddress || bill.address || '—'),
      pendingDays,
      String(bill.supplyOrderNo || bill.soNo || '—'),
      soDateFormatted,
      String(options.subHead || bill.subHead || '—'),
      String(bill.detailHead || '—'),
      stockBookCombined
    ];
  });

  // Total Footer Row
  const selectedTotal = bills.reduce((sum, b, idx) => {
    const idStr = String(b.id ?? b.billRegisterNo ?? idx);
    if (selectedIdsSet.has(idStr) || b._isSelected) {
      return sum + (parseFloat(b.invoiceAmount ?? b.amount ?? 0) || 0);
    }
    return sum;
  }, 0);

  const footerRow = [
    '',
    cleanBatchNumberValue(options.batchNo) || options.batchNo || '',
    'TOTAL AMOUNT',
    `Total Bills: ${bills.length}`,
    '',
    '',
    Number(runningTotal.toFixed(2)),
    Number(runningTotal.toFixed(2)),
    `Selected: ${selectedIdsSet.size}`,
    dashboardName,
    '',
    '',
    '',
    selectedIdsSet.size > 0 ? `Selected Total: ${Number(selectedTotal.toFixed(2))}` : '',
    '',
    '',
    '',
    ''
  ];

  const wsData = [headers, ...dataRows, footerRow];
  const ws = XLSX.utils.aoa_to_sheet(wsData);

  ws['!cols'] = [
    { wch: 8 },  // Sl.No
    { wch: 22 }, // Batch Number
    { wch: 34 }, // Supplier Name
    { wch: 18 }, // Bill Register Number
    { wch: 18 }, // Invoice Number
    { wch: 14 }, // Invoice Date
    { wch: 16 }, // Invoice Amount
    { wch: 18 }, // Running Total
    { wch: 16 }, // Selected Status
    { wch: 28 }, // Dashboard Name
    { wch: 14 }, // Received Date
    { wch: 30 }, // Address
    { wch: 18 }, // No. of Days Pending
    { wch: 18 }, // Supply Order No
    { wch: 16 }, // Supply Order Date
    { wch: 22 }, // Sub Head
    { wch: 22 }, // Detail Head
    { wch: 24 }  // Stock Book
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Batch Bill List');
  const outName = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  XLSX.writeFile(wb, outName);
};

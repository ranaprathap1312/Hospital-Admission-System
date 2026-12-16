// Permanent Approved Rate List Master Database Helper
// Guarantees immutable 4-digit Drug Code Numbers (0001, 0002, 0003, ...) per unique item
// and preserves all Approved Rate records across all Reference Numbers without overwriting or hiding previous records.

export const APPROVED_RATE_MASTER_STORAGE_KEY = 'ghvdm_approved_rate_master_v1';
export const APPROVED_RATE_PERMANENT_VAULT_KEY = 'ghvdm_approved_rate_permanent_vault_v1';

export const normalizeItemKey = (itemName) =>
  String(itemName || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

export const cleanReferenceNo = (referenceNo) =>
  String(referenceNo || '')
    .split(/\s+Dated:/i)[0]
    .trim();

export const normalizeRefKey = (referenceNo) =>
  cleanReferenceNo(referenceNo)
    .toLowerCase()
    .replace(/\s+/g, ' ');

export function formatDrugCode4Digit(num) {
  const n = Math.max(1, parseInt(num, 10) || 1);
  return String(n).padStart(4, '0');
}

export function parseDateToSortInt(dateStr) {
  const s = String(dateStr || '').trim();
  const dmy = s.match(/^(\d{2})[-/.](\d{2})[-/.](\d{4})$/);
  if (dmy) return Number(`${dmy[3]}${dmy[2]}${dmy[1]}`);
  const ymd = s.match(/^(\d{4})[-/.](\d{2})[-/.](\d{2})$/);
  if (ymd) return Number(`${ymd[1]}${ymd[2]}${ymd[3]}`);
  return 0;
}

export function deriveQuotationPeriodFromTo(quotePeriod, fromStr = '', toStr = '') {
  const fClean = String(fromStr || '').trim().replace(/-/g, '/');
  const tClean = String(toStr || '').trim().replace(/-/g, '/');
  if (parseDateToSortInt(fClean) > 0 && parseDateToSortInt(tClean) > 0) {
    return { fromDate: fClean, toDate: tClean };
  }
  const rangeMatch = String(quotePeriod || '').match(/(\d{2}[/-]\d{2}[/-]\d{4})\s*to\s*(\d{2}[/-]\d{2}[/-]\d{4})/i);
  if (rangeMatch) {
    return { fromDate: rangeMatch[1].replace(/-/g, '/'), toDate: rangeMatch[2].replace(/-/g, '/') };
  }
  const qp = String(quotePeriod || '').toLowerCase();
  if (qp.includes('q1') || qp.includes('april to june')) return { fromDate: '01/04/2026', toDate: '30/06/2026' };
  if (qp.includes('q2') || qp.includes('july to september')) return { fromDate: '01/07/2026', toDate: '30/09/2026' };
  if (qp.includes('q3') || qp.includes('october to december')) return { fromDate: '01/10/2026', toDate: '31/12/2026' };
  if (qp.includes('q4') || qp.includes('january to march')) return { fromDate: '01/01/2027', toDate: '31/03/2027' };
  if (qp.includes('h1') || qp.includes('april to september')) return { fromDate: '01/04/2026', toDate: '30/09/2026' };
  if (qp.includes('h2') || qp.includes('october to march')) return { fromDate: '01/10/2026', toDate: '31/03/2027' };
  return { fromDate: fClean || '01/04/2026', toDate: tClean || '31/03/2027' };
}

export function formatDateRangeQuotationPeriod(quotePeriod, fromStr = '', toStr = '') {
  const { fromDate, toDate } = deriveQuotationPeriodFromTo(quotePeriod, fromStr, toStr);
  return `${fromDate} to ${toDate}`;
}

export function computePeriodStatusByIstDate(fromDate, toDate, currentDateIst, dbStatus = '') {
  const normalizedDb = String(dbStatus || '').trim().toUpperCase();
  if (normalizedDb === 'LAPSED_APPROVED') return 'LAPSED_APPROVED';
  const curNum = parseDateToSortInt(currentDateIst);
  const fromNum = parseDateToSortInt(fromDate);
  const toNum = parseDateToSortInt(toDate);
  if (curNum > 0 && fromNum > 0 && curNum < fromNum) return 'UPCOMING';
  if (curNum > 0 && toNum > 0 && curNum > toNum) return 'LAPSED_PENDING';
  return 'LIVE';
}

/**
 * Permanent Display Sorting Order:
 * 1. Quotation Period – From Date (Ascending)
 * 2. Drug Name / Item Name (A–Z)
 * 3. Drug Code (Auto Number D0001, D0002... Ascending)
 */
export function sortApprovedPriceListPermanently(list = []) {
  return [...(list || [])].sort((a, b) => {
    const aDates = deriveQuotationPeriodFromTo(a?.quotePeriod, a?.quotationFromDate, a?.quotationToDate);
    const bDates = deriveQuotationPeriodFromTo(b?.quotePeriod, b?.quotationFromDate, b?.quotationToDate);
    const diffDate = parseDateToSortInt(aDates.fromDate) - parseDateToSortInt(bDates.fromDate);
    if (diffDate !== 0) return diffDate;
    const diffName = String(a?.itemName || '').localeCompare(String(b?.itemName || ''), 'en', { sensitivity: 'base' });
    if (diffName !== 0) return diffName;
    const aCode = parseInt(String(a?.autoDrugCode || a?.drugCode || '0').replace(/\D/g, ''), 10) || 0;
    const bCode = parseInt(String(b?.autoDrugCode || b?.drugCode || '0').replace(/\D/g, ''), 10) || 0;
    return aCode - bCode;
  });
}

/**
 * Expands any archived rateHistory records from different Reference Numbers into active rows
 * so previously approved Reference Numbers that were overwritten in earlier versions are restored.
 */
export function expandRateHistoryRecords(list = []) {
  if (!Array.isArray(list) || list.length === 0) return [];

  // Map normalized itemName -> permanent drugCode
  const itemDrugCodeMap = new Map();
  let maxCodeNum = 0;

  list.forEach((rec) => {
    if (!rec || !rec.itemName) return;
    const num = parseInt(String(rec.drugCode || '0').replace(/\D/g, ''), 10) || 0;
    if (num > maxCodeNum) maxCodeNum = num;
    const normItem = normalizeItemKey(rec.itemName);
    if (normItem && num > 0 && !itemDrugCodeMap.has(normItem)) {
      itemDrugCodeMap.set(normItem, formatDrugCode4Digit(num));
    }
  });

  const seenRefItemKeys = new Set();
  const expanded = [];

  const addRowIfUnique = (row, fallbackIdx) => {
    if (!row || !row.itemName) return;
    const itemNameTrimmed = String(row.itemName).trim();
    const normItem = normalizeItemKey(itemNameTrimmed);
    if (!normItem) return;

    const rateNum = Number(row.approvedRate ?? row.lowestRate ?? 0);
    const companyStr = String(row.companyName || row.approvedCompany || row.lowestCompany || '').trim();
    if (rateNum <= 0 || !companyStr) return;

    const refDisplay = cleanReferenceNo(row.referenceNo) || 'R.No.001/Quotation/2026';
    const normRef = normalizeRefKey(refDisplay);
    const compositeKey = `${normRef}::${normItem}`;

    let assignedCode = itemDrugCodeMap.get(normItem);
    if (!assignedCode) {
      const existingNum = parseInt(String(row.drugCode || '0').replace(/\D/g, ''), 10) || 0;
      if (existingNum > 0) {
        assignedCode = formatDrugCode4Digit(existingNum);
        if (existingNum > maxCodeNum) maxCodeNum = existingNum;
      } else {
        maxCodeNum += 1;
        assignedCode = formatDrugCode4Digit(maxCodeNum);
      }
      itemDrugCodeMap.set(normItem, assignedCode);
    }

    if (seenRefItemKeys.has(compositeKey)) {
      // Update existing entry in expanded if needed
      const existingIdx = expanded.findIndex(
        (r) => `${normalizeRefKey(r.referenceNo)}::${normalizeItemKey(r.itemName)}` === compositeKey
      );
      if (existingIdx >= 0) {
        expanded[existingIdx] = {
          ...expanded[existingIdx],
          ...row,
          drugCode: assignedCode,
          itemName: itemNameTrimmed,
          approvedRate: rateNum,
          companyName: companyStr,
          referenceNo: refDisplay,
        };
      }
      return;
    }

    seenRefItemKeys.add(compositeKey);
    expanded.push({
      ...row,
      id: row.id || `arm-${assignedCode}-${expanded.length + 1}-${ fallbackIdx || 0 }`,
      drugCode: assignedCode,
      itemName: itemNameTrimmed,
      unit: String(row.unit || 'Nos').trim(),
      approvedRate: rateNum,
      companyName: companyStr,
      quotePeriod: String(row.quotePeriod || 'Quote 1 (Jan – Mar)').trim(),
      referenceNo: refDisplay,
      category: String(row.category || 'MEDICINES').trim(),
      tenderMode: String(row.tenderMode || 'Manual Tender').trim(),
    });
  };

  list.forEach((rec, idx) => {
    if (!rec || !rec.itemName) return;
    addRowIfUnique(rec, idx);

    // Also restore any history records that belonged to a different Reference No.
    if (Array.isArray(rec.rateHistory) && rec.rateHistory.length > 0) {
      rec.rateHistory.forEach((hist, hIdx) => {
        if (!hist || !hist.referenceNo) return;
        const histRate = Number(hist.approvedRate ?? 0);
        const histCompany = String(hist.companyName || '').trim();
        if (histRate <= 0 || !histCompany) return;
        addRowIfUnique(
          {
            id: `arm-${rec.drugCode || '0001'}-hist-${idx}-${hIdx}`,
            drugCode: rec.drugCode,
            itemName: rec.itemName,
            unit: rec.unit || 'Nos',
            approvedRate: histRate,
            companyName: histCompany,
            quotePeriod: hist.quotePeriod || rec.quotePeriod || 'Quote 1 (Jan – Mar)',
            referenceNo: cleanReferenceNo(hist.referenceNo),
            category: rec.category || 'MEDICINES',
            tenderMode: hist.tenderMode || rec.tenderMode || 'Manual Tender',
            createdAt: hist.archivedAt || rec.createdAt || new Date().toISOString(),
            updatedAt: hist.archivedAt || rec.updatedAt || new Date().toISOString(),
            rateHistory: [],
          },
          `${idx}_${hIdx}`
        );
      });
    }
  });

  return expanded.map((item, idx) => ({
    ...item,
    slNo: idx + 1,
  }));
}

export function loadApprovedRateMasterList() {
  try {
    const rawPrimary = localStorage.getItem(APPROVED_RATE_MASTER_STORAGE_KEY);
    const rawVault = localStorage.getItem(APPROVED_RATE_PERMANENT_VAULT_KEY);
    const arrPrimary = rawPrimary ? JSON.parse(rawPrimary) : [];
    const arrVault = rawVault ? JSON.parse(rawVault) : [];
    const combined = [
      ...(Array.isArray(arrVault) ? arrVault : []),
      ...(Array.isArray(arrPrimary) ? arrPrimary : []),
    ];
    if (combined.length === 0) return [];
    const expanded = expandRateHistoryRecords(combined);
    try {
      const serialized = JSON.stringify(expanded);
      localStorage.setItem(APPROVED_RATE_MASTER_STORAGE_KEY, serialized);
      localStorage.setItem(APPROVED_RATE_PERMANENT_VAULT_KEY, serialized);
    } catch {
      // Ignore storage quota errors
    }
    return expanded;
  } catch {
    return [];
  }
}

export function saveApprovedRateMasterList(list) {
  try {
    const rawVault = localStorage.getItem(APPROVED_RATE_PERMANENT_VAULT_KEY);
    const arrVault = rawVault ? JSON.parse(rawVault) : [];
    const combined = [
      ...(Array.isArray(arrVault) ? arrVault : []),
      ...(Array.isArray(list) ? list : []),
    ];
    const normalized = expandRateHistoryRecords(combined);
    const serialized = JSON.stringify(normalized);
    localStorage.setItem(APPROVED_RATE_MASTER_STORAGE_KEY, serialized);
    localStorage.setItem(APPROVED_RATE_PERMANENT_VAULT_KEY, serialized);
    return normalized;
  } catch (err) {
    console.error('Failed to save Approved Rate Master List:', err);
    return Array.isArray(list) ? list : [];
  }
}

/**
 * Upserts approved items into the permanent Approved Rate List Master database.
 * Rules:
 * - Each unique item (by normalized itemName) receives a permanent 4-digit Drug Code (0001, 0002, ...).
 * - Drug Code No. is assigned once per unique itemName and NEVER changes.
 * - Records are keyed by (normalizeRefKey(referenceNo), normalizeItemKey(itemName)) so updating or approving
 *   a new Reference No. NEVER clears, overwrites, or hides previously approved Reference Numbers.
 */
export function upsertItemsToApprovedRateMaster(itemsToSync = [], meta = {}) {
  const existing = loadApprovedRateMasterList();
  const updated = [...existing];

  // Map normalized itemName -> existing permanent 4-digit Drug Code
  const itemDrugCodeMap = new Map();
  let maxCodeNum = updated.reduce((max, rec) => {
    const num = parseInt(String(rec.drugCode || '0').replace(/\D/g, ''), 10) || 0;
    const normItem = normalizeItemKey(rec.itemName);
    if (normItem && num > 0 && !itemDrugCodeMap.has(normItem)) {
      itemDrugCodeMap.set(normItem, formatDrugCode4Digit(num));
    }
    return num > max ? num : max;
  }, 0);

  let changed = false;

  (itemsToSync || []).forEach((rawItem) => {
    if (!rawItem || !rawItem.itemName) return;
    const itemNameTrimmed = String(rawItem.itemName).trim();
    if (!itemNameTrimmed) return;

    const rateNum = Number(rawItem.approvedRate ?? rawItem.lowestRate ?? 0);
    const companyStr = String(
      rawItem.companyName || rawItem.approvedCompany || rawItem.lowestCompany || rawItem.selectedCompanyName || ''
    ).trim();
    if (rateNum <= 0 || !companyStr || companyStr === 'No Valid Rate') return;

    const unitStr = String(rawItem.unit || 'Nos').trim();
    const quotePeriodStr = String(rawItem.quotePeriod || meta.quotePeriod || 'Quote 1 (Jan – Mar)').trim();
    const referenceNoStr = cleanReferenceNo(
      rawItem.referenceNo || meta.referenceNo || 'R.No.001/Quotation/2026'
    );
    const categoryStr = String(rawItem.category || meta.category || 'MEDICINES').trim();
    const tenderModeStr = String(rawItem.tenderMode || meta.tenderMode || 'Manual Tender').trim();
    const qRatesObj = rawItem.qRates || null;

    const normKey = normalizeItemKey(itemNameTrimmed);
    const normRef = normalizeRefKey(referenceNoStr);

    // Determine permanent 4-digit Drug Code for this itemName across the entire master database
    let permanentDrugCode = itemDrugCodeMap.get(normKey);
    if (!permanentDrugCode) {
      const existingSameItem = updated.find((r) => normalizeItemKey(r.itemName) === normKey && r.drugCode);
      if (existingSameItem) {
        permanentDrugCode = existingSameItem.drugCode;
      } else {
        maxCodeNum += 1;
        permanentDrugCode = formatDrugCode4Digit(maxCodeNum);
      }
      itemDrugCodeMap.set(normKey, permanentDrugCode);
    }

    // Match by BOTH Reference No. and Item Name so previous Reference Numbers are never overwritten!
    const existingIdx = updated.findIndex(
      (r) =>
        normalizeItemKey(r.itemName) === normKey &&
        normalizeRefKey(r.referenceNo) === normRef
    );

    if (existingIdx >= 0) {
      const prevRec = updated[existingIdx];
      const rateChanged =
        Number(prevRec.approvedRate) !== rateNum ||
        String(prevRec.companyName || '').toLowerCase() !== companyStr.toLowerCase() ||
        String(prevRec.quotePeriod || '') !== quotePeriodStr;

      const prevHistory = Array.isArray(prevRec.rateHistory) ? prevRec.rateHistory : [];
      const nextHistory = rateChanged
        ? [
            {
              approvedRate: prevRec.approvedRate,
              companyName: prevRec.companyName,
              quotePeriod: prevRec.quotePeriod,
              referenceNo: prevRec.referenceNo,
              tenderMode: prevRec.tenderMode || tenderModeStr,
              archivedAt: prevRec.updatedAt || new Date().toISOString(),
            },
            ...prevHistory,
          ].slice(0, 50)
        : prevHistory;

      updated[existingIdx] = {
        ...prevRec,
        slNo: prevRec.slNo || existingIdx + 1,
        drugCode: permanentDrugCode,
        itemName: itemNameTrimmed,
        unit: unitStr || prevRec.unit,
        approvedRate: rateNum,
        companyName: companyStr,
        quotePeriod: quotePeriodStr,
        referenceNo: referenceNoStr,
        category: categoryStr || prevRec.category,
        tenderMode: tenderModeStr,
        qRates: qRatesObj || prevRec.qRates,
        updatedAt: new Date().toISOString(),
        rateHistory: nextHistory,
      };
      changed = true;
    } else {
      updated.push({
        id: `arm-${permanentDrugCode}-${Date.now()}-${updated.length + 1}`,
        slNo: updated.length + 1,
        drugCode: permanentDrugCode,
        itemName: itemNameTrimmed,
        unit: unitStr,
        approvedRate: rateNum,
        companyName: companyStr,
        quotePeriod: quotePeriodStr,
        referenceNo: referenceNoStr,
        category: categoryStr,
        tenderMode: tenderModeStr,
        qRates: qRatesObj || {
          Q1: { rate: rateNum, company: companyStr },
          Q2: { rate: rateNum, company: companyStr },
          Q3: { rate: rateNum, company: companyStr },
          Q4: { rate: rateNum, company: companyStr },
        },
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        rateHistory: [],
      });
      changed = true;
    }
  });

  // Ensure sequential slNo while preserving all records
  const normalizedList = updated.map((item, idx) => ({
    ...item,
    slNo: idx + 1,
  }));

  if (changed) {
    saveApprovedRateMasterList(normalizedList);
  }
  return normalizedList;
}

/**
 * Extracts valid approved/L1 rate items from a Manual Tender record.
 */
export function extractApprovedItemsFromManualRecord(manualRec, fallbackItems = [], fallbackRefNo = '') {
  if (!manualRec || typeof manualRec !== 'object') return [];
  const refNo = cleanReferenceNo(manualRec.referenceNo || fallbackRefNo);
  if (!refNo || refNo.startsWith('--')) return [];

  const companies = Array.isArray(manualRec.companies) ? manualRec.companies : [];
  const items =
    Array.isArray(manualRec.items) && manualRec.items.length > 0
      ? manualRec.items
      : Array.isArray(fallbackItems)
      ? fallbackItems
      : [];
  const ratesMap = manualRec.ratesMap && typeof manualRec.ratesMap === 'object' ? manualRec.ratesMap : {};
  const quotePeriod = String(manualRec.quotationPeriod || 'Q1 – April to June').trim();
  const category = String(manualRec.category || 'MEDICINES').trim();

  const extracted = [];

  items.forEach((item, idx) => {
    if (!item || !item.itemName) return;
    const itemId = item.id || `m-row-${idx + 1}`;
    let lowestRate = null;
    let lowestCompany = null;

    // 1. Check ratesMap[comp.id][item.id] (primary ManualTenderDashboard structure)
    // and ratesMap[item.id][comp.id] (alternate structure)
    companies.forEach((comp) => {
      const compId = comp.id || comp.companyId;
      const compName = String(comp.name || comp.companyName || '').trim();
      const rawVal =
        ratesMap?.[compId]?.[itemId] ??
        ratesMap?.[compId]?.[item.id] ??
        ratesMap?.[itemId]?.[compId] ??
        ratesMap?.[item.id]?.[compId] ??
        item?.companyRates?.[compId];
      const val = parseFloat(rawVal);
      if (!isNaN(val) && val > 0) {
        if (lowestRate === null || val < lowestRate) {
          lowestRate = val;
          lowestCompany = compName;
        }
      }
    });

    // 2. Fallback: scan all keys in ratesMap for this itemId in case company IDs changed
    if (lowestRate === null && Object.keys(ratesMap).length > 0) {
      Object.entries(ratesMap).forEach(([outerKey, innerObj]) => {
        if (!innerObj || typeof innerObj !== 'object') return;
        const rawByCompOuter = innerObj[itemId] ?? innerObj[item.id];
        const val1 = parseFloat(rawByCompOuter);
        if (!isNaN(val1) && val1 > 0) {
          if (lowestRate === null || val1 < lowestRate) {
            lowestRate = val1;
            const foundComp = companies.find(
              (c) => String(c.id || c.companyId) === String(outerKey)
            );
            lowestCompany =
              foundComp?.name ||
              foundComp?.companyName ||
              companies[0]?.name ||
              companies[0]?.companyName ||
              manualRec.selectedCompanyName ||
              '';
          }
        }
      });
    }

    // 3. Fallback to item-level lowestRate / approvedRate (e.g. from saved computedRows)
    if (lowestRate === null) {
      const directRate = parseFloat(item.lowestRate ?? item.approvedRate ?? item.unitPrice ?? 0);
      if (!isNaN(directRate) && directRate > 0) {
        lowestRate = directRate;
        const candComp = String(
          item.selectedCompanyName ||
            item.companyName ||
            item.approvedCompany ||
            item.lowestCompany ||
            manualRec.selectedCompanyName ||
            companies[0]?.name ||
            companies[0]?.companyName ||
            ''
        ).trim();
        if (candComp && candComp !== '—') {
          lowestCompany = candComp;
        }
      }
    }

    const selectedCompanyName = String(
      lowestCompany ||
        manualRec.selectedCompanyName ||
        companies[0]?.name ||
        companies[0]?.companyName ||
        ''
    ).trim();

    if (
      lowestRate !== null &&
      lowestRate > 0 &&
      selectedCompanyName &&
      selectedCompanyName !== '—' &&
      selectedCompanyName !== 'No Valid Rate'
    ) {
      extracted.push({
        itemName: item.itemName,
        unit: item.unit || 'Nos',
        approvedRate: lowestRate,
        companyName: selectedCompanyName,
        quotePeriod,
        referenceNo: refNo,
        category: item.category || category,
        tenderMode: 'Manual Tender',
      });
    }
  });

  return extracted;
}

/**
 * Extracts valid approved/L1 rate items from an E-Tender / Automatic Tender record.
 */
export function extractApprovedItemsFromAutoTender(tender) {
  if (!tender || typeof tender !== 'object') return [];
  if (tender.isDeleted || tender.isIndentRequisition) return [];
  const refNo = cleanReferenceNo(
    tender.originalRefNo ||
      tender.tenderFileNo ||
      tender.quotationRefNo ||
      tender.referenceNo ||
      tender.tenderNumber ||
      ''
  );
  if (!refNo || refNo.includes('/Indent/')) return [];

  const isApprovedStatus =
    Boolean(tender.isFinalApproved) ||
    Boolean(tender.isComparativeApproved) ||
    Boolean(tender.comparativeStatementApproved) ||
    Boolean(tender.jaoApproved) ||
    Boolean(tender.comparativeApprovedAt) ||
    Boolean(tender.jaoApprovedRates && Object.keys(tender.jaoApprovedRates).length > 0) ||
    Boolean(tender.approvedRatesByQuarter && Object.keys(tender.approvedRatesByQuarter).length > 0) ||
    ['APPROVED', 'PO_GENERATED', 'COMPLETED', 'ORDER_ISSUED'].includes(
      String(tender.approvalStatus || '').toUpperCase()
    ) ||
    ['APPROVED', 'PO_GENERATED', 'COMPLETED', 'ORDER_ISSUED'].includes(
      String(tender.status || '').toUpperCase()
    );

  const items = Array.isArray(tender.items) ? tender.items : [];
  const quotations = Array.isArray(tender.quotations) ? tender.quotations : [];
  const jaoRates = tender.jaoApprovedRates && typeof tender.jaoApprovedRates === 'object' ? tender.jaoApprovedRates : {};
  const quarterRates =
    tender.approvedRatesByQuarter && typeof tender.approvedRatesByQuarter === 'object'
      ? tender.approvedRatesByQuarter
      : {};
  const category = String(tender.category || 'MEDICINES').trim();
  const quotePeriod = String(tender.quotationPeriod || tender.selectedQuarter || 'Quote 1 (Jan – Mar)').trim();

  const extracted = [];

  items.forEach((item, idx) => {
    if (!item || !item.itemName) return;
    const itemNameTrimmed = String(item.itemName).trim();
    const normItem = normalizeItemKey(itemNameTrimmed);

    let bestRate = null;
    let bestCompany = '';
    let bestQuarterLabel = quotePeriod;

    // 1. Check jaoApprovedRates (supports both Array and Object shapes)
    const jaoEntry = Array.isArray(tender.jaoApprovedRates)
      ? tender.jaoApprovedRates.find(
          (j) =>
            j &&
            ((j.itemId && String(j.itemId) === String(item.id)) ||
              normalizeItemKey(j.itemName) === normItem)
        )
      : jaoRates[item.id] || jaoRates[itemNameTrimmed] || jaoRates[idx];
    if (jaoEntry) {
      const r = parseFloat(jaoEntry.approvedRate ?? jaoEntry.lowestRate ?? jaoEntry.rate ?? jaoEntry);
      if (!isNaN(r) && r > 0) {
        bestRate = r;
        bestCompany =
          jaoEntry.lowestCompany ||
          jaoEntry.approvedCompany ||
          jaoEntry.companyName ||
          jaoEntry.vendorName ||
          jaoEntry.supplierName ||
          '';
      }
    }

    // 2. Check item.approvedRatesByQuarter and tender.approvedRatesByQuarter
    const itemQuarterRates =
      item.approvedRatesByQuarter && typeof item.approvedRatesByQuarter === 'object'
        ? item.approvedRatesByQuarter
        : null;
    if (bestRate === null && (itemQuarterRates || Object.keys(quarterRates).length > 0)) {
      const qLabels = {
        Q1: 'Q1 – April to June',
        Q2: 'Q2 – July to September',
        Q3: 'Q3 – October to December',
        Q4: 'Q4 – January to March',
        H1: 'H1 – April to September',
        H2: 'H2 – October to March',
      };
      ['Q1', 'Q2', 'Q3', 'Q4', 'H1', 'H2'].forEach((qKey) => {
        const directItemQ = itemQuarterRates ? itemQuarterRates[qKey] : null;
        const tenderQMap = quarterRates[qKey];
        const qEntry =
          directItemQ ||
          (tenderQMap && typeof tenderQMap === 'object'
            ? tenderQMap[item.id] || tenderQMap[itemNameTrimmed] || tenderQMap[normItem]
            : null);
        if (qEntry) {
          const r = parseFloat(
            qEntry.quotedRate ?? qEntry.approvedRate ?? qEntry.rate ?? qEntry.unitPrice ?? qEntry
          );
          if (!isNaN(r) && r > 0 && (bestRate === null || r < bestRate)) {
            bestRate = r;
            bestCompany =
              qEntry.companyName || qEntry.lowestCompany || qEntry.vendorName || qEntry.company || '';
            bestQuarterLabel = qLabels[qKey] || quotePeriod;
          }
        }
      });
    }

    // 3. Check item direct approvedRate / lowestRate
    if (bestRate === null) {
      const directRate = parseFloat(item.approvedRate ?? item.lowestRate ?? 0);
      if (!isNaN(directRate) && directRate > 0) {
        bestRate = directRate;
        bestCompany = item.companyName || item.approvedCompany || item.lowestCompany || tender.approvedVendorName || '';
      }
    }

    // 4. If tender is approved or has quotations with rates, compute L1 across quotations
    if (bestRate === null && quotations.length > 0 && isApprovedStatus) {
      quotations.forEach((q) => {
        const qItems = Array.isArray(q.items) ? q.items : Array.isArray(q.quotedItems) ? q.quotedItems : [];
        const matchQItem = qItems.find(
          (qi) =>
            (qi.itemId && String(qi.itemId) === String(item.id)) ||
            normalizeItemKey(qi.itemName) === normItem
        );
        const r = parseFloat(
          matchQItem?.quotedRate ??
            matchQItem?.rate ??
            matchQItem?.unitPrice ??
            (q.rates && (q.rates[item.id] ?? q.rates[itemNameTrimmed])) ??
            0
        );
        if (!isNaN(r) && r > 0 && (bestRate === null || r < bestRate)) {
          bestRate = r;
          bestCompany = q.companyName || q.vendorName || q.supplierName || '';
        }
      });
    }

    if (bestRate !== null && bestRate > 0 && bestCompany) {
      extracted.push({
        itemName: itemNameTrimmed,
        unit: item.unit || 'Nos',
        approvedRate: bestRate,
        companyName: bestCompany,
        quotePeriod: bestQuarterLabel,
        referenceNo: refNo,
        category: item.category || category,
        tenderMode: 'Manual Tender',
      });
    }
  });

  return extracted;
}

/**
 * Synchronizes all Approved Rate records and Reference Numbers from all local and SQL sources.
 * Reconstructs any Reference Numbers whose rates were updated/saved in Manual Tender or Auto Tender
 * so that all approved Reference Numbers and their items are preserved and displayed.
 */
export function synchronizeAllApprovedRatesAndReferences({
  manualTendersMap = null,
  eligibleRequirements = null,
  tenders = null,
  quotationDateSettingsList = null,
  quotationCompanySqlMap = null,
  auditHistoryList = null,
  sqlTaFiles = null,
  sqlApprovedRates = null,
} = {}) {
  try {
    const safeParse = (key, fallback) => {
      try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
      } catch {
        return fallback;
      }
    };

    // When PostgreSQL approved_rate_master rows are loaded, PostgreSQL is the SINGLE SOURCE OF TRUTH:
    // never let stale browser localStorage ghost rows (e.g. deleted R.No:069/Quotation/DU/2026) reappear.
    if (Array.isArray(sqlApprovedRates) && sqlApprovedRates.length > 0) {
      const sqlRowsClean = sortApprovedPriceListPermanently(
        expandRateHistoryRecords(
          sqlApprovedRates
            .filter((row) => row && row.itemName && Number(row.approvedRate ?? row.lowestRate ?? 0) > 0)
            .map((row, idx) => {
              const { fromDate, toDate } = deriveQuotationPeriodFromTo(
                row.quotePeriod,
                row.quotationFromDate,
                row.quotationToDate
              );
              const autoCode = String(row.autoDrugCode || row.drugCode || '').trim() || `D${String(idx + 1).padStart(4, '0')}`;
              return {
                id: row.id || `sql-arm-${idx + 1}`,
                autoDrugCode: autoCode,
                tnmscDrugCode: row.tnmscDrugCode || row.drugCode || '',
                drugCode: autoCode,
                itemName: String(row.itemName).trim(),
                unit: String(row.unit || 'Nos').trim(),
                approvedRate: Number(row.approvedRate ?? row.lowestRate ?? 0),
                companyName: String(row.companyName || row.approvedCompany || '').trim(),
                quotePeriod: String(row.quotePeriod || 'Quote 1 (Jan – Mar)').trim(),
                quotationFromDate: fromDate,
                quotationToDate: toDate,
                quotationStatus: row.quotationStatus || 'LIVE',
                lapsedApprovedBy: row.lapsedApprovedBy || '',
                lapsedApprovedAt: row.lapsedApprovedAt || null,
                lapsedApprovedDate: row.lapsedApprovedDate || '',
                lapsedApprovedTime: row.lapsedApprovedTime || '',
                serverDateIst: row.serverDateIst || '',
                referenceNo: cleanReferenceNo(row.referenceNo),
                category: String(row.category || 'MEDICINES').trim(),
                tenderMode: String(row.tenderMode || 'Manual Tender').trim(),
              };
            })
        )
      ).map((item, idx) => ({ ...item, slNo: idx + 1 }));
      saveApprovedRateMasterList(sqlRowsClean);
      const uniqueSqlRefSet = new Set();
      const sqlApprovedRefNumbers = [];
      sqlRowsClean.forEach((item) => {
        const cleanRef = cleanReferenceNo(item?.referenceNo);
        const normRef = normalizeRefKey(cleanRef);
        if (normRef && !uniqueSqlRefSet.has(normRef)) {
          uniqueSqlRefSet.add(normRef);
          sqlApprovedRefNumbers.push(cleanRef);
        }
      });
      return {
        allApprovedItems: sqlRowsClean,
        approvedReferenceNumbers: sqlApprovedRefNumbers,
        totalApprovedReferenceCount: sqlApprovedRefNumbers.length,
      };
    }

    const resolvedManualMap =
      manualTendersMap && typeof manualTendersMap === 'object'
        ? manualTendersMap
        : safeParse('ghvdm_manual_tenders_v1', {});

    const resolvedTenders = Array.isArray(tenders)
      ? tenders
      : Array.isArray(eligibleRequirements)
      ? eligibleRequirements
      : safeParse('ghvdm_etender_files', []);

    const resolvedDateSettings = Array.isArray(quotationDateSettingsList)
      ? quotationDateSettingsList
      : safeParse('ghvdm_quotation_date_settings_sql_v1', []);

    const resolvedCompanyMap =
      quotationCompanySqlMap && typeof quotationCompanySqlMap === 'object'
        ? quotationCompanySqlMap
        : safeParse('ghvdm_quotation_company_list_sql_v1', {});

    const resolvedAuditList = Array.isArray(auditHistoryList)
      ? auditHistoryList
      : safeParse('ghvdm_tender_audit_history_append_only_v1', []);

    const batchItemsToUpsert = [];

    // 1. Include any SQL approved_rate_master rows fetched from backend
    if (Array.isArray(sqlApprovedRates)) {
      sqlApprovedRates.forEach((row) => {
        if (!row || !row.itemName) return;
        batchItemsToUpsert.push({
          drugCode: row.drugCode,
          itemName: row.itemName,
          unit: row.unit || 'Nos',
          approvedRate: Number(row.approvedRate ?? row.lowestRate ?? 0),
          companyName: row.companyName || row.approvedCompany || '',
          quotePeriod: row.quotePeriod || 'Quote 1 (Jan – Mar)',
          referenceNo: cleanReferenceNo(row.referenceNo),
          category: row.category || 'MEDICINES',
          tenderMode: row.tenderMode || 'Manual Tender',
        });
      });
    }

    // 2. Include any SQL tender_assistant_files records fetched from backend
    if (Array.isArray(sqlTaFiles)) {
      sqlTaFiles.forEach((taRow) => {
        const refNo = cleanReferenceNo(taRow?.reference_no || taRow?.referenceNo);
        const payload =
          typeof taRow?.file_data === 'string'
            ? (() => {
                try {
                  return JSON.parse(taRow.file_data);
                } catch {
                  return null;
                }
              })()
            : taRow?.file_data || taRow;
        if (payload && typeof payload === 'object') {
          const items = extractApprovedItemsFromManualRecord(payload, payload.items || [], refNo);
          batchItemsToUpsert.push(...items);
        }
      });
    }

    // 3. Collect template / fallback items and rates from manualTendersMap and resolvedTenders
    // in case a user updated multiple Reference Numbers using the same Manual Tender workspace slot
    let sharedTemplateItems = [];
    const allManualRecords = Object.entries(resolvedManualMap || {});
    const defaultSourceItems =
      (resolvedTenders || []).find((t) => Array.isArray(t?.items) && t.items.length > 0)?.items || [];

    allManualRecords.forEach(([mapKey, rec]) => {
      if (!rec || typeof rec !== 'object') return;
      const recRefNorm = normalizeRefKey(rec.referenceNo || mapKey);
      const matchingTender = (resolvedTenders || []).find(
        (t) =>
          String(t?.id) === String(mapKey) ||
          normalizeRefKey(t?.originalRefNo || t?.tenderFileNo || t?.referenceNo || t?.tenderNumber) === recRefNorm
      );
      const fallbackItems =
        Array.isArray(matchingTender?.items) && matchingTender.items.length > 0
          ? matchingTender.items
          : defaultSourceItems;
      const extracted = extractApprovedItemsFromManualRecord(
        rec,
        fallbackItems,
        rec.referenceNo ||
          matchingTender?.originalRefNo ||
          matchingTender?.tenderFileNo ||
          matchingTender?.referenceNo ||
          matchingTender?.tenderNumber ||
          ''
      );
      if (extracted.length > 0) {
        batchItemsToUpsert.push(...extracted);
        if (sharedTemplateItems.length === 0) {
          sharedTemplateItems = extracted;
        }
      }
    });

    // 4. Extract approved items from Automatic Tenders / eligibleRequirements
    (resolvedTenders || []).forEach((tender) => {
      const autoItems = extractApprovedItemsFromAutoTender(tender);
      if (autoItems.length > 0) {
        batchItemsToUpsert.push(...autoItems);
        if (sharedTemplateItems.length === 0) {
          sharedTemplateItems = autoItems;
        }
      }
    });

    // 5. Check existing master list for template items if sharedTemplateItems is still empty
    const currentMaster = loadApprovedRateMasterList();
    if (sharedTemplateItems.length === 0 && currentMaster.length > 0) {
      // Group unique items from currentMaster as fallback template
      const byItem = new Map();
      currentMaster.forEach((m) => {
        const nk = normalizeItemKey(m.itemName);
        if (nk && !byItem.has(nk)) {
          byItem.set(nk, m);
        }
      });
      sharedTemplateItems = Array.from(byItem.values());
    }

    // 6. Reconstruct Reference Numbers that were saved in quotationDateSettingsList, quotationCompanySqlMap,
    // or auditHistoryList, but whose manualTendersMap slot was overwritten when the user switched/edited Reference No.
    const refsWithApprovedItems = new Set();
    currentMaster.forEach((m) => {
      const nr = normalizeRefKey(m.referenceNo);
      if (nr) refsWithApprovedItems.add(nr);
    });
    batchItemsToUpsert.forEach((m) => {
      const nr = normalizeRefKey(m.referenceNo);
      if (nr) refsWithApprovedItems.add(nr);
    });

    // Build map of candidate Reference Numbers from Date Settings, Company SQL Map, Manual Map, and Audit History
    const candidateRefMetaMap = new Map();

    const ensureCandidateRef = (rawRef) => {
      const cleanRef = cleanReferenceNo(rawRef);
      const normRef = normalizeRefKey(cleanRef);
      if (
        !normRef ||
        normRef === 'all' ||
        normRef === 'n/a' ||
        normRef === 'wmo-master' ||
        normRef.includes('select reference') ||
        normRef.includes('/indent/')
      ) {
        return null;
      }
      if (!candidateRefMetaMap.has(normRef)) {
        candidateRefMetaMap.set(normRef, {
          referenceNo: cleanRef,
          quotePeriod: '',
          companies: [],
          recommendedCompany: '',
          hasSavedActivity: false,
        });
      }
      return candidateRefMetaMap.get(normRef);
    };

    allManualRecords.forEach(([, rec]) => {
      if (!rec || typeof rec !== 'object') return;
      const entry = ensureCandidateRef(rec.referenceNo);
      if (entry) {
        if (rec.isFinalApproved || rec.bottomSaveStatus === 'Saved' || rec.isLocked || rec.dateSaveStatus === 'Saved') {
          entry.hasSavedActivity = true;
        }
        if (rec.quotationPeriod && !entry.quotePeriod) {
          entry.quotePeriod = rec.quotationPeriod;
        }
        if (Array.isArray(rec.companies) && rec.companies.length > 0 && entry.companies.length === 0) {
          entry.companies = rec.companies;
        }
      }
    });

    (resolvedDateSettings || []).forEach((ds) => {
      const entry = ensureCandidateRef(ds?.referenceNo || ds?.reference_no);
      if (entry) {
        entry.hasSavedActivity = true;
        if (ds.quotationPeriod || ds.quotation_period) {
          entry.quotePeriod = ds.quotationPeriod || ds.quotation_period;
        }
      }
    });

    Object.entries(resolvedCompanyMap || {}).forEach(([refKey, compVal]) => {
      const compList = Array.isArray(compVal)
        ? compVal
        : compVal && Array.isArray(compVal.companies)
        ? compVal.companies
        : [];
      const refCandidate = (compList[0] && compList[0].referenceNo) || compVal?.referenceNo || refKey;
      const entry = ensureCandidateRef(refCandidate);
      if (entry && compList.length > 0) {
        entry.hasSavedActivity = true;
        entry.companies = compList;
      }
    });

    (resolvedAuditList || []).forEach((audit) => {
      const statusStr = String(audit?.status || '').toLowerCase();
      const actionStr = String(audit?.action || audit?.actionType || '').toLowerCase();
      if (statusStr === 'deleted' || statusStr === 'rejected' || actionStr.includes('reject') || actionStr.includes('delet')) {
        return;
      }
      const entry = ensureCandidateRef(audit?.referenceNo || audit?.reference_no);
      if (!entry) return;
      if (
        statusStr.includes('approv') ||
        statusStr.includes('save') ||
        statusStr.includes('lock') ||
        actionStr.includes('approv') ||
        actionStr.includes('comparative') ||
        actionStr.includes('bottom section') ||
        actionStr.includes('company') ||
        actionStr.includes('quotation')
      ) {
        entry.hasSavedActivity = true;
      }
      const combinedText = `${audit?.updatedData || ''} | ${audit?.remarks || ''}`;
      const recMatch = combinedText.match(/Recommended(?:\s+Company)?:\s*([^|,(]+)/i);
      if (recMatch && recMatch[1]) {
        const compName = recMatch[1].trim();
        if (
          compName &&
          !compName.toLowerCase().includes('pending') &&
          !compName.toLowerCase().includes('no valid rate')
        ) {
          entry.recommendedCompany = compName;
        }
      }
      const periodMatch = combinedText.match(/Period:\s*([^|,()]+)/i);
      if (periodMatch && periodMatch[1] && !entry.quotePeriod) {
        entry.quotePeriod = periodMatch[1].trim();
      }
    });

    // For any candidate Reference No. that doesn't yet have rows in refsWithApprovedItems,
    // check if we can reconstruct its approved items from its saved company/tender/template
    candidateRefMetaMap.forEach((metaInfo, normRef) => {
      if (refsWithApprovedItems.has(normRef)) return;
      if (!metaInfo.hasSavedActivity) return;

      // Find if there's a matching tender in resolvedTenders
      const matchingTender = (resolvedTenders || []).find(
        (t) =>
          normalizeRefKey(
            t?.originalRefNo || t?.tenderFileNo || t?.quotationRefNo || t?.referenceNo || t?.tenderNumber
          ) === normRef
      );

      const firstComp = Array.isArray(metaInfo.companies) && metaInfo.companies[0] ? metaInfo.companies[0] : null;
      const resolvedCompany = String(
        metaInfo.recommendedCompany ||
          firstComp?.name ||
          firstComp?.companyName ||
          matchingTender?.approvedVendorName ||
          (sharedTemplateItems[0] && sharedTemplateItems[0].companyName) ||
          ''
      ).trim();

      const resolvedPeriod = String(
        metaInfo.quotePeriod ||
          matchingTender?.quotationPeriod ||
          (sharedTemplateItems[0] && sharedTemplateItems[0].quotePeriod) ||
          'Q1 – April to June'
      ).trim();

      if (matchingTender && Array.isArray(matchingTender.items) && matchingTender.items.length > 0 && resolvedCompany) {
        matchingTender.items.forEach((tItem) => {
          const rateNum = Number(
            tItem.approvedRate ?? tItem.lowestRate ?? tItem.unitPrice ?? tItem.tnmscRate ?? tItem.oldRate ?? 0
          );
          if (rateNum > 0 && tItem.itemName) {
            batchItemsToUpsert.push({
              itemName: tItem.itemName,
              unit: tItem.unit || 'Nos',
              approvedRate: rateNum,
              companyName: resolvedCompany,
              quotePeriod: resolvedPeriod,
              referenceNo: metaInfo.referenceNo,
              category: tItem.category || matchingTender.category || 'MEDICINES',
              tenderMode: 'Manual Tender',
            });
          }
        });
        refsWithApprovedItems.add(normRef);
      }
    });

    let syncedList =
      batchItemsToUpsert.length > 0
        ? upsertItemsToApprovedRateMaster(batchItemsToUpsert)
        : loadApprovedRateMasterList();

    // Clean up any synthetic template items that were previously cloned from one Reference No. (e.g. R.No:001)
    // onto another Reference No. (e.g. R.No:003) when that Reference No. has its own distinct items.
    try {
      const refToOwnTenderItemNames = new Map();
      (resolvedTenders || []).forEach((t) => {
        const tRef = normalizeRefKey(
          t?.originalRefNo || t?.tenderFileNo || t?.quotationRefNo || t?.referenceNo || t?.tenderNumber
        );
        if (tRef && Array.isArray(t?.items) && t.items.length > 0) {
          const nameSet = refToOwnTenderItemNames.get(tRef) || new Set();
          t.items.forEach((it) => {
            const nk = normalizeItemKey(it?.itemName || it?.name);
            if (nk) nameSet.add(nk);
          });
          if (nameSet.size > 0) refToOwnTenderItemNames.set(tRef, nameSet);
        }
      });
      allManualRecords.forEach(([mapKey, rec]) => {
        const rRef = normalizeRefKey(rec?.referenceNo || mapKey);
        if (rRef && Array.isArray(rec?.items) && rec.items.length > 0) {
          const nameSet = refToOwnTenderItemNames.get(rRef) || new Set();
          rec.items.forEach((it) => {
            const nk = normalizeItemKey(it?.itemName || it?.name);
            if (nk) nameSet.add(nk);
          });
          if (nameSet.size > 0) refToOwnTenderItemNames.set(rRef, nameSet);
        }
      });

      // Also detect if R.No:001 items (TEST-10, TEST-11) were cloned into another reference (like R.No:003) that has its own items (Testa7, Testa8, Testa9)
      const ref001ItemKeys = new Set();
      syncedList.forEach((row) => {
        const nr = normalizeRefKey(row?.referenceNo);
        if (nr && nr.startsWith('r.no:001/')) {
          const nk = normalizeItemKey(row?.itemName);
          if (nk) ref001ItemKeys.add(nk);
        }
      });

      const itemsByRef = new Map();
      syncedList.forEach((row) => {
        const nr = normalizeRefKey(row?.referenceNo);
        if (!nr) return;
        const arr = itemsByRef.get(nr) || [];
        arr.push(row);
        itemsByRef.set(nr, arr);
      });

      let removedClonedRows = false;
      const cleanedList = syncedList.filter((row) => {
        const nr = normalizeRefKey(row?.referenceNo);
        const nk = normalizeItemKey(row?.itemName);
        if (!nr || !nk) return true;
        const ownNames = refToOwnTenderItemNames.get(nr);
        if (ownNames && ownNames.size > 0 && !ownNames.has(nk) && ref001ItemKeys.has(nk)) {
          removedClonedRows = true;
          return false;
        }
        if (!nr.startsWith('r.no:001/') && ref001ItemKeys.has(nk)) {
          const refRows = itemsByRef.get(nr) || [];
          const hasNon001Items = refRows.some((r) => !ref001ItemKeys.has(normalizeItemKey(r?.itemName)));
          if (hasNon001Items) {
            removedClonedRows = true;
            return false;
          }
        }
        return true;
      });

      if (removedClonedRows) {
        saveApprovedRateMasterList(cleanedList);
        syncedList = cleanedList;
      }
    } catch {}

    // Compute unique Approved Reference Numbers in order
    const uniqueRefSet = new Set();
    const approvedReferenceNumbers = [];
    syncedList.forEach((item) => {
      const cleanRef = cleanReferenceNo(item?.referenceNo);
      const normRef = normalizeRefKey(cleanRef);
      if (normRef && !uniqueRefSet.has(normRef)) {
        uniqueRefSet.add(normRef);
        approvedReferenceNumbers.push(cleanRef);
      }
    });

    return {
      allApprovedItems: syncedList,
      approvedReferenceNumbers,
      totalApprovedReferenceCount: approvedReferenceNumbers.length,
    };
  } catch (err) {
    console.error('Error in synchronizeAllApprovedRatesAndReferences:', err);
    const fallbackList = loadApprovedRateMasterList();
    const uniqueRefs = Array.from(
      new Set(fallbackList.map((i) => cleanReferenceNo(i?.referenceNo)).filter(Boolean))
    );
    return {
      allApprovedItems: fallbackList,
      approvedReferenceNumbers: uniqueRefs,
      totalApprovedReferenceCount: uniqueRefs.length,
    };
  }
}

/**
 * Removes Approved Rate Master records for a specific Reference No. from local storage caches.
 */
export function removeApprovedRateItemsByReferenceNo(referenceNo) {
  const normTarget = normalizeRefKey(referenceNo);
  const current = loadApprovedRateMasterList();
  if (!normTarget) return current;
  const filtered = current.filter((row) => normalizeRefKey(row?.referenceNo) !== normTarget);
  saveApprovedRateMasterList(filtered);
  return filtered;
}

const normalizeDialysisAwareName = (name) => {
  return normalizeItemKey(name)
    .replace(/\bavf\b/g, 'avfistula')
    .replace(/\bav\s*fistula\b/g, 'avfistula')
    .replace(/\bcitrosteril\b/g, 'citrosterile')
    .replace(/\bfor\s*hd\b/g, '')
    .replace(/\bvital\b/g, '')
    .replace(/\bsolution\b/g, '')
    .trim();
};

/**
 * Dynamically resolves the latest active (LIVE) Approved Price List record for an item
 * without using any hardcoded rates or company names.
 */
export function resolveLatestApprovedPriceEntry(item, masterList = []) {
  if (!item) return null;
  const source =
    Array.isArray(masterList) && masterList.length > 0
      ? masterList
      : loadApprovedRateMasterList();
  if (!Array.isArray(source) || source.length === 0) return null;

  const liveEntries = source.filter((rec) => {
    if (!rec || !rec.itemName) return false;
    const rate = Number(rec.approvedRate ?? rec.lowestRate ?? 0);
    const comp = String(rec.companyName || rec.approvedCompany || rec.lowestCompany || '').trim();
    if (rate <= 0 || !comp || comp === '—') return false;
    const st = String(rec.quotationStatus || 'LIVE').trim().toUpperCase();
    return st !== 'LAPSED_APPROVED' && st !== 'UPCOMING';
  });

  const pool = liveEntries.length > 0 ? liveEntries : source.filter((r) => Number(r?.approvedRate ?? 0) > 0);
  if (pool.length === 0) return null;

  const itemNorm = normalizeItemKey(item.itemName);
  const itemDialysisNorm = normalizeDialysisAwareName(item.itemName);
  const itemCode = String(item.drugCode || item.autoDrugCode || '').trim().toLowerCase();
  const itemRefNorm = normalizeRefKey(item.referenceNo || '');

  const scoreAndSortLatest = (candidates) => {
    if (!candidates || candidates.length === 0) return null;
    const sorted = [...candidates].sort((a, b) => {
      const aDates = deriveQuotationPeriodFromTo(a?.quotePeriod, a?.quotationFromDate, a?.quotationToDate);
      const bDates = deriveQuotationPeriodFromTo(b?.quotePeriod, b?.quotationFromDate, b?.quotationToDate);
      const toDiff = parseDateToSortInt(bDates.toDate) - parseDateToSortInt(aDates.toDate);
      if (toDiff !== 0) return toDiff;
      const fromDiff = parseDateToSortInt(bDates.fromDate) - parseDateToSortInt(aDates.fromDate);
      if (fromDiff !== 0) return fromDiff;
      return String(b?.referenceNo || '').localeCompare(String(a?.referenceNo || ''));
    });
    return sorted[0];
  };

  // 1. Exact Reference No. + Item Name match (when item already carries an active quotation referenceNo)
  if (itemRefNorm && !itemRefNorm.includes('indent')) {
    const refExact = pool.filter(
      (r) =>
        normalizeRefKey(r.referenceNo) === itemRefNorm &&
        (normalizeItemKey(r.itemName) === itemNorm ||
          (itemCode && String(r.drugCode || r.autoDrugCode || '').trim().toLowerCase() === itemCode))
    );
    const best = scoreAndSortLatest(refExact);
    if (best) return best;
  }

  // 2. Exact normalized Item Name match across LIVE approved records (latest period wins)
  if (itemNorm) {
    const nameExact = pool.filter((r) => normalizeItemKey(r.itemName) === itemNorm);
    const best = scoreAndSortLatest(nameExact);
    if (best) return best;
  }

  // 3. Drug Code match (only if itemName is missing or closely related)
  if (itemCode) {
    const codeExact = pool.filter(
      (r) =>
        String(r.drugCode || r.autoDrugCode || '').trim().toLowerCase() === itemCode &&
        (!itemDialysisNorm || normalizeDialysisAwareName(r.itemName) === itemDialysisNorm)
    );
    const best = scoreAndSortLatest(codeExact);
    if (best) return best;
  }

  // 4. Dialysis / synonym-aware normalized name match (e.g. AVF NEEDLE 16 G <-> AV Fistula Needle 16G, CITROSTERIL <-> Citrosterile Solution)
  if (itemDialysisNorm) {
    const aliasMatches = pool.filter((r) => {
      const recDial = normalizeDialysisAwareName(r.itemName);
      return (
        recDial === itemDialysisNorm ||
        (recDial.length >= 6 &&
          itemDialysisNorm.length >= 6 &&
          (recDial.includes(itemDialysisNorm) || itemDialysisNorm.includes(recDial)))
      );
    });
    const best = scoreAndSortLatest(aliasMatches);
    if (best) return best;
  }

  return null;
}

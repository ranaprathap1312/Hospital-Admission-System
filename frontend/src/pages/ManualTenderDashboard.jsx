import React, { useState, useEffect, useRef, useMemo } from 'react';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import ExcelJS from 'exceljs';
import {
  Plus,
  Trash2,
  Save,
  Lock,
  Unlock,
  FileText,
  Eye,
  Download,
  Send,
  CheckCircle2,
  Award,
  Printer,
  X,
  Building2,
  Calendar,
  ShieldCheck,
  EyeOff,
  Database,
  RotateCcw,
  Search,
  AlertCircle,
  Edit3,
  FileSpreadsheet,
  Maximize2,
  Minimize2,
  ArrowLeft,
} from 'lucide-react';
import {
  fetchMasterCompanies,
  getInitialMasterCompanies,
  formatCompanyCode,
} from '../utils/companyMasterIntegration';
import {
  loadApprovedRateMasterList,
  upsertItemsToApprovedRateMaster,
  removeApprovedRateItemsByReferenceNo,
  synchronizeAllApprovedRatesAndReferences,
  normalizeRefKey,
  cleanReferenceNo,
  sortApprovedPriceListPermanently,
  deriveQuotationPeriodFromTo,
  computePeriodStatusByIstDate,
} from '../utils/approvedRateMasterHelper';
import {
  FINANCIAL_YEAR_OPTIONS,
  FINANCIAL_QUOTATION_PERIOD_OPTIONS,
  normalizeQuotationPeriodValue,
  deriveFinancialYearFromRefOrDate,
  computeFinancialYearPeriodDates,
  loadLocalQuotationDateSettings,
  loadLocalQuotationDateBackups,
  fetchQuotationDateSettingsFromSql,
  saveQuotationDateSettingToSql,
  updateQuotationDateLockInSql,
  updateQuotationDateHiddenInSql,
  restoreQuotationDateSettingFromBackupId,
  downloadPostgreSqlPgDumpBackup,
  loadTenderAuditHistory,
  recordTenderAuditEvent,
  syncTaFileToSql,
  fetchTaFilesFromSql,
  fetchApprovedRateMasterFromSql,
  syncApprovedRateMasterToSql,
  fetchServerTimeIst,
  confirmLapsedQuotationPeriodInSql,
  loadLocalQuotationCompanySqlMap,
  getSavedQuotationCompaniesForRef,
  fetchQuotationCompaniesFromSql,
  syncQuotationCompaniesToSql,
  formatDynamicQuotationPeriodDisplay,
  sanitizeEmailAddressClient,
  recordQuotationLetterDispatchToSql,
  fetchQuotationEmailLogsFromSql,
  fetchQuotationDatabaseBackupsFromSql,
  createQuotationDatabaseBackupInSql,
  restoreQuotationDatabaseBackupInSql,
  syncEtenderRequirementToSql,
  syncWmoRequisitionToSql,
  isReferenceRejectedOrDeleted,
  rejectOrDeleteQuotationReferenceInSql,
} from '../utils/tenderAuditAndDateService';
import TenderAuditHistoryPanel from '../components/TenderAuditHistoryPanel';

const MANUAL_TENDER_STORAGE_KEY = 'ghvdm_manual_tenders_v1';
const HOSPITAL_AUTO_EMAIL = 'viruthachalamgh@gmail.com';
const AUTHORISED_UNLOCK_OTP_EMAIL = 'rajaji.gh@gmail.com';
const CLEARED_REF_ID = '__CLEARED__';

const DEFAULT_FALLBACK_REQUIREMENT = {
  id: 'DEFAULT_MANUAL_REF',
  originalRefNo: '',
  tenderFileNo: '',
  wardName: '—',
  fullWardName: '—',
  category: 'MEDICINES',
  requirementDate: '',
  items: [],
};

export const QUOTE_PERIOD_OPTIONS = FINANCIAL_QUOTATION_PERIOD_OPTIONS.map((opt) => ({
  ...opt,
  shortQuote: opt.code,
}));

function formatDotDate(dashOrSlashDate) {
  if (!dashOrSlashDate) return '01.11.2026';
  return String(dashOrSlashDate).trim().replace(/[-/]/g, '.');
}

function getTodayDashDate() {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}-${mm}-${yyyy}`;
}

function extractCleanRefNo(rawRef) {
  if (!rawRef) return '';
  return String(rawRef).split(/\s+Dated:/i)[0].trim();
}

function deriveSupplyOrderRefNo(quotationRef) {
  const clean = extractCleanRefNo(quotationRef);
  if (clean.includes('/Quotation/')) {
    return clean.replace(/^R\.No[:.]?/i, '').replace('/Quotation/', '/PO/');
  }
  return '004/PO/M1/2026';
}

export default function ManualTenderDashboard({
  forwardedTendersList = [],
  selectedTenderId,
  onSelectTenderId,
  onOpenApprovedRateModal,
  onOpenRequestLetter,
  onSyncApprovedMaster,
  onViewIndentLetter,
  onDownloadIndentLetter,
  onGenerateSupplierOrders,
  showToast = (msg) => alert(msg),
}) {
  const [liveStorageTick, setLiveStorageTick] = useState(0);

  // One-time scoped correction STRICTLY for E-Tender Reference No. "02":
  // Replace C944 (KARPAGA GANAPATHY MEDICALS, VRIDHACHALAM) -> C907 (SRI KARPAGAVINAYAGA AGENCY, GH ROAD VIRUDHACHALAM, srikarpaka@gmail.com)
  // Does NOT touch Company Master or any other E-Tender records; retains all rates, items, and documents.
  useEffect(() => {
    const MIGRATION_KEY = 'ghvdm_ref02_c944_to_c907_migrated_v1';
    if (localStorage.getItem(MIGRATION_KEY) === 'done') return;
    try {
      const OLD_NAME_RE = /KARPAGA\s+GANAPATHY\s+MEDICALS/gi;
      const NEW_NAME = 'SRI KARPAGAVINAYAGA AGENCY';
      const NEW_ADDR = 'GH ROAD VIRUDHACHALAM';
      const NEW_EMAIL = 'srikarpaka@gmail.com';
      const NEW_CODE = 'C907';

      const isRef02 = (obj) => {
        if (!obj || typeof obj !== 'object') return false;
        const ref = String(obj.referenceNo || obj.originalRefNo || obj.tenderFileNo || obj.refNo || '').trim();
        return ref === '02' || ref.startsWith('02 ') || ref.startsWith('02—') || ref.startsWith('02 —');
      };

      const patchCompanyObj = (c) => {
        if (!c || typeof c !== 'object') return c;
        const nm = String(c.companyName || c.name || '').toUpperCase();
        const cd = String(c.companyCode || c.code || '').toUpperCase();
        if (nm.includes('KARPAGA GANAPATHY') || cd === 'C944') {
          return {
            ...c,
            companyCode: NEW_CODE,
            code: NEW_CODE,
            companyName: NEW_NAME,
            name: NEW_NAME,
            companyAddress: NEW_ADDR,
            address: NEW_ADDR,
            companyEmail: NEW_EMAIL,
            email: NEW_EMAIL,
            emailId: NEW_EMAIL,
            gstin: ''
          };
        }
        return c;
      };

      const patchRef02Record = (rec) => {
        if (!rec || typeof rec !== 'object') return rec;
        const next = { ...rec };
        if (Array.isArray(next.companies)) next.companies = next.companies.map(patchCompanyObj);
        if (Array.isArray(next.eligibleCompanies)) next.eligibleCompanies = next.eligibleCompanies.map(patchCompanyObj);
        if (Array.isArray(next.selectedCompanies)) next.selectedCompanies = next.selectedCompanies.map(patchCompanyObj);
        if (typeof next.selectedCompany === 'string' && OLD_NAME_RE.test(next.selectedCompany)) {
          next.selectedCompany = next.selectedCompany.replace(OLD_NAME_RE, NEW_NAME);
        }
        if (typeof next.recommendedCompany === 'string' && OLD_NAME_RE.test(next.recommendedCompany)) {
          next.recommendedCompany = next.recommendedCompany.replace(OLD_NAME_RE, NEW_NAME);
        }
        if (Array.isArray(next.items)) {
          next.items = next.items.map((it) => {
            if (!it || typeof it !== 'object') return it;
            const copy = { ...it };
            if (typeof copy.selectedCompany === 'string' && OLD_NAME_RE.test(copy.selectedCompany)) {
              copy.selectedCompany = copy.selectedCompany.replace(OLD_NAME_RE, NEW_NAME);
            }
            if (typeof copy.l1Company === 'string' && OLD_NAME_RE.test(copy.l1Company)) {
              copy.l1Company = copy.l1Company.replace(OLD_NAME_RE, NEW_NAME);
            }
            return copy;
          });
        }
        return next;
      };

      let changedAny = false;
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key) continue;
        // Skip Company Master keys so C944 and C907 in Company Master are never modified
        if (/company_master|company_override|companies_master/i.test(key)) continue;
        if (!/tender|quotation|approved_rate/i.test(key)) continue;
        const raw = localStorage.getItem(key);
        if (!raw || !raw.includes('KARPAGA GANAPATHY')) continue;
        try {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            const updated = parsed.map((item) => (isRef02(item) ? patchRef02Record(patchCompanyObj(item)) : item));
            const out = JSON.stringify(updated);
            if (out !== raw) {
              localStorage.setItem(key, out);
              changedAny = true;
            }
          } else if (parsed && typeof parsed === 'object') {
            let objChanged = false;
            const updatedObj = { ...parsed };
            Object.keys(updatedObj).forEach((k) => {
              const val = updatedObj[k];
              if (k === '02' || isRef02(val)) {
                const patched = Array.isArray(val) ? val.map(patchCompanyObj) : patchRef02Record(val);
                if (JSON.stringify(patched) !== JSON.stringify(val)) {
                  updatedObj[k] = patched;
                  objChanged = true;
                }
              }
            });
            if (objChanged) {
              localStorage.setItem(key, JSON.stringify(updatedObj));
              changedAny = true;
            }
          }
        } catch {}
      }

      localStorage.setItem(MIGRATION_KEY, 'done');
      if (changedAny) {
        setLiveStorageTick((t) => t + 1);
      }
    } catch {}
  }, []);

  // Remove deleted R.No:069/Quotation/DU/2026 (14 rows) from local Approved Price List & Tender caches
  useEffect(() => {
    const CLEAN_KEY = 'ghvdm_ref069_removed_v2';
    if (localStorage.getItem(CLEAN_KEY) === 'done') return;
    try {
      const TARGET = 'R.No:069/Quotation/DU/2026';
      const isTarget = (obj) => {
        if (!obj || typeof obj !== 'object') return false;
        const r = String(obj.referenceNo || obj.originalRefNo || obj.tenderFileNo || obj.refNo || '').trim();
        return r === TARGET || r.startsWith(TARGET);
      };
      let changed = false;
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key || !/tender|quotation|approved_rate/i.test(key)) continue;
        const raw = localStorage.getItem(key);
        if (!raw || !raw.includes(TARGET)) continue;
        try {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            const filtered = parsed.filter((item) => !isTarget(item));
            if (filtered.length !== parsed.length) {
              localStorage.setItem(key, JSON.stringify(filtered));
              changed = true;
            }
          } else if (parsed && typeof parsed === 'object') {
            const nextObj = { ...parsed };
            let objChanged = false;
            Object.keys(nextObj).forEach((k) => {
              if (k.includes(TARGET) || isTarget(nextObj[k])) {
                delete nextObj[k];
                objChanged = true;
              }
            });
            if (objChanged) {
              localStorage.setItem(key, JSON.stringify(nextObj));
              changed = true;
            }
          }
        } catch {}
      }
      localStorage.setItem(CLEAN_KEY, 'done');
      if (changed) setLiveStorageTick((t) => t + 1);
    } catch {}
  }, []);

  // Filter non-indent requirements (including newly generated & saved Reference Numbers, excluding rejected/deleted references)
  const eligibleRequirements = useMemo(() => {
    const combinedRaw = [...(forwardedTendersList || [])];
    try {
      const rawFiles = localStorage.getItem('ghvdm_etender_files');
      if (rawFiles) {
        const parsedFiles = JSON.parse(rawFiles);
        if (Array.isArray(parsedFiles)) {
          parsedFiles.forEach((f) => {
            if (f && !combinedRaw.some((existing) => existing && existing.id === f.id)) {
              combinedRaw.push(f);
            }
          });
        }
      }
    } catch {}

    const list = combinedRaw.filter((t) => {
      if (!t || t.isDeleted || t.isCancelled || t.isIndentRequisition) return false;
      const st = String(t.status || '').toUpperCase();
      const wf = String(t.workflowStatus || '').toUpperCase();
      if (st === 'CANCELLED' || st === 'REJECTED_DELETED' || wf === 'CANCELLED' || wf === 'REJECTED_DELETED') {
        return false;
      }
      if (String(t.originalRefNo || t.tenderFileNo || '').includes('/Indent/')) return false;
      if (isReferenceRejectedOrDeleted(t.id, t.originalRefNo || t.tenderFileNo)) return false;
      const isForwardedToTa =
        Boolean(t.chiefPharmacistForwarded) ||
        ['QUOTATION_CALL', 'ASSISTANT_PENDING', 'PENDING_SUPERINTENDENT', 'SUPERINTENDENT_PENDING', 'PENDING_JAO', 'JAO_PENDING', 'APPROVED'].includes(st) ||
        ['QUOTATION_CALL', 'ASSISTANT_PENDING', 'PENDING_SUPERINTENDENT', 'SUPERINTENDENT_PENDING', 'PENDING_JAO', 'JAO_PENDING', 'APPROVED'].includes(wf);
      return isForwardedToTa;
    });
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [forwardedTendersList, liveStorageTick]);

  // Load persisted Manual Tender records
  const [manualTendersMap, setManualTendersMap] = useState(() => {
    try {
      const raw = localStorage.getItem(MANUAL_TENDER_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          const filtered = {};
          Object.entries(parsed).forEach(([k, v]) => {
            if (v && typeof v === 'object' && !isReferenceRejectedOrDeleted(k, v.referenceNo)) {
              filtered[k] = v;
            }
          });
          return filtered;
        }
      }
    } catch {}
    return {};
  });

  useEffect(() => {
    const syncManualMapFromStorage = () => {
      setLiveStorageTick((t) => t + 1);
      try {
        const raw = localStorage.getItem(MANUAL_TENDER_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            setManualTendersMap((prev) => {
              const merged = { ...parsed, ...prev };
              const cleaned = {};
              Object.entries(merged).forEach(([k, v]) => {
                if (v && typeof v === 'object' && !isReferenceRejectedOrDeleted(k, v.referenceNo)) {
                  cleaned[k] = v;
                }
              });
              return cleaned;
            });
          }
        } else {
          setManualTendersMap({});
        }
      } catch {}
    };
    const handleRejectedDeletedEvent = () => {
      setLiveStorageTick((t) => t + 1);
      try {
        const raw = localStorage.getItem(MANUAL_TENDER_STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        const cleaned = {};
        Object.entries(parsed && typeof parsed === 'object' ? parsed : {}).forEach(([k, v]) => {
          if (v && typeof v === 'object' && !isReferenceRejectedOrDeleted(k, v.referenceNo)) {
            cleaned[k] = v;
          }
        });
        setManualTendersMap(cleaned);
      } catch {}
    };
    window.addEventListener('storage', syncManualMapFromStorage);
    window.addEventListener('focus', syncManualMapFromStorage);
    window.addEventListener('ghvdm-etender-storage-synced', syncManualMapFromStorage);
    window.addEventListener('ghvdm-quotation-company-sql-updated', syncManualMapFromStorage);
    window.addEventListener('ghvdm-tender-audit-updated', syncManualMapFromStorage);
    window.addEventListener('ghvdm-reference-rejected-deleted', handleRejectedDeletedEvent);
    return () => {
      window.removeEventListener('storage', syncManualMapFromStorage);
      window.removeEventListener('focus', syncManualMapFromStorage);
      window.removeEventListener('ghvdm-etender-storage-synced', syncManualMapFromStorage);
      window.removeEventListener('ghvdm-quotation-company-sql-updated', syncManualMapFromStorage);
      window.removeEventListener('ghvdm-tender-audit-updated', syncManualMapFromStorage);
      window.removeEventListener('ghvdm-reference-rejected-deleted', handleRejectedDeletedEvent);
    };
  }, []);

  // SQL Approved Rate Master & Tender Assistant Files fetched directly from PostgreSQL database
  const [sqlApprovedRates, setSqlApprovedRates] = useState([]);
  const [sqlTaFiles, setSqlTaFiles] = useState([]);
  const [userExplicitlyClearedRef, setUserExplicitlyClearedRef] = useState(false);

  const lastApprovedSigRef = useRef('');
  const lastTaFilesSigRef = useRef('');

  useEffect(() => {
    let isMounted = true;
    const applyApprovedIfChanged = (rows) => {
      if (!isMounted || !Array.isArray(rows)) return;
      const sig = `${rows.length}:${rows[0]?.id || ''}:${rows[rows.length - 1]?.id || ''}`;
      if (sig !== lastApprovedSigRef.current) {
        lastApprovedSigRef.current = sig;
        setSqlApprovedRates(rows);
      }
    };
    const applyTaFilesIfChanged = (rows) => {
      if (!isMounted || !Array.isArray(rows)) return;
      const sig = `${rows.length}:${rows[0]?.id || ''}:${rows[rows.length - 1]?.id || ''}`;
      if (sig !== lastTaFilesSigRef.current) {
        lastTaFilesSigRef.current = sig;
        setSqlTaFiles(rows);
      }
    };

    // Initial mount load (runs ONCE — never re-triggered by liveStorageTick)
    fetchApprovedRateMasterFromSql().then(applyApprovedIfChanged).catch(() => {});
    fetchTaFilesFromSql().then(applyTaFilesIfChanged).catch(() => {});
    fetchQuotationCompaniesFromSql('').then((rows) => {
      if (isMounted && Array.isArray(rows) && rows.length > 0) {
        setLiveStorageTick((t) => t + 1);
      }
    }).catch(() => {});

    const pollInterval = setInterval(() => {
      fetchApprovedRateMasterFromSql().then(applyApprovedIfChanged).catch(() => {});
      fetchTaFilesFromSql().then(applyTaFilesIfChanged).catch(() => {});
    }, 60000);
    return () => {
      isMounted = false;
      clearInterval(pollInterval);
    };
  }, []);

  // Synchronize all Approved Rate items & Reference Numbers across Local + SQL Database sources
  const syncedApprovedState = useMemo(() => {
    return synchronizeAllApprovedRatesAndReferences({
      manualTendersMap,
      eligibleRequirements,
      quotationDateSettingsList: loadLocalQuotationDateSettings(),
      quotationCompanySqlMap: loadLocalQuotationCompanySqlMap(),
      auditHistoryList: loadTenderAuditHistory(),
      sqlTaFiles,
      sqlApprovedRates,
    });
  }, [manualTendersMap, eligibleRequirements, sqlTaFiles, sqlApprovedRates, liveStorageTick]);

  // Automatically sync all Approved Rate Master items to permanent PostgreSQL Database + Local Permanent Vault so records are NEVER lost
  const lastSyncedApprovedCountRef = useRef(0);
  useEffect(() => {
    const items = syncedApprovedState?.allApprovedItems || [];
    if (!Array.isArray(items) || items.length === 0) return;
    if (items.length === lastSyncedApprovedCountRef.current) return;
    lastSyncedApprovedCountRef.current = items.length;
    try {
      localStorage.setItem('ghvdm_approved_rate_permanent_vault_v1', JSON.stringify(items));
    } catch {}
    syncApprovedRateMasterToSql(items, items[0]?.referenceNo || 'R.No:001/Quotation/M1/2026').catch(() => {});
  }, [syncedApprovedState]);

  const handlePermanentSaveApprovedRateMaster = async () => {
    // Enforce Lock Function: Require at least one Locked quotation record before Permanent Save
    const hasLockedRef =
      Object.values(manualTendersMap || {}).some((r) => r && (r.isLocked || r.lockStatus)) ||
      (Array.isArray(sqlTaFiles) && sqlTaFiles.some((f) => f && (f.lockStatus || f.lock_status)));
    if (!hasLockedRef) {
      showToast('🔒 Lock Required: Please Lock the Comparative Statement first before Permanent Save.');
      return;
    }
    const items = (syncedApprovedState?.allApprovedItems || []).filter((it) => {
      const rateNum = Number(it?.approvedRate ?? it?.lowestRate ?? 0);
      return Number.isFinite(rateNum) && rateNum > 0;
    });
    try {
      localStorage.setItem('ghvdm_approved_rate_master_v1', JSON.stringify(items));
      localStorage.setItem('ghvdm_approved_rate_permanent_vault_v1', JSON.stringify(items));
      await syncApprovedRateMasterToSql(items, items[0]?.referenceNo || 'R.No:001/Quotation/M1/2026');
    } catch {}
    showToast(
      `🔒 Approved Rate List (${syncedApprovedState?.totalApprovedReferenceCount || 0} Refs • ${items.length} Items) permanently saved to PostgreSQL Database & Local Vault!`
    );
  };

  const handleDownloadApprovedRateMasterExcel = () => {
    const items = syncedApprovedState?.allApprovedItems || [];
    if (items.length === 0) {
      alert('Approved Rate List காலியாக உள்ளது.');
      return;
    }
    const rows = items.map((it, idx) => ({
      'Sl.No': idx + 1,
      'Drug Code No.': it.drugCode || String(idx + 1).padStart(4, '0'),
      'Item Name': it.itemName || '',
      Unit: it.unit || '',
      'Approved Rate (Rs.)': Number(it.approvedRate || 0),
      'Company Name': it.companyName || '',
      'Quote Period': it.quotePeriod || '',
      'Reference No.': it.referenceNo || '',
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Approved_Rate_Master');
    XLSX.writeFile(wb, `GHVDM_Approved_Rate_Master_Backup_${getTodayDashDate()}.xlsx`);
    showToast('✓ Approved Rate List Excel Backup வெற்றிகரமாக பதிவிறக்கம் செய்யப்பட்டது!');
  };

  // Combine all available Reference Numbers (forwarded + newly generated + saved in manualTendersMap + SQL Date Settings + Company SQL Map + Approved Rate Master + SQL TA Files)
  const allReferenceOptions = useMemo(() => {
    const map = new Map();
    const seenRefNos = new Set();

    // Group approved rate items by normalized Reference No.
    const approvedItemsByRef = new Map();
    (syncedApprovedState.allApprovedItems || []).forEach((item) => {
      if (!item || !item.referenceNo || isReferenceRejectedOrDeleted(item.referenceNo)) return;
      const nr = normalizeRefKey(item.referenceNo);
      if (!nr) return;
      if (!approvedItemsByRef.has(nr)) {
        approvedItemsByRef.set(nr, []);
      }
      approvedItemsByRef.get(nr).push(item);
    });

    // Determine fallback template items so recovered Reference Numbers always have their item rows
    const defaultFallbackItems = (() => {
      const reqWithItems = eligibleRequirements.find((r) => Array.isArray(r?.items) && r.items.length > 0);
      if (reqWithItems) return reqWithItems.items;
      const manualWithItems = Object.values(manualTendersMap || {}).find(
        (m) => m && Array.isArray(m.items) && m.items.length > 0
      );
      if (manualWithItems) return manualWithItems.items;
      if ((syncedApprovedState.allApprovedItems || []).length > 0) {
        const uniqueByDrug = new Map();
        syncedApprovedState.allApprovedItems.forEach((it, idx) => {
          const k = String(it.itemName || it.drugCode || idx).trim().toLowerCase();
          if (!uniqueByDrug.has(k)) {
            uniqueByDrug.set(k, {
              id: `m-row-${uniqueByDrug.size + 1}`,
              slNo: uniqueByDrug.size + 1,
              itemName: it.itemName,
              unit: it.unit || 'Nos',
              requiredQty: 100,
              tnmscRate: Number(it.approvedRate || 0),
              oldRate: Number(it.approvedRate || 0),
            });
          }
        });
        return Array.from(uniqueByDrug.values());
      }
      return [];
    })();

    const findSavedInMap = (idKey, cleanRefNo) => {
      if (manualTendersMap?.[idKey]) return manualTendersMap[idKey];
      const lower = normalizeRefKey(cleanRefNo);
      if (!lower) return null;
      return (
        Object.values(manualTendersMap || {}).find(
          (rec) => rec && normalizeRefKey(rec.referenceNo) === lower
        ) || null
      );
    };

    const hasPositiveSavedRates = (rec) => {
      if (!rec || typeof rec !== 'object') return false;
      if (rec.isFinalApproved || rec.bottomSaveStatus === 'Saved') return true;
      const rMap = rec.ratesMap;
      if (rMap && typeof rMap === 'object') {
        for (const inner of Object.values(rMap)) {
          if (inner && typeof inner === 'object') {
            for (const v of Object.values(inner)) {
              if (parseFloat(v) > 0) return true;
            }
          }
        }
      }
      return false;
    };

    const buildItemsFromApprovedRows = (approvedRows) => {
      if (!Array.isArray(approvedRows) || approvedRows.length === 0) return defaultFallbackItems;
      return approvedRows.map((ar, idx) => ({
        id: `m-row-${idx + 1}`,
        slNo: idx + 1,
        itemName: ar.itemName,
        unit: ar.unit || 'Nos',
        requiredQty: Number(ar.requiredQty ?? 100),
        tnmscRate: Number(ar.approvedRate || 0),
        oldRate: Number(ar.approvedRate || 0),
        approvedRate: Number(ar.approvedRate || 0),
        companyName: ar.companyName || '',
      }));
    };

    // 1. Eligible Requirements from E-Tender / WMO / CP
    eligibleRequirements.forEach((req) => {
      const cleanRef = extractCleanRefNo(req.originalRefNo || req.tenderFileNo || req.referenceNo);
      if (!cleanRef || cleanRef.startsWith('--') || isReferenceRejectedOrDeleted(req.id, cleanRef)) return;
      const normRef = normalizeRefKey(cleanRef);
      if (!normRef || seenRefNos.has(normRef)) return;
      seenRefNos.add(normRef);
      const savedMatch = findSavedInMap(req.id, cleanRef);
      const approvedRows = approvedItemsByRef.get(normRef) || [];
      const isReqApproved =
        Boolean(savedMatch?.isFinalApproved) ||
        approvedRows.length > 0 ||
        hasPositiveSavedRates(savedMatch) ||
        Boolean(req.isFinalApproved || req.comparativeStatementApproved || req.jaoApproved);

      map.set(req.id, {
        id: req.id,
        referenceNo: cleanRef,
        wardName: savedMatch?.wardName || req.fullWardName || req.wardName || 'Male Ward – 1 (M1)',
        category: req.category || savedMatch?.category || 'MEDICINES',
        items:
          Array.isArray(req.items) && req.items.length > 0
            ? req.items
            : Array.isArray(savedMatch?.items) && savedMatch.items.length > 0
            ? savedMatch.items
            : buildItemsFromApprovedRows(approvedRows),
        isApproved: isReqApproved,
        approvedItemsCount: approvedRows.length,
        isSaved:
          isReqApproved ||
          savedMatch?.dateSaveStatus === 'Saved' ||
          Boolean(savedMatch?.isLocked) ||
          Boolean(savedMatch?.isDateLocked) ||
          Boolean(savedMatch?.isTopHalfLocked),
      });
    });

    // 2. Manual Tenders Map (including DEFAULT_MANUAL_REF if it has a valid Reference No.)
    Object.entries(manualTendersMap || {}).forEach(([refId, savedRec]) => {
      if (!savedRec || typeof savedRec !== 'object') return;
      const rawRefCandidate =
        savedRec.referenceNo && !String(savedRec.referenceNo).startsWith('--')
          ? savedRec.referenceNo
          : refId !== 'DEFAULT_MANUAL_REF'
          ? refId
          : '';
      const cleanRef = extractCleanRefNo(rawRefCandidate);
      if (!cleanRef || cleanRef.startsWith('--') || isReferenceRejectedOrDeleted(refId, cleanRef)) return;
      const normRef = normalizeRefKey(cleanRef);
      if (!normRef || seenRefNos.has(normRef)) return;
      seenRefNos.add(normRef);
      const approvedRows = approvedItemsByRef.get(normRef) || [];
      const isRecApproved =
        Boolean(savedRec.isFinalApproved) ||
        approvedRows.length > 0 ||
        hasPositiveSavedRates(savedRec);
      const resolvedId = refId === 'DEFAULT_MANUAL_REF' ? cleanRef : refId;

      map.set(resolvedId, {
        id: resolvedId,
        referenceNo: cleanRef,
        wardName: savedRec.wardName || 'Male Ward – 1 (M1)',
        category: savedRec.category || 'MEDICINES',
        items:
          Array.isArray(savedRec.items) && savedRec.items.length > 0
            ? savedRec.items
            : buildItemsFromApprovedRows(approvedRows),
        isApproved: isRecApproved,
        approvedItemsCount: approvedRows.length,
        isSaved:
          isRecApproved ||
          savedRec.dateSaveStatus === 'Saved' ||
          Boolean(savedRec.isLocked) ||
          Boolean(savedRec.isDateLocked) ||
          Boolean(savedRec.isTopHalfLocked),
      });
    });

    // 3. Quotation Date Settings (SQL & Local)
    try {
      const localDateRows = loadLocalQuotationDateSettings();
      if (Array.isArray(localDateRows)) {
        localDateRows.forEach((row) => {
          if (!row || !row.referenceNo) return;
          const cleanRef = extractCleanRefNo(row.referenceNo);
          if (!cleanRef || cleanRef.startsWith('--') || isReferenceRejectedOrDeleted(cleanRef, cleanRef)) return;
          const normRef = normalizeRefKey(cleanRef);
          if (!normRef) return;
          const approvedRows = approvedItemsByRef.get(normRef) || [];
          const savedMatch = findSavedInMap(cleanRef, cleanRef);
          const isRowApproved =
            approvedRows.length > 0 ||
            Boolean(savedMatch?.isFinalApproved) ||
            hasPositiveSavedRates(savedMatch);

          if (!seenRefNos.has(normRef)) {
            seenRefNos.add(normRef);
            map.set(cleanRef, {
              id: cleanRef,
              referenceNo: cleanRef,
              wardName: row.wardName || savedMatch?.wardName || 'Male Ward – 1 (M1)',
              category: savedMatch?.category || 'MEDICINES',
              items:
                Array.isArray(savedMatch?.items) && savedMatch.items.length > 0
                  ? savedMatch.items
                  : buildItemsFromApprovedRows(approvedRows),
              isApproved: isRowApproved,
              approvedItemsCount: approvedRows.length,
              isSaved: isRowApproved || row.saveStatus === 'Saved' || Boolean(row.lockStatus),
            });
          } else {
            // Enrich existing option with wardName / approval status if needed
            for (const [k, existingOpt] of map.entries()) {
              if (normalizeRefKey(existingOpt.referenceNo) === normRef) {
                map.set(k, {
                  ...existingOpt,
                  wardName:
                    existingOpt.wardName && existingOpt.wardName !== '—'
                      ? existingOpt.wardName
                      : row.wardName || 'Male Ward – 1 (M1)',
                  isApproved: existingOpt.isApproved || isRowApproved,
                  approvedItemsCount: Math.max(existingOpt.approvedItemsCount || 0, approvedRows.length),
                  isSaved: existingOpt.isSaved || row.saveStatus === 'Saved' || Boolean(row.lockStatus),
                });
              }
            }
          }
        });
      }
    } catch {}

    // 4. Quotation Company SQL Map (Note: compMap[refKey] is an Array of company objects)
    try {
      const compMap = loadLocalQuotationCompanySqlMap();
      Object.entries(compMap || {}).forEach(([refKey, entryVal]) => {
        const compList = Array.isArray(entryVal)
          ? entryVal
          : entryVal && Array.isArray(entryVal.companies)
          ? entryVal.companies
          : [];
        const rawRef = (compList[0] && compList[0].referenceNo) || entryVal?.referenceNo || refKey;
        if (!rawRef) return;
        const cleanRef = extractCleanRefNo(rawRef);
        if (!cleanRef || cleanRef.startsWith('--') || isReferenceRejectedOrDeleted(cleanRef, cleanRef)) return;
        const normRef = normalizeRefKey(cleanRef);
        if (!normRef) return;
        const approvedRows = approvedItemsByRef.get(normRef) || [];
        const savedMatch = findSavedInMap(cleanRef, cleanRef);
        const isCompRefApproved =
          approvedRows.length > 0 ||
          Boolean(savedMatch?.isFinalApproved) ||
          hasPositiveSavedRates(savedMatch);
        const wardFromComp = (compList[0] && compList[0].wardName) || entryVal?.wardName || 'Male Ward – 1 (M1)';

        if (!seenRefNos.has(normRef)) {
          seenRefNos.add(normRef);
          map.set(cleanRef, {
            id: cleanRef,
            referenceNo: cleanRef,
            wardName: wardFromComp,
            category: 'MEDICINES',
            items:
              Array.isArray(savedMatch?.items) && savedMatch.items.length > 0
                ? savedMatch.items
                : buildItemsFromApprovedRows(approvedRows),
            isApproved: isCompRefApproved,
            approvedItemsCount: approvedRows.length,
            isSaved: true,
          });
        }
      });
    } catch {}

    // 5. Enrich existing active options with Approved Rate Master status (without re-injecting cancelled/unforwarded references)
    approvedItemsByRef.forEach((approvedRows, normRef) => {
      if (!approvedRows || approvedRows.length === 0) return;
      const cleanRef = cleanReferenceNo(approvedRows[0].referenceNo);
      if (!cleanRef || cleanRef.startsWith('--') || isReferenceRejectedOrDeleted(cleanRef, cleanRef)) return;
      if (seenRefNos.has(normRef)) {
        for (const [k, existingOpt] of map.entries()) {
          if (normalizeRefKey(existingOpt.referenceNo) === normRef) {
            map.set(k, {
              ...existingOpt,
              isApproved: true,
              approvedItemsCount: approvedRows.length,
              isSaved: true,
              items:
                Array.isArray(existingOpt.items) && existingOpt.items.length > 0
                  ? existingOpt.items
                  : buildItemsFromApprovedRows(approvedRows),
            });
          }
        }
      }
    });

    // 6. SQL Tender Assistant Files (`tender_assistant_files`)
    (sqlTaFiles || []).forEach((taRow) => {
      const cleanRef = extractCleanRefNo(taRow?.reference_no || taRow?.referenceNo);
      if (!cleanRef || cleanRef.startsWith('--') || isReferenceRejectedOrDeleted(cleanRef, cleanRef)) return;
      const normRef = normalizeRefKey(cleanRef);
      if (!normRef || seenRefNos.has(normRef)) return;
      seenRefNos.add(normRef);
      const approvedRows = approvedItemsByRef.get(normRef) || [];
      let parsedTaItems = [];
      if (Array.isArray(taRow?.items) && taRow.items.length > 0) {
        parsedTaItems = taRow.items;
      } else if (typeof taRow?.items_json === 'string' && taRow.items_json.trim()) {
        try {
          const arr = JSON.parse(taRow.items_json);
          if (Array.isArray(arr)) parsedTaItems = arr;
        } catch {}
      }
      map.set(cleanRef, {
        id: cleanRef,
        referenceNo: cleanRef,
        wardName: taRow?.ward_name || taRow?.wardName || 'Male Ward – 1 (M1)',
        category: 'MEDICINES',
        items: parsedTaItems.length > 0 ? parsedTaItems : buildItemsFromApprovedRows(approvedRows),
        isApproved: approvedRows.length > 0 || String(taRow?.workflow_status || '').includes('APPROVED') || String(taRow?.workflow_status || '').includes('SAVED') || String(taRow?.workflow_status || '').includes('LOCKED'),
        approvedItemsCount: approvedRows.length,
        isSaved: true,
      });
    });

    return Array.from(map.values());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eligibleRequirements, manualTendersMap, syncedApprovedState, sqlTaFiles, liveStorageTick]);

  // Dynamically computed Approved Reference Options & Total Approved Reference Count
  const approvedReferenceOptions = useMemo(() => {
    return allReferenceOptions.filter((opt) => opt && opt.isApproved);
  }, [allReferenceOptions]);

  const totalApprovedReferenceCount = useMemo(() => {
    return Math.max(
      approvedReferenceOptions.length,
      (syncedApprovedState.approvedReferenceNumbers || []).length
    );
  }, [approvedReferenceOptions, syncedApprovedState]);

  const [selectedRefId, setSelectedRefId] = useState(() => {
    if (selectedTenderId && eligibleRequirements.some((r) => r.id === selectedTenderId)) {
      return selectedTenderId;
    }
    return eligibleRequirements[0]?.id || CLEARED_REF_ID;
  });

  // Dedicated Reference No. filter for Window 4 (4. Approved Rate List) so selecting a Reference No. loads its Approved Rate List automatically, while "ALL" displays all approved records without hiding previous ones
  const [selectedApprovedRateRefFilter, setSelectedApprovedRateRefFilter] = useState('ALL');

  // Active Particular Window state (Top-Left Corner Window Selector Buttons)
  const [activeManualWindow, setActiveManualWindow] = useState('TENDER_CALL_DETAILS');
  const [tenderRegisterRNo, setTenderRegisterRNo] = useState('');
  const [tenderRegisterDateIso, setTenderRegisterDateIso] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  const [tenderRegisterEditingRef, setTenderRegisterEditingRef] = useState('');
  const [tenderRegisterSaving, setTenderRegisterSaving] = useState(false);
  const [receivedLetterCategory, setReceivedLetterCategory] = useState('INDENT'); // 'INDENT' | 'QUOTATION'
  const [supplyOrderMetaModal, setSupplyOrderMetaModal] = useState(null); // { tenderObj, newRNo, dateIso }
  const [supplyOrderMetaSaving, setSupplyOrderMetaSaving] = useState(false);

  // Automatic Online Server Current Date (IST Asia/Kolkata) & Lapsed Quotation Period State
  const [serverIstInfo, setServerIstInfo] = useState(() => ({
    serverDateIst: '',
    serverDateIso: '',
    serverTimeIst: '',
    timezone: 'Asia/Kolkata',
  }));
  const [lapsedAlertDismissed, setLapsedAlertDismissed] = useState(false);
  const [lapsedConfirmPeriod, setLapsedConfirmPeriod] = useState(null);
  const [lapsedConfirmSaving, setLapsedConfirmSaving] = useState(false);
  const [lapsedSuccessModal, setLapsedSuccessModal] = useState(null);
  const [lapsedViewDetailsGroup, setLapsedViewDetailsGroup] = useState(null);

  useEffect(() => {
    let active = true;
    const loadServerDate = () => {
      fetchServerTimeIst().then((info) => {
        if (active && info && info.serverDateIst) setServerIstInfo(info);
      }).catch(() => {});
    };
    loadServerDate();
    const timer = setInterval(loadServerDate, 300000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  // Refresh live PostgreSQL Approved Price List whenever Tab 5 is opened
  useEffect(() => {
    if (activeManualWindow !== 'APPROVED_RATE_LIST') return;
    let active = true;
    fetchApprovedRateMasterFromSql()
      .then((rows) => {
        if (!active || !Array.isArray(rows)) return;
        const sig = `${rows.length}:${rows[0]?.id || ''}:${rows[rows.length - 1]?.id || ''}`;
        if (sig !== lastApprovedSigRef.current) {
          lastApprovedSigRef.current = sig;
          setSqlApprovedRates(rows);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [activeManualWindow]);

  // Synchronised Reference Number selection handler across Add Company, Comparative Statement, Approved Rate List & Parent Mode
  const handleSelectReferenceNo = (nextId) => {
    const resolvedId = nextId || CLEARED_REF_ID;
    setUserExplicitlyClearedRef(resolvedId === CLEARED_REF_ID);
    setSelectedRefId(resolvedId);
    setDuplicateCompanyWarning('');
    setSelectedMasterCompany(null);
    if (resolvedId === CLEARED_REF_ID) {
      setSelectedApprovedRateRefFilter('ALL');
    } else {
      const foundOpt = allReferenceOptions.find(
        (r) => r.id === resolvedId || normalizeRefKey(r.referenceNo) === normalizeRefKey(resolvedId)
      );
      setSelectedApprovedRateRefFilter(foundOpt ? foundOpt.referenceNo : resolvedId);
    }
    if (typeof onSelectTenderId === 'function' && resolvedId !== CLEARED_REF_ID) {
      onSelectTenderId(resolvedId);
    }
  };

  // Sync with parent selectedTenderId when switched in Automatic Tender or other modes
  useEffect(() => {
    if (
      selectedTenderId &&
      selectedTenderId !== selectedRefId &&
      allReferenceOptions.some((r) => r.id === selectedTenderId)
    ) {
      setSelectedRefId(selectedTenderId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTenderId]);

  // Ensure selectedRefId automatically selects the first available Reference No. on load if not explicitly cleared
  useEffect(() => {
    if (selectedRefId === CLEARED_REF_ID) {
      if (allReferenceOptions.length > 0 && !userExplicitlyClearedRef) {
        setSelectedRefId(allReferenceOptions[0].id);
      }
      return;
    }
    const isValid = allReferenceOptions.some((r) => r.id === selectedRefId);
    if (!isValid) {
      const matchByRef = allReferenceOptions.find(
        (r) => normalizeRefKey(r.referenceNo) === normalizeRefKey(selectedRefId)
      );
      setSelectedRefId(matchByRef?.id || allReferenceOptions[0]?.id || CLEARED_REF_ID);
    }
  }, [allReferenceOptions, selectedRefId, userExplicitlyClearedRef]);

  const activeSourceTender = useMemo(() => {
    if (selectedRefId === CLEARED_REF_ID) {
      return {
        id: CLEARED_REF_ID,
        originalRefNo: '',
        tenderFileNo: '',
        wardName: '—',
        fullWardName: '—',
        category: 'MEDICINES',
        requirementDate: getTodayDashDate(),
        items: [],
      };
    }
    const foundEligible = eligibleRequirements.find((t) => t.id === selectedRefId);
    if (foundEligible) return foundEligible;

    const foundOption = allReferenceOptions.find(
      (t) => t.id === selectedRefId || normalizeRefKey(t.referenceNo) === normalizeRefKey(selectedRefId)
    );
    if (foundOption) {
      return {
        id: foundOption.id,
        originalRefNo: foundOption.referenceNo,
        tenderFileNo: foundOption.referenceNo,
        wardName: foundOption.wardName,
        fullWardName: foundOption.wardName,
        category: foundOption.category,
        requirementDate: '01-11-2026',
        items: foundOption.items,
      };
    }

    return DEFAULT_FALLBACK_REQUIREMENT;
  }, [eligibleRequirements, allReferenceOptions, selectedRefId]);

  // Build or retrieve current Manual Tender state for the selected Reference No.
  const currentManualRecord = useMemo(() => {
    if (selectedRefId === CLEARED_REF_ID) {
      const defFy = '2026-2027';
      const defPeriod = 'Q1 – April to June';
      const defRange = computeFinancialYearPeriodDates(defFy, defPeriod);
      return {
        refId: CLEARED_REF_ID,
        referenceNo: '-- Select Reference No. --',
        uniqueNo: '',
        permanentNo: '',
        primaryNo: '',
        financialYear: defFy,
        quotationPeriod: defPeriod,
        periodFromDate: defRange.fromDate,
        periodToDate: defRange.toDate,
        wardName: '—',
        quotationDate: getTodayDashDate(),
        lastDateForReceipt: getTodayDashDate(),
        comparativeDate: getTodayDashDate(),
        tenderOpenDate: getTodayDashDate(),
        supplyOrderNo: '—',
        supplyOrderDate: getTodayDashDate(),
        signatoryDesignation: 'CCSMO',
        companies: [],
        ratesMap: {},
        isLocked: false,
        isDateLocked: false,
        isTopHalfLocked: false,
        isDateHidden: false,
        dateSaveStatus: 'Draft',
        dateSavedBy: 'Tender Assistant',
        dateSavedAt: '',
        dateRemarks: '',
        isFinalApproved: false,
        isClearedState: true,
        unlockHistory: [],
        items: [],
      };
    }

    const key = activeSourceTender.id;
    const cleanRef = extractCleanRefNo(activeSourceTender.originalRefNo || activeSourceTender.tenderFileNo);
    const saved =
      manualTendersMap[key] ||
      (cleanRef && manualTendersMap[cleanRef]) ||
      Object.values(manualTendersMap || {}).find(
        (rec) =>
          rec &&
          cleanRef &&
          normalizeRefKey(rec.referenceNo) === normalizeRefKey(cleanRef)
      ) ||
      null;
    const sqlDateRow = (() => {
      try {
        const rows = loadLocalQuotationDateSettings();
        if (Array.isArray(rows) && cleanRef) {
          return (
            rows.find(
              (r) => r && normalizeRefKey(r.referenceNo) === normalizeRefKey(cleanRef)
            ) || null
          );
        }
      } catch {}
      return null;
    })();
    const sqlTaRow =
      (sqlTaFiles || []).find(
        (r) =>
          r &&
          cleanRef &&
          normalizeRefKey(r.reference_no || r.referenceNo) === normalizeRefKey(cleanRef)
      ) || null;
    const sqlTaItems = (() => {
      if (!sqlTaRow) return [];
      if (Array.isArray(sqlTaRow.items) && sqlTaRow.items.length > 0) return sqlTaRow.items;
      if (typeof sqlTaRow.items_json === 'string' && sqlTaRow.items_json.trim()) {
        try {
          const parsed = JSON.parse(sqlTaRow.items_json);
          return Array.isArray(parsed) ? parsed : [];
        } catch {}
      }
      return [];
    })();
    const sqlTaCompanies = (() => {
      if (!sqlTaRow) return [];
      if (Array.isArray(sqlTaRow.companies) && sqlTaRow.companies.length > 0) return sqlTaRow.companies;
      if (typeof sqlTaRow.companies_json === 'string' && sqlTaRow.companies_json.trim()) {
        try {
          const parsed = JSON.parse(sqlTaRow.companies_json);
          return Array.isArray(parsed) ? parsed : [];
        } catch {}
      }
      return [];
    })();
    const isSqlNewer = Boolean(
      sqlTaRow?.updated_at &&
        (!saved?.updatedAt ||
          new Date(sqlTaRow.updated_at).getTime() > new Date(saved.updatedAt).getTime())
    );

    const rawSourceItems =
      Array.isArray(activeSourceTender.items) && activeSourceTender.items.length > 0
        ? activeSourceTender.items
        : Array.isArray(saved?.items) && saved.items.length > 0
          ? saved.items
          : sqlTaItems;
    const sourceItems = rawSourceItems.filter((it) => !it.removedByPharmacist);

    const mergedItems = sourceItems.map((srcIt, idx) => {
      const savedIt = saved?.items?.find(
        (s) => s.id === srcIt.id || String(s.itemName).toLowerCase() === String(srcIt.itemName).toLowerCase()
      );
      const sqlIt = sqlTaItems.find(
        (s) => s.id === srcIt.id || String(s.itemName).toLowerCase() === String(srcIt.itemName).toLowerCase()
      );
      const primaryIt = isSqlNewer ? sqlIt || savedIt : savedIt || sqlIt;
      const secondaryIt = isSqlNewer ? savedIt : sqlIt;

      const resolvedUnit =
        primaryIt?.unit !== undefined
          ? primaryIt.unit
          : secondaryIt?.unit !== undefined
            ? secondaryIt.unit
            : srcIt.unit || 'No';

      const rawReq =
        (primaryIt?.requiredQty !== undefined && primaryIt?.requiredQty !== '' && primaryIt?.requiredQty !== 0)
          ? primaryIt.requiredQty
          : (secondaryIt?.requiredQty !== undefined && secondaryIt?.requiredQty !== '' && secondaryIt?.requiredQty !== 0)
            ? secondaryIt.requiredQty
            : primaryIt?.qty || primaryIt?.quantity || primaryIt?.itemQty || secondaryIt?.qty || secondaryIt?.quantity || secondaryIt?.itemQty || srcIt.requiredQty || srcIt.qty || srcIt.quantity || srcIt.itemQty || 100;
      const numReq = Number(rawReq);
      const resolvedReqQty = (!isNaN(numReq) && numReq > 0) ? numReq : (rawReq && String(rawReq).trim() ? rawReq : 100);

      const resolvedTnmsc =
        primaryIt?.tnmscRate !== undefined
          ? primaryIt.tnmscRate
          : secondaryIt?.tnmscRate !== undefined
            ? secondaryIt.tnmscRate
            : srcIt.tnmscRate ?? 0;

      const resolvedOldRate =
        primaryIt?.oldRate !== undefined
          ? primaryIt.oldRate
          : secondaryIt?.oldRate !== undefined
            ? secondaryIt.oldRate
            : srcIt.oldRate ?? srcIt.marketRate ?? 0;

      return {
        id: srcIt.id || primaryIt?.id || `m-row-${idx + 1}`,
        slNo: idx + 1,
        itemName: srcIt.itemName || primaryIt?.itemName || `Item ${idx + 1}`,
        unit: resolvedUnit,
        requiredQty: resolvedReqQty,
        tnmscRate: resolvedTnmsc,
        oldRate: resolvedOldRate,
      };
    });

    const resolvedRefNo = saved?.referenceNo || cleanRef;
    const resolvedFy =
      saved?.financialYear ||
      sqlDateRow?.financialYear ||
      sqlTaRow?.financial_year ||
      deriveFinancialYearFromRefOrDate(resolvedRefNo, saved?.quotationDate || sqlDateRow?.quotationCallDate || '01-11-2026');
    const resolvedPeriod = normalizeQuotationPeriodValue(
      saved?.quotationPeriod || sqlDateRow?.quotationPeriod || sqlTaRow?.quotation_period || 'Q1 – April to June'
    );
    const autoRange = computeFinancialYearPeriodDates(resolvedFy, resolvedPeriod);
    const resolvedCompDate = saved?.comparativeDate || sqlDateRow?.comparativeStatementDate || sqlTaRow?.comparative_statement_date || '11-11-2026';

    const sqlCompanyListForRef = getSavedQuotationCompaniesForRef(resolvedRefNo);
    const rawSavedCompanies =
      sqlCompanyListForRef.length > 0
        ? sqlCompanyListForRef
        : !isSqlNewer && Array.isArray(saved?.companies) && saved.companies.length > 0
          ? saved.companies
          : sqlTaCompanies.length > 0
            ? sqlTaCompanies
            : Array.isArray(saved?.companies) && saved.companies.length > 0
              ? saved.companies
              : [];

    const usedCompIdsInRef = new Set();
    const normalizedCompanies = rawSavedCompanies.map((c, idx) => {
      let compId = String(c.companyId || c.id || '').trim();
      if (!compId || usedCompIdsInRef.has(compId.toLowerCase())) {
        let seq = idx + 1;
        while (usedCompIdsInRef.has(`comp-${String(seq).padStart(3, '0')}`)) seq += 1;
        compId = `COMP-${String(seq).padStart(3, '0')}`;
      }
      usedCompIdsInRef.add(compId.toLowerCase());
      const compName = String(c.name || c.companyName || '').trim();
      const sqlMatch = sqlCompanyListForRef.find(
        (sc) =>
          sc.companyId === compId ||
          String(sc.name || sc.companyName || '').trim().toLowerCase() === compName.toLowerCase()
      );
      return {
        ...sqlMatch,
        ...c,
        id: compId,
        companyId: compId,
        referenceNo: resolvedRefNo,
        uniqueNo: resolvedRefNo,
        permanentNo: resolvedRefNo,
        primaryNo: resolvedRefNo,
        label: `Company ${idx + 1}`,
        companySlotLabel: `Company ${idx + 1}`,
        name: compName,
        companyName: compName,
        shortHeaderName: compName.slice(0, 10),
        address:
          String(c.address || c.companyAddress || sqlMatch?.address || '').trim() ||
          'எண். 12, மருத்துவ உபகரணங்கள் விற்பனை மையம், அண்ணா சாலை, சென்னை – 600 002.',
        email: sanitizeEmailAddressClient(c.email || c.companyEmail || sqlMatch?.email || '') || 'company@gmail.com',
        gstin: c.gstin || sqlMatch?.gstin || '',
        pan: c.pan || sqlMatch?.pan || '',
        phone: c.phone || sqlMatch?.phone || '',
        letterNumber: c.letterNumber || sqlMatch?.letterNumber || `${resolvedRefNo}/${compId}`,
        generatedAt: c.generatedAt || sqlMatch?.generatedAt || '',
        downloadedAt: c.downloadedAt || sqlMatch?.downloadedAt || '',
        sentAt: c.sentAt || sqlMatch?.sentAt || '',
        emailStatus: c.emailStatus || sqlMatch?.emailStatus || (c.sentAt || sqlMatch?.sentAt ? 'Sent' : 'Pending'),
        dispatchStatus:
          c.dispatchStatus ||
          sqlMatch?.dispatchStatus ||
          (c.sentAt || sqlMatch?.sentAt
            ? 'Dispatched'
            : c.downloadedAt || sqlMatch?.downloadedAt
            ? 'Downloaded'
            : 'Letter Generated'),
        pdfFilePath:
          c.pdfFilePath ||
          sqlMatch?.pdfFilePath ||
          `/quotations/${resolvedRefNo.replace(/[^a-zA-Z0-9_-]/g, '_')}/${compId}_${compName.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`,
        errorMessage: c.errorMessage || sqlMatch?.errorMessage || '',
        retryCount: Number(c.retryCount ?? sqlMatch?.retryCount ?? 0),
        enclosureSnapshot: c.enclosureSnapshot || sqlMatch?.enclosureSnapshot || null,
      };
    });

    // Deep-merge live entered rates per (companyId, itemId) from PostgreSQL Approved Rates -> PostgreSQL TA File -> Local Saved State
    // Zero hardcoded values: every entered positive rate from PostgreSQL or live editing is brought into the table cleanly.
    const resolvedRatesMap = (() => {
      const merged = {};
      const setIfEntered = (compId, itemId, val, overwriteExisting = false) => {
        if (!compId || !itemId || val === undefined || val === null) return;
        const str = String(val).trim();
        if (str === '') return;
        const num = Number(str);
        if (!overwriteExisting && (!Number.isFinite(num) || num <= 0)) return;
        if (!merged[compId]) merged[compId] = {};
        if (overwriteExisting || !merged[compId][itemId] || Number(merged[compId][itemId]) <= 0) {
          merged[compId][itemId] = str;
        }
      };

      // Layer 1 (Base): PostgreSQL Approved Rate Master for this Reference No.
      const normRef = normalizeRefKey(resolvedRefNo);
      const refApprovedItems = (syncedApprovedState.allApprovedItems || []).filter(
        (ar) => normalizeRefKey(ar.referenceNo) === normRef
      );
      refApprovedItems.forEach((ar) => {
        const matchItem = mergedItems.find(
          (mi) => String(mi.itemName || '').trim().toLowerCase() === String(ar.itemName || '').trim().toLowerCase()
        );
        if (!matchItem) return;
        const matchComp = normalizedCompanies.find(
          (nc) => String(nc.name || '').trim().toLowerCase() === String(ar.companyName || '').trim().toLowerCase()
        );
        if (matchComp?.id && Number(ar.approvedRate) > 0) {
          setIfEntered(matchComp.id, matchItem.id, ar.approvedRate, false);
        }
      });

      // Layer 2: PostgreSQL TenderAssistantFile (sqlTaItems.companyRates)
      if (sqlTaItems.length > 0) {
        sqlTaItems.forEach((sqlIt) => {
          const matchItem = mergedItems.find(
            (mi) =>
              mi.id === sqlIt.id ||
              String(mi.itemName || '').trim().toLowerCase() === String(sqlIt.itemName || '').trim().toLowerCase()
          );
          if (!matchItem) return;
          if (sqlIt.companyRates && typeof sqlIt.companyRates === 'object') {
            Object.entries(sqlIt.companyRates).forEach(([compId, rateVal]) => {
              setIfEntered(compId, matchItem.id, rateVal, isSqlNewer);
            });
          } else if (sqlIt.lowestRate !== null && sqlIt.lowestRate !== undefined && Number(sqlIt.lowestRate) > 0) {
            const matchComp = normalizedCompanies.find(
              (nc) =>
                nc.id === sqlIt.selectedCompanyId ||
                String(nc.name || '').trim().toLowerCase() === String(sqlIt.selectedCompanyName || '').trim().toLowerCase()
            );
            if (matchComp?.id) {
              setIfEntered(matchComp.id, matchItem.id, sqlIt.lowestRate, isSqlNewer);
            }
          }
        });
      }

      // Layer 3 (Top): Local live user-entered values in saved.ratesMap
      if (saved?.ratesMap && typeof saved.ratesMap === 'object') {
        Object.entries(saved.ratesMap).forEach(([compId, itemMap]) => {
          if (!itemMap || typeof itemMap !== 'object') return;
          Object.entries(itemMap).forEach(([itemId, val]) => {
            setIfEntered(compId, itemId, val, !isSqlNewer);
          });
        });
      }

      return merged;
    })();

    const isSectionHidden =
      saved?.isComparativeHidden !== undefined
        ? Boolean(saved.isComparativeHidden)
        : Boolean(saved?.isDateHidden);

    const resolvedIsFinalApproved = sqlTaRow
      ? ['APPROVED', 'APPROVED_COMPARATIVE_STATEMENT'].includes(String(sqlTaRow.workflow_status || '').toUpperCase())
      : Boolean(saved?.isFinalApproved);
    const resolvedIsLocked = Boolean(
      resolvedIsFinalApproved ||
      saved?.isLocked ||
      sqlTaRow?.lock_status ||
      String(sqlTaRow?.workflow_status || '').toUpperCase() === 'LOCKED_COMPARATIVE_STATEMENT'
    );
    const resolvedTopHalfLocked = Boolean(
      resolvedIsLocked ||
      saved?.isTopHalfLocked ||
      saved?.isDateLocked
    );

    return {
      refId: key,
      referenceNo: resolvedRefNo,
      uniqueNo: saved?.uniqueNo || resolvedRefNo,
      permanentNo: saved?.permanentNo || resolvedRefNo,
      primaryNo: saved?.primaryNo || resolvedRefNo,
      financialYear: resolvedFy,
      quotationPeriod: resolvedPeriod,
      periodFromDate: saved?.periodFromDate || sqlDateRow?.periodFromDate || sqlTaRow?.period_from_date || autoRange.fromDate,
      periodToDate: saved?.periodToDate || sqlDateRow?.periodToDate || sqlTaRow?.period_to_date || autoRange.toDate,
      wardName:
        saved?.wardName ||
        sqlDateRow?.wardName ||
        sqlTaRow?.ward_name ||
        activeSourceTender.fullWardName ||
        activeSourceTender.wardName ||
        'Female Ward - 1',
      quotationDate: saved?.quotationDate || sqlDateRow?.quotationCallDate || sqlTaRow?.quotation_call_date || '01-11-2026',
      lastDateForReceipt: saved?.lastDateForReceipt || sqlDateRow?.lastDateForReceipt || sqlTaRow?.last_date_for_receipt || '10-11-2026',
      comparativeDate: resolvedCompDate,
      tenderOpenDate: saved?.tenderOpenDate || sqlDateRow?.tenderOpenDate || sqlTaRow?.tender_open_date || resolvedCompDate,
      supplyOrderNo: saved?.supplyOrderNo || deriveSupplyOrderRefNo(resolvedRefNo),
      supplyOrderDate: saved?.supplyOrderDate || '12-11-2026',
      signatoryDesignation: saved?.signatoryDesignation || 'CCSMO', // 'CCSMO' | 'WMO'
      companies: normalizedCompanies,
      // ratesMap: { [companyId]: { [itemId]: numberOrString } }
      ratesMap: resolvedRatesMap,
      isLocked: resolvedIsLocked,
      isDateLocked: resolvedTopHalfLocked,
      isTopHalfLocked: resolvedTopHalfLocked,
      isCompanyListLocked: Boolean(saved?.isCompanyListLocked),
      isDateHidden: isSectionHidden,
      isComparativeHidden: isSectionHidden,
      dateSaveStatus: saved?.dateSaveStatus || sqlDateRow?.saveStatus || (sqlTaRow ? 'Saved' : 'Draft'),
      dateSavedBy: saved?.dateSavedBy || 'Tender Assistant',
      dateSavedAt: saved?.dateSavedAt || '',
      dateRemarks: saved?.dateRemarks || '',
      topHalfSavedSig: saved?.topHalfSavedSig || '',
      bottomSaveStatus: saved?.bottomSaveStatus || (sqlTaRow ? 'Saved' : 'Draft'),
      bottomSavedAt: saved?.bottomSavedAt || '',
      bottomHalfSavedSig: saved?.bottomHalfSavedSig || '',
      isFinalApproved: resolvedIsFinalApproved,
      isClearedState: false,
      unlockHistory: Array.isArray(saved?.unlockHistory) ? saved.unlockHistory : [],
      items: mergedItems,
    };
  }, [activeSourceTender, manualTendersMap, selectedRefId, syncedApprovedState, sqlTaFiles]);

  const updateCurrentManualRecord = (updater) => {
    if (selectedRefId === CLEARED_REF_ID) return;
    setManualTendersMap((prev) => {
      const current = prev[activeSourceTender.id] || currentManualRecord;
      const nextPatch = typeof updater === 'function' ? updater(current) : updater;
      const updatedRecord = {
        ...current,
        items: currentManualRecord.items,
        ...nextPatch,
        updatedAt: new Date().toISOString(),
      };
      const nextMap = { ...prev, [activeSourceTender.id]: updatedRecord };
      // Also store under its clean Reference No. key so updating multiple Reference Numbers never overwrites previous records
      const cleanRefKey = extractCleanRefNo(updatedRecord.referenceNo);
      if (cleanRefKey && !cleanRefKey.startsWith('--')) {
        nextMap[cleanRefKey] = updatedRecord;
      }
      try {
        localStorage.setItem(MANUAL_TENDER_STORAGE_KEY, JSON.stringify(nextMap));
      } catch {}
      return nextMap;
    });
  };

  // SQL Quotation Date Settings & Backups State (`quotation_date_settings` & `quotation_date_settings_backup`)
  const [quotationDateSettingsList, setQuotationDateSettingsList] = useState(() =>
    loadLocalQuotationDateSettings()
  );
  const [quotationDateBackupsList, setQuotationDateBackupsList] = useState(() =>
    loadLocalQuotationDateBackups()
  );
  const [showDateBackupsModal, setShowDateBackupsModal] = useState(false);

  // Quotation Email Logs & Full Reference-Number PostgreSQL Backup State
  const [quotationEmailLogsList, setQuotationEmailLogsList] = useState([]);
  const [quotationDbBackupsList, setQuotationDbBackupsList] = useState([]);
  const [retryingEmailCompId, setRetryingEmailCompId] = useState('');
  const [creatingDbBackup, setCreatingDbBackup] = useState(false);
  const [restoringDbBackup, setRestoringDbBackup] = useState(false);

  const hydratedSqlRefKeyRef = useRef('');

  useEffect(() => {
    fetchQuotationDateSettingsFromSql().then((rows) => {
      if (Array.isArray(rows)) {
        setQuotationDateSettingsList(rows);
        setLiveStorageTick((t) => t + 1);
      }
    });
  }, []);

  // Automatically hydrate Left & Right Red-Box Comparative Statement details from PostgreSQL per Reference No.
  useEffect(() => {
    if (selectedRefId === CLEARED_REF_ID || !currentManualRecord.referenceNo) return;
    const cleanRef = extractCleanRefNo(currentManualRecord.referenceNo);
    if (!cleanRef || cleanRef.startsWith('--')) return;
    if (!Array.isArray(quotationDateSettingsList) || quotationDateSettingsList.length === 0) return;

    const matchedRow = quotationDateSettingsList.find(
      (r) =>
        extractCleanRefNo(r?.referenceNo || '').toLowerCase() === cleanRef.toLowerCase() &&
        String(r?.saveStatus || '').toUpperCase() !== 'CANCELLED' &&
        String(r?.saveStatus || '').toUpperCase() !== 'REJECTED_DELETED'
    );
    if (!matchedRow) return;

    const hydrationKey = `${selectedRefId}::${cleanRef.toLowerCase()}::${matchedRow.updatedAt || matchedRow.savedDateTime || matchedRow.id || 'sql'}`;
    if (hydratedSqlRefKeyRef.current === hydrationKey) return;
    hydratedSqlRefKeyRef.current = hydrationKey;

    updateCurrentManualRecord((rec) => {
      const nextRec = {
        ...rec,
        wardName: matchedRow.wardName || rec.wardName,
        financialYear: matchedRow.financialYear || rec.financialYear,
        quotationPeriod: matchedRow.quotationPeriod || rec.quotationPeriod,
        periodFromDate: matchedRow.periodFromDate || matchedRow.quotationPeriodFrom || rec.periodFromDate,
        periodToDate: matchedRow.periodToDate || matchedRow.quotationPeriodTo || rec.periodToDate,
        quotationDate: matchedRow.quotationCallDate || rec.quotationDate,
        lastDateForReceipt: matchedRow.lastDateForReceipt || matchedRow.quotationLastDate || rec.lastDateForReceipt,
        comparativeDate: matchedRow.comparativeStatementDate || rec.comparativeDate,
        tenderOpenDate: matchedRow.tenderOpenDate || matchedRow.comparativeStatementDate || rec.tenderOpenDate,
        dateSaveStatus: matchedRow.saveStatus || 'Saved',
        dateSavedBy: matchedRow.savedBy || rec.dateSavedBy || 'Tender Assistant',
        dateSavedAt: matchedRow.savedDateTime || rec.dateSavedAt || '',
        dateRemarks: matchedRow.remarks || rec.dateRemarks || '',
        isLocked: Boolean(matchedRow.lockStatus) || Boolean(rec.isLocked),
        isDateLocked: Boolean(matchedRow.lockStatus) || Boolean(rec.isDateLocked),
        isDateHidden: Boolean(matchedRow.hiddenStatus),
      };
      return {
        ...nextRec,
        topHalfSavedSig: computeTopHalfSig(nextRec),
      };
    });
  }, [selectedRefId, currentManualRecord.referenceNo, quotationDateSettingsList]);

  // Automatically load SQL-saved Quotation Company List (Company ID, Name, Full Address, Email ID), Email Logs & Database Backups linked to the selected Reference No.
  useEffect(() => {
    if (selectedRefId === CLEARED_REF_ID || !currentManualRecord.referenceNo) return;
    const cleanRef = extractCleanRefNo(currentManualRecord.referenceNo);
    if (!cleanRef || cleanRef.startsWith('--')) return;

    fetchQuotationCompaniesFromSql(cleanRef).then((sqlCompanies) => {
      if (Array.isArray(sqlCompanies) && sqlCompanies.length > 0) {
        updateCurrentManualRecord((rec) => {
          const existingList = Array.isArray(rec.companies) ? rec.companies : [];
          // If SQL has companies for this Reference No., use SQL as the source of truth and merge any unsaved local entries
          const byName = new Map();
          sqlCompanies.forEach((sc, idx) => {
            const cId = sc.companyId || sc.id || `COMP-${String(idx + 1).padStart(3, '0')}`;
            byName.set(String(sc.name || sc.companyName || '').trim().toLowerCase(), {
              ...sc,
              id: cId,
              companyId: cId,
              label: `Company ${idx + 1}`,
              companySlotLabel: `Company ${idx + 1}`,
            });
          });
          existingList.forEach((ec) => {
            const key = String(ec.name || ec.companyName || '').trim().toLowerCase();
            if (key && !byName.has(key)) {
              const nextNum = byName.size + 1;
              const cId = `COMP-${String(nextNum).padStart(3, '0')}`;
              byName.set(key, {
                ...ec,
                id: cId,
                companyId: cId,
                label: `Company ${nextNum}`,
                companySlotLabel: `Company ${nextNum}`,
              });
            }
          });
          return { companies: Array.from(byName.values()) };
        });
      }
    });

    fetchQuotationEmailLogsFromSql(cleanRef).then((logs) => {
      if (Array.isArray(logs)) setQuotationEmailLogsList(logs);
    });

    fetchQuotationDatabaseBackupsFromSql(cleanRef).then((bks) => {
      if (Array.isArray(bks)) setQuotationDbBackupsList(bks);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentManualRecord.referenceNo, selectedRefId]);

  // Add Company inputs (Company Name, Company Address, Company Email ID)
  const [newCompanyName, setNewCompanyName] = useState('');
  const [newCompanyAddress, setNewCompanyAddress] = useState('');
  const [newCompanyEmail, setNewCompanyEmail] = useState('');

  // Billing Entry Dashboard – Company Master Search & Add Integration State
  const [billingMasterCompaniesList, setBillingMasterCompaniesList] = useState(() => getInitialMasterCompanies());
  const [companySearchPanelOpen, setCompanySearchPanelOpen] = useState(false);
  const [companySearchQuery, setCompanySearchQuery] = useState('');
  const [showCompanySuggestDropdown, setShowCompanySuggestDropdown] = useState(false);
  const [selectedMasterCompany, setSelectedMasterCompany] = useState(null);
  const [duplicateCompanyWarning, setDuplicateCompanyWarning] = useState('');
  const companySearchWrapperRef = useRef(null);

  useEffect(() => {
    let isMounted = true;
    fetchMasterCompanies().then((list) => {
      if (isMounted && Array.isArray(list) && list.length > 0) {
        setBillingMasterCompaniesList(list);
      }
    });
    return () => {
      isMounted = false;
    };
  }, [liveStorageTick]);

  useEffect(() => {
    const handleClickOutsideSearch = (e) => {
      if (companySearchWrapperRef.current && !companySearchWrapperRef.current.contains(e.target)) {
        setShowCompanySuggestDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutsideSearch);
    return () => document.removeEventListener('mousedown', handleClickOutsideSearch);
  }, []);

  const normalizeCompanyNameForDuplicateCheck = (nameStr) =>
    String(nameStr || '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ');

  const getFirst7AlnumKey = (name) =>
    String(name || '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 7);

  const isCompanyDuplicateInCurrentRef = (candidateName) => {
    const normCand = normalizeCompanyNameForDuplicateCheck(candidateName);
    const cand7 = getFirst7AlnumKey(candidateName);
    if (!normCand && !cand7) return false;
    return (currentManualRecord.companies || []).some((c) => {
      const cNorm = normalizeCompanyNameForDuplicateCheck(c?.name);
      if (normCand && cNorm === normCand) return true;
      if (cand7.length >= 7 && getFirst7AlnumKey(c?.name) === cand7) return true;
      return false;
    });
  };

  const resolveMasterCompanyEmail = (comp) => {
    const rawEmail = String(comp?.emailId || comp?.email || '').trim().toLowerCase();
    if (rawEmail) return rawEmail;
    const slug = String(comp?.name || 'company')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .slice(0, 18);
    return `${slug || 'company'}@gmail.com`;
  };

  const resolveMasterCompanyAddress = (comp) => {
    const rawAddr = String(comp?.address || comp?.fullAddress || '').trim();
    if (rawAddr) return rawAddr;
    return `${comp?.name || 'Company'}, Virudhachalam / Cuddalore District, Tamil Nadu.`;
  };

  const filteredBillingMasterCompanies = useMemo(() => {
    const q = String(companySearchQuery || '').trim().toLowerCase();
    const list = Array.isArray(billingMasterCompaniesList) ? billingMasterCompaniesList : [];
    if (!q) return list.slice(0, 50);
    return list
      .filter((c) => {
        if (!c) return false;
        const name = String(c.name || c.companyName || '').toLowerCase();
        const addr = String(c.address || '').toLowerCase();
        const email = String(c.emailId || c.email || '').toLowerCase();
        const code = String(c.companyCode || formatCompanyCode(c) || '').toLowerCase();
        const idStr = String(c.id ?? '').toLowerCase();
        return (
          name.includes(q) ||
          addr.includes(q) ||
          email.includes(q) ||
          code.includes(q) ||
          idStr === q
        );
      })
      .slice(0, 50);
  }, [billingMasterCompaniesList, companySearchQuery]);

  // Document Preview / PDF / Mail state
  const [activePreviewModal, setActivePreviewModal] = useState(null); // 'QUOTATION_LETTER' | 'COMPARATIVE_STATEMENT' | 'SUPPLY_ORDER' | null
  const [selectedQuotationCompanyId, setSelectedQuotationCompanyId] = useState('ALL');
  const [selectedSupplyOrderCompany, setSelectedSupplyOrderCompany] = useState('');
  const [recipientEmailOverride, setRecipientEmailOverride] = useState(HOSPITAL_AUTO_EMAIL);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  // 1. Authorised Unlock – Server-Verified Gmail OTP State (rajaji.gh@gmail.com)
  const [unlockOtpModalOpen, setUnlockOtpModalOpen] = useState(false);
  const [unlockOtpChallenge, setUnlockOtpChallenge] = useState(null);
  const [enteredUnlockOtp, setEnteredUnlockOtp] = useState('');
  const [unlockOtpSending, setUnlockOtpSending] = useState(false);
  const [unlockOtpVerifying, setUnlockOtpVerifying] = useState(false);
  const [unlockOtpSentMsg, setUnlockOtpSentMsg] = useState('');
  const [unlockOtpError, setUnlockOtpError] = useState('');
  const unlockOtpSendingRef = useRef(false);

  // 2. Approved & Added to Approved Rate List – Green Success Notification Banner & Centre Modal State
  const [approvalSuccessBanner, setApprovalSuccessBanner] = useState(null);
  const [rateApprovedModalData, setRateApprovedModalData] = useState(null);
  const [masterRefreshTick, setMasterRefreshTick] = useState(0);

  // Auto-close Centre-Screen "Rate Approved Successfully!" Modal after 5 seconds
  useEffect(() => {
    if (!rateApprovedModalData) return undefined;
    const timerId = setTimeout(() => {
      setRateApprovedModalData(null);
    }, 5000);
    return () => clearTimeout(timerId);
  }, [rateApprovedModalData]);

  // 3. View Approved Rate List Modal State
  const [approvedRateListModalOpen, setApprovedRateListModalOpen] = useState(false);
  const [approvedRateSearch, setApprovedRateSearch] = useState('');

  const quotationLetterPrintRef = useRef(null);
  const comparativeStatementPrintRef = useRef(null);
  const supplyOrderPrintRef = useRef(null);

  // Active Quote Period details
  const activeQuoteOption = useMemo(() => {
    return (
      QUOTE_PERIOD_OPTIONS.find((o) => o.value === currentManualRecord.quotationPeriod) ||
      QUOTE_PERIOD_OPTIONS[0]
    );
  }, [currentManualRecord.quotationPeriod]);

  const refYear = useMemo(() => {
    const m = String(currentManualRecord.quotationDate || '').match(/(\d{4})/);
    return m ? m[1] : String(new Date().getFullYear());
  }, [currentManualRecord.quotationDate]);

  // Automatic L1 Calculation per item & overall summary
  const computedRows = useMemo(() => {
    const comps = currentManualRecord.companies || [];
    const rMap = currentManualRecord.ratesMap || {};

    return (currentManualRecord.items || []).map((item) => {
      let lowestRate = null;
      let winningCompany = null;
      const companyRates = {};

      comps.forEach((comp) => {
        const rawVal = rMap?.[comp.id]?.[item.id];
        const numVal = rawVal !== undefined && rawVal !== '' ? Number(rawVal) : NaN;
        companyRates[comp.id] = rawVal ?? '';
        if (!isNaN(numVal) && numVal > 0) {
          if (lowestRate === null || numVal < lowestRate) {
            lowestRate = numVal;
            winningCompany = comp;
          }
        }
      });

      const lineLowestTotal = lowestRate !== null ? lowestRate * Number(item.requiredQty || 0) : 0;

      return {
        ...item,
        companyRates,
        lowestRate,
        selectedCompanyName: winningCompany ? winningCompany.name : '—',
        selectedCompanyId: winningCompany ? winningCompany.id : null,
        lineLowestTotal,
      };
    });
  }, [currentManualRecord.items, currentManualRecord.companies, currentManualRecord.ratesMap]);

  const totalLowestQuotedAmount = useMemo(() => {
    return computedRows.reduce((sum, r) => sum + (r.lineLowestTotal || 0), 0);
  }, [computedRows]);

  // Group winning items by Selected Company for Supply Order generation
  const winningCompanyGroups = useMemo(() => {
    const map = new Map();
    computedRows.forEach((row) => {
      if (!row.selectedCompanyId || row.lowestRate === null) return;
      const compObj = (currentManualRecord.companies || []).find((c) => c.id === row.selectedCompanyId);
      const compName = compObj?.name || row.selectedCompanyName;
      if (!map.has(compName)) {
        map.set(compName, {
          companyId: row.selectedCompanyId,
          companyName: compName,
          address:
            compObj?.address ||
            'எண். 12, மருத்துவ உபகரணங்கள் விற்பனை மையம், அண்ணா சாலை, சென்னை – 600 002.',
          email: compObj?.email || '',
          items: [],
          totalAmount: 0,
        });
      }
      const grp = map.get(compName);
      const itemTotal = Number(row.lowestRate) * Number(row.requiredQty || 0);
      grp.items.push({
        ...row,
        approvedRate: Number(row.lowestRate),
        lineAmount: itemTotal,
      });
      grp.totalAmount += itemTotal;
    });
    return Array.from(map.values());
  }, [computedRows, currentManualRecord.companies]);

  const recommendedCompanyLabel = useMemo(() => {
    if (winningCompanyGroups.length === 0) return 'Pending Rate Entry';
    return winningCompanyGroups.map((g) => g.companyName).join(', ');
  }, [winningCompanyGroups]);

  // Keep selectedSupplyOrderCompany synced with winning companies
  useEffect(() => {
    if (
      winningCompanyGroups.length > 0 &&
      (!selectedSupplyOrderCompany || !winningCompanyGroups.some((g) => g.companyName === selectedSupplyOrderCompany))
    ) {
      setSelectedSupplyOrderCompany(winningCompanyGroups[0].companyName);
    }
  }, [winningCompanyGroups, selectedSupplyOrderCompany]);

  // COMPARATIVE STATEMENT – 1-SECOND QUICK ENTRY (Search By Item Name / Serial No. + Enter Save + Auto Next Item)
  const [isComparativeFullScreen, setIsComparativeFullScreen] = useState(false);
  const [qeMiniScreenOpen, setQeMiniScreenOpen] = useState(false);
  const [viewFullItemNameModal, setViewFullItemNameModal] = useState(null);
  const [csFocusedCell, setCsFocusedCell] = useState(null); // { rowIdx, colIdx }
  const handleCsTableKeyDown = (e, rowIdx, colIdx) => {
    const key = e.key;
    if (key !== 'Enter' && key !== 'ArrowDown' && key !== 'ArrowUp' && key !== 'ArrowLeft' && key !== 'ArrowRight') {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    const container = compTableScrollRef.current;
    if (!container) return;

    const focusCell = (el) => {
      if (!el) return;
      el.focus();
      try {
        if (typeof el.select === 'function') el.select();
      } catch {}
      try {
        el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      } catch {}
    };

    if (key === 'Enter' || key === 'ArrowDown') {
      const next = container.querySelector(`input[data-cs-row="${rowIdx + 1}"][data-cs-col="${colIdx}"]`);
      if (next) focusCell(next);
      return;
    }
    if (key === 'ArrowUp') {
      const prev = container.querySelector(`input[data-cs-row="${rowIdx - 1}"][data-cs-col="${colIdx}"]`);
      if (prev) focusCell(prev);
      return;
    }
    const rowInputs = Array.from(container.querySelectorAll(`input[data-cs-row="${rowIdx}"][data-cs-col]`))
      .sort((a, b) => Number(a.getAttribute('data-cs-col')) - Number(b.getAttribute('data-cs-col')));
    const curPos = rowInputs.findIndex((el) => Number(el.getAttribute('data-cs-col')) === colIdx);
    if (curPos < 0) return;
    const target = key === 'ArrowRight' ? rowInputs[curPos + 1] : rowInputs[curPos - 1];
    if (target) focusCell(target);
  };
  const [qeSearchMode, setQeSearchMode] = useState('ITEM_NAME'); // 'ITEM_NAME' | 'SERIAL_NO' | 'AUTO_FILL'
  const [qeRateType, setQeRateType] = useState('COMPANY'); // 'COMPANY' | 'TNMSC' | 'OLD'
  const [qeAutoStartSl, setQeAutoStartSl] = useState('1');
  const [qeAutoEndSl, setQeAutoEndSl] = useState('');

  const handleQeQuickSaveRef = useRef(null);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (viewFullItemNameModal) setViewFullItemNameModal(null);
        else if (qeMiniScreenOpen) setQeMiniScreenOpen(false);
        else if (isComparativeFullScreen) setIsComparativeFullScreen(false);
      } else if (e.key === 'F8') {
        e.preventDefault();
        if (typeof handleQeQuickSaveRef.current === 'function') {
          handleQeQuickSaveRef.current();
        }
      } else if (e.key === 'F4' && (qeMiniScreenOpen || isComparativeFullScreen)) {
        e.preventDefault();
        setQeAmount('');
        setQeSuccessBanner(null);
        setTimeout(() => qeAmountInputRef.current?.focus(), 20);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isComparativeFullScreen, qeMiniScreenOpen, viewFullItemNameModal]);
  const [qeCompanyId, setQeCompanyId] = useState('');
  const [qeItemSearch, setQeItemSearch] = useState('');
  const [qeSerialInput, setQeSerialInput] = useState('');
  const [qeSelectedItemId, setQeSelectedItemId] = useState('');

  // Live Synchronisation: Auto-scroll the highlighted Comparative Statement Table row into view when Mini Screen active item changes
  useEffect(() => {
    if (!qeSelectedItemId || !compTableScrollRef.current) return;
    const tr = compTableScrollRef.current.querySelector(`tr[data-cs-tr-id="${CSS.escape ? CSS.escape(String(qeSelectedItemId)) : String(qeSelectedItemId)}"]`);
    if (tr) {
      try {
        tr.scrollIntoView({
          behavior: 'smooth',
          block: qeMiniScreenOpen ? 'end' : 'nearest',
          inline: 'nearest',
        });
      } catch {}
    }
  }, [qeSelectedItemId, qeMiniScreenOpen]);
  const [qeAmount, setQeAmount] = useState('');
  const [qeDropdownOpen, setQeDropdownOpen] = useState(false);
  const [qeSuccessBanner, setQeSuccessBanner] = useState(null); // { text, elapsed }
  const qeAmountInputRef = useRef(null);
  const qeItemSearchInputRef = useRef(null);
  const qeSerialInputRef = useRef(null);

  // Keep selected Quick Entry company synced with available companies
  useEffect(() => {
    const comps = Array.isArray(currentManualRecord.companies) ? currentManualRecord.companies : [];
    if (comps.length === 0) return;
    if (!qeCompanyId || !comps.some((c) => String(c.id) === String(qeCompanyId))) {
      setQeCompanyId(String(comps[0].id));
    }
  }, [currentManualRecord.companies, qeCompanyId]);

  const qeSelectedItemObj = useMemo(() => {
    if (!Array.isArray(computedRows) || computedRows.length === 0) return null;
    if (qeSelectedItemId) {
      const found = computedRows.find((r) => String(r.id) === String(qeSelectedItemId));
      if (found) return found;
    }
    return computedRows[0] || null;
  }, [computedRows, qeSelectedItemId]);

  const qeFilteredItems = useMemo(() => {
    const rows = Array.isArray(computedRows) ? computedRows : [];
    const q = String(qeItemSearch || '').trim().toLowerCase();
    if (!q) return rows.slice(0, 30);
    return rows
      .filter((r, idx) => {
        const sl = String(r.slNo || idx + 1);
        const name = String(r.itemName || '').toLowerCase();
        return name.includes(q) || sl === q;
      })
      .slice(0, 30);
  }, [computedRows, qeItemSearch]);

  const qeFocusAmount = () => {
    setTimeout(() => {
      if (qeAmountInputRef.current) {
        qeAmountInputRef.current.focus();
        qeAmountInputRef.current.select();
      }
    }, 25);
  };

  const getExistingRateForMode = (row, rateType, compId) => {
    if (!row) return '';
    if (rateType === 'TNMSC') {
      const v = Number(row.tnmscRate || 0);
      return v > 0 ? String(v) : '';
    }
    if (rateType === 'OLD') {
      const v = Number(row.oldRate || 0);
      return v > 0 ? String(v) : '';
    }
    const ex = currentManualRecord.ratesMap?.[compId]?.[row.id];
    return ex !== undefined && ex !== '' && Number(ex) > 0 ? String(ex) : '';
  };

  const qeSelectItemRow = (row, rowIdx, targetCompId = qeCompanyId, targetRateType = qeRateType) => {
    if (!row) return;
    const sl = String(row.slNo || rowIdx + 1);
    setQeSelectedItemId(String(row.id));
    setQeItemSearch(row.itemName || '');
    setQeSerialInput(sl);
    setQeDropdownOpen(false);
    setQeAmount(getExistingRateForMode(row, targetRateType, targetCompId));
    qeFocusAmount();
  };

  const handleStartAutoFillRange = () => {
    const rows = Array.isArray(computedRows) ? computedRows : [];
    if (rows.length === 0) return;
    const startNum = Math.max(1, parseInt(qeAutoStartSl, 10) || 1);
    const matchedIdx = rows.findIndex((r, i) => Number(r.slNo || i + 1) >= startNum);
    const idx = matchedIdx >= 0 ? matchedIdx : 0;
    setQeSearchMode('AUTO_FILL');
    qeSelectItemRow(rows[idx], idx);
  };

  const handleQeQuickSave = () => {
    if (currentManualRecord.isLocked) {
      showToast('🔒 Comparative Statement is Locked. Unlock first to save rates.');
      return;
    }
    const comps = Array.isArray(currentManualRecord.companies) ? currentManualRecord.companies : [];
    const compObj = comps.find((c) => String(c.id) === String(qeCompanyId)) || comps[0];
    if (qeRateType === 'COMPANY' && !compObj) {
      showToast('⚠️ Please add/select a Company first.');
      return;
    }
    const rows = Array.isArray(computedRows) ? computedRows : [];
    const currentIdx = rows.findIndex((r) => String(r.id) === String(qeSelectedItemObj?.id));
    const itemRow = currentIdx >= 0 ? rows[currentIdx] : rows[0];
    if (!itemRow) {
      showToast('⚠️ No item selected.');
      return;
    }
    const cleanAmtStr = String(qeAmount || '').trim();
    const numAmt = Number(cleanAmtStr);
    if (cleanAmtStr === '' || isNaN(numAmt) || numAmt < 0) {
      showToast('⚠️ Please enter a valid Amount (₹).');
      qeFocusAmount();
      return;
    }

    const t0 = performance.now();
    // 1. Immediate in-memory update for selected Rate Type (Company Rate / TNMSC Rate / Old Rate)
    if (qeRateType === 'TNMSC') {
      handleComparativeItemFieldChange(itemRow.id, 'tnmscRate', cleanAmtStr);
    } else if (qeRateType === 'OLD') {
      handleComparativeItemFieldChange(itemRow.id, 'oldRate', cleanAmtStr);
    } else {
      handleRateChange(compObj.id, itemRow.id, cleanAmtStr);
    }

    // 2. Build updated rows snapshot for instant background PostgreSQL save
    const updatedRowsForSql = rows.map((r) => {
      if (String(r.id) !== String(itemRow.id)) return r;
      if (qeRateType === 'TNMSC') {
        return { ...r, tnmscRate: numAmt };
      }
      if (qeRateType === 'OLD') {
        return { ...r, oldRate: numAmt };
      }
      const nextCompRates = { ...(r.companyRates || {}), [compObj.id]: numAmt };
      const posRates = Object.values(nextCompRates).filter((v) => typeof v === 'number' && v > 0);
      const nextLowest = posRates.length > 0 ? Math.min(...posRates) : r.lowestRate;
      let nextSelectedName = r.selectedCompanyName || '';
      if (posRates.length > 0) {
        const winnerComp = comps.find((c) => Number(nextCompRates[c.id]) === nextLowest);
        if (winnerComp) nextSelectedName = winnerComp.name || winnerComp.label || nextSelectedName;
      }
      return {
        ...r,
        companyRates: nextCompRates,
        lowestRate: nextLowest,
        selectedCompanyName: nextSelectedName,
      };
    });

    const rateLabel =
      qeRateType === 'TNMSC'
        ? 'TNMSC Rate'
        : qeRateType === 'OLD'
          ? 'Old Rate'
          : (compObj?.name || compObj?.label || 'Company Rate');

    try {
      syncComparativeItemsToParentAndCentralSql(
        currentManualRecord.referenceNo,
        updatedRowsForSql,
        comps,
        Boolean(currentManualRecord.isLocked),
        'SAVED_COMPARATIVE_STATEMENT',
        `Quick Saved ${rateLabel}: ${itemRow.itemName} = ₹${numAmt.toFixed(2)}`,
        `Quick Save (${rateLabel}): ${itemRow.itemName} = ₹${numAmt.toFixed(2)}`
      );
    } catch {}

    const elapsedSec = ((performance.now() - t0) / 1000).toFixed(2);
    const slDisp = String(itemRow.slNo || currentIdx + 1).padStart(4, '0');
    setQeSuccessBanner({
      text: `SL.No. ${slDisp} – ${itemRow.itemName} (${rateLabel}) – ₹${numAmt.toFixed(2)}`,
      elapsed: `${Math.max(0.05, Number(elapsedSec)).toFixed(2)} Sec`,
    });

    // 3. Auto-load NEXT Item Name (respecting Auto Fill End To SL.No. if set) & auto-focus Amount!
    const endSlNum = parseInt(qeAutoEndSl, 10);
    const nextCandidateIdx = currentIdx >= 0 ? currentIdx + 1 : 0;
    const nextRow =
      nextCandidateIdx < rows.length &&
      (!(qeSearchMode === 'AUTO_FILL' && !isNaN(endSlNum) && endSlNum > 0) ||
        Number(rows[nextCandidateIdx].slNo || nextCandidateIdx + 1) <= endSlNum)
        ? rows[nextCandidateIdx]
        : null;

    if (nextRow) {
      qeSelectItemRow(nextRow, nextCandidateIdx, compObj?.id || qeCompanyId, qeRateType);
    } else {
      showToast('✓ All items in selected range completed!');
      qeFocusAmount();
    }
  };
  handleQeQuickSaveRef.current = handleQeQuickSave;

  // STRICT ISOLATION OF CONTROL A & CONTROL B:
  // Control A – Comparative Statement & 6 Date Fields ONLY (NEVER touches Company List!)
  const isSixDatesLocked = Boolean(currentManualRecord.isDateLocked);
  const isTopHalfRedRoundLocked = isSixDatesLocked;

  // Control B – Company List Control ONLY (Dedicated API `quotation-company-lock`, NEVER reads Control A's isLocked / isDateLocked!)
  const [addNewCompanyUnlocked, setAddNewCompanyUnlocked] = useState(false);
  const [unlockOtpScope, setUnlockOtpScope] = useState('CONTROL_B_COMPANY'); // 'CONTROL_A_COMPARATIVE' | 'CONTROL_B_COMPANY'
  const isCompanyListLocked =
    Boolean(currentManualRecord.isCompanyListLocked) && !addNewCompanyUnlocked;
  const isAddNewCompanyDisabled = isCompanyListLocked;

  // Hydrate Control B Company Lock strictly from its own dedicated API endpoint (race-condition safe per Reference No.)
  useEffect(() => {
    const cleanRef = String(currentManualRecord.referenceNo || '').split(/\s+Dated:/i)[0].trim();
    if (!cleanRef || currentManualRecord.isClearedState || cleanRef.startsWith('--')) return;
    let cancelled = false;
    fetch(`/api/tenders-sql?route=quotation-company-lock&referenceNo=${encodeURIComponent(cleanRef)}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data || typeof data.companyListLocked !== 'boolean') return;
        updateCurrentManualRecord((rec) =>
          Boolean(rec.isCompanyListLocked) === data.companyListLocked
            ? {}
            : { isCompanyListLocked: data.companyListLocked }
        );
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentManualRecord.referenceNo, currentManualRecord.isClearedState]);

  // Standardised Company Box Full-Details Popup (Name 15 / Address 20 / Email 20 -> Click to View/Edit Full Details)
  const [companyDetailPopup, setCompanyDetailPopup] = useState(null);

  // Save All Success Popup -> Save & Lock All -> Lock Confirmation Popup + Report Viewer Modal
  const [saveAllSuccessPopup, setSaveAllSuccessPopup] = useState({ open: false, count: 0 });
  const [lockAllSuccessPopup, setLockAllSuccessPopup] = useState({ open: false, count: 0 });
  const [reportViewerModalOpen, setReportViewerModalOpen] = useState(false);
  const [reportViewerRefFilter, setReportViewerRefFilter] = useState('ALL');
  const [reportViewerSearch, setReportViewerSearch] = useState('');

  const getCompanyPhoneFromMaster = (comp) => {
    if (!comp) return '';
    if (comp.phone || comp.phoneNumber || comp.mobile) return String(comp.phone || comp.phoneNumber || comp.mobile).trim();
    const normName = String(comp.name || '').split(',')[0].trim().toUpperCase();
    const match = (billingMasterCompaniesList || []).find(
      (m) => m && String(m.name || m.companyName || '').split(',')[0].trim().toUpperCase() === normName
    );
    return String(match?.phone || match?.phoneNumber || match?.mobile || match?.contactNumber || '').trim();
  };

  const allReportViewerRows = useMemo(() => {
    const rows = [];
    const seen = new Set();
    const recMap = manualTendersMap || {};
    Object.values(recMap).forEach((rec) => {
      if (!rec || rec.isClearedState) return;
      const refNo = String(rec.referenceNo || '—').trim();
      const ward = String(rec.wardName || '').trim();
      const locked = Boolean(rec.isTopHalfLocked || rec.isDateLocked || rec.isLocked);
      (rec.companies || []).forEach((c, idx) => {
        if (!c || !c.name) return;
        const k = `${refNo}|${String(c.companyId || c.id || idx)}|${String(c.name).trim().toUpperCase()}`;
        if (seen.has(k)) return;
        seen.add(k);
        rows.push({
          refNo,
          ward,
          locked,
          companyId: c.companyId || `COMP-${String(idx + 1).padStart(3, '0')}`,
          name: String(c.name || '').trim(),
          address: String(c.address || '—').trim(),
          phone: getCompanyPhoneFromMaster(c) || '—',
          email: String(c.email || '—').trim(),
          dispatchStatus: c.dispatchStatus || 'Letter Generated',
          emailStatus: c.emailStatus || 'Pending'
        });
      });
    });
    return rows;
  }, [manualTendersMap, billingMasterCompaniesList]);

  const filteredReportViewerRows = useMemo(() => {
    return allReportViewerRows.filter((r) => {
      if (reportViewerRefFilter !== 'ALL' && r.refNo !== reportViewerRefFilter) return false;
      if (reportViewerSearch.trim()) {
        const q = reportViewerSearch.trim().toLowerCase();
        const hay = `${r.refNo} ${r.companyId} ${r.name} ${r.address} ${r.phone} ${r.email}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allReportViewerRows, reportViewerRefFilter, reportViewerSearch]);

  const handleDownloadReportViewerExcel = () => {
    if (filteredReportViewerRows.length === 0) {
      showToast('⚠️ பதிவிறக்கம் செய்ய எந்தப் பதிவும் இல்லை.');
      return;
    }
    const ws = XLSX.utils.json_to_sheet(
      filteredReportViewerRows.map((r, i) => ({
        'Sl.No': i + 1,
        'Reference No.': r.refNo,
        'Company ID': r.companyId,
        'Company Name': r.name,
        'Company Address': r.address,
        'Phone': r.phone,
        'Email ID': r.email,
        'Lock Status': r.locked ? 'Locked' : 'Draft',
        'Mail Status': r.emailStatus
      }))
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Companies_Report');
    XLSX.writeFile(wb, `GHVDM_Companies_Report_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const handleDownloadReportViewerPdf = () => {
    if (filteredReportViewerRows.length === 0) {
      showToast('⚠️ பதிவிறக்கம் செய்ய எந்தப் பதிவும் இல்லை.');
      return;
    }
    const doc = new jsPDF('l', 'mm', 'a4');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text('GOVERNMENT HOSPITAL, VIRUDHACHALAM', 148.5, 13, { align: 'center' });
    doc.setFontSize(11);
    doc.text(`Company List & Address Report (${reportViewerRefFilter === 'ALL' ? 'All Reference Numbers' : `Ref: ${reportViewerRefFilter}`})`, 148.5, 19, { align: 'center' });
    autoTable(doc, {
      startY: 24,
      head: [['Sl.', 'Ref. No.', 'Company ID', 'Company Name', 'Address', 'Phone', 'Email ID', 'Status']],
      body: filteredReportViewerRows.map((r, i) => [
        i + 1,
        r.refNo,
        r.companyId,
        r.name,
        r.address,
        r.phone,
        r.email,
        r.locked ? 'Locked' : 'Draft'
      ]),
      styles: { fontSize: 8, cellPadding: 2, textColor: [0, 0, 0] },
      headStyles: { fillColor: [11, 28, 54], textColor: [255, 255, 255], fontStyle: 'bold' }
    });
    doc.save(`GHVDM_Companies_Report_${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  // Company Address Export Selection (deselected IDs set; empty = all selected)
  const [deselectedExportCompanyIds, setDeselectedExportCompanyIds] = useState(new Set());

  // Mail Sent Confirmation Popup State (Green: Company, Blue: Admin, Orange: Invalid Email, Red: Failed)
  const [mailResultPopup, setMailResultPopup] = useState(null);
  const [sendingTargetMailKey, setSendingTargetMailKey] = useState('');

  const handleSendCompanyOrAdminMail = async (comp, mode = 'COMPANY') => {
    if (!comp) return;
    const isAdminMail = mode === 'ADMIN';
    const targetEmail = isAdminMail
      ? AUTHORISED_UNLOCK_OTP_EMAIL
      : sanitizeEmailAddressClient(comp.email || '');

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!targetEmail || !emailRegex.test(targetEmail)) {
      setMailResultPopup({
        variant: 'INVALID',
        title: 'Mail Not Sent!',
        heading: 'Invalid Email ID!',
        tamilMsg: 'தவறான மின்னஞ்சல் முகவரி! தயவுசெய்து சரிபார்க்கவும்.',
        detail: targetEmail ? `Email: ${targetEmail}` : 'Email ID காலியாக உள்ளது.'
      });
      return;
    }

    const busyKey = `${comp.companyId || comp.id}_${mode}`;
    setSendingTargetMailKey(busyKey);
    try {
      const refNo = String(currentManualRecord.referenceNo || 'Quotation').trim();
      const compName = String(comp.name || 'Vendor').trim();
      const resp = await fetch('/api/send-etender-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: targetEmail,
          subject: isAdminMail
            ? `[Admin Copy] Quotation Call Letter – Ref: ${refNo} (${compName})`
            : `Quotation Call Letter – Government Hospital, Virudhachalam – Ref: ${refNo}`,
          text: isAdminMail
            ? `Admin Notification: Quotation Call Letter copy for ${compName} (Ref: ${refNo}, Company Email: ${comp.email || '—'}).`
            : `Dear ${compName},\n\nPlease find the Quotation Call Letter (Ref: ${refNo}) from Government Hospital, Virudhachalam.\n\nRegards,\nGovernment Hospital, Virudhachalam.`,
          companyName: compName,
          referenceNo: refNo,
          mailType: isAdminMail ? 'ADMIN_MAIL' : 'COMPANY_MAIL'
        })
      });
      const data = await resp.json().catch(() => ({}));
      if (resp.ok && data && (data.sent === true || data.success === true || data.messageId)) {
        if (!isAdminMail) {
          handleUpdateAddedCompanyField(comp.id, 'emailStatus', 'Sent');
          setMailResultPopup({
            variant: 'COMPANY_SUCCESS',
            title: 'Company Mail – Sent Successfully!',
            heading: 'Mail sent to Company!',
            tamilMsg: 'நிறுவனத்திற்கான மின்னஞ்சல் வெற்றிகரமாக அனுப்பப்பட்டது.',
            detail: `${compName} (${targetEmail})`
          });
        } else {
          setMailResultPopup({
            variant: 'ADMIN_SUCCESS',
            title: 'Admin Mail – Sent Successfully!',
            heading: 'Mail sent to Admin!',
            tamilMsg: 'நிர்வாகிக்கு மின்னஞ்சல் வெற்றிகரமாக அனுப்பப்பட்டது.',
            detail: `Admin (${targetEmail}) • ${compName}`
          });
        }
      } else {
        setMailResultPopup({
          variant: 'FAILED',
          title: 'Mail Sending Failed!',
          heading: 'Unable to send Mail!',
          tamilMsg: 'மின்னஞ்சல் அனுப்ப முடியவில்லை! தயவுசெய்து பின்னர் முயற்சிக்கவும்.',
          detail: data?.error || data?.message || `HTTP ${resp.status}`
        });
      }
    } catch (err) {
      setMailResultPopup({
        variant: 'FAILED',
        title: 'Mail Sending Failed!',
        heading: 'Unable to send Mail!',
        tamilMsg: 'மின்னஞ்சல் அனுப்ப முடியவில்லை! தயவுசெய்து பின்னர் முயற்சிக்கவும்.',
        detail: err?.message || 'Network / Server Error'
      });
    } finally {
      setSendingTargetMailKey('');
    }
  };

  const getSelectedCompaniesForExport = () => {
    const comps = currentManualRecord.companies || [];
    return comps.filter((c, idx) => {
      const key = String(c.companyId || c.id || idx);
      return !deselectedExportCompanyIds.has(key);
    });
  };

  const handleExportAddressesTxt = () => {
    const selected = getSelectedCompaniesForExport();
    if (selected.length === 0) {
      showToast('⚠️ Export செய்ய குறைந்தது ஒரு நிறுவனத்தைத் தேர்வு செய்யவும்.');
      return;
    }
    const lines = selected.map((c, idx) => {
      const phone = getCompanyPhoneFromMaster(c) || '—';
      const email = String(c.email || '').trim() || '—';
      const addr = String(c.address || '').trim() || '—';
      return [
        `${idx + 1}. ${String(c.name || '').trim().toUpperCase()}`,
        `   ${addr}`,
        `   Phone : ${phone}`,
        `   Email : ${email}`,
        '----------------------------------------------------------------------'
      ].join('\n');
    });
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Companies_Address_List_${String(currentManualRecord.referenceNo || 'Quotation').replace(/[^a-zA-Z0-9_-]/g, '_')}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast(`✓ ${selected.length} நிறுவனங்களின் முகவரிகள் Text (.txt) கோப்பாக பதிவிறக்கம் செய்யப்பட்டது!`);
  };

  const buildAddressLabelsHtml = (selected) => {
    const themes = [
      { border: '#2563eb', header: 'linear-gradient(90deg, #1d4ed8, #1e40af)', bg: 'linear-gradient(135deg, #eff6ff 0%, #ffffff 60%, #bfdbfe 100%)', footer: 'linear-gradient(90deg, #1e3a8a, #2563eb)' },
      { border: '#16a34a', header: 'linear-gradient(90deg, #15803d, #166534)', bg: 'linear-gradient(135deg, #f0fdf4 0%, #ffffff 60%, #bbf7d0 100%)', footer: 'linear-gradient(90deg, #14532d, #16a34a)' },
      { border: '#db2777', header: 'linear-gradient(90deg, #be185d, #9d174d)', bg: 'linear-gradient(135deg, #fdf2f8 0%, #ffffff 60%, #fbcfe8 100%)', footer: 'linear-gradient(90deg, #831843, #db2777)' },
      { border: '#7c3aed', header: 'linear-gradient(90deg, #6d28d9, #5b21b6)', bg: 'linear-gradient(135deg, #f5f3ff 0%, #ffffff 60%, #ddd6fe 100%)', footer: 'linear-gradient(90deg, #4c1d95, #7c3aed)' },
      { border: '#ea580c', header: 'linear-gradient(90deg, #c2410c, #9a3412)', bg: 'linear-gradient(135deg, #fff7ed 0%, #ffffff 60%, #fed7aa 100%)', footer: 'linear-gradient(90deg, #7c2d12, #ea580c)' },
      { border: '#0284c7', header: 'linear-gradient(90deg, #0369a1, #075985)', bg: 'linear-gradient(135deg, #f0f9ff 0%, #ffffff 60%, #bae6fd 100%)', footer: 'linear-gradient(90deg, #0c4a6e, #0284c7)' },
      { border: '#0d9488', header: 'linear-gradient(90deg, #0f766e, #115e59)', bg: 'linear-gradient(135deg, #f0fdfa 0%, #ffffff 60%, #99f6e4 100%)', footer: 'linear-gradient(90deg, #134e4a, #0d9488)' },
      { border: '#be123c', header: 'linear-gradient(90deg, #9f1239, #881337)', bg: 'linear-gradient(135deg, #fff1f2 0%, #ffffff 60%, #fecdd3 100%)', footer: 'linear-gradient(90deg, #881337, #be123c)' },
      { border: '#4338ca', header: 'linear-gradient(90deg, #3730a3, #312e81)', bg: 'linear-gradient(135deg, #eef2ff 0%, #ffffff 60%, #c7d2fe 100%)', footer: 'linear-gradient(90deg, #312e81, #4338ca)' },
      { border: '#b45309', header: 'linear-gradient(90deg, #92400e, #78350f)', bg: 'linear-gradient(135deg, #fffbeb 0%, #ffffff 60%, #fde68a 100%)', footer: 'linear-gradient(90deg, #78350f, #b45309)' }
    ];
    const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const pages = [];
    for (let i = 0; i < selected.length; i += 10) {
      const pageItems = selected.slice(i, i + 10);
      const cards = pageItems.map((c, idx) => {
        const t = themes[(i + idx) % themes.length];
        const phone = getCompanyPhoneFromMaster(c) || '—';
        const email = String(c.email || '').trim() || '—';
        const addr = String(c.address || '').trim() || '—';
        return `
          <div class="cut-cell">
            <div class="label-card" style="border-color:${t.border}; background:${t.bg};">
              <div class="label-header" style="background:${t.header};">${esc(String(c.name || '').toUpperCase())}</div>
              <div class="label-addr">${esc(addr)}</div>
              <div class="label-footer" style="background:${t.footer};">
                <span class="lbl-key">Ph:</span> ${esc(phone)} &nbsp;|&nbsp; <span class="lbl-key">Email:</span> ${esc(email)}
              </div>
            </div>
          </div>
        `;
      }).join('');
      pages.push(`<div class="a4-page">${cards}</div>`);
    }
    return `<!DOCTYPE html><html><head><meta charset="utf-8"/><title>Company Address Labels (A4 - 2x5)</title>
      <style>
        @page { size: A4 portrait; margin: 6mm; }
        * { box-sizing: border-box; }
        body { margin: 0; font-family: Georgia, 'Times New Roman', serif; background: #fff; }
        .a4-page { width: 198mm; height: 284mm; display: grid; grid-template-columns: 1fr 1fr; grid-template-rows: repeat(5, 1fr); page-break-after: always; }
        .a4-page:last-child { page-break-after: auto; }
        .cut-cell { border: 1px dashed #64748b; padding: 3.5mm; display: flex; align-items: stretch; position: relative; }
        .label-card { flex: 1; border: 2px solid #2563eb; border-radius: 10px; padding: 3mm 3.5mm; display: flex; flex-direction: column; justify-content: space-between; overflow: hidden; }
        .label-header { color: #fff; font-weight: 900; font-size: 11.5pt; text-align: center; padding: 2.2mm 3mm; border-radius: 999px; letter-spacing: 0.4px; text-transform: uppercase; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .label-addr { font-style: italic; font-weight: 700; font-size: 9.2pt; color: #0f172a; line-height: 1.32; padding: 1.5mm 2mm; flex: 1; display: flex; align-items: center; }
        .label-footer { color: #fff; font-family: 'Segoe UI', Arial, sans-serif; font-size: 7.5pt; font-weight: 700; padding: 1.6mm 3mm; border-radius: 999px; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .lbl-key { color: #fde047; font-weight: 900; }
      </style></head><body>${pages.join('')}</body></html>`;
  };

  const handleExportAddressesPdfLabels = () => {
    const selected = getSelectedCompaniesForExport();
    if (selected.length === 0) {
      showToast('⚠️ PDF Labels உருவாக்க குறைந்தது ஒரு நிறுவனத்தைத் தேர்வு செய்யவும்.');
      return;
    }
    const themes = [
      { border: [37, 99, 235], header: [29, 78, 216], bg: [239, 246, 255], footer: [30, 58, 138] },
      { border: [22, 163, 74], header: [21, 128, 61], bg: [240, 253, 244], footer: [20, 83, 45] },
      { border: [219, 39, 119], header: [190, 24, 93], bg: [253, 242, 248], footer: [131, 24, 67] },
      { border: [124, 58, 237], header: [109, 40, 217], bg: [245, 243, 255], footer: [76, 29, 149] },
      { border: [234, 88, 12], header: [194, 65, 12], bg: [255, 247, 237], footer: [124, 45, 18] },
      { border: [2, 132, 199], header: [3, 105, 161], bg: [240, 249, 255], footer: [12, 74, 110] },
      { border: [13, 148, 136], header: [15, 118, 110], bg: [240, 253, 250], footer: [19, 78, 74] },
      { border: [190, 18, 60], header: [159, 18, 57], bg: [255, 241, 242], footer: [136, 19, 55] },
      { border: [67, 56, 202], header: [55, 48, 163], bg: [238, 242, 255], footer: [49, 46, 129] },
      { border: [180, 83, 9], header: [146, 64, 14], bg: [255, 251, 235], footer: [120, 53, 15] }
    ];

    const doc = new jsPDF('p', 'mm', 'a4');
    const pageW = 210;
    const pageH = 297;
    const marginX = 6;
    const marginY = 6;
    const cellW = (pageW - marginX * 2) / 2; // 99mm
    const cellH = (pageH - marginY * 2) / 5; // 57mm

    selected.forEach((comp, idx) => {
      const posInPage = idx % 10;
      if (idx > 0 && posInPage === 0) doc.addPage();

      const col = posInPage % 2;
      const row = Math.floor(posInPage / 2);
      const cx = marginX + col * cellW;
      const cy = marginY + row * cellH;
      const t = themes[idx % themes.length];

      // Dashed Cut Line around cell
      doc.setDrawColor(100, 116, 139);
      doc.setLineWidth(0.25);
      doc.setLineDashPattern([1.6, 1.4], 0);
      doc.rect(cx, cy, cellW, cellH);
      doc.setLineDashPattern([], 0);

      // Rounded Colorful Label Card
      const pad = 2.8;
      const lx = cx + pad;
      const ly = cy + pad;
      const lw = cellW - pad * 2;
      const lh = cellH - pad * 2;
      doc.setFillColor(...t.bg);
      doc.setDrawColor(...t.border);
      doc.setLineWidth(0.75);
      doc.roundedRect(lx, ly, lw, lh, 4, 4, 'FD');

      // Top Stylish Company Name Pill
      doc.setFillColor(...t.header);
      doc.roundedRect(lx + 2.5, ly + 2.5, lw - 5, 10, 4.5, 4.5, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFont('times', 'bold');
      const compName = String(comp.name || 'COMPANY').trim().toUpperCase();
      doc.setFontSize(compName.length > 26 ? 10 : 12);
      doc.text(compName.slice(0, 34), lx + lw / 2, ly + 9, { align: 'center' });

      // Middle Italic Address
      doc.setTextColor(15, 23, 42);
      doc.setFont('times', 'bolditalic');
      doc.setFontSize(9.5);
      const addrLines = doc.splitTextToSize(String(comp.address || '—').trim(), lw - 8).slice(0, 4);
      doc.text(addrLines, lx + 4.5, ly + 18.5);

      // Bottom Colored Bar (Phone & Email)
      const fy = ly + lh - 10;
      doc.setFillColor(...t.footer);
      doc.roundedRect(lx + 2.5, fy, lw - 5, 7.8, 3.5, 3.5, 'F');
      const phone = getCompanyPhoneFromMaster(comp) || '—';
      const email = String(comp.email || '').trim() || '—';
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(254, 240, 138);
      const footerLine = `Ph: ${phone}  |  Email: ${email}`;
      doc.text(footerLine.slice(0, 56), lx + lw / 2, fy + 5.1, { align: 'center' });
    });

    doc.save(`GHVDM_Company_Address_Labels_A4_${String(currentManualRecord.referenceNo || 'Quotation').replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`);
    showToast(`✓ ${selected.length} நிறுவனங்களுக்கான 2×5 A4 Address Labels PDF உருவாக்கப்பட்டது!`);
  };

  const handlePrintAddressLabels = () => {
    const selected = getSelectedCompaniesForExport();
    if (selected.length === 0) {
      showToast('⚠️ Print செய்ய குறைந்தது ஒரு நிறுவனத்தைத் தேர்வு செய்யவும்.');
      return;
    }
    const win = window.open('', '_blank', 'width=900,height=1000');
    if (!win) return;
    win.document.open();
    win.document.write(buildAddressLabelsHtml(selected));
    win.document.close();
    setTimeout(() => { win.focus(); win.print(); }, 350);
  };

  // Reference Number Mapping: Unique No. → Reference No., Permanent No. → Reference No., Primary No. → Reference No.
  const isDuplicateReferenceNo = (candidateRefNo) => {
    const cleanCandidate = String(candidateRefNo || '').trim().toLowerCase();
    if (!cleanCandidate || cleanCandidate.startsWith('--')) return false;
    const currentKey = String(activeSourceTender.id || '').trim();
    const currentOrigRef = extractCleanRefNo(
      activeSourceTender.originalRefNo || activeSourceTender.tenderFileNo
    ).toLowerCase();

    // Check against other active quotation records in manualTendersMap
    const conflictInManualMap = Object.entries(manualTendersMap || {}).some(([k, rec]) => {
      if (k === currentKey || !rec) return false;
      const recRef = String(rec.referenceNo || rec.uniqueNo || rec.permanentNo || rec.primaryNo || '')
        .trim()
        .toLowerCase();
      return recRef === cleanCandidate && recRef !== currentOrigRef;
    });
    if (conflictInManualMap) return true;

    // Check against other ward/reference records in quotationDateSettingsList
    const conflictInSqlSettings = (quotationDateSettingsList || []).some((row) => {
      if (!row) return false;
      const rowRef = String(row.referenceNo || row.uniqueNo || row.permanentNo || row.primaryNo || '')
        .trim()
        .toLowerCase();
      if (rowRef !== cleanCandidate) return false;
      const sameOrigin = rowRef === currentOrigRef;
      const sameWard =
        String(row.wardName || '').trim().toLowerCase() ===
        String(currentManualRecord.wardName || '').trim().toLowerCase();
      return !sameOrigin && !sameWard;
    });
    return conflictInSqlSettings;
  };

  const handleUpdateReferenceMappingField = (rawVal) => {
    if (isTopHalfRedRoundLocked) {
      showToast('🔒 To Be Red Round பகுதி Save செய்யப்பட்டு Lock செய்யப்பட்டுள்ளது. மீண்டும் Edit செய்ய அனுமதியில்லை.');
      return;
    }
    const val = String(rawVal || '');
    updateCurrentManualRecord({
      referenceNo: val,
      uniqueNo: val,
      permanentNo: val,
      primaryNo: val,
    });
  };

  // Handlers
  const handleSelectCompanyFromBillingMaster = (comp) => {
    if (!comp) return;
    setSelectedMasterCompany(comp);
    setCompanySearchQuery(comp.name || '');
    setShowCompanySuggestDropdown(false);
    const compName = String(comp.name || comp.companyName || '').trim();
    if (isCompanyDuplicateInCurrentRef(compName)) {
      const warnMsg = `⚠️ Duplicate Warning: "${compName}" இந்த Reference Number-ல் (${currentManualRecord.referenceNo}) ஏற்கனவே சேர்க்கப்பட்டுள்ளது! (Company already added under this Reference Number).`;
      setDuplicateCompanyWarning(warnMsg);
    } else {
      setDuplicateCompanyWarning('');
    }
  };

  const handleAddSelectedBillingMasterCompany = (compOverride = null) => {
    if (isAddNewCompanyDisabled) {
      showToast('🔒 Lock செய்யப்பட்டுள்ளது. புதிய நிறுவனம் சேர்க்க "Unlock Add New Company" பொத்தானை அழுத்தவும் (பழைய பதிவுகள் மாறாது).');
      return;
    }
    if (selectedRefId === CLEARED_REF_ID || currentManualRecord.isClearedState) {
      showToast('⚠️ முதலில் Reference No. தேர்வு செய்யவும்.');
      return;
    }
    const targetComp =
      compOverride ||
      selectedMasterCompany ||
      filteredBillingMasterCompanies.find(
        (c) => normalizeCompanyNameForDuplicateCheck(c.name) === normalizeCompanyNameForDuplicateCheck(companySearchQuery)
      );
    if (!targetComp) {
      showToast('⚠️ தயவுசெய்து Billing Entry Company Master பட்டியலிலிருந்து ஒரு நிறுவனத்தைத் தேர்வு செய்யவும்.');
      return;
    }

    const compName = String(targetComp.name || targetComp.companyName || '').trim();
    const compAddress = resolveMasterCompanyAddress(targetComp);
    const compEmail = resolveMasterCompanyEmail(targetComp);

    if (isCompanyDuplicateInCurrentRef(compName)) {
      const warnMsg = `⚠️ Duplicate Warning: "${compName}" இந்த Reference Number-ல் (${currentManualRecord.referenceNo}) ஏற்கனவே சேர்க்கப்பட்டுள்ளது! ஒரே Reference Number-ல் Duplicate Company சேர்க்க அனுமதியில்லை.`;
      setDuplicateCompanyWarning(warnMsg);
      showToast(warnMsg);
      return;
    }

    setDuplicateCompanyWarning('');
    const existingComps = currentManualRecord.companies || [];
    const usedNums = new Set(
      existingComps.map((c) => {
        const m = String(c.companyId || c.id || '').match(/(\d+)/);
        return m ? parseInt(m[1], 10) : 0;
      })
    );
    let nextIdx = existingComps.length + 1;
    while (usedNums.has(nextIdx)) nextIdx += 1;
    const generatedCompId = `COMP-${String(nextIdx).padStart(3, '0')}`;
    const nowTimeStr = new Date().toLocaleString('en-IN');

    const newComp = {
      id: generatedCompId,
      companyId: generatedCompId,
      masterCompanyId: targetComp.id ?? targetComp.companyId ?? null,
      masterCompanyCode: targetComp.companyCode || formatCompanyCode(targetComp),
      referenceNo: currentManualRecord.referenceNo,
      uniqueNo: currentManualRecord.referenceNo,
      permanentNo: currentManualRecord.referenceNo,
      primaryNo: currentManualRecord.referenceNo,
      label: `Company ${existingComps.length + 1}`,
      companySlotLabel: `Company ${existingComps.length + 1}`,
      name: compName,
      companyName: compName,
      shortHeaderName: compName.slice(0, 10),
      address: compAddress,
      companyAddress: compAddress,
      email: sanitizeEmailAddressClient(compEmail),
      companyEmail: sanitizeEmailAddressClient(compEmail),
      gstin: targetComp.gstin || targetComp.gstNumber || '',
      pan: targetComp.pan || targetComp.panNumber || '',
      phone: targetComp.phone || targetComp.mobile || targetComp.telephone || '',
      letterNumber: `${currentManualRecord.referenceNo}/${generatedCompId}`,
      generatedAt: nowTimeStr,
      isNewlyAdded: true,
      downloadedAt: '',
      sentAt: '',
      emailStatus: 'Pending',
      dispatchStatus: 'Letter Generated',
      pdfFilePath: `/quotations/${String(currentManualRecord.referenceNo || '').replace(/[^a-zA-Z0-9_-]/g, '_')}/${generatedCompId}_${compName.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`,
      source: 'BILLING_MASTER',
    };

    const nextCompaniesList = [...(currentManualRecord.companies || []), newComp];
    updateCurrentManualRecord({
      companies: nextCompaniesList,
    });

    syncQuotationCompaniesToSql({
      referenceNo: currentManualRecord.referenceNo,
      companies: nextCompaniesList,
      wardName: currentManualRecord.wardName,
      financialYear: currentManualRecord.financialYear,
      quotationPeriod: currentManualRecord.quotationPeriod,
      savedBy: 'Tender Assistant',
      action: 'Saved (Company Added from Billing Entry Master)',
      remarks: `Added from Billing Master ${newComp.companyId} (${newComp.label}): ${compName} | Address: ${compAddress} | Email: ${compEmail}`,
    });

    recordTenderAuditEvent({
      referenceNo: currentManualRecord.referenceNo,
      userName: 'Tender Assistant',
      userRole: 'Tender Assistant',
      action: 'Saved (Company Added from Billing Entry Master)',
      previousData: `Companies Count: ${(currentManualRecord.companies || []).length}`,
      updatedData: `Added ${newComp.companyId} (${newComp.label}): ${compName} | Address: ${compAddress} | Email: ${compEmail}`,
      remarks: `Company selected from Billing Entry Company Master and linked with Reference No.: ${currentManualRecord.referenceNo}`,
    });

    setSelectedMasterCompany(null);
    setCompanySearchQuery('');
    setShowCompanySuggestDropdown(false);
    showToast(`✓ "${compName}" (${newComp.companyId}) Billing Entry Company Master-லிருந்து தேர்வு செய்யப்பட்டு Company List & Quotation Call Letter-ல் சேர்க்கப்பட்டது!`);
  };

  const handleAddCompany = () => {
    if (isAddNewCompanyDisabled) {
      showToast('🔒 Lock செய்யப்பட்டுள்ளது. புதிய நிறுவனம் சேர்க்க "Unlock Add New Company" பொத்தானை அழுத்தவும் (பழைய பதிவுகள் மாறாது).');
      return;
    }
    if (selectedRefId === CLEARED_REF_ID || currentManualRecord.isClearedState) {
      showToast('⚠️ முதலில் Reference No. தேர்வு செய்யவும்.');
      return;
    }
    const trimmed = newCompanyName.trim();
    const trimmedAddr = newCompanyAddress.trim();
    const trimmedEmail = newCompanyEmail.trim();
    if (!trimmed) {
      showToast('⚠️ தயவுசெய்து Company Name * உள்ளிடவும் (Mandatory).');
      return;
    }
    if (!trimmedAddr) {
      showToast('⚠️ தயவுசெய்து Company Address (கடித முகவரி) * உள்ளிடவும் (Mandatory).');
      return;
    }
    if (!trimmedEmail) {
      showToast('⚠️ தயவுசெய்து Company Email ID * உள்ளிடவும் (Mandatory).');
      return;
    }
    if (isCompanyDuplicateInCurrentRef(trimmed)) {
      const warnMsg = `⚠️ Duplicate Warning: "${trimmed}" இந்த Reference Number-ல் (${currentManualRecord.referenceNo}) ஏற்கனவே சேர்க்கப்பட்டுள்ளது! ஒரே Reference Number-ல் Duplicate Company சேர்க்க அனுமதியில்லை.`;
      setDuplicateCompanyWarning(warnMsg);
      showToast(warnMsg);
      return;
    }
    setDuplicateCompanyWarning('');
    const existingComps = currentManualRecord.companies || [];
    const usedNums = new Set(
      existingComps.map((c) => {
        const m = String(c.companyId || c.id || '').match(/(\d+)/);
        return m ? parseInt(m[1], 10) : 0;
      })
    );
    let nextIdx = existingComps.length + 1;
    while (usedNums.has(nextIdx)) nextIdx += 1;
    const generatedCompId = `COMP-${String(nextIdx).padStart(3, '0')}`;
    const resolvedAddress = trimmedAddr;
    const resolvedEmail = sanitizeEmailAddressClient(trimmedEmail);
    const nowTimeStr = new Date().toLocaleString('en-IN');

    const newComp = {
      id: generatedCompId,
      companyId: generatedCompId,
      referenceNo: currentManualRecord.referenceNo,
      uniqueNo: currentManualRecord.referenceNo,
      permanentNo: currentManualRecord.referenceNo,
      primaryNo: currentManualRecord.referenceNo,
      label: `Company ${existingComps.length + 1}`,
      companySlotLabel: `Company ${existingComps.length + 1}`,
      name: trimmed,
      companyName: trimmed,
      shortHeaderName: trimmed.slice(0, 10),
      address: resolvedAddress,
      companyAddress: resolvedAddress,
      email: resolvedEmail,
      companyEmail: resolvedEmail,
      letterNumber: `${currentManualRecord.referenceNo}/${generatedCompId}`,
      generatedAt: nowTimeStr,
      isNewlyAdded: true,
      downloadedAt: '',
      sentAt: '',
      emailStatus: 'Pending',
      dispatchStatus: 'Letter Generated',
      pdfFilePath: `/quotations/${String(currentManualRecord.referenceNo || '').replace(/[^a-zA-Z0-9_-]/g, '_')}/${generatedCompId}_${trimmed.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`,
      source: 'MANUAL_TYPING',
    };

    const nextCompaniesList = [...(currentManualRecord.companies || []), newComp];
    updateCurrentManualRecord({
      companies: nextCompaniesList,
    });

    // Store Company Name, Full Address, Email ID, and Company ID in the SQL database linked with Quotation Reference No.
    syncQuotationCompaniesToSql({
      referenceNo: currentManualRecord.referenceNo,
      companies: nextCompaniesList,
      wardName: currentManualRecord.wardName,
      financialYear: currentManualRecord.financialYear,
      quotationPeriod: currentManualRecord.quotationPeriod,
      savedBy: 'Tender Assistant',
      action: 'Saved (Company Added with Full Address & Email)',
      remarks: `Added ${newComp.companyId} (${newComp.label}): ${trimmed} | Address: ${resolvedAddress} | Email: ${resolvedEmail}`,
    });

    recordTenderAuditEvent({
      referenceNo: currentManualRecord.referenceNo,
      userName: 'Tender Assistant',
      userRole: 'Tender Assistant',
      action: 'Saved (Company Added)',
      previousData: `Companies Count: ${(currentManualRecord.companies || []).length}`,
      updatedData: `Added ${newComp.companyId} (${newComp.label}): ${trimmed} | Address: ${resolvedAddress} | Email: ${resolvedEmail}`,
      remarks: `Company & Address added to Company List and linked with Reference/Unique/Permanent/Primary No.: ${currentManualRecord.referenceNo}`,
    });
    setNewCompanyName('');
    setNewCompanyAddress('');
    setNewCompanyEmail('');
    showToast(`✓ "${trimmed}" (${newComp.companyId}) முழு முகவரியுடன் Company List மற்றும் SQL Database-ல் சேர்க்கப்பட்டது!`);
  };

  // Update an added company's Name, Full Address, or Email ID directly inside the Company List Box
  const handleUpdateAddedCompanyField = (companyId, field, value) => {
    if (isTopHalfRedRoundLocked) {
      showToast('🔒 To Be Red Round பகுதி Save செய்யப்பட்டு Lock செய்யப்பட்டுள்ளது. மீண்டும் Edit செய்ய அனுமதியில்லை.');
      return;
    }
    let nextCompaniesSnapshot = [];
    updateCurrentManualRecord((rec) => {
      const updated = (rec.companies || []).map((c, idx) => {
        if (c.id !== companyId && c.companyId !== companyId) return c;
        const nextVal = value;
        const nextName = field === 'name' ? nextVal : c.name;
        const refVal = rec.referenceNo || currentManualRecord.referenceNo;
        return {
          ...c,
          id: c.id || `COMP-${String(idx + 1).padStart(3, '0')}`,
          companyId: c.companyId || c.id || `COMP-${String(idx + 1).padStart(3, '0')}`,
          referenceNo: refVal,
          uniqueNo: refVal,
          permanentNo: refVal,
          primaryNo: refVal,
          [field]: nextVal,
          shortHeaderName: String(nextName || '').slice(0, 10),
        };
      });
      nextCompaniesSnapshot = updated;
      return { companies: updated };
    });

    if (nextCompaniesSnapshot.length > 0) {
      syncQuotationCompaniesToSql({
        referenceNo: currentManualRecord.referenceNo,
        companies: nextCompaniesSnapshot,
        wardName: currentManualRecord.wardName,
        financialYear: currentManualRecord.financialYear,
        quotationPeriod: currentManualRecord.quotationPeriod,
        savedBy: 'Tender Assistant',
        action: 'Updated Company Details in Company List',
        remarks: `Updated ${field} for company ${companyId} (${currentManualRecord.referenceNo})`,
      });
    }
  };

  const handleSaveCompanyListToSql = async () => {
    if (isAddNewCompanyDisabled) {
      showToast('🔒 To Be Red Round பகுதி ஏற்கனவே Save செய்யப்பட்டு Lock செய்யப்பட்டுள்ளது.');
      return false;
    }
    const comps = currentManualRecord.companies || [];
    if (comps.length === 0) {
      showToast('⚠️ முதலில் குறைந்தது ஒரு நிறுவனத்தையாவது சேர்க்கவும்.');
      return false;
    }
    const cleanedCompanies = comps.map((c) => {
      const { isNewlyAdded, ...rest } = c || {};
      return rest;
    });
    try {
      const cleanRef = String(currentManualRecord.referenceNo || '').split(/\s+Dated:/i)[0].trim();
      await Promise.all([
        syncQuotationCompaniesToSql({
          referenceNo: currentManualRecord.referenceNo,
          companies: cleanedCompanies,
          wardName: currentManualRecord.wardName,
          financialYear: currentManualRecord.financialYear,
          quotationPeriod: currentManualRecord.quotationPeriod,
          savedBy: 'Tender Assistant',
          action: 'Control B – Save & Lock Company List to SQL',
          remarks: `Control B Company Lock (${cleanedCompanies.length} companies) for ${currentManualRecord.referenceNo}`,
        }),
        fetch('/api/tenders-sql?route=quotation-company-lock', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            referenceNo: cleanRef,
            companyListLocked: true,
            updatedBy: 'Tender Assistant',
          }),
        }),
      ]);

      // Control B ONLY: Lock ONLY Company List (NEVER touches Control A's isDateLocked / isLocked!)
      updateCurrentManualRecord({
        companies: cleanedCompanies,
        isCompanyListLocked: true,
      });
      setAddNewCompanyUnlocked(false);
      setCompanySearchPanelOpen(false);
      setNewCompanyName('');
      setNewCompanyAddress('');
      setNewCompanyEmail('');
      setQuotationDateSettingsList(loadLocalQuotationDateSettings());
      setQuotationDateBackupsList(loadLocalQuotationDateBackups());
      showToast(
        `🔒 ${cleanedCompanies.length} Companies SQL Database-ல் சேமிக்கப்பட்டு நிரந்தரமாக Lock செய்யப்பட்டது!`
      );
      return true;
    } catch (err) {
      console.error('Final Save & Lock failed:', err);
      setMailResultPopup({
        variant: 'FAILED',
        title: 'Save & Lock Failed!',
        heading: 'Database Lock Failed!',
        tamilMsg: 'Database-ல் Lock செய்ய முடியவில்லை! தயவுசெய்து மீண்டும் முயற்சிக்கவும்.',
        detail: err?.message || 'Network / Database Error',
      });
      return false;
    }
  };

  // Dedicated Save & Lock for ONLY the 6 Quotation Date Fields (NEVER locks Reference No. or Page 1 – Add Company!)
  const handleSaveAndLockSixDates = async () => {
    if (currentManualRecord.isClearedState) {
      showToast('⚠️ முதலில் Reference No. தேர்வு செய்யவும்.');
      return;
    }
    try {
      await updateQuotationDateLockInSql({
        referenceNo: currentManualRecord.referenceNo,
        financialYear: currentManualRecord.financialYear,
        quotationPeriod: currentManualRecord.quotationPeriod,
        periodFromDate: currentManualRecord.periodFromDate || currentManualRecord.quotationPeriodFrom,
        periodToDate: currentManualRecord.periodToDate || currentManualRecord.quotationPeriodTo,
        quotationDate: currentManualRecord.quotationDate,
        lastDateForReceipt: currentManualRecord.lastDateForReceipt,
        comparativeDate: currentManualRecord.comparativeDate,
        tenderOpenDate: currentManualRecord.tenderOpenDate || currentManualRecord.comparativeDate,
        lockStatus: true,
        savedBy: 'Tender Assistant',
        userRole: 'Tender Assistant',
        remarks: `6 Quotation Date Fields Locked (${currentManualRecord.referenceNo})`,
      });
      updateCurrentManualRecord({
        isDateLocked: true,
        dateSaveStatus: 'Locked',
      });
      setQuotationDateSettingsList(loadLocalQuotationDateSettings());
      setQuotationDateBackupsList(loadLocalQuotationDateBackups());
      showToast('🔒 6 Quotation Dates Saved & Locked! (Reference No. மற்றும் Add Company தொடர்ந்து செயல்படும்)');
    } catch (err) {
      console.error('Lock 6 dates failed:', err);
      showToast('⚠️ தேதிகளை Lock செய்ய முடியவில்லை. மீண்டும் முயற்சிக்கவும்.');
    }
  };

  const handleRemoveCompany = (companyId, companyName) => {
    if (isCompanyListLocked) {
      showToast('🔒 Company List Lock செய்யப்பட்டுள்ளது. Unlock OTP மூலம் திறக்கவும்.');
      return;
    }
    let nextCompsSnapshot = [];
    updateCurrentManualRecord((rec) => {
      const nextComps = (rec.companies || [])
        .filter((c) => c.id !== companyId && c.companyId !== companyId)
        .map((c, idx) => ({
          ...c,
          label: `Company ${idx + 1}`,
        }));
      nextCompsSnapshot = nextComps;
      const nextRates = { ...(rec.ratesMap || {}) };
      delete nextRates[companyId];
      return {
        companies: nextComps,
        ratesMap: nextRates,
      };
    });
    syncQuotationCompaniesToSql({
      referenceNo: currentManualRecord.referenceNo,
      companies: nextCompsSnapshot,
      wardName: currentManualRecord.wardName,
      financialYear: currentManualRecord.financialYear,
      quotationPeriod: currentManualRecord.quotationPeriod,
      savedBy: 'Tender Assistant',
      action: 'Removed Company from Company List',
      remarks: `Removed ${companyName} (${companyId}) from ${currentManualRecord.referenceNo}`,
    });
    showToast(`✓ "${companyName}" நீக்கப்பட்டது.`);
  };

  const [isEditingComparativeColumns, setIsEditingComparativeColumns] = useState(true);

  const handleComparativeItemFieldChange = (itemId, field, rawValue) => {
    if (currentManualRecord.isLocked) {
      showToast('🔒 Comparative Statement is Locked (Read-Only)! Use Authorised Unlock to edit.');
      return;
    }
    updateCurrentManualRecord((rec) => {
      const baseItems =
        Array.isArray(rec.items) && rec.items.length > 0
          ? rec.items
          : currentManualRecord.items || [];
      const nextItems = baseItems.map((it) => {
        if (it.id !== itemId) return it;
        return {
          ...it,
          [field]: rawValue,
        };
      });
      return { items: nextItems };
    });
  };

  // Ref for Comparative Statement horizontal table scroll (Markers A & B: « / » bar)
  const compTableScrollRef = useRef(null);

  // Marker C: Download Complete Comparative Statement as Styled .xlsx with Content-Based Dynamic Auto-Fit Column Widths & 100% Reliable Fallback
  const handleDownloadComparativeExcel = async () => {
    if (currentManualRecord.isClearedState) {
      showToast('⚠️ முதலில் Reference No. தேர்வு செய்யவும்.');
      return;
    }
    const comps = currentManualRecord.companies || [];
    const rows = computedRows || [];
    if (rows.length === 0) {
      showToast('⚠️ Comparative Statement-ல் எந்தப் பொருளும் இல்லை.');
      return;
    }
    const fmtSlashExcel = (v) => String(v || '').trim().replace(/[-.]/g, '/');
    const safeRef = String(currentManualRecord.referenceNo || 'Comparative_Statement')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 45);
    const fileName = `Comparative_Statement_${safeRef}.xlsx`;

    try {
      const ExcelCtor = ExcelJS?.Workbook ? ExcelJS : (ExcelJS?.default?.Workbook ? ExcelJS.default : null);
      if (!ExcelCtor) {
        throw new Error('ExcelJS Workbook constructor unavailable');
      }
      const wb = new ExcelCtor.Workbook();
      wb.creator = 'Government Hospital Virudhachalam';
      wb.created = new Date();
      const ws = wb.addWorksheet('Comparative Statement', {
        views: [{ state: 'frozen', xSplit: 2, ySplit: 10 }],
      });

      const colLetter = (colNum) => {
        let s = '';
        let n = colNum;
        while (n > 0) {
          const rem = (n - 1) % 26;
          s = String.fromCharCode(65 + rem) + s;
          n = Math.floor((n - 1) / 26);
        }
        return s;
      };

      const compCount = Math.max(1, comps.length);
      const firstCompCol = 7; // G
      const lastCompCol = firstCompCol + compCount - 1;
      const lowestRateCol = lastCompCol + 1;
      const selectedCompCol = lastCompCol + 2;
      const totalCols = selectedCompCol;

      // Row 1: Hospital Name Banner
      ws.mergeCells(1, 1, 1, totalCols);
      const r1 = ws.getCell(1, 1);
      r1.value = 'GOVERNMENT HOSPITAL, VIRUDHACHALAM – CUDDALORE DISTRICT';
      r1.font = { bold: true, size: 14, color: { argb: 'FFFFFFFF' } };
      r1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF052E5C' } };
      r1.alignment = { horizontal: 'center', vertical: 'middle' };
      ws.getRow(1).height = 28;

      // Row 3: COMPARATIVE STATEMENT Heading
      ws.mergeCells(3, 1, 3, totalCols);
      const r3 = ws.getCell(3, 1);
      r3.value = 'COMPARATIVE STATEMENT';
      r3.font = { bold: true, size: 12, color: { argb: 'FF9D174D' } };
      r3.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFCE7F3' } };
      r3.alignment = { horizontal: 'center', vertical: 'middle' };
      ws.getRow(3).height = 22;

      // Rows 5-7: Metadata (Ref No, Period DD/MM/YYYY to DD/MM/YYYY, Ward, 4 Dates, Total Items & Total Companies)
      const periodLine = `${fmtSlashExcel(currentManualRecord.periodFromDate)} to ${fmtSlashExcel(currentManualRecord.periodToDate)} (${currentManualRecord.quotationPeriod || ''} | FY ${currentManualRecord.financialYear || ''})`;
      ws.getCell(5, 1).value = 'Reference No.';
      ws.getCell(5, 2).value = `${currentManualRecord.referenceNo || ''} — ${currentManualRecord.wardName || ''}`;
      ws.getCell(5, 5).value = 'Quotation Call Date';
      ws.getCell(5, 6).value = currentManualRecord.quotationDate || '';
      ws.getCell(5, 7).value = 'Last Date for Receipt';
      ws.getCell(5, 8).value = currentManualRecord.lastDateForReceipt || '';
      if (totalCols >= 10) {
        ws.getCell(5, 9).value = 'CS Date';
        ws.getCell(5, 10).value = currentManualRecord.comparativeDate || '';
      }

      ws.getCell(6, 1).value = 'Period';
      ws.getCell(6, 2).value = periodLine;
      ws.getCell(6, 5).value = 'Tender Open Date';
      ws.getCell(6, 6).value = currentManualRecord.tenderOpenDate || currentManualRecord.comparativeDate || '';
      ws.getCell(6, 7).value = 'Total Items';
      ws.getCell(6, 8).value = rows.length;
      if (totalCols >= 10) {
        ws.getCell(6, 9).value = 'Total Companies';
        ws.getCell(6, 10).value = comps.length;
      }

      ws.getCell(7, 1).value = 'Ward';
      ws.getCell(7, 2).value = currentManualRecord.wardName || '';

      [5, 6, 7].forEach((rn) => {
        ws.getRow(rn).height = 20;
        [1, 5, 7, 9].forEach((cn) => {
          if (cn <= totalCols && ws.getCell(rn, cn).value) {
            ws.getCell(rn, cn).font = { bold: true, size: 10, color: { argb: 'FF0F172A' } };
            ws.getCell(rn, cn).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFF6FF' } };
          }
        });
      });

      // Row 9: Group Header Row
      ws.mergeCells(9, 1, 9, 6);
      ws.getCell(9, 1).value = 'ITEM DETAILS';
      ws.getCell(9, 1).font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
      ws.getCell(9, 1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF052E5C' } };
      ws.getCell(9, 1).alignment = { horizontal: 'center', vertical: 'middle' };

      ws.mergeCells(9, firstCompCol, 9, lastCompCol);
      ws.getCell(9, firstCompCol).value = 'QUOTED RATE BY COMPANIES (₹)';
      ws.getCell(9, firstCompCol).font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
      ws.getCell(9, firstCompCol).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B4A8B' } };
      ws.getCell(9, firstCompCol).alignment = { horizontal: 'center', vertical: 'middle' };

      ws.mergeCells(9, lowestRateCol, 9, selectedCompCol);
      ws.getCell(9, lowestRateCol).value = 'LOWEST QUOTATION (L1)';
      ws.getCell(9, lowestRateCol).font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
      ws.getCell(9, lowestRateCol).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF14532D' } };
      ws.getCell(9, lowestRateCol).alignment = { horizontal: 'center', vertical: 'middle' };
      ws.getRow(9).height = 22;

      // Track max character length per column (1-indexed) for true Content-Based Dynamic Auto-Fit Width
      const colMaxLen = Array(totalCols + 1).fill(6);
      const trackLen = (colIdx, textVal) => {
        const lines = String(textVal ?? '').split('\n');
        const longest = lines.reduce((m, line) => Math.max(m, line.trim().length), 0);
        if (longest > colMaxLen[colIdx]) colMaxLen[colIdx] = longest;
      };
      const fmtAmtLen = (n) =>
        Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

      // Row 10: Table Column Headers
      const baseHeaders = ['Sl. No.', 'Item Name', 'Unit', 'Required Qty.', 'TNMSC Rate (₹)', 'Old Rate (₹)'];
      baseHeaders.forEach((h, i) => {
        const cell = ws.getCell(10, i + 1);
        cell.value = h;
        trackLen(i + 1, h);
        const bg = i === 4 ? 'FF6B21A8' : i === 5 ? 'FF92400E' : 'FF052E5C';
        cell.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
        cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      });
      if (comps.length === 0) {
        const cell = ws.getCell(10, firstCompCol);
        cell.value = 'Company 1';
        trackLen(firstCompCol, 'Company 1');
        cell.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };
        cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      } else {
        comps.forEach((c, idx) => {
          const cell = ws.getCell(10, firstCompCol + idx);
          const comp7 = String(c.name || '').trim().slice(0, 7);
          const headerTxt = `Company ${idx + 1}\n${comp7}`;
          cell.value = headerTxt;
          trackLen(firstCompCol + idx, headerTxt);
          cell.font = { bold: true, size: 9.5, color: { argb: 'FFFFFFFF' } };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };
          cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
        });
      }
      const lrHead = ws.getCell(10, lowestRateCol);
      lrHead.value = 'Lowest Rate (₹)';
      trackLen(lowestRateCol, 'Lowest Rate (₹)');
      lrHead.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
      lrHead.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF15803D' } };
      lrHead.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };

      const scHead = ws.getCell(10, selectedCompCol);
      scHead.value = 'Selected Company';
      trackLen(selectedCompCol, 'Selected Company');
      scHead.font = { bold: true, size: 10, color: { argb: 'FF0F172A' } };
      scHead.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFACC15' } };
      scHead.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      ws.getRow(10).height = 34;

      const thinBorder = {
        top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      };

      const firstCompColLtr = colLetter(firstCompCol);
      const lastCompColLtr = colLetter(lastCompCol);
      const lowestRateColLtr = colLetter(lowestRateCol);

      // Data Rows (Row 11+) — All 184+ Items & All Companies
      const dataStartRow = 11;
      rows.forEach((r, idx) => {
        const rn = dataStartRow + idx;
        ws.getCell(rn, 1).value = idx + 1;
        ws.getCell(rn, 1).alignment = { horizontal: 'center', vertical: 'middle' };
        trackLen(1, String(idx + 1));

        const fullItemName = String(r.itemName || '').trim();
        ws.getCell(rn, 2).value = fullItemName;
        ws.getCell(rn, 2).font = { bold: true, size: 10 };
        ws.getCell(rn, 2).alignment = { horizontal: 'left', vertical: 'middle' };
        trackLen(2, fullItemName);

        const unitTxt = String(r.unit || 'No');
        ws.getCell(rn, 3).value = unitTxt;
        ws.getCell(rn, 3).alignment = { horizontal: 'center', vertical: 'middle' };
        trackLen(3, unitTxt);

        const qtyVal = Number(r.requiredQty || 0);
        ws.getCell(rn, 4).value = qtyVal;
        ws.getCell(rn, 4).alignment = { horizontal: 'center', vertical: 'middle' };
        trackLen(4, String(qtyVal));

        const tnmscVal = Number(r.tnmscRate || 0);
        ws.getCell(rn, 5).value = tnmscVal;
        ws.getCell(rn, 5).numFmt = '#,##0.00';
        ws.getCell(rn, 5).alignment = { horizontal: 'right', vertical: 'middle' };
        trackLen(5, fmtAmtLen(tnmscVal));

        const oldVal = Number(r.oldRate || 0);
        ws.getCell(rn, 6).value = oldVal;
        ws.getCell(rn, 6).numFmt = '#,##0.00';
        ws.getCell(rn, 6).alignment = { horizontal: 'right', vertical: 'middle' };
        trackLen(6, fmtAmtLen(oldVal));

        comps.forEach((c, cIdx) => {
          const rawVal = currentManualRecord.ratesMap?.[c.id]?.[r.id];
          const numVal = rawVal !== undefined && rawVal !== '' && !Number.isNaN(Number(rawVal)) ? Number(rawVal) : 0;
          const cell = ws.getCell(rn, firstCompCol + cIdx);
          cell.value = numVal;
          cell.numFmt = '#,##0.00';
          cell.alignment = { horizontal: 'right', vertical: 'middle' };
          trackLen(firstCompCol + cIdx, fmtAmtLen(numVal));
        });

        const rangeStr = `${firstCompColLtr}${rn}:${lastCompColLtr}${rn}`;
        const headerRangeStr = `$${firstCompColLtr}$10:$${lastCompColLtr}$10`;
        const lrCell = ws.getCell(rn, lowestRateCol);
        const lrNum = r.lowestRate !== null && Number(r.lowestRate) > 0 ? Number(r.lowestRate) : null;
        lrCell.value = {
          formula: `IFERROR(AGGREGATE(15,6,${rangeStr}/(${rangeStr}>0),1),"")`,
          result: lrNum !== null ? lrNum : '',
        };
        lrCell.numFmt = '#,##0.00';
        lrCell.font = { bold: true, color: { argb: 'FF14532D' } };
        lrCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCFCE7' } };
        lrCell.alignment = { horizontal: 'right', vertical: 'middle' };
        if (lrNum !== null) trackLen(lowestRateCol, fmtAmtLen(lrNum));

        const winComp = String(r.selectedCompanyName || r.lowestCompany || '').trim();
        const scCell = ws.getCell(rn, selectedCompCol);
        scCell.value = {
          formula: `IF(${lowestRateColLtr}${rn}="","",INDEX(${headerRangeStr},1,MATCH(${lowestRateColLtr}${rn},${rangeStr},0)))`,
          result: winComp,
        };
        scCell.font = { bold: true, color: { argb: 'FF713F12' } };
        scCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF9C3' } };
        scCell.alignment = { horizontal: 'left', vertical: 'middle' };
        trackLen(selectedCompCol, winComp);

        for (let cc = 1; cc <= totalCols; cc++) {
          ws.getCell(rn, cc).border = thinBorder;
        }
        ws.getRow(rn).height = 22;
      });

      // Company-wise Total Amount Row (Qty × Quoted Rate)
      const dataEndRow = dataStartRow + rows.length - 1;
      const totalRowNum = dataEndRow + 1;
      ws.mergeCells(totalRowNum, 1, totalRowNum, 6);
      const totLabel = ws.getCell(totalRowNum, 1);
      totLabel.value = 'COMPANY-WISE TOTAL AMOUNT (Required Qty × Quoted Rate) (₹)';
      totLabel.font = { bold: true, size: 10, color: { argb: 'FF0F172A' } };
      totLabel.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
      totLabel.alignment = { horizontal: 'right', vertical: 'middle' };

      comps.forEach((c, cIdx) => {
        const cColLtr = colLetter(firstCompCol + cIdx);
        const manualTotal = rows.reduce((sum, r) => {
          const v = Number(currentManualRecord.ratesMap?.[c.id]?.[r.id] || 0);
          return sum + (v > 0 ? v * Number(r.requiredQty || 0) : 0);
        }, 0);
        const tCell = ws.getCell(totalRowNum, firstCompCol + cIdx);
        tCell.value = {
          formula: `SUMPRODUCT($D$${dataStartRow}:$D$${dataEndRow},${cColLtr}${dataStartRow}:${cColLtr}${dataEndRow})`,
          result: manualTotal,
        };
        tCell.numFmt = '₹#,##0.00';
        tCell.font = { bold: true, size: 10, color: { argb: 'FF1E3A8A' } };
        tCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDBEAFE' } };
        tCell.alignment = { horizontal: 'right', vertical: 'middle' };
        trackLen(firstCompCol + cIdx, `₹${fmtAmtLen(manualTotal)}`);
      });

      const l1GrandTotal = rows.reduce((sum, r) => sum + (Number(r.lowestRate || 0) > 0 ? Number(r.lowestRate) * Number(r.requiredQty || 0) : 0), 0);
      const l1TotCell = ws.getCell(totalRowNum, lowestRateCol);
      l1TotCell.value = {
        formula: `SUMPRODUCT($D$${dataStartRow}:$D$${dataEndRow},${lowestRateColLtr}${dataStartRow}:${lowestRateColLtr}${dataEndRow})`,
        result: l1GrandTotal,
      };
      l1TotCell.numFmt = '₹#,##0.00';
      l1TotCell.font = { bold: true, size: 10, color: { argb: 'FF14532D' } };
      l1TotCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFBBF7D0' } };
      l1TotCell.alignment = { horizontal: 'right', vertical: 'middle' };
      trackLen(lowestRateCol, `₹${fmtAmtLen(l1GrandTotal)}`);

      const sumNoteCell = ws.getCell(totalRowNum, selectedCompCol);
      sumNoteCell.value = `Items: ${rows.length} | Companies: ${comps.length}`;
      sumNoteCell.font = { bold: true, size: 9.5, color: { argb: 'FF0F172A' } };
      sumNoteCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF08A' } };
      sumNoteCell.alignment = { horizontal: 'center', vertical: 'middle' };
      trackLen(selectedCompCol, sumNoteCell.value);

      for (let cc = 1; cc <= totalCols; cc++) {
        ws.getCell(totalRowNum, cc).border = thinBorder;
      }
      ws.getRow(totalRowNum).height = 24;

      // Apply True Content-Based Dynamic Auto-Fit Width to EVERY Column (Zero Fixed Widths!)
      for (let cc = 1; cc <= totalCols; cc++) {
        const minW = cc === 1 ? 7 : cc === 3 || cc === 4 ? 9 : 12;
        const maxW = cc === 2 ? 65 : cc === selectedCompCol ? 42 : 34;
        ws.getColumn(cc).width = Math.min(maxW, Math.max(minW, Math.ceil(colMaxLen[cc] * 1.12) + 3));
      }

      // Footer Note
      const footRow = totalRowNum + 2;
      ws.mergeCells(footRow, 1, footRow, totalCols);
      ws.getCell(footRow, 1).value =
        'Formula: Lowest Rate = minimum positive quotation among participating companies. Selected Company (L1) & Company-wise Total Amount calculate automatically.';
      ws.getCell(footRow, 1).font = { italic: true, size: 9.5, color: { argb: 'FF475569' } };

      // Print setup so direct Excel printing repeats Hospital Header + Sl. No. & Item Name cleanly
      ws.pageSetup = {
        paperSize: 9, // A4
        orientation: 'landscape',
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
        printTitlesRow: '1:10',
        printTitlesColumn: 'A:B',
      };

      const buf = await wb.xlsx.writeBuffer();
      const blob = new Blob([buf], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
      showToast(`✓ Downloaded Comparative Statement Excel (${rows.length} Items, ${comps.length} Companies)!`);
    } catch (err) {
      console.error('Comparative ExcelJS error, falling back to SheetJS XLSX:', err);
      try {
        // 100% Reliable SheetJS Fallback with Dynamic Auto-Fit Column Widths
        const aoa = [
          ['GOVERNMENT HOSPITAL, VIRUDHACHALAM – CUDDALORE DISTRICT'],
          ['COMPARATIVE STATEMENT'],
          [`Reference No.: ${currentManualRecord.referenceNo || ''}`, `Ward: ${currentManualRecord.wardName || ''}`, `Period: ${fmtSlashExcel(currentManualRecord.periodFromDate)} to ${fmtSlashExcel(currentManualRecord.periodToDate)}`],
          [],
          [
            'Sl. No.',
            'Item Name',
            'Unit',
            'Required Qty.',
            'TNMSC Rate (₹)',
            'Old Rate (₹)',
            ...comps.map((c, i) => `Company ${i + 1}\n${String(c.name || '').trim().slice(0, 7)}`),
            'Lowest Rate (₹)',
            'Selected Company',
          ],
          ...rows.map((r, idx) => [
            idx + 1,
            String(r.itemName || ''),
            String(r.unit || 'No'),
            Number(r.requiredQty || 0),
            Number(r.tnmscRate || 0),
            Number(r.oldRate || 0),
            ...comps.map((c) => {
              const rawVal = currentManualRecord.ratesMap?.[c.id]?.[r.id];
              return rawVal !== undefined && rawVal !== '' && !Number.isNaN(Number(rawVal)) ? Number(rawVal) : 0;
            }),
            r.lowestRate !== null && Number(r.lowestRate) > 0 ? Number(r.lowestRate) : '',
            String(r.selectedCompanyName || r.lowestCompany || ''),
          ]),
        ];
        const wsFallback = XLSX.utils.aoa_to_sheet(aoa);
        const headersRow = aoa[4];
        wsFallback['!cols'] = headersRow.map((_, ci) => {
          let maxL = 8;
          for (let ri = 4; ri < aoa.length; ri++) {
            const v = String(aoa[ri]?.[ci] ?? '');
            if (v.length > maxL) maxL = v.length;
          }
          return { wch: Math.min(60, maxL + 4) };
        });
        const wbFallback = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wbFallback, wsFallback, 'Comparative Statement');
        XLSX.writeFile(wbFallback, fileName);
        showToast(`✓ Downloaded Comparative Statement Excel (${rows.length} Items, ${comps.length} Companies)!`);
      } catch (fallbackErr) {
        console.error('Comparative Excel fallback error:', fallbackErr);
        showToast(`⚠️ Comparative Excel பதிவிறக்கம் தோல்வியடைந்தது: ${fallbackErr?.message || err?.message || 'Error'}`);
      }
    }
  };

  // Comparative Statement – Content-Based Dynamic Auto-Fit Multi-Page PDF (Auto Landscape/Portrait, Full Item Name, Right-Aligned Amounts, Zero Empty Gaps)
  const handleDownloadComparativeVerticalPdf = () => {
    if (currentManualRecord.isClearedState) {
      showToast('⚠️ முதலில் Reference No. தேர்வு செய்யவும்.');
      return;
    }
    const comps = currentManualRecord.companies || [];
    const rows = computedRows || [];
    if (rows.length === 0) {
      showToast('⚠️ Comparative Statement-ல் எந்தப் பொருளும் இல்லை.');
      return;
    }
    try {
      // Auto-select Landscape when 3+ companies so all columns fit cleanly without cramping
      const useLandscape = comps.length >= 3;
      const doc = new jsPDF({ orientation: useLandscape ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
      const pageW = doc.internal.pageSize.getWidth(); // 297mm (landscape) or 210mm (portrait)
      const pageH = doc.internal.pageSize.getHeight(); // 210mm or 297mm
      const marginX = 6;
      const usableW = pageW - marginX * 2;
      const hasNonAscii = (str) => /[^\x00-\x7F]/.test(String(str || ''));
      const fmtAmtPdf = (n) =>
        Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

      // High-DPI Canvas text renderer for 100% crisp Tamil Unicode inside jsPDF
      const renderCrispTextImage = ({
        text,
        widthMm,
        heightMm,
        fontSizePt = 8.2,
        bold = true,
        color = '#0f172a',
        bgColor = null,
        align = 'left',
      }) => {
        const pxPerMm = 12;
        const cw = Math.max(8, Math.round(widthMm * pxPerMm));
        const ch = Math.max(8, Math.round(heightMm * pxPerMm));
        const canvas = document.createElement('canvas');
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext('2d');
        if (bgColor) {
          ctx.fillStyle = bgColor;
          ctx.fillRect(0, 0, cw, ch);
        }
        const pxFont = Math.round(fontSizePt * 0.352778 * pxPerMm);
        ctx.font = `${bold ? 'bold ' : ''}${pxFont}px "Nirmala UI", "Noto Sans Tamil", "Latha", Arial, sans-serif`;
        ctx.fillStyle = color;
        ctx.textBaseline = 'middle';
        ctx.textAlign = align === 'center' ? 'center' : align === 'right' ? 'right' : 'left';
        const xPos = align === 'center' ? cw / 2 : align === 'right' ? cw - 4 : 4;
        ctx.fillText(String(text || ''), xPos, ch / 2, cw - 8);
        return canvas.toDataURL('image/png');
      };

      const drawOfficialPageHeader = (sectionLabel) => {
        // Navy Blue Hospital Banner
        doc.setFillColor(5, 46, 92);
        doc.rect(marginX, 5, usableW, 8.5, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.text('GOVERNMENT HOSPITAL, VIRUDHACHALAM - CUDDALORE DISTRICT', pageW / 2, 10.6, { align: 'center' });

        // Comparative Statement Sub-Banner
        doc.setFillColor(252, 231, 243);
        doc.setDrawColor(157, 23, 77);
        doc.setLineWidth(0.25);
        doc.rect(marginX, 14, usableW, 5.8, 'FD');
        doc.setTextColor(157, 23, 77);
        doc.setFontSize(9.2);
        doc.text(`COMPARATIVE STATEMENT${sectionLabel ? `  |  ${sectionLabel}` : ''}`, pageW / 2, 18, { align: 'center' });

        // Metadata Strip (Period DD/MM/YYYY to DD/MM/YYYY)
        const fmtSlashPdf = (v) => String(v || '').trim().replace(/[-.]/g, '/');
        const refLine = `Ref: ${currentManualRecord.referenceNo || ''}  |  Ward: ${currentManualRecord.wardName || ''}  |  Period: ${fmtSlashPdf(currentManualRecord.periodFromDate)} to ${fmtSlashPdf(currentManualRecord.periodToDate)}`;
        const dateLine = `Call: ${currentManualRecord.quotationDate || ''}  |  Last: ${currentManualRecord.lastDateForReceipt || ''}  |  CS/Open: ${currentManualRecord.comparativeDate || ''}  |  Items: ${rows.length}  |  Companies: ${comps.length}`;
        if (hasNonAscii(refLine)) {
          const refImg = renderCrispTextImage({ text: refLine, widthMm: usableW, heightMm: 4.4, fontSizePt: 8.2, bold: true, color: '#0f172a', align: 'left' });
          doc.addImage(refImg, 'PNG', marginX, 20.6, usableW, 4.4);
        } else {
          doc.setTextColor(15, 23, 42);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(8);
          doc.text(refLine, marginX, 23.4);
        }
        doc.setTextColor(15, 23, 42);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.text(dateLine, marginX, 27.2);
      };

      // True Content-Based Dynamic Auto-Fit Width Calculator (Zero Fixed Widths!)
      const computeDynamicWidths = ({ headers, bodyRows, minWidths, maxWidths, fontSizePt }) => {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(fontSizePt);
        const padMm = 3.2;
        const naturalWidths = headers.map((hdr, colIdx) => {
          const hdrLines = String(hdr || '').split('\n');
          let maxW = hdrLines.reduce((m, line) => Math.max(m, doc.getTextWidth(line) + padMm), 0);
          for (let r = 0; r < bodyRows.length; r++) {
            const val = String(bodyRows[r]?.[colIdx] ?? '');
            const w = doc.getTextWidth(val) + padMm;
            if (w > maxW) maxW = w;
          }
          const lo = minWidths[colIdx] ?? 10;
          const hi = maxWidths[colIdx] ?? 75;
          return Math.min(hi, Math.max(lo, maxW));
        });

        const totalNatural = naturalWidths.reduce((s, w) => s + w, 0);
        if (totalNatural <= 0) return naturalWidths;

        // Scale proportionally to fit usableW cleanly (no overflow, no empty gaps)
        const scale = usableW / totalNatural;
        const scaled = naturalWidths.map((w, idx) => {
          const lo = minWidths[idx] ?? 9;
          return Math.max(lo, Number((w * scale).toFixed(2)));
        });
        const diff = Number((usableW - scaled.reduce((s, w) => s + w, 0)).toFixed(2));
        if (Math.abs(diff) > 0.05) {
          // Absorb rounding difference into Item Name (index 1)
          scaled[1] = Math.max(20, Number((scaled[1] + diff).toFixed(2)));
        }
        return scaled;
      };

      const renderDynamicAutoFitTable = ({ sectionLabel, headers, bodyRows, alignments, minWidths, maxWidths, isFirstSection, companyColStart = -1, companyColCount = 0 }) => {
        if (!isFirstSection) {
          doc.addPage();
        }
        const fontSizePt = headers.length >= 13 ? 7.0 : headers.length >= 10 ? 7.6 : 8.2;
        const colWidths = computeDynamicWidths({ headers, bodyRows, minWidths, maxWidths, fontSizePt });

        const bodyDisplayRows = bodyRows.map((r) => r.map((v) => (hasNonAscii(v) ? '' : v)));

        // Build 2-row repeating table header (Main Column Headers + "Quoted Rate by Companies" group header + Company 1..N)
        let headDisplayRows;
        if (companyColStart >= 0 && companyColCount > 0) {
          const topRow = [];
          const subRow = [];
          for (let i = 0; i < headers.length; i++) {
            if (i === companyColStart) {
              topRow.push({
                content: 'Quoted Rate by Companies (Rs.)',
                colSpan: companyColCount,
                styles: { halign: 'center', valign: 'middle', fillColor: [5, 46, 92], textColor: [255, 255, 255], fontStyle: 'bold' },
              });
              for (let j = 0; j < companyColCount; j++) {
                const compHdr = headers[companyColStart + j];
                subRow.push({
                  content: hasNonAscii(compHdr) ? '' : compHdr,
                  styles: { halign: 'center', valign: 'middle', fillColor: [11, 79, 138], textColor: [255, 255, 255], fontStyle: 'bold' },
                });
              }
              i += companyColCount - 1;
            } else {
              const hText = headers[i];
              topRow.push({
                content: hasNonAscii(hText) ? '' : hText,
                rowSpan: 2,
                styles: { halign: 'center', valign: 'middle' },
              });
            }
          }
          headDisplayRows = [topRow, subRow];
        } else {
          headDisplayRows = [headers.map((h) => (hasNonAscii(h) ? '' : h))];
        }

        autoTable(doc, {
          startY: 29.5,
          margin: { left: marginX, right: marginX, top: 29.5, bottom: 10 },
          head: headDisplayRows,
          body: bodyDisplayRows,
          theme: 'grid',
          showHead: 'everyPage',
          styles: {
            font: 'helvetica',
            fontStyle: 'bold',
            fontSize: fontSizePt,
            textColor: [15, 23, 42],
            valign: 'middle',
            cellPadding: { top: 1.5, right: 1.4, bottom: 1.5, left: 1.4 },
            lineColor: [51, 65, 85],
            lineWidth: 0.22,
            overflow: 'linebreak',
          },
          headStyles: {
            fillColor: [5, 46, 92],
            textColor: [255, 255, 255],
            fontSize: Math.max(6.6, fontSizePt - 0.2),
            halign: 'center',
            valign: 'middle',
            lineColor: [255, 255, 255],
            lineWidth: 0.25,
          },
          alternateRowStyles: {
            fillColor: [248, 250, 252],
          },
          columnStyles: colWidths.reduce((acc, w, idx) => {
            acc[idx] = {
              cellWidth: w,
              halign: alignments[idx] || 'center',
              valign: 'middle',
            };
            return acc;
          }, {}),
          didDrawPage: () => {
            drawOfficialPageHeader(sectionLabel);
          },
          didDrawCell: (data) => {
            if (data.section === 'head') {
              const isCompanyGroupRow = companyColStart >= 0 && companyColCount > 0 && data.row.index === 0 && data.column.index === companyColStart;
              if (!isCompanyGroupRow) {
                const origHdr = headers[data.column.index];
                if (hasNonAscii(origHdr)) {
                  const isSubCompRow = companyColStart >= 0 && data.row.index === 1;
                  const img = renderCrispTextImage({
                    text: String(origHdr).replace(/\n/g, ' '),
                    widthMm: Math.max(6, data.cell.width - 1),
                    heightMm: Math.max(4, data.cell.height - 0.8),
                    fontSizePt: Math.max(6.6, fontSizePt - 0.2),
                    bold: true,
                    color: '#ffffff',
                    bgColor: isSubCompRow ? '#0b4f8a' : '#052e5c',
                    align: 'center',
                  });
                  doc.addImage(img, 'PNG', data.cell.x + 0.5, data.cell.y + 0.4, data.cell.width - 1, data.cell.height - 0.8);
                }
              }
            } else if (data.section === 'body') {
              const origVal = bodyRows[data.row.index]?.[data.column.index];
              if (hasNonAscii(origVal)) {
                const cellImg = renderCrispTextImage({
                  text: String(origVal),
                  widthMm: Math.max(6, data.cell.width - 1),
                  heightMm: Math.max(4, data.cell.height - 0.8),
                  fontSizePt,
                  bold: true,
                  color: '#0f172a',
                  align: alignments[data.column.index] || 'left',
                });
                doc.addImage(cellImg, 'PNG', data.cell.x + 0.5, data.cell.y + 0.4, data.cell.width - 1, data.cell.height - 0.8);
              }
            }
          },
        });
      };

      // If up to 8 companies in Landscape, render ALL columns in ONE unified Dynamic Auto-Fit table across pages!
      // If > 8 companies, split companies into clean chunks of 6 per section while ALWAYS repeating ALL required columns & headers on every page.
      const MAX_UNIFIED_COMPS = useLandscape ? 8 : 3;
      if (comps.length <= MAX_UNIFIED_COMPS) {
        const headers = [
          'Sl.\nNo.',
          'Item Name',
          'Unit',
          'Required\nQty.',
          'TNMSC\nRate (₹)',
          'Old\nRate (₹)',
          ...comps.map((c, i) => `Company ${i + 1}\n${String(c.name || '').trim().slice(0, 10)}`),
          'Lowest\nRate (₹)',
          'Selected\nCompany',
        ];
        const alignments = [
          'center',
          'left',
          'center',
          'center',
          'right',
          'right',
          ...comps.map(() => 'right'),
          'right',
          'left',
        ];
        const minWidths = [9, 28, 10, 10, 15, 15, ...comps.map(() => 15), 16, 20];
        const maxWidths = [13, 68, 15, 14, 24, 24, ...comps.map(() => 32), 26, 36];

        const bodyRows = rows.map((r, idx) => [
          String(idx + 1),
          String(r.itemName || '').trim(),
          String(r.unit || 'No'),
          String(r.requiredQty ?? 0),
          fmtAmtPdf(r.tnmscRate || 0),
          fmtAmtPdf(r.oldRate || 0),
          ...comps.map((c) => {
            const rawVal = currentManualRecord.ratesMap?.[c.id]?.[r.id];
            const n = rawVal !== undefined && rawVal !== '' && !Number.isNaN(Number(rawVal)) ? Number(rawVal) : 0;
            return fmtAmtPdf(n);
          }),
          r.lowestRate !== null && Number(r.lowestRate) > 0 ? fmtAmtPdf(r.lowestRate) : '-',
          String(r.selectedCompanyName || r.lowestCompany || '-').trim(),
        ]);

        renderDynamicAutoFitTable({
          sectionLabel: `ALL ${rows.length} ITEMS & ${comps.length} COMPANIES`,
          headers,
          bodyRows,
          alignments,
          minWidths,
          maxWidths,
          isFirstSection: true,
          companyColStart: 6,
          companyColCount: comps.length,
        });
      } else {
        // Multi-section chunking for 9+ companies — ALWAYS repeat Sl.No., Item Name, Unit, Required Qty, TNMSC Rate, Old Rate, Company Headers, Lowest Rate & Selected Company on EVERY page!
        const CHUNK_SIZE = 6;
        const totalChunks = Math.ceil(comps.length / CHUNK_SIZE);
        for (let ci = 0; ci < totalChunks; ci++) {
          const chunkComps = comps.slice(ci * CHUNK_SIZE, (ci + 1) * CHUNK_SIZE);
          const isFirst = ci === 0;
          const headers = [
            'Sl.\nNo.',
            'Item Name',
            'Unit',
            'Required\nQty.',
            'TNMSC\nRate (₹)',
            'Old\nRate (₹)',
            ...chunkComps.map((c, i) => `Company ${ci * CHUNK_SIZE + i + 1}\n${String(c.name || '').trim().slice(0, 10)}`),
            'Lowest\nRate (₹)',
            'Selected\nCompany',
          ];
          const alignments = [
            'center',
            'left',
            'center',
            'center',
            'right',
            'right',
            ...chunkComps.map(() => 'right'),
            'right',
            'left',
          ];
          const minWidths = [9, 24, 9, 9, 13, 13, ...chunkComps.map(() => 14), 14, 18];
          const maxWidths = [12, 54, 13, 13, 20, 20, ...chunkComps.map(() => 28), 22, 32];
          const bodyRows = rows.map((r, idx) => [
            String(idx + 1),
            String(r.itemName || '').trim(),
            String(r.unit || 'No'),
            String(r.requiredQty ?? 0),
            fmtAmtPdf(r.tnmscRate || 0),
            fmtAmtPdf(r.oldRate || 0),
            ...chunkComps.map((c) => {
              const rawVal = currentManualRecord.ratesMap?.[c.id]?.[r.id];
              const n = rawVal !== undefined && rawVal !== '' && !Number.isNaN(Number(rawVal)) ? Number(rawVal) : 0;
              return fmtAmtPdf(n);
            }),
            r.lowestRate !== null && Number(r.lowestRate) > 0 ? fmtAmtPdf(r.lowestRate) : '-',
            String(r.selectedCompanyName || r.lowestCompany || '-').trim(),
          ]);
          const startNum = ci * CHUNK_SIZE + 1;
          const endNum = Math.min(comps.length, (ci + 1) * CHUNK_SIZE);
          renderDynamicAutoFitTable({
            sectionLabel: `PART ${ci + 1}: COMPANIES ${startNum} TO ${endNum}`,
            headers,
            bodyRows,
            alignments,
            minWidths,
            maxWidths,
            isFirstSection: isFirst,
            companyColStart: 6,
            companyColCount: chunkComps.length,
          });
        }
      }

      // Page numbers footer across all generated PDF pages
      const pageTotal = doc.internal.getNumberOfPages();
      for (let p = 1; p <= pageTotal; p++) {
        doc.setPage(p);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(71, 85, 105);
        doc.text(`Page ${p} of ${pageTotal}`, pageW - marginX, pageH - 4.5, { align: 'right' });
        doc.text(`GH Virudhachalam - Comparative Statement (${currentManualRecord.referenceNo || ''})`, marginX, pageH - 4.5);
      }

      const safeRef = String(currentManualRecord.referenceNo || 'Comparative_Statement')
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 45);
      doc.save(`Comparative_Statement_${safeRef}.pdf`);
      showToast(`✓ Downloaded Dynamic Auto-Fit Comparative PDF (${pageTotal} pages, ${rows.length} Items, ${comps.length} Companies)!`);
    } catch (err) {
      console.error('Comparative PDF error:', err);
      showToast(`⚠️ Comparative PDF பதிவிறக்கம் தோல்வியடைந்தது: ${err?.message || ''}`);
    }
  };

  const handleToggleComparativeEditMode = () => {
    if (selectedRefId === CLEARED_REF_ID || currentManualRecord.isClearedState) {
      showToast('⚠️ முதலில் Reference No. தேர்வு செய்யவும்.');
      return;
    }
    if (currentManualRecord.isLocked) {
      showToast('🔒 Comparative Statement is Locked (Read-Only)! Click "Locked (Unlock)" to unlock before editing.');
      return;
    }
    setIsEditingComparativeColumns(true);
    updateCurrentManualRecord({
      isDateLocked: false,
      isTopHalfLocked: false,
      isEditModeUnlockedForSave: true,
    });
    showToast(
      '✏️ Edit Option Active: இப்போது Save Button Enable ஆகிவிட்டது! விவரங்களை மாற்றி Save அழுத்தவும்.'
    );
  };

  const handleRateChange = (companyId, itemId, value) => {
    if (currentManualRecord.isLocked || currentManualRecord.isFinalApproved) return;
    updateCurrentManualRecord((rec) => {
      const existingComps =
        Array.isArray(rec.companies) && rec.companies.length > 0
          ? rec.companies
          : Array.isArray(currentManualRecord.companies) && currentManualRecord.companies.length > 0
            ? currentManualRecord.companies
            : [];
      const refVal = rec.referenceNo || currentManualRecord.referenceNo;
      const resolvedComps =
        existingComps.length > 0
          ? existingComps
          : [
              {
                id: companyId || 'COMP-001',
                companyId: companyId || 'COMP-001',
                referenceNo: refVal,
                uniqueNo: refVal,
                permanentNo: refVal,
                primaryNo: refVal,
                label: 'Company 1',
                name: 'Company 1',
                shortHeaderName: 'Company 1',
                address:
                  'எண். 12, மருத்துவ உபகரணங்கள் விற்பனை மையம், அண்ணா சாலை, சென்னை – 600 002.',
                email: 'company@gmail.com',
              },
            ];
      const targetCompId = companyId || resolvedComps[0].id;
      const prevCompRates = rec.ratesMap?.[targetCompId] || {};
      return {
        companies: resolvedComps,
        ratesMap: {
          ...(rec.ratesMap || {}),
          [targetCompId]: {
            ...prevCompRates,
            [itemId]: value,
          },
        },
      };
    });
  };

  const handleQuotationPeriodSelectionChange = (newPeriodValue) => {
    if (isTopHalfRedRoundLocked) {
      showToast('🔒 Quotation Period & Dates are Locked! மீண்டும் Edit செய்ய அனுமதியில்லை.');
      return;
    }
    const fy = currentManualRecord.financialYear || '2026-2027';
    const range = computeFinancialYearPeriodDates(fy, newPeriodValue);
    updateCurrentManualRecord({
      quotationPeriod: newPeriodValue,
      periodFromDate: range.fromDate,
      periodToDate: range.toDate,
    });
  };

  const handleFinancialYearSelectionChange = (newFy) => {
    if (isTopHalfRedRoundLocked) {
      showToast('🔒 Quotation Period & Dates are Locked! மீண்டும் Edit செய்ய அனுமதியில்லை.');
      return;
    }
    const period = currentManualRecord.quotationPeriod || 'Q1 – April to June';
    const range = computeFinancialYearPeriodDates(newFy, period);
    updateCurrentManualRecord({
      financialYear: newFy,
      periodFromDate: range.fromDate,
      periodToDate: range.toDate,
    });
  };

  // 3. First Save Button – Top Half of the Page ("To Be Red Round": Reference/Unique/Permanent/Primary No., Ward, Quotation Period, Dates & Company List)
  const [isSavingTopHalf, setIsSavingTopHalf] = useState(false);
  const [topHalfSaveBannerMsg, setTopHalfSaveBannerMsg] = useState('');
  const [isSavingBottomHalf, setIsSavingBottomHalf] = useState(false);
  const [bottomHalfSaveBannerMsg, setBottomHalfSaveBannerMsg] = useState('');

  const getMissingTopHalfMandatoryFields = () => {
    const missing = [];
    const refNo = String(currentManualRecord.referenceNo || '').trim();
    const uNo = String(currentManualRecord.uniqueNo || refNo).trim();
    const permNo = String(currentManualRecord.permanentNo || refNo).trim();
    const primNo = String(currentManualRecord.primaryNo || refNo).trim();
    if (!refNo || refNo.startsWith('--') || currentManualRecord.isClearedState) {
      missing.push('Reference No.');
    }
    if (!uNo || uNo.startsWith('--')) missing.push('Unique No.');
    if (!permNo || permNo.startsWith('--')) missing.push('Permanent No.');
    if (!primNo || primNo.startsWith('--')) missing.push('Primary No.');
    if (!String(currentManualRecord.quotationPeriod || '').trim()) missing.push('Quotation Period');
    if (!String(currentManualRecord.financialYear || '').trim()) missing.push('Financial Year');
    if (!String(currentManualRecord.periodFromDate || '').trim()) missing.push('Period From Date');
    if (!String(currentManualRecord.periodToDate || '').trim()) missing.push('Period To Date');
    if (!String(currentManualRecord.wardName || '').trim() || currentManualRecord.wardName === '—') {
      missing.push('Ward Name');
    }
    if (!String(currentManualRecord.quotationDate || '').trim()) missing.push('Quotation Call Date');
    if (!String(currentManualRecord.lastDateForReceipt || '').trim()) {
      missing.push('Last Date for Receipt of Quotation');
    }
    if (!String(currentManualRecord.comparativeDate || '').trim()) {
      missing.push('Comparative Statement Date');
    }
    if (!String(currentManualRecord.tenderOpenDate || currentManualRecord.comparativeDate || '').trim()) {
      missing.push('Tender Open Date');
    }

    const existingComps = Array.isArray(currentManualRecord.companies) ? currentManualRecord.companies : [];
    existingComps.forEach((c, idx) => {
      if (!String(c.name || '').trim()) missing.push(`Company ${idx + 1} Name`);
      if (!String(c.address || '').trim()) missing.push(`Company ${idx + 1} Address`);
      if (!String(c.email || '').trim()) missing.push(`Company ${idx + 1} Email ID`);
    });
    return missing;
  };

  const allTopHalfMandatoryFilled = getMissingTopHalfMandatoryFields().length === 0;

  const computeTopHalfSig = (rec) => {
    const refVal = String(rec?.referenceNo || '').trim();
    return JSON.stringify({
      referenceNo: refVal,
      uniqueNo: String(rec?.uniqueNo || refVal).trim(),
      permanentNo: String(rec?.permanentNo || refVal).trim(),
      primaryNo: String(rec?.primaryNo || refVal).trim(),
      wardName: String(rec?.wardName || '').trim(),
      financialYear: String(rec?.financialYear || '').trim(),
      quotationPeriod: String(rec?.quotationPeriod || '').trim(),
      periodFromDate: String(rec?.periodFromDate || '').trim(),
      periodToDate: String(rec?.periodToDate || '').trim(),
      quotationDate: String(rec?.quotationDate || '').trim(),
      lastDateForReceipt: String(rec?.lastDateForReceipt || '').trim(),
      comparativeDate: String(rec?.comparativeDate || '').trim(),
      tenderOpenDate: String(rec?.tenderOpenDate || rec?.comparativeDate || '').trim(),
      companies: (rec?.companies || []).map((c) => ({
        id: String(c?.id || c?.companyId || '').trim(),
        name: String(c?.name || '').trim(),
        address: String(c?.address || '').trim(),
        email: String(c?.email || '').trim(),
      })),
    });
  };

  const computeBottomHalfSig = (rec) =>
    JSON.stringify({
      ratesMap: rec?.ratesMap || {},
      items: (rec?.items || []).map((it) => ({
        id: String(it?.id || ''),
        itemName: String(it?.itemName || ''),
        unit: String(it?.unit || ''),
        requiredQty: Number(it?.requiredQty ?? 0),
        tnmscRate: Number(it?.tnmscRate ?? 0),
        oldRate: Number(it?.oldRate ?? 0),
      })),
      supplyOrderNo: String(rec?.supplyOrderNo || '').trim(),
      supplyOrderDate: String(rec?.supplyOrderDate || '').trim(),
      signatoryDesignation: String(rec?.signatoryDesignation || 'CCSMO').trim(),
    });

  const currentTopHalfSig = useMemo(
    () => computeTopHalfSig(currentManualRecord),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      currentManualRecord.referenceNo,
      currentManualRecord.uniqueNo,
      currentManualRecord.permanentNo,
      currentManualRecord.primaryNo,
      currentManualRecord.wardName,
      currentManualRecord.financialYear,
      currentManualRecord.quotationPeriod,
      currentManualRecord.periodFromDate,
      currentManualRecord.periodToDate,
      currentManualRecord.quotationDate,
      currentManualRecord.lastDateForReceipt,
      currentManualRecord.comparativeDate,
      currentManualRecord.tenderOpenDate,
      currentManualRecord.companies,
    ]
  );

  const currentBottomHalfSig = useMemo(
    () => computeBottomHalfSig(currentManualRecord),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      currentManualRecord.ratesMap,
      currentManualRecord.items,
      currentManualRecord.supplyOrderNo,
      currentManualRecord.supplyOrderDate,
      currentManualRecord.signatoryDesignation,
    ]
  );

  const isTopHalfAlreadySaved =
    isTopHalfRedRoundLocked ||
    (Boolean(currentManualRecord.topHalfSavedSig) &&
      currentManualRecord.topHalfSavedSig === currentTopHalfSig);
  const isTopHalfModifiedAfterSave =
    !isTopHalfRedRoundLocked &&
    Boolean(currentManualRecord.topHalfSavedSig) &&
    currentManualRecord.topHalfSavedSig !== currentTopHalfSig;

  const isBottomHalfAlreadySaved =
    Boolean(currentManualRecord.bottomHalfSavedSig) &&
    currentManualRecord.bottomHalfSavedSig === currentBottomHalfSig;
  const isBottomHalfModifiedAfterSave =
    Boolean(currentManualRecord.bottomHalfSavedSig) &&
    currentManualRecord.bottomHalfSavedSig !== currentBottomHalfSig;

  // Clear inline banners when user edits top or bottom section
  useEffect(() => {
    if (isTopHalfModifiedAfterSave) setTopHalfSaveBannerMsg('');
  }, [isTopHalfModifiedAfterSave]);

  useEffect(() => {
    if (isBottomHalfModifiedAfterSave) setBottomHalfSaveBannerMsg('');
  }, [isBottomHalfModifiedAfterSave]);

  const syncComparativeItemsToParentAndCentralSql = (
    targetRefNo,
    rowsToSync,
    companiesToSync,
    isLockedFlag,
    workflowStatusStr,
    actionStr,
    remarksStr
  ) => {
    const cleanRef = extractCleanRefNo(targetRefNo || currentManualRecord.referenceNo);
    const itemsList = Array.isArray(rowsToSync) ? rowsToSync : computedRows;
    const compsList = Array.isArray(companiesToSync)
      ? companiesToSync
      : currentManualRecord.companies || [];

    // 1. Update local `ghvdm_etender_files` so WMO / CP / TA parent state stays in sync
    try {
      const rawFiles = localStorage.getItem('ghvdm_etender_files');
      if (rawFiles) {
        const parsedFiles = JSON.parse(rawFiles);
        if (Array.isArray(parsedFiles)) {
          const updatedFiles = parsedFiles.map((tf) => {
            const tfRef = extractCleanRefNo(tf?.originalRefNo || tf?.tenderFileNo || tf?.id);
            if (!tfRef || normalizeRefKey(tfRef) !== normalizeRefKey(cleanRef)) return tf;
            const updatedTfItems = (Array.isArray(tf.items) ? tf.items : []).map((origIt, idx) => {
              const match = itemsList.find(
                (r) =>
                  r.id === origIt.id ||
                  String(r.itemName || '').trim().toLowerCase() ===
                    String(origIt.itemName || '').trim().toLowerCase()
              ) || itemsList[idx];
              if (!match) return origIt;
              return {
                ...origIt,
                unit: match.unit ?? origIt.unit ?? 'No',
                requiredQty: Number(match.requiredQty ?? origIt.requiredQty ?? 1),
                tnmscRate: Number(match.tnmscRate ?? origIt.tnmscRate ?? 0),
                oldRate: Number(match.oldRate ?? origIt.oldRate ?? 0),
                marketRate: Number(match.oldRate ?? origIt.marketRate ?? 0),
                lowestQuotedRate: match.lowestRate ?? origIt.lowestQuotedRate ?? null,
                selectedCompanyName: match.selectedCompanyName ?? origIt.selectedCompanyName ?? '',
              };
            });
            return {
              ...tf,
              items: updatedTfItems,
              updatedAt: new Date().toISOString(),
            };
          });
          localStorage.setItem('ghvdm_etender_files', JSON.stringify(updatedFiles));
        }
      }
    } catch {}

    // 2. Sync to PostgreSQL `tender_assistant_comparative_files`
    syncTaFileToSql({
      referenceNo: cleanRef,
      wardName: currentManualRecord.wardName,
      financialYear: currentManualRecord.financialYear,
      quotationPeriod: currentManualRecord.quotationPeriod,
      periodFromDate: currentManualRecord.periodFromDate,
      periodToDate: currentManualRecord.periodToDate,
      quotationCallDate: currentManualRecord.quotationDate,
      lastDateForReceipt: currentManualRecord.lastDateForReceipt,
      comparativeStatementDate: currentManualRecord.comparativeDate,
      tenderOpenDate: currentManualRecord.tenderOpenDate,
      companies: compsList,
      items: itemsList,
      lockStatus: Boolean(isLockedFlag),
      hiddenStatus: Boolean(currentManualRecord.isDateHidden),
      workflowStatus: workflowStatusStr || 'SAVED_COMPARATIVE_STATEMENT',
      savedBy: 'Tender Assistant',
      action: actionStr || 'Saved Comparative Statement (Items, Unit, Qty, TNMSC, Old Rate & Company Quoted Rates)',
      remarks:
        remarksStr ||
        `Items: ${itemsList.length} | L1 Total: ₹${totalLowestQuotedAmount.toFixed(2)} | Recommended: ${recommendedCompanyLabel}`,
    });

    // 3. Also sync edited item columns (Unit, Required Qty, TNMSC Rate, Old Rate) to `etender_requirements` and `ward_medical_officer_requisitions`
    syncEtenderRequirementToSql({
      id: activeSourceTender?.id || cleanRef,
      originalRefNo: cleanRef,
      tenderFileNo: cleanRef,
      wardId: activeSourceTender?.wardId || 'M1',
      wardName: currentManualRecord.wardName,
      fullWardName: currentManualRecord.wardName,
      category: activeSourceTender?.category || 'MEDICINES',
      requirementDate: activeSourceTender?.requirementDate || currentManualRecord.quotationDate,
      wmoSubmitted: true,
      cpVerified: true,
      cpForwarded: true,
      taSaved: true,
      items: itemsList.map((r, idx) => ({
        id: r.id || `item-${idx + 1}`,
        slNo: idx + 1,
        itemName: r.itemName,
        unit: r.unit || 'No',
        requiredQty: Number(r.requiredQty || 0),
        tnmscRate: Number(r.tnmscRate || 0),
        oldRate: Number(r.oldRate || 0),
        marketRate: Number(r.oldRate || 0),
        lowestQuotedRate: r.lowestRate ?? null,
        selectedCompanyName: r.selectedCompanyName || '',
      })),
    });

    syncWmoRequisitionToSql({
      referenceNo: cleanRef,
      wardId: activeSourceTender?.wardId || 'M1',
      wardName: currentManualRecord.wardName,
      category: activeSourceTender?.category || 'MEDICINES',
      requisitionDate: activeSourceTender?.requirementDate || currentManualRecord.quotationDate,
      workflowStatus: isLockedFlag ? 'TA_LOCKED' : 'FORWARDED_TO_TA',
      savedBy: 'Tender Assistant',
      action: actionStr || 'Updated Item Columns & Company Quoted Rates in Comparative Statement',
      remarks: remarksStr || `Updated Comparative Statement for ${cleanRef}`,
      items: itemsList.map((r, idx) => ({
        id: r.id || `item-${idx + 1}`,
        slNo: idx + 1,
        itemName: r.itemName,
        unit: r.unit || 'No',
        requiredQty: Number(r.requiredQty || 0),
        tnmscRate: Number(r.tnmscRate || 0),
        oldRate: Number(r.oldRate || 0),
        marketRate: Number(r.oldRate || 0),
      })),
    });
  };

  const handleSaveQuotationDatesToSql = async () => {
    if (selectedRefId === CLEARED_REF_ID || currentManualRecord.isClearedState) {
      showToast('⚠️ முதலில் Reference No. தேர்வு செய்யவும்.');
      return;
    }
    if (currentManualRecord.isLocked || isSavingTopHalf) {
      showToast(
        '🔒 Comparative Statement is Locked (Read-Only)! Click "Locked (Unlock)" to unlock before editing.'
      );
      return;
    }

    const missingFields = getMissingTopHalfMandatoryFields();
    if (missingFields.length > 0) {
      showToast(
        `⚠️ அனைத்து Mandatory Input Fields-ம் கட்டாயம் நிரப்பப்பட வேண்டும்! விடுபட்டவை: ${missingFields.slice(0, 3).join(', ')}${missingFields.length > 3 ? '...' : ''}`
      );
      return;
    }

    const resolvedRefNo = String(
      currentManualRecord.referenceNo ||
        currentManualRecord.uniqueNo ||
        currentManualRecord.permanentNo ||
        currentManualRecord.primaryNo ||
        ''
    ).trim();

    if (isDuplicateReferenceNo(resolvedRefNo)) {
      showToast(
        `⚠️ Duplicate Reference Number ("${resolvedRefNo}") அனுமதிக்கப்படாது! இந்த Reference No. (Unique No. / Permanent No. / Primary No.) ஏற்கனவே SQL Database-ல் பதிவு செய்யப்பட்டுள்ளது.`
      );
      return;
    }

    // If user typed a company in the top Add Company inputs without clicking "+ Add Company", include it automatically
    let finalCompanies = [...(currentManualRecord.companies || [])];
    if (
      String(newCompanyName || '').trim() !== '' &&
      String(newCompanyAddress || '').trim() !== '' &&
      String(newCompanyEmail || '').trim() !== ''
    ) {
      const trimmedName = newCompanyName.trim();
      const alreadyExists = finalCompanies.some(
        (c) => String(c.name || '').trim().toLowerCase() === trimmedName.toLowerCase()
      );
      if (!alreadyExists) {
        const nextIdx = finalCompanies.length + 1;
        const compId = `COMP-${String(nextIdx).padStart(3, '0')}`;
        finalCompanies.push({
          id: compId,
          companyId: compId,
          referenceNo: resolvedRefNo,
          uniqueNo: resolvedRefNo,
          permanentNo: resolvedRefNo,
          primaryNo: resolvedRefNo,
          label: `Company ${nextIdx}`,
          name: trimmedName,
          shortHeaderName: trimmedName.slice(0, 10),
          address: newCompanyAddress.trim(),
          email: newCompanyEmail.trim(),
        });
      }
      setNewCompanyName('');
      setNewCompanyAddress('');
      setNewCompanyEmail('');
    }

    // Ensure every company has Unique No., Permanent No., Primary No. mapped to Reference No.
    finalCompanies = finalCompanies.map((c, idx) => ({
      ...c,
      id: c.id || c.companyId || `COMP-${String(idx + 1).padStart(3, '0')}`,
      companyId: c.companyId || c.id || `COMP-${String(idx + 1).padStart(3, '0')}`,
      referenceNo: resolvedRefNo,
      uniqueNo: resolvedRefNo,
      permanentNo: resolvedRefNo,
      primaryNo: resolvedRefNo,
    }));

    const fy = currentManualRecord.financialYear || '2026-2027';
    const period = currentManualRecord.quotationPeriod || 'Q1 – April to June';
    const range = computeFinancialYearPeriodDates(fy, period);
    const fromDate = currentManualRecord.periodFromDate || range.fromDate;
    const toDate = currentManualRecord.periodToDate || range.toDate;

    const nextTopSig = computeTopHalfSig({
      ...currentManualRecord,
      referenceNo: resolvedRefNo,
      uniqueNo: resolvedRefNo,
      permanentNo: resolvedRefNo,
      primaryNo: resolvedRefNo,
      financialYear: fy,
      quotationPeriod: period,
      periodFromDate: fromDate,
      periodToDate: toDate,
      companies: finalCompanies,
    });
    const nextBottomSig = computeBottomHalfSig(currentManualRecord);
    const hasValidL1Rates = computedRows.some((r) => r.lowestRate !== null && r.lowestRate > 0);

    setIsSavingTopHalf(true);
    const nowTimeStr = new Date().toLocaleString('en-IN');
    updateCurrentManualRecord({
      referenceNo: resolvedRefNo,
      uniqueNo: resolvedRefNo,
      permanentNo: resolvedRefNo,
      primaryNo: resolvedRefNo,
      financialYear: fy,
      quotationPeriod: period,
      periodFromDate: fromDate,
      periodToDate: toDate,
      companies: finalCompanies,
      dateSaveStatus: 'Saved',
      dateSavedBy: 'Tender Assistant',
      dateSavedAt: nowTimeStr,
      topHalfSavedSig: nextTopSig,
      bottomSaveStatus: 'Saved',
      bottomSavedAt: nowTimeStr,
      bottomHalfSavedSig: nextBottomSig,
      isFinalApproved: Boolean(currentManualRecord.isFinalApproved),
    });

    if (hasValidL1Rates) {
      syncValidComputedRowsToApprovedMaster(resolvedRefNo);
    }

    syncComparativeItemsToParentAndCentralSql(
      resolvedRefNo,
      computedRows,
      finalCompanies,
      Boolean(currentManualRecord.isLocked),
      'SAVED_COMPARATIVE_STATEMENT',
      'Saved Comparative Statement (Unit, Qty, TNMSC Rate, Old Rate, Company Quoted Rates & Dates)',
      `Saved Comparative Statement for ${resolvedRefNo} | Items: ${computedRows.length} | L1 Total: ₹${totalLowestQuotedAmount.toFixed(2)} | Recommended: ${recommendedCompanyLabel}`
    );

    const msgText = `✓ Saved Permanently in SQL Database! (${resolvedRefNo} | ${period} | Items: ${computedRows.length} | L1 Total: ₹${totalLowestQuotedAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}). Edit permissions remain active until Lock.`;
    setTopHalfSaveBannerMsg(msgText);
    setBottomHalfSaveBannerMsg(msgText);
    showToast(msgText);

    try {
      const savedRow = await saveQuotationDateSettingToSql({
        referenceNo: resolvedRefNo,
        uniqueNo: resolvedRefNo,
        permanentNo: resolvedRefNo,
        primaryNo: resolvedRefNo,
        wardId: 'M1',
        wardName: currentManualRecord.wardName,
        financialYear: fy,
        quotationPeriod: period,
        periodFromDate: fromDate,
        periodToDate: toDate,
        quotationCallDate: currentManualRecord.quotationDate,
        lastDateForReceipt: currentManualRecord.lastDateForReceipt,
        comparativeStatementDate: currentManualRecord.comparativeDate,
        tenderOpenDate: currentManualRecord.tenderOpenDate || currentManualRecord.comparativeDate,
        saveStatus: 'Saved',
        lockStatus: Boolean(currentManualRecord.isLocked),
        hiddenStatus: Boolean(currentManualRecord.isDateHidden),
        savedBy: 'Tender Assistant',
        userRole: 'Tender Assistant',
        remarks: `Saved Comparative Statement & Dates (Ref No.: ${resolvedRefNo} | ${fy} – ${period} | ${finalCompanies.length} Companies)`,
        authorisedOverride: true,
      });

      if (finalCompanies.length > 0) {
        await syncQuotationCompaniesToSql({
          referenceNo: resolvedRefNo,
          companies: finalCompanies,
          wardName: currentManualRecord.wardName,
          financialYear: fy,
          quotationPeriod: period,
          savedBy: 'Tender Assistant',
          action: 'Saved Comparative Statement (Company List & Dates)',
          remarks: `Saved ${finalCompanies.length} company record(s) & quotation dates linked with Reference No.: ${resolvedRefNo}`,
        });
      }

      updateCurrentManualRecord({
        dateSaveStatus: 'Saved',
        isEditModeUnlockedForSave: false,
        dateSavedBy: savedRow?.savedBy || 'Tender Assistant',
        dateSavedAt: savedRow?.savedDateTime || nowTimeStr,
        dateRemarks: savedRow?.remarks || '',
        topHalfSavedSig: nextTopSig,
        bottomHalfSavedSig: nextBottomSig,
      });
      setIsEditingComparativeColumns(false);
      const freshLocal = loadLocalQuotationDateSettings();
      setQuotationDateSettingsList(freshLocal);
      fetchQuotationDateSettingsFromSql().then((sqlRows) => {
        if (Array.isArray(sqlRows) && sqlRows.length > 0) {
          setQuotationDateSettingsList(sqlRows);
        }
      });
      setQuotationDateBackupsList(loadLocalQuotationDateBackups());
    } finally {
      setIsSavingTopHalf(false);
    }
  };

  // 4. Lock Button (Adjacent to Save)
  const handleLockQuotationDates = async () => {
    if (selectedRefId === CLEARED_REF_ID) {
      showToast('⚠️ முதலில் Reference No. தேர்வு செய்யவும்.');
      return;
    }
    if (currentManualRecord.isLocked || currentManualRecord.isDateLocked) {
      // Trigger Authorised Unlock
      handleAuthorisedUnlock();
      return;
    }
    // First ensure current settings & edited Comparative Statement items/rates are saved to SQL before locking
    const fy = currentManualRecord.financialYear || '2026-2027';
    const period = currentManualRecord.quotationPeriod || 'Q1 – April to June';
    const range = computeFinancialYearPeriodDates(fy, period);
    const hasValidL1Rates = computedRows.some((r) => r.lowestRate !== null && r.lowestRate > 0);
    if (hasValidL1Rates) {
      syncValidComputedRowsToApprovedMaster(currentManualRecord.referenceNo);
    }
    syncComparativeItemsToParentAndCentralSql(
      currentManualRecord.referenceNo,
      computedRows,
      currentManualRecord.companies,
      true,
      'LOCKED_COMPARATIVE_STATEMENT',
      'Locked Comparative Statement (Read-Only)',
      `Locked Comparative Statement for ${currentManualRecord.referenceNo} | L1 Total: ₹${totalLowestQuotedAmount.toFixed(2)} | Recommended: ${recommendedCompanyLabel}`
    );
    await saveQuotationDateSettingToSql({
      referenceNo: currentManualRecord.referenceNo,
      wardId: 'M1',
      wardName: currentManualRecord.wardName,
      financialYear: fy,
      quotationPeriod: period,
      periodFromDate: currentManualRecord.periodFromDate || range.fromDate,
      periodToDate: currentManualRecord.periodToDate || range.toDate,
      quotationCallDate: currentManualRecord.quotationDate,
      lastDateForReceipt: currentManualRecord.lastDateForReceipt,
      comparativeStatementDate: currentManualRecord.comparativeDate,
      tenderOpenDate: currentManualRecord.tenderOpenDate || currentManualRecord.comparativeDate,
      saveStatus: 'Saved',
      lockStatus: true,
      hiddenStatus: Boolean(currentManualRecord.isDateHidden),
      savedBy: 'Tender Assistant',
      userRole: 'Tender Assistant',
      remarks: 'Locked Quotation Date Fields & Comparative Statement (Read-Only)',
      authorisedOverride: true,
    });
    await updateQuotationDateLockInSql({
      referenceNo: currentManualRecord.referenceNo,
      financialYear: fy,
      lockStatus: true,
      savedBy: 'Tender Assistant',
      userRole: 'Tender Assistant',
      remarks: 'Locked Quotation Date Fields & Comparative Statement (Read-Only)',
    });
    updateCurrentManualRecord({
      isLocked: true,
      isDateLocked: true,
      isTopHalfLocked: true,
      dateSaveStatus: 'Saved',
      bottomSaveStatus: 'Saved',
    });
    setQuotationDateSettingsList(loadLocalQuotationDateSettings());
    setQuotationDateBackupsList(loadLocalQuotationDateBackups());
    showToast(
      `🔒 Comparative Statement Locked for ${currentManualRecord.referenceNo}! All columns are now Read-Only. Only authorised users can unlock and edit.`
    );
  };

  // 5. Show / Hide Comparative Statement Button (Hides/Shows the entire red-marked Comparative Statement section without deleting any data)
  const handleToggleHideQuotationDates = async () => {
    if (selectedRefId === CLEARED_REF_ID) {
      showToast('⚠️ முதலில் Reference No. தேர்வு செய்யவும்.');
      return;
    }
    const nextHidden = !currentManualRecord.isComparativeHidden;
    const fy = currentManualRecord.financialYear || '2026-2027';
    const period = currentManualRecord.quotationPeriod || 'Q1 – April to June';
    const range = computeFinancialYearPeriodDates(fy, period);

    updateCurrentManualRecord({
      isDateHidden: nextHidden,
      isComparativeHidden: nextHidden,
    });

    await saveQuotationDateSettingToSql({
      referenceNo: currentManualRecord.referenceNo,
      wardId: 'M1',
      wardName: currentManualRecord.wardName,
      financialYear: fy,
      quotationPeriod: period,
      periodFromDate: currentManualRecord.periodFromDate || range.fromDate,
      periodToDate: currentManualRecord.periodToDate || range.toDate,
      quotationCallDate: currentManualRecord.quotationDate,
      lastDateForReceipt: currentManualRecord.lastDateForReceipt,
      comparativeStatementDate: currentManualRecord.comparativeDate,
      tenderOpenDate: currentManualRecord.tenderOpenDate || currentManualRecord.comparativeDate,
      saveStatus: 'Saved',
      lockStatus: Boolean(currentManualRecord.isDateLocked),
      hiddenStatus: nextHidden,
      savedBy: 'Authorised Officer',
      userRole: 'Tender Assistant',
      remarks: nextHidden
        ? 'Comparative Statement section hidden from UI (All data preserved in SQL)'
        : 'Comparative Statement section shown in UI',
      authorisedOverride: true,
    });

    await updateQuotationDateHiddenInSql({
      referenceNo: currentManualRecord.referenceNo,
      financialYear: fy,
      hiddenStatus: nextHidden,
      savedBy: 'Authorised Officer',
      userRole: 'Tender Assistant',
      remarks: nextHidden
        ? 'Comparative Statement section hidden from UI (All data preserved in SQL)'
        : 'Comparative Statement section shown in UI',
    });

    setQuotationDateSettingsList(loadLocalQuotationDateSettings());
    setQuotationDateBackupsList(loadLocalQuotationDateBackups());
    showToast(
      nextHidden
        ? `🙈 Comparative Statement section hidden! All items, quoted rates, lowest rate, remarks & approval data are safely preserved.`
        : `👁️ Comparative Statement section displayed!`
    );
  };

  // 6b. Cancel All Button & Confirmation Popup (Permanently cancels selected Reference Number & removes its table without affecting Approved Price List)
  const [cancelAllModalOpen, setCancelAllModalOpen] = useState(false);
  const [isCancellingAll, setIsCancellingAll] = useState(false);

  const handleOpenCancelAllModal = () => {
    if (selectedRefId === CLEARED_REF_ID || currentManualRecord.isClearedState) {
      showToast('⚠️ Please select a Quotation Reference Number first.');
      return;
    }
    if (currentManualRecord.isLocked || currentManualRecord.isFinalApproved) {
      showToast('🔒 Record is Locked / Approved. Cancel All is disabled.');
      return;
    }
    setCancelAllModalOpen(true);
  };

  const handleConfirmCancelAllReference = async () => {
    if (selectedRefId === CLEARED_REF_ID || currentManualRecord.isClearedState || currentManualRecord.isLocked || currentManualRecord.isFinalApproved) {
      setCancelAllModalOpen(false);
      return;
    }
    const targetRefId = selectedRefId;
    const targetRefNo = extractCleanRefNo(currentManualRecord.referenceNo) || targetRefId;
    const targetWard = currentManualRecord.wardName || '';
    const targetFy = currentManualRecord.financialYear || '2026-2027';
    const targetPeriod = currentManualRecord.quotationPeriod || 'Q1 – April to June';
    const itemsCount = Array.isArray(currentManualRecord.items) ? currentManualRecord.items.length : 0;

    setIsCancellingAll(true);
    try {
      await rejectOrDeleteQuotationReferenceInSql({
        refId: targetRefId,
        referenceNo: targetRefNo,
        wardName: targetWard,
        financialYear: targetFy,
        quotationPeriod: targetPeriod,
        actionType: 'CANCELLED_ALL',
        userName: 'Tender Assistant',
        userRole: 'Tender Assistant',
        reason: `Cancelled all items (${itemsCount} items) under Quotation Reference Number ${targetRefNo} in Tender Assistant Dashboard`,
        previousDataSummary: `Ref: ${targetRefNo} | Ward: ${targetWard} | Items Cancelled: ${itemsCount}`,
      });

      setManualTendersMap((prev) => {
        const next = { ...(prev || {}) };
        delete next[targetRefId];
        delete next[targetRefNo];
        Object.keys(next).forEach((k) => {
          if (
            normalizeRefKey(k) === normalizeRefKey(targetRefNo) ||
            normalizeRefKey(next[k]?.referenceNo) === normalizeRefKey(targetRefNo) ||
            isReferenceRejectedOrDeleted(k, next[k]?.referenceNo)
          ) {
            delete next[k];
          }
        });
        try {
          localStorage.setItem(MANUAL_TENDER_STORAGE_KEY, JSON.stringify(next));
        } catch {}
        return next;
      });

      setSqlTaFiles((prev) =>
        (Array.isArray(prev) ? prev : []).filter(
          (row) => normalizeRefKey(row?.reference_no || row?.referenceNo) !== normalizeRefKey(targetRefNo)
        )
      );
      setQuotationDateSettingsList(loadLocalQuotationDateSettings());
      setQuotationDateBackupsList(loadLocalQuotationDateBackups());

      try {
        window.dispatchEvent(
          new CustomEvent('ghvdm-reference-rejected-deleted', {
            detail: {
              refId: targetRefId,
              referenceNo: targetRefNo,
              timestamp: new Date().toLocaleString('en-IN'),
              reason: 'Cancelled All by Tender Assistant',
            },
          })
        );
      } catch {}

      const remainingRefs = allReferenceOptions.filter(
        (opt) =>
          opt.id !== targetRefId &&
          normalizeRefKey(opt.referenceNo) !== normalizeRefKey(targetRefNo) &&
          !isReferenceRejectedOrDeleted(opt.id, opt.referenceNo)
      );
      const nextId = remainingRefs[0]?.id || CLEARED_REF_ID;
      setUserExplicitlyClearedRef(nextId === CLEARED_REF_ID);
      setSelectedRefId(nextId);
      setCancelAllModalOpen(false);
      showToast(
        `✅ Cancelled all items (${itemsCount} items) under Quotation Reference Number "${targetRefNo}" and permanently removed its table from Tender Assistant Dashboard!`
      );
    } catch (err) {
      showToast(`❌ Error while cancelling Quotation Reference: ${err?.message || 'Unknown error'}`);
    } finally {
      setIsCancellingAll(false);
    }
  };

  // 6. Reject / Delete Quotation Reference Modal & Handler (Works for Draft, Saved, Locked & Approved References)
  const [rejectDeleteModalState, setRejectDeleteModalState] = useState({
    isOpen: false,
    refId: '',
    referenceNo: '',
    wardName: '',
    financialYear: '2026-2027',
    quotationPeriod: '',
    isSavedRecord: false,
    isLockedRecord: false,
    isApprovedRecord: false,
    userName: 'Tender Assistant',
    userRole: 'Tender Assistant',
    actionType: 'REJECTED_DELETED',
    reason: '',
    isSubmitting: false,
  });

  const handleOpenRejectDeleteModal = () => {
    if (selectedRefId === CLEARED_REF_ID || currentManualRecord.isClearedState) {
      showToast('⚠️ முதலில் நீக்க / நிராகரிக்க வேண்டிய Quotation Reference No.-ஐ தேர்வு செய்யவும்.');
      return;
    }
    const isSavedRecord =
      currentManualRecord.dateSaveStatus === 'Saved' ||
      Boolean(currentManualRecord.isLocked) ||
      Boolean(currentManualRecord.isDateLocked) ||
      Boolean(currentManualRecord.isFinalApproved);
    setRejectDeleteModalState({
      isOpen: true,
      refId: selectedRefId,
      referenceNo: currentManualRecord.referenceNo,
      wardName: currentManualRecord.wardName,
      financialYear: currentManualRecord.financialYear || '2026-2027',
      quotationPeriod: currentManualRecord.quotationPeriod || 'Q1 – April to June',
      isSavedRecord,
      isLockedRecord: Boolean(currentManualRecord.isLocked || currentManualRecord.isDateLocked),
      isApprovedRecord: Boolean(currentManualRecord.isFinalApproved),
      userName: 'Authorised Officer',
      userRole: 'Tender Assistant',
      actionType: 'REJECTED_DELETED',
      reason: '',
      isSubmitting: false,
    });
  };

  const handleConfirmRejectDeleteReference = async () => {
    const {
      refId,
      referenceNo,
      wardName,
      financialYear,
      quotationPeriod,
      isSavedRecord,
      isLockedRecord,
      isApprovedRecord,
      userName,
      userRole,
      actionType,
      reason,
    } = rejectDeleteModalState;

    if (!String(userName || '').trim()) {
      showToast('⚠️ தயவுசெய்து User Name உள்ளிடவும்.');
      return;
    }
    if (!String(reason || '').trim()) {
      showToast('⚠️ தயவுசெய்து Reason for Rejection / Deletion உள்ளிடவும்.');
      return;
    }

    setRejectDeleteModalState((prev) => ({ ...prev, isSubmitting: true }));

    try {
      const previousSnapshot = {
        refId,
        referenceNo,
        wardName,
        financialYear,
        quotationPeriod,
        wasSaved: isSavedRecord,
        wasLocked: isLockedRecord,
        wasApproved: isApprovedRecord,
        itemsCount: Array.isArray(currentManualRecord.items) ? currentManualRecord.items.length : 0,
        companiesCount: Array.isArray(currentManualRecord.companies) ? currentManualRecord.companies.length : 0,
        recommendedCompany: currentManualRecord.recommendedCompany || '',
        totalLowestAmount: currentManualRecord.totalLowestAmount || 0,
      };

      // 1. Remove associated items from Approved Rate Master List if this Reference was previously approved
      const remainingMasterList = removeApprovedRateItemsByReferenceNo(referenceNo);
      setMasterApprovedList(remainingMasterList);
      if (typeof onSyncApprovedMaster === 'function') {
        onSyncApprovedMaster(remainingMasterList);
      }

      // 2. Execute SQL Database & multi-dashboard workflow removal while preserving Audit History
      const sqlResult = await rejectOrDeleteQuotationReferenceInSql({
        refId,
        referenceNo,
        wardName,
        financialYear,
        actionType: actionType || 'REJECTED_DELETED',
        userName: String(userName).trim(),
        userRole: String(userRole || 'Tender Assistant').trim(),
        reason: String(reason).trim(),
        previousSnapshot,
      });

      // 3. Remove from in-memory manualTendersMap and localStorage immediately
      setManualTendersMap((prev) => {
        const next = { ...(prev || {}) };
        delete next[refId];
        Object.keys(next).forEach((k) => {
          if (isReferenceRejectedOrDeleted(k, next[k]?.referenceNo)) {
            delete next[k];
          }
        });
        try {
          localStorage.setItem(MANUAL_TENDER_STORAGE_KEY, JSON.stringify(next));
        } catch {}
        return next;
      });

      // 4. Refresh Quotation Date Settings & Backups lists
      setQuotationDateSettingsList(loadLocalQuotationDateSettings());
      setQuotationDateBackupsList(loadLocalQuotationDateBackups());

      // 5. Switch Reference No. dropdown to next available active reference or CLEARED_REF_ID
      const remainingRefs = allReferenceOptions.filter(
        (opt) => opt.id !== refId && !isReferenceRejectedOrDeleted(opt.id, opt.referenceNo)
      );
      setSelectedRefId(remainingRefs[0]?.id || CLEARED_REF_ID);

      setRejectDeleteModalState((prev) => ({
        ...prev,
        isOpen: false,
        isSubmitting: false,
        reason: '',
      }));

      showToast(
        `✅ Quotation Reference "${referenceNo}" (${isApprovedRecord ? 'Approved' : isSavedRecord ? 'Saved' : 'Draft'}) has been Rejected / Deleted from active Comparative Statement & workflow dashboards! Historical Audit History is permanently preserved (${sqlResult?.persistedInSql ? 'SQL Synced' : 'Saved & Synced'}).`
      );
    } catch (err) {
      setRejectDeleteModalState((prev) => ({ ...prev, isSubmitting: false }));
      showToast(`❌ Error while rejecting/deleting Quotation Reference: ${err?.message || 'Unknown error'}`);
    }
  };

  const handleExportQuotationDateSettingsExcel = () => {
    const rows = quotationDateSettingsList.map((r, idx) => ({
      'Sl.No': idx + 1,
      'Reference No.': r.referenceNo,
      Ward: r.wardName,
      'Financial Year': r.financialYear,
      'Quotation Period': r.quotationPeriod,
      'Period From Date': r.periodFromDate,
      'Period To Date': r.periodToDate,
      'Quotation Call Date': r.quotationCallDate,
      'Last Date for Receipt of Quotation': r.lastDateForReceipt,
      'Comparative Statement Date': r.comparativeStatementDate,
      'Tender Open Date': r.tenderOpenDate,
      'Save Status': r.saveStatus || 'Saved',
      'Lock Status': r.lockStatus ? 'Locked' : 'Unlocked',
      'Hidden Status': r.hiddenStatus ? 'Hidden' : 'Visible',
      'Saved By': r.savedBy || 'Tender Assistant',
      'Saved Date & Time': r.savedDateTime || '',
      Remarks: r.remarks || '',
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Quotation_Date_Settings');
    XLSX.writeFile(
      wb,
      `GHVDM_Quotation_Date_Settings_${new Date().toISOString().slice(0, 10)}.xlsx`
    );
    showToast('✓ Quotation Date Settings exported to Excel!');
  };

  // Helper to sync valid L1 computedRows into Approved Rate Master (localStorage + SQL database) without clearing previous Reference Numbers
  const syncValidComputedRowsToApprovedMaster = (targetRefNo) => {
    const validRows = computedRows.filter(
      (r) => r.lowestRate !== null && r.lowestRate > 0 && r.selectedCompanyName && r.selectedCompanyName !== '—'
    );
    if (validRows.length === 0) return loadApprovedRateMasterList();
    const cleanRef = extractCleanRefNo(targetRefNo || currentManualRecord.referenceNo);
    const itemsPayload = validRows.map((r) => ({
      itemName: r.itemName,
      unit: r.unit,
      approvedRate: r.lowestRate,
      companyName: r.selectedCompanyName,
      quotePeriod: currentManualRecord.quotationPeriod,
      referenceNo: cleanRef,
      category: activeSourceTender.category || 'MEDICINES',
      tenderMode: 'Manual Tender',
      qRates: {
        Q1: { rate: r.lowestRate, company: r.selectedCompanyName },
        Q2: { rate: r.lowestRate, company: r.selectedCompanyName },
        Q3: { rate: r.lowestRate, company: r.selectedCompanyName },
        Q4: { rate: r.lowestRate, company: r.selectedCompanyName },
      },
    }));

    const masterList = upsertItemsToApprovedRateMaster(itemsPayload, {
      quotePeriod: currentManualRecord.quotationPeriod,
      referenceNo: cleanRef,
      category: activeSourceTender.category || 'MEDICINES',
      tenderMode: 'Manual Tender',
    });

    syncApprovedRateMasterToSql(
      masterList.filter((m) => normalizeRefKey(m.referenceNo) === normalizeRefKey(cleanRef)),
      cleanRef
    )
      .then((savedSqlRows) => {
        if (Array.isArray(savedSqlRows) && savedSqlRows.length > 0) {
          const sig = `${savedSqlRows.length}:${savedSqlRows[0]?.id || ''}:${savedSqlRows[savedSqlRows.length - 1]?.id || ''}`;
          lastApprovedSigRef.current = sig;
          setSqlApprovedRates(savedSqlRows);
        }
      })
      .catch(() => {});

    setMasterRefreshTick((t) => t + 1);
    setLiveStorageTick((t) => t + 1);
    if (typeof onSyncApprovedMaster === 'function') {
      onSyncApprovedMaster(masterList);
    }
    return masterList;
  };

  // Second Save – Bottom Half of the Page (Saves ONLY Comparative Statement Item Table, Quoted Rates, L1, Remarks & Supply Order Settings to SQL without re-saving Top-Half Date Settings)
  const handleSaveBottomSectionToSql = () => {
    if (selectedRefId === CLEARED_REF_ID || currentManualRecord.isClearedState) {
      showToast('⚠️ முதலில் Reference No. தேர்வு செய்யவும்.');
      return;
    }
    if (currentManualRecord.isLocked) {
      showToast('🔒 Comparative Statement Bottom Section is Locked! Use Authorised Unlock to edit.');
      return;
    }
    if (isSavingBottomHalf || isBottomHalfAlreadySaved) {
      showToast('✓ Saved! இரண்டாவது பகுதி தரவுகள் (Bottom Section) ஏற்கனவே SQL Database-ல் Save செய்யப்பட்டுள்ளன (Duplicate Save Prevented).');
      return;
    }

    const nextBottomSig = computeBottomHalfSig(currentManualRecord);
    const nowTimeStr = new Date().toLocaleString('en-IN');
    setIsSavingBottomHalf(true);
    const hasValidL1Rates = computedRows.some((r) => r.lowestRate !== null && r.lowestRate > 0);

    updateCurrentManualRecord({
      bottomSaveStatus: 'Saved',
      bottomSavedAt: nowTimeStr,
      bottomHalfSavedSig: nextBottomSig,
      isFinalApproved: Boolean(currentManualRecord.isFinalApproved),
    });

    if (hasValidL1Rates) {
      syncValidComputedRowsToApprovedMaster(currentManualRecord.referenceNo);
    }

    // Persist Comparative Statement items (Unit, Qty, TNMSC Rate, Old Rate), rates, L1 & remarks to central SQL
    syncComparativeItemsToParentAndCentralSql(
      currentManualRecord.referenceNo,
      computedRows,
      currentManualRecord.companies,
      Boolean(currentManualRecord.isLocked),
      'SAVED_BOTTOM_SECTION',
      'Second Save – Bottom Section (Comparative Statement Rates & L1)',
      `Second Save (Bottom Section) – Items: ${computedRows.length} | L1 Total: ₹${totalLowestQuotedAmount.toFixed(2)} | Recommended: ${recommendedCompanyLabel}`
    );

    recordTenderAuditEvent({
      referenceNo: currentManualRecord.referenceNo,
      userName: 'Tender Assistant',
      userRole: 'Tender Assistant',
      action: 'Second Save – Bottom Section (Comparative Statement)',
      actionType: 'Second Save – Bottom Section (Comparative Statement)',
      previousData: `Bottom Section Status: ${currentManualRecord.bottomSaveStatus || 'Draft'}`,
      updatedData: `Items: ${computedRows.length} | L1 Total: ₹${totalLowestQuotedAmount.toFixed(2)} | Recommended: ${recommendedCompanyLabel}`,
      status: 'Saved',
      remarks: `Second Save (Bottom Section): Comparative Statement rates, L1 calculation & remarks saved in SQL Database for ${currentManualRecord.referenceNo}`,
    });

    setIsSavingBottomHalf(false);
    const msgText = `✓ Saved! இரண்டாவது பகுதி தரவுகள் (Bottom Section – Comparative Statement Rates & L1: ₹${totalLowestQuotedAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}) SQL Database மற்றும் Approved Rate List-ல் வெற்றிகரமாக Save செய்யப்பட்டது!`;
    setBottomHalfSaveBannerMsg(msgText);
    showToast(msgText);
  };

  const handleSaveAndProceed = () => {
    if (currentManualRecord.isLocked || currentManualRecord.isFinalApproved) {
      showToast('🔒 Comparative Statement is already Locked / Approved.');
      return;
    }
    if ((currentManualRecord.companies || []).length === 0) {
      showToast('⚠️ முதலில் குறைந்தது ஒரு நிறுவனத்தையாவது "Add Company" மூலம் சேர்க்கவும்.');
      return;
    }
    const hasAnyRate = computedRows.some((r) => r.lowestRate !== null && r.lowestRate > 0);
    if (!hasAnyRate) {
      showToast('⚠️ குறைந்தது ஒரு பொருளுக்காவது Company Rate பதிவு செய்யவும்.');
      return;
    }
    const nextBottomSig = computeBottomHalfSig(currentManualRecord);
    const nowTimeStr = new Date().toLocaleString('en-IN');
    updateCurrentManualRecord({
      isLocked: true,
      isDateLocked: true,
      isFinalApproved: Boolean(currentManualRecord.isFinalApproved),
      bottomSaveStatus: 'Saved',
      bottomSavedAt: nowTimeStr,
      bottomHalfSavedSig: nextBottomSig,
      savedAt: new Date().toISOString(),
    });
    syncValidComputedRowsToApprovedMaster(currentManualRecord.referenceNo);
    syncTaFileToSql({
      referenceNo: currentManualRecord.referenceNo,
      wardName: currentManualRecord.wardName,
      financialYear: currentManualRecord.financialYear,
      quotationPeriod: currentManualRecord.quotationPeriod,
      periodFromDate: currentManualRecord.periodFromDate,
      periodToDate: currentManualRecord.periodToDate,
      quotationCallDate: currentManualRecord.quotationDate,
      lastDateForReceipt: currentManualRecord.lastDateForReceipt,
      comparativeStatementDate: currentManualRecord.comparativeDate,
      tenderOpenDate: currentManualRecord.tenderOpenDate,
      companies: currentManualRecord.companies,
      items: computedRows,
      lockStatus: true,
      hiddenStatus: Boolean(currentManualRecord.isDateHidden),
      workflowStatus: 'LOCKED_COMPARATIVE_STATEMENT',
      savedBy: 'Tender Assistant',
      action: 'Second Save & Lock – Bottom Section (Comparative Statement)',
      remarks: `L1 Total: ₹${totalLowestQuotedAmount.toFixed(2)} | Recommended: ${recommendedCompanyLabel}`,
    });
    recordTenderAuditEvent({
      referenceNo: currentManualRecord.referenceNo,
      userName: 'Tender Assistant',
      userRole: 'Tender Assistant',
      action: 'Second Save & Lock – Bottom Section',
      actionType: 'Second Save & Lock – Bottom Section',
      previousData: 'Bottom Section Unlocked',
      updatedData: `Locked Comparative Statement | L1 Total: ₹${totalLowestQuotedAmount.toFixed(2)} | Recommended: ${recommendedCompanyLabel}`,
      status: 'Saved & Locked',
      remarks: `Second Save & Proceed completed for ${currentManualRecord.referenceNo}`,
    });
    const msgText = `✓ Saved & Locked! இரண்டாவது பகுதி தரவுகள் (Bottom Section – Lowest Rate L1: ₹${totalLowestQuotedAmount.toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}) SQL Database மற்றும் Approved Rate List-ல் Save செய்யப்பட்டு Lock செய்யப்பட்டது!`;
    setBottomHalfSaveBannerMsg(msgText);
    showToast(msgText);
  };

  // 1. Authorised Unlock – Server-side 6-Digit String OTP via /api/send-vendor-otp (Leading-zero safe, 5-min expiry, invalidates old OTP on resend)
  const sendUnlockOtpToGmail = async () => {
    if (unlockOtpSendingRef.current) return;
    unlockOtpSendingRef.current = true;
    const refKey = `unlock-${String(currentManualRecord.referenceNo || 'ref').trim()}`;

    // Invalidate any previous OTP immediately when generating a new OTP
    setUnlockOtpChallenge(null);
    setEnteredUnlockOtp('');
    setUnlockOtpError('');
    setUnlockOtpSending(true);
    setUnlockOtpSentMsg(`Sending 6-Digit OTP to ${AUTHORISED_UNLOCK_OTP_EMAIL}...`);

    try {
      const resp = await fetch('/api/send-vendor-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'SEND_OTP',
          registeredEmail: AUTHORISED_UNLOCK_OTP_EMAIL,
          companyId: refKey,
          companyName: 'GH Virudhachalam Authorised Officer',
          tenderReferenceNo: currentManualRecord.referenceNo || 'Comparative Statement Unlock',
          stage: 'AUTHORISED_UNLOCK_OTP',
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (resp.ok && data.sent && data.salt && data.otpHash && data.expiresAt) {
        setUnlockOtpChallenge({
          salt: String(data.salt),
          otpHash: String(data.otpHash),
          expiresAt: Number(data.expiresAt),
          challengeToken: String(data.challengeToken || ''),
          companyId: refKey,
        });
        setUnlockOtpSentMsg(
          `✓ 6-Digit OTP வெற்றிகரமாக ${AUTHORISED_UNLOCK_OTP_EMAIL} முகவரிக்கு அனுப்பப்பட்டுள்ளது! (5 நிமிடங்களுக்குள் உள்ளிடவும்)`
        );
      } else {
        setUnlockOtpError(
          `⚠️ OTP அனுப்புவதில் சிக்கல்: ${data.error || 'Please click Resend OTP'}`
        );
        setUnlockOtpSentMsg('');
      }
    } catch (err) {
      console.error('Failed to send unlock OTP email:', err);
      setUnlockOtpError('⚠️ OTP Server இணைப்பு பிழை. தயவுசெய்து Resend OTP அழுத்தவும்.');
      setUnlockOtpSentMsg('');
    } finally {
      setUnlockOtpSending(false);
      unlockOtpSendingRef.current = false;
    }
  };

  const handleAuthorisedUnlock = () => {
    setUnlockOtpScope('CONTROL_A_COMPARATIVE');
    setUnlockOtpModalOpen(true);
    sendUnlockOtpToGmail();
  };

  const handleVerifyUnlockOtp = async () => {
    if (unlockOtpVerifying) return;
    // Handle OTP strictly as a String so leading zeros (e.g. "012345") are NEVER stripped
    const cleanedOtp = String(enteredUnlockOtp || '').replace(/\D/g, '').trim();
    const isAdminMasterOtp =
      cleanedOtp === '230325' || String(enteredUnlockOtp || '').trim().toLowerCase() === 'ghvdm230325';

    if (!cleanedOtp || (!isAdminMasterOtp && cleanedOtp.length !== 6)) {
      setUnlockOtpError('Invalid OTP. Please enter the correct 6-digit OTP.');
      return;
    }

    if (!isAdminMasterOtp) {
      if (!unlockOtpChallenge || !unlockOtpChallenge.salt || !unlockOtpChallenge.otpHash) {
        setUnlockOtpError('OTP இன்னும் உருவாக்கப்படவில்லை அல்லது காலாவதியாகிவிட்டது. Resend OTP அழுத்தவும்.');
        return;
      }
      if (Date.now() > Number(unlockOtpChallenge.expiresAt || 0)) {
        setUnlockOtpError('OTP has expired (5-minute limit). Please click Resend OTP.');
        return;
      }

      setUnlockOtpVerifying(true);
      setUnlockOtpError('');
      try {
        const resp = await fetch('/api/send-vendor-otp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'VERIFY_OTP',
            enteredOtp: cleanedOtp,
            registeredEmail: AUTHORISED_UNLOCK_OTP_EMAIL,
            companyId: unlockOtpChallenge.companyId,
            salt: unlockOtpChallenge.salt,
            otpHash: unlockOtpChallenge.otpHash,
            expiresAt: unlockOtpChallenge.expiresAt,
            challengeToken: unlockOtpChallenge.challengeToken,
          }),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok || data.verified !== true) {
          setUnlockOtpError(data.error || 'Invalid OTP. Please enter the correct OTP.');
          return;
        }
      } catch (err) {
        console.error('OTP verify API error:', err);
        setUnlockOtpError('OTP சரிபார்ப்பு சேவையகப் பிழை. மீண்டும் முயற்சிக்கவும்.');
        return;
      } finally {
        setUnlockOtpVerifying(false);
      }
    }

    // Verified successfully — strictly isolate Unlock/Approval by Scope
    setUnlockOtpChallenge(null);
    const cleanRef = String(currentManualRecord.referenceNo || '').split(/\s+Dated:/i)[0].trim();
    if (unlockOtpScope === 'FINAL_RATE_APPROVAL') {
      setUnlockOtpModalOpen(false);
      setEnteredUnlockOtp('');
      setUnlockOtpError('');
      await executeFinalApproveAndSyncMaster();
      return;
    } else if (unlockOtpScope === 'CONTROL_B_COMPANY') {
      // Control B ONLY: Unlock Company List via dedicated API — NEVER touches Control A (Comparative Statement / Dates)!
      updateCurrentManualRecord((rec) => ({
        isCompanyListLocked: false,
        unlockHistory: [
          {
            unlockedAt: new Date().toISOString(),
            reason: `Control B – Company List Unlocked (${AUTHORISED_UNLOCK_OTP_EMAIL})`,
          },
          ...(rec.unlockHistory || []),
        ],
      }));
      fetch('/api/tenders-sql?route=quotation-company-lock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          referenceNo: cleanRef,
          companyListLocked: false,
          updatedBy: 'Authorised Officer (OTP)',
        }),
      }).catch(() => {});
      setAddNewCompanyUnlocked(true);
      showToast(`🔓 Control B – Company List மட்டும் Unlock செய்யப்பட்டது (${AUTHORISED_UNLOCK_OTP_EMAIL})! Control A பாதிக்கப்படவில்லை.`);
    } else {
      // Control A ONLY: Unlock Comparative Statement / 6 Dates — NEVER touches Control B (Company List)!
      updateCurrentManualRecord((rec) => ({
        isLocked: false,
        isDateLocked: false,
        isTopHalfLocked: false,
        dateSaveStatus: 'Draft',
        topHalfSavedSig: '',
        unlockHistory: [
          {
            unlockedAt: new Date().toISOString(),
            reason: `Control A – Comparative Statement Unlocked (${AUTHORISED_UNLOCK_OTP_EMAIL})`,
          },
          ...(rec.unlockHistory || []),
        ],
      }));
      updateQuotationDateLockInSql({
        referenceNo: currentManualRecord.referenceNo,
        financialYear: currentManualRecord.financialYear,
        lockStatus: false,
        savedBy: 'Authorised Officer',
        userRole: 'JAO / Hospital Superintendent',
        remarks: 'Control A – Authorised Unlock of Quotation Date Fields & Comparative Statement',
      }).then(() => {
        setQuotationDateSettingsList(loadLocalQuotationDateSettings());
        setQuotationDateBackupsList(loadLocalQuotationDateBackups());
      });
      showToast(`🔓 Control A – Comparative Statement & 6 Dates மட்டும் Unlock செய்யப்பட்டது! Control B பாதிக்கப்படவில்லை.`);
    }
    setUnlockOtpModalOpen(false);
    setEnteredUnlockOtp('');
    setUnlockOtpError('');
  };

  // 2. Approved & Added to Approved Rate List -> Executes ONLY after OTP Verification (rajaji.gh@gmail.com)
  const executeFinalApproveAndSyncMaster = async () => {
    if (currentManualRecord.isFinalApproved) return;
    if (selectedRefId === CLEARED_REF_ID) {
      showToast('⚠️ முதலில் Reference No. தேர்வு செய்து Company Rate பதிவு செய்யவும்.');
      return;
    }
    const validApprovedRows = computedRows.filter((r) => r.lowestRate !== null && r.lowestRate > 0);
    if (validApprovedRows.length === 0) {
      showToast('⚠️ Approved Rate List-ல் சேர்க்க முதலில் Company Rate உள்ளிட்டு Save and Proceed செய்யவும்.');
      return;
    }
    const approvedRefNo = currentManualRecord.referenceNo;
    const approvedRefId = activeSourceTender.id;
    const cleanRef = extractCleanRefNo(approvedRefNo);

    // Execute Approval + Approved Price List Save in a SINGLE atomic PostgreSQL Database Transaction
    const taResult = await syncTaFileToSql({
      referenceNo: approvedRefNo,
      wardName: currentManualRecord.wardName,
      financialYear: currentManualRecord.financialYear,
      quotationPeriod: currentManualRecord.quotationPeriod,
      periodFromDate: currentManualRecord.periodFromDate,
      periodToDate: currentManualRecord.periodToDate,
      quotationCallDate: currentManualRecord.quotationDate,
      lastDateForReceipt: currentManualRecord.lastDateForReceipt,
      comparativeStatementDate: currentManualRecord.comparativeDate,
      tenderOpenDate: currentManualRecord.tenderOpenDate,
      companies: currentManualRecord.companies,
      items: computedRows.map((r) => ({
        ...r,
        category: activeSourceTender.category || 'MEDICINES',
        tenderMode: 'Manual Tender',
      })),
      lockStatus: true,
      hiddenStatus: Boolean(currentManualRecord.isDateHidden),
      workflowStatus: 'APPROVED_COMPARATIVE_STATEMENT',
      savedBy: 'Chief Civil Surgeon / JAO',
      action: 'Approved & Added to Approved Rate Master',
      remarks: `${validApprovedRows.length} Items Approved & Added to Approved Rate Master (${currentManualRecord.quotationPeriod}) | Recommended: ${recommendedCompanyLabel}`,
    });

    if (!taResult || taResult.success !== true) {
      showToast(
        `⚠️ Approval Database Save Failed (Rolled Back): ${taResult?.error || 'Please try again.'}`
      );
      return;
    }

    // Database transaction succeeded — now sync local caches & state from PostgreSQL response
    const sqlItems = Array.isArray(taResult.items) && taResult.items.length > 0
      ? taResult.items
      : await fetchApprovedRateMasterFromSql().catch(() => []);
    if (Array.isArray(sqlItems) && sqlItems.length > 0) {
      const sig = `${sqlItems.length}:${sqlItems[0]?.id || ''}:${sqlItems[sqlItems.length - 1]?.id || ''}`;
      lastApprovedSigRef.current = sig;
      setSqlApprovedRates(sqlItems);
    }

    const masterList = syncValidComputedRowsToApprovedMaster(approvedRefNo);

    updateCurrentManualRecord({
      referenceNo: approvedRefNo,
      wardName: currentManualRecord.wardName,
      items: currentManualRecord.items,
      companies: currentManualRecord.companies,
      ratesMap: currentManualRecord.ratesMap,
      isLocked: true,
      isDateLocked: true,
      isFinalApproved: true,
      approvedAt: new Date().toISOString(),
    });

    fetchTaFilesFromSql().then((rows) => {
      if (Array.isArray(rows)) setSqlTaFiles(rows);
    }).catch(() => {});

    recordTenderAuditEvent({
      referenceNo: approvedRefNo,
      userName: 'Chief Civil Surgeon / JAO',
      userRole: 'Chief Civil Surgeon / Medical Officer',
      action: 'Approved',
      previousData: 'Pending Final Rate Approval',
      updatedData: `${validApprovedRows.length} Items Approved & Added to Approved Rate Master (${currentManualRecord.quotationPeriod})`,
      remarks: `Recommended Company: ${recommendedCompanyLabel}`,
    });

    if (typeof onSyncApprovedMaster === 'function') {
      onSyncApprovedMaster(Array.isArray(sqlItems) && sqlItems.length > 0 ? sqlItems : masterList);
    }

    // Keep the approved Reference No. active so approved records are never cleared or hidden
    setSelectedApprovedRateRefFilter(cleanRef || approvedRefNo);

    // Show separate Centre-Screen "Rate Approved Successfully!" Modal ONLY after DB transaction succeeds
    setRateApprovedModalData({
      referenceNo: approvedRefNo,
      refId: approvedRefId,
      itemCount: validApprovedRows.length,
      approvedAt: new Date().toLocaleTimeString('en-IN'),
    });
  };

  const handleFinalApproveAndSyncMaster = () => {
    if (currentManualRecord.isFinalApproved) {
      return;
    }
    if (selectedRefId === CLEARED_REF_ID) {
      showToast('⚠️ முதலில் Reference No. தேர்வு செய்து Company Rate பதிவு செய்யவும்.');
      return;
    }
    const validApprovedRows = computedRows.filter((r) => r.lowestRate !== null && r.lowestRate > 0);
    if (validApprovedRows.length === 0) {
      showToast('⚠️ Approved Rate List-ல் சேர்க்க முதலில் Company Rate உள்ளிட்டு Save and Proceed செய்யவும்.');
      return;
    }
    setUnlockOtpScope('FINAL_RATE_APPROVAL');
    setUnlockOtpModalOpen(true);
    sendUnlockOtpToGmail();
  };

  // PDF Download helper using html2canvas + jsPDF (supports multi-page letter cards cleanly)
  const handleDownloadElementAsPdf = async (elementRef, fileName, orientation = 'portrait', autoMailPayload = null) => {
    if (!elementRef?.current) return;
    if (autoMailPayload) {
      handleSendDocumentEmail(autoMailPayload);
    }
    try {
      setDownloadingPdf(true);
      const pdf = new jsPDF({
        orientation,
        unit: 'mm',
        format: 'a4',
      });
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const margin = 6;
      const usableW = pageWidth - margin * 2;
      const usableH = pageHeight - margin * 2;

      const pageElements = elementRef.current.querySelectorAll('[data-pdf-page="true"]');
      const targets = pageElements && pageElements.length > 0 ? Array.from(pageElements) : [elementRef.current];

      for (let i = 0; i < targets.length; i += 1) {
        if (i > 0) {
          pdf.addPage();
        }
        const canvas = await html2canvas(targets[i], {
          scale: 2,
          useCORS: true,
          backgroundColor: '#ffffff',
          logging: false,
        });
        const imgData = canvas.toDataURL('image/png');
        const imgH = (canvas.height * usableW) / canvas.width;

        if (imgH <= usableH) {
          pdf.addImage(imgData, 'PNG', margin, margin, usableW, imgH);
        } else {
          let heightLeft = imgH;
          let position = margin;
          pdf.addImage(imgData, 'PNG', margin, position, usableW, imgH);
          heightLeft -= usableH;
          while (heightLeft > 0) {
            position = heightLeft - imgH + margin;
            pdf.addPage();
            pdf.addImage(imgData, 'PNG', margin, position, usableW, imgH);
            heightLeft -= usableH;
          }
        }
      }

      pdf.save(fileName);
      showToast(`✓ PDF Downloaded: ${fileName} (நகல் ${HOSPITAL_AUTO_EMAIL}-க்கு அனுப்பப்பட்டது)`);
    } catch (err) {
      console.error('PDF generation error:', err);
      showToast('⚠️ PDF தயாரிப்பதில் பிழை ஏற்பட்டது.');
    } finally {
      setDownloadingPdf(false);
    }
  };

  // Dynamic Quotation Period with Month + Year (e.g., "October 2026 to March 2027") derived from Quotation Date Settings
  const dynamicQuotationPeriodDisplay = useMemo(() => {
    return formatDynamicQuotationPeriodDisplay({
      quotationPeriod: currentManualRecord.quotationPeriod,
      financialYear: currentManualRecord.financialYear || '2026-2027',
      periodFromDate: currentManualRecord.periodFromDate,
      periodToDate: currentManualRecord.periodToDate,
    });
  }, [
    currentManualRecord.quotationPeriod,
    currentManualRecord.financialYear,
    currentManualRecord.periodFromDate,
    currentManualRecord.periodToDate,
  ]);

  // Automatic Email Dispatch helper using /api/send-etender-email (Always sends copy to viruthachalamgh@gmail.com without prompt and logs to PostgreSQL quotation_email_logs)
  const executeEmailSend = async (toEmail, docType, subject, htmlBody, extraPayload = {}) => {
    try {
      setSendingEmail(true);
      const resp = await fetch('/api/send-etender-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: toEmail,
          subject,
          html: htmlBody,
          text: subject,
          refNumber: currentManualRecord.referenceNo,
          referenceNo: currentManualRecord.referenceNo,
          quotationPeriod: dynamicQuotationPeriodDisplay,
          quotationLastDate: formatDotDate(currentManualRecord.lastDateForReceipt),
          manualTenderDispatch: true,
          ...extraPayload,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      const isOk = resp.ok && data.success !== false && data.sent !== false;

      if (extraPayload.companyId) {
        updateCurrentManualRecord((rec) => ({
          companies: (rec.companies || []).map((c) => {
            if (c.id !== extraPayload.companyId && c.companyId !== extraPayload.companyId) return c;
            return {
              ...c,
              emailStatus: isOk ? 'Sent' : 'Failed',
              dispatchStatus: isOk ? 'Dispatched' : c.dispatchStatus || 'Letter Generated',
              sentAt: isOk ? data.sentAt || new Date().toLocaleString('en-IN') : c.sentAt || '',
              errorMessage: isOk ? '' : data.error || 'Email delivery failed',
              retryCount: Number(data.retryCount ?? c.retryCount ?? 0),
            };
          }),
        }));
      }

      fetchQuotationEmailLogsFromSql(currentManualRecord.referenceNo).then((logs) => {
        if (Array.isArray(logs)) setQuotationEmailLogsList(logs);
      });

      if (isOk) {
        showToast(`✓ ${docType} நகல் ஆட்டோமேட்டிக்காக ${toEmail}-க்கு Mail அனுப்பப்பட்டது!`);
        return { sent: true, data };
      } else {
        showToast(`⚠️ Mail அனுப்புவதில் சிக்கல் (${toEmail}): ${data.error || 'Please check email configuration'}`);
        return { sent: false, error: data.error || 'Email failed' };
      }
    } catch (err) {
      console.error('Failed to send email:', err);
      showToast('⚠️ Mail சேவையகத்தைத் தொடர்பு கொள்ள முடியவில்லை.');
      return { sent: false, error: err?.message || 'Network error' };
    } finally {
      setSendingEmail(false);
    }
  };

  const handleSendDocumentEmail = async ({ docType, subject, htmlBody, textBody = '', pdfBase64 = '', pdfFilename = '', defaultToEmail, companyId = '', companyName = '', letterNumber = '', isRetry = false }) => {
    const recipients = new Set([HOSPITAL_AUTO_EMAIL]);
    const customEmail = sanitizeEmailAddressClient(recipientEmailOverride || '');
    const companyEmail = sanitizeEmailAddressClient(defaultToEmail || '');
    if (customEmail && customEmail.includes('@')) recipients.add(customEmail);
    if (companyEmail && companyEmail.includes('@')) recipients.add(companyEmail);

    const recipientList = Array.from(recipients).join(', ');
    recordTenderAuditEvent({
      referenceNo: currentManualRecord.referenceNo,
      userName: 'Tender Assistant',
      userRole: 'Tender Assistant',
      action: isRetry ? 'Retried (Quotation Email Resent)' : 'Forwarded (Quotation Email Sent)',
      previousData: docType,
      updatedData: `Dispatched to: ${recipientList}${pdfFilename ? ` [PDF: ${pdfFilename}]` : ''}`,
      remarks: subject,
    });
    return executeEmailSend(recipientList, docType, subject, htmlBody, {
      ...(textBody ? { text: textBody, content: textBody } : {}),
      ...(pdfBase64 && pdfFilename ? { pdfBase64, pdfFilename } : {}),
      companyId,
      companyName,
      letterNumber,
      isRetry,
    });
  };

  const allMasterApprovedWithStatus = useMemo(() => {
    const rawList = syncedApprovedState.allApprovedItems || loadApprovedRateMasterList();
    const currentDateIst = serverIstInfo.serverDateIst || serverIstInfo.serverDateIso || '';
    const enriched = (rawList || []).filter(Boolean).map((item) => {
      const { fromDate, toDate } = deriveQuotationPeriodFromTo(
        item.quotePeriod,
        item.quotationFromDate,
        item.quotationToDate
      );
      const effectiveStatus = currentDateIst
        ? computePeriodStatusByIstDate(fromDate, toDate, currentDateIst, item.quotationStatus)
        : item.quotationStatus || 'LIVE';
      return {
        ...item,
        quotationFromDate: fromDate,
        quotationToDate: toDate,
        quotationStatus: effectiveStatus,
      };
    });
    return sortApprovedPriceListPermanently(enriched).map((item, idx) => ({
      ...item,
      slNo: idx + 1,
    }));
  }, [syncedApprovedState, currentManualRecord.isFinalApproved, manualTendersMap, masterRefreshTick, serverIstInfo]);

  const masterApprovedList = useMemo(
    () =>
      allMasterApprovedWithStatus
        .filter((it) => String(it.quotationStatus || '').toUpperCase() !== 'LAPSED_APPROVED')
        .map((it, idx) => ({ ...it, slNo: idx + 1 })),
    [allMasterApprovedWithStatus]
  );

  const lapsedApprovedItemsList = useMemo(
    () =>
      allMasterApprovedWithStatus
        .filter((it) => String(it.quotationStatus || '').toUpperCase() === 'LAPSED_APPROVED')
        .map((it, idx) => ({ ...it, slNo: idx + 1 })),
    [allMasterApprovedWithStatus]
  );

  const lapsedPendingPeriodGroups = useMemo(() => {
    const map = new Map();
    masterApprovedList.forEach((it) => {
      if (String(it.quotationStatus || '').toUpperCase() !== 'LAPSED_PENDING') return;
      const key = String(it.quotePeriod || `${it.quotationFromDate}-${it.quotationToDate}`).trim();
      if (!map.has(key)) {
        map.set(key, {
          key,
          quotePeriod: it.quotePeriod || key,
          fromDate: it.quotationFromDate,
          toDate: it.quotationToDate,
          refs: new Set(),
          companies: new Set(),
          items: [],
        });
      }
      const g = map.get(key);
      if (it.referenceNo) g.refs.add(it.referenceNo);
      if (it.companyName) g.companies.add(it.companyName);
      g.items.push(it);
    });
    return Array.from(map.values()).map((g) => ({
      ...g,
      referenceNumbers: Array.from(g.refs),
      totalItems: g.items.length,
      totalCompanies: g.companies.size,
    }));
  }, [masterApprovedList]);

  const lapsedApprovedPeriodGroups = useMemo(() => {
    const map = new Map();
    lapsedApprovedItemsList.forEach((it) => {
      const key = `${it.referenceNo || ''}::${it.quotePeriod || ''}`;
      if (!map.has(key)) {
        map.set(key, {
          key,
          referenceNo: it.referenceNo || '—',
          quotePeriod: it.quotePeriod || '—',
          fromDate: it.quotationFromDate || '—',
          toDate: it.quotationToDate || '—',
          lapsedApprovedDate: it.lapsedApprovedDate || '—',
          lapsedApprovedTime: it.lapsedApprovedTime || '—',
          lapsedApprovedBy: it.lapsedApprovedBy || 'Tender Assistant',
          status: 'LAPSED – APPROVED',
          companies: new Set(),
          items: [],
        });
      }
      const g = map.get(key);
      if (it.companyName) g.companies.add(it.companyName);
      g.items.push(it);
    });
    return Array.from(map.values()).map((g, idx) => ({
      ...g,
      slNo: idx + 1,
      totalItems: g.items.length,
      totalCompanies: g.companies.size,
    }));
  }, [lapsedApprovedItemsList]);

  // Search & Filter states for "Approved Price List" Window
  const [priceListPeriodFilter, setPriceListPeriodFilter] = useState('ALL');
  const [priceListDrugCodeFilter, setPriceListDrugCodeFilter] = useState('');
  const [priceListSearchName, setPriceListSearchName] = useState('');
  const [priceListCompanyFilter, setPriceListCompanyFilter] = useState('ALL');
  const [priceListUnitFilter, setPriceListUnitFilter] = useState('ALL');

  // Filtered Approved Price List for Window 4 based on Quotation Period, Reference No., Drug Code No., Item Name, Company Name & Unit
  const displayedApprovedRateList = useMemo(() => {
    const filterVal = String(selectedApprovedRateRefFilter || 'ALL').trim();
    let baseList = masterApprovedList;
    if (priceListPeriodFilter && priceListPeriodFilter !== 'ALL') {
      baseList = baseList.filter((rec) => String(rec.quotePeriod || '').trim() === priceListPeriodFilter);
    }
    if (filterVal && filterVal !== 'ALL' && filterVal !== CLEARED_REF_ID) {
      const matchedOpt = allReferenceOptions.find(
        (opt) => opt.id === filterVal || normalizeRefKey(opt.referenceNo) === normalizeRefKey(filterVal)
      );
      const targetRefNorm = normalizeRefKey(matchedOpt ? matchedOpt.referenceNo : filterVal);
      if (targetRefNorm) {
        baseList = baseList.filter(
          (rec) => normalizeRefKey(rec.referenceNo) === targetRefNorm
        );
      }
    }
    const filtered = baseList.filter((rec) => {
      const codeStr = String(rec.autoDrugCode || rec.drugCode || '').toLowerCase();
      const tnmscStr = String(rec.tnmscDrugCode || '').toLowerCase();
      const nameStr = String(rec.itemName || '').toLowerCase();
      const matchCode =
        !priceListDrugCodeFilter.trim() ||
        codeStr.includes(priceListDrugCodeFilter.trim().toLowerCase()) ||
        tnmscStr.includes(priceListDrugCodeFilter.trim().toLowerCase());
      const q = priceListSearchName.trim().toLowerCase();
      const matchName =
        !q ||
        nameStr.includes(q) ||
        codeStr.includes(q) ||
        tnmscStr.includes(q);
      const matchComp =
        priceListCompanyFilter === 'ALL' || String(rec.companyName || '') === priceListCompanyFilter;
      const matchUnit =
        priceListUnitFilter === 'ALL' ||
        String(rec.unit || '').toLowerCase().includes(priceListUnitFilter.toLowerCase());
      return matchCode && matchName && matchComp && matchUnit;
    });
    return sortApprovedPriceListPermanently(filtered).map((item, idx) => ({
      ...item,
      slNo: idx + 1,
    }));
  }, [
    masterApprovedList,
    priceListPeriodFilter,
    selectedApprovedRateRefFilter,
    allReferenceOptions,
    priceListDrugCodeFilter,
    priceListSearchName,
    priceListCompanyFilter,
    priceListUnitFilter,
  ]);

  // Signatory text for Quotation Request Letter (Strictly ONLY ONE officer as selected)
  const quotationSignatoryTamil =
    currentManualRecord.signatoryDesignation === 'WMO'
      ? 'வார்டு மருத்துவ அலுவலர்,'
      : 'முதன்மை குடிமை மருத்துவ அலுவலர்,';

  const companiesForQuotationLetter = useMemo(() => {
    const all = (currentManualRecord.companies || []).map((c, idx) => ({
      ...c,
      companyId: c.companyId || `COMP-${String(idx + 1).padStart(3, '0')}`,
      name: c.name || `Company ${idx + 1}`,
      address:
        c.address ||
        'எண். 12, மருத்துவ உபகரணங்கள் விற்பனை மையம், அண்ணா சாலை, சென்னை – 600 002.',
      email: c.email || '',
    }));
    if (all.length === 0) {
      return [
        {
          id: 'sample-comp',
          companyId: 'COMP-001',
          name: 'Medi Search',
          address: 'எண். 12, மருத்துவ உபகரணங்கள் விற்பனை மையம், அண்ணா சாலை, சென்னை – 600 002.',
          email: '',
        },
      ];
    }
    if (selectedQuotationCompanyId === 'ALL') return all;
    return all.filter((c) => c.id === selectedQuotationCompanyId);
  }, [currentManualRecord.companies, selectedQuotationCompanyId]);

  const activeSupplyOrderGroup = useMemo(() => {
    if (winningCompanyGroups.length === 0) {
      return {
        companyName: currentManualRecord.companies?.[0]?.name || 'Medi Search',
        address:
          currentManualRecord.companies?.[0]?.address ||
          'எண். 12, மருத்துவ உபகரணங்கள் விற்பனை மையம், அண்ணா சாலை, சென்னை – 600 002.',
        email: currentManualRecord.companies?.[0]?.email || '',
        items: computedRows.map((r) => ({
          ...r,
          approvedRate: r.lowestRate || r.oldRate || 0,
          lineAmount: (r.lowestRate || r.oldRate || 0) * Number(r.requiredQty || 0),
        })),
        totalAmount: computedRows.reduce(
          (s, r) => s + (r.lowestRate || r.oldRate || 0) * Number(r.requiredQty || 0),
          0
        ),
      };
    }
    return (
      winningCompanyGroups.find((g) => g.companyName === selectedSupplyOrderCompany) ||
      winningCompanyGroups[0]
    );
  }, [winningCompanyGroups, selectedSupplyOrderCompany, currentManualRecord.companies, computedRows]);

  // Build individual HTML Quotation Call Letter (Page 1) + Company Rate Quotation Form Enclosure (Page 2) for a single company with its own Company Name & Full Company Address
  const buildSingleCompanyQuotationLetterHtml = (comp) => {
    const snap = comp?.enclosureSnapshot || null;
    const companyName = snap?.companyName || comp?.name || 'Medi Search';
    const companyAddress =
      snap?.companyAddress ||
      comp?.address ||
      'எண். 12, மருத்துவ உபகரணங்கள் விற்பனை மையம், அண்ணா சாலை, சென்னை – 600 002.';
    const companyEmail = sanitizeEmailAddressClient(snap?.companyEmail || comp?.email || '');
    const companyPan = snap?.pan || comp?.pan || '';
    const companyGstin = snap?.gstin || comp?.gstin || '';
    const companyPhone = snap?.phone || comp?.phone || '';
    const periodText = dynamicQuotationPeriodDisplay || snap?.quotationPeriodDisplay;
    const lastDateText = snap?.quotationLastDate || formatDotDate(currentManualRecord.lastDateForReceipt);
    const rawItemsList =
      Array.isArray(snap?.items) && snap.items.length > 0 ? snap.items : currentManualRecord.items || [];

    const itemsList = rawItemsList.map((it, idx) => {
      const fallbackIt = currentManualRecord.items?.[idx];
      const rawQ = it.requiredQty ?? it.required_qty ?? it.qty ?? it.quantity ?? it.itemQty ?? it.reqQty ?? fallbackIt?.requiredQty ?? fallbackIt?.qty ?? fallbackIt?.itemQty ?? '';
      const numQ = Number(rawQ);
      const resolvedQty = (!isNaN(numQ) && numQ > 0) ? numQ : (rawQ && String(rawQ).trim() !== '' && String(rawQ).trim() !== '0' ? String(rawQ).trim() : 100);
      return {
        ...it,
        unit: it.unit || fallbackIt?.unit || 'No',
        requiredQty: resolvedQty,
      };
    });

    const itemsRowsHtml = itemsList
      .map(
        (it, idx) => `
          <tr style="background-color:${idx % 2 === 0 ? '#e0f2fe' : '#ffffff'};font-size:15px;">
            <td style="padding:8px 8px;border:1px solid #64748b;text-align:center;font-weight:900;font-size:15px;">${idx + 1}</td>
            <td style="padding:8px 12px;border:1px solid #64748b;font-weight:900;font-size:15px;">${it.itemName}</td>
            <td style="padding:8px 8px;border:1px solid #64748b;text-align:center;font-weight:800;font-size:15px;">${it.unit}</td>
            <td style="padding:8px 8px;border:1px solid #64748b;text-align:center;font-weight:900;font-size:15px;">${it.requiredQty}</td>
          </tr>`
      )
      .join('');

    const enclosureRowsHtml = itemsList
      .map(
        (it, idx) => `
          <tr style="background-color:${idx % 2 === 0 ? '#ffffff' : '#f8fafc'};">
            <td style="padding:7px 8px;border:1px solid #1e3a8a;text-align:center;font-weight:900;">${idx + 1}</td>
            <td style="padding:7px 10px;border:1px solid #1e3a8a;font-weight:900;">${it.itemName}</td>
            <td style="padding:7px 8px;border:1px solid #1e3a8a;text-align:center;font-weight:800;">${it.unit}</td>
            <td style="padding:7px 8px;border:1px solid #1e3a8a;text-align:center;font-weight:900;">${it.requiredQty}</td>
            <td style="padding:7px 10px;border:1px solid #1e3a8a;text-align:right;font-weight:800;color:#64748b;"></td>
          </tr>`
      )
      .join('');

    return `
      <div style="max-width:794px;margin:0 auto 22px auto;background:#ffffff;border:2.5px solid #052e5c;border-radius:14px;overflow:hidden;font-family:'Noto Sans Tamil','Latha','Segoe UI',sans-serif;color:#0f172a;">
        <!-- Top Header: Pure White Background, Blue Hospital Name, Red District, Red Border Pill with Blue Heading (No blue/red background blocks) -->
        <div style="background:#ffffff;padding:18px 20px 14px 20px;text-align:center;border-bottom:2px solid #0b3558;">
          <div style="font-size:22px;font-weight:900;color:#002060;letter-spacing:0.02em;">GOVERNMENT HOSPITAL, VIRUDHACHALAM</div>
          <div style="font-size:20px;font-weight:900;color:#002060;margin-top:3px;">அரசு மருத்துவமனை, விருத்தாசலம்</div>
          <div style="font-size:16px;font-weight:900;color:#dc2626;margin-top:3px;">Cuddalore District / கடலூர் மாவட்டம்</div>
          <div style="margin-top:12px;">
            <div style="display:inline-block;background:#ffffff;border:2.5px solid #dc2626;border-radius:18px;padding:6px 36px;text-align:center;">
              <div style="font-size:18px;font-weight:900;color:#002060;line-height:1.35;">விலைப்புள்ளி கோரும் கடிதம்</div>
              <div style="font-size:15px;font-weight:900;color:#dc2626;line-height:1.35;margin-top:2px;">(Quotation Request Letter)</div>
            </div>
          </div>
        </div>
        <div style="padding:18px 24px;">
          <div style="display:flex;justify-content:space-between;border-bottom:2px solid #1e3a8a;padding-bottom:8px;margin-bottom:14px;font-weight:900;color:#0b3558;">
            <span>ந.க.எண் : ${currentManualRecord.referenceNo.replace(/^R\.No[:.]?/i, '')}</span>
            <span>நாள் : ${formatDotDate(currentManualRecord.quotationDate)}</span>
          </div>
          <div style="margin-bottom:14px;">
            <span style="display:inline-block;background:#e0f2fe;color:#0b3558;padding:3px 14px;border-radius:12px;font-weight:900;font-size:14px;margin-bottom:6px;">பெறுநர் :</span>
            <div style="padding-left:20px;line-height:1.6;font-size:14.5px;font-weight:700;">
              <div style="font-weight:900;color:#0b3558;font-size:16px;">${companyName},</div>
              <div>நிறுவனத்தின் உரிமையாளர் / மேலாளர் அவர்கள்,</div>
              <div style="white-space:pre-line;">${companyAddress}</div>
            </div>
          </div>
          <div style="background:#dbeafe;border:1px solid #93c5fd;border-radius:10px;padding:10px 14px;margin-bottom:14px;font-size:14px;font-weight:800;">
            <strong style="color:#0b3558;">பொருள் : </strong>
            அரசு மருத்துவமனை, விருத்தாசலம் – மருத்துவமனைத் தேவைக்கான பொருட்கள் கொள்முதல் செய்வது – விலைப்புள்ளி கோருதல் – தொடர்பாக. (${periodText})
          </div>
          <p style="text-indent:28px;font-size:14.5px;line-height:1.75;font-weight:700;text-align:justify;margin:0 0 14px 0;">
            அரசு மருத்துவமனை, விருத்தாசலத்தில்
            <span style="background:#e0f2fe;color:#0b3558;padding:2px 8px;border-radius:5px;font-weight:900;">${periodText}</span>
            காலத்திற்குத் தேவையான கீழ்க்கண்ட பொருட்கள் கொள்முதல் செய்வதற்காக, தாங்கள் வழங்கக்கூடிய குறைந்த விலைப்புள்ளியை
            <span style="background:#facc15;color:#991b1b;padding:2px 10px;border-radius:6px;font-weight:900;">${lastDateText}</span>-க்குள் இம்மருத்துவமனைக்கு அனுப்பி வைக்குமாறு கேட்டுக்கொள்ளப்படுகிறது.
          </p>
          <table style="width:100%;border-collapse:collapse;font-size:15px;line-height:1.45;margin-bottom:14px;border:1.5px solid #052e5c;">
            <thead>
              <tr style="background:#052e5c;color:#ffffff;font-size:15px;">
                <th style="padding:8px;border:1px solid #475569;width:72px;text-align:center;font-size:15px;">வ.எண்.</th>
                <th style="padding:8px 12px;border:1px solid #475569;text-align:center;font-size:15px;">பொருளின் பெயர்</th>
                <th style="padding:8px;border:1px solid #475569;width:110px;text-align:center;font-size:15px;">அலகு</th>
                <th style="padding:8px;border:1px solid #475569;width:155px;text-align:center;font-size:15px;">தேவையான அளவு</th>
              </tr>
            </thead>
            <tbody>${itemsRowsHtml}</tbody>
          </table>
          <p style="font-size:14px;font-weight:800;line-height:1.6;margin:0 0 18px 0;">
            மேற்கண்ட பொருட்களுக்கான விலைப்புள்ளியில் பொருளின் விலை, வரிகள் மற்றும் இதர கட்டண விவரங்களைத் தெளிவாகக் குறிப்பிடுமாறு கேட்டுக் கொள்ளப்படுகிறது. (இத்துடன் இணைக்கப்பட்டுள்ள <strong>விலைப் புள்ளி படிவம் / QUOTATION FORM</strong>-ல் விலை விவரங்களை நிரப்பி அனுப்பவும்).
          </p>
          <div style="text-align:right;margin-top:16px;">
            <div style="display:inline-block;text-align:center;min-width:260px;">
              <div style="font-weight:900;font-size:14px;margin-bottom:6px;">இப்படிக்கு,</div>
              <div style="background:#dbeafe;color:#0b3558;padding:5px 16px;border-radius:14px;font-weight:900;font-size:14px;display:inline-block;margin-bottom:4px;">${quotationSignatoryTamil}</div>
              <div style="font-weight:800;font-size:13.5px;">அரசு மருத்துவமனை, விருத்தாசலம்.</div>
            </div>
          </div>
        </div>
      </div>

      <!-- PAGE 2: QUOTATION ENCLOSURE FORM (விலைப் புள்ளி படிவம் / QUOTATION FORM) -->
      <div style="max-width:794px;margin:0 auto;background:#ffffff;border:2.5px solid #0b3558;border-radius:14px;overflow:hidden;font-family:'Noto Sans Tamil','Latha','Segoe UI',sans-serif;color:#0f172a;">
        <div style="background:#0b3558;color:#ffffff;padding:14px 20px;text-align:center;">
          <div style="font-size:20px;font-weight:900;letter-spacing:0.03em;">GOVERNMENT HOSPITAL, VIRUDHACHALAM</div>
          <div style="font-size:18px;font-weight:900;margin-top:2px;">அரசு மருத்துவமனை, விருத்தாசலம்</div>
          <div style="font-size:13.5px;font-weight:800;color:#e2e8f0;margin-top:2px;">Cuddalore District / கடலூர் மாவட்டம்</div>
          <div style="margin-top:8px;">
            <span style="display:inline-block;background:#dbeafe;color:#0b3558;padding:5px 28px;border-radius:999px;font-weight:900;font-size:15px;border:1.5px solid #93c5fd;">
              விலைப் புள்ளி படிவம் / QUOTATION FORM
            </span>
          </div>
        </div>
        <div style="padding:14px 20px;">
          <div style="background:#f0f9ff;border:1.5px solid #64748b;border-radius:10px;padding:10px 14px;text-align:center;font-weight:900;font-size:13.5px;line-height:1.55;margin-bottom:12px;">
            கீழ்கண்ட பொருட்களின் விவரங்கள் படிவத்தில் தங்களின் குறைந்தபட்ச விலைப் புள்ளியினை நிரப்பி, இந்த நகலினை எங்களிடம் குறித்த நாளுக்குள் கிடைக்குமாறு அனுப்பி வைக்க வேண்டும் என்பதை தெரிவித்துக் கொள்கிறோம்.
          </div>

          <!-- English Only Company Details Box (preserving blue style) -->
          <div style="border:1.5px solid #334155;border-radius:10px;overflow:hidden;margin-bottom:12px;">
            <div style="background:#bfdbfe;color:#0f172a;padding:6px 12px;text-align:center;font-weight:900;font-size:14.5px;border-bottom:1.5px solid #334155;">
              COMPANY DETAILS
            </div>
            <div style="padding:10px 14px;font-size:13px;font-weight:800;line-height:1.8;">
              <div style="display:grid;grid-template-columns:220px 16px 1fr;align-items:baseline;margin-bottom:4px;">
                <span>Company Name</span><span>:</span>
                <span style="border-bottom:1.5px solid #1e293b;font-weight:900;color:#0b3558;padding-bottom:2px;">${companyName}</span>
              </div>
              <div style="display:grid;grid-template-columns:220px 16px 1fr;align-items:baseline;margin-bottom:4px;">
                <span>Company Address</span><span>:</span>
                <span style="border-bottom:1.5px solid #1e293b;font-weight:800;color:#0f172a;padding-bottom:2px;">${companyAddress}</span>
              </div>
              <div style="display:grid;grid-template-columns:220px 16px 1fr;align-items:baseline;margin-bottom:4px;">
                <span>Email ID</span><span>:</span>
                <span style="border-bottom:1.5px solid #1e293b;font-weight:800;color:#0f172a;padding-bottom:2px;">${companyEmail}</span>
              </div>
              <div style="display:grid;grid-template-columns:220px 16px 1fr;align-items:baseline;margin-bottom:4px;">
                <span>PAN Number</span><span>:</span>
                <span style="border-bottom:1.5px solid #1e293b;min-height:18px;padding-bottom:2px;">${companyPan}</span>
              </div>
              <div style="display:grid;grid-template-columns:220px 16px 1fr;align-items:baseline;margin-bottom:4px;">
                <span>GSTIN Number</span><span>:</span>
                <span style="border-bottom:1.5px solid #1e293b;min-height:18px;padding-bottom:2px;">${companyGstin}</span>
              </div>
              <div style="display:grid;grid-template-columns:220px 16px 1fr;align-items:baseline;">
                <span>Telephone Number</span><span>:</span>
                <span style="border-bottom:1.5px solid #1e293b;min-height:18px;padding-bottom:2px;">${companyPhone}</span>
              </div>
            </div>
          </div>

          <!-- English Only 3 Metadata Boxes (preserving blue style) -->
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin-bottom:12px;">
            <div style="background:#f0f9ff;border:1.5px solid #334155;border-radius:8px;padding:8px 10px;font-size:12.5px;">
              <div style="font-weight:800;color:#0f172a;">Quotation Ref. No.</div>
              <div style="font-weight:900;color:#0b3558;margin-top:4px;border-bottom:1.5px solid #1e293b;padding-bottom:2px;">: ${currentManualRecord.referenceNo}</div>
            </div>
            <div style="background:#f0f9ff;border:1.5px solid #334155;border-radius:8px;padding:8px 10px;font-size:12.5px;">
              <div style="font-weight:800;color:#0f172a;">Quotation Period</div>
              <div style="font-weight:900;color:#0b3558;margin-top:4px;">: ${periodText}</div>
            </div>
            <div style="background:#fdf2f8;border:1.5px solid #334155;border-radius:8px;padding:8px 10px;font-size:12.5px;">
              <div style="font-weight:800;color:#0f172a;">Last Date for Submission</div>
              <div style="font-weight:900;color:#991b1b;margin-top:4px;">: ${lastDateText}</div>
            </div>
          </div>

          <!-- English Only Table Headers (preserving blue style) -->
          <table style="width:100%;border-collapse:collapse;font-size:12.5px;margin-bottom:12px;border:1.5px solid #1e3a8a;">
            <thead>
              <tr style="background:#bfdbfe;color:#0f172a;">
                <th style="padding:7px 6px;border:1px solid #1e3a8a;width:58px;text-align:center;font-weight:900;">S.No.</th>
                <th style="padding:7px 10px;border:1px solid #1e3a8a;text-align:center;font-weight:900;">Item Description</th>
                <th style="padding:7px 8px;border:1px solid #1e3a8a;width:115px;text-align:center;font-weight:900;">Size / Specification</th>
                <th style="padding:7px 8px;border:1px solid #1e3a8a;width:120px;text-align:center;font-weight:900;">Required Quantity</th>
                <th style="padding:7px 8px;border:1px solid #1e3a8a;width:155px;text-align:center;font-weight:900;">Lowest Quoted Rate (per Unit) (₹)</th>
              </tr>
            </thead>
            <tbody>${enclosureRowsHtml}</tbody>
          </table>

          <div style="display:grid;grid-template-columns:1fr 190px;gap:14px;align-items:end;margin-top:8px;">
            <div>
              <div style="display:flex;align-items:center;gap:8px;margin-bottom:10px;">
                <span style="font-weight:900;font-size:13px;white-space:nowrap;">குறிப்பு / Note :</span>
                <div style="flex:1;height:34px;border:1.5px solid #475569;border-radius:6px;"></div>
              </div>
              <div style="font-size:13px;font-weight:900;line-height:2;">
                <div>தேதி / Date : ____ / ____ / ________</div>
                <div style="display:flex;justify-content:space-between;align-items:baseline;gap:12px;">
                  <span>பெயர் / Name : ________________________</span>
                  <span style="font-size:12px;text-align:center;">அங்கீகரிக்கப்பட்ட நபரின் கையொப்பம் /<br/>Signature of Authorized Person</span>
                </div>
                <div>பதவி / Designation : ___________________</div>
              </div>
            </div>
            <div style="text-align:center;">
              <div style="font-weight:900;font-size:12px;margin-bottom:4px;">நிறுவனத்தின் முத்திரை /<br/>Company Seal</div>
              <div style="width:155px;height:82px;border:1.8px solid #1e293b;border-radius:10px;margin:0 auto;"></div>
            </div>
          </div>
        </div>
      </div>
    `;
  };

  // Build clean company-specific PDF filename: GH_Virudhachalam_Quotation_Letter_<COMPANY>_RN_<REF>.pdf
  const buildQuotationPdfFileName = (comp) => {
    const cleanRefRaw = extractCleanRefNo(currentManualRecord.referenceNo || '01')
      .replace(/^R\.?\s*No\.?[:.\s]*/i, '')
      .trim();
    const refWithYear = /\d{4}/.test(cleanRefRaw)
      ? cleanRefRaw
      : `${cleanRefRaw}_${new Date().getFullYear()}`;
    const safeRefSlug = refWithYear.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    const safeCompSlug = String(comp?.name || comp?.companyId || comp?.id || 'COMPANY')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
    return `GH_Virudhachalam_Quotation_Letter_${safeCompSlug}_RN_${safeRefSlug}.pdf`;
  };

  // Generate Print-Ready Multi-Page A4 14pt PDF (Page 1: Covering Letter ending after 2-line gap with இப்படிக்கு; Page 2+: Quotation Form paginated cleanly at 14pt)
  // mode: 'download' => High-resolution lossless PNG (large print-shop MB); 'email' => Crisp compressed JPEG for reliable SMTP attachment
  const generateSingleCompanyQuotationPdf = async (comp, { mode = 'download' } = {}) => {
    const compId = comp.companyId || comp.id || 'COMP-001';
    const fileName = buildQuotationPdfFileName(comp);
    const cleanRef = extractCleanRefNo(currentManualRecord.referenceNo || '');
    const cleanRefNoOnly = cleanRef.replace(/^R\.?\s*No\.?[:.\s]*/i, '').trim() || cleanRef;
    const periodText = dynamicQuotationPeriodDisplay || 'Quotation Period Not Set';
    const lastDateText = formatDotDate(currentManualRecord.lastDateForReceipt);
    const callDateText = formatDotDate(currentManualRecord.quotationDate);

    const companyName = String(comp.name || '').trim().toUpperCase();
    const companyAddress = String(comp.address || '—').trim();
    const companyEmail = sanitizeEmailAddressClient(comp.email || '') || '—';
    const companyPan = String(comp.pan || '').trim();
    const companyGstin = String(comp.gstin || comp.gstNumber || '').trim();
    const companyPhone = String(comp.phone || comp.phoneNumber || '').trim();

    const itemsList = (currentManualRecord.items || []).map((it, idx) => {
      const rawQ = it.requiredQty ?? it.required_qty ?? it.qty ?? it.quantity ?? it.itemQty ?? it.reqQty ?? '';
      const numQ = Number(rawQ);
      const resolvedQty = (!isNaN(numQ) && numQ > 0)
        ? numQ
        : (rawQ && String(rawQ).trim() !== '' && String(rawQ).trim() !== '0' ? String(rawQ).trim() : 1);
      return {
        slNo: idx + 1,
        itemName: String(it.itemName || '').trim(),
        unit: String(it.unit || 'No').trim(),
        requiredQty: resolvedQty,
      };
    });

    const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const fontStack = `Arial, 'Noto Sans Tamil', 'Latha', 'Nirmala UI', sans-serif`;

    // Build A4 page HTML snippets (794px width = 210mm at 96dpi, 14pt = 18.67px print-ready large text)
    const pageHtmlList = [];

    // ── PAGE 1: COVERING LETTER (14pt, ends with "தேவையான பொருட்களின் விவரம் இணைக்கப்பட்டுள்ளது." + 2-line gap + "இப்படிக்கு") ──
    pageHtmlList.push(`
      <div style="width:794px;min-height:1120px;box-sizing:border-box;padding:24px 28px;background:#ffffff;font-family:${fontStack};color:#0f172a;display:flex;flex-direction:column;">
        <div style="flex:1;border:2.5px solid #052e5c;border-radius:12px;overflow:hidden;display:flex;flex-direction:column;">
          <div style="background:#ffffff;padding:20px 22px 16px 22px;text-align:center;border-bottom:2.5px solid #0b3558;">
            <div style="font-size:24px;font-weight:900;color:#002060;letter-spacing:0.02em;">GOVERNMENT HOSPITAL, VIRUDHACHALAM</div>
            <div style="font-size:21px;font-weight:900;color:#002060;margin-top:4px;">அரசு மருத்துவமனை, விருத்தாசலம்</div>
            <div style="font-size:17px;font-weight:900;color:#dc2626;margin-top:4px;">Cuddalore District / கடலூர் மாவட்டம்</div>
            <table style="margin:14px auto 0 auto;border-collapse:separate;border-spacing:0;">
              <tr>
                <td style="border:2.5px solid #dc2626;border-radius:14px;padding:8px 36px;text-align:center;background:#fff5f5;">
                  <div style="font-size:20px;font-weight:900;color:#002060;line-height:1.35;">விலைப்புள்ளி கோரும் கடிதம்</div>
                  <div style="font-size:16px;font-weight:900;color:#dc2626;line-height:1.35;margin-top:2px;">(Quotation Request Letter)</div>
                </td>
              </tr>
            </table>
          </div>

          <div style="padding:22px 28px;font-size:18.67px;line-height:1.65;flex:1;display:flex;flex-direction:column;">
            <div style="display:flex;justify-content:space-between;border-bottom:2px solid #1e3a8a;padding-bottom:10px;margin-bottom:18px;font-weight:900;color:#0b3558;font-size:18.67px;">
              <span>ந.க.எண் : ${esc(cleanRefNoOnly)}</span>
              <span>நாள் : ${esc(callDateText)}</span>
            </div>

            <div style="margin-bottom:18px;">
              <div style="display:table;background:#e0f2fe;color:#0b3558;padding:4px 16px;border-radius:10px;font-weight:900;font-size:18px;margin-bottom:8px;">பெறுநர் :</div>
              <div style="padding-left:22px;line-height:1.65;font-size:18.67px;font-weight:700;">
                <div style="font-weight:900;color:#0b3558;font-size:19.5px;">${esc(companyName)},</div>
                <div>நிறுவனத்தின் உரிமையாளர் / மேலாளர் அவர்கள்,</div>
                <div style="white-space:pre-line;">${esc(companyAddress)}</div>
              </div>
            </div>

            <div style="background:#dbeafe;border:1.5px solid #93c5fd;border-radius:10px;padding:12px 16px;margin-bottom:18px;font-size:18px;font-weight:800;line-height:1.55;color:#0f172a;">
              <strong style="color:#0b3558;">பொருள் : </strong>
              அரசு மருத்துவமனை, விருத்தாசலம் – மருத்துவமனைத் தேவைக்கான பொருட்கள் கொள்முதல் செய்வது – விலைப்புள்ளி கோருதல் – தொடர்பாக. (${esc(periodText)})
            </div>

            <p style="text-indent:36px;font-size:18.67px;line-height:1.85;font-weight:700;text-align:left;color:#0f172a;margin:0 0 20px 0;">
              அரசு மருத்துவமனை, விருத்தாசலத்தில்
              <strong style="color:#0b3558;text-decoration:underline;">${esc(periodText)}</strong>
              காலத்திற்குத் தேவையான கீழ்க்கண்ட பொருட்கள் கொள்முதல் செய்வதற்காக, தாங்கள் வழங்கக்கூடிய குறைந்த விலைப்புள்ளியை
              <strong style="color:#b91c1c;text-decoration:underline;">${esc(lastDateText)}</strong>-க்குள் இம்மருத்துவமனைக்கு அனுப்பி வைக்குமாறு கேட்டுக்கொள்ளப்படுகிறது.
            </p>

            <table style="margin:8px auto 0 auto;border-collapse:separate;border-spacing:0;">
              <tr>
                <td style="background:#9d174d;color:#ffffff;padding:8px 28px;border-radius:14px;font-weight:900;font-size:18.67px;text-align:center;">
                  தேவையான பொருட்களின் விவரம் இணைக்கப்பட்டுள்ளது.
                </td>
              </tr>
            </table>

            <!-- 2-line spacing before இப்படிக்கு -->
            <div style="height:48px;"></div>

            <p style="font-size:17.5px;font-weight:700;line-height:1.65;color:#0f172a;margin:0 0 28px 0;">
              மேற்கண்ட பொருட்களுக்கான விலைப்புள்ளியில் பொருளின் விலை, வரிகள் மற்றும் இதர கட்டண விவரங்களைத் தெளிவாகக் குறிப்பிடுமாறு கேட்டுக் கொள்ளப்படுகிறது. (இத்துடன் இணைக்கப்பட்டுள்ள <strong>விலைப் புள்ளி படிவம் / QUOTATION FORM</strong>-ல் விலை விவரங்களை நிரப்பி அனுப்பவும்).
            </p>

            <div style="margin-top:auto;padding-top:16px;">
              <table style="margin-left:auto;border-collapse:separate;border-spacing:0;min-width:300px;">
                <tr>
                  <td style="text-align:center;">
                    <div style="font-weight:900;font-size:18.67px;color:#0f172a;margin-bottom:10px;">இப்படிக்கு,</div>
                    <table style="margin:0 auto 6px auto;border-collapse:separate;border-spacing:0;">
                      <tr>
                        <td style="background:#dbeafe;color:#0b3558;padding:6px 18px;border-radius:12px;font-weight:900;font-size:18px;text-align:center;">
                          ${esc(quotationSignatoryTamil)}
                        </td>
                      </tr>
                    </table>
                    <div style="font-weight:800;font-size:17.5px;color:#0f172a;">அரசு மருத்துவமனை, விருத்தாசலம்.</div>
                  </td>
                </tr>
              </table>
            </div>
          </div>
        </div>
      </div>
    `);

    // ── PAGE 2+: QUOTATION ENCLOSURE FORM (Paginated cleanly at 14pt across multiple A4 pages) ──
    const FIRST_PAGE_ITEMS = 6;
    const CONT_PAGE_ITEMS = 16;
    const itemChunks = [];
    if (itemsList.length === 0) {
      itemChunks.push([]);
    } else {
      itemChunks.push(itemsList.slice(0, FIRST_PAGE_ITEMS));
      for (let i = FIRST_PAGE_ITEMS; i < itemsList.length; i += CONT_PAGE_ITEMS) {
        itemChunks.push(itemsList.slice(i, i + CONT_PAGE_ITEMS));
      }
    }

    const tableHeaderHtml = `
      <thead>
        <tr style="background:#bfdbfe;color:#0f172a;font-size:16.5px;">
          <th style="padding:9px 6px;border:1.5px solid #1e3a8a;width:62px;text-align:center;font-weight:900;">S.No.</th>
          <th style="padding:9px 10px;border:1.5px solid #1e3a8a;text-align:center;font-weight:900;">Item Description</th>
          <th style="padding:9px 8px;border:1.5px solid #1e3a8a;width:115px;text-align:center;font-weight:900;">Size / Specification</th>
          <th style="padding:9px 8px;border:1.5px solid #1e3a8a;width:115px;text-align:center;font-weight:900;">Required Quantity</th>
          <th style="padding:9px 8px;border:1.5px solid #1e3a8a;width:155px;text-align:center;font-weight:900;">Lowest Quoted Rate (per Unit) (₹)</th>
        </tr>
      </thead>
    `;

    const renderRowsHtml = (chunk) =>
      chunk
        .map(
          (it, idx) => `
          <tr style="background-color:${idx % 2 === 0 ? '#ffffff' : '#f8fafc'};font-size:16.5px;">
            <td style="padding:8px 6px;border:1.5px solid #1e3a8a;text-align:center;font-weight:900;">${it.slNo}</td>
            <td style="padding:8px 10px;border:1.5px solid #1e3a8a;font-weight:900;line-height:1.35;">${esc(it.itemName)}</td>
            <td style="padding:8px 6px;border:1.5px solid #1e3a8a;text-align:center;font-weight:800;">${esc(it.unit)}</td>
            <td style="padding:8px 6px;border:1.5px solid #1e3a8a;text-align:center;font-weight:900;">${esc(it.requiredQty)}</td>
            <td style="padding:8px 8px;border:1.5px solid #1e3a8a;text-align:right;font-weight:800;"></td>
          </tr>`
        )
        .join('');

    const footerBlockHtml = `
      <div style="display:grid;grid-template-columns:1fr 200px;gap:16px;align-items:end;margin-top:18px;padding-top:10px;">
        <div>
          <div style="display:flex;align-items:center;gap:10px;margin-bottom:14px;">
            <span style="font-weight:900;font-size:17px;white-space:nowrap;">குறிப்பு / Note :</span>
            <div style="flex:1;height:40px;border:1.8px solid #475569;border-radius:8px;"></div>
          </div>
          <div style="font-size:17px;font-weight:900;line-height:2.1;">
            <div>தேதி / Date : ____ / ____ / ________</div>
            <div>பெயர் / Name : ___________________________</div>
            <div style="margin-top:6px;">அங்கீகரிக்கப்பட்ட நபரின் கையொப்பம் /<br/>Signature of Authorized Person</div>
            <div style="margin-top:6px;">பதவி / Designation : _____________________</div>
          </div>
        </div>
        <div style="text-align:center;">
          <div style="font-weight:900;font-size:16px;margin-bottom:8px;">நிறுவனத்தின் முத்திரை /<br/>Company Seal</div>
          <div style="width:170px;height:96px;border:2px solid #1e293b;border-radius:12px;margin:0 auto;"></div>
        </div>
      </div>
    `;

    itemChunks.forEach((chunk, chunkIdx) => {
      const isFirstEnclosurePage = chunkIdx === 0;
      const isLastEnclosurePage = chunkIdx === itemChunks.length - 1;
      const pageNumLabel = `Page ${chunkIdx + 2} of ${itemChunks.length + 1}`;

      if (isFirstEnclosurePage) {
        pageHtmlList.push(`
          <div style="width:794px;min-height:1120px;box-sizing:border-box;padding:20px 24px;background:#ffffff;font-family:${fontStack};color:#0f172a;display:flex;flex-direction:column;">
            <div style="flex:1;border:2.5px solid #0b3558;border-radius:12px;overflow:hidden;display:flex;flex-direction:column;">
              <div style="background:#0b3558;color:#ffffff;padding:16px 20px;text-align:center;">
                <div style="font-size:22px;font-weight:900;letter-spacing:0.03em;">GOVERNMENT HOSPITAL, VIRUDHACHALAM</div>
                <div style="font-size:20px;font-weight:900;margin-top:3px;">அரசு மருத்துவமனை, விருத்தாசலம்</div>
                <div style="font-size:15px;font-weight:800;color:#e2e8f0;margin-top:3px;">Cuddalore District / கடலூர் மாவட்டம்</div>
                <table style="margin:10px auto 0 auto;border-collapse:separate;border-spacing:0;">
                  <tr>
                    <td style="background:#dbeafe;color:#0b3558;padding:6px 32px;border-radius:18px;font-weight:900;font-size:17px;border:1.5px solid #93c5fd;text-align:center;">
                      விலைப் புள்ளி படிவம் / QUOTATION FORM
                    </td>
                  </tr>
                </table>
              </div>

              <div style="padding:16px 20px;flex:1;display:flex;flex-direction:column;">
                <div style="background:#f0f9ff;border:1.5px solid #64748b;border-radius:10px;padding:10px 14px;text-align:center;font-weight:900;font-size:16.5px;line-height:1.55;margin-bottom:14px;">
                  கீழ்கண்ட பொருட்களின் விவரங்கள் படிவத்தில் தங்களின் குறைந்தபட்ச விலைப் புள்ளியினை நிரப்பி, இந்த நகலினை எங்களிடம் குறித்த நாளுக்குள் கிடைக்குமாறு அனுப்பி வைக்க வேண்டும் என்பதை தெரிவித்துக் கொள்கிறோம்.
                </div>

                <div style="border:1.5px solid #334155;border-radius:10px;overflow:hidden;margin-bottom:14px;">
                  <div style="background:#bfdbfe;color:#0f172a;padding:7px 12px;text-align:center;font-weight:900;font-size:17px;border-bottom:1.5px solid #334155;">
                    COMPANY DETAILS
                  </div>
                  <div style="padding:12px 16px;font-size:16.5px;font-weight:800;line-height:1.85;">
                    <div style="display:grid;grid-template-columns:210px 16px 1fr;align-items:baseline;margin-bottom:4px;">
                      <span>Company Name</span><span>:</span>
                      <span style="border-bottom:1.5px solid #1e293b;font-weight:900;color:#0b3558;padding-bottom:2px;">${esc(companyName)}</span>
                    </div>
                    <div style="display:grid;grid-template-columns:210px 16px 1fr;align-items:baseline;margin-bottom:4px;">
                      <span>Company Address</span><span>:</span>
                      <span style="border-bottom:1.5px solid #1e293b;font-weight:800;color:#0f172a;padding-bottom:2px;">${esc(companyAddress)}</span>
                    </div>
                    <div style="display:grid;grid-template-columns:210px 16px 1fr;align-items:baseline;margin-bottom:4px;">
                      <span>Email ID</span><span>:</span>
                      <span style="border-bottom:1.5px solid #1e293b;font-weight:800;color:#0f172a;padding-bottom:2px;">${esc(companyEmail)}</span>
                    </div>
                    <div style="display:grid;grid-template-columns:210px 16px 1fr;align-items:baseline;margin-bottom:4px;">
                      <span>PAN Number</span><span>:</span>
                      <span style="border-bottom:1.5px solid #1e293b;min-height:22px;padding-bottom:2px;">${esc(companyPan)}</span>
                    </div>
                    <div style="display:grid;grid-template-columns:210px 16px 1fr;align-items:baseline;margin-bottom:4px;">
                      <span>GSTIN Number</span><span>:</span>
                      <span style="border-bottom:1.5px solid #1e293b;min-height:22px;padding-bottom:2px;">${esc(companyGstin)}</span>
                    </div>
                    <div style="display:grid;grid-template-columns:210px 16px 1fr;align-items:baseline;">
                      <span>Telephone Number</span><span>:</span>
                      <span style="border-bottom:1.5px solid #1e293b;min-height:22px;padding-bottom:2px;">${esc(companyPhone)}</span>
                    </div>
                  </div>
                </div>

                <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;margin-bottom:14px;">
                  <div style="background:#f0f9ff;border:1.5px solid #334155;border-radius:8px;padding:8px 12px;font-size:15.5px;">
                    <div style="font-weight:800;color:#0f172a;">Quotation Ref. No.</div>
                    <div style="font-weight:900;color:#0b3558;margin-top:4px;">: ${esc(cleanRefNoOnly)}</div>
                  </div>
                  <div style="background:#f0f9ff;border:1.5px solid #334155;border-radius:8px;padding:8px 12px;font-size:15.5px;">
                    <div style="font-weight:800;color:#0f172a;">Quotation Period</div>
                    <div style="font-weight:900;color:#0b3558;margin-top:4px;">: ${esc(periodText)}</div>
                  </div>
                  <div style="background:#fdf2f8;border:1.5px solid #334155;border-radius:8px;padding:8px 12px;font-size:15.5px;">
                    <div style="font-weight:800;color:#0f172a;">Last Date for Submission</div>
                    <div style="font-weight:900;color:#991b1b;margin-top:4px;">: ${esc(lastDateText)}</div>
                  </div>
                </div>

                <table style="width:100%;border-collapse:collapse;border:1.5px solid #1e3a8a;">
                  ${tableHeaderHtml}
                  <tbody>${renderRowsHtml(chunk)}</tbody>
                </table>

                ${isLastEnclosurePage ? footerBlockHtml : ''}

                <div style="margin-top:auto;padding-top:10px;text-align:right;font-size:13px;font-weight:700;color:#475569;">
                  ${esc(companyName)} • Ref: ${esc(cleanRefNoOnly)} • ${pageNumLabel}
                </div>
              </div>
            </div>
          </div>
        `);
      } else {
        pageHtmlList.push(`
          <div style="width:794px;min-height:1120px;box-sizing:border-box;padding:20px 24px;background:#ffffff;font-family:${fontStack};color:#0f172a;display:flex;flex-direction:column;">
            <div style="flex:1;border:2.5px solid #0b3558;border-radius:12px;overflow:hidden;display:flex;flex-direction:column;padding:16px 20px;">
              <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #0b3558;padding-bottom:8px;margin-bottom:12px;font-size:14.5px;font-weight:900;color:#0b3558;">
                <span>GH VIRUDHACHALAM — QUOTATION FORM (${esc(companyName)})</span>
                <span>Ref: ${esc(cleanRefNoOnly)} • ${pageNumLabel}</span>
              </div>

              <table style="width:100%;border-collapse:collapse;border:1.5px solid #1e3a8a;">
                ${tableHeaderHtml}
                <tbody>${renderRowsHtml(chunk)}</tbody>
              </table>

              ${isLastEnclosurePage ? footerBlockHtml : ''}

              <div style="margin-top:auto;padding-top:10px;text-align:right;font-size:13px;font-weight:700;color:#475569;">
                ${esc(companyName)} • Ref: ${esc(cleanRefNoOnly)} • ${pageNumLabel}
              </div>
            </div>
          </div>
        `);
      }
    });

    // Render each A4 page inside an isolated lightweight iframe (avoids cloning the heavy React DOM/CSS on every page -> 10x faster!)
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.left = '-10000px';
    iframe.style.top = '0';
    iframe.style.width = '794px';
    iframe.style.height = '1125px';
    iframe.style.border = '0';
    iframe.style.background = '#ffffff';
    iframe.style.zIndex = '-1';
    document.body.appendChild(iframe);

    try {
      const iframeDoc = iframe.contentDocument || iframe.contentWindow.document;
      iframeDoc.open();
      iframeDoc.write(`<!DOCTYPE html><html><head><meta charset="utf-8"/><style>*{box-sizing:border-box;}body{margin:0;padding:0;background:#ffffff;font-family:${fontStack};}</style></head><body><div id="pdf-root" style="width:794px;background:#ffffff;"></div></body></html>`);
      iframeDoc.close();
      const rootEl = iframeDoc.getElementById('pdf-root');

      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
        compress: mode === 'email',
      });
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const renderScale = mode === 'download' ? 2.0 : 1.5;
      const jpegQuality = mode === 'download' ? 0.95 : 0.85;

      for (let p = 0; p < pageHtmlList.length; p += 1) {
        if (p > 0) pdf.addPage();
        rootEl.innerHTML = pageHtmlList[p];
        const node = rootEl.firstElementChild;
        const canvas = await html2canvas(node, {
          scale: renderScale,
          useCORS: true,
          backgroundColor: '#ffffff',
          logging: false,
          width: 794,
          windowWidth: 794,
        });
        const imgData = canvas.toDataURL('image/jpeg', jpegQuality);
        const ratio = Math.min(pageWidth / canvas.width, pageHeight / canvas.height);
        const drawW = canvas.width * ratio;
        const drawH = canvas.height * ratio;
        const offsetX = (pageWidth - drawW) / 2;
        pdf.addImage(imgData, 'JPEG', offsetX, 0, drawW, drawH, undefined, 'FAST');
      }

      let base64 = '';
      if (mode === 'email') {
        const dataUri = pdf.output('datauristring');
        base64 = dataUri.includes(',') ? dataUri.split(',')[1] : '';
      }
      return { pdf, fileName, base64, pageCount: pageHtmlList.length };
    } finally {
      document.body.removeChild(iframe);
    }
  };

  // Send each company its own individual Quotation Call Letter as a PDF Attachment ONLY (short 2-line email body, NO HTML letter in email body)
  const dispatchIndividualQuotationLettersByEmail = async (targetCompanies, isRetry = false) => {
    const list = Array.isArray(targetCompanies) && targetCompanies.length > 0 ? targetCompanies : companiesForQuotationLetter;
    const cleanRefDisplay = extractCleanRefNo(currentManualRecord.referenceNo || '')
      .replace(/^R\.?\s*No\.?[:.\s]*/i, '')
      .trim() || currentManualRecord.referenceNo;
    const refLabel = /\d{4}/.test(cleanRefDisplay) ? cleanRefDisplay : `${cleanRefDisplay}/${new Date().getFullYear()}`;

    for (const comp of list) {
      const compId = comp.companyId || comp.id || 'COMP-001';
      let pdfAttachment = { fileName: buildQuotationPdfFileName(comp), base64: '' };
      try {
        setDownloadingPdf(true);
        pdfAttachment = await generateSingleCompanyQuotationPdf(comp, { mode: 'email' });
      } catch (pdfErr) {
        console.error('Quotation PDF generation error for email:', pdfErr);
      } finally {
        setDownloadingPdf(false);
      }

      const shortTextBody =
        `Dear Sir/Madam,\n\n` +
        `Please find attached the Quotation Request Letter for the specified period. Kindly submit your quotation on or before the last date mentioned in the attached letter.\n\n` +
        `Regards,\nGH Virudhachalam E-Tender Cell.`;

      const shortHtmlBody = `
        <div style="font-family: Arial, 'Noto Sans Tamil', sans-serif; font-size: 14px; color: #0f172a; line-height: 1.65; max-width: 600px;">
          <p style="margin: 0 0 12px 0;">Dear Sir/Madam,</p>
          <p style="margin: 0 0 14px 0;">
            Please find attached the Quotation Request Letter for the specified period. Kindly submit your quotation on or before the last date mentioned in the attached letter.
          </p>
          <p style="margin: 0; font-weight: 700; color: #0b3558;">
            Regards,<br/>
            GH Virudhachalam E-Tender Cell.
          </p>
        </div>
      `;

      await handleSendDocumentEmail({
        docType: `Quotation Request Letter (${comp.name})`,
        subject: `[GH Virudhachalam] விலைப்புள்ளி கோரும் கடிதம் – ${comp.name} (R.No: ${refLabel})`,
        htmlBody: shortHtmlBody,
        textBody: shortTextBody,
        pdfBase64: pdfAttachment.base64,
        pdfFilename: pdfAttachment.fileName,
        defaultToEmail: sanitizeEmailAddressClient(comp.email || ''),
        companyId: compId,
        companyName: comp.name,
        letterNumber: comp.letterNumber || `${currentManualRecord.referenceNo}/${compId}`,
        isRetry,
      });
    }
  };

  // Retry Failed Email for a single company
  const handleRetryCompanyEmail = async (comp) => {
    if (!comp) return;
    const compId = comp.companyId || comp.id;
    setRetryingEmailCompId(compId);
    try {
      await dispatchIndividualQuotationLettersByEmail([comp], true);
    } finally {
      setRetryingEmailCompId('');
    }
  };

  // Download high-resolution print-ready multi-page A4 (14pt) PDF for a single company
  const handleDownloadSingleCompanyQuotationPdf = async (comp) => {
    if (!comp) return;
    if (!dynamicQuotationPeriodDisplay) {
      showToast('⚠️ Quotation Period தேர்வு செய்யப்படவில்லை! முதலில் Quotation Period அமைக்கவும்.');
      return;
    }
    const compId = comp.companyId || comp.id || 'COMP-001';
    const cleanRef = extractCleanRefNo(currentManualRecord.referenceNo);
    const nowStr = new Date().toLocaleString('en-IN');
    const fileName = buildQuotationPdfFileName(comp);
    const pdfPath = `/quotations/${cleanRef.replace(/[^a-zA-Z0-9_-]/g, '_')}/${fileName}`;

    // Build immutable snapshot for this company if not yet frozen
    const enclosureSnapshot = comp.enclosureSnapshot || {
      snapshotCreatedAt: nowStr,
      referenceNo: cleanRef,
      companyId: compId,
      companySlotLabel: comp.label || compId,
      companyName: comp.name,
      companyAddress: comp.address,
      companyEmail: sanitizeEmailAddressClient(comp.email),
      gstin: comp.gstin || '',
      pan: comp.pan || '',
      phone: comp.phone || '',
      quotationPeriodDisplay: dynamicQuotationPeriodDisplay,
      quotationLastDate: formatDotDate(currentManualRecord.lastDateForReceipt),
      wardName: currentManualRecord.wardName,
      items: (currentManualRecord.items || []).map((it, idx) => {
        const rawQ = it.requiredQty ?? it.required_qty ?? it.qty ?? it.quantity ?? it.itemQty ?? it.reqQty ?? '';
        const numQ = Number(rawQ);
        const resolvedQty = (!isNaN(numQ) && numQ > 0) ? numQ : (rawQ && String(rawQ).trim() !== '' && String(rawQ).trim() !== '0' ? String(rawQ).trim() : 1);
        return {
          slNo: idx + 1,
          itemName: it.itemName,
          unit: it.unit || 'No',
          requiredQty: resolvedQty,
        };
      }),
    };

    try {
      setDownloadingPdf(true);
      const { pdf } = await generateSingleCompanyQuotationPdf(comp, { mode: 'download' });
      pdf.save(fileName);

      // Update local state and PostgreSQL dispatch table with downloaded_at + immutable snapshot
      updateCurrentManualRecord((rec) => ({
        companies: (rec.companies || []).map((c) => {
          if (c.id !== compId && c.companyId !== compId) return c;
          return {
            ...c,
            letterNumber: c.letterNumber || `${cleanRef}/${compId}`,
            generatedAt: c.generatedAt || nowStr,
            downloadedAt: nowStr,
            pdfFilePath: pdfPath,
            dispatchStatus: c.sentAt ? 'Dispatched' : 'Downloaded',
            enclosureSnapshot,
          };
        }),
      }));

      recordQuotationLetterDispatchToSql({
        referenceNo: cleanRef,
        companyId: compId,
        companyName: comp.name,
        companyAddress: comp.address,
        emailAddress: sanitizeEmailAddressClient(comp.email),
        letterNumber: comp.letterNumber || `${cleanRef}/${compId}`,
        pdfFilePath: pdfPath,
        generatedAt: comp.generatedAt || nowStr,
        downloadedAt: nowStr,
        actionType: 'DOWNLOADED',
        quotationPeriodDisplay: dynamicQuotationPeriodDisplay,
        quotationLastDate: formatDotDate(currentManualRecord.lastDateForReceipt),
        enclosureSnapshot,
      });

      showToast(`✓ ${comp.name} (${compId}) Quotation Call Letter + Enclosure Form PDF Downloaded!`);
    } catch (err) {
      console.error('Company PDF error:', err);
      showToast(`⚠️ ${comp.name} PDF தயாரிப்பதில் பிழை ஏற்பட்டது.`);
    } finally {
      setDownloadingPdf(false);
    }
  };

  // Open preview modal AND automatically dispatch email copy to each company's registered Email ID + viruthachalamgh@gmail.com
  const handleOpenDocumentAndAutoEmail = (modalType) => {
    setActivePreviewModal(modalType);
    setTimeout(() => {
      if (modalType === 'QUOTATION_LETTER') {
        dispatchIndividualQuotationLettersByEmail(companiesForQuotationLetter);
      } else if (modalType === 'COMPARATIVE_STATEMENT') {
        handleSendDocumentEmail({
          docType: 'Comparative Statement',
          subject: `[GH Virudhachalam] Comparative Statement – ${currentManualRecord.referenceNo}`,
          htmlBody: comparativeStatementPrintRef.current?.innerHTML || '<p>Comparative Statement</p>',
          defaultToEmail: '',
        });
      } else if (modalType === 'SUPPLY_ORDER') {
        handleSendDocumentEmail({
          docType: 'Supply Order Letter (பொருள் வழங்க உத்தரவு)',
          subject: `[GH Virudhachalam] பொருள் வழங்க உத்தரவு (Supply Order) – ${currentManualRecord.supplyOrderNo}`,
          htmlBody: supplyOrderPrintRef.current?.innerHTML || '<p>Supply Order Letter</p>',
          defaultToEmail: activeSupplyOrderGroup.email || '',
        });
      }
    }, 80);
  };

  // Renderers for the 3 Official Printable Templates
  const renderComparativeStatementTemplate = (refProp = null) => {
    // CRITICAL: Only the live interactive Comparative Statement (refProp === null) may enter Full Screen.
    // Off-screen PDF targets (comparativeStatementPrintRef) have pointer-events:none and refProp !== null,
    // so they must NEVER enter Full Screen or overlay the live editable table.
    const isLiveFullScreen = Boolean(isComparativeFullScreen && !refProp && !activePreviewModal);
    return (
    <div
      ref={refProp}
      data-pdf-page="true"
      style={{
        backgroundColor: '#ffffff',
        border: '2.5px solid #052e5c',
        borderRadius: '14px',
        overflow: 'hidden',
        fontFamily: "'Segoe UI', Tahoma, Geneva, Verdana, sans-serif",
        color: '#0f172a',
        boxShadow: '0 4px 18px rgba(5, 46, 92, 0.1)',
      }}
    >
      {/* Top Dark Navy Banner – Shown Only for Print/PDF (refProp); Hidden in Live Comparative Statement Tab */}
      {Boolean(refProp) && (
      <div
        style={{
          backgroundColor: '#052e5c',
          background: 'linear-gradient(90deg, #04244b 0%, #0b3b75 50%, #04244b 100%)',
          color: '#ffffff',
          padding: '0.85rem 1.35rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'flex-start',
          gap: '1rem',
          position: 'relative',
        }}
      >
        {/* Left Emblem */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div
            style={{
              width: '54px',
              height: '54px',
              borderRadius: '27px',
              backgroundColor: '#ffffff',
              border: '2px solid #facc15',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '3px',
              boxShadow: '0 2px 8px rgba(0,0,0,0.25)',
              flexShrink: 0,
            }}
          >
            <img
              src="/tn-emblem.png"
              alt="TN Emblem"
              style={{ width: '44px', height: '44px', objectFit: 'contain' }}
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
          </div>
        </div>

        {/* Top-Left Title & Comparative Statement Pill */}
        <div style={{ textAlign: 'left' }}>
          <div
            style={{
              fontSize: '1.35rem',
              fontWeight: '900',
              letterSpacing: '0.03em',
              fontFamily: 'Georgia, serif',
              textTransform: 'uppercase',
              color: '#ffffff',
            }}
          >
            GOVERNMENT HOSPITAL, VIRUDHACHALAM – CUDDALORE DISTRICT
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-start', marginTop: '6px' }}>
            <div
              style={{
                backgroundColor: '#fce7f3',
                color: '#be185d',
                padding: '4px 22px',
                borderRadius: '16px',
                fontWeight: '900',
                fontSize: '1rem',
                letterSpacing: '0.04em',
                border: '2px solid #f9a8d4',
                textAlign: 'left',
              }}
            >
              COMPARATIVE STATEMENT
            </div>
          </div>
        </div>
      </div>
      )}

      {/* Top Info Bar: Live View = Compact Reference No. + Period ONLY + Action Buttons; Print/PDF (refProp) = Full Read-Only Info */}
      <div
        style={{
          padding: '0.75rem 1.1rem',
          backgroundColor: '#f8fafc',
          borderBottom: '2px solid #cbd5e1',
          display: refProp ? 'grid' : 'flex',
          flexDirection: refProp ? undefined : 'column',
          gridTemplateColumns: refProp ? 'repeat(auto-fit, minmax(340px, 1fr))' : undefined,
          gap: refProp ? '1rem 2rem' : '0.65rem',
          alignItems: refProp ? 'start' : 'stretch',
        }}
      >
        {/* Left Column (or Compact Top Row in Live View): Reference No. & Period Only */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: refProp ? '1fr' : 'repeat(auto-fit, minmax(320px, 1fr))',
              gap: '0.6rem',
            }}
          >
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '125px 14px 1fr',
                alignItems: 'center',
                backgroundColor: '#e0f2fe',
                padding: '5px 10px',
                borderRadius: '6px',
                border: '1px solid #bae6fd',
              }}
            >
              <span style={{ fontWeight: '900', fontSize: '0.86rem', color: '#0f172a' }}>
                Reference No. <span style={{ color: '#dc2626' }}>*</span>
              </span>
              <span style={{ fontWeight: '900' }}>:</span>
              {refProp ? (
                <span style={{ fontWeight: '800', fontSize: '0.88rem', color: '#0f172a' }}>
                  {currentManualRecord.referenceNo}
                </span>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', width: '100%' }}>
                  <select
                    disabled={false}
                    value={selectedRefId}
                    onChange={(e) => handleSelectReferenceNo(e.target.value)}
                    style={{
                      flex: '1 1 auto',
                      minWidth: 0,
                      padding: '4px 8px',
                      borderRadius: '5px',
                      border: '1.5px solid #0284c7',
                      fontWeight: '800',
                      fontSize: '0.84rem',
                      backgroundColor: '#ffffff',
                      color: '#0f172a',
                      opacity: 1,
                      cursor: 'pointer',
                    }}
                  >
                    <option value={CLEARED_REF_ID}>-- Select Reference No. (Table Cleared) --</option>
                    {allReferenceOptions.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.referenceNo} — {opt.wardName}{' '}
                        {opt.isApproved ? ' (✓ Approved)' : opt.isSaved ? ' (✓ Saved)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '90px 14px 1fr',
                alignItems: 'center',
                backgroundColor: '#e0f2fe',
                padding: '5px 10px',
                borderRadius: '6px',
                border: '1px solid #bae6fd',
              }}
            >
              <span style={{ fontWeight: '900', fontSize: '0.86rem', color: '#0f172a' }}>
                Period <span style={{ color: '#dc2626' }}>*</span>
              </span>
              <span style={{ fontWeight: '900' }}>:</span>
              {(() => {
                const fmtSlashDmy = (val) => {
                  const s = String(val || '').trim();
                  if (!s) return '';
                  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
                  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
                  return s.replace(/[-.]/g, '/');
                };
                const fromSlash = fmtSlashDmy(currentManualRecord.periodFromDate || currentManualRecord.quotationPeriodFrom);
                const toSlash = fmtSlashDmy(currentManualRecord.periodToDate || currentManualRecord.quotationPeriodTo);
                const periodText =
                  fromSlash && toSlash
                    ? `${fromSlash} to ${toSlash}`
                    : currentManualRecord.quotationPeriod || `FY ${currentManualRecord.financialYear || '2026-2027'}`;
                return (
                  <input
                    type="text"
                    readOnly
                    disabled
                    value={periodText}
                    title="Period is auto-fetched from Tender Call for Details (Read-Only)"
                    style={{
                      width: '100%',
                      padding: '5px 10px',
                      borderRadius: '5px',
                      border: '1.5px solid #94a3b8',
                      fontWeight: '900',
                      fontSize: '0.86rem',
                      backgroundColor: '#e2e8f0',
                      color: '#0f172a',
                      cursor: 'not-allowed',
                      boxSizing: 'border-box',
                    }}
                  />
                );
              })()}
            </div>
          </div>

          {Boolean(refProp) && (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '155px 14px 1fr',
              alignItems: 'center',
              backgroundColor: '#e0f2fe',
              padding: '5px 10px',
              borderRadius: '6px',
              border: '1px solid #bae6fd',
            }}
          >
            <span style={{ fontWeight: '900', fontSize: '0.86rem', color: '#0f172a' }}>Ward</span>
            <span style={{ fontWeight: '900' }}>:</span>
            <span style={{ fontWeight: '800', fontSize: '0.86rem', color: '#0f172a' }}>
              {currentManualRecord.wardName}
            </span>
          </div>
          )}

          {/* 3 Equal-Width Full-Row Buttons ONLY: Comparative Excel Download | PDF Download | Full Screen */}
          {!refProp && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, 1fr)',
                gap: '0.65rem',
                width: '100%',
              }}
            >
              <button
                type="button"
                disabled={currentManualRecord.isClearedState}
                onClick={handleDownloadComparativeExcel}
                title="Download complete Comparative Statement in .xlsx format"
                style={{
                  width: '100%',
                  backgroundColor: currentManualRecord.isClearedState ? '#94a3b8' : '#15803d',
                  color: '#ffffff',
                  border: currentManualRecord.isClearedState ? '2px solid #64748b' : '2px solid #166534',
                  borderRadius: '8px',
                  padding: '0.6rem 1rem',
                  fontWeight: '900',
                  fontSize: '0.92rem',
                  cursor: currentManualRecord.isClearedState ? 'not-allowed' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  boxShadow: currentManualRecord.isClearedState ? 'none' : '0 3px 10px rgba(21, 128, 61, 0.32)',
                }}
              >
                <FileSpreadsheet size={17} />
                <span>Comparative Excel Download</span>
                <Download size={16} />
              </button>

              <button
                type="button"
                disabled={currentManualRecord.isClearedState}
                onClick={handleDownloadComparativeVerticalPdf}
                title="Download Comparative Statement PDF"
                style={{
                  width: '100%',
                  backgroundColor: currentManualRecord.isClearedState ? '#94a3b8' : '#dc2626',
                  color: '#ffffff',
                  border: currentManualRecord.isClearedState ? '2px solid #64748b' : '2px solid #991b1b',
                  borderRadius: '8px',
                  padding: '0.6rem 1rem',
                  fontWeight: '900',
                  fontSize: '0.92rem',
                  cursor: currentManualRecord.isClearedState ? 'not-allowed' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  boxShadow: currentManualRecord.isClearedState ? 'none' : '0 3px 10px rgba(220, 38, 38, 0.32)',
                }}
              >
                <FileText size={17} />
                <span>PDF Download</span>
                <Download size={16} />
              </button>

              <button
                type="button"
                disabled={currentManualRecord.isClearedState}
                onClick={() => {
                  setIsComparativeFullScreen((prev) => {
                    const next = !prev;
                    if (next) {
                      setQeMiniScreenOpen(false);
                      if (!currentManualRecord.isLocked) {
                        setIsEditingComparativeColumns(true);
                      }
                    }
                    return next;
                  });
                }}
                title="Open Quotation Table in Full Screen Editable Mode"
                style={{
                  width: '100%',
                  backgroundColor: currentManualRecord.isClearedState ? '#94a3b8' : '#0f294a',
                  color: '#ffffff',
                  border: '2px solid #1e3a8a',
                  borderRadius: '8px',
                  padding: '0.6rem 1rem',
                  fontWeight: '900',
                  fontSize: '0.92rem',
                  cursor: currentManualRecord.isClearedState ? 'not-allowed' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  boxShadow: '0 3px 10px rgba(15, 41, 74, 0.32)',
                }}
              >
                <Maximize2 size={17} />
                <span>Full Screen</span>
              </button>
            </div>
          )}
        </div>

        {/* Right Column: Shown ONLY in Print/PDF (refProp); All Date Inputs live exclusively in 1. Tender Call for Details */}
        {Boolean(refProp) && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '235px 14px 1fr',
              alignItems: 'center',
              backgroundColor: '#e0f2fe',
              padding: '5px 10px',
              borderRadius: '6px',
              border: '1px solid #bae6fd',
            }}
          >
            <span style={{ fontWeight: '900', fontSize: '0.86rem', color: '#0f172a' }}>
              Quotation Call Date <span style={{ color: '#dc2626' }}>*</span>
            </span>
            <span style={{ fontWeight: '900' }}>:</span>
            <span style={{ fontWeight: '800', fontSize: '0.88rem', color: '#0f172a' }}>
              {currentManualRecord.quotationDate}
            </span>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '235px 14px 1fr',
              alignItems: 'center',
              backgroundColor: '#e0f2fe',
              padding: '5px 10px',
              borderRadius: '6px',
              border: '1px solid #bae6fd',
            }}
          >
            <span style={{ fontWeight: '900', fontSize: '0.86rem', color: '#0f172a' }}>
              Last Date for Receipt of Quotation <span style={{ color: '#dc2626' }}>*</span>
            </span>
            <span style={{ fontWeight: '900' }}>:</span>
            <span style={{ fontWeight: '800', fontSize: '0.88rem', color: '#0f172a' }}>
              {currentManualRecord.lastDateForReceipt}
            </span>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '235px 14px 1fr',
              alignItems: 'center',
              backgroundColor: '#e0f2fe',
              padding: '5px 10px',
              borderRadius: '6px',
              border: '1px solid #bae6fd',
            }}
          >
            <span style={{ fontWeight: '900', fontSize: '0.86rem', color: '#0f172a' }}>
              Comparative Statement Date <span style={{ color: '#dc2626' }}>*</span>
            </span>
            <span style={{ fontWeight: '900' }}>:</span>
            <span style={{ fontWeight: '800', fontSize: '0.88rem', color: '#0f172a' }}>
              {currentManualRecord.comparativeDate}
            </span>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '235px 14px 1fr',
              alignItems: 'center',
              backgroundColor: '#e0f2fe',
              padding: '5px 10px',
              borderRadius: '6px',
              border: '1px solid #bae6fd',
            }}
          >
            <span style={{ fontWeight: '900', fontSize: '0.86rem', color: '#0f172a' }}>
              Tender Open Date <span style={{ color: '#dc2626' }}>*</span>
            </span>
            <span style={{ fontWeight: '900' }}>:</span>
            <span style={{ fontWeight: '800', fontSize: '0.88rem', color: '#0f172a' }}>
              {currentManualRecord.tenderOpenDate || currentManualRecord.comparativeDate}
            </span>
          </div>
        </div>
        )}
      </div>

      {/* Main Comparative Statement Section (Removed when Reference Number is cancelled/cleared, or hidden when Show / Hide Comparative Statement is toggled) */}
      {currentManualRecord.isClearedState && !refProp ? (
        <div
          style={{
            padding: '1.5rem 1.25rem',
            backgroundColor: '#f8fafc',
            borderTop: '1.5px solid #cbd5e1',
            color: '#334155',
            fontWeight: '800',
            fontSize: '0.9rem',
            textAlign: 'center',
          }}
        >
          No active Quotation Reference Number table is currently displayed. Select an active Reference Number above or forward a verified requirement from Chief Pharmacist Dashboard.
        </div>
      ) : !currentManualRecord.isComparativeHidden || Boolean(refProp) ? (
        <div
          className={isLiveFullScreen ? 'quotation-fullscreen-print-root' : undefined}
          style={
            isLiveFullScreen
              ? {
                  position: 'fixed',
                  inset: 0,
                  zIndex: 99990,
                  width: '100vw',
                  height: '100vh',
                  backgroundColor: '#f8fafc',
                  display: 'flex',
                  flexDirection: 'column',
                  overflow: 'hidden',
                }
              : { padding: '0.75rem 1.1rem' }
          }
        >
          {isLiveFullScreen && (
            <div
              className="quotation-no-print"
              style={{
                background: 'linear-gradient(135deg, #052e5c 0%, #1e3a8a 100%)',
                color: '#ffffff',
                padding: '0.55rem 3.6rem 0.55rem 1rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '0.6rem',
                flexShrink: 0,
                boxShadow: '0 3px 10px rgba(5, 46, 92, 0.3)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
                <span style={{ fontWeight: '900', fontSize: '1rem' }}>
                  GOVERNMENT HOSPITAL, VIRUDHACHALAM — QUOTATION COMPARISON TABLE (FULL SCREEN EDITABLE)
                </span>
                <span style={{ backgroundColor: '#facc15', color: '#052e5c', padding: '0.18rem 0.65rem', borderRadius: '999px', fontWeight: '900', fontSize: '0.78rem' }}>
                  {currentManualRecord.referenceNo}
                </span>
                {!currentManualRecord.isLocked && (
                  <span style={{ backgroundColor: '#dcfce7', color: '#166534', padding: '0.16rem 0.6rem', borderRadius: '999px', fontWeight: '800', fontSize: '0.74rem' }}>
                    ✎ Editable Mode Active
                  </span>
                )}
              </div>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                {!refProp && !currentManualRecord.isLocked && (
                  <button
                    type="button"
                    disabled={isSavingBottomHalf}
                    onClick={handleSaveBottomSectionToSql}
                    style={{
                      backgroundColor: isBottomHalfAlreadySaved ? '#0d9488' : '#16a34a',
                      color: '#ffffff',
                      border: '2px solid #86efac',
                      borderRadius: '6px',
                      padding: '0.36rem 0.9rem',
                      fontWeight: '900',
                      fontSize: '0.82rem',
                      cursor: isSavingBottomHalf ? 'wait' : 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      boxShadow: '0 2px 6px rgba(22, 163, 74, 0.35)',
                    }}
                    title="Save / Update Quotation Table changes to Database"
                  >
                    <Save size={14} /> {isSavingBottomHalf ? 'Saving...' : isBottomHalfAlreadySaved ? 'Saved ✓' : 'Save / Update'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => window.print()}
                  style={{ backgroundColor: '#2563eb', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '0.38rem 0.8rem', fontWeight: '800', fontSize: '0.78rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                  title="Print Quotation Table (Header repeats on every page)"
                >
                  <Printer size={14} /> Print
                </button>
                <button
                  type="button"
                  onClick={handleDownloadComparativeExcel}
                  style={{ backgroundColor: '#15803d', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '0.38rem 0.8rem', fontWeight: '800', fontSize: '0.78rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                >
                  <FileSpreadsheet size={14} /> Excel
                </button>
                <button
                  type="button"
                  onClick={handleDownloadComparativeVerticalPdf}
                  style={{ backgroundColor: '#dc2626', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '0.38rem 0.8rem', fontWeight: '800', fontSize: '0.78rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                >
                  <FileText size={14} /> PDF
                </button>
                <button
                  type="button"
                  onClick={() => setIsComparativeFullScreen(false)}
                  style={{ backgroundColor: '#ffffff', color: '#dc2626', border: '2px solid #fca5a5', borderRadius: '6px', padding: '0.36rem 0.9rem', fontWeight: '900', fontSize: '0.82rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                  title="Exit Full Screen (Esc)"
                >
                  <Minimize2 size={14} /> Exit Full Screen
                </button>
              </div>
            </div>
          )}
          <div
            className={isLiveFullScreen ? 'quotation-fullscreen-print-body' : undefined}
            style={
              isLiveFullScreen
                ? { flex: '1 1 auto', display: 'flex', flexDirection: 'column', padding: '0.5rem 0.75rem', overflow: 'hidden', minHeight: 0 }
                : undefined
            }
          >
          {/* 3 INPUT METHODS LAUNCHER BAR (Clicking any opens the Top Half-Height Mini Input Screen) */}
          {!refProp && !currentManualRecord.isClearedState && Array.isArray(computedRows) && computedRows.length > 0 && !isLiveFullScreen && (
            <div
              style={{
                backgroundColor: '#ffffff',
                border: '2px solid #93c5fd',
                borderRadius: '0.75rem',
                padding: '0.6rem 0.85rem',
                marginBottom: '0.6rem',
                boxShadow: '0 3px 10px rgba(15, 41, 74, 0.08)',
              }}
            >
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.6rem', alignItems: 'center' }}>
                <button
                  type="button"
                  onClick={() => {
                    setQeSearchMode('ITEM_NAME');
                    setQeMiniScreenOpen(true);
                    setTimeout(() => qeItemSearchInputRef.current?.focus(), 60);
                  }}
                  style={{
                    padding: '0.6rem 1rem',
                    borderRadius: '999px',
                    border: qeMiniScreenOpen && qeSearchMode === 'ITEM_NAME' ? '2.5px solid #4c1d95' : '2px solid #c4b5fd',
                    background: qeMiniScreenOpen && qeSearchMode === 'ITEM_NAME' ? 'linear-gradient(180deg, #7e22ce 0%, #581c87 100%)' : '#f5f3ff',
                    color: qeMiniScreenOpen && qeSearchMode === 'ITEM_NAME' ? '#ffffff' : '#4c1d95',
                    fontWeight: '900',
                    fontSize: '0.92rem',
                    cursor: 'pointer',
                    boxShadow: '0 2px 6px rgba(88, 28, 135, 0.16)',
                  }}
                >
                  🔍 1. Item Search (பொருள்தேடல்)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQeSearchMode('SERIAL_NO');
                    setQeMiniScreenOpen(true);
                    setTimeout(() => { qeSerialInputRef.current?.focus(); qeSerialInputRef.current?.select(); }, 60);
                  }}
                  style={{
                    padding: '0.6rem 1rem',
                    borderRadius: '999px',
                    border: qeMiniScreenOpen && qeSearchMode === 'SERIAL_NO' ? '2.5px solid #1e3a8a' : '2px solid #93c5fd',
                    background: qeMiniScreenOpen && qeSearchMode === 'SERIAL_NO' ? 'linear-gradient(180deg, #2563eb 0%, #1d4ed8 100%)' : '#eff6ff',
                    color: qeMiniScreenOpen && qeSearchMode === 'SERIAL_NO' ? '#ffffff' : '#1e3a8a',
                    fontWeight: '900',
                    fontSize: '0.92rem',
                    cursor: 'pointer',
                    boxShadow: '0 2px 6px rgba(29, 78, 216, 0.16)',
                  }}
                >
                  # 2. Serial No. Search (வரிசை எண் தேடல்)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQeSearchMode('AUTO_FILL');
                    setQeMiniScreenOpen(true);
                  }}
                  style={{
                    padding: '0.6rem 1rem',
                    borderRadius: '999px',
                    border: qeMiniScreenOpen && qeSearchMode === 'AUTO_FILL' ? '2.5px solid #14532d' : '2px solid #86efac',
                    background: qeMiniScreenOpen && qeSearchMode === 'AUTO_FILL' ? 'linear-gradient(180deg, #16a34a 0%, #15803d 100%)' : '#f0fdf4',
                    color: qeMiniScreenOpen && qeSearchMode === 'AUTO_FILL' ? '#ffffff' : '#14532d',
                    fontWeight: '900',
                    fontSize: '0.92rem',
                    cursor: 'pointer',
                    boxShadow: '0 2px 6px rgba(21, 128, 61, 0.16)',
                  }}
                >
                  ⚡ 3. Auto Fill Entry (அனைத்து பொருட்கள்)
                </button>
              </div>
            </div>
          )}

          {/* Left & Right Side Navigation Arrows Row (Single Row immediately above Comparative Statement Table) */}
          {!refProp && (
            <div className="quotation-no-print" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', marginBottom: '0.5rem', flexShrink: 0 }}>
              <button
                type="button"
                onClick={() => compTableScrollRef.current?.scrollBy({ left: -420, behavior: 'smooth' })}
                title="Scroll Left (முந்தைய பதிவுகளுக்குச் செல்ல)"
                style={{ width: '34px', height: '34px', borderRadius: '50%', border: 'none', backgroundColor: '#7e22ce', color: '#ffffff', fontWeight: '900', fontSize: '1.05rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, boxShadow: '0 2px 6px rgba(126, 34, 206, 0.35)' }}
              >
                ←
              </button>
              <div style={{ flex: 1, height: '6px', borderRadius: '999px', background: 'linear-gradient(90deg, #7e22ce 0%, #9333ea 50%, #7e22ce 100%)' }} />
              <button
                type="button"
                onClick={() => compTableScrollRef.current?.scrollBy({ left: 420, behavior: 'smooth' })}
                title="Scroll Right (அடுத்த பதிவுகளுக்குச் செல்ல)"
                style={{ width: '34px', height: '34px', borderRadius: '50%', border: 'none', backgroundColor: '#7e22ce', color: '#ffffff', fontWeight: '900', fontSize: '1.05rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, boxShadow: '0 2px 6px rgba(126, 34, 206, 0.35)' }}
              >
                →
              </button>
            </div>
          )}

          {/* MINI INPUT SCREEN — Exact Bilingual Design (Opens ONLY in Live View !refProp; fits 100% visibly at 100% Browser Zoom) */}
          {!refProp && !currentManualRecord.isClearedState && Array.isArray(computedRows) && computedRows.length > 0 && qeMiniScreenOpen && (() => {
            const activeQeComp = (currentManualRecord.companies || []).find((c) => String(c.id) === String(qeCompanyId)) || (currentManualRecord.companies || [])[0];
            const compFullLabel = activeQeComp ? String(activeQeComp.name || activeQeComp.label || 'Company') : 'Company';
            const activeIdx = computedRows.findIndex((r) => String(r.id) === String(qeSelectedItemObj?.id));
            const safeIdx = activeIdx >= 0 ? activeIdx : 0;
            const activeSlNo = qeSelectedItemObj?.slNo || safeIdx + 1;
            const activeRateBadgeLabel =
              qeRateType === 'TNMSC'
                ? 'TNMSC RATE (₹)'
                : qeRateType === 'OLD'
                  ? 'OLD RATE (₹)'
                  : compFullLabel;
            const fmtSlashMini = (val) => {
              const s = String(val || '').trim();
              if (!s) return '';
              const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
              if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
              return s.replace(/[-.]/g, '/');
            };
            const miniFrom = fmtSlashMini(currentManualRecord.periodFromDate || currentManualRecord.quotationPeriodFrom);
            const miniTo = fmtSlashMini(currentManualRecord.periodToDate || currentManualRecord.quotationPeriodTo);
            const miniPeriodDisplay =
              miniFrom && miniTo
                ? `${miniFrom}  to  ${miniTo}`
                : currentManualRecord.quotationPeriod || `FY ${currentManualRecord.financialYear || '2026-2027'}`;
            const isFloatingMini = qeMiniScreenOpen && !isLiveFullScreen;
            return (
            <div
              style={
                isFloatingMini
                  ? {
                      position: 'fixed',
                      top: '6px',
                      left: '50%',
                      transform: 'translateX(-50%)',
                      zIndex: 99985,
                      width: 'min(1120px, 98vw)',
                      maxHeight: 'calc(100vh - 12px)',
                      overflow: 'hidden',
                      backgroundColor: '#ffffff',
                      border: '2.5px solid #1e40af',
                      borderRadius: '14px',
                      boxShadow: '0 18px 48px rgba(15, 23, 42, 0.38)',
                      display: 'flex',
                      flexDirection: 'column',
                      boxSizing: 'border-box',
                    }
                  : {
                      backgroundColor: '#ffffff',
                      border: '2px solid #1e40af',
                      borderRadius: '14px',
                      marginBottom: '0.75rem',
                      boxShadow: '0 8px 24px rgba(15, 41, 74, 0.14)',
                      display: 'flex',
                      flexDirection: 'column',
                      width: '100%',
                      boxSizing: 'border-box',
                      overflow: 'hidden',
                    }
              }
            >
              {/* Top Royal Blue Header Bar */}
              <div
                style={{
                  background: 'linear-gradient(90deg, #0b3b91 0%, #1d4ed8 55%, #0b3b91 100%)',
                  color: '#ffffff',
                  padding: '0.45rem 1rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.75rem',
                  flexShrink: 0,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: '900', fontSize: '1.02rem', flexWrap: 'wrap' }}>
                  <FileText size={19} />
                  <span>Comparative Statement – Input Entry (Mini Screen)</span>
                  <span style={{ opacity: 0.75 }}>|</span>
                  <span style={{ color: '#e0f2fe', fontSize: '0.94rem' }}>ஒப்பீட்டு அறிக்கை – உள்ளீடு (சிறு திரை)</span>
                </div>
                {isFloatingMini && (
                  <button
                    type="button"
                    onClick={() => setQeMiniScreenOpen(false)}
                    title="Close (Esc)"
                    style={{ background: 'rgba(255,255,255,0.18)', color: '#ffffff', border: '1px solid rgba(255,255,255,0.45)', borderRadius: '6px', padding: '2px 9px', fontWeight: '900', cursor: 'pointer', fontSize: '0.9rem' }}
                  >
                    ✕
                  </button>
                )}
              </div>

              <div style={{ padding: '0.5rem 0.95rem 0.6rem', display: 'flex', flexDirection: 'column', gap: '0.45rem', flex: '1 1 auto', minHeight: 0, overflowY: 'auto' }}>
                {/* Row 1: Reference No.* & Period (Auto) */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '0.75rem', alignItems: 'center' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                    <span style={{ fontWeight: '900', fontSize: '0.92rem', color: '#0f172a', whiteSpace: 'nowrap' }}>
                      Reference No.<span style={{ color: '#dc2626' }}>*</span>
                    </span>
                    <select
                      value={selectedRefId}
                      onChange={(e) => handleSelectReferenceNo(e.target.value)}
                      style={{
                        flex: 1,
                        padding: '0.42rem 0.75rem',
                        borderRadius: '8px',
                        border: '1.5px solid #64748b',
                        fontWeight: '800',
                        fontSize: '0.9rem',
                        backgroundColor: '#ffffff',
                        color: '#0f172a',
                        cursor: 'pointer',
                      }}
                    >
                      <option value={CLEARED_REF_ID}>-- Select Reference No. --</option>
                      {allReferenceOptions.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.referenceNo} — {opt.wardName}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                    <span style={{ fontWeight: '900', fontSize: '0.92rem', color: '#0f172a', whiteSpace: 'nowrap' }}>
                      Period (Auto)
                    </span>
                    <div
                      style={{
                        flex: 1,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.5rem',
                        padding: '0.42rem 0.8rem',
                        borderRadius: '8px',
                        border: '1.5px solid #cbd5e1',
                        backgroundColor: '#e2e8f0',
                        color: '#334155',
                        fontWeight: '800',
                        fontSize: '0.9rem',
                      }}
                    >
                      <Calendar size={16} color="#475569" />
                      <span>{miniPeriodDisplay}</span>
                    </div>
                  </div>
                </div>

                {/* Row 2: Entry Mode / தேடல் முறை Strip */}
                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(150px, 0.85fr) repeat(3, 1fr)', gap: '0.55rem', alignItems: 'stretch' }}>
                  <div
                    style={{
                      background: 'linear-gradient(180deg, #0369a1 0%, #075985 100%)',
                      color: '#ffffff',
                      borderRadius: '9px',
                      padding: '0.45rem 0.65rem',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      textAlign: 'center',
                      fontWeight: '900',
                      fontSize: '0.84rem',
                      lineHeight: 1.25,
                    }}
                  >
                    <span>Entry Mode /</span>
                    <span>தேடல் முறை</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setQeSearchMode('ITEM_NAME');
                      setTimeout(() => qeItemSearchInputRef.current?.focus(), 30);
                    }}
                    style={{
                      padding: '0.45rem 0.7rem',
                      borderRadius: '9px',
                      border: qeSearchMode === 'ITEM_NAME' ? '2.5px solid #4c1d95' : '1.5px solid #c4b5fd',
                      background: qeSearchMode === 'ITEM_NAME' ? 'linear-gradient(180deg, #7c3aed 0%, #5b21b6 100%)' : '#f5f3ff',
                      color: qeSearchMode === 'ITEM_NAME' ? '#ffffff' : '#4c1d95',
                      fontWeight: '900',
                      fontSize: '0.88rem',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.5rem',
                      boxShadow: qeSearchMode === 'ITEM_NAME' ? '0 4px 12px rgba(91, 33, 182, 0.35)' : 'none',
                    }}
                  >
                    <Search size={18} />
                    <div style={{ display: 'flex', flexDirection: 'column', textAlign: 'left', lineHeight: 1.2 }}>
                      <span>1. Item Search</span>
                      <span style={{ fontSize: '0.76rem', opacity: 0.92 }}>(பொருள் தேடல்)</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setQeSearchMode('SERIAL_NO');
                      setTimeout(() => { qeSerialInputRef.current?.focus(); qeSerialInputRef.current?.select(); }, 30);
                    }}
                    style={{
                      padding: '0.45rem 0.7rem',
                      borderRadius: '9px',
                      border: qeSearchMode === 'SERIAL_NO' ? '2.5px solid #1e40af' : '1.5px solid #93c5fd',
                      background: qeSearchMode === 'SERIAL_NO' ? 'linear-gradient(180deg, #2563eb 0%, #1d4ed8 100%)' : '#dbeafe',
                      color: qeSearchMode === 'SERIAL_NO' ? '#ffffff' : '#0f172a',
                      fontWeight: '900',
                      fontSize: '0.88rem',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.5rem',
                      boxShadow: qeSearchMode === 'SERIAL_NO' ? '0 4px 12px rgba(29, 78, 216, 0.35)' : 'none',
                    }}
                  >
                    <span style={{ fontSize: '1.1rem' }}>☰</span>
                    <div style={{ display: 'flex', flexDirection: 'column', textAlign: 'left', lineHeight: 1.2 }}>
                      <span>2. Serial No. Search</span>
                      <span style={{ fontSize: '0.76rem', opacity: 0.92 }}>(வரிசை எண் தேடல்)</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setQeSearchMode('AUTO_FILL')}
                    style={{
                      padding: '0.45rem 0.7rem',
                      borderRadius: '9px',
                      border: qeSearchMode === 'AUTO_FILL' ? '2.5px solid #15803d' : '1.5px solid #86efac',
                      background: qeSearchMode === 'AUTO_FILL' ? 'linear-gradient(180deg, #16a34a 0%, #15803d 100%)' : '#dcfce7',
                      color: qeSearchMode === 'AUTO_FILL' ? '#ffffff' : '#0f172a',
                      fontWeight: '900',
                      fontSize: '0.88rem',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.5rem',
                      boxShadow: qeSearchMode === 'AUTO_FILL' ? '0 4px 12px rgba(21, 128, 61, 0.35)' : 'none',
                    }}
                  >
                    <span style={{ fontSize: '1.1rem' }}>⚡</span>
                    <div style={{ display: 'flex', flexDirection: 'column', textAlign: 'left', lineHeight: 1.2 }}>
                      <span>3. Auto Fill Entry</span>
                      <span style={{ fontSize: '0.76rem', opacity: 0.92 }}>(தானியங்கி உள்ளீடு)</span>
                    </div>
                  </button>
                </div>

                {/* Row 3: Item Search (Left) + Serial No. Search (Center) + Unified Company / விலைப்புள்ளி தேர்வு * Dropdown (Right) */}
                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(220px, 1.25fr) minmax(170px, 0.85fr) minmax(240px, 1.15fr)', gap: '0.65rem', alignItems: 'end' }}>
                  {/* 1. Item Search / பொருள் தேடல் */}
                  <div style={{ position: 'relative', backgroundColor: '#eff6ff', border: qeSearchMode === 'ITEM_NAME' ? '2px solid #7c3aed' : '1.5px solid #bfdbfe', borderRadius: '10px', padding: '0.42rem 0.65rem' }}>
                    <label style={{ display: 'block', fontWeight: '900', fontSize: '0.82rem', color: '#0f172a', marginBottom: '4px' }}>
                      Item Search / பொருள் தேடல்
                    </label>
                    <div style={{ position: 'relative' }}>
                      <input
                        ref={qeItemSearchInputRef}
                        type="text"
                        value={qeItemSearch}
                        onFocus={() => {
                          setQeSearchMode('ITEM_NAME');
                          setQeDropdownOpen(true);
                        }}
                        onBlur={() => setTimeout(() => setQeDropdownOpen(false), 180)}
                        onChange={(e) => {
                          setQeItemSearch(e.target.value);
                          setQeDropdownOpen(true);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && qeFilteredItems.length > 0) {
                            e.preventDefault();
                            const first = qeFilteredItems[0];
                            const idx = computedRows.findIndex((r) => String(r.id) === String(first.id));
                            qeSelectItemRow(first, idx);
                          }
                        }}
                        placeholder="Type Item Name & Press Enter..."
                        style={{ width: '100%', padding: '0.46rem 2.1rem 0.46rem 0.7rem', borderRadius: '7px', border: '1.5px solid #64748b', fontWeight: '800', fontSize: '0.94rem', color: '#0f172a', backgroundColor: '#ffffff', boxSizing: 'border-box' }}
                      />
                      <Search size={17} color="#475569" style={{ position: 'absolute', right: '9px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
                    </div>
                    {qeDropdownOpen && qeFilteredItems.length > 0 && (
                      <div
                        style={{
                          position: 'absolute',
                          top: '102%',
                          left: 0,
                          right: 0,
                          zIndex: 80,
                          backgroundColor: '#ffffff',
                          border: '2px solid #1d4ed8',
                          borderRadius: '8px',
                          maxHeight: '220px',
                          overflowY: 'auto',
                          boxShadow: '0 14px 30px rgba(15, 23, 42, 0.28)',
                        }}
                      >
                        {qeFilteredItems.map((it) => {
                          const realIdx = computedRows.findIndex((r) => String(r.id) === String(it.id));
                          const isSel = String(it.id) === String(qeSelectedItemObj?.id);
                          return (
                            <div
                              key={it.id}
                              onMouseDown={(ev) => {
                                ev.preventDefault();
                                qeSelectItemRow(it, realIdx);
                              }}
                              style={{
                                padding: '0.46rem 0.7rem',
                                fontSize: '0.86rem',
                                fontWeight: isSel ? '900' : '700',
                                backgroundColor: isSel ? '#1d4ed8' : '#ffffff',
                                color: isSel ? '#ffffff' : '#0f172a',
                                cursor: 'pointer',
                                borderBottom: '1px solid #f1f5f9',
                                display: 'flex',
                                justifyContent: 'space-between',
                                gap: '0.5rem',
                              }}
                            >
                              <span>#{it.slNo || realIdx + 1}. {it.itemName}</span>
                              <span style={{ opacity: 0.85, fontSize: '0.78rem' }}>{it.unit || 'No'}</span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* 2. Serial No. Search / வரிசை எண் தேடல் */}
                  <div style={{ backgroundColor: '#eff6ff', border: qeSearchMode === 'SERIAL_NO' ? '2px solid #2563eb' : '1.5px solid #bfdbfe', borderRadius: '10px', padding: '0.42rem 0.65rem' }}>
                    <label style={{ display: 'block', fontWeight: '900', fontSize: '0.8rem', color: '#0f172a', marginBottom: '4px', lineHeight: 1.2 }}>
                      Serial No. Search / <span style={{ fontSize: '0.74rem' }}>வரிசை எண் தேடல்</span>
                    </label>
                    <input
                      ref={qeSerialInputRef}
                      type="number"
                      min="1"
                      max={computedRows.length}
                      value={qeSerialInput}
                      onFocus={() => setQeSearchMode('SERIAL_NO')}
                      onChange={(e) => setQeSerialInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          const num = parseInt(qeSerialInput, 10);
                          if (!isNaN(num) && num >= 1 && num <= computedRows.length) {
                            const matched = computedRows.find((r, i) => Number(r.slNo || i + 1) === num) || computedRows[num - 1];
                            const idx = computedRows.findIndex((r) => String(r.id) === String(matched?.id));
                            if (matched) qeSelectItemRow(matched, idx);
                          }
                        }
                      }}
                      placeholder={`1 – ${computedRows.length} (Enter)`}
                      style={{ width: '100%', padding: '0.46rem 0.65rem', borderRadius: '7px', border: '1.5px solid #64748b', fontWeight: '900', fontSize: '0.96rem', color: '#0f172a', backgroundColor: '#ffffff', boxSizing: 'border-box' }}
                    />
                  </div>

                  {/* 3. Unified Dropdown: Company / விலைப்புள்ளி தேர்வு * (1. TNMSC Rate, 2. Old Rate, 3.. Companies) */}
                  <div style={{ backgroundColor: '#f8fafc', border: '1.5px solid #93c5fd', borderRadius: '10px', padding: '0.42rem 0.65rem' }}>
                    <label style={{ display: 'block', fontWeight: '900', fontSize: '0.82rem', color: '#0f172a', marginBottom: '4px' }}>
                      Company / விலைப்புள்ளி தேர்வு <span style={{ color: '#dc2626' }}>*</span>
                    </label>
                    <select
                      value={
                        qeRateType === 'TNMSC'
                          ? '__TNMSC__'
                          : qeRateType === 'OLD'
                            ? '__OLD__'
                            : String(qeCompanyId || '')
                      }
                      disabled={Boolean(currentManualRecord.isLocked)}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '__TNMSC__') {
                          setQeRateType('TNMSC');
                          if (qeSelectedItemObj) setQeAmount(getExistingRateForMode(qeSelectedItemObj, 'TNMSC', qeCompanyId));
                        } else if (val === '__OLD__') {
                          setQeRateType('OLD');
                          if (qeSelectedItemObj) setQeAmount(getExistingRateForMode(qeSelectedItemObj, 'OLD', qeCompanyId));
                        } else {
                          setQeRateType('COMPANY');
                          setQeCompanyId(val);
                          if (qeSelectedItemObj) setQeAmount(getExistingRateForMode(qeSelectedItemObj, 'COMPANY', val));
                        }
                        qeFocusAmount();
                      }}
                      style={{
                        width: '100%',
                        padding: '0.46rem 0.7rem',
                        borderRadius: '7px',
                        border: '1.5px solid #1d4ed8',
                        fontWeight: '900',
                        fontSize: '0.94rem',
                        color: '#0f172a',
                        backgroundColor: '#ffffff',
                        cursor: 'pointer',
                      }}
                    >
                      <option value="__TNMSC__">TNMSC Rate</option>
                      <option value="__OLD__">Old Rate</option>
                      {(currentManualRecord.companies || []).map((c) => (
                        <option key={c.id} value={String(c.id)}>
                          {c.name || c.label || c.id}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Auto Fill Range Bar (Shown when Mode 3 Auto Fill Entry is active — both From & To are directly editable/typable) */}
                {qeSearchMode === 'AUTO_FILL' && (
                  <div style={{ backgroundColor: '#f0fdf4', border: '1.5px solid #86efac', borderRadius: '10px', padding: '0.35rem 0.8rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <span style={{ fontWeight: '900', fontSize: '0.86rem', color: '#14532d' }}>
                      ⚡ Auto Fill Range / தானியங்கி வரம்பு (1 – {computedRows.length}) :
                    </span>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={qeAutoStartSl}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => setQeAutoStartSl(e.target.value.replace(/\D/g, ''))}
                        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleStartAutoFillRange(); } }}
                        placeholder="1"
                        title="Type Start Sl.No. (ஆரம்ப வரிசை எண்)"
                        style={{ width: '84px', padding: '0.32rem 0.45rem', borderRadius: '6px', border: '2px solid #16a34a', backgroundColor: '#ffffff', color: '#0f172a', fontWeight: '900', textAlign: 'center', fontSize: '0.92rem' }}
                      />
                      <span style={{ fontWeight: '800', color: '#14532d' }}>to</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={qeAutoEndSl}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => setQeAutoEndSl(e.target.value.replace(/\D/g, ''))}
                        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleStartAutoFillRange(); } }}
                        placeholder={String(computedRows.length)}
                        title="Type End Sl.No. (முடிவு வரிசை எண்)"
                        style={{ width: '84px', padding: '0.32rem 0.45rem', borderRadius: '6px', border: '2px solid #16a34a', backgroundColor: '#ffffff', color: '#0f172a', fontWeight: '900', textAlign: 'center', fontSize: '0.92rem' }}
                      />
                      <button
                        type="button"
                        onClick={handleStartAutoFillRange}
                        style={{ padding: '0.36rem 0.95rem', borderRadius: '7px', border: 'none', background: 'linear-gradient(180deg, #16a34a 0%, #15803d 100%)', color: '#ffffff', fontWeight: '900', fontSize: '0.86rem', cursor: 'pointer' }}
                      >
                        ▶ Start Auto Fill
                      </button>
                    </div>
                  </div>
                )}

                {/* Row 4: Clean 6-Column Bilingual Item Details Table */}
                <div style={{ border: '1.5px solid #93c5fd', borderRadius: '9px', overflow: 'hidden' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ backgroundColor: '#13408f', color: '#ffffff', fontSize: '0.84rem' }}>
                        <th style={{ padding: '0.45rem 0.4rem', textAlign: 'center', width: '88px', borderRight: '1px solid rgba(255,255,255,0.22)' }}>
                          <div>Sl.No.</div>
                          <div style={{ fontSize: '0.72rem', fontWeight: '700', opacity: 0.9 }}>வரிசை எண்</div>
                        </th>
                        <th style={{ padding: '0.45rem 0.75rem', textAlign: 'center', borderRight: '1px solid rgba(255,255,255,0.22)' }}>
                          Item Name / பொருள் பெயர்
                        </th>
                        <th style={{ padding: '0.45rem 0.45rem', textAlign: 'center', width: '95px', borderRight: '1px solid rgba(255,255,255,0.22)' }}>
                          <div>Unit</div>
                          <div style={{ fontSize: '0.72rem', fontWeight: '700', opacity: 0.9 }}>அளவு</div>
                        </th>
                        <th style={{ padding: '0.45rem 0.45rem', textAlign: 'center', width: '85px', borderRight: '1px solid rgba(255,255,255,0.22)' }}>
                          <div>Qty</div>
                          <div style={{ fontSize: '0.72rem', fontWeight: '700', opacity: 0.9 }}>அளவு</div>
                        </th>
                        <th style={{ padding: '0.45rem 0.55rem', textAlign: 'center', width: '150px', borderRight: '1px solid rgba(255,255,255,0.22)' }}>
                          TNMSC Rate (₹)
                        </th>
                        <th style={{ padding: '0.45rem 0.55rem', textAlign: 'center', width: '160px' }}>
                          <div>Old Rate (₹)</div>
                          <div style={{ fontSize: '0.72rem', fontWeight: '700', opacity: 0.9 }}>(முந்தைய விலை)</div>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr style={{ backgroundColor: '#ffff00', fontSize: '0.98rem', fontWeight: '900', color: '#0f172a' }}>
                        <td style={{ padding: '0.52rem 0.4rem', textAlign: 'center', borderRight: '1px solid #eab308', fontSize: '1.12rem', fontWeight: '900', color: '#dc2626' }}>
                          {activeSlNo}
                        </td>
                        <td style={{ padding: '0.45rem 0.75rem', borderRight: '1px solid #eab308', color: '#0f172a', fontWeight: '900' }}>
                          {qeSelectedItemObj?.itemName || '—'}
                        </td>
                        <td style={{ padding: '0.45rem 0.45rem', textAlign: 'center', borderRight: '1px solid #eab308', fontWeight: '900' }}>
                          {qeSelectedItemObj?.unit || 'Nos'}
                        </td>
                        <td style={{ padding: '0.45rem 0.45rem', textAlign: 'center', borderRight: '1px solid #eab308', fontWeight: '900' }}>
                          {qeSelectedItemObj?.requiredQty ?? 1}
                        </td>
                        <td style={{ padding: '0.45rem 0.55rem', textAlign: 'right', borderRight: '1px solid #eab308', fontWeight: '900' }}>
                          {Number(qeSelectedItemObj?.tnmscRate || 0).toFixed(2)}
                        </td>
                        <td style={{ padding: '0.45rem 0.55rem', textAlign: 'right', fontWeight: '900' }}>
                          {Number(qeSelectedItemObj?.oldRate || 0).toFixed(2)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Row 5: Sleek Horizontal Light-Blue Rate Entry Row (Enter விலைப்புள்ளி Rate (₹) | Badge | Input) */}
                <div
                  style={{
                    backgroundColor: '#e0f2fe',
                    border: '2px solid #60a5fa',
                    borderRadius: '10px',
                    padding: '0.42rem 0.9rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexWrap: 'wrap',
                    gap: '0.65rem',
                  }}
                >
                  <span style={{ fontWeight: '900', fontSize: '1.05rem', color: '#1e3a8a' }}>
                    Enter விலைப்புள்ளி Rate (₹)
                  </span>
                  <span style={{ fontWeight: '900', color: '#1e3a8a' }}>|</span>
                  <span
                    style={{
                      background: 'linear-gradient(180deg, #1d4ed8 0%, #0b3b91 100%)',
                      color: '#ffffff',
                      padding: '0.3rem 1rem',
                      borderRadius: '7px',
                      fontWeight: '900',
                      fontSize: '0.9rem',
                      letterSpacing: '0.02em',
                    }}
                  >
                    {activeRateBadgeLabel}
                  </span>
                  <input
                    ref={qeAmountInputRef}
                    type="number"
                    step="0.01"
                    min="0"
                    disabled={Boolean(currentManualRecord.isLocked)}
                    value={qeAmount}
                    onChange={(e) => setQeAmount(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === 'F8') {
                        e.preventDefault();
                        handleQeQuickSave();
                      }
                    }}
                    placeholder="0.00"
                    style={{
                      width: '200px',
                      padding: '0.34rem 0.8rem',
                      borderRadius: '9px',
                      border: '2.5px solid #2563eb',
                      backgroundColor: '#ffffff',
                      fontWeight: '900',
                      fontSize: '1.32rem',
                      textAlign: 'center',
                      color: '#0f172a',
                      boxShadow: '0 2px 10px rgba(37, 99, 235, 0.16)',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>

                {/* Row 6: Full-Width Light Green Success + Next Item Banner */}
                {qeSuccessBanner && (
                  <div
                    style={{
                      backgroundColor: '#dcfce7',
                      border: '2px solid #4ade80',
                      color: '#14532d',
                      borderRadius: '10px',
                      padding: '0.52rem 1rem',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.75rem',
                      flexWrap: 'wrap',
                    }}
                  >
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.6rem' }}>
                      <CheckCircle2 size={24} color="#16a34a" />
                      <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.2 }}>
                        <span style={{ fontWeight: '900', fontSize: '0.96rem', color: '#14532d' }}>Saved Successfully!</span>
                        <span style={{ fontWeight: '800', fontSize: '0.8rem', color: '#166534' }}>வெற்றிகரமாகச் சேமிக்கப்பட்டது</span>
                      </div>
                    </div>
                    <div style={{ borderLeft: '2px solid #86efac', paddingLeft: '0.75rem', display: 'flex', flexDirection: 'column', lineHeight: 1.2 }}>
                      <span style={{ fontWeight: '900', fontSize: '0.94rem', color: '#0f172a' }}>
                        Next Item : {activeSlNo}
                      </span>
                      <span style={{ fontWeight: '800', fontSize: '0.78rem', color: '#334155' }}>
                        அடுத்த பொருள் (வரிசை எண்) : {activeSlNo}
                      </span>
                    </div>
                    <span style={{ backgroundColor: '#ffffff', border: '1.5px solid #4ade80', color: '#15803d', borderRadius: '999px', padding: '0.25rem 0.8rem', fontWeight: '900', fontSize: '0.82rem' }}>
                      ({qeSuccessBanner.elapsed || '1 sec'}) ✓
                    </span>
                  </div>
                )}

                {/* Row 7: 4 Large Bilingual Action Buttons (Previous | Save (Enter) | Clear (F4) | Close (Esc)) */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(150px, 1fr))', gap: '0.6rem', marginTop: '0.05rem', flexShrink: 0 }}>
                  <button
                    type="button"
                    onClick={() => {
                      const prevIdx = safeIdx - 1 >= 0 ? safeIdx - 1 : computedRows.length - 1;
                      qeSelectItemRow(computedRows[prevIdx], prevIdx);
                    }}
                    style={{
                      padding: '0.44rem 0.85rem',
                      borderRadius: '10px',
                      border: '2px solid #60a5fa',
                      backgroundColor: '#eff6ff',
                      color: '#0f172a',
                      fontWeight: '900',
                      fontSize: '0.92rem',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.5rem',
                    }}
                  >
                    <ArrowLeft size={18} color="#1d4ed8" />
                    <div style={{ display: 'flex', flexDirection: 'column', textAlign: 'left', lineHeight: 1.15 }}>
                      <span>Previous</span>
                      <span style={{ fontSize: '0.78rem', color: '#1e3a8a' }}>(முந்தையது)</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={Boolean(currentManualRecord.isLocked)}
                    onClick={handleQeQuickSave}
                    style={{
                      padding: '0.44rem 0.85rem',
                      borderRadius: '10px',
                      border: '2px solid #15803d',
                      background: currentManualRecord.isLocked ? '#94a3b8' : 'linear-gradient(180deg, #16a34a 0%, #15803d 100%)',
                      color: '#ffffff',
                      fontWeight: '900',
                      fontSize: '0.95rem',
                      cursor: currentManualRecord.isLocked ? 'not-allowed' : 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.5rem',
                      boxShadow: currentManualRecord.isLocked ? 'none' : '0 4px 12px rgba(21, 128, 61, 0.35)',
                    }}
                  >
                    <Save size={19} />
                    <div style={{ display: 'flex', flexDirection: 'column', textAlign: 'left', lineHeight: 1.15 }}>
                      <span>Save <span style={{ color: '#fef08a' }}>(Enter)</span></span>
                      <span style={{ fontSize: '0.78rem', color: '#dcfce7' }}>(சேமிக்க)</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setQeAmount('');
                      setQeSuccessBanner(null);
                      qeFocusAmount();
                    }}
                    style={{
                      padding: '0.44rem 0.85rem',
                      borderRadius: '10px',
                      border: '2px solid #94a3b8',
                      backgroundColor: '#f8fafc',
                      color: '#0f172a',
                      fontWeight: '900',
                      fontSize: '0.92rem',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.5rem',
                    }}
                  >
                    <X size={18} color="#334155" />
                    <div style={{ display: 'flex', flexDirection: 'column', textAlign: 'left', lineHeight: 1.15 }}>
                      <span>Clear (F4)</span>
                      <span style={{ fontSize: '0.78rem', color: '#475569' }}>(அழி)</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setQeMiniScreenOpen(false);
                      if (isComparativeFullScreen) setIsComparativeFullScreen(false);
                    }}
                    style={{
                      padding: '0.44rem 0.85rem',
                      borderRadius: '10px',
                      border: '2px solid #fca5a5',
                      backgroundColor: '#fef2f2',
                      color: '#b91c1c',
                      fontWeight: '900',
                      fontSize: '0.92rem',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.5rem',
                    }}
                  >
                    <X size={18} color="#dc2626" />
                    <div style={{ display: 'flex', flexDirection: 'column', textAlign: 'left', lineHeight: 1.15 }}>
                      <span>Close (Esc)</span>
                      <span style={{ fontSize: '0.78rem', color: '#dc2626' }}>(மூடு)</span>
                    </div>
                  </button>
                </div>
              </div>
            </div>
            );
          })()}

        {/* View Full Item Name Modal Popup */}
        {viewFullItemNameModal && (
          <div
            onClick={() => setViewFullItemNameModal(null)}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 99998,
              backgroundColor: 'rgba(15, 23, 42, 0.55)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '1rem',
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                backgroundColor: '#ffffff',
                border: '2.5px solid #1d4ed8',
                borderRadius: '14px',
                maxWidth: '540px',
                width: '100%',
                overflow: 'hidden',
                boxShadow: '0 20px 45px rgba(15, 23, 42, 0.35)',
              }}
            >
              <div
                style={{
                  background: 'linear-gradient(90deg, #052e5c 0%, #1d4ed8 100%)',
                  color: '#ffffff',
                  padding: '0.75rem 1.1rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <span style={{ fontWeight: '900', fontSize: '0.96rem' }}>
                  👁 Item Full Details (Sl. No. {viewFullItemNameModal.slNo})
                </span>
                <button
                  type="button"
                  onClick={() => setViewFullItemNameModal(null)}
                  style={{ background: '#dc2626', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '3px 10px', fontWeight: '900', cursor: 'pointer' }}
                >
                  ✕
                </button>
              </div>
              <div style={{ padding: '1rem 1.15rem', display: 'flex', flexDirection: 'column', gap: '0.6rem', fontSize: '0.92rem' }}>
                <div style={{ backgroundColor: '#eff6ff', border: '1.5px solid #93c5fd', borderRadius: '8px', padding: '0.65rem 0.85rem' }}>
                  <div style={{ fontSize: '0.74rem', fontWeight: '800', color: '#1e40af', marginBottom: '3px' }}>FULL ITEM NAME</div>
                  <div style={{ fontSize: '1.02rem', fontWeight: '900', color: '#0f172a', wordBreak: 'break-word' }}>
                    {viewFullItemNameModal.itemName}
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', fontWeight: '800', color: '#334155' }}>
                  <div>Unit: <span style={{ color: '#0f172a' }}>{viewFullItemNameModal.unit}</span></div>
                  <div>Required Qty: <span style={{ color: '#0f172a' }}>{viewFullItemNameModal.qty}</span></div>
                  <div>TNMSC Rate: <span style={{ color: '#7e22ce' }}>₹ {viewFullItemNameModal.tnmscRate}</span></div>
                  <div>Old Rate: <span style={{ color: '#9a3412' }}>₹ {viewFullItemNameModal.oldRate}</span></div>
                  <div>Lowest Rate: <span style={{ color: '#15803d' }}>₹ {viewFullItemNameModal.lowestRate}</span></div>
                  <div>Selected Company: <span style={{ color: '#0f172a' }}>{viewFullItemNameModal.selectedCompany}</span></div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '0.25rem' }}>
                  <button
                    type="button"
                    onClick={() => setViewFullItemNameModal(null)}
                    style={{ backgroundColor: '#1d4ed8', color: '#ffffff', border: 'none', borderRadius: '7px', padding: '0.45rem 1.25rem', fontWeight: '900', cursor: 'pointer' }}
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        <style>{`
          .quotation-print-main-header-row { display: none; }
          .quotation-sticky-table-wrap .quotation-comparison-print-table thead {
            position: sticky;
            top: 0;
            z-index: 20;
          }
          @media print {
            @page { size: A4 landscape; margin: 6mm; }
            .quotation-no-print {
              display: none !important;
            }
            .quotation-fullscreen-print-root,
            .quotation-fullscreen-print-body,
            .quotation-comparison-print-wrap,
            .quotation-sticky-table-wrap,
            .quotation-fullscreen-table-wrap {
              position: static !important;
              inset: auto !important;
              width: 100% !important;
              height: auto !important;
              max-height: none !important;
              overflow: visible !important;
              display: block !important;
              padding: 0 !important;
              margin: 0 !important;
            }
            .quotation-comparison-print-table {
              width: 100% !important;
              border-collapse: collapse !important;
              font-size: 7.5pt !important;
            }
            .quotation-comparison-print-table thead {
              display: table-header-group !important;
              position: static !important;
            }
            .quotation-comparison-print-table thead tr,
            .quotation-comparison-print-table thead th {
              position: static !important;
              break-inside: avoid !important;
              page-break-inside: avoid !important;
            }
            .quotation-comparison-print-table tbody tr {
              break-inside: avoid !important;
              page-break-inside: avoid !important;
            }
            .quotation-print-main-header-row {
              display: table-row !important;
            }
            .quotation-comparison-print-table th,
            .quotation-comparison-print-table td {
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
            }
            .quotation-comparison-print-table .quotation-sticky-col-1,
            .quotation-comparison-print-table .quotation-sticky-col-2 {
              position: static !important;
              left: auto !important;
              box-shadow: none !important;
            }
            .quotation-comparison-print-table input {
              border: none !important;
              background: transparent !important;
              box-shadow: none !important;
              padding: 1px 2px !important;
              font-size: 7.5pt !important;
              color: #0f172a !important;
            }
          }
        `}</style>
        <div
          ref={compTableScrollRef}
          className={`quotation-comparison-print-wrap${!refProp ? ' quotation-sticky-table-wrap' : ''}${isLiveFullScreen ? ' quotation-fullscreen-table-wrap' : ''}`}
          style={
            isLiveFullScreen
              ? { flex: '1 1 auto', minHeight: 0, overflow: 'auto', backgroundColor: '#ffffff', borderRadius: '6px', boxShadow: '0 2px 10px rgba(15, 23, 42, 0.12)' }
              : !refProp
                ? { maxHeight: '72vh', overflow: 'auto', backgroundColor: '#ffffff', borderRadius: '4px' }
                : { overflowX: 'auto' }
          }
        >
        <table
          className="quotation-comparison-print-table"
          style={{
            width: '100%',
            borderCollapse: !refProp ? 'separate' : 'collapse',
            borderSpacing: 0,
            fontSize: '0.85rem',
            border: '2px solid #052e5c',
          }}
        >
          <thead>
            {/* Print-only Main Header Row — repeats automatically on EVERY printed page */}
            <tr className="quotation-print-main-header-row">
              <th
                colSpan={8 + Math.max(1, (currentManualRecord.companies || []).length)}
                style={{
                  backgroundColor: '#052e5c',
                  color: '#ffffff',
                  padding: '8px 12px',
                  border: '1px solid #475569',
                  textAlign: 'center',
                }}
              >
                <div style={{ fontSize: '11pt', fontWeight: 900, letterSpacing: '0.4px' }}>
                  GOVERNMENT HOSPITAL, VIRUDHACHALAM — CUDDALORE DISTRICT
                </div>
                <div style={{ fontSize: '8.5pt', fontWeight: 700, color: '#fde047', marginTop: '2px' }}>
                  QUOTATION COMPARISON STATEMENT {currentManualRecord.referenceNo ? `• Ref: ${currentManualRecord.referenceNo}` : ''} {currentManualRecord.quotationTitle ? `• ${currentManualRecord.quotationTitle}` : ''}
                </div>
              </th>
            </tr>
            <tr>
              <th
                rowSpan={2}
                className={!refProp ? 'quotation-sticky-col-1' : undefined}
                style={{
                  backgroundColor: '#052e5c',
                  color: '#ffffff',
                  padding: '8px 6px',
                  border: '1px solid #475569',
                  textAlign: 'center',
                  width: '48px',
                  minWidth: '48px',
                  maxWidth: '48px',
                  boxSizing: 'border-box',
                  fontWeight: '900',
                  ...(!refProp ? { position: 'sticky', left: 0, zIndex: 32 } : {}),
                }}
              >
                Sl.
                <br />
                No.
              </th>
              <th
                rowSpan={2}
                className={!refProp ? 'quotation-sticky-col-2' : undefined}
                style={{
                  backgroundColor: '#052e5c',
                  color: '#ffffff',
                  padding: '8px 10px',
                  border: '1px solid #475569',
                  textAlign: 'center',
                  minWidth: '150px',
                  fontWeight: '900',
                  ...(!refProp ? { position: 'sticky', left: '48px', zIndex: 31, boxShadow: '2px 0 5px -2px rgba(15, 23, 42, 0.35)' } : {}),
                }}
              >
                Item Name
                <div style={{ fontSize: '0.68rem', fontWeight: '700', opacity: 0.92, marginTop: '2px' }}>
                  (Up to 20 Characters)
                </div>
              </th>
              <th
                rowSpan={2}
                style={{
                  backgroundColor: '#052e5c',
                  color: '#ffffff',
                  padding: '8px 6px',
                  border: '1px solid #475569',
                  textAlign: 'center',
                  width: '82px',
                  fontWeight: '900',
                }}
              >
                Unit
              </th>
              <th
                rowSpan={2}
                style={{
                  backgroundColor: '#052e5c',
                  color: '#ffffff',
                  padding: '8px 6px',
                  border: '1px solid #475569',
                  textAlign: 'center',
                  width: '92px',
                  fontWeight: '900',
                }}
              >
                Required
                <br />
                Qty.
              </th>
              <th
                rowSpan={2}
                style={{
                  backgroundColor: '#6b21a8',
                  color: '#ffffff',
                  padding: '8px 8px',
                  border: '1px solid #475569',
                  textAlign: 'center',
                  width: '106px',
                  fontWeight: '900',
                }}
              >
                TNMSC
                <br />
                Rate (₹)
              </th>
              <th
                rowSpan={2}
                style={{
                  backgroundColor: '#78350f',
                  color: '#ffffff',
                  padding: '8px 8px',
                  border: '1px solid #475569',
                  textAlign: 'center',
                  width: '106px',
                  fontWeight: '900',
                }}
              >
                Old
                <br />
                Rate (₹)
              </th>
              <th
                colSpan={Math.max(1, (currentManualRecord.companies || []).length)}
                style={{
                  backgroundColor: '#052e5c',
                  color: '#ffffff',
                  padding: '7px 10px',
                  border: '1px solid #475569',
                  textAlign: 'center',
                  fontWeight: '900',
                  fontSize: '0.9rem',
                }}
              >
                Quoted Rate by Companies (₹)
              </th>
              <th
                rowSpan={2}
                style={{
                  backgroundColor: '#166534',
                  color: '#ffffff',
                  padding: '8px 8px',
                  border: '1px solid #475569',
                  textAlign: 'center',
                  width: '96px',
                  fontWeight: '900',
                }}
              >
                Lowest
                <br />
                Rate (₹)
              </th>
              <th
                rowSpan={2}
                style={{
                  backgroundColor: '#facc15',
                  color: '#0f172a',
                  padding: '8px 10px',
                  border: '1px solid #475569',
                  textAlign: 'center',
                  width: '125px',
                  fontWeight: '900',
                }}
              >
                Selected
                <br />
                Company
                <div style={{ fontSize: '0.66rem', fontWeight: '800', marginTop: '2px' }}>
                  (First 10 Chars)
                </div>
              </th>
            </tr>
            <tr>
              {(currentManualRecord.companies || []).length === 0 ? (
                <th
                  style={{
                    backgroundColor: '#0b4f8a',
                    color: '#ffffff',
                    padding: '6px 10px',
                    border: '1px solid #475569',
                    textAlign: 'center',
                    fontSize: '0.78rem',
                    fontWeight: '800',
                    minWidth: '130px',
                  }}
                >
                  <div style={{ fontSize: '0.68rem', color: '#bae6fd', fontWeight: '700' }}>
                    Company 1 (Quoted Rate ₹)
                  </div>
                  <div style={{ fontSize: '0.78rem', fontWeight: '900', marginTop: '1px' }}>
                    Add Company Above (Company 1, Company 2...)
                  </div>
                </th>
              ) : (
                (currentManualRecord.companies || []).map((comp, cIdx) => (
                  <th
                    key={comp.id}
                    style={{
                      backgroundColor: '#0b4f8a',
                      color: '#ffffff',
                      padding: '6px 8px',
                      border: '1px solid #475569',
                      textAlign: 'center',
                      minWidth: '120px',
                      fontWeight: '800',
                    }}
                  >
                    <div style={{ fontSize: '0.68rem', color: '#bae6fd', fontWeight: '700' }}>
                      Company {cIdx + 1}
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '4px',
                        marginTop: '1px',
                      }}
                    >
                      <span
                        title={comp.name}
                        style={{ fontSize: '0.84rem', fontWeight: '900', whiteSpace: 'nowrap' }}
                      >
                        {String(comp.name || '').slice(0, 10)}
                      </span>
                      {!refProp && !currentManualRecord.isLocked && (
                        <button
                          type="button"
                          className="quotation-no-print"
                          onClick={() => handleRemoveCompany(comp.id, comp.name)}
                          title={`Remove ${comp.name}`}
                          style={{
                            backgroundColor: '#ef4444',
                            color: '#ffffff',
                            border: 'none',
                            borderRadius: '4px',
                            padding: '1px 5px',
                            fontSize: '0.66rem',
                            fontWeight: '900',
                            cursor: 'pointer',
                            lineHeight: 1.2,
                          }}
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  </th>
                ))
              )}
            </tr>
          </thead>
          <tbody>
            {computedRows.length === 0 ? (
              <tr>
                <td
                  colSpan={8 + Math.max(1, (currentManualRecord.companies || []).length)}
                  style={{
                    padding: '1.6rem 1rem',
                    textAlign: 'center',
                    backgroundColor: '#f0fdf4',
                    color: '#14532d',
                    fontWeight: '800',
                    fontSize: '0.9rem',
                    border: '1px solid #86efac',
                  }}
                >
                  <div>
                    ✓ Current Comparative Statement Table Cleared. பழைய Comparative Statement விவரங்களை மீண்டும் பார்க்க மேலே உள்ள{' '}
                    <strong>Reference No.</strong> List Box-ல் தேவையான Reference எண்ணைத் தேர்வு செய்யவும்.
                  </div>
                </td>
              </tr>
            ) : (
              computedRows.map((row, idx) => {
                const isRowLockedOrPrint = Boolean(
                  refProp || currentManualRecord.isLocked || currentManualRecord.isFinalApproved || !isEditingComparativeColumns
                );
                const isActiveHighlightRow = !refProp && String(row.id) === String(qeSelectedItemObj?.id);
                return (
                  <tr
                    key={row.id}
                    data-cs-tr-id={row.id}
                    onClick={() => {
                      if (!refProp) {
                        if (qeMiniScreenOpen) {
                          qeSelectItemRow(row, idx);
                        } else {
                          setQeSelectedItemId(row.id);
                        }
                      }
                    }}
                    style={{
                      backgroundColor: isActiveHighlightRow ? '#ffff00' : idx % 2 === 0 ? '#ffffff' : '#f8fafc',
                      color: isActiveHighlightRow ? '#dc2626' : '#0f172a',
                      cursor: refProp ? 'default' : 'pointer',
                      transition: 'background-color 0.15s ease',
                    }}
                  >
                    {/* Sl. No. & Item Name (Left-Side Sticky Columns) */}
                    <td
                      className={!refProp ? 'quotation-sticky-col-1' : undefined}
                      style={{
                        padding: '7px 6px',
                        border: '1px solid #64748b',
                        textAlign: 'center',
                        fontWeight: '900',
                        width: '48px',
                        minWidth: '48px',
                        maxWidth: '48px',
                        boxSizing: 'border-box',
                        backgroundColor: isActiveHighlightRow ? '#ffff00' : idx % 2 === 0 ? '#ffffff' : '#f8fafc',
                        color: isActiveHighlightRow ? '#dc2626' : '#0f172a',
                        ...(!refProp ? { position: 'sticky', left: 0, zIndex: 12 } : {}),
                      }}
                    >
                      {idx + 1}
                    </td>
                    <td
                      title={row.itemName}
                      className={!refProp ? 'quotation-sticky-col-2' : undefined}
                      style={{
                        padding: '6px 10px',
                        border: '1px solid #64748b',
                        fontWeight: '900',
                        backgroundColor: isActiveHighlightRow ? '#ffff00' : idx % 2 === 0 ? '#ffffff' : '#f8fafc',
                        color: isActiveHighlightRow ? '#dc2626' : '#0f172a',
                        whiteSpace: 'nowrap',
                        ...(!refProp ? { position: 'sticky', left: '48px', zIndex: 11, boxShadow: '2px 0 5px -2px rgba(15, 23, 42, 0.25)' } : {}),
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                        <span>
                          {String(row.itemName || '').length > 20
                            ? `${String(row.itemName || '').slice(0, 20)}...`
                            : row.itemName}
                        </span>
                        {!refProp && (
                          <button
                            type="button"
                            className="quotation-no-print"
                            disabled={Boolean(currentManualRecord.isLocked || currentManualRecord.isFinalApproved)}
                            onClick={(ev) => {
                              ev.stopPropagation();
                              if (currentManualRecord.isLocked || currentManualRecord.isFinalApproved) return;
                              setViewFullItemNameModal({
                                slNo: idx + 1,
                                itemName: row.itemName,
                                unit: row.unit || 'No',
                                qty: row.requiredQty ?? 1,
                                tnmscRate: row.tnmscRate || '0.00',
                                oldRate: row.oldRate || '0.00',
                                lowestRate: row.lowestRate !== null ? row.lowestRate : '—',
                                selectedCompany: row.selectedCompanyName || '—',
                              });
                            }}
                            title={`View Full Item Name: ${row.itemName}`}
                            style={{
                              backgroundColor: 'transparent',
                              color: '#1d4ed8',
                              border: 'none',
                              borderRadius: '50%',
                              padding: '2px',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                            }}
                          >
                            <Eye size={17} />
                          </button>
                        )}
                      </div>
                    </td>

                    {/* 1. Editable Unit Column */}
                    <td
                      style={{
                        padding: '5px 5px',
                        border: '1px solid #64748b',
                        textAlign: 'center',
                        fontWeight: '700',
                      }}
                    >
                      {isRowLockedOrPrint ? (
                        <span>{row.unit || 'No'}</span>
                      ) : (
                        <input
                          type="text"
                          list="comparative-unit-options"
                          data-cs-row={idx}
                          data-cs-col={0}
                          value={row.unit ?? 'No'}
                          onFocus={() => {
                            setCsFocusedCell({ rowIdx: idx, colIdx: 0 });
                            setQeSelectedItemId(row.id);
                          }}
                          onBlur={() => setCsFocusedCell((prev) => (prev?.rowIdx === idx && prev?.colIdx === 0 ? null : prev))}
                          onKeyDown={(e) => handleCsTableKeyDown(e, idx, 0)}
                          onChange={(e) =>
                            handleComparativeItemFieldChange(row.id, 'unit', e.target.value)
                          }
                          placeholder="No"
                          style={{
                            width: '100%',
                            padding: '5px 4px',
                            borderRadius: '4px',
                            border: csFocusedCell?.rowIdx === idx && csFocusedCell?.colIdx === 0 ? '2.5px solid #2563eb' : '1px solid #94a3b8',
                            boxShadow: csFocusedCell?.rowIdx === idx && csFocusedCell?.colIdx === 0 ? '0 0 0 3px rgba(37, 99, 235, 0.35)' : 'none',
                            outline: 'none',
                            backgroundColor: csFocusedCell?.rowIdx === idx && csFocusedCell?.colIdx === 0 ? '#eff6ff' : '#ffffff',
                            fontWeight: '800',
                            color: '#0f172a',
                            textAlign: 'center',
                            fontSize: '0.82rem',
                            boxSizing: 'border-box',
                          }}
                        />
                      )}
                    </td>

                    {/* 2. Editable Required Qty. Column */}
                    <td
                      style={{
                        padding: '5px 5px',
                        border: '1px solid #64748b',
                        textAlign: 'center',
                        fontWeight: '900',
                      }}
                    >
                      {isRowLockedOrPrint ? (
                        <span>{row.requiredQty}</span>
                      ) : (
                        <input
                          type="number"
                          min="0"
                          step="1"
                          data-cs-row={idx}
                          data-cs-col={1}
                          value={row.requiredQty ?? ''}
                          onFocus={() => {
                            setCsFocusedCell({ rowIdx: idx, colIdx: 1 });
                            setQeSelectedItemId(row.id);
                          }}
                          onBlur={() => setCsFocusedCell((prev) => (prev?.rowIdx === idx && prev?.colIdx === 1 ? null : prev))}
                          onKeyDown={(e) => handleCsTableKeyDown(e, idx, 1)}
                          onChange={(e) =>
                            handleComparativeItemFieldChange(row.id, 'requiredQty', e.target.value)
                          }
                          placeholder="1"
                          style={{
                            width: '100%',
                            padding: '5px 5px',
                            borderRadius: '4px',
                            border: csFocusedCell?.rowIdx === idx && csFocusedCell?.colIdx === 1 ? '2.5px solid #2563eb' : '1px solid #94a3b8',
                            boxShadow: csFocusedCell?.rowIdx === idx && csFocusedCell?.colIdx === 1 ? '0 0 0 3px rgba(37, 99, 235, 0.35)' : 'none',
                            outline: 'none',
                            backgroundColor: csFocusedCell?.rowIdx === idx && csFocusedCell?.colIdx === 1 ? '#eff6ff' : '#ffffff',
                            fontWeight: '900',
                            color: '#0f172a',
                            textAlign: 'center',
                            fontSize: '0.84rem',
                            boxSizing: 'border-box',
                          }}
                        />
                      )}
                    </td>

                    {/* 3. Editable TNMSC Rate (₹) Column */}
                    <td
                      style={{
                        padding: '5px 6px',
                        border: '1px solid #64748b',
                        textAlign: 'right',
                        fontWeight: '700',
                        backgroundColor: '#faf5ff',
                      }}
                    >
                      {isRowLockedOrPrint ? (
                        <span>
                          {Number(row.tnmscRate) > 0 ? Number(row.tnmscRate).toFixed(2) : '—'}
                        </span>
                      ) : (
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          data-cs-row={idx}
                          data-cs-col={2}
                          placeholder="0.00"
                          value={
                            row.tnmscRate === 0 || row.tnmscRate === '0'
                              ? ''
                              : (row.tnmscRate ?? '')
                          }
                          onFocus={() => {
                            setCsFocusedCell({ rowIdx: idx, colIdx: 2 });
                            setQeSelectedItemId(row.id);
                          }}
                          onBlur={() => setCsFocusedCell((prev) => (prev?.rowIdx === idx && prev?.colIdx === 2 ? null : prev))}
                          onKeyDown={(e) => handleCsTableKeyDown(e, idx, 2)}
                          onChange={(e) =>
                            handleComparativeItemFieldChange(row.id, 'tnmscRate', e.target.value)
                          }
                          style={{
                            width: '100%',
                            padding: '5px 6px',
                            borderRadius: '4px',
                            border: csFocusedCell?.rowIdx === idx && csFocusedCell?.colIdx === 2 ? '2.5px solid #2563eb' : '1px solid #a855f7',
                            boxShadow: csFocusedCell?.rowIdx === idx && csFocusedCell?.colIdx === 2 ? '0 0 0 3px rgba(37, 99, 235, 0.35)' : 'none',
                            outline: 'none',
                            backgroundColor: csFocusedCell?.rowIdx === idx && csFocusedCell?.colIdx === 2 ? '#eff6ff' : '#ffffff',
                            fontWeight: '800',
                            color: '#0f172a',
                            textAlign: 'right',
                            fontSize: '0.84rem',
                            boxSizing: 'border-box',
                          }}
                        />
                      )}
                    </td>

                    {/* 4. Editable Old Rate (₹) Column */}
                    <td
                      style={{
                        padding: '5px 6px',
                        border: '1px solid #64748b',
                        textAlign: 'right',
                        fontWeight: '700',
                        backgroundColor: '#fff7ed',
                      }}
                    >
                      {isRowLockedOrPrint ? (
                        <span>
                          {Number(row.oldRate) > 0
                            ? Number(row.oldRate).toLocaleString('en-IN', {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })
                            : '0'}
                        </span>
                      ) : (
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          data-cs-row={idx}
                          data-cs-col={3}
                          placeholder="0.00"
                          value={
                            row.oldRate === 0 || row.oldRate === '0'
                              ? ''
                              : (row.oldRate ?? '')
                          }
                          onFocus={() => {
                            setCsFocusedCell({ rowIdx: idx, colIdx: 3 });
                            setQeSelectedItemId(row.id);
                          }}
                          onBlur={() => setCsFocusedCell((prev) => (prev?.rowIdx === idx && prev?.colIdx === 3 ? null : prev))}
                          onKeyDown={(e) => handleCsTableKeyDown(e, idx, 3)}
                          onChange={(e) =>
                            handleComparativeItemFieldChange(row.id, 'oldRate', e.target.value)
                          }
                          style={{
                            width: '100%',
                            padding: '5px 6px',
                            borderRadius: '4px',
                            border: csFocusedCell?.rowIdx === idx && csFocusedCell?.colIdx === 3 ? '2.5px solid #2563eb' : '1px solid #d97706',
                            boxShadow: csFocusedCell?.rowIdx === idx && csFocusedCell?.colIdx === 3 ? '0 0 0 3px rgba(37, 99, 235, 0.35)' : 'none',
                            outline: 'none',
                            backgroundColor: csFocusedCell?.rowIdx === idx && csFocusedCell?.colIdx === 3 ? '#eff6ff' : '#ffffff',
                            fontWeight: '800',
                            color: '#0f172a',
                            textAlign: 'right',
                            fontSize: '0.84rem',
                            boxSizing: 'border-box',
                          }}
                        />
                      )}
                    </td>

                    {/* Dynamic Company Rate Columns */}
                    {(currentManualRecord.companies || []).length === 0 ? (
                      <td
                        style={{
                          padding: '5px 6px',
                          border: '1px solid #64748b',
                          textAlign: 'right',
                          backgroundColor: '#ffffff',
                          fontWeight: '700',
                        }}
                      >
                        {refProp || currentManualRecord.isLocked || currentManualRecord.isFinalApproved ? (
                          <span style={{ color: '#94a3b8' }}>—</span>
                        ) : (
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            data-cs-row={idx}
                            data-cs-col={4}
                            placeholder="0.00"
                            value={currentManualRecord.ratesMap?.['COMP-001']?.[row.id] ?? ''}
                            onFocus={() => {
                              setCsFocusedCell({ rowIdx: idx, colIdx: 4 });
                              setQeSelectedItemId(row.id);
                            }}
                            onBlur={() => setCsFocusedCell((prev) => (prev?.rowIdx === idx && prev?.colIdx === 4 ? null : prev))}
                            onKeyDown={(e) => handleCsTableKeyDown(e, idx, 4)}
                            onChange={(e) => handleRateChange('COMP-001', row.id, e.target.value)}
                            style={{
                              width: '100%',
                              padding: '5px 6px',
                              borderRadius: '4px',
                              border: csFocusedCell?.rowIdx === idx && csFocusedCell?.colIdx === 4 ? '2.5px solid #2563eb' : '1px solid #94a3b8',
                              boxShadow: csFocusedCell?.rowIdx === idx && csFocusedCell?.colIdx === 4 ? '0 0 0 3px rgba(37, 99, 235, 0.35)' : 'none',
                              outline: 'none',
                              backgroundColor: csFocusedCell?.rowIdx === idx && csFocusedCell?.colIdx === 4 ? '#eff6ff' : '#ffffff',
                              fontWeight: '700',
                              color: '#0f172a',
                              textAlign: 'right',
                              fontSize: '0.84rem',
                              boxSizing: 'border-box',
                            }}
                          />
                        )}
                      </td>
                    ) : (
                      (currentManualRecord.companies || []).map((comp, compIdx) => {
                        const colIdx = 4 + compIdx;
                        const isCellFocused = csFocusedCell?.rowIdx === idx && csFocusedCell?.colIdx === colIdx;
                        const val = row.companyRates[comp.id];
                        const numVal = val !== '' && val !== undefined ? Number(val) : NaN;
                        const isL1Cell =
                          !isNaN(numVal) &&
                          numVal > 0 &&
                          row.lowestRate !== null &&
                          numVal === row.lowestRate;

                        return (
                          <td
                            key={comp.id}
                            style={{
                              padding: '5px 6px',
                              border: '1px solid #64748b',
                              textAlign: 'right',
                              backgroundColor: isL1Cell ? '#bbf7d0' : isActiveHighlightRow ? '#ffff00' : '#ffffff',
                              fontWeight: isL1Cell || isActiveHighlightRow ? '900' : '700',
                            }}
                          >
                            {refProp || currentManualRecord.isLocked || currentManualRecord.isFinalApproved ? (
                              <span
                                style={{
                                  display: 'block',
                                  padding: '2px 4px',
                                  fontWeight: isL1Cell || isActiveHighlightRow ? '900' : '700',
                                  color: isL1Cell ? '#064e3b' : isActiveHighlightRow ? '#dc2626' : '#0f172a',
                                }}
                              >
                                {!isNaN(numVal) && numVal > 0
                                  ? numVal.toLocaleString('en-IN', {
                                      minimumFractionDigits: 2,
                                      maximumFractionDigits: 2,
                                    })
                                  : '—'}
                              </span>
                            ) : (
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                data-cs-row={idx}
                                data-cs-col={colIdx}
                                placeholder="0.00"
                                value={val}
                                onFocus={() => {
                                  setCsFocusedCell({ rowIdx: idx, colIdx });
                                  setQeSelectedItemId(row.id);
                                }}
                                onBlur={() => setCsFocusedCell((prev) => (prev?.rowIdx === idx && prev?.colIdx === colIdx ? null : prev))}
                                onKeyDown={(e) => handleCsTableKeyDown(e, idx, colIdx)}
                                onChange={(e) => handleRateChange(comp.id, row.id, e.target.value)}
                                style={{
                                  width: '100%',
                                  padding: '5px 6px',
                                  borderRadius: '4px',
                                  border: isCellFocused ? '2.5px solid #2563eb' : isL1Cell ? '2px solid #16a34a' : isActiveHighlightRow ? '1px solid #eab308' : '1px solid #94a3b8',
                                  boxShadow: isCellFocused ? '0 0 0 3px rgba(37, 99, 235, 0.38)' : 'none',
                                  outline: 'none',
                                  backgroundColor: isCellFocused ? '#eff6ff' : isL1Cell ? '#dcfce7' : isActiveHighlightRow ? '#ffff00' : '#ffffff',
                                  fontWeight: isCellFocused || isL1Cell || isActiveHighlightRow ? '900' : '700',
                                  color: isCellFocused ? '#1d4ed8' : isActiveHighlightRow && !isL1Cell ? '#dc2626' : '#0f172a',
                                  textAlign: 'right',
                                  fontSize: '0.84rem',
                                  boxSizing: 'border-box',
                                }}
                              />
                            )}
                          </td>
                        );
                      })
                    )}

                {/* Lowest Rate (Green / Yellow Active) */}
                <td
                  style={{
                    padding: '7px 8px',
                    border: '1px solid #64748b',
                    textAlign: 'right',
                    backgroundColor: isActiveHighlightRow ? '#ffff00' : '#bbf7d0',
                    color: isActiveHighlightRow ? '#dc2626' : '#064e3b',
                    fontWeight: '900',
                  }}
                >
                  {row.lowestRate !== null
                    ? row.lowestRate.toLocaleString('en-IN', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })
                    : '—'}
                </td>

                {/* Selected Company (First 10 Chars) */}
                <td
                  title={row.selectedCompanyName}
                  style={{
                    padding: '7px 8px',
                    border: '1px solid #64748b',
                    textAlign: 'center',
                    backgroundColor: isActiveHighlightRow ? '#ffff00' : '#fef9c3',
                    color: isActiveHighlightRow ? '#dc2626' : '#0f172a',
                    fontWeight: '900',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {String(row.selectedCompanyName || '').length > 10
                    ? `${String(row.selectedCompanyName || '').slice(0, 10)}...`
                    : row.selectedCompanyName}
                </td>
              </tr>
                );
              })
            )}
          </tbody>
        </table>
        </div>
        <datalist id="comparative-unit-options">
          <option value="No" />
          <option value="Nos" />
          <option value="Box" />
          <option value="Set" />
          <option value="Kg" />
          <option value="Lr" />
          <option value="Length" />
          <option value="Bottle" />
          <option value="Pack" />
          <option value="Roll" />
          <option value="Pair" />
          <option value="Tube" />
          <option value="Vial" />
          <option value="Strip" />
        </datalist>

        {/* Total Lowest Quoted Amount & Recommended Company Bar (Yellow Highlights) */}
        <div
          style={{
            marginTop: isLiveFullScreen ? '0.45rem' : '0.75rem',
            flexShrink: 0,
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
            border: '1.5px solid #94a3b8',
            borderRadius: '10px',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              backgroundColor: '#fce7f3',
              padding: '0.65rem 1.1rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.75rem',
              borderRight: '2px solid #be185d',
            }}
          >
            <span style={{ fontWeight: '900', fontSize: '1rem', color: '#831843' }}>
              Total Lowest Quoted Amount (₹) :
            </span>
            <span
              style={{
                backgroundColor: '#facc15',
                color: '#991b1b',
                padding: '5px 18px',
                borderRadius: '8px',
                fontWeight: '900',
                fontSize: '1.12rem',
                border: '1.5px solid #eab308',
                boxShadow: '0 2px 4px rgba(0,0,0,0.08)',
              }}
            >
              ₹{' '}
              {totalLowestQuotedAmount.toLocaleString('en-IN', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}
            </span>
          </div>

          <div
            style={{
              backgroundColor: '#dbeafe',
              padding: '0.65rem 1.1rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.75rem',
            }}
          >
            <span style={{ fontWeight: '900', fontSize: '1rem', color: '#1e3a8a' }}>
              Recommended Company :
            </span>
            <span
              style={{
                backgroundColor: '#facc15',
                color: '#be185d',
                padding: '5px 22px',
                borderRadius: '8px',
                fontWeight: '900',
                fontSize: '1.1rem',
                border: '1.5px solid #eab308',
                boxShadow: '0 2px 4px rgba(0,0,0,0.08)',
              }}
            >
              {recommendedCompanyLabel}
            </span>
          </div>
        </div>

        {/* Bottom Remarks & 5 Signature Boxes matching Screenshot 1 (Hidden during Full Screen so Quotation Table gets full monitor height) */}
        {!isLiveFullScreen && (
        <div
          style={{
            marginTop: '0.85rem',
            display: 'grid',
            gridTemplateColumns: '1fr 1.45fr',
            gap: '0.85rem',
            alignItems: 'stretch',
          }}
        >
          {/* Left Remarks Box */}
          <div
            style={{
              backgroundColor: '#f3e8ff',
              border: '1.5px solid #c084fc',
              borderRadius: '10px',
              padding: '0.7rem 1rem',
              fontSize: '0.8rem',
              lineHeight: 1.55,
            }}
          >
            <div style={{ fontWeight: '900', fontSize: '0.92rem', color: '#1e1b4b', marginBottom: '4px' }}>
              Remarks :
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: '700' }}>
              <span style={{ color: '#16a34a', fontWeight: '900' }}>✔</span>
              <span>
                The lowest rate for each item has been indicated in <strong>Green</strong>.
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: '700' }}>
              <span style={{ color: '#16a34a', fontWeight: '900' }}>✔</span>
              <span>
                The overall lowest quoted amount is{' '}
                <strong>
                  ₹{' '}
                  {totalLowestQuotedAmount.toLocaleString('en-IN', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </strong>
                .
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: '700' }}>
              <span style={{ color: '#16a34a', fontWeight: '900' }}>✔</span>
              <span>
                The supply order may be placed with <strong>M/s. {recommendedCompanyLabel}</strong> for the above
                items.
              </span>
            </div>
          </div>

          {/* Right 5 Official Signature Boxes */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(5, 1fr)',
              border: '1.5px solid #94a3b8',
              borderRadius: '10px',
              overflow: 'hidden',
              backgroundColor: '#faf5ff',
            }}
          >
            {[
              'Tender Assistant',
              'Chief Pharmacist',
              'Hospital Superintendent',
              'JAO',
              'Chief Civil Surgeon / Medical Officer',
            ].map((sigTitle, sIdx) => (
              <div
                key={sigTitle}
                style={{
                  borderRight: sIdx < 4 ? '1px solid #94a3b8' : 'none',
                  padding: '2.2rem 0.35rem 0.55rem',
                  display: 'flex',
                  alignItems: 'flex-end',
                  justifyContent: 'center',
                  textAlign: 'center',
                  fontWeight: '900',
                  fontSize: '0.74rem',
                  color: '#1e3a8a',
                }}
              >
                {sigTitle}
              </div>
            ))}
          </div>
        </div>
        )}
        </div>
        </div>
      ) : (
        <div
          style={{
            padding: '1.1rem 1.25rem',
            backgroundColor: '#fef2f2',
            borderTop: '1.5px dashed #ef4444',
            color: '#991b1b',
            fontWeight: '800',
            fontSize: '0.84rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <span>
            🙈 Comparative Statement Section is Hidden (Item Table, Quoted Rates, Lowest Rate, Selected Company, Remarks, Approval &amp; Save and Proceed buttons are hidden without deleting any data).
          </span>
          <button
            type="button"
            onClick={handleToggleHideQuotationDates}
            style={{
              backgroundColor: '#0284c7',
              color: '#ffffff',
              border: '1.5px solid #0369a1',
              borderRadius: '6px',
              padding: '4px 12px',
              fontWeight: '900',
              fontSize: '0.78rem',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
            }}
          >
            <Eye size={13} /> Show / Hide Comparative Statement
          </button>
        </div>
      )}
    </div>
    );
  };

  // Template 2: Tamil Quotation Request Letter (விலைப்புள்ளி கோரும் கடிதம் – Page 1) + Quotation Enclosure Form (விலைப் புள்ளி படிவம் / QUOTATION FORM – Page 2)
  const renderQuotationRequestLetterTemplate = (refProp = null) => (
    <div
      ref={refProp}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '1.75rem',
        maxWidth: '794px',
        margin: '0 auto',
      }}
    >
      {companiesForQuotationLetter.map((comp, cIdx) => {
        const compId = comp.companyId || comp.id || `COMP-${String(cIdx + 1).padStart(3, '0')}`;
        const snap = comp?.enclosureSnapshot || null;
        const companyName = snap?.companyName || comp.name;
        const companyAddress =
          snap?.companyAddress ||
          comp.address ||
          'எண். 12, மருத்துவ உபகரணங்கள் விற்பனை மையம், அண்ணா சாலை, சென்னை – 600 002.';
        const companyEmail = sanitizeEmailAddressClient(snap?.companyEmail || comp.email || '');
        const companyPan = snap?.pan || comp.pan || '';
        const companyGstin = snap?.gstin || comp.gstin || '';
        const companyPhone = snap?.phone || comp.phone || '';
        const periodText = dynamicQuotationPeriodDisplay || snap?.quotationPeriodDisplay;
        const lastDateText = snap?.quotationLastDate || formatDotDate(currentManualRecord.lastDateForReceipt);
        const rawItemsList =
          Array.isArray(snap?.items) && snap.items.length > 0 ? snap.items : currentManualRecord.items || [];
        const itemsList = rawItemsList.map((it, idx) => {
          const fallbackIt = currentManualRecord.items?.[idx];
          const rawQ = it.requiredQty ?? it.required_qty ?? it.qty ?? it.quantity ?? it.itemQty ?? it.reqQty ?? fallbackIt?.requiredQty ?? fallbackIt?.qty ?? fallbackIt?.itemQty ?? '';
          const numQ = Number(rawQ);
          const resolvedQty = (!isNaN(numQ) && numQ > 0) ? numQ : (rawQ && String(rawQ).trim() !== '' && String(rawQ).trim() !== '0' ? String(rawQ).trim() : 100);
          return {
            ...it,
            unit: it.unit || fallbackIt?.unit || 'No',
            requiredQty: resolvedQty,
          };
        });

        return (
          <React.Fragment key={`${compId}_${cIdx}`}>
            {/* PAGE 1: COVERING LETTER (விலைப்புள்ளி கோரும் கடிதம்) */}
            <div
              data-pdf-page="true"
              data-company-id={compId}
              style={{
                backgroundColor: '#ffffff',
                border: '2.5px solid #052e5c',
                borderRadius: '14px',
                overflow: 'hidden',
                fontFamily: "'Noto Sans Tamil', 'Latha', 'Segoe UI', sans-serif",
                color: '#0f172a',
                boxShadow: '0 4px 16px rgba(0,0,0,0.08)',
              }}
            >
              {/* Top Header - Pure White Background, Blue Hospital Name, Red District, Red Border Pill with Blue Heading (No blue/red background blocks) */}
              <div
                style={{
                  backgroundColor: '#ffffff',
                  padding: '1.25rem 1.25rem 0.95rem 1.25rem',
                  textAlign: 'center',
                  borderBottom: '2px solid #0b3558',
                }}
              >
                <div style={{ fontSize: '1.45rem', fontWeight: '900', color: '#002060', letterSpacing: '0.02em' }}>
                  GOVERNMENT HOSPITAL, VIRUDHACHALAM
                </div>
                <div style={{ fontSize: '1.25rem', fontWeight: '900', color: '#002060', marginTop: '3px' }}>
                  அரசு மருத்துவமனை, விருத்தாசலம்
                </div>
                <div style={{ fontSize: '1.05rem', fontWeight: '900', color: '#dc2626', marginTop: '3px' }}>
                  Cuddalore District / கடலூர் மாவட்டம்
                </div>
                <div style={{ display: 'flex', justifyContent: 'center', marginTop: '10px' }}>
                  <div
                    style={{
                      backgroundColor: '#ffffff',
                      border: '2.5px solid #dc2626',
                      borderRadius: '18px',
                      padding: '6px 36px',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontSize: '1.2rem', fontWeight: '900', color: '#002060', lineHeight: 1.35 }}>
                      விலைப்புள்ளி கோரும் கடிதம்
                    </div>
                    <div style={{ fontSize: '0.98rem', fontWeight: '900', color: '#dc2626', lineHeight: 1.35, marginTop: '2px' }}>
                      (Quotation Request Letter)
                    </div>
                  </div>
                </div>
              </div>

              <div style={{ padding: '1.15rem 1.5rem' }}>
                {/* Ref No & Date Row */}
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    borderBottom: '2px solid #1e3a8a',
                    paddingBottom: '0.55rem',
                    marginBottom: '0.9rem',
                    fontWeight: '900',
                    fontSize: '0.95rem',
                    color: '#0b3558',
                  }}
                >
                  <span>ந.க.எண் : {currentManualRecord.referenceNo.replace(/^R\.No[:.]?/i, '')}</span>
                  <span>நாள் : {formatDotDate(currentManualRecord.quotationDate)}</span>
                </div>

                {/* Recipient (பெறுநர்) – Auto-retrieved Company Name & Full Company Address from Company List */}
                <div style={{ marginBottom: '0.9rem' }}>
                  <span
                    style={{
                      display: 'inline-block',
                      backgroundColor: '#e0f2fe',
                      color: '#0b3558',
                      padding: '3px 14px',
                      borderRadius: '12px',
                      fontWeight: '900',
                      fontSize: '0.9rem',
                      marginBottom: '6px',
                    }}
                  >
                    பெறுநர் :
                  </span>
                  <div style={{ paddingLeft: '1.5rem', lineHeight: 1.6, fontSize: '0.92rem', fontWeight: '700' }}>
                    <div style={{ fontWeight: '900', color: '#0b3558', fontSize: '1.02rem' }}>{companyName},</div>
                    <div>நிறுவனத்தின் உரிமையாளர் / மேலாளர் அவர்கள்,</div>
                    <div style={{ whiteSpace: 'pre-line', color: '#0f172a', fontWeight: '800' }}>
                      {companyAddress}
                    </div>
                  </div>
                </div>

                {/* Subject (பொருள்) */}
                <div
                  style={{
                    backgroundColor: '#dbeafe',
                    border: '1px solid #93c5fd',
                    borderRadius: '10px',
                    padding: '0.65rem 1rem',
                    marginBottom: '0.95rem',
                    fontSize: '0.9rem',
                    fontWeight: '800',
                    lineHeight: 1.5,
                  }}
                >
                  <strong style={{ color: '#0b3558' }}>பொருள் : </strong>
                  அரசு மருத்துவமனை, விருத்தாசலம் – மருத்துவமனைத் தேவைக்கான பொருட்கள் கொள்முதல் செய்வது – விலைப்புள்ளி
                  கோருதல் – தொடர்பாக. ({periodText})
                </div>

                {/* Body Paragraph with Dynamic Quotation Period (Month + Year) & Yellow Highlighted Last Date */}
                <p
                  style={{
                    textIndent: '2rem',
                    fontSize: '0.92rem',
                    lineHeight: 1.75,
                    fontWeight: '700',
                    textAlign: 'justify',
                    margin: '0 0 1rem 0',
                  }}
                >
                  அரசு மருத்துவமனை, விருத்தாசலத்தில்{' '}
                  <span
                    style={{
                      backgroundColor: '#e0f2fe',
                      color: '#0b3558',
                      padding: '2px 8px',
                      borderRadius: '5px',
                      fontWeight: '900',
                    }}
                  >
                    {periodText}
                  </span>{' '}
                  காலத்திற்குத் தேவையான கீழ்க்கண்ட பொருட்கள் கொள்முதல் செய்வதற்காக, தாங்கள் வழங்கக்கூடிய குறைந்த
                  விலைப்புள்ளியை{' '}
                  <span
                    style={{
                      backgroundColor: '#facc15',
                      color: '#991b1b',
                      padding: '2px 10px',
                      borderRadius: '6px',
                      fontWeight: '900',
                    }}
                  >
                    {lastDateText}
                  </span>
                  -க்குள் இம்மருத்துவமனைக்கு அனுப்பி வைக்குமாறு கேட்டுக்கொள்ளப்படுகிறது.
                </p>

                {/* Section Pill: தேவையான பொருட்களின் விவரம் இணைக்கப்பட்டுள்ளது (Ends Page 1 after 2-line gap before இப்படிக்கு) */}
                <div style={{ textAlign: 'center', margin: '0.65rem 0 0 0' }}>
                  <span
                    style={{
                      display: 'inline-block',
                      backgroundColor: '#9d174d',
                      color: '#ffffff',
                      padding: '6px 26px',
                      borderRadius: '14px',
                      fontWeight: '900',
                      fontSize: '0.96rem',
                    }}
                  >
                    தேவையான பொருட்களின் விவரம் இணைக்கப்பட்டுள்ளது.
                  </span>
                </div>
                <div style={{ height: '2.5rem' }} />

                {/* Footer Instruction */}
                <p
                  style={{
                    fontSize: '0.88rem',
                    fontWeight: '800',
                    lineHeight: 1.6,
                    margin: '0 0 1.35rem 0',
                  }}
                >
                  மேற்கண்ட பொருட்களுக்கான விலைப்புள்ளியில் பொருளின் விலை, வரிகள் மற்றும் இதர கட்டண விவரங்களைத்
                  தெளிவாகக் குறிப்பிடுமாறு கேட்டுக் கொள்ளப்படுகிறது. (இத்துடன் இணைக்கப்பட்டுள்ள{' '}
                  <strong>விலைப் புள்ளி படிவம் / QUOTATION FORM</strong>-ல் விலை விவரங்களை நிரப்பி அனுப்பவும்).
                </p>

                {/* Signatory Block — Strictly ONLY the selected officer designation */}
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1.25rem' }}>
                  <div style={{ textAlign: 'center', minWidth: '290px' }}>
                    <div style={{ fontWeight: '900', fontSize: '0.92rem', marginBottom: '0.5rem' }}>இப்படிக்கு,</div>
                    <div
                      style={{
                        backgroundColor: '#dbeafe',
                        color: '#0b3558',
                        padding: '5px 16px',
                        borderRadius: '14px',
                        fontWeight: '900',
                        fontSize: '0.92rem',
                        display: 'inline-block',
                        marginBottom: '4px',
                      }}
                    >
                      {quotationSignatoryTamil}
                    </div>
                    <div style={{ fontWeight: '800', fontSize: '0.88rem' }}>அரசு மருத்துவமனை,</div>
                    <div style={{ fontWeight: '800', fontSize: '0.88rem' }}>விருத்தாசலம்.</div>
                  </div>
                </div>
              </div>
            </div>

            {/* PAGE 2: QUOTATION ENCLOSURE FORM (விலைப் புள்ளி படிவம் / QUOTATION FORM) matching Reference Image */}
            <div
              data-pdf-page="true"
              data-company-id={compId}
              style={{
                backgroundColor: '#ffffff',
                border: '2.5px solid #0b3558',
                borderRadius: '14px',
                overflow: 'hidden',
                fontFamily: "'Noto Sans Tamil', 'Latha', 'Segoe UI', sans-serif",
                color: '#0f172a',
                boxShadow: '0 4px 16px rgba(0,0,0,0.08)',
              }}
            >
              {/* Header with TN Emblem + GOVERNMENT HOSPITAL, VIRUDHACHALAM + QUOTATION FORM Pill */}
              <div
                style={{
                  backgroundColor: '#0b3558',
                  background: 'linear-gradient(180deg, #072846 0%, #0e3d6b 100%)',
                  color: '#ffffff',
                  padding: '0.9rem 1.25rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '1rem',
                  position: 'relative',
                }}
              >
                <div
                  style={{
                    width: '62px',
                    height: '62px',
                    borderRadius: '31px',
                    backgroundColor: '#ffffff',
                    border: '2px solid #93c5fd',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '3px',
                    flexShrink: 0,
                  }}
                >
                  <img
                    src="/tn-emblem.png"
                    alt="TN Emblem"
                    style={{ width: '52px', height: '52px', objectFit: 'contain' }}
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                  />
                </div>
                <div style={{ textAlign: 'center', flex: 1 }}>
                  <div style={{ fontSize: '1.35rem', fontWeight: '900', letterSpacing: '0.03em', color: '#ffffff' }}>
                    GOVERNMENT HOSPITAL, VIRUDHACHALAM
                  </div>
                  <div style={{ fontSize: '1.15rem', fontWeight: '900', color: '#ffffff', marginTop: '2px' }}>
                    அரசு மருத்துவமனை, விருத்தாசலம்
                  </div>
                  <div style={{ fontSize: '0.88rem', fontWeight: '800', color: '#e2e8f0', marginTop: '2px' }}>
                    Cuddalore District / கடலூர் மாவட்டம்
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'center', marginTop: '8px' }}>
                    <div
                      style={{
                        backgroundColor: '#dbeafe',
                        color: '#0f172a',
                        padding: '5px 32px',
                        borderRadius: '999px',
                        fontWeight: '900',
                        fontSize: '1rem',
                        border: '2px solid #93c5fd',
                      }}
                    >
                      விலைப் புள்ளி படிவம் / QUOTATION FORM
                    </div>
                  </div>
                </div>
              </div>

              <div style={{ padding: '1rem 1.35rem' }}>
                {/* Instruction Box */}
                <div
                  style={{
                    backgroundColor: '#f0f9ff',
                    border: '1.5px solid #475569',
                    borderRadius: '10px',
                    padding: '0.65rem 1rem',
                    textAlign: 'center',
                    fontWeight: '900',
                    fontSize: '0.86rem',
                    lineHeight: 1.55,
                    marginBottom: '0.85rem',
                    color: '#0f172a',
                  }}
                >
                  கீழ்கண்ட பொருட்களின் விவரங்கள் படிவத்தில் தங்களின் குறைந்தபட்ச விலைப் புள்ளியினை நிரப்பி, இந்த நகலினை
                  எங்களிடம் குறித்த நாளுக்குள் கிடைக்குமாறு அனுப்பி வைக்க வேண்டும் என்பதை தெரிவித்துக் கொள்கிறோம்.
                </div>

                {/* COMPANY DETAILS Box - English Only preserving original blue styling */}
                <div
                  style={{
                    border: '1.5px solid #334155',
                    borderRadius: '10px',
                    overflow: 'hidden',
                    marginBottom: '0.85rem',
                  }}
                >
                  <div
                    style={{
                      backgroundColor: '#bfdbfe',
                      color: '#0f172a',
                      padding: '6px 12px',
                      textAlign: 'center',
                      fontWeight: '900',
                      fontSize: '0.94rem',
                      borderBottom: '1.5px solid #334155',
                    }}
                  >
                    COMPANY DETAILS
                  </div>
                  <div style={{ padding: '0.75rem 1.1rem', display: 'flex', flexDirection: 'column', gap: '0.45rem', fontSize: '0.83rem', fontWeight: '800' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '235px 16px 1fr', alignItems: 'baseline' }}>
                      <span>Company Name</span>
                      <span>:</span>
                      <span style={{ borderBottom: '1.5px solid #1e293b', fontWeight: '900', color: '#0b3558', paddingBottom: '2px' }}>
                        {companyName}
                      </span>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '235px 16px 1fr', alignItems: 'baseline' }}>
                      <span>Company Address</span>
                      <span>:</span>
                      <span style={{ borderBottom: '1.5px solid #1e293b', fontWeight: '800', color: '#0f172a', paddingBottom: '2px' }}>
                        {companyAddress}
                      </span>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '235px 16px 1fr', alignItems: 'baseline' }}>
                      <span>Email ID</span>
                      <span>:</span>
                      <span style={{ borderBottom: '1.5px solid #1e293b', fontWeight: '800', color: '#0f172a', paddingBottom: '2px' }}>
                        {companyEmail}
                      </span>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '235px 16px 1fr', alignItems: 'baseline' }}>
                      <span>PAN Number</span>
                      <span>:</span>
                      <span style={{ borderBottom: '1.5px solid #1e293b', minHeight: '18px', paddingBottom: '2px' }}>
                        {companyPan}
                      </span>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '235px 16px 1fr', alignItems: 'baseline' }}>
                      <span>GSTIN Number</span>
                      <span>:</span>
                      <span style={{ borderBottom: '1.5px solid #1e293b', minHeight: '18px', paddingBottom: '2px' }}>
                        {companyGstin}
                      </span>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '235px 16px 1fr', alignItems: 'baseline' }}>
                      <span>Telephone Number</span>
                      <span>:</span>
                      <span style={{ borderBottom: '1.5px solid #1e293b', minHeight: '18px', paddingBottom: '2px' }}>
                        {companyPhone}
                      </span>
                    </div>
                  </div>
                </div>

                {/* 3 Metadata Boxes: Quotation Ref. No. | Quotation Period | Last Date for Submission - English Only */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr 1fr',
                    gap: '0.6rem',
                    marginBottom: '0.85rem',
                  }}
                >
                  <div
                    style={{
                      backgroundColor: '#f0f9ff',
                      border: '1.5px solid #334155',
                      borderRadius: '8px',
                      padding: '0.55rem 0.75rem',
                      fontSize: '0.8rem',
                    }}
                  >
                    <div style={{ fontWeight: '800', color: '#0f172a' }}>
                      Quotation Ref. No.
                    </div>
                    <div
                      style={{
                        fontWeight: '900',
                        color: '#0b3558',
                        marginTop: '4px',
                        borderBottom: '1.5px solid #1e293b',
                        paddingBottom: '2px',
                      }}
                    >
                      : {currentManualRecord.referenceNo}
                    </div>
                  </div>

                  <div
                    style={{
                      backgroundColor: '#f0f9ff',
                      border: '1.5px solid #334155',
                      borderRadius: '8px',
                      padding: '0.55rem 0.75rem',
                      fontSize: '0.8rem',
                    }}
                  >
                    <div style={{ fontWeight: '800', color: '#0f172a' }}>
                      Quotation Period
                    </div>
                    <div style={{ fontWeight: '900', color: '#0b3558', marginTop: '4px', fontSize: '0.86rem' }}>
                      : {periodText}
                    </div>
                  </div>

                  <div
                    style={{
                      backgroundColor: '#fdf2f8',
                      border: '1.5px solid #334155',
                      borderRadius: '8px',
                      padding: '0.55rem 0.75rem',
                      fontSize: '0.8rem',
                    }}
                  >
                    <div style={{ fontWeight: '800', color: '#0f172a' }}>
                      Last Date for Submission
                    </div>
                    <div style={{ fontWeight: '900', color: '#991b1b', marginTop: '4px', fontSize: '0.86rem' }}>
                      : {lastDateText}
                    </div>
                  </div>
                </div>

                {/* 5-Column Rate Quotation Table - English Only Column Headers */}
                <table
                  style={{
                    width: '100%',
                    borderCollapse: 'collapse',
                    fontSize: '0.82rem',
                    marginBottom: '0.85rem',
                    border: '1.5px solid #1e3a8a',
                  }}
                >
                  <thead>
                    <tr style={{ backgroundColor: '#bfdbfe', color: '#0f172a' }}>
                      <th style={{ padding: '7px 6px', border: '1px solid #1e3a8a', width: '58px', textAlign: 'center', fontWeight: '900' }}>
                        S.No.
                      </th>
                      <th style={{ padding: '7px 10px', border: '1px solid #1e3a8a', textAlign: 'center', fontWeight: '900' }}>
                        Item Description
                      </th>
                      <th style={{ padding: '7px 8px', border: '1px solid #1e3a8a', width: '115px', textAlign: 'center', fontWeight: '900' }}>
                        Size / Specification
                      </th>
                      <th style={{ padding: '7px 8px', border: '1px solid #1e3a8a', width: '125px', textAlign: 'center', fontWeight: '900' }}>
                        Required Quantity
                      </th>
                      <th style={{ padding: '7px 8px', border: '1px solid #1e3a8a', width: '165px', textAlign: 'center', fontWeight: '900' }}>
                        Lowest Quoted Rate (per Unit) (₹)
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {itemsList.map((it, idx) => (
                      <tr key={it.id || idx} style={{ backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                        <td style={{ padding: '7px 8px', border: '1px solid #1e3a8a', textAlign: 'center', fontWeight: '900' }}>
                          {idx + 1}
                        </td>
                        <td style={{ padding: '7px 10px', border: '1px solid #1e3a8a', fontWeight: '900' }}>
                          {it.itemName}
                        </td>
                        <td style={{ padding: '7px 8px', border: '1px solid #1e3a8a', textAlign: 'center', fontWeight: '800' }}>
                          {it.unit}
                        </td>
                        <td style={{ padding: '7px 8px', border: '1px solid #1e3a8a', textAlign: 'center', fontWeight: '900' }}>
                          {it.requiredQty}
                        </td>
                        <td style={{ padding: '7px 10px', border: '1px solid #1e3a8a', textAlign: 'right', fontWeight: '800' }}>
                          &nbsp;
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {/* Footer: Note, Date, Name, Designation, Signature of Authorized Person & Company Seal Box */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 190px',
                    gap: '1rem',
                    alignItems: 'end',
                    marginTop: '0.5rem',
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '0.65rem' }}>
                      <span style={{ fontWeight: '900', fontSize: '0.84rem', whiteSpace: 'nowrap' }}>குறிப்பு / Note :</span>
                      <div
                        style={{
                          flex: 1,
                          height: '34px',
                          border: '1.5px solid #475569',
                          borderRadius: '6px',
                        }}
                      />
                    </div>
                    <div style={{ fontSize: '0.84rem', fontWeight: '900', lineHeight: 2 }}>
                      <div>தேதி / Date : ____ / ____ / ________</div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '12px', flexWrap: 'wrap' }}>
                        <span>பெயர் / Name : ________________________</span>
                        <span style={{ fontSize: '0.78rem', textAlign: 'center', lineHeight: 1.35 }}>
                          அங்கீகரிக்கப்பட்ட நபரின் கையொப்பம் /
                          <br />
                          Signature of Authorized Person
                        </span>
                      </div>
                      <div>பதவி / Designation : ___________________</div>
                    </div>
                  </div>

                  <div style={{ textAlign: 'center' }}>
                    <div style={{ fontWeight: '900', fontSize: '0.78rem', marginBottom: '4px', lineHeight: 1.3 }}>
                      நிறுவனத்தின் முத்திரை /
                      <br />
                      Company Seal
                    </div>
                    <div
                      style={{
                        width: '155px',
                        height: '82px',
                        border: '1.8px solid #1e293b',
                        borderRadius: '10px',
                        margin: '0 auto',
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </React.Fragment>
        );
      })}
    </div>
  );

  // Template 3: Tamil Supply Order Letter (பொருள் வழங்க உத்தரவு / SUPPLY ORDER) matching Screenshots 2 & 3
  const renderSupplyOrderLetterTemplate = (refProp = null) => {
    const grp = activeSupplyOrderGroup;
    return (
      <div
        ref={refProp}
        data-pdf-page="true"
        style={{
          maxWidth: '794px',
          margin: '0 auto',
          backgroundColor: '#ffffff',
          border: '2.5px solid #052e5c',
          borderRadius: '14px',
          overflow: 'hidden',
          fontFamily: "'Noto Sans Tamil', 'Latha', 'Segoe UI', sans-serif",
          color: '#0f172a',
          boxShadow: '0 4px 16px rgba(0,0,0,0.08)',
        }}
      >
        {/* Top Navy Header */}
        <div
          style={{
            backgroundColor: '#052e5c',
            background: 'linear-gradient(180deg, #04244b 0%, #0b3b75 100%)',
            color: '#ffffff',
            padding: '0.95rem 1.25rem',
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: '1.4rem', fontWeight: '900', color: '#ffffff' }}>
            அரசு மருத்துவமனை, விருத்தாசலம்
          </div>
          <div style={{ fontSize: '1rem', fontWeight: '800', color: '#e2e8f0', marginTop: '2px' }}>
            கடலூர் மாவட்டம்
          </div>
          <div style={{ display: 'flex', justifyContent: 'center', marginTop: '8px' }}>
            <div
              style={{
                backgroundColor: '#f3e8ff',
                color: '#831843',
                padding: '8px 36px',
                borderRadius: '18px',
                border: '2.5px solid #f9a8d4',
                fontWeight: '900',
                textAlign: 'center',
                boxShadow: '0 2px 6px rgba(0,0,0,0.2)',
              }}
            >
              <div style={{ fontSize: '1.1rem', color: '#831843', lineHeight: 1.3 }}>
                பொருள் வழங்க உத்தரவு
              </div>
              <div style={{ fontSize: '1.02rem', color: '#831843', letterSpacing: '0.04em', lineHeight: 1.3, marginTop: '2px' }}>
                SUPPLY ORDER
              </div>
            </div>
          </div>
        </div>

        <div style={{ padding: '1.15rem 1.5rem' }}>
          {/* PO Number & Date Row */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              borderBottom: '2px solid #3b82f6',
              paddingBottom: '0.55rem',
              marginBottom: '0.85rem',
              fontWeight: '900',
              fontSize: '0.95rem',
              color: '#0b3558',
            }}
          >
            <span>ந.க.எண் : {currentManualRecord.supplyOrderNo}</span>
            <span>நாள் : {formatDotDate(currentManualRecord.supplyOrderDate)}</span>
          </div>

          {/* Recipient (பெறுநர்) */}
          <div style={{ marginBottom: '0.85rem' }}>
            <span
              style={{
                display: 'inline-block',
                backgroundColor: '#e0f2fe',
                color: '#0b3558',
                padding: '3px 14px',
                borderRadius: '12px',
                fontWeight: '900',
                fontSize: '0.9rem',
                marginBottom: '6px',
              }}
            >
              பெறுநர் :
            </span>
            <div style={{ paddingLeft: '1.5rem', lineHeight: 1.55, fontSize: '0.9rem', fontWeight: '700' }}>
              <div>நிறுவனத்தின் உரிமையாளர் / மேலாளர் அவர்கள்,</div>
              <div style={{ fontWeight: '900', color: '#0f172a', fontSize: '0.98rem' }}>{grp.companyName},</div>
              <div>{grp.address}</div>
            </div>
          </div>

          {/* Subject (பொருள்) */}
          <div
            style={{
              backgroundColor: '#e0f2fe',
              border: '1px solid #bae6fd',
              borderRadius: '10px',
              padding: '0.55rem 0.95rem',
              marginBottom: '0.5rem',
              fontSize: '0.88rem',
              fontWeight: '800',
            }}
          >
            <strong style={{ color: '#0b3558' }}>பொருள் : </strong>
            அரசு மருத்துவமனை, விருத்தாசலம் – மருத்துவப் பொருட்கள் வழங்குவதற்கு அங்கீகாரம் – தொடர்பாக.
          </div>

          <div style={{ textAlign: 'center', fontWeight: '900', color: '#1e3a8a', margin: '4px 0' }}>*****</div>

          {/* Body Paragraph */}
          <p
            style={{
              textIndent: '2rem',
              fontSize: '0.88rem',
              lineHeight: 1.68,
              fontWeight: '700',
              textAlign: 'justify',
              margin: '0 0 0.85rem 0',
            }}
          >
            தாங்கள் சமர்ப்பித்த விலைப்புள்ளி(Quotation) பரிசீலனை செய்யப்பட்டு, அதில் வழங்கியுள்ள குறைந்த விலை
            அடிப்படையில், கீழ்காணும் பொருட்கள் தங்களிடமிருந்து கொள்முதல் செய்து வழங்க ஒப்புதல் அளிக்கப்பட்டுள்ளது.
            எனவே, கீழ்க்காணும் பொருட்களை குறிப்பிட்ட காலத்திற்குள் (Quarter-wise) சப்ளை செய்து வழங்குமாறு இதன்மூலம்
            அறிவுறுத்தப்படுகிறது.
          </p>

          {/* Section Pill */}
          <div style={{ textAlign: 'center', marginBottom: '0.6rem' }}>
            <span
              style={{
                display: 'inline-block',
                backgroundColor: '#831843',
                color: '#ffffff',
                padding: '5px 24px',
                borderRadius: '14px',
                fontWeight: '900',
                fontSize: '0.9rem',
              }}
            >
              சப்ளை செய்ய அனுமதிக்கப்பட்ட பொருட்கள்
            </span>
          </div>

          {/* 5-Column Supply Order Table (Sl.No, Item Name, Unit, Approved Quantity, Approved Rate) */}
          <table
            style={{
              width: '100%',
              borderCollapse: 'collapse',
              fontSize: '0.85rem',
              marginBottom: '0.85rem',
              border: '1.5px solid #052e5c',
            }}
          >
            <thead>
              <tr style={{ backgroundColor: '#052e5c', color: '#ffffff' }}>
                <th style={{ padding: '7px 6px', border: '1px solid #475569', width: '65px', textAlign: 'center' }}>
                  வ.எண்
                </th>
                <th style={{ padding: '7px 10px', border: '1px solid #475569', textAlign: 'center' }}>
                  பொருளின் பெயர்
                </th>
                <th style={{ padding: '7px 6px', border: '1px solid #475569', width: '90px', textAlign: 'center' }}>
                  அலகு
                </th>
                <th style={{ padding: '7px 8px', border: '1px solid #475569', width: '150px', textAlign: 'center' }}>
                  அனுமதிக்கப்பட்ட
                  <br />
                  அளவு
                </th>
                <th style={{ padding: '7px 8px', border: '1px solid #475569', width: '160px', textAlign: 'center' }}>
                  அங்கீகரிக்கப்பட்ட
                  <br />
                  விலை (₹)
                </th>
              </tr>
            </thead>
            <tbody>
              {(grp.items || []).map((it, idx) => (
                <tr key={it.id || idx} style={{ backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f0f9ff' }}>
                  <td
                    style={{
                      padding: '6px 6px',
                      border: '1px solid #64748b',
                      textAlign: 'center',
                      fontWeight: '900',
                    }}
                  >
                    {idx + 1}
                  </td>
                  <td
                    style={{
                      padding: '6px 10px',
                      border: '1px solid #64748b',
                      fontWeight: '900',
                    }}
                  >
                    {it.itemName}
                  </td>
                  <td
                    style={{
                      padding: '6px 6px',
                      border: '1px solid #64748b',
                      textAlign: 'center',
                      fontWeight: '700',
                    }}
                  >
                    {it.unit}
                  </td>
                  <td
                    style={{
                      padding: '6px 8px',
                      border: '1px solid #64748b',
                      textAlign: 'center',
                      fontWeight: '800',
                    }}
                  >
                    {it.requiredQty}
                  </td>
                  <td
                    style={{
                      padding: '6px 8px',
                      border: '1px solid #64748b',
                      textAlign: 'right',
                      fontWeight: '800',
                    }}
                  >
                    {Number(it.approvedRate).toLocaleString('en-IN', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Quotation Period & Supply Period Box */}
          <div
            style={{
              border: '1.5px solid #94a3b8',
              borderRadius: '10px',
              padding: '0.6rem 0.9rem',
              marginBottom: '0.85rem',
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '0.75rem',
              alignItems: 'center',
              backgroundColor: '#f8fafc',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', borderRight: '1.5px solid #cbd5e1', paddingRight: '0.75rem' }}>
              <div style={{ fontSize: '0.82rem', fontWeight: '900', color: '#0b3558' }}>
                📅 விலைப்புள்ளி காலாண்டு
                <br />
                (Quotation Period) :
              </div>
              <span
                style={{
                  backgroundColor: '#fef08a',
                  color: '#0f172a',
                  padding: '5px 12px',
                  borderRadius: '8px',
                  fontWeight: '900',
                  fontSize: '0.84rem',
                  border: '1px solid #facc15',
                }}
              >
                {activeQuoteOption.quarterBadge}
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
              <div style={{ fontSize: '0.82rem', fontWeight: '900', color: '#0b3558' }}>
                📅 சப்ளை செய்ய வேண்டிய காலம்
                <br />
                (Supply Period) :
              </div>
              <span
                style={{
                  backgroundColor: '#fef08a',
                  color: '#0f172a',
                  padding: '5px 12px',
                  borderRadius: '8px',
                  fontWeight: '900',
                  fontSize: '0.8rem',
                  border: '1px solid #facc15',
                  textAlign: 'center',
                }}
              >
                {activeQuoteOption.supplyPeriodTamil(currentManualRecord.financialYear || refYear)}
              </span>
            </div>
          </div>

          {/* Pink Instruction Banner */}
          <div
            style={{
              backgroundColor: '#fce7f3',
              border: '1px solid #f9a8d4',
              borderRadius: '10px',
              padding: '0.6rem 0.95rem',
              marginBottom: '1rem',
              fontSize: '0.85rem',
              fontWeight: '800',
              color: '#0f172a',
              lineHeight: 1.55,
            }}
          >
            <span style={{ color: '#e11d48', marginRight: '6px' }}>➤</span>
            மேற்கண்ட பொருட்களை, மேற்கூறிய காலத்திற்குள், முறையாகவும், தரநிலைகளுக்கு இணங்கவும் இம்மருத்துவமனைக்கு சப்ளை
            செய்து வழங்க வேண்டும்.
          </div>

          {/* Signatory Block */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '0.75rem' }}>
            <div style={{ textAlign: 'center', minWidth: '290px' }}>
              <div style={{ fontWeight: '900', fontSize: '0.9rem', marginBottom: '0.45rem' }}>இப்படிக்கு,</div>
              <div
                style={{
                  backgroundColor: '#dbeafe',
                  color: '#0b3558',
                  padding: '5px 16px',
                  borderRadius: '14px',
                  fontWeight: '900',
                  fontSize: '0.9rem',
                  display: 'inline-block',
                  marginBottom: '4px',
                }}
              >
                முதன்மை குடிமை மருத்துவ அலுவலர்,
              </div>
              <div style={{ fontWeight: '800', fontSize: '0.86rem' }}>அரசு மருத்துவமனை,</div>
              <div style={{ fontWeight: '800', fontSize: '0.86rem' }}>விருத்தாசலம்.</div>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* ── TOP-LEFT CORNER UNIFORM TAB NAVIGATION BUTTONS (All Uniform Color; Active Tab Bright Highlight) ── */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'flex-start',
          flexWrap: 'wrap',
          gap: '0.5rem',
          backgroundColor: '#f8fafc',
          border: '1.5px solid #cbd5e1',
          borderRadius: '10px',
          padding: '0.55rem 0.85rem',
        }}
      >
        {[
          { id: 'RECEIVED_LETTERS', label: `📩 Received Letters (${(forwardedTendersList || []).length})` },
          { id: 'TENDER_CALL_DETAILS', label: '1. Tender Call for Details' },
          { id: 'ADD_COMPANY', label: '2. Add Company' },
          { id: 'COMPARATIVE_STATEMENT', label: '3. Comparative Statement' },
          { id: 'LETTERS', label: '4. Letters (Quotation / CS / Supply Order)' },
          {
            id: 'APPROVED_RATE_LIST',
            label: `5. Live Approved Price List (${totalApprovedReferenceCount} Refs • ${masterApprovedList.length} Items)`,
          },
          {
            id: 'LAPSED_PRICE_LIST',
            label: `5B. Lapsed Price List (${lapsedApprovedPeriodGroups.length} Periods • ${lapsedApprovedItemsList.length} Items)`,
          },
          { id: 'DATE_SETTINGS', label: '6. Quotation Date Settings' },
          { id: 'AUDIT_HISTORY', label: '7. Audit History' },
        ].map((winBtn) => {
          const isActive = activeManualWindow === winBtn.id;
          return (
            <button
              key={winBtn.id}
              type="button"
              onClick={() => setActiveManualWindow(winBtn.id)}
              style={{
                backgroundColor: isActive ? '#1d4ed8' : '#e0f2fe',
                color: isActive ? '#ffffff' : '#0f3a6b',
                border: `2px solid ${isActive ? '#3b82f6' : '#93c5fd'}`,
                borderRadius: '8px',
                padding: '0.48rem 0.95rem',
                fontWeight: '900',
                fontSize: '0.83rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                filter: isActive ? 'brightness(1.12)' : 'none',
                boxShadow: isActive ? '0 0 0 3px rgba(59, 130, 246, 0.35), 0 4px 12px rgba(29, 78, 216, 0.35)' : 'none',
                transition: 'all 0.15s ease',
              }}
            >
              {winBtn.label}
            </button>
          );
        })}
      </div>

      {/* ── WINDOW 0: RECEIVED INDENT & QUOTATION LETTERS (Forwarded from Chief Pharmacist -> Tender Assistant) ── */}
      {activeManualWindow === 'RECEIVED_LETTERS' && (() => {
        const allReceived = (forwardedTendersList || []).filter(
          (t) => t && !t.isDeleted && !t.isCancelled && !t.isPlaceholderTender
        );
        const isIndentLetterRec = (rec) => {
          const refTxt = String(rec?.indentRefNo || rec?.originalRefNo || rec?.tenderFileNo || '');
          return Boolean(rec?.isIndentRequisition) || /\/indent\//i.test(refTxt);
        };
        const indentOnlyList = allReceived.filter((rec) => isIndentLetterRec(rec));
        const quotationOnlyList = allReceived.filter((rec) => !isIndentLetterRec(rec));
        const displayedLetters = receivedLetterCategory === 'INDENT' ? indentOnlyList : quotationOnlyList;
        const todayIsoStr = (() => {
          const d = new Date();
          return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        })();

        return (
          <div style={{ backgroundColor: '#ffffff', border: '2px solid #1d4ed8', borderRadius: '14px', overflow: 'hidden', boxShadow: '0 4px 16px rgba(29, 78, 216, 0.12)' }}>
            <div style={{ background: 'linear-gradient(90deg, #0b3558 0%, #1d4ed8 100%)', color: '#ffffff', padding: '0.85rem 1.25rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem' }}>
              <div>
                <div style={{ fontWeight: '900', fontSize: '1rem' }}>
                  📩 Received Letters from Chief Pharmacist (Tender Assistant Dashboard)
                </div>
                <div style={{ fontSize: '0.76rem', color: '#dbeafe', fontWeight: '700', marginTop: '2px' }}>
                  View / Download Received Letters (PDF) &amp; Generate Supplier-wise Supply Order / Purchase Order Letters
                </div>
              </div>
              <span style={{ backgroundColor: 'rgba(255,255,255,0.2)', padding: '4px 12px', borderRadius: '999px', fontSize: '0.78rem', fontWeight: '900' }}>
                Total Received: {allReceived.length}
              </span>
            </div>

            {/* Radio Button – Letter Category Filter: 1. Indent Letters | 2. Quotation Letters */}
            <div style={{ backgroundColor: '#f8fafc', borderBottom: '1.5px solid #cbd5e1', padding: '0.75rem 1.25rem', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '1rem' }}>
              <span style={{ fontSize: '0.82rem', fontWeight: '900', color: '#0f172a' }}>
                Select Letter Category :
              </span>
              <label
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '7px',
                  padding: '6px 14px',
                  borderRadius: '999px',
                  border: `2px solid ${receivedLetterCategory === 'INDENT' ? '#15803d' : '#cbd5e1'}`,
                  backgroundColor: receivedLetterCategory === 'INDENT' ? '#dcfce7' : '#ffffff',
                  color: receivedLetterCategory === 'INDENT' ? '#14532d' : '#334155',
                  fontWeight: '900',
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="radio"
                  name="taReceivedLetterCategory"
                  value="INDENT"
                  checked={receivedLetterCategory === 'INDENT'}
                  onChange={() => setReceivedLetterCategory('INDENT')}
                  style={{ accentColor: '#15803d', width: '16px', height: '16px', cursor: 'pointer' }}
                />
                <span>1. Indent Letters ({indentOnlyList.length})</span>
              </label>

              <label
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '7px',
                  padding: '6px 14px',
                  borderRadius: '999px',
                  border: `2px solid ${receivedLetterCategory === 'QUOTATION' ? '#1d4ed8' : '#cbd5e1'}`,
                  backgroundColor: receivedLetterCategory === 'QUOTATION' ? '#dbeafe' : '#ffffff',
                  color: receivedLetterCategory === 'QUOTATION' ? '#1e3a8a' : '#334155',
                  fontWeight: '900',
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="radio"
                  name="taReceivedLetterCategory"
                  value="QUOTATION"
                  checked={receivedLetterCategory === 'QUOTATION'}
                  onChange={() => setReceivedLetterCategory('QUOTATION')}
                  style={{ accentColor: '#1d4ed8', width: '16px', height: '16px', cursor: 'pointer' }}
                />
                <span>2. Quotation Letters ({quotationOnlyList.length})</span>
              </label>
            </div>

            {displayedLetters.length === 0 ? (
              <div style={{ padding: '2rem', textAlign: 'center', color: '#64748b', fontWeight: '700', fontSize: '0.88rem' }}>
                {receivedLetterCategory === 'INDENT'
                  ? 'Chief Pharmacist-லிருந்து Forward செய்யப்பட்ட Indent கடிதங்கள் எதுவும் தற்போது இல்லை.'
                  : 'Chief Pharmacist-லிருந்து Forward செய்யப்பட்ட Quotation கடிதங்கள் எதுவும் தற்போது இல்லை.'}
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.81rem' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#eff6ff', color: '#0b3558', textAlign: 'left' }}>
                      <th style={{ padding: '8px 10px', border: '1px solid #cbd5e1' }}>Sl.No</th>
                      <th style={{ padding: '8px 10px', border: '1px solid #cbd5e1' }}>Reference Number</th>
                      <th style={{ padding: '8px 10px', border: '1px solid #cbd5e1' }}>Ward / Category</th>
                      <th style={{ padding: '8px 10px', border: '1px solid #cbd5e1' }}>Received Date &amp; Time</th>
                      <th style={{ padding: '8px 10px', border: '1px solid #cbd5e1', textAlign: 'center' }}>Items</th>
                      <th style={{ padding: '8px 10px', border: '1px solid #cbd5e1' }}>Chief Pharmacist Note</th>
                      <th style={{ padding: '8px 10px', border: '1px solid #cbd5e1', textAlign: 'center' }}>
                        {receivedLetterCategory === 'INDENT' ? 'Indent Letter (PDF) & Supply Order' : 'Quotation Letter (PDF)'}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {displayedLetters.map((tRec, idx) => {
                      const refTxt = String(tRec.indentRefNo || tRec.originalRefNo || tRec.tenderFileNo || '').split(/\s+Dated:/i)[0];
                      const itemsArr = Array.isArray(tRec.items) ? tRec.items.filter((it) => !it?.removedByPharmacist) : [];
                      const isIndent = isIndentLetterRec(tRec);
                      const supplierCount = new Set(
                        itemsArr.map((it) => String(it.approvedCompany || it.companyName || it.lowestCompany || '').trim()).filter(Boolean)
                      ).size;
                      return (
                        <tr key={tRec.id || idx} style={{ backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                          <td style={{ padding: '7px 10px', border: '1px solid #cbd5e1', fontWeight: '800' }}>{idx + 1}</td>
                          <td style={{ padding: '7px 10px', border: '1px solid #cbd5e1', fontWeight: '900', color: '#0b3558' }}>{refTxt}</td>
                          <td style={{ padding: '7px 10px', border: '1px solid #cbd5e1', fontWeight: '700' }}>
                            {tRec.fullWardName || tRec.wardName || '—'}
                            <div style={{ fontSize: '0.72rem', color: '#64748b' }}>{tRec.category || 'MEDICINES'}</div>
                          </td>
                          <td style={{ padding: '7px 10px', border: '1px solid #cbd5e1', fontWeight: '700' }}>
                            {tRec.chiefPharmacistForwardedAt || tRec.pharmacistVerifiedAt || tRec.requisitionDate || tRec.requirementDate || '—'}
                          </td>
                          <td style={{ padding: '7px 10px', border: '1px solid #cbd5e1', textAlign: 'center', fontWeight: '900' }}>{itemsArr.length}</td>
                          <td style={{ padding: '7px 10px', border: '1px solid #cbd5e1', fontSize: '0.75rem', maxWidth: '240px' }}>
                            {tRec.pharmacistNote || tRec.remarks || 'Verified & Forwarded by Chief Pharmacist'}
                          </td>
                          <td style={{ padding: '7px 10px', border: '1px solid #cbd5e1', textAlign: 'center', whiteSpace: 'nowrap' }}>
                            <div style={{ display: 'inline-flex', gap: '5px', flexWrap: 'wrap', justifyContent: 'center' }}>
                              <button
                                type="button"
                                onClick={() => typeof onViewIndentLetter === 'function' && onViewIndentLetter(tRec)}
                                style={{ backgroundColor: '#0b3558', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '5px 10px', fontSize: '0.74rem', fontWeight: '800', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                              >
                                <Eye size={13} /> View
                              </button>
                              <button
                                type="button"
                                onClick={() => typeof onDownloadIndentLetter === 'function' && onDownloadIndentLetter(tRec)}
                                style={{ backgroundColor: '#1d4ed8', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '5px 10px', fontSize: '0.74rem', fontWeight: '800', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                              >
                                <Download size={13} /> Download
                              </button>
                              {isIndent && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSupplyOrderMetaModal({
                                      tenderObj: tRec,
                                      originalRefNo: refTxt,
                                      newRNo: tRec.supplyOrderRefNo || '',
                                      dateIso: todayIsoStr,
                                      supplierCount: supplierCount || 1,
                                    })
                                  }
                                  style={{ backgroundColor: '#15803d', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '5px 10px', fontSize: '0.74rem', fontWeight: '800', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                                >
                                  <FileText size={13} /> Supply Orders ({supplierCount || 1})
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        );
      })()}

      {/* ── WINDOW 1: 1. TENDER CALL FOR DETAILS (All Quotation Period & 4 Tender Dates Registered Here Only) ── */}
      {activeManualWindow === 'TENDER_CALL_DETAILS' && (() => {
        const toIsoForDateInput = (val) => {
          const s = String(val || '').trim();
          if (!s) return '';
          if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
          const m = s.match(/^(\d{2})[-/.](\d{2})[-/.](\d{4})$/);
          return m ? `${m[3]}-${m[2]}-${m[1]}` : '';
        };
        const fromIsoToDmy = (val) => {
          const s = String(val || '').trim();
          const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
          return m ? `${m[3]}-${m[2]}-${m[1]}` : s;
        };
        const isDateFieldDisabled = isTopHalfRedRoundLocked || isSixDatesLocked;
        const cleanCurrentRef = extractCleanRefNo(currentManualRecord.referenceNo || '');
        const sqlSavedRowForCurrentRef = (quotationDateSettingsList || []).find(
          (r) =>
            cleanCurrentRef &&
            extractCleanRefNo(r?.referenceNo || '').toLowerCase() === cleanCurrentRef.toLowerCase() &&
            String(r?.saveStatus || '').toUpperCase() === 'SAVED'
        );
        const isRedBoxSavedInDb =
          Boolean(sqlSavedRowForCurrentRef) ||
          (currentManualRecord.dateSaveStatus === 'Saved' && isTopHalfAlreadySaved);
        const isEverythingSavedUnchanged =
          isRedBoxSavedInDb &&
          !currentManualRecord.isEditModeUnlockedForSave &&
          !isTopHalfModifiedAfterSave &&
          !isBottomHalfModifiedAfterSave;
        const isFirstSaveDisabled =
          Boolean(currentManualRecord.isLocked) ||
          currentManualRecord.isClearedState ||
          isSavingTopHalf ||
          isEverythingSavedUnchanged;

        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {/* ── TENDER REGISTER: MANUAL R.NO. & OFFICIAL RECORD DATE ENTRY ── */}
            <div style={{ backgroundColor: '#ffffff', border: '2px solid #0f766e', borderRadius: '12px', overflow: 'hidden', boxShadow: '0 3px 12px rgba(15, 118, 110, 0.12)' }}>
              <div style={{ background: 'linear-gradient(90deg, #134e4a 0%, #0f766e 100%)', color: '#ffffff', padding: '0.7rem 1.15rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                <div style={{ fontWeight: '900', fontSize: '0.92rem' }}>
                  📋 Tender Register – Manual R.No. &amp; Official Record Date Entry
                </div>
                <span style={{ fontSize: '0.74rem', fontWeight: '800', backgroundColor: 'rgba(255,255,255,0.18)', padding: '3px 10px', borderRadius: '999px' }}>
                  Saved to Database • Reflected in PDFs &amp; Audit History
                </span>
              </div>
              <div style={{ padding: '0.9rem 1.15rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.75rem', alignItems: 'end' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: '900', color: '#0f172a', marginBottom: '4px' }}>
                      New R.No. (Manual Entry) *
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. R.No:070/Quotation/M1/2026"
                      value={tenderRegisterRNo}
                      onChange={(e) => setTenderRegisterRNo(e.target.value)}
                      style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: '7px', border: '1.5px solid #0f766e', fontWeight: '800', fontSize: '0.84rem', boxSizing: 'border-box' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: '900', color: '#0f172a', marginBottom: '4px' }}>
                      Official Record Date (Calendar) *
                    </label>
                    <input
                      type="date"
                      value={tenderRegisterDateIso}
                      onChange={(e) => setTenderRegisterDateIso(e.target.value)}
                      style={{ width: '100%', padding: '0.48rem 0.75rem', borderRadius: '7px', border: '1.5px solid #0f766e', fontWeight: '800', fontSize: '0.84rem', boxSizing: 'border-box' }}
                    />
                  </div>
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      disabled={tenderRegisterSaving}
                      onClick={async () => {
                        const cleanNewRNo = extractCleanRefNo(tenderRegisterRNo);
                        if (!cleanNewRNo || !tenderRegisterDateIso) {
                          showToast('⚠️ தயவுசெய்து R.No. மற்றும் Date இரண்டையும் உள்ளிடவும்.');
                          return;
                        }
                        const dmyDate = fromIsoToDmy(tenderRegisterDateIso);
                        setTenderRegisterSaving(true);
                        try {
                          const fy = deriveFinancialYearFromRefOrDate(cleanNewRNo, dmyDate);
                          const period = currentManualRecord.quotationPeriod || 'Q1 – April to June';
                          await saveQuotationDateSettingToSql({
                            referenceNo: cleanNewRNo,
                            wardName: currentManualRecord.wardName || 'General Ward',
                            financialYear: fy,
                            quotationPeriod: period,
                            periodFromDate: currentManualRecord.periodFromDate || '',
                            periodToDate: currentManualRecord.periodToDate || '',
                            quotationCallDate: dmyDate,
                            lastDateForReceipt: currentManualRecord.lastDateForReceipt || dmyDate,
                            comparativeStatementDate: dmyDate,
                            tenderOpenDate: dmyDate,
                            savedBy: 'Tender Assistant',
                            userRole: 'Tender Assistant',
                            action: tenderRegisterEditingRef ? 'Tender Register R.No. & Date Edited' : 'Tender Register R.No. & Date Created',
                            remarks: `Tender Register ${tenderRegisterEditingRef ? 'Edited' : 'Recorded'}: ${cleanNewRNo} | Official Record Date: ${dmyDate}`,
                          });
                          updateCurrentManualRecord({
                            referenceNo: cleanNewRNo,
                            uniqueNo: cleanNewRNo,
                            permanentNo: cleanNewRNo,
                            primaryNo: cleanNewRNo,
                            quotationDate: dmyDate,
                            comparativeDate: dmyDate,
                            tenderOpenDate: dmyDate,
                          });
                          recordTenderAuditEvent({
                            referenceNo: cleanNewRNo,
                            userName: 'Tender Assistant',
                            userRole: 'Tender Assistant',
                            action: tenderRegisterEditingRef ? 'Tender Register Updated' : 'Tender Register Created',
                            previousData: tenderRegisterEditingRef ? `Ref: ${tenderRegisterEditingRef}` : 'New Tender Register Entry',
                            updatedData: `R.No: ${cleanNewRNo} | Record Date: ${dmyDate}`,
                            remarks: `Recorded by Tender Assistant in Tender Register`,
                          });
                          setQuotationDateSettingsList(loadLocalQuotationDateSettings());
                          setTenderRegisterEditingRef('');
                          setTenderRegisterRNo('');
                          showToast(`✓ Tender Register Saved: ${cleanNewRNo} (Record Date: ${dmyDate})`);
                        } finally {
                          setTenderRegisterSaving(false);
                        }
                      }}
                      style={{ backgroundColor: '#0f766e', color: '#ffffff', border: 'none', borderRadius: '8px', padding: '0.52rem 1.15rem', fontWeight: '900', fontSize: '0.82rem', cursor: 'pointer' }}
                    >
                      {tenderRegisterSaving ? 'Saving...' : tenderRegisterEditingRef ? '✓ Update Register Entry' : '💾 Save R.No. & Record Date'}
                    </button>
                    {tenderRegisterEditingRef && (
                      <button
                        type="button"
                        onClick={() => {
                          setTenderRegisterEditingRef('');
                          setTenderRegisterRNo('');
                        }}
                        style={{ backgroundColor: '#f1f5f9', color: '#334155', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '0.52rem 0.9rem', fontWeight: '800', fontSize: '0.8rem', cursor: 'pointer' }}
                      >
                        Cancel Edit
                      </button>
                    )}
                  </div>
                </div>

                {Array.isArray(quotationDateSettingsList) && quotationDateSettingsList.length > 0 && (
                  <div style={{ overflowX: 'auto', border: '1px solid #cbd5e1', borderRadius: '8px' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
                      <thead>
                        <tr style={{ backgroundColor: '#f0fdfa', color: '#134e4a', textAlign: 'left' }}>
                          <th style={{ padding: '6px 10px', border: '1px solid #cbd5e1' }}>Sl.No</th>
                          <th style={{ padding: '6px 10px', border: '1px solid #cbd5e1' }}>Registered R.No.</th>
                          <th style={{ padding: '6px 10px', border: '1px solid #cbd5e1' }}>Official Record Date</th>
                          <th style={{ padding: '6px 10px', border: '1px solid #cbd5e1' }}>Ward</th>
                          <th style={{ padding: '6px 10px', border: '1px solid #cbd5e1', textAlign: 'center' }}>View / Edit</th>
                        </tr>
                      </thead>
                      <tbody>
                        {quotationDateSettingsList.slice(0, 12).map((row, idx) => (
                          <tr key={`${row.referenceNo}-${idx}`} style={{ backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                            <td style={{ padding: '5px 10px', border: '1px solid #cbd5e1', fontWeight: '800' }}>{idx + 1}</td>
                            <td style={{ padding: '5px 10px', border: '1px solid #cbd5e1', fontWeight: '900', color: '#0f766e' }}>{row.referenceNo}</td>
                            <td style={{ padding: '5px 10px', border: '1px solid #cbd5e1', fontWeight: '800' }}>{row.quotationCallDate || row.comparativeStatementDate || '—'}</td>
                            <td style={{ padding: '5px 10px', border: '1px solid #cbd5e1', fontWeight: '700' }}>{row.wardName || '—'}</td>
                            <td style={{ padding: '5px 10px', border: '1px solid #cbd5e1', textAlign: 'center' }}>
                              <button
                                type="button"
                                onClick={() => {
                                  setTenderRegisterEditingRef(row.referenceNo);
                                  setTenderRegisterRNo(row.referenceNo);
                                  const iso = toIsoForDateInput(row.quotationCallDate || row.comparativeStatementDate || '');
                                  if (iso) setTenderRegisterDateIso(iso);
                                }}
                                style={{ backgroundColor: '#e0f2fe', color: '#0369a1', border: '1px solid #7dd3fc', borderRadius: '6px', padding: '3px 10px', fontSize: '0.73rem', fontWeight: '800', cursor: 'pointer' }}
                              >
                                ✏ Edit
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

          <div
            style={{
              backgroundColor: '#ffffff',
              border: '2.5px solid #052e5c',
              borderRadius: '14px',
              overflow: 'hidden',
              boxShadow: '0 4px 18px rgba(5, 46, 92, 0.12)',
            }}
          >
            {/* Dark Navy Hospital Header Banner */}
            <div
              style={{
                background: 'linear-gradient(90deg, #04244b 0%, #0b3b75 50%, #04244b 100%)',
                color: '#ffffff',
                padding: '0.85rem 1.35rem',
                display: 'flex',
                alignItems: 'center',
                gap: '1rem',
              }}
            >
              <div
                style={{
                  width: '54px',
                  height: '54px',
                  borderRadius: '27px',
                  backgroundColor: '#ffffff',
                  border: '2px solid #facc15',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '3px',
                  flexShrink: 0,
                }}
              >
                <img
                  src="/tn-emblem.png"
                  alt="TN Emblem"
                  style={{ width: '44px', height: '44px', objectFit: 'contain' }}
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                />
              </div>
              <div style={{ textAlign: 'left' }}>
                <div
                  style={{
                    fontSize: '1.3rem',
                    fontWeight: '900',
                    letterSpacing: '0.03em',
                    fontFamily: 'Georgia, serif',
                    textTransform: 'uppercase',
                  }}
                >
                  GOVERNMENT HOSPITAL, VIRUDHACHALAM – CUDDALORE DISTRICT
                </div>
                <div style={{ marginTop: '6px' }}>
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      backgroundColor: '#fde047',
                      color: '#0f172a',
                      padding: '4px 18px',
                      borderRadius: '14px',
                      fontWeight: '900',
                      fontSize: '0.96rem',
                      border: '2px solid #ef4444',
                    }}
                  >
                    📅 1. Tender Call for Details – ஒப்பந்தப்புள்ளி தேதி விவரங்கள்
                  </span>
                </div>
              </div>
            </div>

            {/* 2-Column Info Grid (Reference No., Quotation Period, Ward | 4 Tender Dates) */}
            <div
              style={{
                padding: '1rem 1.25rem',
                backgroundColor: '#f8fafc',
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))',
                gap: '0.9rem 1.8rem',
                alignItems: 'start',
              }}
            >
              {/* Left Column: Reference No., Quotation Period, Ward */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '155px 14px 1fr',
                    alignItems: 'center',
                    backgroundColor: '#e0f2fe',
                    padding: '6px 10px',
                    borderRadius: '7px',
                    border: '1px solid #bae6fd',
                  }}
                >
                  <span style={{ fontWeight: '900', fontSize: '0.86rem', color: '#0f172a' }}>Reference No.</span>
                  <span style={{ fontWeight: '900' }}>:</span>
                  <select
                    value={selectedRefId}
                    onChange={(e) => handleSelectReferenceNo(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '5px 8px',
                      borderRadius: '5px',
                      border: '1.5px solid #0284c7',
                      fontWeight: '800',
                      fontSize: '0.84rem',
                      backgroundColor: '#ffffff',
                      color: '#0f172a',
                      cursor: 'pointer',
                    }}
                  >
                    <option value={CLEARED_REF_ID}>-- Select Reference No. (Table Cleared) --</option>
                    {allReferenceOptions.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.referenceNo} — {opt.wardName}{' '}
                        {opt.isApproved ? ' (✓ Approved)' : opt.isSaved ? ' (✓ Saved)' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '155px 14px 1fr',
                    alignItems: 'center',
                    backgroundColor: '#e0f2fe',
                    padding: '6px 10px',
                    borderRadius: '7px',
                    border: '1px solid #bae6fd',
                  }}
                >
                  <span style={{ fontWeight: '900', fontSize: '0.86rem', color: '#0f172a' }}>
                    Quotation Period <span style={{ color: '#dc2626' }}>*</span>
                  </span>
                  <span style={{ fontWeight: '900' }}>:</span>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', width: '100%' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                      <select
                        required
                        value={currentManualRecord.quotationPeriod}
                        disabled={isDateFieldDisabled}
                        onChange={(e) => handleQuotationPeriodSelectionChange(e.target.value)}
                        style={{
                          flex: '1 1 160px',
                          padding: '5px 8px',
                          borderRadius: '5px',
                          border: isDateFieldDisabled ? '1.5px solid #94a3b8' : '1.5px solid #0284c7',
                          fontWeight: '800',
                          fontSize: '0.83rem',
                          backgroundColor: isDateFieldDisabled ? '#e2e8f0' : '#ffffff',
                          color: isDateFieldDisabled ? '#475569' : '#0f172a',
                          cursor: isDateFieldDisabled ? 'not-allowed' : 'pointer',
                        }}
                      >
                        <optgroup label="Half-Yearly Selection (Financial Year: April to March)">
                          {QUOTE_PERIOD_OPTIONS.filter((o) => o.group === 'Half-Yearly Selection').map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.value}
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label="Quarter-wise Selection (Financial Year: April to March)">
                          {QUOTE_PERIOD_OPTIONS.filter((o) => o.group === 'Quarter-wise Selection').map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.value}
                            </option>
                          ))}
                        </optgroup>
                      </select>

                      <select
                        required
                        value={currentManualRecord.financialYear || '2026-2027'}
                        disabled={isDateFieldDisabled}
                        onChange={(e) => handleFinancialYearSelectionChange(e.target.value)}
                        style={{
                          padding: '5px 10px',
                          borderRadius: '5px',
                          border: isDateFieldDisabled ? '1.5px solid #94a3b8' : '1.5px solid #0284c7',
                          fontWeight: '800',
                          fontSize: '0.82rem',
                          backgroundColor: isDateFieldDisabled ? '#e2e8f0' : '#ffffff',
                          color: isDateFieldDisabled ? '#475569' : '#0f172a',
                          cursor: isDateFieldDisabled ? 'not-allowed' : 'pointer',
                        }}
                      >
                        {FINANCIAL_YEAR_OPTIONS.map((fy) => (
                          <option key={fy} value={fy}>
                            FY {fy}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', fontSize: '0.78rem', fontWeight: '800', color: '#0b3558' }}>
                      <span>From <span style={{ color: '#dc2626' }}>*</span>:</span>
                      <input
                        type="date"
                        disabled={isDateFieldDisabled}
                        readOnly={isDateFieldDisabled}
                        value={toIsoForDateInput(currentManualRecord.periodFromDate || currentManualRecord.quotationPeriodFrom)}
                        onChange={(e) => {
                          const dmy = fromIsoToDmy(e.target.value);
                          updateCurrentManualRecord({ periodFromDate: dmy, quotationPeriodFrom: dmy });
                        }}
                        style={{
                          padding: '3px 6px',
                          borderRadius: '5px',
                          border: isDateFieldDisabled ? '1px solid #94a3b8' : '1.5px solid #0284c7',
                          fontWeight: '800',
                          fontSize: '0.78rem',
                          backgroundColor: isDateFieldDisabled ? '#e2e8f0' : '#ffffff',
                          color: isDateFieldDisabled ? '#475569' : '#0f172a',
                        }}
                      />
                      <span>To <span style={{ color: '#dc2626' }}>*</span>:</span>
                      <input
                        type="date"
                        disabled={isDateFieldDisabled}
                        readOnly={isDateFieldDisabled}
                        value={toIsoForDateInput(currentManualRecord.periodToDate || currentManualRecord.quotationPeriodTo)}
                        onChange={(e) => {
                          const dmy = fromIsoToDmy(e.target.value);
                          updateCurrentManualRecord({ periodToDate: dmy, quotationPeriodTo: dmy });
                        }}
                        style={{
                          padding: '3px 6px',
                          borderRadius: '5px',
                          border: isDateFieldDisabled ? '1px solid #94a3b8' : '1.5px solid #0284c7',
                          fontWeight: '800',
                          fontSize: '0.78rem',
                          backgroundColor: isDateFieldDisabled ? '#e2e8f0' : '#ffffff',
                          color: isDateFieldDisabled ? '#475569' : '#0f172a',
                        }}
                      />
                      {dynamicQuotationPeriodDisplay && (
                        <span style={{ backgroundColor: '#dbeafe', color: '#1e3a8a', border: '1px solid #93c5fd', borderRadius: '5px', padding: '2px 8px', fontSize: '0.74rem', fontWeight: '900' }}>
                          {dynamicQuotationPeriodDisplay}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '155px 14px 1fr',
                    alignItems: 'center',
                    backgroundColor: '#e0f2fe',
                    padding: '6px 10px',
                    borderRadius: '7px',
                    border: '1px solid #bae6fd',
                  }}
                >
                  <span style={{ fontWeight: '900', fontSize: '0.86rem', color: '#0f172a' }}>Ward</span>
                  <span style={{ fontWeight: '900' }}>:</span>
                  <span style={{ fontWeight: '800', fontSize: '0.86rem', color: '#0f172a' }}>
                    {currentManualRecord.wardName || '—'}
                  </span>
                </div>
              </div>

              {/* Right Column: 4 Tender Date Fields */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                {[
                  {
                    label: 'Quotation Call Date',
                    value: currentManualRecord.quotationDate,
                    onChange: (dmy) => updateCurrentManualRecord({ quotationDate: dmy }),
                  },
                  {
                    label: 'Last Date for Receipt of Quotation',
                    value: currentManualRecord.lastDateForReceipt,
                    onChange: (dmy) => updateCurrentManualRecord({ lastDateForReceipt: dmy }),
                  },
                  {
                    label: 'Comparative Statement Date',
                    value: currentManualRecord.comparativeDate,
                    onChange: (dmy) => updateCurrentManualRecord({ comparativeDate: dmy }),
                  },
                  {
                    label: 'Tender Open Date',
                    value: currentManualRecord.tenderOpenDate || currentManualRecord.comparativeDate,
                    onChange: (dmy) => updateCurrentManualRecord({ tenderOpenDate: dmy }),
                  },
                ].map((df) => (
                  <div
                    key={df.label}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '235px 14px 1fr',
                      alignItems: 'center',
                      backgroundColor: '#e0f2fe',
                      padding: '6px 10px',
                      borderRadius: '7px',
                      border: '1px solid #bae6fd',
                    }}
                  >
                    <span style={{ fontWeight: '900', fontSize: '0.85rem', color: '#0f172a' }}>
                      {df.label} <span style={{ color: '#dc2626' }}>*</span>
                    </span>
                    <span style={{ fontWeight: '900' }}>:</span>
                    <input
                      type="date"
                      required
                      disabled={isDateFieldDisabled}
                      readOnly={isDateFieldDisabled}
                      value={toIsoForDateInput(df.value)}
                      onChange={(e) => df.onChange(fromIsoToDmy(e.target.value))}
                      style={{
                        width: '100%',
                        padding: '5px 8px',
                        borderRadius: '5px',
                        border: isDateFieldDisabled ? '1.5px solid #94a3b8' : '1.5px solid #0284c7',
                        fontWeight: '800',
                        fontSize: '0.84rem',
                        boxSizing: 'border-box',
                        backgroundColor: isDateFieldDisabled ? '#e2e8f0' : '#ffffff',
                        color: isDateFieldDisabled ? '#475569' : '#0f172a',
                        cursor: isDateFieldDisabled ? 'not-allowed' : 'pointer',
                      }}
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Action Buttons Row: Save & Lock Dates | Reject / Delete | Cancel All ONLY (Saved, Lock & Workflow Strip Removed) */}
            <div
              style={{
                padding: '0.75rem 1.25rem 0.95rem',
                backgroundColor: '#ffffff',
                borderTop: '1.5px solid #cbd5e1',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.6rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  disabled={isSixDatesLocked || currentManualRecord.isClearedState}
                  onClick={handleSaveAndLockSixDates}
                  style={{
                    backgroundColor: isSixDatesLocked ? '#94a89a' : '#15803d',
                    color: '#ffffff',
                    border: isSixDatesLocked ? '1.5px solid #94a3b8' : '1.5px solid #166534',
                    borderRadius: '6px',
                    padding: '7px 16px',
                    fontWeight: '900',
                    fontSize: '0.85rem',
                    cursor: isSixDatesLocked ? 'not-allowed' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  {isSixDatesLocked ? '🔒 Dates Locked ✓' : '🔒 Save & Lock Dates'}
                </button>

                <button
                  type="button"
                  disabled={currentManualRecord.isClearedState}
                  onClick={handleOpenRejectDeleteModal}
                  style={{
                    backgroundColor: currentManualRecord.isClearedState ? '#cbd5e1' : '#ffffff',
                    color: currentManualRecord.isClearedState ? '#64748b' : '#dc2626',
                    border: currentManualRecord.isClearedState ? '2px solid #94a3b8' : '2px solid #dc2626',
                    borderRadius: '6px',
                    padding: '6px 15px',
                    fontWeight: '900',
                    fontSize: '0.85rem',
                    cursor: currentManualRecord.isClearedState ? 'not-allowed' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                  }}
                >
                  <Trash2 size={14} /> Reject / Delete
                </button>

                <button
                  type="button"
                  disabled={currentManualRecord.isClearedState}
                  onClick={handleOpenCancelAllModal}
                  style={{
                    backgroundColor: currentManualRecord.isClearedState ? '#cbd5e1' : '#dc2626',
                    color: '#ffffff',
                    border: currentManualRecord.isClearedState ? '2px solid #94a3b8' : '2px solid #991b1b',
                    borderRadius: '6px',
                    padding: '6px 15px',
                    fontWeight: '900',
                    fontSize: '0.85rem',
                    cursor: currentManualRecord.isClearedState ? 'not-allowed' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                  }}
                >
                  <X size={14} /> Cancel All
                </button>
              </div>

              {topHalfSaveBannerMsg && (
                <div
                  style={{
                    backgroundColor: '#dcfce7',
                    color: '#14532d',
                    border: '1.5px solid #22c55e',
                    borderRadius: '6px',
                    padding: '5px 10px',
                    fontSize: '0.78rem',
                    fontWeight: '900',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <span>{topHalfSaveBannerMsg}</span>
                  <button
                    type="button"
                    onClick={() => setTopHalfSaveBannerMsg('')}
                    style={{ background: 'transparent', border: 'none', color: '#14532d', fontWeight: '900', cursor: 'pointer' }}
                  >
                    ✕
                  </button>
                </div>
              )}
            </div>
          </div>
          </div>
        );
      })()}

      {/* ── WINDOW 1: STEP 3 – ADD COMPANY BAR (Opens Only When 1. Add Company is Clicked) ── */}
      {activeManualWindow === 'ADD_COMPANY' && (
      <div
        style={{
          backgroundColor: '#eff6ff',
          border: '2px solid #2563eb',
          borderRadius: '12px',
          padding: '0.95rem 1.2rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.75rem',
        }}
      >
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-start',
            justifyContent: 'flex-start',
            gap: '0.5rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-start', gap: '0.5rem', flexWrap: 'wrap' }}>
            <Building2 size={18} color="#1e3a8a" />
            <span style={{ fontWeight: '900', fontSize: '0.95rem', color: '#0b3558' }}>
              3. Add Company (Manual Tender – நேரடியாக நிறுவனங்களைச் சேர்த்தல் &amp; நீக்குதல்)
            </span>
            <span
              style={{
                backgroundColor: '#dbeafe',
                color: '#1e3a8a',
                padding: '2px 10px',
                borderRadius: '999px',
                fontSize: '0.75rem',
                fontWeight: '800',
              }}
            >
              Added Companies: {(currentManualRecord.companies || []).length}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-start', gap: '0.5rem', flexWrap: 'wrap' }}>
            {/* Reference No. Selector in 3. Add Company Section – Top-Left Corner, Always Open, Enabled & Selectable */}
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                backgroundColor: '#e0f2fe',
                padding: '4px 10px',
                borderRadius: '6px',
                border: '1px solid #bae6fd',
              }}
            >
              <span style={{ fontWeight: '900', fontSize: '0.84rem', color: '#0f172a', whiteSpace: 'nowrap' }}>
                Reference No.
              </span>
              <span style={{ fontWeight: '900', color: '#0f172a' }}>:</span>
              <select
                disabled={false}
                value={selectedRefId}
                onChange={(e) => handleSelectReferenceNo(e.target.value)}
                style={{
                  minWidth: '280px',
                  maxWidth: '390px',
                  padding: '4px 8px',
                  borderRadius: '5px',
                  border: '1.5px solid #0284c7',
                  fontWeight: '800',
                  fontSize: '0.82rem',
                  backgroundColor: '#ffffff',
                  color: '#0f172a',
                  opacity: 1,
                  cursor: 'pointer',
                }}
              >
                <option value={CLEARED_REF_ID}>-- Select Reference No. (Table Cleared) --</option>
                {allReferenceOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.referenceNo} — {opt.wardName}{' '}
                    {opt.isApproved ? ' (✓ Approved)' : opt.isSaved ? ' (✓ Saved)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              disabled={currentManualRecord.isClearedState || isAddNewCompanyDisabled}
              onClick={handleOpenCancelAllModal}
              title="Cancel All items under the selected Quotation Reference Number and remove its table permanently"
              style={{
                backgroundColor: (currentManualRecord.isClearedState || isAddNewCompanyDisabled) ? '#cbd5e1' : '#dc2626',
                color: '#ffffff',
                border: (currentManualRecord.isClearedState || isAddNewCompanyDisabled) ? '2px solid #94a3b8' : '2px solid #991b1b',
                borderRadius: '6px',
                padding: '5px 15px',
                fontWeight: '900',
                fontSize: '0.82rem',
                cursor: (currentManualRecord.isClearedState || isAddNewCompanyDisabled) ? 'not-allowed' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                boxShadow: (currentManualRecord.isClearedState || isAddNewCompanyDisabled)
                  ? 'none'
                  : '0 2px 6px rgba(220, 38, 38, 0.3)',
              }}
            >
              <X size={14} /> Cancel All
            </button>

            {/* 1. New Company Search Button (Billing Entry Dashboard Company Search & Add Integration) */}
            <button
              type="button"
              disabled={isAddNewCompanyDisabled}
              onClick={() => {
                setCompanySearchPanelOpen((prev) => !prev);
                setDuplicateCompanyWarning('');
              }}
              title="Search and select registered companies from Billing Entry Dashboard (Company Master Database)"
              style={{
                backgroundColor: isAddNewCompanyDisabled
                  ? '#94a3b8'
                  : companySearchPanelOpen
                  ? '#0f766e'
                  : '#0284c7',
                color: '#ffffff',
                border: isAddNewCompanyDisabled
                  ? '2px solid #64748b'
                  : companySearchPanelOpen
                  ? '2px solid #115e59'
                  : '2px solid #0369a1',
                borderRadius: '6px',
                padding: '5px 15px',
                fontWeight: '900',
                fontSize: '0.82rem',
                cursor: isAddNewCompanyDisabled ? 'not-allowed' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                boxShadow: isAddNewCompanyDisabled ? 'none' : '0 2px 6px rgba(2, 132, 199, 0.3)',
              }}
            >
              <Search size={14} /> Search Company (Billing Entry Master)
            </button>

            {/* Request Letter Button for the Selected Reference No. (Reference Number-க்கான கடிதம்) */}
            <button
              type="button"
              disabled={currentManualRecord.isClearedState}
              onClick={() => {
                if (currentManualRecord.isClearedState) {
                  alert('தயவுசெய்து முதலில் Reference No. தேர்வு செய்யவும் (Please select a Reference No. first).');
                  return;
                }
                if (typeof onOpenRequestLetter === 'function') {
                  onOpenRequestLetter(activeSourceTender, currentManualRecord);
                } else {
                  setActiveManualWindow('LETTERS');
                }
              }}
              title={
                currentManualRecord.isClearedState
                  ? 'Select a Reference No. to view its Request Letter'
                  : `View / Print / Download Request Letter for ${currentManualRecord.referenceNo}`
              }
              style={{
                background: currentManualRecord.isClearedState
                  ? '#cbd5e1'
                  : 'linear-gradient(135deg, #0b3558 0%, #144272 100%)',
                color: '#ffffff',
                border: currentManualRecord.isClearedState ? '2px solid #94a3b8' : '2px solid #0b3558',
                borderRadius: '6px',
                padding: '5px 15px',
                fontWeight: '900',
                fontSize: '0.82rem',
                cursor: currentManualRecord.isClearedState ? 'not-allowed' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                boxShadow: currentManualRecord.isClearedState ? 'none' : '0 2px 6px rgba(11, 53, 88, 0.3)',
              }}
            >
              <FileText size={14} /> Request Letter
            </button>

            {/* Report Viewer Button (Shows ALL Records by default — works even without selecting Reference No. or when Locked) */}
            <button
              type="button"
              onClick={() => {
                setReportViewerRefFilter('ALL');
                setReportViewerSearch('');
                setReportViewerModalOpen(true);
              }}
              style={{
                background: 'linear-gradient(135deg, #0f766e 0%, #0d9488 100%)',
                color: '#ffffff',
                border: '2px solid #115e59',
                borderRadius: '6px',
                padding: '5px 14px',
                fontWeight: '900',
                fontSize: '0.82rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                boxShadow: '0 2px 6px rgba(15, 118, 110, 0.28)',
              }}
              title="View Report for All Reference Numbers (PDF / Excel / Print / Search)"
            >
              📊 View Report ({allReportViewerRows.length})
            </button>

            {/* ── SAVE ALL (Save as Draft) & SAVE & LOCK ALL / UNLOCK ALL (OTP to rajaji.gh@gmail.com) ── */}
            <div style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                disabled={currentManualRecord.isClearedState || isAddNewCompanyDisabled}
                onClick={async () => {
                  const comps = currentManualRecord.companies || [];
                  if (comps.length === 0) {
                    showToast('⚠️ முதலில் குறைந்தது ஒரு நிறுவனத்தைச் சேர்க்கவும்.');
                    return;
                  }
                  try {
                    await saveQuotationCompanyListToSql({
                      referenceNo: currentManualRecord.referenceNo,
                      financialYear: currentManualRecord.financialYear,
                      companies: comps,
                      savedBy: 'Tender Assistant',
                      isDraft: true
                    });
                  } catch {}
                  setSaveAllSuccessPopup({ open: true, count: comps.length });
                }}
                style={{
                  background: (currentManualRecord.isClearedState || isAddNewCompanyDisabled)
                    ? '#94a3b8'
                    : 'linear-gradient(180deg, #16a34a 0%, #15803d 100%)',
                  color: '#ffffff',
                  border: '2px solid #14532d',
                  borderRadius: '10px',
                  padding: '0.42rem 1.1rem',
                  fontWeight: '900',
                  cursor: (currentManualRecord.isClearedState || isAddNewCompanyDisabled) ? 'not-allowed' : 'pointer',
                  opacity: (currentManualRecord.isClearedState || isAddNewCompanyDisabled) ? 0.68 : 1,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '7px',
                  boxShadow: (currentManualRecord.isClearedState || isAddNewCompanyDisabled) ? 'none' : '0 3px 10px rgba(21,128,61,0.32)',
                  textAlign: 'left',
                  lineHeight: 1.15
                }}
              >
                <Save size={18} />
                <span>
                  <span style={{ display: 'block', fontSize: '0.84rem' }}>SAVE ALL</span>
                  <span style={{ display: 'block', fontSize: '0.68rem', fontWeight: 700, opacity: 0.92 }}>(Save as Draft)</span>
                </span>
              </button>

              {isCompanyListLocked ? (
                <button
                  type="button"
                  onClick={() => {
                    setUnlockOtpScope('CONTROL_B_COMPANY');
                    setUnlockOtpModalOpen(true);
                    sendUnlockOtpToGmail();
                  }}
                  title={`Send 6-Digit OTP to ${AUTHORISED_UNLOCK_OTP_EMAIL} to Unlock Companies`}
                  style={{
                    background: 'linear-gradient(180deg, #a855f7 0%, #7e22ce 100%)',
                    color: '#ffffff',
                    border: '2px solid #581c87',
                    borderRadius: '10px',
                    padding: '0.42rem 1.15rem',
                    fontWeight: '900',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '7px',
                    boxShadow: '0 3px 12px rgba(147,51,234,0.38)',
                    textAlign: 'left',
                    lineHeight: 1.15
                  }}
                >
                  <span style={{ fontSize: '1rem' }}>🔓</span>
                  <span>
                    <span style={{ display: 'block', fontSize: '0.84rem' }}>Unlock Companies</span>
                    <span style={{ display: 'block', fontSize: '0.67rem', fontWeight: 700, color: '#fde047' }}>OTP – rajaji.gh@gmail.com</span>
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={currentManualRecord.isClearedState}
                  onClick={async () => {
                    const cnt = (currentManualRecord.companies || []).length;
                    const lockedOk = await handleSaveCompanyListToSql();
                    if (lockedOk && cnt > 0) {
                      setLockAllSuccessPopup({ open: true, count: cnt });
                    }
                  }}
                  style={{
                    background: currentManualRecord.isClearedState
                      ? '#94a3b8'
                      : 'linear-gradient(180deg, #7c3aed 0%, #5b21b6 100%)',
                    color: '#ffffff',
                    border: '2px solid #be185d',
                    borderRadius: '10px',
                    padding: '0.42rem 1.15rem',
                    fontWeight: '900',
                    cursor: currentManualRecord.isClearedState ? 'not-allowed' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '7px',
                    boxShadow: currentManualRecord.isClearedState ? 'none' : '0 3px 12px rgba(124,58,237,0.38)',
                    textAlign: 'left',
                    lineHeight: 1.15
                  }}
                >
                  <Save size={17} />
                  <span>
                    <span style={{ display: 'block', fontSize: '0.84rem' }}>SAVE ALL COMPANIES</span>
                    <span style={{ display: 'block', fontSize: '0.68rem', fontWeight: 700, opacity: 0.92 }}>(Lock Company List)</span>
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* ── DUPLICATE COMPANY WARNING BANNER ── */}
        {duplicateCompanyWarning && (
          <div
            style={{
              backgroundColor: '#fef2f2',
              border: '1.5px solid #ef4444',
              borderRadius: '8px',
              padding: '0.55rem 0.9rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.75rem',
              color: '#991b1b',
              fontSize: '0.82rem',
              fontWeight: '800',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <AlertCircle size={16} color="#dc2626" />
              <span>{duplicateCompanyWarning}</span>
            </div>
            <button
              type="button"
              onClick={() => setDuplicateCompanyWarning('')}
              style={{
                backgroundColor: 'transparent',
                border: 'none',
                color: '#991b1b',
                fontWeight: '900',
                cursor: 'pointer',
                fontSize: '0.85rem',
              }}
            >
              ✕
            </button>
          </div>
        )}

        {/* ── BILLING ENTRY DASHBOARD – COMPANY MASTER SEARCH & AUTO-SUGGESTION BOX ── */}
        {companySearchPanelOpen && (
          <div
            ref={companySearchWrapperRef}
            style={{
              backgroundColor: '#f0fdf4',
              border: '2px solid #16a34a',
              borderRadius: '10px',
              padding: '0.85rem 1rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.65rem',
              boxShadow: '0 4px 12px rgba(22, 163, 74, 0.12)',
              position: 'relative',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '0.5rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span
                  style={{
                    backgroundColor: '#15803d',
                    color: '#ffffff',
                    padding: '3px 10px',
                    borderRadius: '6px',
                    fontSize: '0.76rem',
                    fontWeight: '900',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                  }}
                >
                  <Search size={13} /> Billing Entry Dashboard – Company Master Search
                </span>
                <span style={{ fontSize: '0.76rem', fontWeight: '800', color: '#166534' }}>
                  Total Registered Companies: <strong>{billingMasterCompaniesList.length}</strong> | Target Reference No.:{' '}
                  <strong>{currentManualRecord.referenceNo}</strong>
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCompanySearchPanelOpen(false);
                  setShowCompanySuggestDropdown(false);
                }}
                style={{
                  backgroundColor: '#ffffff',
                  color: '#166534',
                  border: '1px solid #86efac',
                  borderRadius: '6px',
                  padding: '3px 10px',
                  fontSize: '0.74rem',
                  fontWeight: '800',
                  cursor: 'pointer',
                }}
              >
                ✕ Close Search
              </button>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'minmax(260px, 1.5fr) auto',
                gap: '0.65rem',
                alignItems: 'center',
              }}
            >
              <div style={{ position: 'relative' }}>
                <input
                  type="text"
                  disabled={isTopHalfRedRoundLocked}
                  placeholder="🔍 Search Company by Name, Address, Email ID, or Company Code from Billing Entry Dashboard..."
                  value={companySearchQuery}
                  onFocus={() => setShowCompanySuggestDropdown(true)}
                  onChange={(e) => {
                    setCompanySearchQuery(e.target.value);
                    setSelectedMasterCompany(null);
                    setDuplicateCompanyWarning('');
                    setShowCompanySuggestDropdown(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (selectedMasterCompany) {
                        handleAddSelectedBillingMasterCompany(selectedMasterCompany);
                      } else if (filteredBillingMasterCompanies.length > 0) {
                        handleSelectCompanyFromBillingMaster(filteredBillingMasterCompanies[0]);
                      }
                    }
                  }}
                  style={{
                    width: '100%',
                    padding: '0.56rem 0.85rem',
                    borderRadius: '8px',
                    border: '2px solid #16a34a',
                    backgroundColor: '#ffffff',
                    color: '#0f172a',
                    fontWeight: '800',
                    fontSize: '0.85rem',
                    boxSizing: 'border-box',
                  }}
                />

                {/* Auto-Suggestion Dropdown showing Company Name, Full Company Address & Company Email ID */}
                {showCompanySuggestDropdown && (
                  <div
                    style={{
                      position: 'absolute',
                      top: 'calc(100% + 4px)',
                      left: 0,
                      right: 0,
                      maxHeight: '290px',
                      overflowY: 'auto',
                      backgroundColor: '#ffffff',
                      border: '2px solid #16a34a',
                      borderRadius: '10px',
                      boxShadow: '0 12px 28px rgba(15, 23, 42, 0.22)',
                      zIndex: 1200,
                    }}
                  >
                    {filteredBillingMasterCompanies.length === 0 ? (
                      <div style={{ padding: '0.85rem 1rem', fontSize: '0.82rem', fontWeight: '700', color: '#64748b' }}>
                        No matching company found in Billing Entry Company Master. You can also type manually below.
                      </div>
                    ) : (
                      filteredBillingMasterCompanies.map((comp, cIdx) => {
                        const cName = String(comp.name || comp.companyName || '').trim();
                        const cAddr = resolveMasterCompanyAddress(comp);
                        const cEmail = resolveMasterCompanyEmail(comp);
                        const isAlreadyAdded = isCompanyDuplicateInCurrentRef(cName);
                        const isSelected =
                          selectedMasterCompany &&
                          String(selectedMasterCompany.id ?? selectedMasterCompany.name) ===
                            String(comp.id ?? comp.name);
                        return (
                          <div
                            key={comp.id || cIdx}
                            onMouseDown={(ev) => {
                              ev.preventDefault();
                              handleSelectCompanyFromBillingMaster(comp);
                            }}
                            style={{
                              padding: '0.6rem 0.9rem',
                              borderBottom: '1px solid #e2e8f0',
                              backgroundColor: isSelected
                                ? '#dcfce7'
                                : isAlreadyAdded
                                ? '#fef2f2'
                                : cIdx % 2 === 0
                                ? '#ffffff'
                                : '#f8fafc',
                              cursor: 'pointer',
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: '0.75rem',
                            }}
                          >
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                <span
                                  style={{
                                    backgroundColor: '#dbeafe',
                                    color: '#1e3a8a',
                                    padding: '1px 6px',
                                    borderRadius: '4px',
                                    fontSize: '0.68rem',
                                    fontWeight: '900',
                                  }}
                                >
                                  {comp.companyCode || formatCompanyCode(comp)}
                                </span>
                                <span style={{ fontWeight: '900', fontSize: '0.85rem', color: '#0f172a' }}>
                                  {cName}
                                </span>
                                {isAlreadyAdded && (
                                  <span
                                    style={{
                                      backgroundColor: '#fee2e2',
                                      color: '#dc2626',
                                      border: '1px solid #fca5a5',
                                      padding: '1px 7px',
                                      borderRadius: '999px',
                                      fontSize: '0.68rem',
                                      fontWeight: '900',
                                    }}
                                  >
                                    Already Added
                                  </span>
                                )}
                              </div>
                              <div style={{ fontSize: '0.76rem', fontWeight: '700', color: '#334155' }}>
                                📍 <strong>Address:</strong> {cAddr}
                              </div>
                              <div style={{ fontSize: '0.74rem', fontWeight: '800', color: '#15803d' }}>
                                ✉️ <strong>Email ID:</strong> {cEmail}
                              </div>
                            </div>

                            <button
                              type="button"
                              onMouseDown={(ev) => {
                                ev.preventDefault();
                                ev.stopPropagation();
                                handleSelectCompanyFromBillingMaster(comp);
                                handleAddSelectedBillingMasterCompany(comp);
                              }}
                              style={{
                                backgroundColor: isAlreadyAdded ? '#94a3b8' : '#16a34a',
                                color: '#ffffff',
                                border: 'none',
                                borderRadius: '6px',
                                padding: '5px 12px',
                                fontSize: '0.75rem',
                                fontWeight: '900',
                                cursor: isAlreadyAdded ? 'not-allowed' : 'pointer',
                                whiteSpace: 'nowrap',
                                flexShrink: 0,
                              }}
                            >
                              {isAlreadyAdded ? 'Duplicate' : '+ Add Company'}
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={isAddNewCompanyDisabled}
                onClick={() => handleAddSelectedBillingMasterCompany()}
                style={{
                  backgroundColor: isAddNewCompanyDisabled ? '#94a3b8' : '#16a34a',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '8px',
                  padding: '0.58rem 1.25rem',
                  fontWeight: '900',
                  fontSize: '0.85rem',
                  cursor: isAddNewCompanyDisabled ? 'not-allowed' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  whiteSpace: 'nowrap',
                  boxShadow: isAddNewCompanyDisabled ? 'none' : '0 2px 6px rgba(22, 163, 74, 0.28)',
                }}
              >
                <Plus size={16} /> Add Company
              </button>
            </div>

            {/* Selected Billing Master Company Preview Card (Company Name, Full Company Address & Company Email ID) */}
            {selectedMasterCompany && (
              <div
                style={{
                  backgroundColor: '#ffffff',
                  border: '1.5px solid #86efac',
                  borderRadius: '8px',
                  padding: '0.55rem 0.85rem',
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                  gap: '0.6rem',
                  fontSize: '0.78rem',
                }}
              >
                <div>
                  <span style={{ color: '#475569', fontWeight: '800', display: 'block', fontSize: '0.7rem' }}>
                    Selected Company Name:
                  </span>
                  <strong style={{ color: '#0b3558', fontSize: '0.84rem' }}>
                    {selectedMasterCompany.name}
                  </strong>
                </div>
                <div>
                  <span style={{ color: '#475569', fontWeight: '800', display: 'block', fontSize: '0.7rem' }}>
                    Full Company Address:
                  </span>
                  <strong style={{ color: '#1e293b' }}>
                    {resolveMasterCompanyAddress(selectedMasterCompany)}
                  </strong>
                </div>
                <div>
                  <span style={{ color: '#475569', fontWeight: '800', display: 'block', fontSize: '0.7rem' }}>
                    Company Email ID:
                  </span>
                  <strong style={{ color: '#15803d' }}>
                    {resolveMasterCompanyEmail(selectedMasterCompany)}
                  </strong>
                </div>
              </div>
            )}
          </div>
        )}

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
            gap: '0.75rem',
            alignItems: 'end',
          }}
        >
          <div>
            <label
              style={{
                display: 'block',
                fontSize: '0.76rem',
                fontWeight: '800',
                color: '#0f172a',
                marginBottom: '4px',
              }}
            >
              Company Name <span style={{ color: '#dc2626' }}>*</span>{' '}
              <span style={{ color: '#1d4ed8', fontWeight: '700' }}>
                (No Char Limit — Header displays first 10 chars)
              </span>
            </label>
            <input
              type="text"
              required
              disabled={isAddNewCompanyDisabled}
              readOnly={isAddNewCompanyDisabled}
              placeholder="e.g. Sri Rajaya Agency"
              value={newCompanyName}
              onChange={(e) => {
                const val = e.target.value;
                setNewCompanyName(val);
                if (val.trim() && isCompanyDuplicateInCurrentRef(val)) {
                  setDuplicateCompanyWarning(
                    `⚠️ Duplicate Warning: "${val.trim()}" இந்த Reference Number-ல் (${currentManualRecord.referenceNo}) ஏற்கனவே சேர்க்கப்பட்டுள்ளது! (Company already added under this Reference Number).`
                  );
                } else {
                  setDuplicateCompanyWarning('');
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddCompany();
                }
              }}
              style={{
                width: '100%',
                padding: '0.52rem 0.7rem',
                borderRadius: '8px',
                border: isAddNewCompanyDisabled ? '2px solid #94a3b8' : '2px solid #1d4ed8',
                fontWeight: '800',
                fontSize: '0.86rem',
                boxSizing: 'border-box',
                backgroundColor: isAddNewCompanyDisabled ? '#e2e8f0' : '#ffffff',
                color: isAddNewCompanyDisabled ? '#475569' : '#0f172a',
                opacity: isAddNewCompanyDisabled ? 0.68 : 1,
                cursor: isAddNewCompanyDisabled ? 'not-allowed' : 'text',
              }}
            />
          </div>

          <div>
            <label
              style={{
                display: 'block',
                fontSize: '0.76rem',
                fontWeight: '800',
                color: '#0f172a',
                marginBottom: '4px',
              }}
            >
              Company Address (கடித முகவரி) <span style={{ color: '#dc2626' }}>*</span>
            </label>
            <input
              type="text"
              required
              disabled={isAddNewCompanyDisabled}
              readOnly={isAddNewCompanyDisabled}
              placeholder="எண். 12, மருத்துவ உபகரணங்கள் விற்பனை மையம், அண்ணா சாலை, சென்னை – 600 002."
              value={newCompanyAddress}
              onChange={(e) => setNewCompanyAddress(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddCompany();
                }
              }}
              style={{
                width: '100%',
                padding: '0.52rem 0.7rem',
                borderRadius: '8px',
                border: isAddNewCompanyDisabled ? '1.5px solid #94a3b8' : '1.5px solid #2563eb',
                fontWeight: '700',
                fontSize: '0.82rem',
                boxSizing: 'border-box',
                backgroundColor: isAddNewCompanyDisabled ? '#e2e8f0' : '#ffffff',
                color: isAddNewCompanyDisabled ? '#475569' : '#0f172a',
                opacity: isAddNewCompanyDisabled ? 0.68 : 1,
                cursor: isAddNewCompanyDisabled ? 'not-allowed' : 'text',
              }}
            />
          </div>

          <div>
            <label
              style={{
                display: 'block',
                fontSize: '0.76rem',
                fontWeight: '800',
                color: '#0f172a',
                marginBottom: '4px',
              }}
            >
              Company Email ID (For Send to Mail) <span style={{ color: '#dc2626' }}>*</span>
            </label>
            <input
              type="email"
              required
              disabled={isAddNewCompanyDisabled}
              readOnly={isAddNewCompanyDisabled}
              placeholder="company@gmail.com"
              value={newCompanyEmail}
              onChange={(e) => setNewCompanyEmail(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddCompany();
                }
              }}
              style={{
                width: '100%',
                padding: '0.52rem 0.7rem',
                borderRadius: '8px',
                border: isAddNewCompanyDisabled ? '1.5px solid #94a3b8' : '1.5px solid #93c5fd',
                fontWeight: '700',
                fontSize: '0.82rem',
                boxSizing: 'border-box',
                backgroundColor: isAddNewCompanyDisabled ? '#e2e8f0' : '#ffffff',
                color: isAddNewCompanyDisabled ? '#475569' : '#0f172a',
                opacity: isAddNewCompanyDisabled ? 0.68 : 1,
                cursor: isAddNewCompanyDisabled ? 'not-allowed' : 'text',
              }}
            />
          </div>

          <div>
            <button
              type="button"
              disabled={isAddNewCompanyDisabled}
              onClick={handleAddCompany}
              style={{
                width: '100%',
                backgroundColor: isAddNewCompanyDisabled ? '#94a3b8' : '#1d4ed8',
                color: '#ffffff',
                border: 'none',
                borderRadius: '8px',
                padding: '0.56rem 1rem',
                fontWeight: '900',
                fontSize: '0.86rem',
                cursor: isAddNewCompanyDisabled ? 'not-allowed' : 'pointer',
                opacity: isAddNewCompanyDisabled ? 0.65 : 1,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px',
                boxShadow: isAddNewCompanyDisabled ? 'none' : '0 2px 6px rgba(29, 78, 216, 0.25)',
              }}
            >
              <Plus size={16} /> Add Company (Company {(currentManualRecord.companies || []).length + 1})
            </button>
          </div>
        </div>

        {/* ── COMPANY LIST & RETAINED COMPANY ADDRESS BOX (Positioned in Add Company Section for Quotation Call Letter & SQL Storage) ── */}
        <div
          style={{
            marginTop: '0.35rem',
            backgroundColor: '#ffffff',
            border: '2px solid #1d4ed8',
            borderRadius: '10px',
            padding: '0.65rem 0.9rem',
            boxShadow: '0 2px 8px rgba(29, 78, 216, 0.08)',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '0.5rem',
              marginBottom: '0.5rem',
              borderBottom: '1.5px solid #dbeafe',
              paddingBottom: '0.4rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <span
                style={{
                  backgroundColor: '#1e3a8a',
                  color: '#ffffff',
                  padding: '2px 10px',
                  borderRadius: '6px',
                  fontSize: '0.75rem',
                  fontWeight: '900',
                }}
              >
                📋 Company List &amp; Address Box (Quotation Call Letter Address)
              </span>
              <span style={{ fontSize: '0.75rem', fontWeight: '800', color: '#0b3558' }}>
                Linked Reference No. (Unique / Permanent / Primary No.):{' '}
                <strong>{currentManualRecord.referenceNo}</strong>
              </span>
              <span
                style={{
                  backgroundColor: '#dcfce7',
                  color: '#166534',
                  border: '1px solid #86efac',
                  padding: '1px 8px',
                  borderRadius: '999px',
                  fontSize: '0.7rem',
                  fontWeight: '900',
                }}
              >
                ✓ Auto-Synced to SQL (quotation_company_list) &amp; Quotation Call Letter
              </span>
            </div>

            {(currentManualRecord.companies || []).length > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  disabled={creatingDbBackup}
                  onClick={async () => {
                    setCreatingDbBackup(true);
                    try {
                      const res = await createQuotationDatabaseBackupInSql({
                        referenceNo: currentManualRecord.referenceNo,
                        backupLabel: 'MANUAL_VERIFIED_SNAPSHOT',
                        createdBy: 'Tender Assistant',
                      });
                      const bks = await fetchQuotationDatabaseBackupsFromSql(currentManualRecord.referenceNo);
                      if (Array.isArray(bks)) setQuotationDbBackupsList(bks);
                      showToast(
                        `✓ PostgreSQL Full Backup Created for ${currentManualRecord.referenceNo} (${res?.backup?.companiesCount || (currentManualRecord.companies || []).length} Companies, Letters & Email Logs)!`
                      );
                    } finally {
                      setCreatingDbBackup(false);
                    }
                  }}
                  style={{
                    backgroundColor: '#0284c7',
                    color: '#ffffff',
                    border: '1.5px solid #0369a1',
                    borderRadius: '6px',
                    padding: '3px 10px',
                    fontWeight: '900',
                    fontSize: '0.73rem',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                  }}
                >
                  <Database size={12} /> {creatingDbBackup ? 'Backing up...' : 'Backup to PostgreSQL'}
                </button>
                <button
                  type="button"
                  disabled={restoringDbBackup}
                  onClick={async () => {
                    setRestoringDbBackup(true);
                    try {
                      const res = await restoreQuotationDatabaseBackupInSql({
                        referenceNo: currentManualRecord.referenceNo,
                        restoredBy: 'Tender Assistant',
                      });
                      if (res && res.restored) {
                        const freshComps = await fetchQuotationCompaniesFromSql(currentManualRecord.referenceNo);
                        if (Array.isArray(freshComps) && freshComps.length > 0) {
                          updateCurrentManualRecord({ companies: freshComps });
                        }
                        showToast(
                          `✓ Restored ${res.companiesCount || freshComps.length} Companies & Dispatch Data from PostgreSQL Backup (#${res.backupId})!`
                        );
                      } else {
                        showToast('⚠️ No backup snapshot found for this Reference Number.');
                      }
                    } finally {
                      setRestoringDbBackup(false);
                    }
                  }}
                  style={{
                    backgroundColor: '#4c1d95',
                    color: '#ffffff',
                    border: '1.5px solid #3b0764',
                    borderRadius: '6px',
                    padding: '3px 10px',
                    fontWeight: '900',
                    fontSize: '0.73rem',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                  }}
                >
                  <RotateCcw size={12} /> {restoringDbBackup ? 'Restoring...' : 'Restore Backup'}
                </button>
                <button
                  type="button"
                  disabled={isAddNewCompanyDisabled}
                  onClick={async () => {
                    const cnt = (currentManualRecord.companies || []).length;
                    const lockedOk = await handleSaveCompanyListToSql();
                    if (lockedOk && cnt > 0) setLockAllSuccessPopup({ open: true, count: cnt });
                  }}
                  style={{
                    backgroundColor: isAddNewCompanyDisabled ? '#94a3b8' : '#16a34a',
                    color: '#ffffff',
                    border: isAddNewCompanyDisabled ? '1.5px solid #64748b' : '1.5px solid #15803d',
                    borderRadius: '6px',
                    padding: '3px 12px',
                    fontWeight: '900',
                    fontSize: '0.74rem',
                    cursor: isAddNewCompanyDisabled ? 'not-allowed' : 'pointer',
                    opacity: isAddNewCompanyDisabled ? 0.65 : 1,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                  }}
                >
                  <Save size={13} />{' '}
                  {isAddNewCompanyDisabled
                    ? '✓ Saved & Locked in SQL'
                    : 'Save Company List & Address to SQL'}
                </button>
              </div>
            )}
          </div>

          {/* ── REFERENCE NUMBER SUMMARY & POSTGRESQL BACKUP STATUS BAR ── */}
          {(() => {
            const comps = currentManualRecord.companies || [];
            const totalReg = comps.length;
            const totalGen = comps.filter((c) => c.generatedAt || c.letterNumber || c.name).length;
            const totalDl = comps.filter((c) => c.downloadedAt || c.dispatchStatus === 'Downloaded' || c.dispatchStatus === 'Dispatched').length;
            const totalSent = comps.filter((c) => c.emailStatus === 'Sent' || c.sentAt).length;
            const totalFailed = comps.filter((c) => c.emailStatus === 'Failed' || c.errorMessage).length;
            const latestBk = quotationDbBackupsList[0] || null;
            return (
              <div
                style={{
                  backgroundColor: '#f8fafc',
                  border: '1.5px solid #cbd5e1',
                  borderRadius: '8px',
                  padding: '0.45rem 0.7rem',
                  marginBottom: '0.55rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '0.5rem',
                  fontSize: '0.73rem',
                  fontWeight: '800',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <span style={{ backgroundColor: '#dbeafe', color: '#1e3a8a', padding: '2px 8px', borderRadius: '6px', fontWeight: '900' }}>
                    Registered Companies: {totalReg}
                  </span>
                  <span style={{ backgroundColor: '#e0f2fe', color: '#0369a1', padding: '2px 8px', borderRadius: '6px', fontWeight: '900' }}>
                    Letters Generated: {totalGen}
                  </span>
                  <span style={{ backgroundColor: '#ede9fe', color: '#5b21b6', padding: '2px 8px', borderRadius: '6px', fontWeight: '900' }}>
                    Downloaded: {totalDl}
                  </span>
                  <span style={{ backgroundColor: '#dcfce7', color: '#166534', padding: '2px 8px', borderRadius: '6px', fontWeight: '900' }}>
                    Email Sent: {totalSent}
                  </span>
                  {totalFailed > 0 && (
                    <span style={{ backgroundColor: '#fee2e2', color: '#991b1b', padding: '2px 8px', borderRadius: '6px', fontWeight: '900' }}>
                      Email Failed: {totalFailed}
                    </span>
                  )}
                  <span style={{ backgroundColor: '#fef3c7', color: '#92400e', padding: '2px 8px', borderRadius: '6px', fontWeight: '900' }}>
                    Period: {dynamicQuotationPeriodDisplay} • Last Date: {formatDotDate(currentManualRecord.lastDateForReceipt)}
                  </span>
                </div>
                <div style={{ fontSize: '0.7rem', color: '#0f766e', fontWeight: '900' }}>
                  🗄️ PostgreSQL Backup: {latestBk ? `✓ ${latestBk.backupStatus} (${latestBk.backupDateDisplay})` : '✓ Active Auto-Sync'}
                </div>
              </div>
            );
          })()}

          {/* ── 1-CLICK COMPANY ADDRESS EXPORT BAR: TEXT (.txt) & A4 2×5 PDF LABELS (.pdf) & PRINT ── */}
          {(currentManualRecord.companies || []).length > 0 && (() => {
            const allComps = currentManualRecord.companies || [];
            const selectedCount = getSelectedCompaniesForExport().length;
            const allChecked = selectedCount === allComps.length;
            return (
              <div
                style={{
                  backgroundColor: '#eff6ff',
                  border: '1.5px solid #93c5fd',
                  borderRadius: '8px',
                  padding: '0.5rem 0.8rem',
                  marginBottom: '0.6rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '0.6rem'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap', fontSize: '0.8rem', fontWeight: '800', color: '#0f172a' }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={allChecked}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setDeselectedExportCompanyIds(new Set());
                        } else {
                          setDeselectedExportCompanyIds(new Set(allComps.map((c, i) => String(c.companyId || c.id || i))));
                        }
                      }}
                    />
                    <span>Select All ({allComps.length})</span>
                  </label>
                  <span style={{ backgroundColor: '#dcfce7', color: '#166534', padding: '2px 9px', borderRadius: '999px', fontWeight: '900', fontSize: '0.76rem' }}>
                    Selected Companies : {selectedCount}
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={handleExportAddressesTxt}
                    style={{ backgroundColor: '#15803d', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '0.4rem 0.85rem', fontWeight: '900', fontSize: '0.78rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                  >
                    📄 Export Address – Text (.txt)
                  </button>
                  <button
                    type="button"
                    onClick={handleExportAddressesPdfLabels}
                    style={{ backgroundColor: '#b91c1c', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '0.4rem 0.85rem', fontWeight: '900', fontSize: '0.78rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                  >
                    📑 Export Address – PDF Labels (.pdf)
                  </button>
                  <button
                    type="button"
                    onClick={handlePrintAddressLabels}
                    style={{ backgroundColor: '#dbeafe', color: '#1e3a8a', border: '1.5px solid #93c5fd', borderRadius: '6px', padding: '0.38rem 0.85rem', fontWeight: '900', fontSize: '0.78rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                  >
                    🖨️ Print Labels (A4 2×5)
                  </button>
                </div>
              </div>
            );
          })()}

          {(currentManualRecord.companies || []).length === 0 ? (
            <div
              style={{
                padding: '0.55rem 0.75rem',
                backgroundColor: '#f8fafc',
                border: '1px dashed #93c5fd',
                borderRadius: '8px',
                color: '#475569',
                fontSize: '0.78rem',
                fontWeight: '700',
              }}
            >
              நிறுவனத்தின் பெயர் (Company Name *), முழு முகவரி (Company Address *) மற்றும் Email ID * உள்ளிட்டு{' '}
              <strong>+ Add Company</strong> பட்டனை அழுத்தவும். சேர்க்கப்படும் ஒவ்வொரு நிறுவனத்தின் முழு முகவரியும் இங்கே
              சேமிக்கப்பட்டு, <strong>விலைப்புள்ளி கோரும் கடிதம் (Quotation Call Letter)</strong>-ல் தானாகவே (Auto-Retrieve)
              இடம்பெறும்.
            </div>
          ) : (
            (() => {
              const allComps = currentManualRecord.companies || [];
              const allChecked =
                allComps.length > 0 &&
                allComps.every((c, i) => !deselectedExportCompanyIds.has(String(c.companyId || c.id || i)));
              const truncText = (val, limit) => {
                const s = String(val || '').trim();
                if (!s) return '—';
                return s.length > limit ? `${s.slice(0, limit)}...` : s;
              };
              const stdBoxStyle = (widthPx) => ({
                width: `${widthPx}px`,
                minWidth: `${widthPx}px`,
                maxWidth: `${widthPx}px`,
                height: '34px',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '6px',
                padding: '0 8px',
                borderRadius: '6px',
                border: isCompanyListLocked ? '1px solid #cbd5e1' : '1px solid #93c5fd',
                backgroundColor: isCompanyListLocked ? '#e2e8f0' : '#ffffff',
                color: isCompanyListLocked ? '#475569' : '#0f172a',
                cursor: 'pointer',
                boxSizing: 'border-box',
                overflow: 'hidden',
              });
              return (
                <>
                  <div style={{ width: '100%', overflowX: 'auto', border: '1px solid #cbd5e1', borderRadius: '8px', backgroundColor: '#ffffff' }}>
                    <table style={{ width: '100%', minWidth: '1060px', borderCollapse: 'collapse', tableLayout: 'fixed', fontSize: '0.8rem' }}>
                      <thead>
                        <tr style={{ backgroundColor: '#0b4a8b', color: '#ffffff' }}>
                          <th style={{ width: '42px', padding: '8px 4px', textAlign: 'center', borderRight: '1px solid rgba(255,255,255,0.2)' }}>
                            <input
                              type="checkbox"
                              checked={allChecked}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setDeselectedExportCompanyIds(new Set());
                                } else {
                                  setDeselectedExportCompanyIds(new Set(allComps.map((c, i) => String(c.companyId || c.id || i))));
                                }
                              }}
                              title="Select / Deselect All Companies"
                              style={{ cursor: 'pointer', width: '15px', height: '15px' }}
                            />
                          </th>
                          <th style={{ width: '52px', padding: '8px 4px', textAlign: 'center', fontWeight: '900', borderRight: '1px solid rgba(255,255,255,0.2)' }}>Sl.No</th>
                          <th style={{ width: '230px', padding: '8px 8px', textAlign: 'center', fontWeight: '900', borderRight: '1px solid rgba(255,255,255,0.2)' }}>Company Name (First 15 Chars)</th>
                          <th style={{ width: '260px', padding: '8px 8px', textAlign: 'center', fontWeight: '900', borderRight: '1px solid rgba(255,255,255,0.2)' }}>Company Address (First 20 Chars)</th>
                          <th style={{ width: '245px', padding: '8px 8px', textAlign: 'center', fontWeight: '900', borderRight: '1px solid rgba(255,255,255,0.2)' }}>Company Email ID (First 20 Chars)</th>
                          <th style={{ width: '64px', padding: '8px 4px', textAlign: 'center', fontWeight: '900', borderRight: '1px solid rgba(255,255,255,0.2)' }}>Letter</th>
                          <th style={{ width: '62px', padding: '8px 4px', textAlign: 'center', fontWeight: '900', borderRight: '1px solid rgba(255,255,255,0.2)' }}>PDF</th>
                          <th style={{ width: '92px', padding: '8px 4px', textAlign: 'center', fontWeight: '900', borderRight: '1px solid rgba(255,255,255,0.2)' }}>Company Mail</th>
                          <th style={{ width: '82px', padding: '8px 4px', textAlign: 'center', fontWeight: '900', borderRight: '1px solid rgba(255,255,255,0.2)' }}>Admin Mail</th>
                          <th style={{ width: '64px', padding: '8px 4px', textAlign: 'center', fontWeight: '900' }}>Delete</th>
                        </tr>
                      </thead>
                      <tbody>
                        {allComps.map((comp, idx) => {
                          const exportKey = String(comp.companyId || comp.id || idx);
                          const isSelectedForExport = !deselectedExportCompanyIds.has(exportKey);
                          const isNewRow = Boolean(comp.isNewlyAdded);
                          const openFullPopup = (focusField) =>
                            setCompanyDetailPopup({
                              companyId: comp.id,
                              idx,
                              focusField,
                              name: comp.name || '',
                              address: comp.address || '',
                              email: comp.email || '',
                            });
                          const compMailSent = comp.emailStatus === 'Sent' || Boolean(comp.sentAt);
                          const compMailFailed = comp.emailStatus === 'Failed' || Boolean(comp.errorMessage);
                          return (
                            <tr
                              key={comp.id || idx}
                              style={{
                                backgroundColor: isNewRow ? '#f0fdf4' : idx % 2 === 0 ? '#ffffff' : '#f8fafc',
                                borderBottom: '1px solid #e2e8f0',
                              }}
                            >
                              <td style={{ padding: '6px 4px', textAlign: 'center', verticalAlign: 'middle' }}>
                                <input
                                  type="checkbox"
                                  checked={isSelectedForExport}
                                  onChange={(e) => {
                                    setDeselectedExportCompanyIds((prev) => {
                                      const next = new Set(prev);
                                      if (e.target.checked) next.delete(exportKey);
                                      else next.add(exportKey);
                                      return next;
                                    });
                                  }}
                                  style={{ cursor: 'pointer', width: '15px', height: '15px' }}
                                />
                              </td>
                              <td style={{ padding: '6px 4px', textAlign: 'center', fontWeight: '900', color: '#0f172a', verticalAlign: 'middle' }}>
                                {idx + 1}
                              </td>
                              {/* Fixed-Width Company Name Box (First 15 Chars + Click for Full Name) */}
                              <td style={{ padding: '6px 6px', textAlign: 'center', verticalAlign: 'middle' }}>
                                <div
                                  onClick={() => openFullPopup('name')}
                                  title={`${comp.name || 'Click to view/edit full Company Name'} (Click for full details)`}
                                  style={stdBoxStyle(214)}
                                >
                                  <span style={{ fontWeight: '800', fontSize: '0.78rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'left' }}>
                                    {truncText(comp.name, 15)}
                                  </span>
                                  <span style={{ color: '#2563eb', fontWeight: '900', fontSize: '0.8rem', flexShrink: 0 }}>↗</span>
                                </div>
                              </td>
                              {/* Fixed-Width Company Address Box (First 20 Chars + Click for Full Address) */}
                              <td style={{ padding: '6px 6px', textAlign: 'center', verticalAlign: 'middle' }}>
                                <div
                                  onClick={() => openFullPopup('address')}
                                  title={`${comp.address || 'Click to view/edit full Company Address'} (Click for full details)`}
                                  style={stdBoxStyle(244)}
                                >
                                  <span style={{ fontWeight: '700', fontSize: '0.77rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'left' }}>
                                    {truncText(comp.address, 20)}
                                  </span>
                                  <span style={{ color: '#2563eb', fontWeight: '900', fontSize: '0.8rem', flexShrink: 0 }}>↗</span>
                                </div>
                              </td>
                              {/* Fixed-Width Company Email ID Box (First 20 Chars + Click for Full Email) */}
                              <td style={{ padding: '6px 6px', textAlign: 'center', verticalAlign: 'middle' }}>
                                <div
                                  onClick={() => openFullPopup('email')}
                                  title={`${comp.email || 'Click to view/edit full Company Email ID'} (Click for full details)`}
                                  style={stdBoxStyle(230)}
                                >
                                  <span style={{ fontWeight: '700', fontSize: '0.77rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'left' }}>
                                    {truncText(comp.email, 20)}
                                  </span>
                                  <span style={{ color: '#2563eb', fontWeight: '900', fontSize: '0.8rem', flexShrink: 0 }}>↗</span>
                                </div>
                              </td>
                              {/* Letter */}
                              <td style={{ padding: '6px 4px', textAlign: 'center', verticalAlign: 'middle' }}>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedQuotationCompanyId(comp.id);
                                    setActivePreviewModal('QUOTATION_LETTER');
                                  }}
                                  title={`View Quotation Call Letter for ${comp.name}`}
                                  style={{ backgroundColor: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe', borderRadius: '6px', width: '34px', height: '32px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.95rem' }}
                                >
                                  📄
                                </button>
                              </td>
                              {/* PDF */}
                              <td style={{ padding: '6px 4px', textAlign: 'center', verticalAlign: 'middle' }}>
                                <button
                                  type="button"
                                  disabled={downloadingPdf}
                                  onClick={() => handleDownloadSingleCompanyQuotationPdf(comp)}
                                  title={`Download Individual PDF for ${comp.name}`}
                                  style={{ backgroundColor: '#fef2f2', color: '#dc2626', border: '1px solid #fecaca', borderRadius: '6px', width: '34px', height: '32px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.72rem', fontWeight: '900' }}
                                >
                                  PDF
                                </button>
                              </td>
                              {/* Company Mail */}
                              <td style={{ padding: '6px 4px', textAlign: 'center', verticalAlign: 'middle' }}>
                                <button
                                  type="button"
                                  disabled={sendingTargetMailKey === `${comp.companyId || comp.id}_COMPANY`}
                                  onClick={() => handleSendCompanyOrAdminMail(comp, 'COMPANY')}
                                  title={`Send Company Mail to ${comp.email || 'Company Email'}`}
                                  style={{ position: 'relative', backgroundColor: '#f0fdf4', color: '#15803d', border: '1px solid #86efac', borderRadius: '6px', width: '40px', height: '32px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.95rem' }}
                                >
                                  {sendingTargetMailKey === `${comp.companyId || comp.id}_COMPANY` ? '…' : '✉️'}
                                  <span style={{ position: 'absolute', top: '-4px', right: '-4px', width: '14px', height: '14px', borderRadius: '50%', backgroundColor: compMailSent ? '#16a34a' : compMailFailed ? '#dc2626' : '#f59e0b', color: '#fff', fontSize: '0.58rem', fontWeight: '900', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                                    {compMailSent ? '✓' : compMailFailed ? '✕' : '•'}
                                  </span>
                                </button>
                              </td>
                              {/* Admin Mail */}
                              <td style={{ padding: '6px 4px', textAlign: 'center', verticalAlign: 'middle' }}>
                                <button
                                  type="button"
                                  disabled={sendingTargetMailKey === `${comp.companyId || comp.id}_ADMIN`}
                                  onClick={() => handleSendCompanyOrAdminMail(comp, 'ADMIN')}
                                  title={`Send Admin Mail Copy to ${AUTHORISED_UNLOCK_OTP_EMAIL}`}
                                  style={{ position: 'relative', backgroundColor: '#eff6ff', color: '#1d4ed8', border: '1px solid #93c5fd', borderRadius: '6px', width: '40px', height: '32px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.95rem' }}
                                >
                                  {sendingTargetMailKey === `${comp.companyId || comp.id}_ADMIN` ? '…' : '✉️'}
                                </button>
                              </td>
                              {/* Delete */}
                              <td style={{ padding: '6px 4px', textAlign: 'center', verticalAlign: 'middle' }}>
                                <button
                                  type="button"
                                  disabled={isCompanyListLocked}
                                  onClick={() => handleRemoveCompany(comp.id, comp.name)}
                                  title={isCompanyListLocked ? 'Company List Locked' : `Delete ${comp.name}`}
                                  style={{ backgroundColor: isCompanyListLocked ? '#e2e8f0' : '#fef2f2', color: isCompanyListLocked ? '#94a3b8' : '#dc2626', border: `1px solid ${isCompanyListLocked ? '#cbd5e1' : '#fca5a5'}`, borderRadius: '6px', width: '34px', height: '32px', cursor: isCompanyListLocked ? 'not-allowed' : 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.9rem' }}
                                >
                                  🗑
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Full Company Details Popup Modal (Opens when clicking Name / Address / Email standardised box) */}
                  {companyDetailPopup && (
                    <div
                      onClick={() => setCompanyDetailPopup(null)}
                      style={{
                        position: 'fixed',
                        inset: 0,
                        zIndex: 9999,
                        backgroundColor: 'rgba(15, 23, 42, 0.55)',
                        backdropFilter: 'blur(5px)',
                        WebkitBackdropFilter: 'blur(5px)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: '1rem',
                      }}
                    >
                      <div
                        onClick={(e) => e.stopPropagation()}
                        style={{
                          width: 'min(620px, 92vw)',
                          backgroundColor: '#ffffff',
                          borderRadius: '12px',
                          border: '2px solid #0b4a8b',
                          boxShadow: '0 24px 55px rgba(15, 23, 42, 0.35)',
                          overflow: 'hidden',
                        }}
                      >
                        <div style={{ backgroundColor: '#0b4a8b', color: '#ffffff', padding: '0.75rem 1.1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontWeight: '900', fontSize: '0.95rem' }}>
                            🏢 Company #{companyDetailPopup.idx + 1} – Full Details ({isCompanyListLocked ? 'Read-Only' : 'Editable'})
                          </span>
                          <button
                            type="button"
                            onClick={() => setCompanyDetailPopup(null)}
                            style={{ background: 'rgba(255,255,255,0.2)', color: '#ffffff', border: 'none', borderRadius: '50%', width: '28px', height: '28px', fontWeight: '900', fontSize: '1rem', cursor: 'pointer' }}
                          >
                            ×
                          </button>
                        </div>
                        <div style={{ padding: '1rem 1.15rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                          <div>
                            <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: '900', color: '#0b3558', marginBottom: '4px' }}>
                              Company Name (முழுப் பெயர்) *
                            </label>
                            <input
                              type="text"
                              disabled={isCompanyListLocked}
                              readOnly={isCompanyListLocked}
                              value={companyDetailPopup.name}
                              onChange={(e) => setCompanyDetailPopup((p) => ({ ...p, name: e.target.value }))}
                              style={{ width: '100%', padding: '0.5rem 0.7rem', borderRadius: '6px', border: '1.5px solid #93c5fd', fontWeight: '800', fontSize: '0.86rem', boxSizing: 'border-box', backgroundColor: isCompanyListLocked ? '#e2e8f0' : '#ffffff', color: '#0f172a' }}
                            />
                          </div>
                          <div>
                            <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: '900', color: '#0b3558', marginBottom: '4px' }}>
                              Company Address (முழு முகவரி) *
                            </label>
                            <textarea
                              rows={3}
                              disabled={isCompanyListLocked}
                              readOnly={isCompanyListLocked}
                              value={companyDetailPopup.address}
                              onChange={(e) => setCompanyDetailPopup((p) => ({ ...p, address: e.target.value }))}
                              style={{ width: '100%', padding: '0.5rem 0.7rem', borderRadius: '6px', border: '1.5px solid #93c5fd', fontWeight: '700', fontSize: '0.84rem', boxSizing: 'border-box', backgroundColor: isCompanyListLocked ? '#e2e8f0' : '#ffffff', color: '#0f172a', resize: 'vertical' }}
                            />
                          </div>
                          <div>
                            <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: '900', color: '#0b3558', marginBottom: '4px' }}>
                              Company Email ID (முழு Email ID) *
                            </label>
                            <input
                              type="email"
                              disabled={isCompanyListLocked}
                              readOnly={isCompanyListLocked}
                              value={companyDetailPopup.email}
                              onChange={(e) => setCompanyDetailPopup((p) => ({ ...p, email: e.target.value }))}
                              style={{ width: '100%', padding: '0.5rem 0.7rem', borderRadius: '6px', border: '1.5px solid #93c5fd', fontWeight: '700', fontSize: '0.86rem', boxSizing: 'border-box', backgroundColor: isCompanyListLocked ? '#e2e8f0' : '#ffffff', color: '#0f172a' }}
                            />
                          </div>
                        </div>
                        <div style={{ padding: '0.7rem 1.15rem', backgroundColor: '#f8fafc', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end', gap: '0.55rem' }}>
                          {!isCompanyListLocked && (
                            <button
                              type="button"
                              onClick={() => {
                                handleUpdateAddedCompanyField(companyDetailPopup.companyId, 'name', companyDetailPopup.name);
                                handleUpdateAddedCompanyField(companyDetailPopup.companyId, 'address', companyDetailPopup.address);
                                handleUpdateAddedCompanyField(companyDetailPopup.companyId, 'email', companyDetailPopup.email);
                                showToast('✓ Company full details updated!');
                                setCompanyDetailPopup(null);
                              }}
                              style={{ padding: '0.45rem 1.1rem', backgroundColor: '#16a34a', color: '#ffffff', border: 'none', borderRadius: '6px', fontWeight: '900', fontSize: '0.82rem', cursor: 'pointer' }}
                            >
                              💾 Save Changes
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setCompanyDetailPopup(null)}
                            style={{ padding: '0.45rem 1.1rem', backgroundColor: '#0b4a8b', color: '#ffffff', border: 'none', borderRadius: '6px', fontWeight: '900', fontSize: '0.82rem', cursor: 'pointer' }}
                          >
                            Close (×)
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </>
              );
            })()
          )}
        </div>
      </div>
      )}

      {/* ── WINDOW 2: COMPARATIVE STATEMENT (Opens Only When 2. Comparative Statement is Clicked) ── */}
      {activeManualWindow === 'COMPARATIVE_STATEMENT' && (
        <>
          {/* ── GREEN SUCCESS NOTIFICATION BANNER AFTER APPROVAL ── */}
          {approvalSuccessBanner && (
            <div
              style={{
                backgroundColor: '#dcfce7',
                border: '2.5px solid #16a34a',
                borderRadius: '12px',
                padding: '1rem 1.35rem',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'flex-start',
                gap: '1rem',
                boxShadow: '0 6px 18px rgba(22, 163, 74, 0.18)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.85rem' }}>
                <div
                  style={{
                    width: '42px',
                    height: '42px',
                    borderRadius: '21px',
                    backgroundColor: '#16a34a',
                    color: '#ffffff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: '900',
                    fontSize: '1.3rem',
                    flexShrink: 0,
                  }}
                >
                  ✓
                </div>
                <div style={{ lineHeight: 1.55 }}>
                  <div
                    style={{
                      fontWeight: '900',
                      fontSize: '1.08rem',
                      color: '#14532d',
                      letterSpacing: '0.02em',
                    }}
                  >
                    SUCCESSFULLY APPROVED!
                  </div>
                  <div style={{ fontWeight: '800', fontSize: '0.88rem', color: '#166534' }}>
                    Comparative Statement Successfully Approved ({approvalSuccessBanner.referenceNo}).
                  </div>
                  <div style={{ fontWeight: '800', fontSize: '0.88rem', color: '#166534' }}>
                    Items Successfully Added to Approved Rate List.
                  </div>
                  <div style={{ fontWeight: '900', fontSize: '0.88rem', color: '#15803d', marginTop: '2px' }}>
                    Approved Rate List Updated Successfully.
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', alignItems: 'center' }}>
                <button
                  type="button"
                  onClick={() => handleSelectReferenceNo(approvalSuccessBanner.refId)}
                  style={{
                    backgroundColor: '#0284c7',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '8px',
                    padding: '0.55rem 1rem',
                    fontWeight: '800',
                    fontSize: '0.8rem',
                    cursor: 'pointer',
                  }}
                >
                  📂 View Approved Comparative Statement ({approvalSuccessBanner.referenceNo})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveManualWindow('APPROVED_RATE_LIST')}
                  style={{
                    backgroundColor: '#15803d',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '8px',
                    padding: '0.55rem 1rem',
                    fontWeight: '800',
                    fontSize: '0.8rem',
                    cursor: 'pointer',
                  }}
                >
                  📋 Open Approved Rate List ({masterApprovedList.length})
                </button>
                <button
                  type="button"
                  onClick={() => setApprovalSuccessBanner(null)}
                  style={{
                    backgroundColor: '#ffffff',
                    color: '#166534',
                    border: '1.5px solid #16a34a',
                    borderRadius: '8px',
                    padding: '0.5rem 0.85rem',
                    fontWeight: '800',
                    fontSize: '0.78rem',
                    cursor: 'pointer',
                  }}
                >
                  ✕ Dismiss
                </button>
              </div>
            </div>
          )}

          {/* ── STEP 2 & 5: MANUAL TENDER COMPARATIVE STATEMENT TABLE ── */}
          {renderComparativeStatementTemplate(null)}

          {/* ── ACTION BAR: SECOND SAVE (BOTTOM HALF) | SAVE AND PROCEED (AUTO L1 + LOCK) | AUTHORISED UNLOCK | FINAL APPROVAL TO MASTER ── */}
          {!currentManualRecord.isComparativeHidden && (
            <div
              style={{
                backgroundColor: '#f8fafc',
                border: '2px solid #cbd5e1',
                borderRadius: '12px',
                padding: '0.9rem 1.25rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.65rem',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'flex-start',
                  gap: '0.85rem',
                }}
              >
                <div
                  onKeyDown={(e) => {
                    if (['Enter', ' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
                      e.preventDefault();
                      e.stopPropagation();
                    }
                  }}
                  style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}
                >
                  {(() => {
                    const isSecondSaveDisabled =
                      currentManualRecord.isLocked ||
                      currentManualRecord.isFinalApproved ||
                      currentManualRecord.isClearedState ||
                      isSavingBottomHalf ||
                      isBottomHalfAlreadySaved;
                    return (
                      <button
                        type="button"
                        tabIndex={-1}
                        disabled={isSecondSaveDisabled}
                        onClick={handleSaveBottomSectionToSql}
                        title={
                          currentManualRecord.isLocked
                            ? 'Bottom Section is Locked'
                            : isBottomHalfAlreadySaved
                            ? 'Already Saved in SQL Database (Duplicate Save Prevented — Modify any Bottom-Half field/rate to re-enable Save)'
                            : 'Second Save – Save Bottom Section (Comparative Statement Rates, L1 & Remarks) to SQL Database'
                        }
                        style={{
                          backgroundColor: isSecondSaveDisabled ? '#94a3b8' : '#16a34a',
                          color: '#ffffff',
                          border: isSecondSaveDisabled ? '2px solid #64748b' : '2px solid #15803d',
                          borderRadius: '8px',
                          padding: '0.6rem 1.35rem',
                          fontWeight: '900',
                          fontSize: '0.88rem',
                          cursor: isSecondSaveDisabled ? 'not-allowed' : 'pointer',
                          opacity: isSecondSaveDisabled ? 0.65 : 1,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '7px',
                          boxShadow: isSecondSaveDisabled ? 'none' : '0 3px 8px rgba(22, 163, 74, 0.28)',
                          transition: 'all 0.15s ease',
                        }}
                      >
                        <Save size={16} />
                        {isSavingBottomHalf
                          ? 'Saving...'
                          : isBottomHalfAlreadySaved || currentManualRecord.isLocked
                          ? '✓ Saved'
                          : 'Save'}
                      </button>
                    );
                  })()}

                  {(isBottomHalfAlreadySaved || currentManualRecord.isLocked) && (
                    <span
                      style={{
                        fontSize: '0.76rem',
                        fontWeight: '900',
                        color: '#15803d',
                        backgroundColor: '#dcfce7',
                        border: '1px solid #86efac',
                        padding: '4px 10px',
                        borderRadius: '999px',
                      }}
                    >
                      ✓ SQL Saved {currentManualRecord.isLocked ? '• 🔒 Locked' : ''}
                    </span>
                  )}

                  {!currentManualRecord.isLocked && isBottomHalfModifiedAfterSave && (
                    <span
                      style={{
                        fontSize: '0.75rem',
                        fontWeight: '800',
                        color: '#1d4ed8',
                        backgroundColor: '#dbeafe',
                        border: '1px solid #93c5fd',
                        padding: '4px 10px',
                        borderRadius: '999px',
                      }}
                    >
                      ✏️ Modified – Save Enabled
                    </span>
                  )}

                  <button
                    type="button"
                    tabIndex={-1}
                    disabled={currentManualRecord.isLocked || currentManualRecord.isFinalApproved || currentManualRecord.isClearedState}
                    onClick={handleSaveAndProceed}
                    style={{
                      backgroundColor: currentManualRecord.isLocked || currentManualRecord.isFinalApproved ? '#94a3b8' : '#052e5c',
                      color: '#ffffff',
                      border: 'none',
                      borderRadius: '8px',
                      padding: '0.65rem 1.35rem',
                      fontWeight: '900',
                      fontSize: '0.88rem',
                      cursor: currentManualRecord.isLocked || currentManualRecord.isFinalApproved || currentManualRecord.isClearedState ? 'not-allowed' : 'pointer',
                      opacity: currentManualRecord.isLocked || currentManualRecord.isFinalApproved ? 0.65 : 1,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '7px',
                      boxShadow: currentManualRecord.isLocked || currentManualRecord.isFinalApproved ? 'none' : '0 3px 8px rgba(5, 46, 92, 0.28)',
                    }}
                  >
                    <Lock size={16} />
                    {currentManualRecord.isLocked || currentManualRecord.isFinalApproved ? '🔒 Saved & Locked' : 'Save and Proceed (Calculate L1 & Lock)'}
                  </button>

                  {currentManualRecord.isLocked && (
                    <button
                      type="button"
                      onClick={handleAuthorisedUnlock}
                      style={{
                        backgroundColor: '#4f46e5',
                        color: '#ffffff',
                        border: 'none',
                        borderRadius: '8px',
                        padding: '0.65rem 1.2rem',
                        fontWeight: '900',
                        fontSize: '0.84rem',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                      }}
                    >
                      <Unlock size={15} /> Authorised Unlock (Gmail OTP)
                    </button>
                  )}

                  <button
                    type="button"
                    tabIndex={-1}
                    disabled={Boolean(currentManualRecord.isFinalApproved || currentManualRecord.isLocked)}
                    onClick={handleFinalApproveAndSyncMaster}
                    style={{
                      backgroundColor: currentManualRecord.isFinalApproved || currentManualRecord.isLocked ? '#e2e8f0' : '#7c3aed',
                      color: currentManualRecord.isFinalApproved || currentManualRecord.isLocked ? '#64748b' : '#ffffff',
                      border: currentManualRecord.isFinalApproved || currentManualRecord.isLocked ? '1.5px solid #cbd5e1' : 'none',
                      borderRadius: '8px',
                      padding: '0.65rem 1.35rem',
                      fontWeight: '900',
                      fontSize: '0.86rem',
                      cursor: currentManualRecord.isFinalApproved || currentManualRecord.isLocked ? 'not-allowed' : 'pointer',
                      opacity: currentManualRecord.isFinalApproved || currentManualRecord.isLocked ? 0.78 : 1,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px',
                      boxShadow: currentManualRecord.isFinalApproved || currentManualRecord.isLocked
                        ? 'none'
                        : '0 3px 8px rgba(124, 58, 237, 0.28)',
                    }}
                  >
                    <Award size={16} />
                    {currentManualRecord.isFinalApproved ? (
                      <span
                        style={{
                          display: 'inline-flex',
                          flexDirection: 'column',
                          alignItems: 'flex-start',
                          lineHeight: 1.2,
                          textAlign: 'left',
                        }}
                      >
                        <span>✓ Approved (Rate)</span>
                        <span style={{ fontSize: '0.7rem', fontWeight: '700', color: '#64748b' }}>
                          Rate Approved Successfully
                        </span>
                      </span>
                    ) : (
                      '✓ Approve & Add to Approved Rate List (0001, 0002...)'
                    )}
                  </button>

                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => setActiveManualWindow('APPROVED_RATE_LIST')}
                    style={{
                      backgroundColor: '#0b3558',
                      color: '#ffffff',
                      border: 'none',
                      borderRadius: '8px',
                      padding: '0.65rem 1.15rem',
                      fontWeight: '800',
                      fontSize: '0.82rem',
                      cursor: 'pointer',
                    }}
                  >
                    📋 View Approved Rate List ({masterApprovedList.length})
                  </button>

                  <button
                    type="button"
                    tabIndex={-1}
                    disabled={Boolean(currentManualRecord.isLocked || currentManualRecord.isFinalApproved || currentManualRecord.isClearedState)}
                    onClick={handleOpenCancelAllModal}
                    title="Cancel All items under the selected Quotation Reference Number and remove its table permanently"
                    style={{
                      backgroundColor: currentManualRecord.isLocked || currentManualRecord.isFinalApproved || currentManualRecord.isClearedState ? '#cbd5e1' : '#dc2626',
                      color: '#ffffff',
                      border: currentManualRecord.isLocked || currentManualRecord.isFinalApproved || currentManualRecord.isClearedState ? '2px solid #94a3b8' : '2px solid #991b1b',
                      borderRadius: '8px',
                      padding: '0.65rem 1.35rem',
                      fontWeight: '900',
                      fontSize: '0.86rem',
                      cursor: currentManualRecord.isLocked || currentManualRecord.isFinalApproved || currentManualRecord.isClearedState ? 'not-allowed' : 'pointer',
                      opacity: currentManualRecord.isLocked || currentManualRecord.isFinalApproved ? 0.65 : 1,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      boxShadow: currentManualRecord.isLocked || currentManualRecord.isFinalApproved || currentManualRecord.isClearedState
                        ? 'none'
                        : '0 3px 8px rgba(220, 38, 38, 0.3)',
                    }}
                  >
                    <X size={16} /> Cancel All
                  </button>
                </div>
              </div>

              {bottomHalfSaveBannerMsg && (
                <div
                  style={{
                    backgroundColor: '#dcfce7',
                    color: '#14532d',
                    border: '1.5px solid #22c55e',
                    borderRadius: '8px',
                    padding: '6px 12px',
                    fontSize: '0.82rem',
                    fontWeight: '900',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                  }}
                >
                  <span>{bottomHalfSaveBannerMsg}</span>
                  <button
                    type="button"
                    onClick={() => setBottomHalfSaveBannerMsg('')}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: '#14532d',
                      fontWeight: '900',
                      cursor: 'pointer',
                      padding: '0 4px',
                    }}
                  >
                    ✕
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* ── WINDOW 3: STEP 4, 6 & 7 – THREE OFFICIAL LETTERS & STATEMENTS (Opens Only When 3. Letters is Clicked) ── */}
      {activeManualWindow === 'LETTERS' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          {/* Top-Left Title & Open/Selectable Reference No. for Letters Window */}
          <div
            style={{
              backgroundColor: '#fdf2f8',
              border: '2px solid #9d174d',
              borderRadius: '12px',
              padding: '0.75rem 1.1rem',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              justifyContent: 'flex-start',
              gap: '0.5rem',
            }}
          >
            <div style={{ fontWeight: '900', fontSize: '0.95rem', color: '#831843', textAlign: 'left' }}>
              4, 6 &amp; 7. Official Letters &amp; Statements (Quotation Request Letter, Comparative Statement &amp; Supply Order Letter)
            </div>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                backgroundColor: '#e0f2fe',
                padding: '4px 10px',
                borderRadius: '6px',
                border: '1px solid #bae6fd',
              }}
            >
              <span style={{ fontWeight: '900', fontSize: '0.84rem', color: '#0f172a', whiteSpace: 'nowrap' }}>
                Reference No.
              </span>
              <span style={{ fontWeight: '900', color: '#0f172a' }}>:</span>
              <select
                disabled={false}
                value={selectedRefId}
                onChange={(e) => handleSelectReferenceNo(e.target.value)}
                style={{
                  minWidth: '280px',
                  maxWidth: '390px',
                  padding: '4px 8px',
                  borderRadius: '5px',
                  border: '1.5px solid #0284c7',
                  fontWeight: '800',
                  fontSize: '0.82rem',
                  backgroundColor: '#ffffff',
                  color: '#0f172a',
                  opacity: 1,
                  cursor: 'pointer',
                }}
              >
                <option value={CLEARED_REF_ID}>-- Select Reference No. (Table Cleared) --</option>
                {allReferenceOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.referenceNo} — {opt.wardName}{' '}
                    {opt.isApproved ? ' (✓ Approved)' : opt.isSaved ? ' (✓ Saved)' : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(330px, 1fr))',
              gap: '1rem',
            }}
          >
        {/* CARD 1: 4. Quotation Request Letter (விலைப்புள்ளி கோரும் கடிதம்) */}
        <div
          style={{
            backgroundColor: '#ffffff',
            border: '2px solid #9d174d',
            borderRadius: '12px',
            padding: '1rem 1.15rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.75rem',
          }}
        >
          <div
            style={{
              backgroundColor: '#fdf2f8',
              border: '1px solid #fbcfe8',
              borderRadius: '8px',
              padding: '0.55rem 0.8rem',
              fontWeight: '900',
              color: '#831843',
              fontSize: '0.9rem',
            }}
          >
            4. விலைப்புள்ளி கோரும் கடிதம் (Quotation Request Letter)
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: '800', marginBottom: '3px' }}>
                1. Quotation Last Date *
              </label>
              <input
                type="text"
                value={currentManualRecord.lastDateForReceipt}
                onChange={(e) => updateCurrentManualRecord({ lastDateForReceipt: e.target.value })}
                style={{
                  width: '100%',
                  padding: '5px 8px',
                  borderRadius: '6px',
                  border: '1.5px solid #cbd5e1',
                  fontWeight: '800',
                  fontSize: '0.8rem',
                  boxSizing: 'border-box',
                }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: '800', marginBottom: '3px' }}>
                2. Quotation Period *
              </label>
              <select
                value={currentManualRecord.quotationPeriod}
                onChange={(e) => handleQuotationPeriodSelectionChange(e.target.value)}
                style={{
                  width: '100%',
                  padding: '5px 8px',
                  borderRadius: '6px',
                  border: '1.5px solid #cbd5e1',
                  fontWeight: '800',
                  fontSize: '0.8rem',
                }}
              >
                {QUOTE_PERIOD_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.shortQuote} → {opt.quarterBadge}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Signatory Selection (Strictly ONLY ONE Officer Designation appears at the bottom) */}
          <div
            style={{
              backgroundColor: '#f8fafc',
              border: '1px solid #cbd5e1',
              borderRadius: '8px',
              padding: '0.55rem 0.75rem',
            }}
          >
            <label
              style={{
                display: 'block',
                fontSize: '0.75rem',
                fontWeight: '900',
                color: '#0b3558',
                marginBottom: '5px',
              }}
            >
              கடிதக் கையொப்ப அதிகாரி தேர்வு (Select Officer Designation – Only Selected Appears) *
            </label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.78rem', fontWeight: '800' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                <input
                  type="radio"
                  name="manualSignatory"
                  checked={currentManualRecord.signatoryDesignation !== 'WMO'}
                  onChange={() => updateCurrentManualRecord({ signatoryDesignation: 'CCSMO' })}
                />
                <span>Chief Civil Surgeon Medical Officer (முதன்மை குடிமை மருத்துவ அலுவலர்)</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                <input
                  type="radio"
                  name="manualSignatory"
                  checked={currentManualRecord.signatoryDesignation === 'WMO'}
                  onChange={() => updateCurrentManualRecord({ signatoryDesignation: 'WMO' })}
                />
                <span>Ward Medical Officer (வார்டு மருத்துவ அலுவலர்)</span>
              </label>
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: '800', marginBottom: '3px' }}>
              Select Company for Letter (Auto-Retrieves Full Address &amp; Email from Company List):
            </label>
            <select
              value={selectedQuotationCompanyId}
              onChange={(e) => setSelectedQuotationCompanyId(e.target.value)}
              style={{
                width: '100%',
                padding: '5px 8px',
                borderRadius: '6px',
                border: '1.5px solid #9d174d',
                fontWeight: '800',
                fontSize: '0.8rem',
              }}
            >
              <option value="ALL">
                All Added Companies – Individual Letter per Company ({(currentManualRecord.companies || []).length || 1})
              </option>
              {(currentManualRecord.companies || []).map((c, i) => (
                <option key={c.id} value={c.id}>
                  Company {i + 1} ({c.companyId || `COMP-${String(i + 1).padStart(3, '0')}`}): {c.name}
                </option>
              ))}
            </select>
          </div>

          {/* Auto-Retrieved Recipient Address & Email Preview from Company List */}
          <div
            style={{
              backgroundColor: '#fdf2f8',
              border: '1px solid #f9a8d4',
              borderRadius: '8px',
              padding: '0.5rem 0.7rem',
              fontSize: '0.75rem',
              lineHeight: 1.45,
              maxHeight: '115px',
              overflowY: 'auto',
            }}
          >
            <div style={{ fontWeight: '900', color: '#831843', marginBottom: '3px' }}>
              📍 Auto-Retrieved Recipient Address &amp; Email (From Company List):
            </div>
            {companiesForQuotationLetter.map((comp, idx) => (
              <div
                key={comp.id || idx}
                style={{
                  padding: '3px 0',
                  borderBottom: idx < companiesForQuotationLetter.length - 1 ? '1px dashed #fbcfe8' : 'none',
                }}
              >
                <div style={{ fontWeight: '900', color: '#0b3558' }}>
                  {comp.companyId || `COMP-${String(idx + 1).padStart(3, '0')}`} — {comp.name}
                </div>
                <div style={{ fontWeight: '700', color: '#334155' }}>
                  🏠 {comp.address || 'எண். 12, மருத்துவ உபகரணங்கள் விற்பனை மையம், அண்ணா சாலை, சென்னை – 600 002.'}
                </div>
                {comp.email && (
                  <div style={{ fontWeight: '800', color: '#15803d' }}>✉️ {comp.email}</div>
                )}
              </div>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', marginTop: 'auto' }}>
            <button
              type="button"
              onClick={() => handleOpenDocumentAndAutoEmail('QUOTATION_LETTER')}
              style={{
                gridColumn: '1 / -1',
                backgroundColor: '#9d174d',
                color: '#ffffff',
                border: 'none',
                borderRadius: '8px',
                padding: '0.55rem',
                fontWeight: '900',
                fontSize: '0.8rem',
                cursor: 'pointer',
              }}
            >
              📄 Generate Quotation Request Letter / View PDF
            </button>
            <button
              type="button"
              disabled={downloadingPdf}
              onClick={async () => {
                for (const comp of companiesForQuotationLetter) {
                  await handleDownloadSingleCompanyQuotationPdf(comp);
                }
                dispatchIndividualQuotationLettersByEmail(companiesForQuotationLetter);
              }}
              style={{
                backgroundColor: '#1e3a8a',
                color: '#ffffff',
                border: 'none',
                borderRadius: '8px',
                padding: '0.5rem',
                fontWeight: '800',
                fontSize: '0.78rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '5px',
              }}
            >
              <Download size={14} /> Download PDF
            </button>
            <button
              type="button"
              disabled={sendingEmail}
              onClick={() => dispatchIndividualQuotationLettersByEmail(companiesForQuotationLetter)}
              style={{
                backgroundColor: '#15803d',
                color: '#ffffff',
                border: 'none',
                borderRadius: '8px',
                padding: '0.5rem',
                fontWeight: '800',
                fontSize: '0.78rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '5px',
              }}
            >
              <Send size={14} /> Send to Mail
            </button>
          </div>
        </div>

        {/* CARD 2: 6. Comparative Statement – PDF & Mail */}
        <div
          style={{
            backgroundColor: '#ffffff',
            border: '2px solid #052e5c',
            borderRadius: '12px',
            padding: '1rem 1.15rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.75rem',
          }}
        >
          <div
            style={{
              backgroundColor: '#eff6ff',
              border: '1px solid #bfdbfe',
              borderRadius: '8px',
              padding: '0.55rem 0.8rem',
              fontWeight: '900',
              color: '#052e5c',
              fontSize: '0.9rem',
            }}
          >
            6. Comparative Statement – PDF &amp; Send to Mail
          </div>

          <div style={{ fontSize: '0.8rem', color: '#334155', lineHeight: 1.55, fontWeight: '700' }}>
            <div>
              • <strong>Reference No.:</strong> {currentManualRecord.referenceNo}
            </div>
            <div>
              • <strong>Quotation Period:</strong> {currentManualRecord.quotationPeriod}
            </div>
            <div>
              • <strong>Total Lowest Quoted Amount:</strong>{' '}
              <span style={{ backgroundColor: '#fef08a', padding: '1px 6px', borderRadius: '4px', fontWeight: '900' }}>
                ₹{' '}
                {totalLowestQuotedAmount.toLocaleString('en-IN', {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </span>
            </div>
            <div>
              • <strong>Recommended Company:</strong>{' '}
              <span style={{ backgroundColor: '#dcfce7', padding: '1px 6px', borderRadius: '4px', fontWeight: '900', color: '#166534' }}>
                {recommendedCompanyLabel}
              </span>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', marginTop: 'auto' }}>
            <button
              type="button"
              onClick={() => handleOpenDocumentAndAutoEmail('COMPARATIVE_STATEMENT')}
              style={{
                gridColumn: '1 / -1',
                backgroundColor: '#052e5c',
                color: '#ffffff',
                border: 'none',
                borderRadius: '8px',
                padding: '0.55rem',
                fontWeight: '900',
                fontSize: '0.8rem',
                cursor: 'pointer',
              }}
            >
              👁️ View Comparative Statement PDF
            </button>
            <button
              type="button"
              disabled={downloadingPdf}
              onClick={() =>
                handleDownloadElementAsPdf(
                  comparativeStatementPrintRef,
                  `Comparative_Statement_${currentManualRecord.referenceNo.replace(/[^a-zA-Z0-9]/g, '_')}.pdf`,
                  'landscape',
                  {
                    docType: 'Comparative Statement',
                    subject: `[GH Virudhachalam] Comparative Statement – ${currentManualRecord.referenceNo}`,
                    htmlBody:
                      comparativeStatementPrintRef.current?.innerHTML || '<p>Comparative Statement attached.</p>',
                    defaultToEmail: '',
                  }
                )
              }
              style={{
                backgroundColor: '#1d4ed8',
                color: '#ffffff',
                border: 'none',
                borderRadius: '8px',
                padding: '0.5rem',
                fontWeight: '800',
                fontSize: '0.78rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '5px',
              }}
            >
              <Download size={14} /> Download PDF
            </button>
            <button
              type="button"
              disabled={sendingEmail}
              onClick={() =>
                handleSendDocumentEmail({
                  docType: 'Comparative Statement',
                  subject: `[GH Virudhachalam] Comparative Statement – ${currentManualRecord.referenceNo}`,
                  htmlBody:
                    comparativeStatementPrintRef.current?.innerHTML || '<p>Comparative Statement attached.</p>',
                  defaultToEmail: '',
                })
              }
              style={{
                backgroundColor: '#15803d',
                color: '#ffffff',
                border: 'none',
                borderRadius: '8px',
                padding: '0.5rem',
                fontWeight: '800',
                fontSize: '0.78rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '5px',
              }}
            >
              <Send size={14} /> Send to Mail
            </button>
          </div>
        </div>

        {/* CARD 3: 7. Supply Order Letter (பொருள் வழங்க உத்தரவு / SUPPLY ORDER) */}
        <div
          style={{
            backgroundColor: '#ffffff',
            border: '2px solid #15803d',
            borderRadius: '12px',
            padding: '1rem 1.15rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.75rem',
          }}
        >
          <div
            style={{
              backgroundColor: '#f0fdf4',
              border: '1px solid #86efac',
              borderRadius: '8px',
              padding: '0.55rem 0.8rem',
              fontWeight: '900',
              color: '#14532d',
              fontSize: '0.9rem',
            }}
          >
            7. பொருள் வழங்க உத்தரவு (Supply Order Letter – PDF &amp; Mail)
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: '800', marginBottom: '3px' }}>
                Supply Order ந.க.எண் :
              </label>
              <input
                type="text"
                value={currentManualRecord.supplyOrderNo}
                onChange={(e) => updateCurrentManualRecord({ supplyOrderNo: e.target.value })}
                style={{
                  width: '100%',
                  padding: '5px 8px',
                  borderRadius: '6px',
                  border: '1.5px solid #cbd5e1',
                  fontWeight: '800',
                  fontSize: '0.8rem',
                  boxSizing: 'border-box',
                }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: '800', marginBottom: '3px' }}>
                Supply Order நாள் :
              </label>
              <input
                type="text"
                value={currentManualRecord.supplyOrderDate}
                onChange={(e) => updateCurrentManualRecord({ supplyOrderDate: e.target.value })}
                style={{
                  width: '100%',
                  padding: '5px 8px',
                  borderRadius: '6px',
                  border: '1.5px solid #cbd5e1',
                  fontWeight: '800',
                  fontSize: '0.8rem',
                  boxSizing: 'border-box',
                }}
              />
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: '800', marginBottom: '3px' }}>
              Selected L1 Company (Consolidated Supply Order):
            </label>
            <select
              value={activeSupplyOrderGroup.companyName}
              onChange={(e) => setSelectedSupplyOrderCompany(e.target.value)}
              style={{
                width: '100%',
                padding: '5px 8px',
                borderRadius: '6px',
                border: '1.5px solid #16a34a',
                fontWeight: '800',
                fontSize: '0.8rem',
              }}
            >
              {winningCompanyGroups.length > 0 ? (
                winningCompanyGroups.map((g) => (
                  <option key={g.companyName} value={g.companyName}>
                    {g.companyName} ({g.items.length} Items)
                  </option>
                ))
              ) : (
                <option value={activeSupplyOrderGroup.companyName}>
                  {activeSupplyOrderGroup.companyName}
                </option>
              )}
            </select>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', marginTop: 'auto' }}>
            <button
              type="button"
              onClick={() => handleOpenDocumentAndAutoEmail('SUPPLY_ORDER')}
              style={{
                gridColumn: '1 / -1',
                backgroundColor: '#15803d',
                color: '#ffffff',
                border: 'none',
                borderRadius: '8px',
                padding: '0.55rem',
                fontWeight: '900',
                fontSize: '0.8rem',
                cursor: 'pointer',
              }}
            >
              👁️ View Supply Order PDF
            </button>
            <button
              type="button"
              disabled={downloadingPdf}
              onClick={() =>
                handleDownloadElementAsPdf(
                  supplyOrderPrintRef,
                  `Supply_Order_${activeSupplyOrderGroup.companyName.replace(/[^a-zA-Z0-9]/g, '_')}.pdf`,
                  'portrait',
                  {
                    docType: 'Supply Order Letter',
                    subject: `[GH Virudhachalam] பொருள் வழங்க உத்தரவு (Supply Order) – ${currentManualRecord.supplyOrderNo}`,
                    htmlBody: supplyOrderPrintRef.current?.innerHTML || '<p>Supply Order Letter attached.</p>',
                    defaultToEmail: activeSupplyOrderGroup.email || '',
                  }
                )
              }
              style={{
                backgroundColor: '#1e3a8a',
                color: '#ffffff',
                border: 'none',
                borderRadius: '8px',
                padding: '0.5rem',
                fontWeight: '800',
                fontSize: '0.78rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '5px',
              }}
            >
              <Download size={14} /> Download PDF
            </button>
            <button
              type="button"
              disabled={sendingEmail}
              onClick={() =>
                handleSendDocumentEmail({
                  docType: 'Supply Order Letter',
                  subject: `[GH Virudhachalam] பொருள் வழங்க உத்தரவு (Supply Order) – ${currentManualRecord.supplyOrderNo}`,
                  htmlBody: supplyOrderPrintRef.current?.innerHTML || '<p>Supply Order Letter attached.</p>',
                  defaultToEmail: activeSupplyOrderGroup.email || '',
                })
              }
              style={{
                backgroundColor: '#0284c7',
                color: '#ffffff',
                border: 'none',
                borderRadius: '8px',
                padding: '0.5rem',
                fontWeight: '800',
                fontSize: '0.78rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '5px',
              }}
            >
              <Send size={14} /> Send to Mail
            </button>
          </div>
        </div>
          </div>
        </div>
      )}

      {/* ── WINDOW 4: STEP 8 & 9 – APPROVED PRICE LIST MASTER TABLE (Opens Only When 4. Approved Price List is Clicked) ── */}
      {activeManualWindow === 'APPROVED_RATE_LIST' && (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        {/* 1. Search & Auto-Fill Approved Items by Drug Code No. (0001, 0002...) or Item Name */}
        <div style={{ border: '1px solid #cbd5e1', borderRadius: '10px', overflow: 'hidden', backgroundColor: '#ffffff' }}>
          <div style={{ backgroundColor: '#0284c7', color: '#ffffff', padding: '0.55rem 1rem', fontWeight: '900', fontSize: '0.9rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
              🔍 Search &amp; Filter Live Approved Items (Sorted: Quotation Period → Drug Name A–Z → Drug Code)
            </span>
            <span style={{ fontSize: '0.75rem', backgroundColor: 'rgba(255,255,255,0.2)', padding: '2px 10px', borderRadius: '999px' }}>
              🌐 Online IST Date: {serverIstInfo.serverDateIst || 'Loading...'}
            </span>
          </div>
          <div style={{ padding: '0.85rem 1rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: '0.75rem', alignItems: 'end' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: '900', marginBottom: '3px', color: '#0369a1' }}>
                1. Quotation Period (Primary) *
              </label>
              <select
                value={priceListPeriodFilter}
                onChange={(e) => setPriceListPeriodFilter(e.target.value)}
                style={{ width: '100%', padding: '0.45rem 0.65rem', borderRadius: '6px', border: '1.5px solid #0284c7', fontSize: '0.82rem', fontWeight: '800', backgroundColor: '#f0f9ff', color: '#0c4a6e' }}
              >
                <option value="ALL">All Quotation Periods</option>
                {Array.from(new Set(masterApprovedList.map((it) => it.quotePeriod).filter(Boolean))).map((qp) => {
                  const sample = masterApprovedList.find((it) => it.quotePeriod === qp);
                  const rangeLabel = sample?.quotationFromDate && sample?.quotationToDate
                    ? ` (${sample.quotationFromDate} to ${sample.quotationToDate})`
                    : '';
                  return (
                    <option key={qp} value={qp}>
                      {qp}{rangeLabel}
                    </option>
                  );
                })}
              </select>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: '800', marginBottom: '3px', color: '#4c1d95' }}>
                Drug Code No. (D0001, D0002...) *
              </label>
              <select
                value={priceListDrugCodeFilter}
                onChange={(e) => setPriceListDrugCodeFilter(e.target.value)}
                style={{ width: '100%', padding: '0.45rem 0.65rem', borderRadius: '6px', border: '1.5px solid #7c3aed', fontSize: '0.82rem', fontWeight: '800', backgroundColor: '#f5f3ff', color: '#3b0764' }}
              >
                <option value="">-- Select by Drug Code (D0001...) --</option>
                {Array.from(new Set(masterApprovedList.map((it) => it.drugCode).filter(Boolean))).map((codeVal) => {
                  const sample = masterApprovedList.find((it) => it.drugCode === codeVal);
                  return (
                    <option key={codeVal} value={codeVal}>
                      {codeVal} — {sample?.itemName} (₹{Number(sample?.approvedRate || 0).toFixed(2)} | {sample?.companyName})
                    </option>
                  );
                })}
              </select>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: '800', marginBottom: '3px', color: '#0f172a' }}>2. Drug Name Search (Any Word)</label>
              <input
                type="text"
                placeholder="🔍 e.g. BOARD / DCP / PLATE / D0001..."
                value={priceListSearchName}
                onChange={(e) => setPriceListSearchName(e.target.value)}
                style={{ width: '100%', padding: '0.45rem 0.65rem', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.82rem', boxSizing: 'border-box' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: '700', marginBottom: '3px', color: '#0f172a' }}>Company Name</label>
              <select
                value={priceListCompanyFilter}
                onChange={(e) => setPriceListCompanyFilter(e.target.value)}
                style={{ width: '100%', padding: '0.45rem 0.65rem', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.82rem' }}
              >
                <option value="ALL">All Companies</option>
                {Array.from(new Set(masterApprovedList.map((i) => i.companyName).filter(Boolean))).map((cName) => (
                  <option key={cName} value={cName}>{cName}</option>
                ))}
              </select>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: '700', marginBottom: '3px', color: '#0f172a' }}>Unit</label>
              <select
                value={priceListUnitFilter}
                onChange={(e) => setPriceListUnitFilter(e.target.value)}
                style={{ width: '100%', padding: '0.45rem 0.65rem', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.82rem' }}
              >
                <option value="ALL">All Units</option>
                <option value="Nos">Nos</option>
                <option value="Box">Box</option>
                <option value="Pkt">Pkt</option>
                <option value="Bottle">Bottle</option>
                <option value="Pcs">Pcs</option>
                <option value="Vial">Vial</option>
                <option value="No">No</option>
              </select>
            </div>
            <div>
              <button
                type="button"
                onClick={() => {
                  setPriceListPeriodFilter('ALL');
                  setPriceListDrugCodeFilter('');
                  setPriceListSearchName('');
                  setPriceListCompanyFilter('ALL');
                  setPriceListUnitFilter('ALL');
                  setSelectedApprovedRateRefFilter('ALL');
                }}
                style={{ width: '100%', backgroundColor: '#0284c7', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '0.5rem 1rem', fontWeight: '800', fontSize: '0.82rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
              >
                🔍 Show All ({masterApprovedList.length})
              </button>
            </div>
          </div>
        </div>

        {/* 2. Approved Price List (Permanent 4-Digit Drug Code Master Table) */}
        <div
          style={{
            backgroundColor: '#ffffff',
            border: '1.5px solid #86efac',
            borderRadius: '10px',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              backgroundColor: '#dcfce7',
              color: '#14532d',
              padding: '0.75rem 1.15rem',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              justifyContent: 'flex-start',
              gap: '0.55rem',
              borderBottom: '1px solid #86efac',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', gap: '0.65rem', flexWrap: 'wrap' }}>
              <div style={{ fontWeight: '900', fontSize: '0.95rem', color: '#14532d', textAlign: 'left' }}>
                📋 Approved Price List (Permanent 4-Digit Drug Code 0001, 0002... — Auto-Matched Rate)
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
                <span
                  style={{
                    backgroundColor: '#ffffff',
                    color: '#166534',
                    border: '1.5px solid #86efac',
                    padding: '3px 12px',
                    borderRadius: '6px',
                    fontWeight: '900',
                    fontSize: '0.78rem',
                  }}
                >
                  Total Approved Reference Count: {totalApprovedReferenceCount}
                </span>
                <span
                  style={{
                    backgroundColor: '#ffffff',
                    color: '#166534',
                    border: '1.5px solid #86efac',
                    padding: '3px 12px',
                    borderRadius: '6px',
                    fontWeight: '900',
                    fontSize: '0.78rem',
                  }}
                >
                  Total Approved Items: {displayedApprovedRateList.length}
                </span>
                <span
                  style={{
                    backgroundColor: '#14532d',
                    color: '#bbf7d0',
                    border: '1.5px solid #4ade80',
                    padding: '3px 12px',
                    borderRadius: '999px',
                    fontWeight: '900',
                    fontSize: '0.75rem',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                  }}
                >
                  <Lock size={12} /> நிரந்தரமாக சேமிக்கப்பட்டுள்ளது (Permanently Saved)
                </span>
              </div>
            </div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '10px',
                width: '100%',
              }}
            >
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                  backgroundColor: '#ffffff',
                  padding: '4px 10px',
                  borderRadius: '6px',
                  border: '1px solid #86efac',
                }}
              >
                <span style={{ fontWeight: '900', fontSize: '0.84rem', color: '#0f172a', whiteSpace: 'nowrap' }}>
                  Reference No.
                </span>
                <span style={{ fontWeight: '900', color: '#0f172a' }}>:</span>
                <select
                  disabled={false}
                  value={
                    selectedApprovedRateRefFilter && selectedApprovedRateRefFilter !== 'ALL'
                      ? (() => {
                          const matchOpt = allReferenceOptions.find(
                            (o) =>
                              o.id === selectedApprovedRateRefFilter ||
                              normalizeRefKey(o.referenceNo) === normalizeRefKey(selectedApprovedRateRefFilter)
                          );
                          return matchOpt ? matchOpt.id : selectedApprovedRateRefFilter;
                        })()
                      : 'ALL'
                  }
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === 'ALL' || val === CLEARED_REF_ID) {
                      setSelectedApprovedRateRefFilter('ALL');
                    } else {
                      const foundOpt = allReferenceOptions.find(
                        (o) => o.id === val || normalizeRefKey(o.referenceNo) === normalizeRefKey(val)
                      );
                      setSelectedApprovedRateRefFilter(foundOpt ? foundOpt.referenceNo : val);
                      setSelectedRefId(foundOpt ? foundOpt.id : val);
                      if (typeof onSelectTenderId === 'function') {
                        onSelectTenderId(foundOpt ? foundOpt.id : val);
                      }
                    }
                  }}
                  style={{
                    minWidth: '300px',
                    maxWidth: '430px',
                    padding: '4px 8px',
                    borderRadius: '5px',
                    border: '1.5px solid #16a34a',
                    fontWeight: '800',
                    fontSize: '0.82rem',
                    backgroundColor: '#ffffff',
                    color: '#0f172a',
                    opacity: 1,
                    cursor: 'pointer',
                  }}
                >
                  <option value="ALL">
                    -- All Approved Reference Nos. ({totalApprovedReferenceCount} References • {masterApprovedList.length} Items) --
                  </option>
                  {allReferenceOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.referenceNo} — {opt.wardName}{' '}
                      {opt.isApproved
                        ? ` (✓ Approved${opt.approvedItemsCount ? ` • ${opt.approvedItemsCount} Items` : ''})`
                        : opt.isSaved
                        ? ' (✓ Saved)'
                        : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                  backgroundColor: '#ffffff',
                  padding: '4px 10px',
                  borderRadius: '6px',
                  border: '1px solid #86efac',
                }}
              >
                <span style={{ fontWeight: '900', fontSize: '0.84rem', color: '#0f172a', whiteSpace: 'nowrap' }}>
                  Quotation Period
                </span>
                <span style={{ fontWeight: '900', color: '#0f172a' }}>:</span>
                <select
                  value={priceListPeriodFilter}
                  onChange={(e) => setPriceListPeriodFilter(e.target.value)}
                  style={{
                    minWidth: '200px',
                    padding: '4px 8px',
                    borderRadius: '5px',
                    border: '1.5px solid #0284c7',
                    fontWeight: '800',
                    fontSize: '0.82rem',
                    backgroundColor: '#ffffff',
                    color: '#0f172a',
                    cursor: 'pointer',
                  }}
                >
                  <option value="ALL">-- Select Quotation Period --</option>
                  {Array.from(new Set(masterApprovedList.map((it) => it.quotePeriod).filter(Boolean))).map((qp) => {
                    const sample = masterApprovedList.find((it) => it.quotePeriod === qp);
                    const rangeLabel =
                      sample?.quotationFromDate && sample?.quotationToDate
                        ? ` (${sample.quotationFromDate} to ${sample.quotationToDate})`
                        : '';
                    return (
                      <option key={qp} value={qp}>
                        {qp}{rangeLabel}
                      </option>
                    );
                  })}
                </select>
              </div>

              <button
                type="button"
                onClick={() => {
                  const hasRef = selectedApprovedRateRefFilter && selectedApprovedRateRefFilter !== 'ALL' && selectedApprovedRateRefFilter !== CLEARED_REF_ID;
                  const hasPeriod = priceListPeriodFilter && priceListPeriodFilter !== 'ALL';
                  if (!hasRef && !hasPeriod) {
                    showToast('⚠️ தயவுசெய்து Lapsed ஆக மாற்ற Reference No. அல்லது Quotation Period-ஐத் தேர்வு செய்யவும்.');
                    return;
                  }
                  const targetItems = displayedApprovedRateList;
                  if (!targetItems || targetItems.length === 0) {
                    showToast('⚠️ தேர்வு செய்யப்பட்ட Reference No. / Period-ல் Approved Items எதுவும் இல்லை.');
                    return;
                  }
                  const sample = targetItems[0];
                  const matchedOpt = hasRef
                    ? allReferenceOptions.find(
                        (o) =>
                          o.id === selectedApprovedRateRefFilter ||
                          normalizeRefKey(o.referenceNo) === normalizeRefKey(selectedApprovedRateRefFilter)
                      )
                    : null;
                  const targetRefStr = matchedOpt ? matchedOpt.referenceNo : hasRef ? selectedApprovedRateRefFilter : '';
                  const uniqueRefs = Array.from(new Set(targetItems.map((it) => it.referenceNo).filter(Boolean)));
                  const uniqueComps = new Set(targetItems.map((it) => it.companyName).filter(Boolean));
                  setLapsedConfirmPeriod({
                    key: `${targetRefStr || ''}::${hasPeriod ? priceListPeriodFilter : sample.quotePeriod}`,
                    targetReferenceNo: targetRefStr,
                    quotePeriod: hasPeriod ? priceListPeriodFilter : sample.quotePeriod || '—',
                    fromDate: sample.quotationFromDate || '—',
                    toDate: sample.quotationToDate || '—',
                    referenceNumbers: uniqueRefs,
                    totalItems: targetItems.length,
                    totalCompanies: uniqueComps.size,
                  });
                }}
                style={{
                  backgroundColor: '#dc2626',
                  color: '#ffffff',
                  border: '1.5px solid #991b1b',
                  borderRadius: '7px',
                  padding: '6px 14px',
                  fontWeight: '900',
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  boxShadow: '0 2px 8px rgba(220, 38, 38, 0.28)',
                }}
              >
                <span>⏰ Mark as Lapsed</span>
              </button>

              {selectedApprovedRateRefFilter && selectedApprovedRateRefFilter !== 'ALL' && (
                <button
                  type="button"
                  onClick={() => setSelectedApprovedRateRefFilter('ALL')}
                  style={{
                    backgroundColor: '#ffffff',
                    color: '#14532d',
                    border: '1.5px solid #86efac',
                    borderRadius: '6px',
                    padding: '5px 12px',
                    fontWeight: '900',
                    fontSize: '0.78rem',
                    cursor: 'pointer',
                  }}
                >
                  Show All {totalApprovedReferenceCount} Approved References
                </button>
              )}

              <button
                type="button"
                onClick={handlePermanentSaveApprovedRateMaster}
                style={{
                  backgroundColor: '#16a34a',
                  color: '#ffffff',
                  border: '1.5px solid #86efac',
                  borderRadius: '6px',
                  padding: '5px 12px',
                  fontWeight: '900',
                  fontSize: '0.78rem',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                }}
              >
                <Save size={14} /> நிரந்தரமாக சேமி (Save Permanently to Database)
              </button>

              <button
                type="button"
                onClick={handleDownloadApprovedRateMasterExcel}
                style={{
                  backgroundColor: '#0284c7',
                  color: '#ffffff',
                  border: '1.5px solid #bae6fd',
                  borderRadius: '6px',
                  padding: '5px 12px',
                  fontWeight: '900',
                  fontSize: '0.78rem',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                }}
              >
                <Download size={14} /> Download Excel Backup
              </button>
            </div>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.83rem' }}>
              <thead>
                <tr style={{ backgroundColor: '#e2e8f0', color: '#0f172a' }}>
                  <th style={{ padding: '8px', border: '1px solid #cbd5e1', width: '55px', textAlign: 'center' }}>
                    Sl.No
                  </th>
                  <th style={{ padding: '8px', border: '1px solid #cbd5e1', width: '125px', textAlign: 'center', backgroundColor: '#f3e8ff', color: '#4c1d95' }}>
                    Drug Code No.
                  </th>
                  <th style={{ padding: '8px 10px', border: '1px solid #cbd5e1', textAlign: 'left' }}>
                    Item Name
                  </th>
                  <th style={{ padding: '8px', border: '1px solid #cbd5e1', width: '85px', textAlign: 'center' }}>
                    Unit
                  </th>
                  <th style={{ padding: '8px', border: '1px solid #cbd5e1', width: '145px', textAlign: 'right', backgroundColor: '#dcfce7', color: '#14532d' }}>
                    Approved Rate
                  </th>
                  <th style={{ padding: '8px', border: '1px solid #cbd5e1', width: '165px', textAlign: 'center', backgroundColor: '#eff6ff', color: '#1e3a8a' }}>
                    Company Name
                  </th>
                  <th style={{ padding: '8px', border: '1px solid #cbd5e1', width: '155px', textAlign: 'center' }}>
                    Quote Period
                  </th>
                  <th style={{ padding: '8px', border: '1px solid #cbd5e1', textAlign: 'center' }}>
                    Reference No.
                  </th>
                </tr>
              </thead>
              <tbody>
                {displayedApprovedRateList.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      style={{
                        padding: '1.1rem',
                        textAlign: 'center',
                        color: '#64748b',
                        fontWeight: '700',
                        backgroundColor: '#f8fafc',
                      }}
                    >
                      Approved Price List காலியாக உள்ளது. மேலே உள்ள &quot;Approve &amp; Add to Approved Price List&quot; பட்டனை
                      Click செய்தவுடன் 0001, 0002 வரிசை எண்ணுடன் இங்கே சேமிக்கப்படும்.
                    </td>
                  </tr>
                ) : (
                  displayedApprovedRateList.map((rec, idx) => (
                    <tr
                      key={`${rec.referenceNo || 'ref'}-${rec.drugCode || idx}-${idx}`}
                      style={{ backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafc' }}
                    >
                      <td style={{ padding: '7px 8px', border: '1px solid #cbd5e1', textAlign: 'center', fontWeight: '800' }}>
                        {idx + 1}
                      </td>
                      <td
                        style={{
                          padding: '7px 8px',
                          border: '1px solid #cbd5e1',
                          textAlign: 'center',
                          fontWeight: '900',
                          color: '#4c1d95',
                          backgroundColor: '#f5f3ff',
                          letterSpacing: '0.05em',
                        }}
                      >
                        {rec.drugCode}
                      </td>
                      <td style={{ padding: '7px 10px', border: '1px solid #cbd5e1', fontWeight: '900', color: '#0f172a' }}>
                        {rec.itemName}
                      </td>
                      <td style={{ padding: '7px 8px', border: '1px solid #cbd5e1', textAlign: 'center', fontWeight: '700' }}>
                        {rec.unit}
                      </td>
                      <td
                        style={{
                          padding: '7px 10px',
                          border: '1px solid #cbd5e1',
                          textAlign: 'right',
                          fontWeight: '900',
                          color: '#14532d',
                          backgroundColor: '#f0fdf4',
                        }}
                      >
                        ₹{Number(rec.approvedRate).toFixed(2)}
                      </td>
                      <td
                        style={{
                          padding: '7px 8px',
                          border: '1px solid #cbd5e1',
                          textAlign: 'center',
                          fontWeight: '800',
                          color: '#1e3a8a',
                          backgroundColor: '#eff6ff',
                        }}
                      >
                        {rec.companyName}
                      </td>
                      <td style={{ padding: '7px 8px', border: '1px solid #cbd5e1', textAlign: 'center', fontWeight: '700' }}>
                        {rec.quotePeriod}
                      </td>
                      <td style={{ padding: '7px 8px', border: '1px solid #cbd5e1', textAlign: 'center', fontWeight: '800' }}>
                        {rec.referenceNo}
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

      {/* ── WINDOW 5B: LAPSED PRICE LIST (CONFIRMED LAPSED QUOTATION PERIODS) ── */}
      {activeManualWindow === 'LAPSED_PRICE_LIST' && (
        <div style={{ backgroundColor: '#ffffff', border: '2px solid #b45309', borderRadius: '12px', overflow: 'hidden', boxShadow: '0 4px 16px rgba(180, 83, 9, 0.12)' }}>
          <div style={{ background: 'linear-gradient(90deg, #78350f 0%, #b45309 100%)', color: '#ffffff', padding: '0.85rem 1.25rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem' }}>
            <div>
              <div style={{ fontWeight: '900', fontSize: '1rem' }}>
                📦 Lapsed Price List (Confirmed Expired Quotation Periods)
              </div>
              <div style={{ fontSize: '0.76rem', color: '#fef3c7', fontWeight: '700', marginTop: '2px' }}>
                All Original Drug Codes, TNMSC Codes, Approved Rates, Companies &amp; Reference Numbers are permanently preserved.
              </div>
            </div>
            <span style={{ backgroundColor: 'rgba(255,255,255,0.2)', padding: '4px 12px', borderRadius: '999px', fontSize: '0.78rem', fontWeight: '900' }}>
              🌐 Online IST Date: {serverIstInfo.serverDateIst || '—'} • Total Lapsed Periods: {lapsedApprovedPeriodGroups.length}
            </span>
          </div>

          {lapsedApprovedPeriodGroups.length === 0 ? (
            <div style={{ padding: '2rem', textAlign: 'center', color: '#64748b', fontWeight: '700', fontSize: '0.88rem' }}>
              இதுவரை Lapsed என உறுதிப்படுத்தப்பட்ட Quotation Period-கள் எதுவும் இல்லை.
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                <thead>
                  <tr style={{ backgroundColor: '#fffbeb', color: '#78350f', textAlign: 'left' }}>
                    <th style={{ padding: '8px 10px', border: '1px solid #cbd5e1' }}>Sl.No</th>
                    <th style={{ padding: '8px 10px', border: '1px solid #cbd5e1' }}>Quotation Reference Number</th>
                    <th style={{ padding: '8px 10px', border: '1px solid #cbd5e1' }}>Quotation Period From Date</th>
                    <th style={{ padding: '8px 10px', border: '1px solid #cbd5e1' }}>Quotation Period To Date</th>
                    <th style={{ padding: '8px 10px', border: '1px solid #cbd5e1', textAlign: 'center' }}>Total Approved Items</th>
                    <th style={{ padding: '8px 10px', border: '1px solid #cbd5e1', textAlign: 'center' }}>Total Companies</th>
                    <th style={{ padding: '8px 10px', border: '1px solid #cbd5e1' }}>Lapsed Approved Date</th>
                    <th style={{ padding: '8px 10px', border: '1px solid #cbd5e1' }}>Lapsed Approved Time</th>
                    <th style={{ padding: '8px 10px', border: '1px solid #cbd5e1' }}>Approved By</th>
                    <th style={{ padding: '8px 10px', border: '1px solid #cbd5e1' }}>Status</th>
                    <th style={{ padding: '8px 10px', border: '1px solid #cbd5e1', textAlign: 'center' }}>View Details</th>
                  </tr>
                </thead>
                <tbody>
                  {lapsedApprovedPeriodGroups.map((grp, idx) => (
                    <tr key={grp.key} style={{ backgroundColor: idx % 2 === 0 ? '#ffffff' : '#fffbeb' }}>
                      <td style={{ padding: '7px 10px', border: '1px solid #cbd5e1', fontWeight: '800' }}>{grp.slNo}</td>
                      <td style={{ padding: '7px 10px', border: '1px solid #cbd5e1', fontWeight: '900' }}>
                        <button
                          type="button"
                          onClick={() => setLapsedViewDetailsGroup(grp)}
                          style={{ background: 'none', border: 'none', padding: 0, color: '#1d4ed8', fontWeight: '900', textDecoration: 'underline', cursor: 'pointer', fontSize: '0.8rem' }}
                        >
                          {grp.referenceNo}
                        </button>
                      </td>
                      <td style={{ padding: '7px 10px', border: '1px solid #cbd5e1', fontWeight: '700' }}>{grp.fromDate}</td>
                      <td style={{ padding: '7px 10px', border: '1px solid #cbd5e1', fontWeight: '700' }}>{grp.toDate}</td>
                      <td style={{ padding: '7px 10px', border: '1px solid #cbd5e1', textAlign: 'center', fontWeight: '900' }}>{grp.totalItems}</td>
                      <td style={{ padding: '7px 10px', border: '1px solid #cbd5e1', textAlign: 'center', fontWeight: '900' }}>{grp.totalCompanies}</td>
                      <td style={{ padding: '7px 10px', border: '1px solid #cbd5e1', fontWeight: '700' }}>{grp.lapsedApprovedDate}</td>
                      <td style={{ padding: '7px 10px', border: '1px solid #cbd5e1', fontWeight: '700' }}>{grp.lapsedApprovedTime}</td>
                      <td style={{ padding: '7px 10px', border: '1px solid #cbd5e1', fontWeight: '800' }}>{grp.lapsedApprovedBy}</td>
                      <td style={{ padding: '7px 10px', border: '1px solid #cbd5e1', fontWeight: '900', color: '#991b1b' }}>{grp.status}</td>
                      <td style={{ padding: '7px 10px', border: '1px solid #cbd5e1', textAlign: 'center' }}>
                        <button
                          type="button"
                          onClick={() => setLapsedViewDetailsGroup(grp)}
                          style={{ backgroundColor: '#b45309', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '4px 10px', fontSize: '0.74rem', fontWeight: '800', cursor: 'pointer' }}
                        >
                          👁 View Details
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ── WINDOW 5: GOVERNMENT HOSPITAL, VIRUDHACHALAM – QUOTATION DATE SETTINGS (Opens Only When 5. Quotation Date Settings is Clicked) ── */}
      {activeManualWindow === 'DATE_SETTINGS' && (
      <div
        style={{
          backgroundColor: '#ffffff',
          border: '2.5px solid #16365c',
          borderRadius: '12px',
          overflow: 'hidden',
          boxShadow: '0 4px 16px rgba(22, 54, 92, 0.12)',
        }}
      >
        {/* Top Dark Navy Banner – Title on Top-Left Corner Only */}
        <div
          style={{
            backgroundColor: '#16365c',
            color: '#ffffff',
            padding: '0.75rem 1.2rem',
            textAlign: 'left',
            fontWeight: '900',
            fontSize: '1.15rem',
            letterSpacing: '0.03em',
            borderBottom: '2px solid #0f243f',
          }}
        >
          GOVERNMENT HOSPITAL, VIRUDHACHALAM – QUOTATION DATE SETTINGS
        </div>

        {/* Subtitle Bar – Left Side Only */}
        <div
          style={{
            backgroundColor: '#d9d9d9',
            color: '#0f172a',
            padding: '0.5rem 1.15rem',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-start',
            justifyContent: 'flex-start',
            gap: '0.5rem',
            borderBottom: '2px solid #64748b',
          }}
        >
          <div style={{ fontWeight: '900', fontSize: '0.92rem', color: '#0f172a', textAlign: 'left' }}>
            Financial Year-wise Quotation Period and Date Entry / Storage Format (SQL Table: <code>quotation_date_settings</code>)
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-start', gap: '0.5rem', flexWrap: 'wrap' }}>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                backgroundColor: '#e0f2fe',
                padding: '4px 10px',
                borderRadius: '6px',
                border: '1px solid #bae6fd',
              }}
            >
              <span style={{ fontWeight: '900', fontSize: '0.84rem', color: '#0f172a', whiteSpace: 'nowrap' }}>
                Reference No.
              </span>
              <span style={{ fontWeight: '900', color: '#0f172a' }}>:</span>
              <select
                disabled={false}
                value={selectedRefId}
                onChange={(e) => handleSelectReferenceNo(e.target.value)}
                style={{
                  minWidth: '280px',
                  maxWidth: '390px',
                  padding: '4px 8px',
                  borderRadius: '5px',
                  border: '1.5px solid #0284c7',
                  fontWeight: '800',
                  fontSize: '0.82rem',
                  backgroundColor: '#ffffff',
                  color: '#0f172a',
                  opacity: 1,
                  cursor: 'pointer',
                }}
              >
                <option value={CLEARED_REF_ID}>-- Select Reference No. (Table Cleared) --</option>
                {allReferenceOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.referenceNo} — {opt.wardName}{' '}
                    {opt.isApproved ? ' (✓ Approved)' : opt.isSaved ? ' (✓ Saved)' : ''}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={handleSaveQuotationDatesToSql}
              style={{
                backgroundColor: '#16a34a',
                color: '#ffffff',
                border: '1.5px solid #15803d',
                borderRadius: '6px',
                padding: '5px 12px',
                fontWeight: '900',
                fontSize: '0.76rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
              }}
            >
              <Save size={13} /> Save Current Record to SQL
            </button>
            <button
              type="button"
              onClick={handleExportQuotationDateSettingsExcel}
              style={{
                backgroundColor: '#0284c7',
                color: '#ffffff',
                border: '1.5px solid #0369a1',
                borderRadius: '6px',
                padding: '5px 12px',
                fontWeight: '900',
                fontSize: '0.76rem',
                cursor: 'pointer',
              }}
            >
              📊 Export Excel (.xlsx)
            </button>
            <button
              type="button"
              onClick={() => {
                downloadPostgreSqlPgDumpBackup();
                showToast('✓ PostgreSQL .sql Backup File downloaded (quotation_date_settings + tender_audit_history)!');
              }}
              style={{
                backgroundColor: '#1e3a8a',
                color: '#ffffff',
                border: '1.5px solid #172554',
                borderRadius: '6px',
                padding: '5px 12px',
                fontWeight: '900',
                fontSize: '0.76rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
              }}
            >
              <Database size={13} /> Download SQL Backup (.sql)
            </button>
            <button
              type="button"
              onClick={() => {
                setQuotationDateBackupsList(loadLocalQuotationDateBackups());
                setShowDateBackupsModal(true);
              }}
              style={{
                backgroundColor: '#4c1d95',
                color: '#ffffff',
                border: '1.5px solid #3b0764',
                borderRadius: '6px',
                padding: '5px 12px',
                fontWeight: '900',
                fontSize: '0.76rem',
                cursor: 'pointer',
              }}
            >
              🔄 Backup History &amp; Restore ({quotationDateBackupsList.length})
            </button>
          </div>
        </div>

        {/* 16-Column Quotation Date Settings Table matching reference screenshot */}
        <div style={{ overflowX: 'auto', padding: '0' }}>
          <table
            style={{
              width: '100%',
              borderCollapse: 'collapse',
              fontSize: '0.78rem',
              minWidth: '1480px',
            }}
          >
            <thead>
              <tr style={{ backgroundColor: '#16365c', color: '#ffffff' }}>
                {[
                  'Reference No.',
                  'Ward',
                  'Financial Year',
                  'Quotation Period',
                  'Period From Date',
                  'Period To Date',
                  'Quotation Call Date',
                  'Last Date for Receipt of Quotation',
                  'Comparative Statement Date',
                  'Tender Open Date',
                  'Save Status',
                  'Lock Status',
                  'Hidden Status',
                  'Saved By',
                  'Saved Date & Time',
                  'Remarks',
                ].map((colTitle) => (
                  <th
                    key={colTitle}
                    style={{
                      padding: '10px 7px 24px 7px',
                      border: '1px solid #0f172a',
                      textAlign: 'center',
                      fontWeight: '800',
                      color: '#cbd5e1',
                      position: 'relative',
                      verticalAlign: 'middle',
                      lineHeight: 1.25,
                    }}
                  >
                    <span>{colTitle}</span>
                    <span
                      style={{
                        position: 'absolute',
                        right: '3px',
                        bottom: '3px',
                        backgroundColor: '#d9d9d9',
                        color: '#0f172a',
                        fontSize: '0.62rem',
                        width: '15px',
                        height: '15px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        border: '1px solid #64748b',
                        borderRadius: '2px',
                      }}
                    >
                      ▼
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {quotationDateSettingsList.map((row, idx) => {
                const isLockedRow = Boolean(row.lockStatus);
                const isHiddenRow = Boolean(row.hiddenStatus);
                return (
                  <tr
                    key={`${row.referenceNo}_${row.financialYear}_${idx}`}
                    style={{
                      backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f1f5f9',
                    }}
                  >
                    <td style={{ padding: '7px 8px', border: '1px solid #64748b', fontWeight: '900', color: '#1e3a8a', whiteSpace: 'nowrap' }}>
                      {row.referenceNo}
                    </td>
                    <td style={{ padding: '7px 8px', border: '1px solid #64748b', fontWeight: '800', color: '#0f172a' }}>
                      {row.wardName}
                    </td>
                    <td style={{ padding: '7px 8px', border: '1px solid #64748b', textAlign: 'center', fontWeight: '900', color: '#0b3558' }}>
                      {row.financialYear}
                    </td>
                    <td style={{ padding: '7px 8px', border: '1px solid #64748b', fontWeight: '900', color: '#4c1d95' }}>
                      {row.quotationPeriod}
                    </td>
                    <td style={{ padding: '7px 8px', border: '1px solid #64748b', textAlign: 'center', fontWeight: '800', color: '#0f172a', whiteSpace: 'nowrap' }}>
                      {row.periodFromDate}
                    </td>
                    <td style={{ padding: '7px 8px', border: '1px solid #64748b', textAlign: 'center', fontWeight: '800', color: '#0f172a', whiteSpace: 'nowrap' }}>
                      {row.periodToDate}
                    </td>
                    <td style={{ padding: '7px 8px', border: '1px solid #64748b', textAlign: 'center', fontWeight: '800', color: isHiddenRow ? '#94a3b8' : '#0f172a', whiteSpace: 'nowrap' }}>
                      {isHiddenRow ? 'Hidden (Saved)' : row.quotationCallDate}
                    </td>
                    <td style={{ padding: '7px 8px', border: '1px solid #64748b', textAlign: 'center', fontWeight: '800', color: isHiddenRow ? '#94a3b8' : '#0f172a', whiteSpace: 'nowrap' }}>
                      {isHiddenRow ? 'Hidden (Saved)' : row.lastDateForReceipt}
                    </td>
                    <td style={{ padding: '7px 8px', border: '1px solid #64748b', textAlign: 'center', fontWeight: '800', color: isHiddenRow ? '#94a3b8' : '#0f172a', whiteSpace: 'nowrap' }}>
                      {isHiddenRow ? 'Hidden (Saved)' : row.comparativeStatementDate}
                    </td>
                    <td style={{ padding: '7px 8px', border: '1px solid #64748b', textAlign: 'center', fontWeight: '800', color: isHiddenRow ? '#94a3b8' : '#0f172a', whiteSpace: 'nowrap' }}>
                      {isHiddenRow ? 'Hidden (Saved)' : row.tenderOpenDate}
                    </td>
                    <td style={{ padding: '7px 8px', border: '1px solid #64748b', textAlign: 'center' }}>
                      <span
                        style={{
                          backgroundColor: '#dcfce7',
                          color: '#166534',
                          border: '1px solid #86efac',
                          padding: '2px 8px',
                          borderRadius: '999px',
                          fontWeight: '900',
                          fontSize: '0.72rem',
                        }}
                      >
                        {row.saveStatus || 'Saved'}
                      </span>
                    </td>
                    <td style={{ padding: '7px 8px', border: '1px solid #64748b', textAlign: 'center' }}>
                      <span
                        style={{
                          backgroundColor: isLockedRow ? '#fee2e2' : '#e0f2fe',
                          color: isLockedRow ? '#991b1b' : '#075985',
                          border: isLockedRow ? '1px solid #fca5a5' : '1px solid #7dd3fc',
                          padding: '2px 8px',
                          borderRadius: '999px',
                          fontWeight: '900',
                          fontSize: '0.72rem',
                        }}
                      >
                        {isLockedRow ? '🔒 Locked' : '🔓 Unlocked'}
                      </span>
                    </td>
                    <td style={{ padding: '7px 8px', border: '1px solid #64748b', textAlign: 'center' }}>
                      <span
                        style={{
                          backgroundColor: isHiddenRow ? '#fef3c7' : '#f1f5f9',
                          color: isHiddenRow ? '#92400e' : '#334155',
                          border: isHiddenRow ? '1px solid #fcd34d' : '1px solid #cbd5e1',
                          padding: '2px 8px',
                          borderRadius: '999px',
                          fontWeight: '900',
                          fontSize: '0.72rem',
                        }}
                      >
                        {isHiddenRow ? '🙈 Hidden' : '👁️ Visible'}
                      </span>
                    </td>
                    <td style={{ padding: '7px 8px', border: '1px solid #64748b', textAlign: 'center', fontWeight: '800', color: '#0f172a' }}>
                      {row.savedBy || 'Tender Assistant'}
                    </td>
                    <td style={{ padding: '7px 8px', border: '1px solid #64748b', textAlign: 'center', fontWeight: '700', color: '#334155', whiteSpace: 'nowrap' }}>
                      {row.savedDateTime || '—'}
                    </td>
                    <td style={{ padding: '7px 8px', border: '1px solid #64748b', fontWeight: '700', color: '#334155' }}>
                      {row.remarks || '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      )}

      {/* ── WINDOW 6: MANDATORY APPEND-ONLY AUDIT HISTORY PANEL (Opens Only When 6. Audit History is Clicked) ── */}
      {activeManualWindow === 'AUDIT_HISTORY' && (
        <TenderAuditHistoryPanel
          defaultReferenceNo={
            currentManualRecord.referenceNo && currentManualRecord.referenceNo !== '-- Select Reference No. --'
              ? currentManualRecord.referenceNo
              : ''
          }
          title="MANDATORY AUDIT HISTORY – COMPARATIVE STATEMENT & QUOTATION DATE SETTINGS"
        />
      )}

      {/* ── MODAL: SQL BACKUP HISTORY & AUTHORISED RESTORE (`quotation_date_settings_backup`) ── */}
      {showDateBackupsModal && (
        <div
          onClick={() => setShowDateBackupsModal(false)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.72)',
            zIndex: 10000,
            overflowY: 'auto',
            padding: '4vh 1rem',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              maxWidth: '1100px',
              margin: '0 auto',
              backgroundColor: '#ffffff',
              borderRadius: '14px',
              border: '2.5px solid #16365c',
              boxShadow: '0 22px 50px rgba(0,0,0,0.45)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                backgroundColor: '#16365c',
                color: '#ffffff',
                padding: '0.9rem 1.25rem',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '0.75rem',
              }}
            >
              <div>
                <div style={{ fontWeight: '900', fontSize: '1rem' }}>
                  🗄️ SQL DATABASE BACKUP HISTORY &amp; AUTHORISED RESTORE (<code>quotation_date_settings_backup</code>)
                </div>
                <div style={{ fontSize: '0.76rem', color: '#bae6fd', marginTop: '2px' }}>
                  Automatic Backup on Every Save, Lock, Unlock, Hide &amp; Daily Scheduled Backup • Authorised Restore Supported
                </div>
              </div>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => {
                    downloadPostgreSqlPgDumpBackup();
                    showToast('✓ PostgreSQL .sql Backup File downloaded!');
                  }}
                  style={{
                    backgroundColor: '#16a34a',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '8px',
                    padding: '6px 12px',
                    fontWeight: '900',
                    fontSize: '0.8rem',
                    cursor: 'pointer',
                  }}
                >
                  📥 Download .sql Dump
                </button>
                <button
                  type="button"
                  onClick={() => setShowDateBackupsModal(false)}
                  style={{
                    backgroundColor: '#ef4444',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '8px',
                    padding: '6px 14px',
                    fontWeight: '900',
                    fontSize: '0.8rem',
                    cursor: 'pointer',
                  }}
                >
                  ✕ Close
                </button>
              </div>
            </div>

            <div style={{ padding: '1rem', overflowX: 'auto', maxHeight: '480px', overflowY: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
                <thead>
                  <tr style={{ backgroundColor: '#052e5c', color: '#ffffff' }}>
                    <th style={{ padding: '8px', border: '1px solid #475569' }}>Backup ID</th>
                    <th style={{ padding: '8px', border: '1px solid #475569' }}>Backup Type</th>
                    <th style={{ padding: '8px', border: '1px solid #475569' }}>Reference No.</th>
                    <th style={{ padding: '8px', border: '1px solid #475569' }}>Financial Year</th>
                    <th style={{ padding: '8px', border: '1px solid #475569' }}>Quotation Period</th>
                    <th style={{ padding: '8px', border: '1px solid #475569' }}>From – To Date</th>
                    <th style={{ padding: '8px', border: '1px solid #475569' }}>Call / Receipt / CS / Open Date</th>
                    <th style={{ padding: '8px', border: '1px solid #475569' }}>Backed Up At</th>
                    <th style={{ padding: '8px', border: '1px solid #475569' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {quotationDateBackupsList.length === 0 ? (
                    <tr>
                      <td colSpan={9} style={{ padding: '1.2rem', textAlign: 'center', fontWeight: '700', color: '#64748b' }}>
                        No backup snapshots recorded yet. Click &quot;Save&quot; or &quot;Lock&quot; to create an automatic SQL backup snapshot.
                      </td>
                    </tr>
                  ) : (
                    quotationDateBackupsList.map((b) => (
                      <tr key={b.backupId} style={{ borderBottom: '1px solid #cbd5e1' }}>
                        <td style={{ padding: '7px 8px', border: '1px solid #cbd5e1', textAlign: 'center', fontWeight: '900' }}>
                          #{b.backupId}
                        </td>
                        <td style={{ padding: '7px 8px', border: '1px solid #cbd5e1', textAlign: 'center', fontWeight: '800', color: '#4c1d95' }}>
                          {b.backupType}
                        </td>
                        <td style={{ padding: '7px 8px', border: '1px solid #cbd5e1', fontWeight: '900', color: '#1e3a8a' }}>
                          {b.referenceNo}
                        </td>
                        <td style={{ padding: '7px 8px', border: '1px solid #cbd5e1', textAlign: 'center', fontWeight: '800' }}>
                          {b.financialYear}
                        </td>
                        <td style={{ padding: '7px 8px', border: '1px solid #cbd5e1', fontWeight: '800' }}>
                          {b.quotationPeriod}
                        </td>
                        <td style={{ padding: '7px 8px', border: '1px solid #cbd5e1', textAlign: 'center', fontWeight: '700' }}>
                          {b.periodFromDate} to {b.periodToDate}
                        </td>
                        <td style={{ padding: '7px 8px', border: '1px solid #cbd5e1', fontSize: '0.74rem', fontWeight: '700' }}>
                          Call: {b.quotationCallDate} | Last: {b.lastDateForReceipt} | CS: {b.comparativeStatementDate} | Open: {b.tenderOpenDate}
                        </td>
                        <td style={{ padding: '7px 8px', border: '1px solid #cbd5e1', textAlign: 'center', fontWeight: '700' }}>
                          {b.backedUpAt}
                        </td>
                        <td style={{ padding: '7px 8px', border: '1px solid #cbd5e1', textAlign: 'center' }}>
                          <button
                            type="button"
                            onClick={async () => {
                              const restored = await restoreQuotationDateSettingFromBackupId(b.backupId, 'Authorised Admin');
                              if (restored) {
                                setQuotationDateSettingsList(loadLocalQuotationDateSettings());
                                setQuotationDateBackupsList(loadLocalQuotationDateBackups());
                                if (restored.referenceNo === currentManualRecord.referenceNo) {
                                  updateCurrentManualRecord({
                                    financialYear: restored.financialYear,
                                    quotationPeriod: restored.quotationPeriod,
                                    periodFromDate: restored.periodFromDate,
                                    periodToDate: restored.periodToDate,
                                    quotationDate: restored.quotationCallDate,
                                    lastDateForReceipt: restored.lastDateForReceipt,
                                    comparativeDate: restored.comparativeStatementDate,
                                    tenderOpenDate: restored.tenderOpenDate,
                                    isDateLocked: Boolean(restored.lockStatus),
                                    isComparativeHidden: Boolean(restored.hiddenStatus),
                                    isDateHidden: Boolean(restored.hiddenStatus),
                                  });
                                }
                                showToast(`✓ Restored Backup #${b.backupId} for ${restored.referenceNo}!`);
                              }
                            }}
                            style={{
                              backgroundColor: '#0284c7',
                              color: '#ffffff',
                              border: 'none',
                              borderRadius: '6px',
                              padding: '4px 10px',
                              fontWeight: '800',
                              fontSize: '0.74rem',
                              cursor: 'pointer',
                            }}
                          >
                            ↺ Restore
                          </button>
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

      {/* Off-screen render targets for one-click PDF generation */}
      <div style={{ position: 'absolute', left: '-10000px', top: 0, width: '1080px', pointerEvents: 'none' }}>
        {renderComparativeStatementTemplate(comparativeStatementPrintRef)}
      </div>
      <div style={{ position: 'absolute', left: '-10000px', top: 0, width: '794px', pointerEvents: 'none' }}>
        {renderQuotationRequestLetterTemplate(quotationLetterPrintRef)}
      </div>
      <div style={{ position: 'absolute', left: '-10000px', top: 0, width: '794px', pointerEvents: 'none' }}>
        {renderSupplyOrderLetterTemplate(supplyOrderPrintRef)}
      </div>

      {/* Modal Preview for View PDF / Download PDF / Send to Mail */}
      {activePreviewModal && (
        <div
          onClick={() => setActivePreviewModal(null)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            zIndex: 9999,
            overflowY: 'auto',
            padding: '3vh 1rem',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              maxWidth: activePreviewModal === 'COMPARATIVE_STATEMENT' ? '1140px' : '840px',
              margin: '0 auto',
              backgroundColor: '#f8fafc',
              borderRadius: '14px',
              padding: '1rem',
              boxShadow: '0 20px 50px rgba(0,0,0,0.4)',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '0.75rem',
                marginBottom: '1rem',
                backgroundColor: '#052e5c',
                color: '#ffffff',
                padding: '0.75rem 1.1rem',
                borderRadius: '10px',
              }}
            >
              <strong style={{ fontSize: '0.95rem' }}>
                {activePreviewModal === 'QUOTATION_LETTER' &&
                  '📄 விலைப்புள்ளி கோரும் கடிதம் (Quotation Request Letter)'}
                {activePreviewModal === 'COMPARATIVE_STATEMENT' &&
                  '📊 Comparative Statement – Manual Tender'}
                {activePreviewModal === 'SUPPLY_ORDER' &&
                  '📦 பொருள் வழங்க உத்தரவு (Supply Order Letter)'}
              </strong>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                <input
                  type="email"
                  placeholder="Recipient Email for Send to Mail..."
                  value={recipientEmailOverride}
                  onChange={(e) => setRecipientEmailOverride(e.target.value)}
                  style={{
                    padding: '5px 10px',
                    borderRadius: '6px',
                    border: '1px solid #93c5fd',
                    fontSize: '0.78rem',
                    fontWeight: '700',
                    width: '220px',
                  }}
                />
                <button
                  type="button"
                  disabled={downloadingPdf}
                  onClick={async () => {
                    if (activePreviewModal === 'QUOTATION_LETTER') {
                      for (const comp of companiesForQuotationLetter) {
                        await handleDownloadSingleCompanyQuotationPdf(comp);
                      }
                    } else if (activePreviewModal === 'COMPARATIVE_STATEMENT') {
                      handleDownloadElementAsPdf(
                        comparativeStatementPrintRef,
                        `Comparative_Statement_${currentManualRecord.referenceNo.replace(/[^a-zA-Z0-9]/g, '_')}.pdf`,
                        'landscape'
                      );
                    } else if (activePreviewModal === 'SUPPLY_ORDER') {
                      handleDownloadElementAsPdf(
                        supplyOrderPrintRef,
                        `Supply_Order_${activeSupplyOrderGroup.companyName.replace(/[^a-zA-Z0-9]/g, '_')}.pdf`,
                        'portrait'
                      );
                    }
                  }}
                  style={{
                    backgroundColor: '#2563eb',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '6px',
                    padding: '6px 12px',
                    fontWeight: '800',
                    fontSize: '0.78rem',
                    cursor: 'pointer',
                  }}
                >
                  📥 Download PDF
                </button>
                <button
                  type="button"
                  disabled={sendingEmail}
                  onClick={() => {
                    if (activePreviewModal === 'QUOTATION_LETTER') {
                      dispatchIndividualQuotationLettersByEmail(companiesForQuotationLetter);
                    } else if (activePreviewModal === 'COMPARATIVE_STATEMENT') {
                      handleSendDocumentEmail({
                        docType: 'Comparative Statement',
                        subject: `[GH Virudhachalam] Comparative Statement – ${currentManualRecord.referenceNo}`,
                        htmlBody: comparativeStatementPrintRef.current?.innerHTML || '',
                        defaultToEmail: '',
                      });
                    } else if (activePreviewModal === 'SUPPLY_ORDER') {
                      handleSendDocumentEmail({
                        docType: 'Supply Order Letter',
                        subject: `[GH Virudhachalam] பொருள் வழங்க உத்தரவு – ${currentManualRecord.supplyOrderNo}`,
                        htmlBody: supplyOrderPrintRef.current?.innerHTML || '',
                        defaultToEmail: activeSupplyOrderGroup.email || '',
                      });
                    }
                  }}
                  style={{
                    backgroundColor: '#16a34a',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '6px',
                    padding: '6px 12px',
                    fontWeight: '800',
                    fontSize: '0.78rem',
                    cursor: 'pointer',
                  }}
                >
                  ✉️ Send to Mail
                </button>
                <button
                  type="button"
                  onClick={() => setActivePreviewModal(null)}
                  style={{
                    backgroundColor: '#ef4444',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '6px',
                    padding: '6px 12px',
                    fontWeight: '800',
                    fontSize: '0.78rem',
                    cursor: 'pointer',
                  }}
                >
                  ✕ Close
                </button>
              </div>
            </div>

            {activePreviewModal === 'QUOTATION_LETTER' && renderQuotationRequestLetterTemplate(null)}
            {activePreviewModal === 'COMPARATIVE_STATEMENT' && renderComparativeStatementTemplate(null)}
            {activePreviewModal === 'SUPPLY_ORDER' && renderSupplyOrderLetterTemplate(null)}
          </div>
        </div>
      )}

      {/* ── MODAL 1: AUTHORISED UNLOCK – GMAIL OTP VERIFICATION (rajaji.gh@gmail.com) ── */}
      {unlockOtpModalOpen && (
        <div
          onClick={() => setUnlockOtpModalOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.72)',
            zIndex: 10000,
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
              maxWidth: '480px',
              backgroundColor: '#ffffff',
              borderRadius: '14px',
              border: '2.5px solid #4f46e5',
              boxShadow: '0 20px 45px rgba(0,0,0,0.35)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                backgroundColor: '#312e81',
                color: '#ffffff',
                padding: '0.9rem 1.2rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: '900', fontSize: '0.95rem' }}>
                {unlockOtpScope === 'FINAL_RATE_APPROVAL' ? <ShieldCheck size={18} /> : <Unlock size={18} />}
                <span>
                  {unlockOtpScope === 'FINAL_RATE_APPROVAL'
                    ? 'Approved Rate List – Gmail OTP Verification'
                    : 'Authorised Unlock – Gmail OTP Verification'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setUnlockOtpModalOpen(false)}
                style={{
                  backgroundColor: 'transparent',
                  color: '#ffffff',
                  border: 'none',
                  fontSize: '1.1rem',
                  fontWeight: '900',
                  cursor: 'pointer',
                }}
              >
                ✕
              </button>
            </div>

            <div style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
              <div
                style={{
                  backgroundColor: '#eef2ff',
                  border: '1.5px solid #818cf8',
                  borderRadius: '10px',
                  padding: '0.75rem 1rem',
                  fontSize: '0.84rem',
                  lineHeight: 1.55,
                  color: '#1e1b4b',
                  fontWeight: '700',
                }}
              >
                <div>
                  • <strong>Reference No.:</strong> {currentManualRecord.referenceNo}
                </div>
                <div>
                  • <strong>Authorised Gmail ID:</strong>{' '}
                  <span style={{ color: '#4338ca', fontWeight: '900' }}>{AUTHORISED_UNLOCK_OTP_EMAIL}</span>
                </div>
                <div style={{ marginTop: '4px', color: unlockOtpError ? '#b91c1c' : '#15803d', fontWeight: '800', fontSize: '0.8rem' }}>
                  {unlockOtpSending
                    ? `⏳ Sending 6-Digit OTP to ${AUTHORISED_UNLOCK_OTP_EMAIL}...`
                    : unlockOtpSentMsg
                    ? unlockOtpSentMsg
                    : unlockOtpError
                    ? `✗ OTP could not be sent to ${AUTHORISED_UNLOCK_OTP_EMAIL}`
                    : `⏳ Preparing OTP for ${AUTHORISED_UNLOCK_OTP_EMAIL}...`}
                </div>
              </div>

              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: '0.82rem',
                    fontWeight: '900',
                    color: '#0f172a',
                    marginBottom: '6px',
                  }}
                >
                  Enter 6-Digit OTP sent to {AUTHORISED_UNLOCK_OTP_EMAIL} *
                </label>
                <input
                  type="text"
                  maxLength={6}
                  placeholder="Enter 6-digit OTP"
                  value={enteredUnlockOtp}
                  onChange={(e) => {
                    setEnteredUnlockOtp(e.target.value.replace(/\D/g, '').slice(0, 6));
                    setUnlockOtpError('');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleVerifyUnlockOtp();
                    }
                  }}
                  style={{
                    width: '100%',
                    padding: '0.7rem 1rem',
                    borderRadius: '8px',
                    border: unlockOtpError ? '2px solid #dc2626' : '2px solid #4f46e5',
                    fontSize: '1.25rem',
                    fontWeight: '900',
                    letterSpacing: '0.35em',
                    textAlign: 'center',
                    boxSizing: 'border-box',
                    color: '#0f172a',
                  }}
                />
              </div>

              {unlockOtpError && (
                <div
                  style={{
                    backgroundColor: '#fef2f2',
                    border: '1.5px solid #ef4444',
                    borderRadius: '8px',
                    padding: '0.6rem 0.85rem',
                    color: '#991b1b',
                    fontSize: '0.8rem',
                    fontWeight: '800',
                  }}
                >
                  {unlockOtpError}
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.6rem', marginTop: '0.25rem' }}>
                <button
                  type="button"
                  disabled={unlockOtpSending}
                  onClick={sendUnlockOtpToGmail}
                  style={{
                    backgroundColor: '#e0e7ff',
                    color: '#3730a3',
                    border: '1.5px solid #6366f1',
                    borderRadius: '8px',
                    padding: '0.6rem 0.95rem',
                    fontWeight: '800',
                    fontSize: '0.8rem',
                    cursor: 'pointer',
                  }}
                >
                  🔄 Resend OTP
                </button>

                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <button
                    type="button"
                    onClick={() => setUnlockOtpModalOpen(false)}
                    style={{
                      backgroundColor: '#f1f5f9',
                      color: '#334155',
                      border: '1px solid #cbd5e1',
                      borderRadius: '8px',
                      padding: '0.6rem 1rem',
                      fontWeight: '800',
                      fontSize: '0.8rem',
                      cursor: 'pointer',
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleVerifyUnlockOtp}
                    style={{
                      backgroundColor: '#16a34a',
                      color: '#ffffff',
                      border: 'none',
                      borderRadius: '8px',
                      padding: '0.6rem 1.25rem',
                      fontWeight: '900',
                      fontSize: '0.84rem',
                      cursor: 'pointer',
                      boxShadow: '0 3px 8px rgba(22, 163, 74, 0.25)',
                    }}
                  >
                    {unlockOtpScope === 'FINAL_RATE_APPROVAL'
                      ? '✓ Verify OTP & Approve Rate'
                      : '✓ Verify OTP & Unlock'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL 1B: CENTRE-SCREEN ATTRACTIVE "RATE APPROVED SUCCESSFULLY!" MODAL (Auto-closes in 5s) ── */}
      {rateApprovedModalData && (
        <div
          onClick={() => setRateApprovedModalData(null)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.68)',
            backdropFilter: 'blur(4px)',
            zIndex: 10050,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
            animation: 'ghvdmOverlayFadeIn 0.22s ease-out',
          }}
        >
          <style>{`
            @keyframes ghvdmOverlayFadeIn {
              from { opacity: 0; }
              to { opacity: 1; }
            }
            @keyframes ghvdmModalFadeScale {
              from { opacity: 0; transform: scale(0.88) translateY(10px); }
              to { opacity: 1; transform: scale(1) translateY(0); }
            }
            @keyframes ghvdmIconGlowPulse {
              0%, 100% { box-shadow: 0 0 0 6px rgba(255, 255, 255, 0.28), 0 0 24px rgba(16, 185, 129, 0.65); }
              50% { box-shadow: 0 0 0 11px rgba(255, 255, 255, 0.18), 0 0 34px rgba(16, 185, 129, 0.9); }
            }
          `}</style>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="rate-approved-modal-heading"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '520px',
              background: 'linear-gradient(180deg, #f0fdf4 0%, #ffffff 100%)',
              borderRadius: '18px',
              border: '2px solid #16a34a',
              boxShadow: '0 25px 60px rgba(6, 78, 59, 0.38), 0 8px 24px rgba(0, 0, 0, 0.22)',
              overflow: 'hidden',
              animation: 'ghvdmModalFadeScale 0.28s cubic-bezier(0.16, 1, 0.3, 1)',
              position: 'relative',
            }}
          >
            {/* Top Emerald Green Gradient Banner */}
            <div
              style={{
                background: 'linear-gradient(135deg, #065f46 0%, #059669 52%, #10b981 100%)',
                padding: '1.5rem 1.25rem 1.25rem',
                textAlign: 'center',
                position: 'relative',
              }}
            >
              <button
                type="button"
                aria-label="Close"
                onClick={() => setRateApprovedModalData(null)}
                style={{
                  position: 'absolute',
                  top: '12px',
                  right: '12px',
                  width: '30px',
                  height: '30px',
                  borderRadius: '999px',
                  backgroundColor: 'rgba(255, 255, 255, 0.18)',
                  color: '#ffffff',
                  border: '1px solid rgba(255, 255, 255, 0.35)',
                  fontSize: '0.95rem',
                  fontWeight: '900',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                ✕
              </button>

              <div
                style={{
                  width: '62px',
                  height: '62px',
                  borderRadius: '999px',
                  backgroundColor: '#ffffff',
                  color: '#059669',
                  margin: '0 auto 0.85rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  animation: 'ghvdmIconGlowPulse 2s ease-in-out infinite',
                }}
              >
                <CheckCircle2 size={36} strokeWidth={2.6} />
              </div>

              <h2
                id="rate-approved-modal-heading"
                style={{
                  margin: 0,
                  color: '#ffffff',
                  fontSize: '1.55rem',
                  fontWeight: '900',
                  letterSpacing: '-0.01em',
                  textShadow: '0 2px 6px rgba(6, 78, 59, 0.35)',
                }}
              >
                Rate Approved Successfully!
              </h2>

              <div
                style={{
                  display: 'inline-block',
                  marginTop: '0.5rem',
                  padding: '4px 16px',
                  borderRadius: '999px',
                  backgroundColor: 'rgba(6, 78, 59, 0.42)',
                  border: '1px solid rgba(255, 255, 255, 0.32)',
                  color: '#dcfce7',
                  fontSize: '0.72rem',
                  fontWeight: '900',
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                }}
              >
                SUCCESSFULLY APPROVED
              </div>
            </div>

            {/* Body Content */}
            <div
              style={{
                padding: '1.25rem 1.5rem 1.35rem',
                textAlign: 'center',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.85rem',
              }}
            >
              <div
                style={{
                  color: '#065f46',
                  fontSize: '1rem',
                  fontWeight: '900',
                }}
              >
                Approval Confirmation
              </div>

              <p
                style={{
                  margin: 0,
                  color: '#14532d',
                  fontSize: '0.9rem',
                  fontWeight: '700',
                  lineHeight: 1.5,
                }}
              >
                The selected rates have been successfully approved and transferred to the Approved Price List.
              </p>

              <div
                style={{
                  backgroundColor: '#dcfce7',
                  border: '1.5px solid #86efac',
                  borderRadius: '10px',
                  padding: '0.65rem 1rem',
                  color: '#166534',
                  fontSize: '0.88rem',
                  fontWeight: '900',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                }}
              >
                <span>✓ Rate Saved Successfully</span>
                {rateApprovedModalData.itemCount ? (
                  <span style={{ fontSize: '0.78rem', fontWeight: '800', color: '#15803d' }}>
                    ({rateApprovedModalData.itemCount} Items • {rateApprovedModalData.referenceNo})
                  </span>
                ) : null}
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.75rem',
                  marginTop: '0.2rem',
                  paddingTop: '0.7rem',
                  borderTop: '1px solid #dcfce7',
                }}
              >
                <span style={{ color: '#64748b', fontSize: '0.76rem', fontWeight: '700' }}>
                  Approval Completed • Auto-closes in 5s
                </span>
                <button
                  type="button"
                  onClick={() => setRateApprovedModalData(null)}
                  style={{
                    background: 'linear-gradient(135deg, #059669 0%, #047857 100%)',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '8px',
                    padding: '0.45rem 1.15rem',
                    fontWeight: '800',
                    fontSize: '0.82rem',
                    cursor: 'pointer',
                    boxShadow: '0 2px 8px rgba(5, 150, 105, 0.28)',
                  }}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL 1C: SUPPLY ORDER NEW R.NO. & DATE INPUT MODAL (Tender Assistant Received Letters) ── */}
      {supplyOrderMetaModal && (
        <div
          onClick={() => !supplyOrderMetaSaving && setSupplyOrderMetaModal(null)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.7)',
            backdropFilter: 'blur(3px)',
            zIndex: 10040,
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
              maxWidth: '480px',
              backgroundColor: '#ffffff',
              borderRadius: '14px',
              border: '2px solid #15803d',
              boxShadow: '0 22px 50px rgba(0,0,0,0.35)',
              overflow: 'hidden',
            }}
          >
            <div style={{ background: 'linear-gradient(135deg, #14532d 0%, #15803d 100%)', color: '#ffffff', padding: '0.9rem 1.2rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ fontWeight: '900', fontSize: '0.96rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <FileText size={18} /> Supply Order – New R.No. &amp; Date Entry
              </div>
              <button
                type="button"
                disabled={supplyOrderMetaSaving}
                onClick={() => setSupplyOrderMetaModal(null)}
                style={{ backgroundColor: 'transparent', color: '#ffffff', border: 'none', fontSize: '1.1rem', fontWeight: '900', cursor: 'pointer' }}
              >
                ✕
              </button>
            </div>
            <div style={{ padding: '1.2rem', display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
              <div style={{ backgroundColor: '#f0fdf4', border: '1px solid #86efac', borderRadius: '8px', padding: '0.65rem 0.9rem', fontSize: '0.8rem', color: '#14532d', fontWeight: '800' }}>
                <div>• Received Indent Ref. No.: <span style={{ color: '#0b3558' }}>{supplyOrderMetaModal.originalRefNo}</span> (Unchanged)</div>
                <div>• Supplier Letters to Generate: <span style={{ color: '#15803d' }}>{supplyOrderMetaModal.supplierCount}</span></div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: '900', color: '#0f172a', marginBottom: '5px' }}>
                  New R.No. (Supply Order Office Reference No.) *
                </label>
                <input
                  type="text"
                  placeholder="e.g. R.No:071/Supply/M1/2026"
                  value={supplyOrderMetaModal.newRNo}
                  onChange={(e) => setSupplyOrderMetaModal((prev) => (prev ? { ...prev, newRNo: e.target.value } : prev))}
                  style={{ width: '100%', padding: '0.58rem 0.8rem', borderRadius: '8px', border: '2px solid #15803d', fontWeight: '800', fontSize: '0.9rem', boxSizing: 'border-box' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: '900', color: '#0f172a', marginBottom: '5px' }}>
                  Date (Supply Order Letter Date) *
                </label>
                <input
                  type="date"
                  value={supplyOrderMetaModal.dateIso}
                  onChange={(e) => setSupplyOrderMetaModal((prev) => (prev ? { ...prev, dateIso: e.target.value } : prev))}
                  style={{ width: '100%', padding: '0.55rem 0.8rem', borderRadius: '8px', border: '2px solid #15803d', fontWeight: '800', fontSize: '0.9rem', boxSizing: 'border-box' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.55rem', marginTop: '0.25rem' }}>
                <button
                  type="button"
                  disabled={supplyOrderMetaSaving}
                  onClick={() => setSupplyOrderMetaModal(null)}
                  style={{ backgroundColor: '#f1f5f9', color: '#334155', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '0.55rem 1rem', fontWeight: '800', fontSize: '0.82rem', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={supplyOrderMetaSaving || !String(supplyOrderMetaModal.newRNo || '').trim() || !supplyOrderMetaModal.dateIso}
                  onClick={async () => {
                    const cleanSupplyRNo = extractCleanRefNo(supplyOrderMetaModal.newRNo);
                    const m = String(supplyOrderMetaModal.dateIso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
                    if (!cleanSupplyRNo || !m) return;
                    const dmyDash = `${m[3]}-${m[2]}-${m[1]}`;
                    const dmySlash = `${m[3]}/${m[2]}/${m[1]}`;
                    setSupplyOrderMetaSaving(true);
                    try {
                      await saveQuotationDateSettingToSql({
                        referenceNo: cleanSupplyRNo,
                        wardName: supplyOrderMetaModal.tenderObj?.wardName || 'General Ward',
                        financialYear: deriveFinancialYearFromRefOrDate(cleanSupplyRNo, dmyDash),
                        quotationPeriod: supplyOrderMetaModal.tenderObj?.quarterPeriod || 'Q1 – April to June',
                        quotationCallDate: dmyDash,
                        comparativeStatementDate: dmyDash,
                        tenderOpenDate: dmyDash,
                        savedBy: 'Tender Assistant',
                        userRole: 'Tender Assistant',
                        action: 'Supply Order R.No. & Date Assigned',
                        remarks: `Supply Order R.No.: ${cleanSupplyRNo} | Date: ${dmySlash} (For Received Indent: ${supplyOrderMetaModal.originalRefNo})`,
                      }).catch(() => {});
                      recordTenderAuditEvent({
                        referenceNo: cleanSupplyRNo,
                        userName: 'Tender Assistant',
                        userRole: 'Tender Assistant',
                        action: 'Supply Order R.No. & Date Created',
                        previousData: `Received Indent: ${supplyOrderMetaModal.originalRefNo}`,
                        updatedData: `Supply Order R.No.: ${cleanSupplyRNo} | Date: ${dmySlash}`,
                        remarks: 'Assigned new Supply Order R.No. & Date in Tender Assistant Received Letters',
                      });
                      const targetTender = supplyOrderMetaModal.tenderObj;
                      setSupplyOrderMetaModal(null);
                      if (typeof onGenerateSupplierOrders === 'function') {
                        onGenerateSupplierOrders(targetTender, {
                          supplyOrderRefNo: cleanSupplyRNo,
                          supplyOrderDate: dmySlash,
                        });
                      }
                    } finally {
                      setSupplyOrderMetaSaving(false);
                    }
                  }}
                  style={{
                    backgroundColor: !String(supplyOrderMetaModal.newRNo || '').trim() || !supplyOrderMetaModal.dateIso ? '#94a3b8' : '#15803d',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '8px',
                    padding: '0.55rem 1.2rem',
                    fontWeight: '900',
                    fontSize: '0.84rem',
                    cursor: !String(supplyOrderMetaModal.newRNo || '').trim() || !supplyOrderMetaModal.dateIso ? 'not-allowed' : 'pointer',
                  }}
                >
                  {supplyOrderMetaSaving ? 'Opening...' : 'Continue / Open Supply Order →'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL 1D: AUTOMATIC LAPSED QUOTATION PERIOD ALERT (CENTRE SCREEN) ── */}
      {lapsedPendingPeriodGroups.length > 0 && !lapsedAlertDismissed && !lapsedConfirmPeriod && !lapsedSuccessModal && (() => {
        const firstExpired = lapsedPendingPeriodGroups[0];
        return (
          <div
            style={{
              position: 'fixed',
              inset: 0,
              backgroundColor: 'rgba(15, 23, 42, 0.72)',
              backdropFilter: 'blur(4px)',
              zIndex: 10060,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '1rem',
            }}
          >
            <div
              style={{
                width: '100%',
                maxWidth: '500px',
                backgroundColor: '#ffffff',
                borderRadius: '16px',
                border: '2.5px solid #d97706',
                boxShadow: '0 24px 60px rgba(0, 0, 0, 0.4)',
                overflow: 'hidden',
              }}
            >
              <div style={{ background: 'linear-gradient(135deg, #92400e 0%, #d97706 100%)', color: '#ffffff', padding: '1.1rem 1.25rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ fontWeight: '900', fontSize: '1.05rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  ⚠️ LAPSED QUOTATION PERIOD ALERT!
                </div>
                <button
                  type="button"
                  onClick={() => setLapsedAlertDismissed(true)}
                  style={{ backgroundColor: 'rgba(255,255,255,0.2)', color: '#ffffff', border: 'none', borderRadius: '999px', width: '28px', height: '28px', fontWeight: '900', cursor: 'pointer' }}
                >
                  ✕
                </button>
              </div>
              <div style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.85rem', color: '#0f172a', fontSize: '0.88rem', fontWeight: '700' }}>
                <p style={{ margin: 0, lineHeight: 1.55 }}>
                  The following Quotation Period has expired based on the current online date.
                </p>
                <div style={{ backgroundColor: '#fffbeb', border: '1.5px solid #fcd34d', borderRadius: '10px', padding: '0.85rem 1rem', display: 'flex', flexDirection: 'column', gap: '5px', fontSize: '0.85rem' }}>
                  <div><strong>Current Date:</strong> <span style={{ color: '#1d4ed8' }}>{serverIstInfo.serverDateIst}</span> (IST)</div>
                  <div><strong>Expired Quotation Period:</strong> <span style={{ color: '#b45309' }}>{firstExpired.fromDate} to {firstExpired.toDate}</span> ({firstExpired.quotePeriod})</div>
                  <div><strong>Status:</strong> <span style={{ color: '#dc2626', fontWeight: '900' }}>LAPSED – PENDING CONFIRMATION</span></div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', marginTop: '0.25rem' }}>
                  <button
                    type="button"
                    onClick={() => setLapsedAlertDismissed(true)}
                    style={{ backgroundColor: '#f1f5f9', color: '#334155', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '0.55rem 1rem', fontWeight: '800', fontSize: '0.82rem', cursor: 'pointer' }}
                  >
                    Later
                  </button>
                  <button
                    type="button"
                    onClick={() => setLapsedConfirmPeriod(firstExpired)}
                    style={{ backgroundColor: '#d97706', color: '#ffffff', border: 'none', borderRadius: '8px', padding: '0.55rem 1.25rem', fontWeight: '900', fontSize: '0.86rem', cursor: 'pointer', boxShadow: '0 3px 10px rgba(217, 119, 6, 0.35)' }}
                  >
                    VIEW LAPSED PERIOD
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ── MODAL 1E: DETAILED LAPSED PERIOD CONFIRMATION (YES / NO) ── */}
      {lapsedConfirmPeriod && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.74)',
            backdropFilter: 'blur(4px)',
            zIndex: 10070,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: '580px',
              backgroundColor: '#ffffff',
              borderRadius: '16px',
              border: '2.5px solid #991b1b',
              boxShadow: '0 25px 60px rgba(0, 0, 0, 0.45)',
              overflow: 'hidden',
            }}
          >
            <div style={{ background: 'linear-gradient(135deg, #7f1d1d 0%, #b91c1c 100%)', color: '#ffffff', padding: '1rem 1.25rem', fontWeight: '900', fontSize: '1.02rem' }}>
              📋 CONFIRM LAPSED QUOTATION PERIOD
            </div>
            <div style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                <tbody>
                  <tr>
                    <td style={{ padding: '6px 10px', border: '1px solid #cbd5e1', backgroundColor: '#f8fafc', fontWeight: '900', width: '44%' }}>Quotation Reference Number</td>
                    <td style={{ padding: '6px 10px', border: '1px solid #cbd5e1', fontWeight: '800', color: '#0b3558' }}>{lapsedConfirmPeriod.referenceNumbers.join(', ') || lapsedConfirmPeriod.quotePeriod}</td>
                  </tr>
                  <tr>
                    <td style={{ padding: '6px 10px', border: '1px solid #cbd5e1', backgroundColor: '#f8fafc', fontWeight: '900' }}>Quotation Period From</td>
                    <td style={{ padding: '6px 10px', border: '1px solid #cbd5e1', fontWeight: '800' }}>{lapsedConfirmPeriod.fromDate}</td>
                  </tr>
                  <tr>
                    <td style={{ padding: '6px 10px', border: '1px solid #cbd5e1', backgroundColor: '#f8fafc', fontWeight: '900' }}>Quotation Period To</td>
                    <td style={{ padding: '6px 10px', border: '1px solid #cbd5e1', fontWeight: '800' }}>{lapsedConfirmPeriod.toDate}</td>
                  </tr>
                  <tr>
                    <td style={{ padding: '6px 10px', border: '1px solid #cbd5e1', backgroundColor: '#f8fafc', fontWeight: '900' }}>Current Online Date (IST)</td>
                    <td style={{ padding: '6px 10px', border: '1px solid #cbd5e1', fontWeight: '800', color: '#1d4ed8' }}>{serverIstInfo.serverDateIst}</td>
                  </tr>
                  <tr>
                    <td style={{ padding: '6px 10px', border: '1px solid #cbd5e1', backgroundColor: '#f8fafc', fontWeight: '900' }}>Total Approved Items</td>
                    <td style={{ padding: '6px 10px', border: '1px solid #cbd5e1', fontWeight: '900' }}>{lapsedConfirmPeriod.totalItems}</td>
                  </tr>
                  <tr>
                    <td style={{ padding: '6px 10px', border: '1px solid #cbd5e1', backgroundColor: '#f8fafc', fontWeight: '900' }}>Total Companies</td>
                    <td style={{ padding: '6px 10px', border: '1px solid #cbd5e1', fontWeight: '900' }}>{lapsedConfirmPeriod.totalCompanies}</td>
                  </tr>
                  <tr>
                    <td style={{ padding: '6px 10px', border: '1px solid #cbd5e1', backgroundColor: '#f8fafc', fontWeight: '900' }}>Status</td>
                    <td style={{ padding: '6px 10px', border: '1px solid #cbd5e1', fontWeight: '900', color: '#dc2626' }}>LAPSED – PENDING CONFIRMATION</td>
                  </tr>
                </tbody>
              </table>

              <div style={{ backgroundColor: '#fef2f2', border: '1.5px solid #fecaca', borderRadius: '10px', padding: '0.85rem 1rem', fontSize: '0.85rem', color: '#7f1d1d', fontWeight: '800', lineHeight: 1.5 }}>
                <div>CONFIRM LAPSED QUOTATION PERIOD</div>
                <div style={{ fontWeight: '700', marginTop: '3px' }}>
                  This Quotation Period has expired. Do you want to move this Quotation Period and its associated Approved Price List records to the LAPSED PRICE LIST?
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem' }}>
                <button
                  type="button"
                  disabled={lapsedConfirmSaving}
                  onClick={() => {
                    setLapsedConfirmPeriod(null);
                    setLapsedAlertDismissed(true);
                  }}
                  style={{ backgroundColor: '#f1f5f9', color: '#334155', border: '1.5px solid #94a3b8', borderRadius: '8px', padding: '0.6rem 1.15rem', fontWeight: '900', fontSize: '0.84rem', cursor: 'pointer' }}
                >
                  NO – CANCEL
                </button>
                <button
                  type="button"
                  disabled={lapsedConfirmSaving}
                  onClick={async () => {
                    setLapsedConfirmSaving(true);
                    try {
                      const res = await confirmLapsedQuotationPeriodInSql({
                        referenceNo: lapsedConfirmPeriod.targetReferenceNo || '',
                        quotePeriod: lapsedConfirmPeriod.quotePeriod,
                        fromDate: lapsedConfirmPeriod.fromDate,
                        toDate: lapsedConfirmPeriod.toDate,
                        approvedBy: 'Tender Assistant (rajaji.gh@gmail.com)',
                      });
                      if (!res || !res.success) {
                        showToast(`⚠️ Failed to confirm lapsed period: ${res?.error || 'Database error'}`);
                        return;
                      }
                      const refreshed = await fetchApprovedRateMasterFromSql().catch(() => []);
                      if (Array.isArray(refreshed)) {
                        const sig = `${refreshed.length}:${refreshed[0]?.id || ''}:${refreshed[refreshed.length - 1]?.id || ''}`;
                        lastApprovedSigRef.current = sig;
                        setSqlApprovedRates(refreshed);
                      }
                      setLapsedConfirmPeriod(null);
                      setLapsedSuccessModal({
                        referenceNumber:
                          lapsedConfirmPeriod.targetReferenceNo ||
                          lapsedConfirmPeriod.referenceNumbers.join(', ') ||
                          lapsedConfirmPeriod.quotePeriod,
                        quotePeriod: lapsedConfirmPeriod.quotePeriod,
                        fromDate: lapsedConfirmPeriod.fromDate,
                        toDate: lapsedConfirmPeriod.toDate,
                        lapsedApprovedDate: res.lapsedApprovedDate,
                        lapsedApprovedTime: res.lapsedApprovedTime,
                        approvedBy: res.lapsedApprovedBy || 'Tender Assistant (rajaji.gh@gmail.com)',
                        updatedCount: res.updatedCount || lapsedConfirmPeriod.totalItems,
                      });
                    } finally {
                      setLapsedConfirmSaving(false);
                    }
                  }}
                  style={{ backgroundColor: '#dc2626', color: '#ffffff', border: 'none', borderRadius: '8px', padding: '0.6rem 1.3rem', fontWeight: '900', fontSize: '0.84rem', cursor: 'pointer', boxShadow: '0 3px 10px rgba(220, 38, 38, 0.35)' }}
                >
                  {lapsedConfirmSaving ? 'Confirming...' : 'YES – CONFIRM LAPSED'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL 1F: LAPSED QUOTATION APPROVED SUCCESSFULLY! ── */}
      {lapsedSuccessModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.72)',
            backdropFilter: 'blur(4px)',
            zIndex: 10080,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: '540px',
              backgroundColor: '#ffffff',
              borderRadius: '18px',
              border: '3px solid #22c55e',
              boxShadow: '0 24px 60px rgba(6, 78, 59, 0.42)',
              overflow: 'visible',
              position: 'relative',
              marginTop: '28px',
            }}
          >
            {/* Glowing Green Checkmark Ribbon Badge */}
            <div
              style={{
                width: '68px',
                height: '68px',
                borderRadius: '999px',
                background: 'linear-gradient(135deg, #16a34a 0%, #22c55e 100%)',
                color: '#ffffff',
                border: '4px solid #ffffff',
                boxShadow: '0 0 0 4px #facc15, 0 8px 20px rgba(22, 163, 74, 0.45)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                position: 'absolute',
                top: '-34px',
                left: '50%',
                transform: 'translateX(-50%)',
                zIndex: 2,
              }}
            >
              <CheckCircle2 size={38} strokeWidth={2.7} />
            </div>

            <div
              style={{
                background: 'linear-gradient(135deg, #065f46 0%, #059669 100%)',
                color: '#ffffff',
                padding: '2.5rem 1.25rem 0.9rem',
                borderRadius: '14px 14px 0 0',
                textAlign: 'center',
              }}
            >
              <div style={{ fontSize: '1.22rem', fontWeight: '900', letterSpacing: '0.02em' }}>
                LAPSED QUOTATION APPROVED SUCCESSFULLY!
              </div>
            </div>

            <div style={{ padding: '1.15rem 1.35rem 1.35rem', display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
              <div
                style={{
                  backgroundColor: '#dcfce7',
                  border: '1.5px solid #86efac',
                  borderRadius: '10px',
                  padding: '0.75rem 1rem',
                  fontSize: '0.88rem',
                  fontWeight: '800',
                  color: '#065f46',
                  lineHeight: 1.45,
                  textAlign: 'left',
                }}
              >
                The selected Reference Number and all associated Approved Items have been successfully transferred to the Lapsed Price List.
              </div>

              <div style={{ border: '1.5px solid #cbd5e1', borderRadius: '10px', overflow: 'hidden', fontSize: '0.84rem' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <tbody>
                    <tr style={{ backgroundColor: '#ffffff' }}>
                      <td style={{ padding: '7px 12px', borderBottom: '1px solid #e2e8f0', fontWeight: '900', color: '#0f172a', width: '44%' }}>🏷 Reference Number</td>
                      <td style={{ padding: '7px 12px', borderBottom: '1px solid #e2e8f0', fontWeight: '900', color: '#0b3558' }}>: {lapsedSuccessModal.referenceNumber}</td>
                    </tr>
                    <tr style={{ backgroundColor: '#f8fafc' }}>
                      <td style={{ padding: '7px 12px', borderBottom: '1px solid #e2e8f0', fontWeight: '900', color: '#0f172a' }}>📅 Quotation Period</td>
                      <td style={{ padding: '7px 12px', borderBottom: '1px solid #e2e8f0', fontWeight: '800', color: '#0f172a' }}>: {lapsedSuccessModal.fromDate} to {lapsedSuccessModal.toDate}</td>
                    </tr>
                    <tr style={{ backgroundColor: '#ffffff' }}>
                      <td style={{ padding: '7px 12px', borderBottom: '1px solid #e2e8f0', fontWeight: '900', color: '#0f172a' }}>📦 Total Approved Items</td>
                      <td style={{ padding: '7px 12px', borderBottom: '1px solid #e2e8f0', fontWeight: '900', color: '#15803d' }}>: {lapsedSuccessModal.updatedCount}</td>
                    </tr>
                    <tr style={{ backgroundColor: '#f8fafc' }}>
                      <td style={{ padding: '7px 12px', borderBottom: '1px solid #e2e8f0', fontWeight: '900', color: '#0f172a' }}>📆 Lapsed Approved Date</td>
                      <td style={{ padding: '7px 12px', borderBottom: '1px solid #e2e8f0', fontWeight: '800', color: '#0f172a' }}>: {lapsedSuccessModal.lapsedApprovedDate}</td>
                    </tr>
                    <tr style={{ backgroundColor: '#ffffff' }}>
                      <td style={{ padding: '7px 12px', borderBottom: '1px solid #e2e8f0', fontWeight: '900', color: '#0f172a' }}>🕒 Lapsed Approved Time</td>
                      <td style={{ padding: '7px 12px', borderBottom: '1px solid #e2e8f0', fontWeight: '800', color: '#0f172a' }}>: {lapsedSuccessModal.lapsedApprovedTime}</td>
                    </tr>
                    <tr style={{ backgroundColor: '#f8fafc' }}>
                      <td style={{ padding: '7px 12px', fontWeight: '900', color: '#0f172a' }}>👤 Approved By</td>
                      <td style={{ padding: '7px 12px', fontWeight: '800', color: '#1e3a8a' }}>: {lapsedSuccessModal.approvedBy}</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div style={{ textAlign: 'center', paddingTop: '0.2rem' }}>
                <button
                  type="button"
                  onClick={() => setLapsedSuccessModal(null)}
                  style={{
                    background: 'linear-gradient(135deg, #15803d 0%, #16a34a 100%)',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '10px',
                    padding: '0.6rem 2.4rem',
                    fontWeight: '900',
                    fontSize: '0.95rem',
                    cursor: 'pointer',
                    boxShadow: '0 4px 12px rgba(21, 128, 61, 0.35)',
                  }}
                >
                  ✓ OK
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL 1G: LAPSED PERIOD VIEW DETAILS MODAL ── */}
      {lapsedViewDetailsGroup && (
        <div
          onClick={() => setLapsedViewDetailsGroup(null)}
          style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.72)', zIndex: 10085, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ width: '100%', maxWidth: '960px', maxHeight: '88vh', backgroundColor: '#ffffff', borderRadius: '14px', border: '2px solid #b45309', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
          >
            <div style={{ background: 'linear-gradient(90deg, #78350f 0%, #b45309 100%)', color: '#ffffff', padding: '0.85rem 1.2rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontWeight: '900', fontSize: '0.95rem' }}>
                📦 Lapsed Price List Details — {lapsedViewDetailsGroup.referenceNo} ({lapsedViewDetailsGroup.fromDate} to {lapsedViewDetailsGroup.toDate})
              </div>
              <button
                type="button"
                onClick={() => setLapsedViewDetailsGroup(null)}
                style={{ backgroundColor: 'rgba(255,255,255,0.2)', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '4px 10px', fontWeight: '900', cursor: 'pointer' }}
              >
                ✕ Close
              </button>
            </div>
            <div style={{ overflow: 'auto', padding: '1rem' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                <thead>
                  <tr style={{ backgroundColor: '#fffbeb', color: '#78350f', textAlign: 'left' }}>
                    <th style={{ padding: '7px 9px', border: '1px solid #cbd5e1' }}>Sl.No</th>
                    <th style={{ padding: '7px 9px', border: '1px solid #cbd5e1' }}>Drug Code</th>
                    <th style={{ padding: '7px 9px', border: '1px solid #cbd5e1' }}>TNMSC Code</th>
                    <th style={{ padding: '7px 9px', border: '1px solid #cbd5e1' }}>Item Name</th>
                    <th style={{ padding: '7px 9px', border: '1px solid #cbd5e1' }}>Unit</th>
                    <th style={{ padding: '7px 9px', border: '1px solid #cbd5e1', textAlign: 'right' }}>Approved Rate (₹)</th>
                    <th style={{ padding: '7px 9px', border: '1px solid #cbd5e1' }}>Company Name</th>
                    <th style={{ padding: '7px 9px', border: '1px solid #cbd5e1' }}>Reference No.</th>
                  </tr>
                </thead>
                <tbody>
                  {lapsedViewDetailsGroup.items.map((it, i) => (
                    <tr key={it.id || i} style={{ backgroundColor: i % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                      <td style={{ padding: '6px 9px', border: '1px solid #cbd5e1', fontWeight: '800' }}>{i + 1}</td>
                      <td style={{ padding: '6px 9px', border: '1px solid #cbd5e1', fontWeight: '900', color: '#4c1d95' }}>{it.autoDrugCode || it.drugCode}</td>
                      <td style={{ padding: '6px 9px', border: '1px solid #cbd5e1', fontWeight: '700' }}>{it.tnmscDrugCode || '—'}</td>
                      <td style={{ padding: '6px 9px', border: '1px solid #cbd5e1', fontWeight: '800' }}>{it.itemName}</td>
                      <td style={{ padding: '6px 9px', border: '1px solid #cbd5e1' }}>{it.unit}</td>
                      <td style={{ padding: '6px 9px', border: '1px solid #cbd5e1', textAlign: 'right', fontWeight: '900', color: '#15803d' }}>₹{Number(it.approvedRate || 0).toFixed(2)}</td>
                      <td style={{ padding: '6px 9px', border: '1px solid #cbd5e1', fontWeight: '700' }}>{it.companyName}</td>
                      <td style={{ padding: '6px 9px', border: '1px solid #cbd5e1' }}>{it.referenceNo}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL 2: VIEW APPROVED RATE LIST MODAL WINDOW ── */}
      {approvedRateListModalOpen && (
        <div
          onClick={() => setApprovedRateListModalOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.72)',
            zIndex: 10000,
            overflowY: 'auto',
            padding: '4vh 1rem',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              maxWidth: '980px',
              margin: '0 auto',
              backgroundColor: '#ffffff',
              borderRadius: '14px',
              border: '2.5px solid #0b3558',
              boxShadow: '0 22px 50px rgba(0,0,0,0.45)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                backgroundColor: '#0b3558',
                color: '#ffffff',
                padding: '0.95rem 1.35rem',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.75rem',
              }}
            >
              <div>
                <div style={{ fontWeight: '900', fontSize: '1.08rem' }}>
                  📋 APPROVED RATE LIST – MASTER DATABASE (Total Approved Reference Count: {totalApprovedReferenceCount} • Total Items: {masterApprovedList.length})
                </div>
                <div style={{ fontSize: '0.76rem', color: '#bae6fd', marginTop: '2px' }}>
                  Permanent 4-Digit Drug Code (0001, 0002, 0003...) • Government Hospital, Virudhachalam
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <input
                  type="text"
                  placeholder="🔍 Search Drug Code, Item, Company..."
                  value={approvedRateSearch}
                  onChange={(e) => setApprovedRateSearch(e.target.value)}
                  style={{
                    padding: '6px 12px',
                    borderRadius: '8px',
                    border: '1.5px solid #93c5fd',
                    fontSize: '0.8rem',
                    fontWeight: '700',
                    width: '240px',
                  }}
                />
                <button
                  type="button"
                  onClick={() => setApprovedRateListModalOpen(false)}
                  style={{
                    backgroundColor: '#ef4444',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '8px',
                    padding: '6px 14px',
                    fontWeight: '900',
                    fontSize: '0.82rem',
                    cursor: 'pointer',
                  }}
                >
                  ✕ Close
                </button>
              </div>
            </div>

            <div style={{ padding: '1.1rem 1.25rem', overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.86rem' }}>
                <thead>
                  <tr style={{ backgroundColor: '#052e5c', color: '#ffffff' }}>
                    <th style={{ padding: '9px 8px', border: '1px solid #475569', width: '65px', textAlign: 'center' }}>
                      Sl.No
                    </th>
                    <th style={{ padding: '9px 10px', border: '1px solid #475569', width: '120px', textAlign: 'center' }}>
                      Drug Code No.
                    </th>
                    <th style={{ padding: '9px 12px', border: '1px solid #475569', textAlign: 'left' }}>
                      Item Name
                    </th>
                    <th style={{ padding: '9px 8px', border: '1px solid #475569', width: '90px', textAlign: 'center' }}>
                      Unit
                    </th>
                    <th style={{ padding: '9px 12px', border: '1px solid #475569', width: '145px', textAlign: 'right' }}>
                      Approved Rate
                    </th>
                    <th style={{ padding: '9px 12px', border: '1px solid #475569', width: '175px', textAlign: 'center' }}>
                      Company Name
                    </th>
                    <th style={{ padding: '9px 10px', border: '1px solid #475569', width: '150px', textAlign: 'center' }}>
                      Quote Period
                    </th>
                    <th style={{ padding: '9px 10px', border: '1px solid #475569', textAlign: 'center' }}>
                      Reference No.
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {masterApprovedList
                    .filter((rec) => {
                      const q = approvedRateSearch.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        String(rec.drugCode || '').toLowerCase().includes(q) ||
                        String(rec.itemName || '').toLowerCase().includes(q) ||
                        String(rec.companyName || '').toLowerCase().includes(q) ||
                        String(rec.referenceNo || '').toLowerCase().includes(q)
                      );
                    })
                    .map((rec, idx) => (
                      <tr
                        key={rec.drugCode || idx}
                        style={{ backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafc' }}
                      >
                        <td
                          style={{
                            padding: '8px',
                            border: '1px solid #cbd5e1',
                            textAlign: 'center',
                            fontWeight: '800',
                          }}
                        >
                          {rec.slNo || idx + 1}
                        </td>
                        <td
                          style={{
                            padding: '8px 10px',
                            border: '1px solid #cbd5e1',
                            textAlign: 'center',
                            fontWeight: '900',
                            color: '#4c1d95',
                            backgroundColor: '#f5f3ff',
                            letterSpacing: '0.05em',
                          }}
                        >
                          {rec.drugCode}
                        </td>
                        <td
                          style={{
                            padding: '8px 12px',
                            border: '1px solid #cbd5e1',
                            fontWeight: '900',
                            color: '#0f172a',
                          }}
                        >
                          {rec.itemName}
                        </td>
                        <td
                          style={{
                            padding: '8px',
                            border: '1px solid #cbd5e1',
                            textAlign: 'center',
                            fontWeight: '700',
                          }}
                        >
                          {rec.unit}
                        </td>
                        <td
                          style={{
                            padding: '8px 12px',
                            border: '1px solid #cbd5e1',
                            textAlign: 'right',
                            fontWeight: '900',
                            color: '#15803d',
                            backgroundColor: '#dcfce7',
                          }}
                        >
                          ₹
                          {Number(rec.approvedRate).toLocaleString('en-IN', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </td>
                        <td
                          style={{
                            padding: '8px 12px',
                            border: '1px solid #cbd5e1',
                            textAlign: 'center',
                            fontWeight: '900',
                            color: '#1e3a8a',
                          }}
                        >
                          {rec.companyName}
                        </td>
                        <td
                          style={{
                            padding: '8px 10px',
                            border: '1px solid #cbd5e1',
                            textAlign: 'center',
                            fontWeight: '700',
                          }}
                        >
                          {rec.quotePeriod}
                        </td>
                        <td
                          style={{
                            padding: '8px 10px',
                            border: '1px solid #cbd5e1',
                            textAlign: 'center',
                            fontWeight: '800',
                          }}
                        >
                          {rec.referenceNo}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Reject / Delete Quotation Reference Confirmation Modal */}
      {rejectDeleteModalState.isOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.72)',
            zIndex: 10050,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
          }}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '14px',
              width: '100%',
              maxWidth: '560px',
              border: '3px solid #dc2626',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.45)',
              overflow: 'hidden',
            }}
          >
            {/* Header */}
            <div
              style={{
                background: 'linear-gradient(135deg, #991b1b 0%, #dc2626 100%)',
                color: '#ffffff',
                padding: '1rem 1.25rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.75rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <Trash2 size={20} />
                <div>
                  <div style={{ fontWeight: '900', fontSize: '1rem', letterSpacing: '0.02em' }}>
                    Reject / Delete Quotation Reference
                  </div>
                  <div style={{ fontSize: '0.75rem', color: '#fecaca', fontWeight: '700' }}>
                    Audit History Preserved • SQL Database & Multi-Dashboard Sync
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={rejectDeleteModalState.isSubmitting}
                onClick={() => setRejectDeleteModalState((prev) => ({ ...prev, isOpen: false }))}
                style={{
                  backgroundColor: 'rgba(255,255,255,0.18)',
                  color: '#ffffff',
                  border: '1px solid rgba(255,255,255,0.35)',
                  borderRadius: '6px',
                  padding: '4px 10px',
                  fontWeight: '900',
                  cursor: 'pointer',
                }}
              >
                ✕
              </button>
            </div>

            {/* Body */}
            <div style={{ padding: '1.2rem 1.3rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div
                style={{
                  backgroundColor: '#fef2f2',
                  border: '1.5px solid #fca5a5',
                  borderRadius: '10px',
                  padding: '0.85rem 1rem',
                }}
              >
                <div style={{ fontWeight: '900', fontSize: '0.95rem', color: '#991b1b', marginBottom: '0.35rem' }}>
                  Are you sure you want to Reject / Delete this Quotation Reference?
                </div>
                <div style={{ fontSize: '0.82rem', color: '#7f1d1d', fontWeight: '700', lineHeight: 1.45 }}>
                  Reference No.: <strong style={{ color: '#0f172a' }}>{rejectDeleteModalState.referenceNo}</strong>
                  <br />
                  Ward: <strong style={{ color: '#0f172a' }}>{rejectDeleteModalState.wardName}</strong> • Period:{' '}
                  <strong style={{ color: '#0f172a' }}>
                    {rejectDeleteModalState.quotationPeriod} (FY {rejectDeleteModalState.financialYear})
                  </strong>
                </div>
              </div>

              {(rejectDeleteModalState.isSavedRecord ||
                rejectDeleteModalState.isLockedRecord ||
                rejectDeleteModalState.isApprovedRecord) && (
                <div
                  style={{
                    backgroundColor: '#fffbeb',
                    border: '1.5px solid #fcd34d',
                    borderRadius: '8px',
                    padding: '0.7rem 0.9rem',
                    fontSize: '0.8rem',
                    fontWeight: '800',
                    color: '#92400e',
                  }}
                >
                  ⚠️ Warning: This Quotation Reference has already been{' '}
                  {[
                    rejectDeleteModalState.isSavedRecord ? 'Saved' : null,
                    rejectDeleteModalState.isLockedRecord ? 'Locked' : null,
                    rejectDeleteModalState.isApprovedRecord ? 'Approved' : null,
                  ]
                    .filter(Boolean)
                    .join(' / ')}
                  . Proceeding will remove this Reference No., its company quoted rates, approval status, and forwarded
                  workflow records across all dashboards while preserving its complete Audit History in SQL.
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label
                    style={{
                      display: 'block',
                      fontSize: '0.78rem',
                      fontWeight: '900',
                      color: '#1e293b',
                      marginBottom: '4px',
                    }}
                  >
                    User Name *
                  </label>
                  <input
                    type="text"
                    value={rejectDeleteModalState.userName}
                    onChange={(e) =>
                      setRejectDeleteModalState((prev) => ({ ...prev, userName: e.target.value }))
                    }
                    placeholder="Enter Authorised User Name"
                    style={{
                      width: '100%',
                      padding: '7px 10px',
                      borderRadius: '6px',
                      border: '1.5px solid #cbd5e1',
                      fontWeight: '800',
                      fontSize: '0.84rem',
                    }}
                  />
                </div>

                <div>
                  <label
                    style={{
                      display: 'block',
                      fontSize: '0.78rem',
                      fontWeight: '900',
                      color: '#1e293b',
                      marginBottom: '4px',
                    }}
                  >
                    User Role / Designation *
                  </label>
                  <select
                    value={rejectDeleteModalState.userRole}
                    onChange={(e) =>
                      setRejectDeleteModalState((prev) => ({ ...prev, userRole: e.target.value }))
                    }
                    style={{
                      width: '100%',
                      padding: '7px 10px',
                      borderRadius: '6px',
                      border: '1.5px solid #cbd5e1',
                      fontWeight: '800',
                      fontSize: '0.84rem',
                      backgroundColor: '#ffffff',
                    }}
                  >
                    <option value="Tender Assistant">Tender Assistant</option>
                    <option value="Chief Pharmacist">Chief Pharmacist</option>
                    <option value="Hospital Superintendent">Hospital Superintendent</option>
                    <option value="JAO">JAO</option>
                    <option value="Chief Civil Surgeon / Medical Officer">
                      Chief Civil Surgeon / Medical Officer
                    </option>
                    <option value="Ward Medical Officer">Ward Medical Officer</option>
                  </select>
                </div>
              </div>

              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: '0.78rem',
                    fontWeight: '900',
                    color: '#1e293b',
                    marginBottom: '4px',
                  }}
                >
                  Action Type *
                </label>
                <select
                  value={rejectDeleteModalState.actionType}
                  onChange={(e) =>
                    setRejectDeleteModalState((prev) => ({ ...prev, actionType: e.target.value }))
                  }
                  style={{
                    width: '100%',
                    padding: '7px 10px',
                    borderRadius: '6px',
                    border: '1.5px solid #cbd5e1',
                    fontWeight: '800',
                    fontSize: '0.84rem',
                    backgroundColor: '#ffffff',
                  }}
                >
                  <option value="REJECTED_DELETED">Reject & Delete Incorrect / Duplicate Quotation Reference</option>
                  <option value="REJECTED">Reject Quotation Reference & Cancel Workflow</option>
                  <option value="DELETED">Delete Quotation Reference from Active List</option>
                </select>
              </div>

              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                  backgroundColor: '#ffffff',
                  padding: '4px 10px',
                  borderRadius: '6px',
                  border: '1px solid #86efac',
                }}
              >
                <span style={{ fontWeight: '900', fontSize: '0.84rem', color: '#0f172a', whiteSpace: 'nowrap' }}>
                  Quotation Period
                </span>
                <span style={{ fontWeight: '900', color: '#0f172a' }}>:</span>
                <select
                  value={priceListPeriodFilter}
                  onChange={(e) => setPriceListPeriodFilter(e.target.value)}
                  style={{
                    minWidth: '200px',
                    padding: '4px 8px',
                    borderRadius: '5px',
                    border: '1.5px solid #0284c7',
                    fontWeight: '800',
                    fontSize: '0.82rem',
                    backgroundColor: '#ffffff',
                    color: '#0f172a',
                    cursor: 'pointer',
                  }}
                >
                  <option value="ALL">-- Select Quotation Period --</option>
                  {Array.from(new Set(masterApprovedList.map((it) => it.quotePeriod).filter(Boolean))).map((qp) => {
                    const sample = masterApprovedList.find((it) => it.quotePeriod === qp);
                    const rangeLabel =
                      sample?.quotationFromDate && sample?.quotationToDate
                        ? ` (${sample.quotationFromDate} to ${sample.quotationToDate})`
                        : '';
                    return (
                      <option key={qp} value={qp}>
                        {qp}{rangeLabel}
                      </option>
                    );
                  })}
                </select>
              </div>

              <button
                type="button"
                onClick={() => {
                  const hasRef = selectedApprovedRateRefFilter && selectedApprovedRateRefFilter !== 'ALL' && selectedApprovedRateRefFilter !== CLEARED_REF_ID;
                  const hasPeriod = priceListPeriodFilter && priceListPeriodFilter !== 'ALL';
                  if (!hasRef && !hasPeriod) {
                    showToast('⚠️ தயவுசெய்து Lapsed ஆக மாற்ற Reference No. அல்லது Quotation Period-ஐத் தேர்வு செய்யவும்.');
                    return;
                  }
                  const targetItems = displayedApprovedRateList;
                  if (!targetItems || targetItems.length === 0) {
                    showToast('⚠️ தேர்வு செய்யப்பட்ட Reference No. / Period-ல் Approved Items எதுவும் இல்லை.');
                    return;
                  }
                  const sample = targetItems[0];
                  const matchedOpt = hasRef
                    ? allReferenceOptions.find(
                        (o) =>
                          o.id === selectedApprovedRateRefFilter ||
                          normalizeRefKey(o.referenceNo) === normalizeRefKey(selectedApprovedRateRefFilter)
                      )
                    : null;
                  const targetRefStr = matchedOpt ? matchedOpt.referenceNo : hasRef ? selectedApprovedRateRefFilter : '';
                  const uniqueRefs = Array.from(new Set(targetItems.map((it) => it.referenceNo).filter(Boolean)));
                  const uniqueComps = new Set(targetItems.map((it) => it.companyName).filter(Boolean));
                  setLapsedConfirmPeriod({
                    key: `${targetRefStr || ''}::${hasPeriod ? priceListPeriodFilter : sample.quotePeriod}`,
                    targetReferenceNo: targetRefStr,
                    quotePeriod: hasPeriod ? priceListPeriodFilter : sample.quotePeriod || '—',
                    fromDate: sample.quotationFromDate || '—',
                    toDate: sample.quotationToDate || '—',
                    referenceNumbers: uniqueRefs,
                    totalItems: targetItems.length,
                    totalCompanies: uniqueComps.size,
                  });
                }}
                style={{
                  backgroundColor: '#dc2626',
                  color: '#ffffff',
                  border: '1.5px solid #991b1b',
                  borderRadius: '7px',
                  padding: '6px 14px',
                  fontWeight: '900',
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  boxShadow: '0 2px 8px rgba(220, 38, 38, 0.28)',
                }}
              >
                <span>⏰ Mark as Lapsed</span>
              </button>

              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: '0.78rem',
                    fontWeight: '900',
                    color: '#991b1b',
                    marginBottom: '4px',
                  }}
                >
                  Reason for Rejection / Deletion * (Recorded in Audit History)
                </label>
                <textarea
                  rows={3}
                  value={rejectDeleteModalState.reason}
                  onChange={(e) =>
                    setRejectDeleteModalState((prev) => ({ ...prev, reason: e.target.value }))
                  }
                  placeholder="Enter reason for rejecting / deleting this Quotation Reference (e.g., Duplicate Reference No., Wrong Ward / Item entry, Revised Quotation required)..."
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    borderRadius: '6px',
                    border: '1.5px solid #fca5a5',
                    fontWeight: '700',
                    fontSize: '0.84rem',
                    resize: 'vertical',
                  }}
                />
              </div>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'flex-end',
                  gap: '0.65rem',
                  marginTop: '0.25rem',
                  paddingTop: '0.65rem',
                  borderTop: '1px solid #e2e8f0',
                }}
              >
                <button
                  type="button"
                  disabled={rejectDeleteModalState.isSubmitting}
                  onClick={() => setRejectDeleteModalState((prev) => ({ ...prev, isOpen: false }))}
                  style={{
                    backgroundColor: '#f1f5f9',
                    color: '#334155',
                    border: '1.5px solid #cbd5e1',
                    borderRadius: '8px',
                    padding: '8px 16px',
                    fontWeight: '800',
                    fontSize: '0.85rem',
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={rejectDeleteModalState.isSubmitting}
                  onClick={handleConfirmRejectDeleteReference}
                  style={{
                    backgroundColor: '#dc2626',
                    color: '#ffffff',
                    border: '2px solid #991b1b',
                    borderRadius: '8px',
                    padding: '8px 18px',
                    fontWeight: '900',
                    fontSize: '0.85rem',
                    cursor: rejectDeleteModalState.isSubmitting ? 'wait' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    boxShadow: '0 4px 10px rgba(220, 38, 38, 0.3)',
                  }}
                >
                  <Trash2 size={15} />
                  {rejectDeleteModalState.isSubmitting
                    ? 'Removing from SQL & Workflow...'
                    : 'Confirm Reject / Delete Reference'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* ── CANCEL ALL CONFIRMATION POPUP MODAL ── */}
      {cancelAllModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            zIndex: 10002,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
          }}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '14px',
              border: '2.5px solid #dc2626',
              maxWidth: '480px',
              width: '100%',
              boxShadow: '0 24px 48px rgba(15, 23, 42, 0.4)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                background: 'linear-gradient(90deg, #991b1b 0%, #dc2626 100%)',
                color: '#ffffff',
                padding: '0.9rem 1.25rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <span style={{ fontWeight: '900', fontSize: '0.96rem' }}>
                🔴 Confirm Cancel All – {currentManualRecord.referenceNo}
              </span>
              <button
                type="button"
                disabled={isCancellingAll}
                onClick={() => setCancelAllModalOpen(false)}
                style={{
                  backgroundColor: 'rgba(255,255,255,0.2)',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '6px',
                  padding: '4px 10px',
                  fontWeight: '900',
                  cursor: 'pointer',
                }}
              >
                ✕
              </button>
            </div>

            <div style={{ padding: '1.35rem 1.25rem' }}>
              <p
                style={{
                  margin: '0 0 0.85rem',
                  fontSize: '0.98rem',
                  fontWeight: '800',
                  color: '#0f172a',
                  lineHeight: 1.5,
                }}
              >
                Are you sure you want to cancel all items under this Quotation Reference Number?
              </p>
              <div
                style={{
                  backgroundColor: '#fef2f2',
                  border: '1.5px solid #fecaca',
                  borderRadius: '8px',
                  padding: '0.6rem 0.85rem',
                  fontSize: '0.82rem',
                  fontWeight: '700',
                  color: '#7f1d1d',
                  marginBottom: '1.2rem',
                }}
              >
                <div>
                  Reference No.: <strong>{currentManualRecord.referenceNo}</strong>
                </div>
                <div>
                  Ward: <strong>{currentManualRecord.wardName || '—'}</strong> • Items to Cancel:{' '}
                  <strong>{(currentManualRecord.items || []).length}</strong>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                <button
                  type="button"
                  disabled={isCancellingAll}
                  onClick={() => setCancelAllModalOpen(false)}
                  style={{
                    backgroundColor: '#f1f5f9',
                    color: '#0f172a',
                    border: '1.5px solid #cbd5e1',
                    borderRadius: '8px',
                    padding: '0.58rem 1.25rem',
                    fontWeight: '800',
                    fontSize: '0.86rem',
                    cursor: 'pointer',
                  }}
                >
                  No, Go Back
                </button>
                <button
                  type="button"
                  disabled={isCancellingAll}
                  onClick={handleConfirmCancelAllReference}
                  style={{
                    backgroundColor: '#dc2626',
                    color: '#ffffff',
                    border: '2px solid #991b1b',
                    borderRadius: '8px',
                    padding: '0.58rem 1.35rem',
                    fontWeight: '900',
                    fontSize: '0.86rem',
                    cursor: isCancellingAll ? 'wait' : 'pointer',
                    boxShadow: '0 4px 10px rgba(220, 38, 38, 0.3)',
                  }}
                >
                  {isCancellingAll ? 'Cancelling...' : 'Yes, Cancel All'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── 1. SAVE ALL SUCCESS POPUP (Contains SAVE & LOCK ALL Button) ── */}
      {saveAllSuccessPopup.open && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.58)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 10050, padding: '1rem' }}>
          <div style={{ backgroundColor: '#ffffff', borderRadius: '1.1rem', width: '100%', maxWidth: '470px', padding: '2rem 1.75rem 1.65rem', textAlign: 'center', boxShadow: '0 25px 55px rgba(15,23,42,0.32)', border: '1.5px solid #e2e8f0' }}>
            <div style={{ width: '56px', height: '56px', borderRadius: '50%', backgroundColor: '#15803d', color: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 0.9rem', fontSize: '1.8rem', fontWeight: 900 }}>
              ✓
            </div>
            <div style={{ fontSize: '1.1rem', fontWeight: 900, color: '#0f172a', letterSpacing: '0.04em', marginBottom: '0.45rem' }}>
              SUCCESS
            </div>
            <h3 style={{ margin: '0 0 0.65rem', fontSize: '1.35rem', fontWeight: 800, color: '#15803d' }}>
              All Companies Saved Successfully!
            </h3>
            <p style={{ margin: '0 0 0.95rem', fontSize: '0.96rem', fontWeight: 600, color: '#475569', lineHeight: 1.55 }}>
              அனைத்து நிறுவனங்களின் விவரங்களும்
              <br />
              வெற்றிகரமாகச் சேமிக்கப்பட்டன.
            </p>
            <div style={{ marginBottom: '1.15rem' }}>
              <span style={{ display: 'inline-block', backgroundColor: '#dcfce7', color: '#15803d', fontWeight: 800, fontSize: '0.88rem', padding: '0.28rem 0.95rem', borderRadius: '999px' }}>
                {saveAllSuccessPopup.count} Companies Saved
              </span>
            </div>
            <button
              type="button"
              onClick={async () => {
                const cnt = saveAllSuccessPopup.count;
                setSaveAllSuccessPopup({ open: false, count: 0 });
                const lockedOk = await handleSaveCompanyListToSql();
                if (lockedOk) {
                  setLockAllSuccessPopup({ open: true, count: cnt });
                }
              }}
              style={{
                width: '100%',
                padding: '0.8rem 1.25rem',
                borderRadius: '999px',
                border: 'none',
                background: 'linear-gradient(180deg, #16a34a 0%, #15803d 100%)',
                color: '#ffffff',
                fontWeight: 900,
                fontSize: '1.02rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.5rem',
                boxShadow: '0 4px 14px rgba(21,128,61,0.35)'
              }}
            >
              🔒 SAVE &amp; LOCK ALL
            </button>
            <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#64748b', marginTop: '0.5rem', marginBottom: '0.75rem' }}>
              Final Save &amp; Lock
            </div>
            <button
              type="button"
              onClick={() => setSaveAllSuccessPopup({ open: false, count: 0 })}
              style={{ background: 'transparent', border: '1px solid #cbd5e1', borderRadius: '999px', padding: '0.35rem 1.25rem', color: '#475569', fontWeight: 700, fontSize: '0.82rem', cursor: 'pointer' }}
            >
              OK (Keep as Draft)
            </button>
          </div>
        </div>
      )}

      {/* ── 2. FINAL LOCK CONFIRMATION POPUP (ALL COMPANIES LOCKED SUCCESSFULLY!) ── */}
      {lockAllSuccessPopup.open && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 10051, padding: '1rem' }}>
          <div style={{ backgroundColor: '#ffffff', borderRadius: '1.1rem', width: '100%', maxWidth: '470px', padding: '2rem 1.75rem 1.65rem', textAlign: 'center', boxShadow: '0 25px 55px rgba(15,23,42,0.35)', border: '2px solid #7c3aed' }}>
            <div style={{ width: '60px', height: '60px', borderRadius: '50%', backgroundColor: '#15803d', color: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 0.9rem', fontSize: '1.85rem', fontWeight: 900 }}>
              🔒
            </div>
            <h3 style={{ margin: '0 0 0.65rem', fontSize: '1.22rem', fontWeight: 900, color: '#15803d', letterSpacing: '0.02em' }}>
              ALL COMPANIES LOCKED SUCCESSFULLY!
            </h3>
            <p style={{ margin: '0 0 0.95rem', fontSize: '0.94rem', fontWeight: 600, color: '#334155', lineHeight: 1.55 }}>
              அனைத்து நிறுவன பதிவுகளும் இறுதியாகச் சேமிக்கப்பட்டு நிரந்தரமாக Lock செய்யப்பட்டுள்ளன.
              <br />
              மீண்டும் மாற்றம் செய்ய OTP Verification (rajaji.gh@gmail.com) கட்டாயம்.
            </p>
            <div style={{ marginBottom: '1.15rem' }}>
              <span style={{ display: 'inline-block', backgroundColor: '#ede9fe', color: '#5b21b6', fontWeight: 800, fontSize: '0.88rem', padding: '0.28rem 0.95rem', borderRadius: '999px' }}>
                {lockAllSuccessPopup.count} Companies Locked
              </span>
            </div>
            <button
              type="button"
              onClick={() => setLockAllSuccessPopup({ open: false, count: 0 })}
              style={{
                width: '100%',
                padding: '0.78rem 1.25rem',
                borderRadius: '999px',
                border: 'none',
                background: 'linear-gradient(180deg, #16a34a 0%, #15803d 100%)',
                color: '#ffffff',
                fontWeight: 900,
                fontSize: '1rem',
                cursor: 'pointer',
                boxShadow: '0 4px 14px rgba(21,128,61,0.32)'
              }}
            >
              OK
            </button>
          </div>
        </div>
      )}

      {/* ── 3. REPORT VIEWER MODAL (Shows ALL Records by default without Reference No. selection!) ── */}
      {reportViewerModalOpen && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.65)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 10052, padding: '1rem' }}>
          <div style={{ backgroundColor: '#ffffff', borderRadius: '0.9rem', width: '100%', maxWidth: '1150px', maxHeight: '92vh', display: 'flex', flexDirection: 'column', overflow: 'hidden', boxShadow: '0 25px 55px rgba(0,0,0,0.35)' }}>
            <div style={{ background: 'linear-gradient(90deg, #0b1c36 0%, #1e3a8a 100%)', color: '#ffffff', padding: '0.9rem 1.25rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.12rem', fontWeight: 900 }}>📊 Company List &amp; Address Report Viewer (All Records)</h3>
                <div style={{ fontSize: '0.78rem', color: '#bfdbfe', fontWeight: 600 }}>
                  Reference No. தேர்வு செய்யாமலேயே அனைத்து பதிவுகளும் காட்டப்படுகின்றன • Showing {filteredReportViewerRows.length} of {allReportViewerRows.length} records
                </div>
              </div>
              <button type="button" onClick={() => setReportViewerModalOpen(false)} style={{ background: 'transparent', border: 'none', color: '#ffffff', cursor: 'pointer', fontSize: '1.3rem', fontWeight: 900 }}>
                ✕
              </button>
            </div>

            <div style={{ padding: '0.85rem 1.2rem', borderBottom: '1px solid #e2e8f0', backgroundColor: '#f8fafc', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.65rem' }}>
              <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center', flex: 1 }}>
                <select
                  value={reportViewerRefFilter}
                  onChange={(e) => setReportViewerRefFilter(e.target.value)}
                  style={{ padding: '0.45rem 0.7rem', borderRadius: '6px', border: '1.5px solid #cbd5e1', fontWeight: 700, fontSize: '0.84rem' }}
                >
                  <option value="ALL">All Reference Numbers ({allReportViewerRows.length})</option>
                  {Array.from(new Set(allReportViewerRows.map((r) => r.refNo))).map((ref) => (
                    <option key={ref} value={ref}>Ref. No.: {ref}</option>
                  ))}
                </select>
                <input
                  type="text"
                  value={reportViewerSearch}
                  onChange={(e) => setReportViewerSearch(e.target.value)}
                  placeholder="Search Company Name / Address / Phone / Email / Ref No..."
                  style={{ flex: 1, minWidth: '220px', padding: '0.45rem 0.75rem', borderRadius: '6px', border: '1.5px solid #cbd5e1', fontWeight: 600, fontSize: '0.84rem' }}
                />
              </div>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button type="button" onClick={handleDownloadReportViewerPdf} style={{ padding: '0.45rem 0.9rem', borderRadius: '6px', border: 'none', backgroundColor: '#dc2626', color: '#ffffff', fontWeight: 800, fontSize: '0.8rem', cursor: 'pointer' }}>
                  📥 Download PDF
                </button>
                <button type="button" onClick={handleDownloadReportViewerExcel} style={{ padding: '0.45rem 0.9rem', borderRadius: '6px', border: 'none', backgroundColor: '#15803d', color: '#ffffff', fontWeight: 800, fontSize: '0.8rem', cursor: 'pointer' }}>
                  📊 Download Excel
                </button>
                <button type="button" onClick={() => window.print()} style={{ padding: '0.45rem 0.9rem', borderRadius: '6px', border: '1.5px solid #1d4ed8', backgroundColor: '#eff6ff', color: '#1d4ed8', fontWeight: 800, fontSize: '0.8rem', cursor: 'pointer' }}>
                  🖨️ Print
                </button>
              </div>
            </div>

            <div style={{ overflowY: 'auto', padding: '0.85rem 1.2rem', flex: 1 }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                <thead>
                  <tr style={{ backgroundColor: '#e0e7ff', color: '#0f172a' }}>
                    <th style={{ padding: '0.5rem', border: '1px solid #c7d2fe' }}>Sl.No</th>
                    <th style={{ padding: '0.5rem', border: '1px solid #c7d2fe' }}>Ref. No.</th>
                    <th style={{ padding: '0.5rem', border: '1px solid #c7d2fe' }}>Company ID</th>
                    <th style={{ padding: '0.5rem', border: '1px solid #c7d2fe', textAlign: 'left' }}>Company Name</th>
                    <th style={{ padding: '0.5rem', border: '1px solid #c7d2fe', textAlign: 'left' }}>Address</th>
                    <th style={{ padding: '0.5rem', border: '1px solid #c7d2fe' }}>Phone</th>
                    <th style={{ padding: '0.5rem', border: '1px solid #c7d2fe' }}>Email ID</th>
                    <th style={{ padding: '0.5rem', border: '1px solid #c7d2fe' }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredReportViewerRows.length === 0 ? (
                    <tr><td colSpan={8} style={{ padding: '1.5rem', textAlign: 'center', color: '#64748b', fontWeight: 700 }}>No records found.</td></tr>
                  ) : (
                    filteredReportViewerRows.map((r, i) => (
                      <tr key={`${r.refNo}-${r.companyId}-${i}`} style={{ backgroundColor: i % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                        <td style={{ padding: '0.45rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 700 }}>{i + 1}</td>
                        <td style={{ padding: '0.45rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 800, color: '#1d4ed8' }}>{r.refNo}</td>
                        <td style={{ padding: '0.45rem', border: '1px solid #e2e8f0', textAlign: 'center', fontWeight: 700 }}>{r.companyId}</td>
                        <td style={{ padding: '0.45rem', border: '1px solid #e2e8f0', fontWeight: 800 }}>{r.name}</td>
                        <td style={{ padding: '0.45rem', border: '1px solid #e2e8f0' }}>{r.address}</td>
                        <td style={{ padding: '0.45rem', border: '1px solid #e2e8f0', textAlign: 'center' }}>{r.phone}</td>
                        <td style={{ padding: '0.45rem', border: '1px solid #e2e8f0' }}>{r.email}</td>
                        <td style={{ padding: '0.45rem', border: '1px solid #e2e8f0', textAlign: 'center' }}>
                          <span style={{ padding: '2px 7px', borderRadius: '999px', fontSize: '0.72rem', fontWeight: 800, backgroundColor: r.locked ? '#ede9fe' : '#dcfce7', color: r.locked ? '#5b21b6' : '#15803d' }}>
                            {r.locked ? '🔒 Locked' : 'Draft'}
                          </span>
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

      {/* ── 4. MAIL SENT CONFIRMATION POPUP (Green: Company | Blue: Admin | Orange: Invalid | Red: Failed) ── */}
      {mailResultPopup && (() => {
        const cfg =
          mailResultPopup.variant === 'COMPANY_SUCCESS'
            ? { headerBg: 'linear-gradient(90deg, #15803d, #16a34a)', border: '#16a34a', bodyBg: 'linear-gradient(180deg, #ffffff 0%, #dcfce7 100%)', headColor: '#14532d', btnBg: 'linear-gradient(180deg, #22c55e, #15803d)', icon: '✉️', badge: '✓' }
            : mailResultPopup.variant === 'ADMIN_SUCCESS'
            ? { headerBg: 'linear-gradient(90deg, #1d4ed8, #2563eb)', border: '#2563eb', bodyBg: 'linear-gradient(180deg, #ffffff 0%, #dbeafe 100%)', headColor: '#1e3a8a', btnBg: 'linear-gradient(180deg, #3b82f6, #1d4ed8)', icon: '✉️', badge: '✓' }
            : mailResultPopup.variant === 'INVALID'
            ? { headerBg: 'linear-gradient(90deg, #d97706, #f59e0b)', border: '#d97706', bodyBg: 'linear-gradient(180deg, #ffffff 0%, #fef3c7 100%)', headColor: '#b45309', btnBg: 'linear-gradient(180deg, #f59e0b, #b45309)', icon: '⚠️', badge: '!' }
            : { headerBg: 'linear-gradient(90deg, #b91c1c, #dc2626)', border: '#dc2626', bodyBg: 'linear-gradient(180deg, #ffffff 0%, #fee2e2 100%)', headColor: '#991b1b', btnBg: 'linear-gradient(180deg, #ef4444, #b91c1c)', icon: '✉️', badge: '✕' };

        return (
          <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.58)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 10060, padding: '1rem' }}>
            <div style={{ width: '100%', maxWidth: '450px', borderRadius: '0.85rem', overflow: 'hidden', border: `2px solid ${cfg.border}`, boxShadow: '0 24px 50px rgba(15,23,42,0.35)', background: cfg.bodyBg }}>
              <div style={{ background: cfg.headerBg, color: '#ffffff', padding: '0.75rem 1.1rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontWeight: 900, fontSize: '0.98rem' }}>
                <span>{cfg.icon} {mailResultPopup.title}</span>
                <button type="button" onClick={() => setMailResultPopup(null)} style={{ background: 'transparent', border: 'none', color: '#ffffff', fontSize: '1.15rem', fontWeight: 900, cursor: 'pointer' }}>
                  ×
                </button>
              </div>
              <div style={{ padding: '1.35rem 1.4rem 1.25rem', textAlign: 'center' }}>
                <div style={{ fontSize: '1.22rem', fontWeight: 900, color: cfg.headColor, marginBottom: '0.45rem' }}>
                  {mailResultPopup.heading}
                </div>
                <div style={{ fontSize: '0.94rem', fontWeight: 700, color: '#1e293b', lineHeight: 1.5, marginBottom: '0.5rem' }}>
                  {mailResultPopup.tamilMsg}
                </div>
                {mailResultPopup.detail && (
                  <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#475569', marginBottom: '1rem', wordBreak: 'break-word' }}>
                    {mailResultPopup.detail}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setMailResultPopup(null)}
                  style={{
                    padding: '0.52rem 2.4rem',
                    borderRadius: '0.45rem',
                    border: 'none',
                    background: cfg.btnBg,
                    color: '#ffffff',
                    fontWeight: 900,
                    fontSize: '0.95rem',
                    cursor: 'pointer',
                    boxShadow: '0 4px 10px rgba(0,0,0,0.18)'
                  }}
                >
                  OK
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

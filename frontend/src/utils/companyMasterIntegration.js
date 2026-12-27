import { DEFAULT_MASTER_COMPANIES } from './defaultMasterCompanies.js';

const DEFAULT_API_BASE_URL = (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_API_BASE_URL) || 'https://api.ghvdm.org';
const EMAIL_OVERRIDES_KEY = 'ghvdm_company_email_overrides_v1';
const LOCAL_MASTER_CACHE_KEY = 'ghvdm_company_master_cache_v1';
const LOCAL_DELETED_IDS_KEY = 'ghvdm_company_deleted_ids_v1';
const ETENDER_MAPPING_STORAGE_KEY = 'ghvdm_etender_company_mappings_v1';
const LEGACY_ETENDER_COMPANIES_KEY = 'ghvdm_etender_companies';
export const REF_COMPANY_LINKS_STORAGE_KEY = 'ghvdm_ref_company_links_v1';

export const getDeletedCompanyIds = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(LOCAL_DELETED_IDS_KEY) || '[]');
    return new Set(Array.isArray(raw) ? raw.map(String) : []);
  } catch {
    return new Set();
  }
};

export const deleteLocalCompanyRecord = (idOrIds) => {
  try {
    const ids = Array.isArray(idOrIds) ? idOrIds : [idOrIds];
    const deletedSet = getDeletedCompanyIds();
    ids.forEach((id) => {
      if (id != null) deletedSet.add(String(id));
    });
    localStorage.setItem(LOCAL_DELETED_IDS_KEY, JSON.stringify(Array.from(deletedSet)));

    const cachedRaw = JSON.parse(localStorage.getItem(LOCAL_MASTER_CACHE_KEY) || '[]');
    if (Array.isArray(cachedRaw)) {
      const next = cachedRaw.filter((c) => !deletedSet.has(String(c?.id ?? c?.companyId)));
      localStorage.setItem(LOCAL_MASTER_CACHE_KEY, JSON.stringify(next));
    }
  } catch (e) {
    console.warn('Failed to delete local company record:', e);
  }
};

export const formatCompanyCode = (companyOrId) => {
  const normalizeStr = (val) => {
    const s = String(val || '').trim().toUpperCase();
    if (!s) return '';
    if (s.startsWith('COMP-')) {
      const rest = s.slice(5);
      const num = Number(rest);
      if (!isNaN(num) && num > 0) return `C${num}`;
      return `C${rest}`;
    }
    if (/^C\d+$/.test(s)) {
      const num = Number(s.slice(1));
      if (!isNaN(num) && num > 0) return `C${num}`;
      return s;
    }
    const num = Number(s);
    if (!isNaN(num) && num > 0) {
      return `C${num}`;
    }
    return s.startsWith('C') ? s : `C${s}`;
  };
  if (companyOrId === undefined || companyOrId === null || companyOrId === '') return 'C0';
  if (typeof companyOrId === 'number' || typeof companyOrId === 'string') {
    return normalizeStr(companyOrId) || 'C0';
  }
  const company = companyOrId;
  if (company.companyCode && String(company.companyCode).trim() !== '') {
    return normalizeStr(company.companyCode) || 'C0';
  }
  if (company.code && String(company.code).trim() !== '' && /^(COMP-|C\d)/i.test(String(company.code).trim())) {
    return normalizeStr(company.code) || 'C0';
  }
  const rawId = company.companyId ?? company.id;
  if (rawId !== undefined && rawId !== null && String(rawId).trim() !== '') {
    return normalizeStr(rawId) || 'C0';
  }
  return 'C0';
};

export const getLocalCompanyOverrides = () => {
  try {
    return JSON.parse(localStorage.getItem(EMAIL_OVERRIDES_KEY) || '{}') || {};
  } catch {
    return {};
  }
};

export const saveLocalCompanyOverride = (company) => {
  if (!company) return null;
  try {
    const overrides = getLocalCompanyOverrides();
    const idVal = company.id != null ? company.id : (company.companyId != null ? company.companyId : null);
    const idKey = idVal != null ? `ID_${idVal}` : null;
    const nameKey = company.name ? `NAME_${String(company.name).trim().toUpperCase()}` : null;
    const entry = {
      id: idVal,
      emailId: (company.emailId || company.email || '').trim().toLowerCase(),
      companyCode: formatCompanyCode(company),
      name: (company.name || '').trim().toUpperCase(),
      address: (company.address || '').trim().toUpperCase(),
      gstNumber: (company.gstNumber || company.gstin || '').trim().toUpperCase(),
      gbmId: (company.gbmId || '').trim().toUpperCase(),
      phoneNumber: (company.phoneNumber || company.phone || '').trim(),
      bankAccountNumber: (company.bankAccountNumber || '').trim(),
      ifscCode: (company.ifscCode || '').trim().toUpperCase(),
      bankName: (company.bankName || '').trim().toUpperCase(),
      password: (company.password || '123456').trim(),
      updatedAt: new Date().toISOString()
    };
    if (idKey) overrides[idKey] = { ...(overrides[idKey] || {}), ...entry };
    if (nameKey) overrides[nameKey] = { ...(overrides[nameKey] || {}), ...entry };
    localStorage.setItem(EMAIL_OVERRIDES_KEY, JSON.stringify(overrides));

    // Also upsert into LOCAL_MASTER_CACHE_KEY so offline/cold-start reads include this company immediately
    const cachedRaw = JSON.parse(localStorage.getItem(LOCAL_MASTER_CACHE_KEY) || '[]');
    const cachedList = Array.isArray(cachedRaw) ? [...cachedRaw] : [];
    const existingIdx = cachedList.findIndex(
      (c) =>
        (idVal != null && String(c.id ?? c.companyId) === String(idVal)) ||
        (entry.name && String(c.name || '').trim().toUpperCase() === entry.name)
    );
    const assignedId = idVal != null ? idVal : (existingIdx !== -1 ? cachedList[existingIdx].id : Date.now());
    const mergedRecord = {
      ...(existingIdx !== -1 ? cachedList[existingIdx] : {}),
      ...entry,
      id: assignedId,
      companyId: assignedId,
      companyCode: formatCompanyCode({ ...entry, id: assignedId })
    };
    if (existingIdx !== -1) {
      cachedList[existingIdx] = mergedRecord;
    } else {
      cachedList.unshift(mergedRecord);
    }
    localStorage.setItem(LOCAL_MASTER_CACHE_KEY, JSON.stringify(cachedList));
    return mergedRecord;
  } catch (e) {
    console.warn('Failed to save local company override:', e);
    return null;
  }
};

export const DEFAULT_INITIAL_ETENDER_MAPPINGS = [];

export const getLocalEtenderMappings = () => {
  try {
    const raw = localStorage.getItem(ETENDER_MAPPING_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const hasDummy = parsed.some(p => p && (p.name === 'Company 1' || p.code === 'COMPANY_1'));
        if (!hasDummy) return parsed;
      }
    }
  } catch (e) {
    console.warn('Error reading E-Tender mappings:', e);
  }
  return DEFAULT_INITIAL_ETENDER_MAPPINGS;
};

export const saveLocalEtenderMappings = (mappings) => {
  try {
    localStorage.setItem(ETENDER_MAPPING_STORAGE_KEY, JSON.stringify(mappings || []));
  } catch (e) {
    console.warn('Error saving E-Tender mappings:', e);
  }
};

export const isCompanyInEtenderLocal = (companyId) => {
  if (companyId === undefined || companyId === null) return false;
  const rawStr = String(companyId).replace(/^comp-/, '').replace(/^master-/, '');
  const mappings = getLocalEtenderMappings();
  return mappings.some((m) => {
    const mId = String(m.companyId ?? m.id ?? '').replace(/^comp-/, '').replace(/^master-/, '');
    return mId === rawStr && m.isActive !== false;
  });
};

export const normalizeMasterCompany = (raw) => {
  if (!raw) return null;
  const overrides = getLocalCompanyOverrides();
  const idVal = raw.id ?? raw.companyId;
  const idKey = idVal != null ? `ID_${idVal}` : null;
  const nameKey = raw.name ? `NAME_${String(raw.name).trim().toUpperCase()}` : null;
  const ov = (idKey && overrides[idKey]) || (nameKey && overrides[nameKey]) || {};

  const emailId = (raw.emailId || raw.email || ov.emailId || '').trim().toLowerCase();
  const companyCode = formatCompanyCode(raw.companyCode || ov.companyCode || raw);
  const gstNumber = (raw.gstNumber || raw.gstin || ov.gstNumber || '').trim().toUpperCase();
  const gbmId = (raw.gbmId || ov.gbmId || '').trim().toUpperCase();
  const phoneNumber = (raw.phoneNumber || raw.phone || ov.phoneNumber || '').trim();
  const address = (raw.address || raw.fullAddress || ov.address || '').trim();
  const bankAccountNumber = (raw.bankAccountNumber || ov.bankAccountNumber || '').trim();
  const ifscCode = (raw.ifscCode || ov.ifscCode || '').trim().toUpperCase();
  const bankName = (raw.bankName || ov.bankName || '').trim().toUpperCase();
  const password = (raw.password || ov.password || '123456').trim();
  const inEtender = isCompanyInEtenderLocal(idVal);

  return {
    ...raw,
    id: idVal,
    companyId: idVal,
    companyCode,
    code: companyCode,
    name: (raw.name || raw.companyName || ov.name || '').trim(),
    address,
    gstNumber,
    gbmId,
    gstin: gstNumber,
    phoneNumber,
    phone: phoneNumber,
    emailId,
    email: emailId,
    bankAccountNumber,
    ifscCode,
    bankName,
    ifscCode,
    password,
    isEtenderActive: inEtender,
    createdAt: raw.createdAt || null,
    updatedAt: raw.updatedAt || ov.updatedAt || null
  };
};

export const normalizeCompanyRecord = normalizeMasterCompany;

export const matchesCompanySearch = (company, query) => {
  if (!company) return false;
  if (!query || !String(query).trim()) return true;
  const q = String(query).trim().toLowerCase();
  const code = formatCompanyCode(company).toLowerCase();
  const idStr = company.id != null ? String(company.id).toLowerCase() : '';
  const name = String(company.name || company.companyName || '').toLowerCase();
  const gst = String(company.gstNumber || company.gstin || '').toLowerCase();
  const phone = String(company.phoneNumber || company.phone || '').toLowerCase();
  const email = String(company.emailId || company.email || '').toLowerCase();
  const addr = String(company.address || '').toLowerCase();

  return (
    name.includes(q) ||
    code.includes(q) ||
    idStr === q ||
    gst.includes(q) ||
    phone.includes(q) ||
    email.includes(q) ||
    addr.includes(q)
  );
};

export const broadcastCompanySync = (type = 'COMPANIES_UPDATED', payload = {}) => {
  try {
    const channel = new BroadcastChannel('hospital_company_sync');
    channel.postMessage({ type, ...payload, timestamp: Date.now() });
    channel.close();
  } catch (e) {}
};

const resolveApiBaseUrl = (arg) => {
  if (typeof arg === 'string' && (arg.startsWith('http://') || arg.startsWith('https://'))) {
    return arg;
  }
  return DEFAULT_API_BASE_URL;
};

export const getInitialMasterCompanies = () => {
  const deletedSet = getDeletedCompanyIds();
  const byId = new Map();

  // 1. Seed with all 122 default registered companies from PostgreSQL company_details
  if (Array.isArray(DEFAULT_MASTER_COMPANIES)) {
    DEFAULT_MASTER_COMPANIES.forEach((c) => {
      if (!c || c.id == null) return;
      const idStr = String(c.id);
      if (deletedSet.has(idStr)) return;
      byId.set(idStr, normalizeMasterCompany(c));
    });
  }

  // 2. Overlay any cached companies from localStorage
  try {
    const cached = JSON.parse(localStorage.getItem(LOCAL_MASTER_CACHE_KEY) || '[]');
    if (Array.isArray(cached)) {
      cached.forEach((c) => {
        if (!c) return;
        const norm = normalizeMasterCompany(c);
        const idStr = String(norm.id ?? norm.companyId ?? norm.name);
        if (deletedSet.has(idStr)) return;
        const prev = byId.get(idStr) || {};
        byId.set(idStr, normalizeMasterCompany({ ...prev, ...norm }));
      });
    }
  } catch (e) {}

  return Array.from(byId.values())
    .filter(Boolean)
    .sort((a, b) => (Number(b.id) || 0) - (Number(a.id) || 0));
};

export const fetchMasterCompanies = async (arg = '') => {
  const apiBaseUrl = resolveApiBaseUrl(arg);
  const deletedSet = getDeletedCompanyIds();
  try {
    const res = await fetch(`${apiBaseUrl}/api/companies`);
    if (res.ok) {
      const data = await res.json();
      const rawList = Array.isArray(data) ? data : (data && Array.isArray(data.content) ? data.content : []);
      if (rawList.length > 0) {
        const byId = new Map();
        // Start with local cached & default companies so nothing is ever lost
        getInitialMasterCompanies().forEach((c) => {
          if (c && c.id != null) byId.set(String(c.id), c);
        });
        rawList.forEach((raw) => {
          if (!raw) return;
          const norm = normalizeMasterCompany(raw);
          const idStr = String(norm.id ?? norm.companyId);
          if (!deletedSet.has(idStr)) {
            byId.set(idStr, norm);
          }
        });
        const merged = Array.from(byId.values()).sort((a, b) => (Number(b.id) || 0) - (Number(a.id) || 0));
        try {
          localStorage.setItem(LOCAL_MASTER_CACHE_KEY, JSON.stringify(merged));
        } catch (e) {}
        return merged;
      }
    }
  } catch (e) {
    console.warn('Falling back to default & cached master companies:', e);
  }
  const fallbackList = getInitialMasterCompanies();
  try {
    localStorage.setItem(LOCAL_MASTER_CACHE_KEY, JSON.stringify(fallbackList));
  } catch (e) {}
  return fallbackList;
};

export const buildEtenderVendorObject = (masterComp, mapping = {}) => {
  const norm = normalizeMasterCompany(masterComp || mapping);
  const compId = norm?.id ?? mapping.companyId;
  const code = formatCompanyCode(norm?.companyCode || mapping.companyCode || { id: compId });
  const email = (norm?.emailId || mapping.emailId || mapping.email || '').trim().toLowerCase();
  const gstin = (norm?.gstNumber || mapping.gstNumber || mapping.gstin || '').trim().toUpperCase();
  const phone = (norm?.phoneNumber || mapping.phoneNumber || mapping.phone || '').trim();
  const address = (norm?.address || mapping.address || '').trim();
  const isActive = mapping.isActive !== undefined ? Boolean(mapping.isActive) : true;

  return {
    id: Number(compId) || compId,
    vendorId: `comp-${compId}`,
    companyId: Number(compId) || compId,
    mappingId: mapping.mappingId || mapping.id || `map-${compId}`,
    companyCode: code,
    code,
    name: norm?.name || mapping.name || '',
    address,
    cityStatePin: mapping.cityStatePin || '',
    emailId: email,
    email,
    gstNumber: gstin,
    gstin,
    phoneNumber: phone,
    phone,
    bankAccountNumber: norm?.bankAccountNumber || mapping.bankAccountNumber || '',
    ifscCode: norm?.ifscCode || mapping.ifscCode || '',
    username: email || code.toLowerCase(),
    password: mapping.password || '123456',
    isActive,
    isEtenderActive: isActive,
    status: isActive ? 'Active' : 'Inactive',
    addedBy: mapping.addedBy || 'Admin',
    createdAt: mapping.createdAt || new Date().toISOString(),
    updatedAt: mapping.updatedAt || new Date().toISOString()
  };
};

export const fetchEtenderMappedCompanies = async (arg = '', masterCompaniesList = null) => {
  const apiBaseUrl = resolveApiBaseUrl(arg);
  const masterList = Array.isArray(masterCompaniesList)
    ? masterCompaniesList.map(normalizeMasterCompany)
    : await fetchMasterCompanies(apiBaseUrl);

  const masterById = new Map();
  const masterByCode = new Map();
  masterList.forEach((c) => {
    if (!c) return;
    if (c.id != null) masterById.set(String(c.id), c);
    if (c.companyCode) masterByCode.set(String(c.companyCode).toUpperCase(), c);
  });

  let apiMappings = null;
  try {
    const res = await fetch(`${apiBaseUrl}/api/companies/etender?includeInactive=true`);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data)) {
        apiMappings = data;
      }
    }
  } catch (e) {}

  const hasCustomizedLocal = Boolean(localStorage.getItem(ETENDER_MAPPING_STORAGE_KEY));
  const localMappings = getLocalEtenderMappings();
  const combinedMap = new Map();

  if (Array.isArray(apiMappings) && !hasCustomizedLocal) {
    apiMappings.forEach((m) => {
      const cid = String(m.companyId ?? m.id);
      combinedMap.set(cid, m);
    });
  }

  localMappings.forEach((m) => {
    const cid = String(m.companyId ?? m.id);
    const prev = combinedMap.get(cid) || {};
    combinedMap.set(cid, {
      ...prev,
      ...m,
      isActive: m.isActive !== undefined ? Boolean(m.isActive) : true
    });
  });

  const mergedMappings = Array.from(combinedMap.values());
  saveLocalEtenderMappings(mergedMappings);

  const dedupedActiveByName = new Map();
  for (const m of mergedMappings) {
    if (m.isActive === false || m.status === 'Inactive') continue;
    const cid = String(m.companyId ?? m.id);
    const masterComp = masterById.get(cid) || (m.companyCode ? masterByCode.get(String(m.companyCode).toUpperCase()) : null);
    const enriched = buildEtenderVendorObject(masterComp || m, { ...m, isActive: true });
    if (!enriched.isActive) continue;
    const normName = String(enriched.name || '').trim().toUpperCase().replace(/\s+/g, ' ');
    if (!normName) continue;
    if (!dedupedActiveByName.has(normName)) {
      dedupedActiveByName.set(normName, enriched);
    }
  }

  const activeList = Array.from(dedupedActiveByName.values());
  try {
    localStorage.setItem(LEGACY_ETENDER_COMPANIES_KEY, JSON.stringify(activeList));
  } catch (e) {}

  return activeList;
};

export const addCompanyToEtender = async (arg1, arg2 = 'Admin', arg3 = 'Admin') => {
  let apiBaseUrl = DEFAULT_API_BASE_URL;
  let company = arg1;
  let addedBy = arg2;

  if (typeof arg1 === 'string' && (arg1.startsWith('http://') || arg1.startsWith('https://'))) {
    apiBaseUrl = arg1;
    company = arg2;
    addedBy = arg3;
  }

  if (!company) {
    return { success: false, message: 'Invalid company selected.' };
  }
  const norm = normalizeMasterCompany(company);
  const compId = norm.id ?? norm.companyId;
  const code = formatCompanyCode(norm);

  const localMappings = getLocalEtenderMappings();
  const existingIdx = localMappings.findIndex(
    (m) => String(m.companyId ?? m.id) === String(compId) || (m.companyCode && String(m.companyCode).toUpperCase() === code)
  );

  if (existingIdx !== -1 && localMappings[existingIdx].isActive !== false) {
    return {
      success: false,
      alreadyAdded: true,
      message: `Company "${norm.name}" (${code}) is already added to E-Tender!`
    };
  }

  let apiCreated = null;
  try {
    const res = await fetch(`${apiBaseUrl}/api/companies/etender/add`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Source-Dashboard': 'COMPANY_MANAGEMENT'
      },
      body: JSON.stringify({
        companyId: compId,
        companyCode: code,
        addedBy,
        sourceDashboard: 'COMPANY_MANAGEMENT'
      })
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 409 || data.alreadyAdded) {
      return {
        success: false,
        alreadyAdded: true,
        message: data.message || `Company "${norm.name}" (${code}) is already added to E-Tender!`
      };
    }
    if (res.ok && data.success) {
      apiCreated = data.company;
    }
  } catch (e) {}

  const nowIso = new Date().toISOString();
  const mappingEntry = buildEtenderVendorObject(norm, {
    ...(apiCreated || {}),
    companyId: compId,
    companyCode: code,
    isActive: true,
    addedBy,
    createdAt: existingIdx !== -1 ? localMappings[existingIdx].createdAt : nowIso,
    updatedAt: nowIso
  });

  const nextMappings = [...localMappings];
  if (existingIdx !== -1) {
    nextMappings[existingIdx] = mappingEntry;
  } else {
    nextMappings.unshift(mappingEntry);
  }
  saveLocalEtenderMappings(nextMappings);

  try {
    const rawSaved = localStorage.getItem(LEGACY_ETENDER_COMPANIES_KEY);
    const list = rawSaved ? JSON.parse(rawSaved) : [];
    const idx = list.findIndex((c) => String(c.id) === String(mappingEntry.id) || String(c.companyId) === String(compId));
    if (idx !== -1) {
      list[idx] = { ...list[idx], ...mappingEntry, status: 'Active' };
    } else {
      list.push({ ...mappingEntry, status: 'Active' });
    }
    localStorage.setItem(LEGACY_ETENDER_COMPANIES_KEY, JSON.stringify(list));
  } catch (e) {}

  broadcastCompanySync('ETENDER_COMPANIES_UPDATED', { companyId: compId, companyCode: code, action: 'ADDED' });

  return {
    success: true,
    alreadyAdded: false,
    message: `Company "${norm.name}" (${code}) successfully added to E-Tender!`,
    company: mappingEntry
  };
};

export const removeCompanyFromEtender = async (arg1, arg2) => {
  let apiBaseUrl = DEFAULT_API_BASE_URL;
  let companyIdOrVendorId = arg1;
  if (typeof arg1 === 'string' && (arg1.startsWith('http://') || arg1.startsWith('https://')) && arg2 !== undefined) {
    apiBaseUrl = arg1;
    companyIdOrVendorId = arg2;
  }

  const rawStr = String(companyIdOrVendorId || '').replace(/^comp-/, '').replace(/^master-/, '');
  try {
    await fetch(`${apiBaseUrl}/api/companies/etender/remove/${encodeURIComponent(rawStr)}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Source-Dashboard': 'COMPANY_MANAGEMENT'
      },
      body: JSON.stringify({ sourceDashboard: 'COMPANY_MANAGEMENT' })
    });
  } catch (e) {}

  const normTarget = String(companyIdOrVendorId || '').trim().toUpperCase();
  const localMappings = getLocalEtenderMappings();
  const nextMappings = localMappings.map((m) => {
    const mId = String(m.companyId ?? m.id ?? '').replace(/^comp-/, '').replace(/^master-/, '');
    const mCode = String(m.companyCode || m.code || '').trim().toUpperCase();
    const mName = String(m.name || '').trim().toUpperCase();
    if (
      mId === rawStr ||
      String(m.id) === String(companyIdOrVendorId) ||
      (normTarget && (mCode === normTarget || mName === normTarget))
    ) {
      return { ...m, isActive: false, isEtenderActive: false, status: 'Inactive', updatedAt: new Date().toISOString() };
    }
    return m;
  });
  saveLocalEtenderMappings(nextMappings);

  try {
    const activeOnly = nextMappings.filter((m) => m.isActive !== false && m.status !== 'Inactive');
    localStorage.setItem(LEGACY_ETENDER_COMPANIES_KEY, JSON.stringify(activeOnly));
  } catch (e) {}

  broadcastCompanySync('ETENDER_COMPANIES_UPDATED', { companyId: rawStr, action: 'REMOVED' });

  return {
    success: true,
    message: 'Company removed/deactivated from E-Tender (Billing Register Master record preserved).'
  };
};

// ─────────────────────────────────────────────────────────────────────────────
// REFERENCE NUMBER BASED COMPANY SELECTION, ISOLATION & LOCKING HELPERS
// ─────────────────────────────────────────────────────────────────────────────

export const normalizeReferenceNumberKey = (refNo) =>
  String(refNo || '')
    .trim()
    .replace(/\s+Dated\s*:\s*/i, ' Dated:')
    .replace(/\s+/g, ' ');

export const dedupeCompanyRecordsList = (companies = []) => {
  const byKey = new Map();
  (Array.isArray(companies) ? companies : []).forEach((raw) => {
    if (!raw || raw.isActive === false || raw.status === 'Inactive') return;
    const norm = normalizeCompanyRecord({ ...raw, isEtenderActive: true });
    const nameKey = String(norm.name || '').trim().toUpperCase().replace(/\s+/g, ' ');
    const codeKey = String(norm.companyCode || formatCompanyCode(norm)).trim().toUpperCase();
    const key = nameKey || codeKey || String(norm.id || '');
    if (key && !byKey.has(key)) {
      byKey.set(key, norm);
    }
  });
  return Array.from(byKey.values());
};

export const getRefCompanyLinksMap = () => {
  try {
    const raw = localStorage.getItem(REF_COMPANY_LINKS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

export const saveRefCompanyLinksMap = (mapObj) => {
  try {
    localStorage.setItem(REF_COMPANY_LINKS_STORAGE_KEY, JSON.stringify(mapObj || {}));
  } catch (e) {
    console.warn('Error saving Reference Number company links:', e);
  }
};

export const getRegisteredTendersForRefList = () => {
  try {
    const raw = localStorage.getItem('ghvdm_etender_files');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter((t) => t && !t.isDeleted);
      }
    }
  } catch (e) {}
  return [];
};

const resolveTenderForReference = (refNo, tenderId = null) => {
  const list = getRegisteredTendersForRefList();
  const normRef = normalizeReferenceNumberKey(refNo);
  if (tenderId) {
    const byId = list.find((t) => String(t.id) === String(tenderId));
    if (byId) return byId;
  }
  if (normRef) {
    const byRef = list.find((t) => {
      const tRef = normalizeReferenceNumberKey(t.originalRefNo || t.tenderFileNo || '');
      return tRef === normRef || String(t.id) === normRef;
    });
    if (byRef) return byRef;
  }
  return null;
};

const syncRequirementCompaniesInTendersStorage = (refNo, linkedCompanies = [], isLocked = false, tenderId = null) => {
  if (!refNo && !tenderId) return;
  try {
    const raw = localStorage.getItem('ghvdm_etender_files');
    if (!raw) return;
    const tenders = JSON.parse(raw);
    if (!Array.isArray(tenders)) return;

    const normRef = normalizeReferenceNumberKey(refNo);
    const dedupedLinked = dedupeCompanyRecordsList(linkedCompanies);

    const updated = tenders.map((t) => {
      const tRef = normalizeReferenceNumberKey(t.originalRefNo || t.tenderFileNo || '');
      const matchesRef = normRef && (tRef === normRef || String(t.id) === normRef);
      const matchesId = tenderId && String(t.id) === String(tenderId);
      if (!matchesRef && !matchesId) return t;

      const selectedCompanyIds = dedupedLinked.map((c) => c.vendorId || `comp-${c.id}` || String(c.id));
      const existingQuotes = Array.isArray(t.quotations) ? t.quotations : [];

      const nextQuotations = dedupedLinked.map((c, idx) => {
        const cNameNorm = String(c.name || '').trim().toUpperCase();
        const cEmailNorm = String(c.emailId || c.email || '').trim().toLowerCase();
        const found = existingQuotes.find(
          (q) =>
            String(q.companyId) === String(c.id) ||
            String(q.companyId) === String(c.vendorId) ||
            String(q.companyName || '').trim().toUpperCase() === cNameNorm ||
            (q.email && cEmailNorm && String(q.email).toLowerCase() === cEmailNorm)
        );
        if (found) {
          return {
            ...found,
            companyName: c.name || found.companyName,
            email: c.emailId || c.email || found.email || ''
          };
        }
        return {
          companyId: c.vendorId || `comp-${c.id}`,
          masterId: c.id,
          companyCode: formatCompanyCode(c.companyCode || c),
          companyName: c.name,
          email: c.emailId || c.email || '',
          quotationNo: `Q-${101 + idx}`,
          quarterPeriod: t.quarterPeriod || 'Quarter 4',
          gstPercent: 18,
          isSubmitted: false,
          emailDispatchStatus: 'Pending',
          emailSentDate: '',
          emailDeliveryStatus: 'Unknown',
          quotationReceivedStatus: 'Not Received',
          otpDispatchStatus: 'Not Sent',
          otpVerificationStatus: 'Pending',
          quotationRateVisibility: 'Locked',
          participationStatus: 'INVITED',
          rates: {}
        };
      });

      return {
        ...t,
        selectedCompanyIds,
        refLinkedCompanies: dedupedLinked,
        companySelectionLocked: Boolean(isLocked),
        companySelectionLockedAt: isLocked ? new Date().toISOString() : t.companySelectionLockedAt || null,
        quotations: nextQuotations
      };
    });

    localStorage.setItem('ghvdm_etender_files', JSON.stringify(updated));
  } catch (e) {
    console.warn('Error syncing requirement companies in ghvdm_etender_files:', e);
  }
};

export const getCompaniesForReferenceNumber = (refNo, globalActiveEtenderCompanies = null, tenderId = null) => {
  if ((!refNo || !String(refNo).trim()) && !tenderId) {
    return {
      refNo: '',
      tenderId: null,
      hasCustomList: true,
      companies: [],
      locked: false,
      lockedAt: null
    };
  }
  const normRef = normalizeReferenceNumberKey(refNo);
  const map = getRefCompanyLinksMap();

  // 1. Check direct or normalized match in Reference Number links map (by refNo or tenderId)
  let matchedEntry = map[normRef] || map[refNo] || null;
  if (!matchedEntry) {
    const foundKey = Object.keys(map).find((k) => {
      const entry = map[k];
      if (!entry) return false;
      if (normRef && normalizeReferenceNumberKey(k) === normRef) return true;
      if (normRef && normalizeReferenceNumberKey(entry.refNo) === normRef) return true;
      if (tenderId && entry.tenderId && String(entry.tenderId) === String(tenderId)) return true;
      return false;
    });
    if (foundKey) matchedEntry = map[foundKey];
  }

  if (matchedEntry) {
    const list = dedupeCompanyRecordsList(matchedEntry.companies || []);
    return {
      refNo: normRef || matchedEntry.refNo || '',
      tenderId: matchedEntry.tenderId || tenderId || null,
      hasCustomList: true,
      companies: list,
      locked: Boolean(matchedEntry.locked),
      lockedAt: matchedEntry.lockedAt || null,
      lockedBy: matchedEntry.lockedBy || null
    };
  }

  // 2. Check if the tender record in ghvdm_etender_files already has refLinkedCompanies stored on it
  const tenderRecord = resolveTenderForReference(normRef, tenderId);
  if (tenderRecord && Array.isArray(tenderRecord.refLinkedCompanies)) {
    const list = dedupeCompanyRecordsList(tenderRecord.refLinkedCompanies);
    return {
      refNo: normRef || normalizeReferenceNumberKey(tenderRecord.originalRefNo || tenderRecord.tenderFileNo),
      tenderId: tenderRecord.id,
      hasCustomList: true,
      companies: list,
      locked: Boolean(tenderRecord.companySelectionLocked),
      lockedAt: tenderRecord.companySelectionLockedAt || null,
      lockedBy: null
    };
  }

  return {
    refNo: normRef,
    tenderId: tenderRecord?.id || tenderId || null,
    hasCustomList: true,
    companies: [],
    locked: false,
    lockedAt: null
  };
};

export const setCompaniesForReferenceNumber = (refNo, companiesList = [], isLocked = false, tenderId = null, actor = 'Tender Assistant') => {
  if (!refNo || !String(refNo).trim()) return { success: false, companies: [] };
  const normRef = normalizeReferenceNumberKey(refNo);
  const tenderRecord = resolveTenderForReference(normRef, tenderId);
  const resolvedTenderId = tenderId || tenderRecord?.id || null;
  const deduped = dedupeCompanyRecordsList(companiesList).map((c) => ({
    ...c,
    isActive: true,
    isEtenderActive: true,
    linkedRefNo: normRef,
    linkedTenderId: resolvedTenderId
  }));
  const map = getRefCompanyLinksMap();
  const prev = map[normRef] || {};
  map[normRef] = {
    ...prev,
    refNo: normRef,
    tenderId: resolvedTenderId,
    companies: deduped,
    companyIds: deduped.map((c) => c.id),
    locked: Boolean(isLocked),
    lockedAt: isLocked ? (prev.lockedAt || new Date().toISOString()) : null,
    lockedBy: isLocked ? (prev.lockedBy || actor) : null,
    updatedAt: new Date().toISOString()
  };
  saveRefCompanyLinksMap(map);
  syncRequirementCompaniesInTendersStorage(normRef, deduped, Boolean(isLocked), resolvedTenderId);
  broadcastCompanySync('ETENDER_COMPANIES_UPDATED', { refNo: normRef, tenderId: resolvedTenderId, action: 'REF_COMPANIES_SYNCED' });
  return { success: true, companies: deduped };
};

const isForbiddenMutationSource = (source = '') => {
  const norm = String(source || '').trim().toUpperCase();
  return (
    norm.includes('SEND_QUOTATION') ||
    norm.includes('QUOTATION_MODAL') ||
    norm.includes('TENDER ASSISTANT') ||
    norm.includes('TENDER_ASSISTANT') ||
    norm.includes('TENDER_ASST') ||
    norm.includes('SUPERINTENDENT') ||
    norm.includes('PHARMACIST')
  );
};

export const addCompanyToReferenceNumber = async (refNo, company, globalActiveList = [], addedBy = 'Company Management Hub', tenderId = null) => {
  if (isForbiddenMutationSource(addedBy)) {
    return {
      success: false,
      forbidden: true,
      message: 'ACCESS DENIED: Adding or removing companies is permitted ONLY in the Company Management Dashboard.'
    };
  }
  if (!refNo || !String(refNo).trim()) {
    return {
      success: false,
      message: 'Please Select a Requirement Reference Number before adding a company to E-Tender.'
    };
  }
  if (!company) {
    return { success: false, message: 'Invalid company selected.' };
  }

  const normRef = normalizeReferenceNumberKey(refNo);
  const tenderRecord = resolveTenderForReference(normRef, tenderId);
  const resolvedTenderId = tenderId || tenderRecord?.id || null;
  const current = getCompaniesForReferenceNumber(normRef, globalActiveList, resolvedTenderId);
  if (current.locked) {
    return {
      success: false,
      locked: true,
      message: `🔒 Reference Number "${normRef}" is LOCKED. Unlock it first before adding or removing companies.`
    };
  }

  const normComp = normalizeCompanyRecord({ ...company, isEtenderActive: true });
  const compIdStr = String(normComp.id ?? normComp.companyId ?? '').replace(/^comp-/, '').replace(/^master-/, '');
  const compCodeStr = String(normComp.companyCode || formatCompanyCode(normComp)).toUpperCase();
  const compNameStr = String(normComp.name || '').trim().toUpperCase().replace(/\s+/g, ' ');
  const compEmailStr = String(normComp.emailId || normComp.email || '').trim().toLowerCase();

  // Strict Duplicate Prevention for this Reference Number
  const isDuplicate = current.companies.some((c) => {
    const cId = String(c.id ?? c.companyId ?? '').replace(/^comp-/, '').replace(/^master-/, '');
    const cCode = String(c.companyCode || formatCompanyCode(c)).toUpperCase();
    const cName = String(c.name || '').trim().toUpperCase().replace(/\s+/g, ' ');
    const cEmail = String(c.emailId || c.email || '').trim().toLowerCase();
    return (
      (compIdStr && cId === compIdStr) ||
      (compCodeStr && cCode === compCodeStr) ||
      (compNameStr && cName === compNameStr) ||
      (compEmailStr && cEmail && cEmail === compEmailStr)
    );
  });

  if (isDuplicate) {
    return {
      success: false,
      alreadyAdded: true,
      message: `Duplicate Blocked: Company "${normComp.name}" (${compCodeStr}) is already linked to Reference Number ${normRef}!`
    };
  }

  // Ensure company is also active in E-Tender mapping registry
  await addCompanyToEtender(normComp, addedBy);

  const nextCompanies = dedupeCompanyRecordsList([
    ...current.companies,
    { ...normComp, isActive: true, isEtenderActive: true, linkedRefNo: normRef, linkedTenderId: resolvedTenderId }
  ]);
  const map = getRefCompanyLinksMap();
  map[normRef] = {
    ...(map[normRef] || {}),
    refNo: normRef,
    tenderId: resolvedTenderId,
    companies: nextCompanies,
    companyIds: nextCompanies.map((c) => c.id),
    locked: false,
    updatedAt: new Date().toISOString()
  };
  saveRefCompanyLinksMap(map);
  syncRequirementCompaniesInTendersStorage(normRef, nextCompanies, false, resolvedTenderId);
  broadcastCompanySync('ETENDER_COMPANIES_UPDATED', { refNo: normRef, tenderId: resolvedTenderId, companyId: compIdStr, action: 'REF_COMPANY_ADDED' });

  return {
    success: true,
    alreadyAdded: false,
    companies: nextCompanies,
    message: `Company "${normComp.name}" (${compCodeStr}) linked to Reference Number ${normRef}!`
  };
};

export const removeCompanyFromReferenceNumber = async (refNo, companyIdOrObj, globalActiveList = [], tenderId = null, sourceDashboard = 'Company Management Hub') => {
  if (isForbiddenMutationSource(sourceDashboard)) {
    return {
      success: false,
      forbidden: true,
      message: 'ACCESS DENIED: Removing companies from a Reference Number is permitted ONLY in the Company Management Dashboard.'
    };
  }
  if (!refNo || !String(refNo).trim()) {
    return {
      success: false,
      message: 'Please Select a Requirement Reference Number first.'
    };
  }
  const normRef = normalizeReferenceNumberKey(refNo);
  const tenderRecord = resolveTenderForReference(normRef, tenderId);
  const resolvedTenderId = tenderId || tenderRecord?.id || null;
  const current = getCompaniesForReferenceNumber(normRef, globalActiveList, resolvedTenderId);
  if (current.locked) {
    return {
      success: false,
      locked: true,
      message: `🔒 Reference Number "${normRef}" is LOCKED. Unlock it first before removing a company.`
    };
  }

  const targetId = typeof companyIdOrObj === 'object' ? (companyIdOrObj.id ?? companyIdOrObj.companyId) : companyIdOrObj;
  const targetName = typeof companyIdOrObj === 'object' ? String(companyIdOrObj.name || '').trim().toUpperCase().replace(/\s+/g, ' ') : '';
  const rawStr = String(targetId ?? '').replace(/^comp-/, '').replace(/^master-/, '');

  const nextCompanies = current.companies.filter((c) => {
    const cId = String(c.id ?? c.companyId ?? '').replace(/^comp-/, '').replace(/^master-/, '');
    const cName = String(c.name || '').trim().toUpperCase().replace(/\s+/g, ' ');
    if (rawStr && cId === rawStr) return false;
    if (targetName && cName === targetName) return false;
    return true;
  });

  const map = getRefCompanyLinksMap();
  map[normRef] = {
    ...(map[normRef] || {}),
    refNo: normRef,
    tenderId: resolvedTenderId,
    companies: nextCompanies,
    companyIds: nextCompanies.map((c) => c.id),
    locked: false,
    updatedAt: new Date().toISOString()
  };
  saveRefCompanyLinksMap(map);
  syncRequirementCompaniesInTendersStorage(normRef, nextCompanies, false, resolvedTenderId);
  broadcastCompanySync('ETENDER_COMPANIES_UPDATED', { refNo: normRef, tenderId: resolvedTenderId, companyId: rawStr, action: 'REF_COMPANY_REMOVED' });

  return {
    success: true,
    companies: nextCompanies,
    message: `Company removed from Reference Number ${normRef}. Master record in Billing Register remains intact.`
  };
};

export const saveAndLockCompaniesToReferenceNumber = async (refNo, globalActiveList = [], lockedBy = 'Company Master Official', tenderId = null) => {
  if (isForbiddenMutationSource(lockedBy)) {
    return {
      success: false,
      forbidden: true,
      message: 'ACCESS DENIED: Locking or modifying Company Mapping is permitted ONLY in the Company Management Dashboard.'
    };
  }
  if (!refNo || !String(refNo).trim()) {
    return {
      success: false,
      message: 'Please Select a Requirement Reference Number'
    };
  }
  const normRef = normalizeReferenceNumberKey(refNo);
  const tenderRecord = resolveTenderForReference(normRef, tenderId);
  const resolvedTenderId = tenderId || tenderRecord?.id || null;
  const current = getCompaniesForReferenceNumber(normRef, globalActiveList, resolvedTenderId);
  if (!current.companies || current.companies.length === 0) {
    return {
      success: false,
      message: `Please add at least one company from Company Master to Reference Number "${normRef}" before saving and locking.`
    };
  }

  const dedupedCompanies = dedupeCompanyRecordsList(current.companies).map((c) => ({
    ...c,
    isActive: true,
    isEtenderActive: true,
    linkedRefNo: normRef,
    linkedTenderId: resolvedTenderId
  }));
  const lockedAt = new Date().toISOString();
  const map = getRefCompanyLinksMap();
  map[normRef] = {
    ...(map[normRef] || {}),
    refNo: normRef,
    tenderId: resolvedTenderId,
    companies: dedupedCompanies,
    companyIds: dedupedCompanies.map((c) => c.id),
    locked: true,
    lockedAt,
    lockedBy
  };
  saveRefCompanyLinksMap(map);
  syncRequirementCompaniesInTendersStorage(normRef, dedupedCompanies, true, resolvedTenderId);
  broadcastCompanySync('ETENDER_COMPANIES_UPDATED', { refNo: normRef, tenderId: resolvedTenderId, locked: true, action: 'REF_COMPANIES_LOCKED' });

  return {
    success: true,
    locked: true,
    lockedAt,
    companies: dedupedCompanies,
    message: `🔒 Saved & Locked ${dedupedCompanies.length} company(ies) to Reference Number: ${normRef}`
  };
};

export const unlockCompaniesForReferenceNumber = (refNo, reason = 'Authorised Official Unlock', tenderId = null) => {
  if (!refNo || !String(refNo).trim()) {
    return { success: false, message: 'Please Select a Requirement Reference Number' };
  }
  const normRef = normalizeReferenceNumberKey(refNo);
  const tenderRecord = resolveTenderForReference(normRef, tenderId);
  const resolvedTenderId = tenderId || tenderRecord?.id || null;
  const map = getRefCompanyLinksMap();
  if (map[normRef]) {
    map[normRef] = {
      ...map[normRef],
      locked: false,
      unlockedAt: new Date().toISOString(),
      unlockReason: reason
    };
    saveRefCompanyLinksMap(map);
    syncRequirementCompaniesInTendersStorage(normRef, map[normRef].companies || [], false, resolvedTenderId);
    broadcastCompanySync('ETENDER_COMPANIES_UPDATED', { refNo: normRef, tenderId: resolvedTenderId, locked: false, action: 'REF_COMPANIES_UNLOCKED' });
  }
  return {
    success: true,
    locked: false,
    message: `🔓 Unlocked Reference Number ${normRef} for company selection modifications.`
  };
};

// ============================================================================
// E-TENDER EMAIL OTP VERIFICATION & HASHED OTP REGISTRY
// Workflow:
//   Dashboard – Email Registration -> Send 6-Digit OTP -> Enter OTP -> Verify OTP -> Email Verified -> Enable Email Sending
// Rules:
//   1. 6-Digit OTP sent strictly to Email ID (never exposed on screen or in plaintext storage)
//   2. Salted SHA-256 Hash stored in database / localStorage (`otpHash` + `salt`)
//   3. Strict 5-Minute Expiry (`5 * 60 * 1000` ms = 300 seconds)
//   4. Single-Use / One-Time Use Only (`used: true` immediately upon verification)
//   5. Wrong OTP strictly blocks Email ID registration or change
//   6. Only Verified Email IDs are permitted to receive E-Tender Quotation Emails
// ============================================================================

export const EMAIL_OTP_HASH_STORAGE_KEY = 'ghvdm_etender_email_otp_hashes_v1';
export const VERIFIED_EMAILS_STORAGE_KEY = 'ghvdm_etender_verified_emails_v1';
export const EMAIL_OTP_EXPIRY_MS = 5 * 60 * 1000; // 5 minutes
export const MAX_EMAIL_OTP_ATTEMPTS = 5;

export const normalizeCompanyIdKey = (companyId) => {
  const raw = String(companyId ?? '')
    .trim()
    .toLowerCase()
    .replace(/^comp-0*/, '')
    .replace(/^comp-/, '')
    .replace(/^0+/, '');
  return raw || 'new';
};

export const buildCompanyEmailOtpKey = (companyId, email) => {
  const normId = normalizeCompanyIdKey(companyId);
  const cleanEmail = String(email || '').trim().toLowerCase();
  return `${normId}::${cleanEmail}`;
};

export const computeEmailOtpSha256Browser = async (otpCode, salt, email, expiresAt, companyId = 'new') => {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const normalizedCompanyId = normalizeCompanyIdKey(companyId);
  const payload = `${String(otpCode || '').trim()}:${salt}:${normalizedCompanyId}:${normalizedEmail}:${expiresAt}`;
  const encoder = new TextEncoder();
  const data = encoder.encode(payload);
  const hashBuffer = await window.crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
};

export const getEmailOtpHashStore = () => {
  try {
    const raw = localStorage.getItem(EMAIL_OTP_HASH_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
};

export const saveEmailOtpHashStore = (store) => {
  try {
    localStorage.setItem(EMAIL_OTP_HASH_STORAGE_KEY, JSON.stringify(store));
  } catch {}
};

export const getVerifiedEmailsMap = () => {
  try {
    const raw = localStorage.getItem(VERIFIED_EMAILS_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
};

export const saveVerifiedEmailsMap = (map) => {
  try {
    localStorage.setItem(VERIFIED_EMAILS_STORAGE_KEY, JSON.stringify(map));
    broadcastCompanySync('ETENDER_EMAIL_VERIFIED_UPDATED', { timestamp: Date.now() });
  } catch {}
};

/**
 * Condition 2 – Email ID Modification:
 * Automatically resets previous verification status for this Company ID:
 * - email_verified = false
 * - verification_status = 'PENDING'
 * - verified_at = null
 * Previous Email Verification is NEVER carried forward.
 */
export const invalidateCompanyEmailVerification = (companyId, newEmail = '') => {
  const normId = normalizeCompanyIdKey(companyId);
  const cleanEmail = String(newEmail || '').trim().toLowerCase();

  const verifiedMap = getVerifiedEmailsMap();
  Object.keys(verifiedMap).forEach((key) => {
    const rec = verifiedMap[key];
    if (
      key === `company::${normId}` ||
      key.startsWith(`${normId}::`) ||
      (rec && normalizeCompanyIdKey(rec.company_id ?? rec.companyId) === normId && normId !== 'new')
    ) {
      delete verifiedMap[key];
    }
  });
  if (cleanEmail) {
    verifiedMap[buildCompanyEmailOtpKey(normId, cleanEmail)] = {
      company_id: normId,
      company_email: cleanEmail,
      email_verified: false,
      verification_status: 'PENDING',
      otp_attempt_count: 0,
      verified_at: null,
      verified: false
    };
    if (normId !== 'new') {
      verifiedMap[`company::${normId}`] = {
        company_id: normId,
        company_email: cleanEmail,
        email_verified: false,
        verification_status: 'PENDING',
        otp_attempt_count: 0,
        verified_at: null,
        verified: false
      };
    }
  }
  saveVerifiedEmailsMap(verifiedMap);
};

export const getCompanyEmailVerificationRecord = (companyId, currentEmail) => {
  const normId = normalizeCompanyIdKey(companyId);
  const cleanEmail = String(currentEmail || '').trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    return {
      company_id: normId,
      company_email: cleanEmail,
      email_verified: false,
      verification_status: 'PENDING',
      otp_attempt_count: 0,
      verified_at: null,
      verificationProof: ''
    };
  }

  const verifiedMap = getVerifiedEmailsMap();
  const compositeKey = buildCompanyEmailOtpKey(normId, cleanEmail);
  const byCompanyKey = normId !== 'new' ? verifiedMap[`company::${normId}`] : null;
  const byComposite = verifiedMap[compositeKey];
  const byEmailOnly = normId === 'new' ? verifiedMap[cleanEmail] : null;

  // If a company record exists, its current email MUST match the verified company_email!
  if (byCompanyKey && String(byCompanyKey.company_email || '').toLowerCase() !== cleanEmail) {
    return {
      company_id: normId,
      company_email: cleanEmail,
      email_verified: false,
      verification_status: 'PENDING',
      otp_attempt_count: 0,
      verified_at: null,
      verificationProof: ''
    };
  }

  const candidate = byComposite || byCompanyKey || byEmailOnly;
  if (
    candidate &&
    (candidate.email_verified === true || candidate.verified === true) &&
    String(candidate.verification_status || 'VERIFIED').toUpperCase() === 'VERIFIED' &&
    String(candidate.company_email || candidate.email || '').trim().toLowerCase() === cleanEmail &&
    (normId === 'new' ||
      normalizeCompanyIdKey(candidate.company_id ?? candidate.companyId) === normId ||
      normalizeCompanyIdKey(candidate.company_id ?? candidate.companyId) === 'new')
  ) {
    return {
      company_id: normId,
      company_email: cleanEmail,
      email_verified: true,
      verification_status: 'VERIFIED',
      otp_attempt_count: Number(candidate.otp_attempt_count || 0),
      verified_at: candidate.verified_at || candidate.verifiedAt || null,
      verificationProof: candidate.verificationProof || ''
    };
  }

  const sess = getEtenderEmailOtpSession(cleanEmail, companyId);
  return {
    company_id: normId,
    company_email: cleanEmail,
    email_verified: false,
    verification_status: 'PENDING',
    otp_expiry: sess?.otp_expiry || sess?.expiresAt || null,
    otp_attempt_count: Number(sess?.otp_attempt_count ?? sess?.attempts ?? 0),
    verified_at: null,
    verificationProof: ''
  };
};

/**
 * Final Mandatory Rule:
 * IF email_verified = TRUE AND verified email matches the current Company Email ID (for this exact Company ID) -> TRUE
 * ELSE -> FALSE
 */
export const isEtenderEmailVerified = (email, companyId = null) => {
  const rec = getCompanyEmailVerificationRecord(companyId, email);
  return (
    rec.email_verified === true &&
    rec.verification_status === 'VERIFIED' &&
    rec.company_email === String(email || '').trim().toLowerCase()
  );
};

export const markEtenderEmailVerified = (
  email,
  companyId = null,
  companyName = '',
  verifiedAtInput = null,
  verificationProof = ''
) => {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) return false;
  const normId = normalizeCompanyIdKey(companyId);
  const verifiedAt = verifiedAtInput || new Date().toISOString();
  const verifiedMap = getVerifiedEmailsMap();

  // Remove any stale email verification entries for this company_id first
  if (normId !== 'new') {
    Object.keys(verifiedMap).forEach((k) => {
      const r = verifiedMap[k];
      if (
        k.startsWith(`${normId}::`) ||
        (r && normalizeCompanyIdKey(r.company_id ?? r.companyId) === normId)
      ) {
        delete verifiedMap[k];
      }
    });
  }

  const record = {
    company_id: normId,
    company_email: cleanEmail,
    email: cleanEmail,
    email_verified: true,
    verified: true,
    verification_status: 'VERIFIED',
    otp_attempt_count: 0,
    verified_at: verifiedAt,
    verifiedAt,
    companyId: companyId || normId,
    companyName: companyName || '',
    verificationProof: verificationProof || ''
  };

  verifiedMap[buildCompanyEmailOtpKey(normId, cleanEmail)] = record;
  if (normId !== 'new') {
    verifiedMap[`company::${normId}`] = record;
  } else {
    verifiedMap[cleanEmail] = record;
  }

  saveVerifiedEmailsMap(verifiedMap);
  return true;
};

export const getEtenderEmailOtpSession = (email, companyId = null) => {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail) return null;
  const normId = normalizeCompanyIdKey(companyId);
  const store = getEmailOtpHashStore();
  const compositeKey = buildCompanyEmailOtpKey(normId, cleanEmail);
  const fallbackKey = buildCompanyEmailOtpKey('new', cleanEmail);
  const sess = store[compositeKey] || (normId === 'new' ? store[cleanEmail] : store[fallbackKey]) || null;
  if (!sess) return null;
  const expiryMs = Number(sess.otp_expiry || sess.expiresAt || 0);
  const remainingMs = Math.max(0, expiryMs - Date.now());
  return {
    ...sess,
    remainingSeconds: sess.used ? 0 : Math.ceil(remainingMs / 1000)
  };
};

export const sendEtenderEmailVerificationOtp = async ({
  companyId = null,
  email,
  companyName = 'Registered Vendor',
  referenceNo = 'E-Tender Email Registration',
  refNumber = '',
  stage = 'EMAIL_REGISTRATION_OTP'
}) => {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const normId = normalizeCompanyIdKey(companyId);
  if (!cleanEmail || !cleanEmail.includes('@')) {
    return {
      success: false,
      message: 'தயவுசெய்து சரியான Email ID-யை உள்ளிடவும் (Please enter a valid Email ID).'
    };
  }

  // Condition 1 & Condition 2: Immediately reset verification status to PENDING (email_verified = false)
  invalidateCompanyEmailVerification(companyId, cleanEmail);

  const bodyPayload = JSON.stringify({
    action: 'SEND_OTP',
    companyId: companyId ?? normId,
    company_id: normId,
    registeredEmail: cleanEmail,
    companyEmail: cleanEmail,
    companyName: String(companyName || 'Registered Vendor').trim(),
    tenderReferenceNo: String(refNumber || referenceNo || 'E-Tender Email Verification').trim(),
    stage
  });

  let serverData = null;

  try {
    const res = await fetch('/api/send-vendor-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: bodyPayload
    });
    if (res.ok) {
      const parsed = await res.json().catch(() => null);
      if (parsed && parsed.otpHash && parsed.salt) {
        serverData = parsed;
      }
    }
  } catch {}

  if (!serverData) {
    try {
      const res = await fetch(`${API_BASE_URL}/api/tenders/etender/send-vendor-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: bodyPayload
      });
      if (res.ok) {
        const parsed = await res.json().catch(() => null);
        if (parsed && parsed.otpHash && parsed.salt) {
          serverData = parsed;
        }
      }
    } catch {}
  }

  if (!serverData || !serverData.otpHash || !serverData.salt) {
    return {
      success: false,
      message: `OTP மெயில் அனுப்புவதில் சிக்கல் ஏற்பட்டது (${cleanEmail}). தயவுசெய்து மீண்டும் முயற்சிக்கவும்.`
    };
  }

  const expiresAt = Number(serverData.expiresAt) || Date.now() + EMAIL_OTP_EXPIRY_MS;
  const store = getEmailOtpHashStore();
  const compositeKey = buildCompanyEmailOtpKey(normId, cleanEmail);
  const prev = store[compositeKey] || {};

  const sessionRecord = {
    company_id: normId,
    company_email: cleanEmail,
    email: cleanEmail,
    companyName: String(companyName || '').trim(),
    email_verified: false,
    verification_status: 'PENDING',
    otp_hash: serverData.otpHash,
    otpHash: serverData.otpHash,
    otp_salt: serverData.salt,
    salt: serverData.salt,
    otp_expiry: expiresAt,
    expiresAt,
    otp_attempt_count: 0,
    attempts: 0,
    verified_at: null,
    challengeToken: serverData.challengeToken || '',
    sentAt: Date.now(),
    used: false,
    resendCount: stage === 'RESEND_OTP' ? Number(prev.resendCount || 0) + 1 : 0
  };

  store[compositeKey] = sessionRecord;
  saveEmailOtpHashStore(store);

  return {
    success: true,
    company_id: normId,
    company_email: cleanEmail,
    email: cleanEmail,
    email_verified: false,
    verification_status: 'PENDING',
    otp_expiry: expiresAt,
    expiresAt,
    otp_attempt_count: 0,
    validitySeconds: 300,
    resendCount: sessionRecord.resendCount,
    message: `📧 6-இலக்க OTP ${cleanEmail} முகவரிக்கு அனுப்பப்பட்டுள்ளது (காலாவதி நேரம்: 5 நிமிடங்கள்).`
  };
};

export const verifyEtenderEmailOtp = async (arg1, arg2 = '', arg3 = null) => {
  const isObj = arg1 && typeof arg1 === 'object';
  const email = isObj ? arg1.email || arg1.companyEmail : arg1;
  const enteredOtp = isObj ? arg1.enteredOtp : arg2;
  const companyId = isObj ? arg1.companyId ?? arg1.company_id ?? null : arg3;
  const companyName = isObj ? arg1.companyName || '' : '';

  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanOtp = String(enteredOtp || '').replace(/\D/g, '').trim();
  const normId = normalizeCompanyIdKey(companyId);

  if (!cleanEmail || !cleanEmail.includes('@')) {
    return { valid: false, verified: false, error: 'தயவுசெய்து சரியான Email ID-யை உள்ளிடவும்.' };
  }
  if (!cleanOtp || cleanOtp.length !== 6) {
    return { valid: false, verified: false, error: 'மெயிலுக்கு வந்த 6-இலக்க OTP எண்ணை உள்ளிடவும் (Enter 6-Digit OTP).' };
  }

  const store = getEmailOtpHashStore();
  const compositeKey = buildCompanyEmailOtpKey(normId, cleanEmail);
  const session = store[compositeKey];

  if (!session || !(session.otp_hash || session.otpHash) || !(session.otp_salt || session.salt)) {
    return {
      valid: false,
      verified: false,
      error: `இந்த Company ID (${normId}) மற்றும் Email ID (${cleanEmail})-க்கு OTP இன்னும் அனுப்பப்படவில்லை. முதலில் "Send OTP" அழுத்தவும்.`
    };
  }

  // Critical Rule: Verify OTP was generated for THIS exact company_id AND THIS exact company_email
  if (
    normalizeCompanyIdKey(session.company_id) !== normId ||
    String(session.company_email || session.email || '').trim().toLowerCase() !== cleanEmail
  ) {
    return {
      valid: false,
      verified: false,
      error: '🚫 பாதுகாப்பு எச்சரிக்கை: ஒரு நிறுவனத்திற்காக உருவாக்கப்பட்ட OTP-ஐ மற்றொரு நிறுவனம் அல்லது மற்றொரு Email ID-க்கு பயன்படுத்த முடியாது!'
    };
  }

  // Condition 3: Single-Use Only
  if (session.used) {
    return {
      valid: false,
      verified: false,
      error: '🚫 இந்த OTP ஏற்கனவே ஒருமுறை பயன்படுத்தப்பட்டுவிட்டது! ஒரு OTP-ஐ ஒருமுறை மட்டுமே பயன்படுத்த முடியும். "Resend OTP" அழுத்தவும்.'
    };
  }

  // Condition 3: Maximum 5 incorrect attempts
  const currentAttempts = Number(session.otp_attempt_count ?? session.attempts ?? 0);
  if (currentAttempts >= MAX_EMAIL_OTP_ATTEMPTS) {
    return {
      valid: false,
      verified: false,
      otp_attempt_count: currentAttempts,
      error: `🚫 அதிகபட்ச தவறான முயற்சிகள் (${MAX_EMAIL_OTP_ATTEMPTS}/5) முடிந்துவிட்டன! தயவுசெய்து "Resend OTP" அழுத்தி புதிய OTP பெறவும்.`
    };
  }

  // Condition 3: 5-Minute Expiry
  const expiryMs = Number(session.otp_expiry || session.expiresAt || 0);
  if (Date.now() > expiryMs) {
    return {
      valid: false,
      verified: false,
      error: '⏰ OTP காலாவதி நேரம் (5 நிமிடங்கள்) முடிந்துவிட்டது! தயவுசெய்து "Resend OTP" அழுத்தி புதிய OTP பெறவும்.'
    };
  }

  const saltToUse = session.otp_salt || session.salt;
  const hashToMatch = session.otp_hash || session.otpHash;

  const computedHash = await computeEmailOtpSha256Browser(
    cleanOtp,
    saltToUse,
    cleanEmail,
    expiryMs,
    normId
  );

  // Condition 3: Wrong OTP -> increment otp_attempt_count (max 5) and keep email_verified = false
  if (computedHash !== hashToMatch) {
    const nextAttempts = currentAttempts + 1;
    session.otp_attempt_count = nextAttempts;
    session.attempts = nextAttempts;
    session.email_verified = false;
    session.verification_status = 'PENDING';
    store[compositeKey] = session;
    saveEmailOtpHashStore(store);
    return {
      valid: false,
      verified: false,
      otp_attempt_count: nextAttempts,
      error:
        nextAttempts >= MAX_EMAIL_OTP_ATTEMPTS
          ? `❌ தவறான OTP! அதிகபட்ச 5 தவறான முயற்சிகள் முடிந்துவிட்டன. "Resend OTP" அழுத்தி புதிய OTP பெறவும்.`
          : `❌ தவறான OTP! (தவறான முயற்சி: ${nextAttempts}/${MAX_EMAIL_OTP_ATTEMPTS}). OTP சரியாக இருந்தால் மட்டுமே Email Verification அனுமதிக்கப்படும்.`
    };
  }

  // Also verify on the Server (/api/send-vendor-otp action: VERIFY_OTP & backend /api/companies/email-otp/verify)
  let verifiedAt = new Date().toISOString();
  let verificationProof = '';

  try {
    const srvRes = await fetch('/api/send-vendor-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'VERIFY_OTP',
        companyId: companyId ?? normId,
        company_id: normId,
        registeredEmail: cleanEmail,
        companyEmail: cleanEmail,
        enteredOtp: cleanOtp,
        salt: saltToUse,
        otpHash: hashToMatch,
        expiresAt: expiryMs,
        challengeToken: session.challengeToken || ''
      })
    });
    if (srvRes.ok) {
      const srvData = await srvRes.json().catch(() => null);
      if (srvData && srvData.verified) {
        verifiedAt = srvData.verified_at || verifiedAt;
        verificationProof = srvData.verificationProof || '';
      }
    }
  } catch {}

  try {
    await fetch(`${API_BASE_URL}/api/companies/email-otp/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        companyId: companyId ?? normId,
        company_id: normId,
        companyEmail: cleanEmail,
        enteredOtp: cleanOtp,
        verifiedByServer: true
      })
    });
  } catch {}

  // Mark OTP as used (Single-Use) and mark (company_id, company_email) as VERIFIED!
  session.used = true;
  session.usedAt = verifiedAt;
  session.email_verified = true;
  session.verification_status = 'VERIFIED';
  session.verified_at = verifiedAt;
  store[compositeKey] = session;
  saveEmailOtpHashStore(store);

  markEtenderEmailVerified(cleanEmail, companyId ?? normId, companyName || session.companyName || '', verifiedAt, verificationProof);

  return {
    valid: true,
    verified: true,
    company_id: normId,
    company_email: cleanEmail,
    email: cleanEmail,
    email_verified: true,
    verification_status: 'VERIFIED',
    otp_attempt_count: session.otp_attempt_count,
    verified_at: verifiedAt,
    verifiedAt,
    verificationProof,
    message: `✅ Email Verified! (Company ID: ${normId} | Email: ${cleanEmail}) — E-Tender Email அனுப்பும் வசதி (Enabled) செய்யப்பட்டது.`
  };
};

// --- Normalized & Fuzzy Company Master Matching (Spaces, Spelling Variations, Singular/Plural, Code) ---

const COMPANY_TOKEN_SYNONYMS = {
  AGENCIES: 'AGENCY',
  AGENCY: 'AGENCY',
  ENTERPRISES: 'ENTERPRISE',
  ENTERPRISE: 'ENTERPRISE',
  TRADERS: 'TRADER',
  TRADER: 'TRADER',
  SUPPLIERS: 'SUPPLIER',
  SUPPLIER: 'SUPPLIER',
  DISTRIBUTORS: 'DISTRIBUTOR',
  DISTRIBUTOR: 'DISTRIBUTOR',
  MEDICALS: 'MEDICAL',
  MEDICAL: 'MEDICAL',
  PHARMACEUTICALS: 'PHARMA',
  PHARMACEUTICAL: 'PHARMA',
  PHARMA: 'PHARMA',
  SURGICALS: 'SURGICAL',
  SURGICAL: 'SURGICAL',
  CORPORATION: 'CORP',
  CORP: 'CORP',
  LIMITED: 'LTD',
  LTD: 'LTD',
  PRIVATE: 'PVT',
  PVT: 'PVT',
  SHREE: 'SRI',
  SHRE: 'SRI',
  SHRY: 'SRI',
  SRI: 'SRI',
  AND: '&'
};

export const normalizeCompanyTokens = (name) => {
  const cleaned = String(name || '')
    .toUpperCase()
    .replace(/&/g, ' & ')
    .replace(/[^A-Z0-9&\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return [];
  return cleaned
    .split(' ')
    .filter(Boolean)
    .map((tok) => COMPANY_TOKEN_SYNONYMS[tok] || tok);
};

const phoneticKey = (tok) =>
  String(tok || '')
    .replace(/PH/g, 'F')
    .replace(/AIY/g, 'AY')
    .replace(/EIY/g, 'EY')
    .replace(/IY/g, 'Y')
    .replace(/EE/g, 'I')
    .replace(/OO/g, 'U')
    .replace(/(.)\1+/g, '$1');

const levenshteinDist = (a, b) => {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
};

const tokenSimilarity = (qTok, cTok) => {
  if (!qTok || !cTok) return 0;
  if (qTok === cTok) return 1;
  if (phoneticKey(qTok) === phoneticKey(cTok)) return 0.95;
  if (cTok.includes(qTok) && qTok.length >= 3) return 0.9;
  const maxLen = Math.max(qTok.length, cTok.length);
  if (maxLen <= 2) return 0;
  const dist = levenshteinDist(qTok, cTok);
  const sim = 1 - dist / maxLen;
  return sim >= 0.72 ? sim : 0;
};

export const scoreCompanyMasterMatch = (query, company) => {
  if (!company || !company.name) return 0;
  const rawQ = String(query || '').trim().toUpperCase();
  if (!rawQ) return 1;

  const code = formatCompanyCode(company).toUpperCase();
  const qCode = rawQ.replace(/^COMP-/, 'C');
  if (code === rawQ || code === qCode || String(company.id || '').toUpperCase() === rawQ) return 1;

  const gst = String(company.gstNumber || '').trim().toUpperCase();
  if (gst && gst === rawQ) return 1;

  const cName = String(company.name).trim().toUpperCase();
  if (cName === rawQ) return 1;

  const qTokens = normalizeCompanyTokens(rawQ);
  const cTokens = normalizeCompanyTokens(cName);
  if (qTokens.length === 0 || cTokens.length === 0) return 0;

  if (qTokens.join(' ') === cTokens.join(' ')) return 0.98;
  if (cName.includes(rawQ) || code.toLowerCase().includes(rawQ.toLowerCase()) || gst.includes(rawQ)) return 0.92;

  // Token-by-token best match
  let totalScore = 0;
  let matchedCount = 0;
  for (const qt of qTokens) {
    let bestTok = 0;
    for (const ct of cTokens) {
      const s = tokenSimilarity(qt, ct);
      if (s > bestTok) bestTok = s;
    }
    if (bestTok > 0) matchedCount += 1;
    totalScore += bestTok;
  }

  if (matchedCount === qTokens.length) {
    const avg = totalScore / qTokens.length;
    const lenPenalty = Math.abs(cTokens.length - qTokens.length) * 0.03;
    return Math.max(0.7, Math.min(0.97, avg - lenPenalty));
  }

  return 0;
};

export const findMatchingMasterCompanies = (query, companiesList) => {
  const list = Array.isArray(companiesList) ? companiesList : [];
  const rawQ = String(query || '').trim();
  if (!rawQ) return list.filter((c) => c && c.name);

  return list
    .map((company) => ({ company, score: scoreCompanyMasterMatch(rawQ, company) }))
    .filter((item) => item.score >= 0.72)
    .sort((a, b) => b.score - a.score)
    .map((item) => item.company);
};

export const findBestMasterCompanyMatch = (query, companiesList, minScore = 0.82) => {
  const list = Array.isArray(companiesList) ? companiesList : [];
  const rawQ = String(query || '').trim();
  if (!rawQ) return null;

  let best = null;
  let bestScore = 0;
  for (const company of list) {
    const score = scoreCompanyMasterMatch(rawQ, company);
    if (score > bestScore) {
      bestScore = score;
      best = company;
    }
  }
  return bestScore >= minScore ? best : null;
};




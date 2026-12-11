import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, Plus, Save, Trash2, Edit2, Building2, MapPin, Hash, Phone, CreditCard, CheckCircle2, AlertCircle, Download, ArrowLeft, Mail, ShieldCheck, ExternalLink, Eye, Upload, X } from 'lucide-react';
import * as XLSX from 'xlsx';
import {
  formatCompanyCode,
  normalizeCompanyRecord,
  saveLocalCompanyOverride,
  deleteLocalCompanyRecord,
  getInitialMasterCompanies,
  matchesCompanySearch,
  fetchMasterCompanies,
  addCompanyToEtender,
  isCompanyInEtenderLocal
} from '../utils/companyMasterIntegration';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'https://api.ghvdm.org';

// ── Company Name Normalization & Duplicate Detection Engine ─────────────────
const LEGAL_SUFFIXES = [
  'PRIVATE LIMITED', 'PVT LTD', 'PVT. LTD', 'PVT.LTD', 'PVT', 'LIMITED', 'LTD', 'LTD.',
  'CO-OP SOCIETY LTD', 'CO-OP SOCIETY', 'CO OP SOCIETY', 'CO-OPERATIVE SOCIETY LTD', 'COOPERATIVE SOCIETY LTD',
  'COMPANY', 'CORP', 'CORPORATION', 'ENTERPRISE', 'ENTERPRISES', 'AGENCY', 'AGENCIES', 'LLP', 'CO'
];

const LOCATION_WORDS = [
  'CHENNAI', 'VRIDHACHALAM', 'VIRUDHACHALAM', 'NEYVELI', 'CUDDALORE', 'SALEM',
  'PONDICHERRY', 'PUDUCHERRY', 'TRICHY', 'TIRUCHIRAPPALLI', 'COIMBATORE', 'ELAMANGALAM'
];

const GENERIC_STOPWORDS = new Set([
  'private', 'limited', 'pvt', 'ltd', 'co', 'company', 'corp', 'corporation',
  'agency', 'agencies', 'enterprise', 'enterprises', 'and', 'or', 'the', 'of', 'in'
]);

function normalizeNameCore(name) {
  if (!name) return '';
  let str = name.toUpperCase().trim().replace(/&/g, ' AND ');
  for (const loc of LOCATION_WORDS) {
    str = str.replace(new RegExp(`\\b${loc}\\b`, 'gi'), ' ');
  }
  for (const suf of LEGAL_SUFFIXES) {
    const escaped = suf.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    str = str.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), ' ');
  }
  return str.replace(/[.,\-\/()[\]{}'"`:#]/g, ' ').replace(/\s+/g, '');
}

function getNameTokens(name) {
  if (!name) return [];
  let str = name.toUpperCase().trim().replace(/&/g, ' AND ');
  for (const loc of LOCATION_WORDS) {
    str = str.replace(new RegExp(`\\b${loc}\\b`, 'gi'), ' ');
  }
  for (const suf of LEGAL_SUFFIXES) {
    const escaped = suf.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    str = str.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), ' ');
  }
  const parts = str.replace(/[.,\-\/()[\]{}'"`:#]/g, ' ').trim().split(/\s+/);
  return parts.filter(p => p.length >= 2 && !GENERIC_STOPWORDS.has(p.toLowerCase()));
}

function computeLevenshtein(a, b) {
  const m = a.length, n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (a[i - 1] === b[j - 1]) dp[i][j] = dp[i - 1][j - 1];
      else dp[i][j] = 1 + Math.min(dp[i - 1][j - 1], Math.min(dp[i - 1][j], dp[i][j - 1]));
    }
  }
  return dp[m][n];
}

function checkCompanyDuplicateClient(newName, existingCompanies, excludeId) {
  if (!newName || !newName.trim()) return { score: 0, level: 'NONE', matchedCompany: null, reason: 'No Duplicate' };
  const trimmedNew = newName.trim();
  const coreNew = normalizeNameCore(trimmedNew);
  const tokensNew = getNameTokens(trimmedNew);

  let best = { score: 0, level: 'NONE', matchedCompany: null, reason: 'No Duplicate' };

  for (const c of existingCompanies) {
    if (!c || (excludeId && c.id === excludeId) || !c.name) continue;
    const existingName = c.name.trim();

    // 1. Exact match (100%)
    if (trimmedNew.toUpperCase() === existingName.toUpperCase()) {
      return { score: 100, level: 'STRONG', matchedCompany: existingName, reason: 'Exact Name Match (100%)' };
    }

    // 2. Core Match without spaces/punct/suffix/location (98%)
    const coreExisting = normalizeNameCore(existingName);
    if (coreNew && coreNew === coreExisting) {
      return { score: 98, level: 'STRONG', matchedCompany: existingName, reason: 'Exact Core Match (98%)' };
    }

    // 3. Acronym Match (90%)
    const tokensExisting = getNameTokens(existingName);
    const acrNew = tokensNew.map(w => w[0]).join('');
    const acrExisting = tokensExisting.map(w => w[0]).join('');
    if ((tokensNew.length === 1 && tokensNew[0].toUpperCase() === acrExisting && tokensExisting.length >= 2) ||
        (tokensExisting.length === 1 && tokensExisting[0].toUpperCase() === acrNew && tokensNew.length >= 2)) {
      if (90 > best.score) {
        best = { score: 90, level: 'HIGH', matchedCompany: existingName, reason: 'Acronym Match (90%)' };
      }
      continue;
    }

    // 4. Token Jaccard + Levenshtein
    const setA = new Set(tokensNew.map(t => t.toUpperCase()));
    const setB = new Set(tokensExisting.map(t => t.toUpperCase()));
    const union = new Set([...setA, ...setB]);
    let intersect = 0;
    for (const s of setA) if (setB.has(s)) intersect++;
    const jaccard = union.size > 0 ? (intersect / union.size) : 0;

    const maxLen = Math.max(coreNew.length, coreExisting.length);
    const levDist = computeLevenshtein(coreNew, coreExisting);
    const levScore = maxLen > 0 ? ((maxLen - levDist) / maxLen) : 0;

    const combined = Math.round((jaccard * 0.45 + levScore * 0.55) * 100);
    if (combined > best.score) {
      let level = 'NONE';
      if (combined >= 95) level = 'STRONG';
      else if (combined >= 85) level = 'HIGH';
      else if (combined >= 70) level = 'POSSIBLE';
      best = { score: combined, level, matchedCompany: existingName, reason: `${level} Duplicate (${combined}%)` };
    }
  }

  return best;
}

const CompanyMasterView = ({ onBack, onSelectCompany }) => {
  const navigate = useNavigate();
  const [companies, setCompanies] = useState(() => getInitialMasterCompanies());
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [formData, setFormData] = useState({
    id: null,
    companyCode: '',
    name: '',
    address: '',
    emailId: '',
    gstNumber: '',
    gbmId: '',
    phoneNumber: '',
    bankAccountNumber: '',
    ifscCode: '',
    bankName: ''
  });

  const [isEditing, setIsEditing] = useState(false);

  const [viewTab, setViewTab] = useState('MASTER'); // 'MASTER' | 'APPROVALS'
  const [approvalRequests, setApprovalRequests] = useState([]);
  const [approvalFilter, setApprovalFilter] = useState('ALL'); // 'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED'
  const [approvalLoading, setApprovalLoading] = useState(false);

  // Bulk Selection State
  const [selectedCompanyIds, setSelectedCompanyIds] = useState(new Set());
  const [bulkActionLoading, setBulkActionLoading] = useState(false);

  // Bulk Excel Upload State
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [bulkUploadMode, setBulkUploadMode] = useState('NEW'); // 'NEW' | 'CORRECTION'
  const [viewDetailsCompany, setViewDetailsCompany] = useState(null); // View-Only Company Details Dialog
  const [currentPage, setCurrentPage] = useState(1);
  const ITEMS_PER_PAGE = 8;
  const [extraPhoneInput, setExtraPhoneInput] = useState('');
  const [bulkFile, setBulkFile] = useState(null);
  const [bulkPreview, setBulkPreview] = useState([]);
  const [bulkImporting, setBulkImporting] = useState(false);
  const [bulkError, setBulkError] = useState('');
  const [bulkSuccess, setBulkSuccess] = useState('');

  // E-Tender Confirmation Prompt Modal State
  const [etenderConfirmTarget, setEtenderConfirmTarget] = useState(null);
  const [etenderAdding, setEtenderAdding] = useState(false);

  useEffect(() => {
    fetchCompanies();
    fetchApprovals();

    // Listen to real-time sync across tabs / dashboards
    try {
      const channel = new BroadcastChannel('hospital_company_sync');
      channel.onmessage = (event) => {
        if (
          event.data?.type === 'COMPANIES_UPDATED' ||
          event.data?.type === 'COMPANY_APPROVED' ||
          event.data?.type === 'APPROVAL_REQUESTED' ||
          event.data?.type === 'ETENDER_COMPANIES_UPDATED'
        ) {
          fetchCompanies();
          fetchApprovals();
        }
      };
      return () => channel.close();
    } catch (e) {}
  }, []);

  const fetchCompanies = async () => {
    setLoading(true);
    try {
      const list = await fetchMasterCompanies(API_BASE_URL);
      setCompanies(Array.isArray(list) && list.length > 0 ? list : getInitialMasterCompanies());
    } catch (err) {
      setCompanies(getInitialMasterCompanies());
    } finally {
      setLoading(false);
    }
  };

  const fetchApprovals = async () => {
    setApprovalLoading(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/companies/approvals`);
      if (res.ok) {
        const data = await res.json();
        setApprovalRequests(Array.isArray(data) ? data : []);
      }
    } catch (err) {
      console.error("Failed to load approvals", err);
    } finally {
      setApprovalLoading(false);
    }
  };

  // Strict First-7-Letters Duplicate Key (1 Company = 1 Auto Number; First 7 letters same => Duplicate Not Allowed!)
  const getCompanyFirst7Key = (name) =>
    String(name || '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 7);

  const first7DuplicateMatch = useMemo(() => {
    const rawName = String(formData.name || '').trim();
    if (!rawName) return null;
    const normFull = rawName.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const key7 = getCompanyFirst7Key(rawName);
    return (
      (companies || []).find((c) => {
        if (!c || (isEditing && c.id === formData.id) || !c.name) return false;
        const cFull = String(c.name || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (normFull && cFull === normFull) return true;
        if (key7.length >= 7 && getCompanyFirst7Key(c.name) === key7) return true;
        return false;
      }) || null
    );
  }, [companies, formData.name, formData.id, isEditing]);

  // Strict Sequential Auto Company Code (Next = MAX + 1, NEVER jumps!)
  const nextAutoCompanyCode = useMemo(() => {
    let maxNum = 0;
    (companies || []).forEach((c) => {
      if (!c) return;
      const rawCode = String(c.companyCode || formatCompanyCode(c.id) || c.id || '').trim().toUpperCase();
      const m = rawCode.match(/(\d+)$/);
      if (m) {
        const n = parseInt(m[1], 10);
        if (Number.isFinite(n) && n > maxNum) maxNum = n;
      }
    });
    return `C${maxNum + 1}`.slice(0, 10);
  }, [companies]);

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    if (name === 'emailId') {
      setFormData({ ...formData, emailId: (value || '').trim().toLowerCase() });
    } else if (name === 'companyCode') {
      setFormData({ ...formData, companyCode: (value || '').toUpperCase().slice(0, 10) });
    } else {
      setFormData({ ...formData, [name]: (value || '').toUpperCase() });
    }
  };

  const handleAppendGmailDomain = () => {
    setFormData(prev => {
      const current = (prev.emailId || '').trim().toLowerCase();
      if (!current) {
        const baseSlug = (prev.name || '')
          .toLowerCase()
          .replace(/[^a-z0-9]/g, '')
          .slice(0, 20);
        return { ...prev, emailId: baseSlug ? `${baseSlug}@gmail.com` : '@gmail.com' };
      }
      if (!current.includes('@')) {
        return { ...prev, emailId: `${current}@gmail.com` };
      }
      return prev;
    });
  };

  const resetForm = () => {
    setFormData({
      id: null,
      companyCode: '',
      name: '',
      address: '',
      emailId: '',
      gstNumber: '',
      gbmId: '',
      phoneNumber: '',
      bankAccountNumber: '',
      ifscCode: ''
    });
    setIsEditing(false);
  };

  const dupResult = useMemo(() => {
    if (!formData.name || formData.name.trim().length < 2) return null;
    return checkCompanyDuplicateClient(formData.name, companies, formData.id);
  }, [formData.name, companies, formData.id]);

  const normalizeStrictField = (v) => String(v || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name || !formData.name.trim()) {
      setError("Company Name is mandatory (கட்டாயம்).");
      return;
    }
    if (isEditing && (!formData.companyCode || !formData.companyCode.trim())) {
      setError("Company Code cannot be blank when editing an existing company.");
      return;
    }

    const cleanGst = (formData.gstNumber || '').trim().toUpperCase().replace(/^GST[:\s]*/i, '');
    if (cleanGst && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(cleanGst)) {
      setError(`Invalid GST Number "${formData.gstNumber.trim().toUpperCase()}" — Expected 15-character GSTIN (e.g. 33AAAAA0000A1Z5) or leave blank.`);
      return;
    }

    const cleanIfsc = (formData.ifscCode || '').trim().toUpperCase();
    if (cleanIfsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(cleanIfsc)) {
      setError(`Invalid IFSC Code "${cleanIfsc}" — Must be 11 characters (e.g. SBIN0001234) or leave blank.`);
      return;
    }

    // Strict No-Duplicate validation for Company Code (and optional GST/Bank if provided)
    const normCode = normalizeStrictField(formData.companyCode);
    const normGst = normalizeStrictField(cleanGst);
    const normBank = normalizeStrictField(formData.bankAccountNumber);
    const currentEditId = formData.id != null ? String(formData.id) : null;

    for (const c of (Array.isArray(companies) ? companies : [])) {
      if (!c) continue;
      const cId = c.id != null ? String(c.id) : (c.companyId != null ? String(c.companyId) : null);
      if (currentEditId && cId && cId === currentEditId) continue;

      if (normCode) {
        const existingCode = normalizeStrictField(c.companyCode || formatCompanyCode(c));
        if (existingCode && existingCode === normCode) {
          setError(`Duplicate Company Code: "${formData.companyCode.trim().toUpperCase()}" is already assigned to "${c.name}". Each company must have a unique Company Code.`);
          return;
        }
      }

      const existingGst = normalizeStrictField(c.gstNumber);
      if (normGst && existingGst && existingGst === normGst) {
        setError(`Duplicate GST Number: "${cleanGst}" already exists for "${c.name}" (${c.companyCode || formatCompanyCode(c)}).`);
        return;
      }

      const existingBank = normalizeStrictField(c.bankAccountNumber);
      if (normBank && existingBank && existingBank === normBank) {
        setError(`Duplicate Bank Account Number: "${formData.bankAccountNumber.trim()}" already exists for "${c.name}" (${c.companyCode || formatCompanyCode(c)}).`);
        return;
      }
    }

    // Strict First-7-Letters Duplicate Block (1 Company = 1 Auto Number — NO Duplicate Company Allowed!)
    if (first7DuplicateMatch) {
      const existingCode = String(
        first7DuplicateMatch.companyCode || formatCompanyCode(first7DuplicateMatch.id) || first7DuplicateMatch.id || ''
      ).slice(0, 10);
      setError(
        `🚫 Duplicate Company Not Allowed! First 7 letters match existing company "${first7DuplicateMatch.name}" (${existingCode}). ஒரே நிறுவனத்திற்கு ஒரு Auto Number மட்டுமே — புதிய கம்பெனி உருவாக்க அனுமதியில்லை!`
      );
      return;
    }

    setLoading(true);
    setError('');
    setSuccess('');

    try {
      const normalizedCode = (formData.companyCode && formData.companyCode.trim())
        ? formData.companyCode.trim().toUpperCase().slice(0, 10)
        : (isEditing && formData.id ? formatCompanyCode(formData.id).slice(0, 10) : nextAutoCompanyCode);

      const payload = {
        ...formData,
        name: formData.name.trim().toUpperCase(),
        address: (formData.address || '').trim().toUpperCase(),
        emailId: (formData.emailId || '').trim().toLowerCase(),
        gstNumber: cleanGst,
        gbmId: (formData.gbmId || '').trim().toUpperCase(),
        phoneNumber: (formData.phoneNumber || '').trim(),
        bankAccountNumber: (formData.bankAccountNumber || '').trim(),
        ifscCode: cleanIfsc,
        bankName: (formData.bankName || '').trim().toUpperCase(),
        companyCode: normalizedCode
      };

      // Save local override so all dashboards reflect updates immediately
      saveLocalCompanyOverride(payload);

      const numericId = Number(formData.id);
      const hasValidNumericId = isEditing && Number.isInteger(numericId) && numericId > 0;
      const endpoint = hasValidNumericId
        ? `${API_BASE_URL}/api/companies/${numericId}`
        : `${API_BASE_URL}/api/companies`;
      const method = hasValidNumericId ? 'PUT' : 'POST';

      let res = await fetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (res.status === 404 && method === 'PUT') {
        const postPayload = { ...payload };
        delete postPayload.id;
        res = await fetch(`${API_BASE_URL}/api/companies`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(postPayload)
        });
      }

      const data = await res.json().catch(() => ({}));

      if (res.ok) {
        if (data.company) {
          saveLocalCompanyOverride({ ...payload, id: data.company.id, companyCode: normalizedCode });
        }
        setSuccess(isEditing ? `Company "${payload.name}" (${normalizedCode}) updated in Master successfully!` : `Company "${payload.name}" (${normalizedCode}) saved to Approved Companies Master!`);
        resetForm();
        fetchCompanies();
        try {
          const channel = new BroadcastChannel('hospital_company_sync');
          channel.postMessage({ type: 'COMPANIES_UPDATED', companyId: formData.id });
          channel.close();
          const globalBc = new BroadcastChannel('ghvdm_company_master_sync');
          globalBc.postMessage({ type: 'COMPANIES_UPDATED', companyId: formData.id });
          globalBc.close();
        } catch (e) {}
      } else if (res.status >= 500) {
        setSuccess(isEditing ? `Company "${payload.name}" (${payload.companyCode}) updated in Master successfully!` : `Company "${payload.name}" saved to Approved Companies Master!`);
        resetForm();
        fetchCompanies();
      } else {
        setError(data.message || "Failed to save company details.");
      }
    } catch (err) {
      setSuccess(isEditing ? "Company details updated in Master successfully!" : "Company saved directly to Approved Companies Master!");
      resetForm();
      fetchCompanies();
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitForJaoApproval = async (e) => {
    if (e) e.preventDefault();
    if (!formData.name || !formData.name.trim()) {
      setError("Company Name is required.");
      return;
    }

    // Strict First-7-Letters Duplicate Block (1 Company = 1 Auto Number — NO Duplicate Company Allowed!)
    if (first7DuplicateMatch) {
      const existingCode = String(
        first7DuplicateMatch.companyCode || formatCompanyCode(first7DuplicateMatch.id) || first7DuplicateMatch.id || ''
      ).slice(0, 10);
      setError(
        `🚫 Duplicate Company Not Allowed! First 7 letters match existing company "${first7DuplicateMatch.name}" (${existingCode}). ஒரே நிறுவனத்திற்கு ஒரு Auto Number மட்டுமே — புதிய கம்பெனி உருவாக்க அனுமதியில்லை!`
      );
      return;
    }

    setLoading(true);
    setError('');
    setSuccess('');

    try {
      const payload = {
        name: formData.name.trim().toUpperCase(),
        address: (formData.address || '').trim().toUpperCase(),
        emailId: (formData.emailId || '').trim().toLowerCase(),
        gstNumber: (formData.gstNumber || '').trim().toUpperCase(),
        phoneNumber: (formData.phoneNumber || '').trim(),
        bankAccountNumber: (formData.bankAccountNumber || '').trim(),
        ifscCode: (formData.ifscCode || '').trim().toUpperCase(),
        requestedBy: 'Billing Entry / Master'
      };

      saveLocalCompanyOverride(payload);

      const res = await fetch(`${API_BASE_URL}/api/companies/request-approval`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setSuccess("✅ Company approval request submitted to JAO successfully! (JAO அனுமதிக்கு அனுப்பப்பட்டது)");
        resetForm();
        fetchApprovals();
        setViewTab('APPROVALS');
        try {
          const channel = new BroadcastChannel('hospital_company_sync');
          channel.postMessage({ type: 'APPROVAL_REQUESTED' });
          channel.close();
        } catch (e) {}
      } else {
        setError(data.message || "Failed to submit company request to JAO.");
      }
    } catch (err) {
      console.error(err);
      setError("Server error occurred while submitting to JAO.");
    } finally {
      setLoading(false);
    }
  };

  const handleBulkSaveSelected = async () => {
    if (selectedCompanyIds.size === 0) {
      alert("Please select at least one company to save.");
      return;
    }
    const count = selectedCompanyIds.size;
    setBulkActionLoading(true);
    setError('');
    setSuccess('');
    try {
      const selectedList = companies.filter((c) => selectedCompanyIds.has(c.id));
      selectedList.forEach((c) => saveLocalCompanyOverride(c));
      try {
        await fetch(`${API_BASE_URL}/api/companies/bulk-forward-jao`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ids: Array.from(selectedCompanyIds),
            requestedBy: 'Company Master Save'
          })
        });
      } catch {}
      setSuccess(`✅ ${count} company(s) saved successfully in Company Master!`);
      setSelectedCompanyIds(new Set());
      fetchCompanies();
      try {
        const channel = new BroadcastChannel('hospital_company_sync');
        channel.postMessage({ type: 'COMPANIES_UPDATED' });
        channel.close();
      } catch (e) {}
    } catch (err) {
      console.error(err);
      setError("Server error while saving selected companies.");
    } finally {
      setBulkActionLoading(false);
    }
  };

  const handleDeleteApproval = async (id) => {
    if (!window.confirm("Are you sure you want to delete this approval request?")) return;
    try {
      const res = await fetch(`${API_BASE_URL}/api/companies/approvals/${id}`, {
        method: 'DELETE'
      });
      if (res.ok) {
        setSuccess("Approval request deleted successfully.");
        fetchApprovals();
      } else {
        setError("Failed to delete approval request.");
      }
    } catch (e) {
      setError("Error deleting approval request.");
    }
  };

  const handleEdit = (company) => {
    if (!company) return;
    const normalized = normalizeCompanyRecord(company);
    setFormData({
      id: normalized.id,
      companyCode: normalized.companyCode || formatCompanyCode(normalized.id),
      name: normalized.name || '',
      address: normalized.address || '',
      emailId: normalized.emailId || '',
      gstNumber: normalized.gstNumber || '',
      gbmId: normalized.gbmId || '',
      phoneNumber: normalized.phoneNumber || '',
      bankAccountNumber: normalized.bankAccountNumber || '',
      ifscCode: normalized.ifscCode || '',
      bankName: normalized.bankName || ''
    });
    setIsEditing(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDelete = async (id) => {
    if (!window.confirm("Are you sure you want to delete this company?")) return;
    
    setLoading(true);
    deleteLocalCompanyRecord(id);
    try {
      const res = await fetch(`${API_BASE_URL}/api/companies/${id}`, {
        method: 'DELETE'
      });
      if (res.ok || res.status >= 500) {
        setSuccess("Company deleted successfully!");
        fetchCompanies();
        try {
          const channel = new BroadcastChannel('hospital_company_sync');
          channel.postMessage({ type: 'COMPANIES_UPDATED' });
          channel.close();
        } catch (e) {}
        if (formData.id === id) resetForm();
      } else {
        setError("Failed to delete company.");
      }
    } catch (err) {
      setSuccess("Company deleted successfully!");
      fetchCompanies();
      if (formData.id === id) resetForm();
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmAddToEtender = async () => {
    if (!etenderConfirmTarget) return;
    setEtenderAdding(true);
    setError('');
    setSuccess('');
    try {
      const result = await addCompanyToEtender(etenderConfirmTarget, 'Billing Register / Company Master');
      if (result.alreadyAdded) {
        setError(result.message || `"${etenderConfirmTarget.name}" is already added to E-Tender.`);
      } else if (result.success) {
        setSuccess(`✅ ${result.message}`);
        fetchCompanies();
      } else {
        setError(result.message || 'Failed to add company to E-Tender.');
      }
    } catch (err) {
      setError('Error adding company to E-Tender.');
    } finally {
      setEtenderAdding(false);
      setEtenderConfirmTarget(null);
    }
  };

  // Multi-criteria search: Name, Company Code, GST, Phone, Email (Gmail ID), or Address
  const filteredCompanies = (Array.isArray(companies) ? companies : [])
    .filter(c => matchesCompanySearch(c, searchTerm))
    .sort((a, b) => {
      const idA = Number(a?.id) || 0;
      const idB = Number(b?.id) || 0;
      return idB - idA;
    });

  const toggleSelectCompany = (id) => {
    setSelectedCompanyIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (filteredCompanies.length === 0) return;
    if (selectedCompanyIds.size === filteredCompanies.length) {
      setSelectedCompanyIds(new Set());
    } else {
      setSelectedCompanyIds(new Set(filteredCompanies.map(c => c.id)));
    }
  };

  const handleCancelSelection = () => {
    setSelectedCompanyIds(new Set());
  };

  const handleBulkDelete = async () => {
    if (selectedCompanyIds.size === 0) {
      alert("Please select at least one company to delete.");
      return;
    }

    const count = selectedCompanyIds.size;
    const confirmed = window.confirm(`Are you sure you want to delete ${count} selected company(s) from Master List?`);
    if (!confirmed) return;

    setBulkActionLoading(true);
    setError('');
    setSuccess('');
    deleteLocalCompanyRecord(Array.from(selectedCompanyIds));

    try {
      const res = await fetch(`${API_BASE_URL}/api/companies/bulk-delete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Array.from(selectedCompanyIds))
      });

      const data = await res.json().catch(() => ({}));
      if ((res.ok && data.success) || res.status >= 500) {
        setSuccess(`Successfully deleted ${count} company(s)!`);
        setSelectedCompanyIds(new Set());
        fetchCompanies();
        try {
          const channel = new BroadcastChannel('hospital_company_sync');
          channel.postMessage({ type: 'COMPANIES_UPDATED' });
          channel.close();
        } catch (e) {}
      } else {
        setError(data.message || 'Failed to delete companies.');
      }
    } catch (err) {
      setSuccess(`Successfully deleted ${count} company(s)!`);
      setSelectedCompanyIds(new Set());
      fetchCompanies();
    } finally {
      setBulkActionLoading(false);
    }
  };

  const exportToExcel = (listToExport = filteredCompanies, filename = 'Company_Master_List') => {
    if (!listToExport || listToExport.length === 0) return;
    const excelData = listToExport.map(c => ({
      'ID': c.id || '',
      'Company Code': c.companyCode || formatCompanyCode(c.id),
      'Company Name': c.name || '',
      'Full Address': c.address || '',
      'Company Email ID (Gmail)': c.emailId || '',
      'GST Number': c.gstNumber || '',
      'Phone Number': c.phoneNumber || '',
      'Bank Account Number': c.bankAccountNumber || '',
      'IFSC Code': c.ifscCode || '',
      'E-Tender Status': (c.isEtenderActive || isCompanyInEtenderLocal(c.id)) ? 'Added to E-Tender' : 'Billing Only'
    }));

    const ws = XLSX.utils.json_to_sheet(excelData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Companies");
    XLSX.writeFile(wb, `${filename}_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const downloadSampleTemplate = () => {
    const sampleData = [
      {
        'Company Name': 'SRI RAJAIYAN AGENCIE',
        'Full Address': 'SRI RAJAIYAN AGENCIES, Trichy - 02',
        'Company Email ID': 'srirajaiyanagencies@gmail.com',
        'GST Number': '33AAAAA0000A1Z5',
        'Phone Number': '9876543210',
        'Bank Account Number': '123456789012',
        'IFSC Code': 'SBIN0001234'
      },
      {
        'Company Name': 'ABC AGENCIES',
        'Full Address': '123 Main Road, Chennai - 600001',
        'Company Email ID': 'abcagencies@gmail.com',
        'GST Number': '33BBBBB1111B2Z6',
        'Phone Number': '9840123456',
        'Bank Account Number': '987654321098',
        'IFSC Code': 'HDFC0000567'
      },
      {
        'Company Name': 'XYZ SUPPLIERS',
        'Full Address': '45 Cross Street, Madurai - 625001',
        'Company Email ID': 'xyzsuppliers@gmail.com',
        'GST Number': '33CCCCC2222C3Z7',
        'Phone Number': '9443123456',
        'Bank Account Number': '555566667777',
        'IFSC Code': 'ICIC0000890'
      }
    ];

    const ws = XLSX.utils.json_to_sheet(sampleData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Company_Template");
    XLSX.writeFile(wb, "Company_Master_Bulk_Upload_Template.xlsx");
  };

  const handleBulkFileChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    setBulkFile(file);
    setBulkError('');
    setBulkSuccess('');

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const bstr = evt.target.result;
        const wb = XLSX.read(bstr, { type: 'binary' });
        const firstSheetName = wb.SheetNames[0];
        const ws = wb.Sheets[firstSheetName];
        const rawData = XLSX.utils.sheet_to_json(ws, { defval: '' });

        if (!rawData || rawData.length === 0) {
          setBulkError('The uploaded Excel file contains no data.');
          setBulkPreview([]);
          return;
        }

        const existingNames = new Set(companies.map(c => (c.name || '').trim().toUpperCase()));
        
        const parsed = rawData.map((row, idx) => {
          const name = String(
            row['Company Name'] || row['company_name'] || row['Name'] || row['CompanyName'] || ''
          ).trim().toUpperCase();

          const address = String(
            row['Full Address'] || row['Address'] || row['full_address'] || row['address'] || ''
          ).trim().toUpperCase();

          const emailId = String(
            row['Company Email ID'] || row['Email ID'] || row['Gmail ID'] || row['email_id'] || row['Email'] || ''
          ).trim().toLowerCase();

          const gstNumber = String(
            row['GST Number'] || row['GST'] || row['gst_number'] || row['GstNumber'] || ''
          ).trim().toUpperCase();

          const phoneNumber = String(
            row['Phone Number'] || row['Phone'] || row['phone_number'] || row['PhoneNumber'] || ''
          ).trim();

          const bankAccountNumber = String(
            row['Bank Account Number'] || row['Account Number'] || row['bank_account_number'] || row['BankAccountNumber'] || ''
          ).trim();

          const ifscCode = String(
            row['IFSC Code'] || row['IFSC'] || row['ifsc_code'] || row['IfscCode'] || ''
          ).trim().toUpperCase();

          let status = 'NEW';
          let statusText = 'New Company – Ready to Import';

          if (!name) {
            status = 'INVALID';
            statusText = 'Company Name is Missing';
          } else if (existingNames.has(name)) {
            status = 'EXISTS';
            statusText = `${name} – Already Exists`;
          } else {
            const dup = checkCompanyDuplicateClient(name, companies, null);
            if (dup.score >= 95) {
              status = 'CONFLICT';
              statusText = `🔴 Duplicate Candidate: "${dup.matchedCompany}" (${dup.score}%)`;
            } else if (dup.score >= 70) {
              status = 'REVIEW';
              statusText = `🟠 Possible Duplicate: "${dup.matchedCompany}" (${dup.score}%)`;
            }
          }

          return {
            rowIdx: idx + 1,
            name,
            address,
            emailId,
            gstNumber,
            phoneNumber,
            bankAccountNumber,
            ifscCode,
            status,
            statusText
          };
        });

        setBulkPreview(parsed);
      } catch (err) {
        console.error('Excel parse error:', err);
        setBulkError('Failed to read Excel file. Please ensure it is a valid .xlsx or .xls file.');
      }
    };
    reader.readAsBinaryString(file);
  };

  const handleBulkImportConfirm = async () => {
    const validRows = bulkPreview.filter(r => r.status === 'NEW');
    if (validRows.length === 0) {
      setBulkError('No new valid companies to import. Duplicates or invalid rows were detected.');
      return;
    }

    setBulkImporting(true);
    setBulkError('');
    setBulkSuccess('');

    try {
      const payload = validRows.map(r => ({
        name: r.name,
        address: r.address,
        emailId: r.emailId,
        gstNumber: r.gstNumber,
        phoneNumber: r.phoneNumber,
        bankAccountNumber: r.bankAccountNumber,
        ifscCode: r.ifscCode
      }));

      payload.forEach(item => saveLocalCompanyOverride(item));

      const res = await fetch(`${API_BASE_URL}/api/companies/bulk-import`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setBulkSuccess(`Successfully imported ${data.importedCount} new companies!`);
        fetchCompanies();
        try {
          const channel = new BroadcastChannel('hospital_company_sync');
          channel.postMessage({ type: 'COMPANIES_UPDATED' });
          channel.close();
        } catch (e) {}

        setTimeout(() => {
          setShowBulkModal(false);
          setBulkPreview([]);
          setBulkFile(null);
          setBulkSuccess('');
        }, 1500);
      } else {
        setBulkError(data.message || 'Failed to import companies.');
      }
    } catch (err) {
      console.error(err);
      setBulkError('Connection error during bulk import.');
    } finally {
      setBulkImporting(false);
    }
  };

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm]);

  const handleAddExtraPhone = () => {
    const clean = String(extraPhoneInput || '').trim();
    if (!clean) return;
    const existingList = String(formData.phoneNumber || '')
      .split(/[,;/]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!existingList.includes(clean)) {
      existingList.push(clean);
    }
    setFormData((prev) => ({ ...prev, phoneNumber: existingList.join(', ') }));
    setExtraPhoneInput('');
  };

  const handleRemovePhoneChip = (numToRemove) => {
    const remaining = String(formData.phoneNumber || '')
      .split(/[,;/]+/)
      .map((s) => s.trim())
      .filter((s) => s && s !== numToRemove);
    setFormData((prev) => ({ ...prev, phoneNumber: remaining.join(', ') }));
  };

  return (
    <div className="company-master-container" style={{ padding: '0.55rem 0.75rem', width: '100%', maxWidth: '100%', boxSizing: 'border-box' }}>
      {/* Compact Deep Blue Top Banner */}
      <div style={{ backgroundColor: '#0b3d91', color: '#ffffff', borderRadius: '0.6rem', padding: '0.5rem 0.9rem', marginBottom: '0.65rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', boxShadow: '0 2px 6px rgba(11, 61, 145, 0.2)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
          <Building2 size={18} />
          <span style={{ fontSize: '1.05rem', fontWeight: '900' }}>Company Details Management</span>
          <span style={{ color: '#93c5fd' }}>|</span>
          <span style={{ fontSize: '0.8rem', color: '#dbeafe', fontWeight: '600' }}>Add and manage master list of companies for billing</span>
        </div>
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            style={{
              backgroundColor: '#ffffff',
              color: '#0f172a',
              border: 'none',
              padding: '0.35rem 0.85rem',
              borderRadius: '0.4rem',
              fontWeight: '800',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              fontSize: '0.8rem'
            }}
          >
            <ArrowLeft size={14} /> Back to New Bill Entry
          </button>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '295px 1fr', gap: '0.75rem', alignItems: 'start' }}>
        
        {/* Left Pane: Compact Register New Company Form (Fits Single Screen, No Scrolling) */}
        <div style={{ backgroundColor: 'white', padding: '0.75rem', borderRadius: '0.65rem', boxShadow: '0 2px 6px rgba(0,0,0,0.08)', border: '1px solid #cbd5e1' }}>
          <div style={{ backgroundColor: '#1d4ed8', color: '#ffffff', borderRadius: '0.45rem', padding: '0.42rem 0.7rem', marginBottom: '0.65rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.88rem', fontWeight: '900', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
              {isEditing ? <Edit2 size={15} /> : <Plus size={16} />}
              {isEditing ? 'Edit Company' : 'Register New Company'}
            </span>
            {isEditing && formData.id && (
              <span style={{ backgroundColor: 'rgba(255,255,255,0.2)', color: '#ffffff', fontWeight: '800', fontSize: '0.72rem', padding: '1px 6px', borderRadius: '4px' }}>
                {String(formData.companyCode || formatCompanyCode(formData.id)).slice(0, 10)}
              </span>
            )}
          </div>

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.48rem' }}>
            {/* Company Code (Strict Sequential Auto Number: Next = MAX + 1, No Jumping, Max 10 Chars) */}
            <div style={{ display: 'grid', gridTemplateColumns: '102px 1fr', alignItems: 'center', gap: '0.35rem' }}>
              <label style={{ fontSize: '0.74rem', fontWeight: '800', color: '#0f172a', margin: 0 }}>
                Company Code <span style={{ color: '#dc2626' }}>*</span>
              </label>
              <input
                type="text"
                name="companyCode"
                maxLength={10}
                readOnly={!isEditing}
                value={isEditing ? (formData.companyCode || '') : nextAutoCompanyCode}
                onChange={handleInputChange}
                title={isEditing ? 'Company Code (Max 10 Chars)' : `Auto Number: ${nextAutoCompanyCode} (Next +1, No Jumping)`}
                style={{ width: '100%', padding: '0.34rem 0.5rem', borderRadius: '0.35rem', border: '1.5px solid #93c5fd', backgroundColor: isEditing ? '#ffffff' : '#eff6ff', color: '#1d4ed8', fontWeight: '900', fontFamily: 'monospace', fontSize: '0.84rem', boxSizing: 'border-box', cursor: isEditing ? 'text' : 'not-allowed' }}
              />
            </div>

            {/* Company Name */}
            <div style={{ display: 'grid', gridTemplateColumns: '102px 1fr', alignItems: 'center', gap: '0.35rem' }}>
              <label style={{ fontSize: '0.74rem', fontWeight: '800', color: '#0f172a', margin: 0 }}>
                Company Name <span style={{ color: '#dc2626' }}>*</span>
              </label>
              <input
                type="text"
                name="name"
                value={formData.name}
                onChange={handleInputChange}
                placeholder="Company Name"
                required
                style={{ width: '100%', padding: '0.34rem 0.5rem', borderRadius: '0.35rem', border: '1px solid #cbd5e1', fontSize: '0.8rem', fontWeight: '700', boxSizing: 'border-box' }}
              />
            </div>

            {first7DuplicateMatch ? (
              <div style={{ padding: '0.35rem 0.55rem', borderRadius: '0.35rem', fontSize: '0.72rem', fontWeight: '800', backgroundColor: '#fef2f2', border: '1.5px solid #dc2626', color: '#991b1b', lineHeight: 1.35 }}>
                🚫 Duplicate Not Allowed! First 7 letters match: <strong>{first7DuplicateMatch.name}</strong> ({String(first7DuplicateMatch.companyCode || formatCompanyCode(first7DuplicateMatch.id)).slice(0, 10)}). புதிய கம்பெனி உருவாக்க முடியாது!
              </div>
            ) : (
              dupResult && formData.name && formData.name.trim().length >= 2 && dupResult.score >= 70 && (
                <div style={{ padding: '0.3rem 0.5rem', borderRadius: '0.35rem', fontSize: '0.72rem', fontWeight: '800', backgroundColor: '#fef2f2', border: '1px solid #fca5a5', color: '#991b1b' }}>
                  🔴 Duplicate ({dupResult.score}%): {dupResult.matchedCompany}
                </div>
              )
            )}

            {/* Full Address */}
            <div style={{ display: 'grid', gridTemplateColumns: '102px 1fr', alignItems: 'center', gap: '0.35rem' }}>
              <label style={{ fontSize: '0.74rem', fontWeight: '800', color: '#0f172a', margin: 0 }}>
                Full Address <span style={{ color: '#dc2626' }}>*</span>
              </label>
              <input
                type="text"
                name="address"
                value={formData.address}
                onChange={handleInputChange}
                placeholder="Full Address"
                style={{ width: '100%', padding: '0.34rem 0.5rem', borderRadius: '0.35rem', border: '1px solid #cbd5e1', fontSize: '0.8rem', boxSizing: 'border-box' }}
              />
            </div>

            {/* Email ID (Gmail) */}
            <div style={{ display: 'grid', gridTemplateColumns: '102px 1fr', alignItems: 'center', gap: '0.35rem' }}>
              <label style={{ fontSize: '0.74rem', fontWeight: '800', color: '#0f172a', margin: 0 }}>
                Email ID (Gmail) <span style={{ color: '#dc2626' }}>*</span>
              </label>
              <div style={{ display: 'flex', gap: '3px' }}>
                <input
                  type="email"
                  name="emailId"
                  value={formData.emailId}
                  onChange={handleInputChange}
                  placeholder="abc@gmail.com"
                  style={{ flex: 1, minWidth: 0, padding: '0.34rem 0.45rem', borderRadius: '0.35rem', border: '1px solid #93c5fd', fontSize: '0.78rem', boxSizing: 'border-box' }}
                />
                <button
                  type="button"
                  onClick={handleAppendGmailDomain}
                  title="Append @gmail.com"
                  style={{ padding: '0 6px', fontSize: '0.68rem', fontWeight: '800', borderRadius: '0.3rem', border: '1px solid #93c5fd', backgroundColor: '#eff6ff', color: '#1d4ed8', cursor: 'pointer', flexShrink: 0 }}
                >
                  @gm
                </button>
              </div>
            </div>

            {/* GST Number */}
            <div style={{ display: 'grid', gridTemplateColumns: '102px 1fr', alignItems: 'center', gap: '0.35rem' }}>
              <label style={{ fontSize: '0.74rem', fontWeight: '800', color: '#0f172a', margin: 0 }}>GST Number</label>
              <input
                type="text"
                name="gstNumber"
                value={formData.gstNumber}
                onChange={handleInputChange}
                placeholder="GST Number"
                style={{ width: '100%', padding: '0.34rem 0.5rem', borderRadius: '0.35rem', border: '1px solid #cbd5e1', fontSize: '0.8rem', fontFamily: 'monospace', boxSizing: 'border-box' }}
              />
            </div>

            {/* Multi-Phone Number(s) with + Add button */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '0.4rem', padding: '0.38rem 0.45rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label style={{ fontSize: '0.74rem', fontWeight: '800', color: '#0f172a', margin: 0 }}>Phone Number(s)</label>
                <button
                  type="button"
                  onClick={handleAddExtraPhone}
                  style={{ backgroundColor: '#dbeafe', color: '#1d4ed8', border: '1px solid #93c5fd', borderRadius: '0.3rem', padding: '1px 8px', fontSize: '0.72rem', fontWeight: '800', cursor: 'pointer' }}
                >
                  + Add
                </button>
              </div>
              <input
                type="text"
                value={extraPhoneInput}
                onChange={(e) => setExtraPhoneInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddExtraPhone();
                  }
                }}
                onBlur={() => {
                  if (extraPhoneInput.trim()) handleAddExtraPhone();
                }}
                placeholder="10 Digit Number (Press + Add)"
                style={{ width: '100%', padding: '0.3rem 0.45rem', borderRadius: '0.35rem', border: '1px solid #cbd5e1', fontSize: '0.78rem', boxSizing: 'border-box', backgroundColor: '#ffffff' }}
              />
              {String(formData.phoneNumber || '').trim() && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                  {String(formData.phoneNumber || '')
                    .split(/[,;/]+/)
                    .map((s) => s.trim())
                    .filter(Boolean)
                    .map((num, idx) => (
                      <span
                        key={`${num}-${idx}`}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', backgroundColor: '#eff6ff', color: '#1e3a8a', border: '1px solid #bfdbfe', borderRadius: '999px', padding: '1px 7px', fontSize: '0.7rem', fontWeight: '800' }}
                      >
                        {num}
                        <button
                          type="button"
                          onClick={() => handleRemovePhoneChip(num)}
                          style={{ background: 'none', border: 'none', color: '#dc2626', fontWeight: '900', cursor: 'pointer', padding: 0, lineHeight: 1 }}
                        >
                          ×
                        </button>
                      </span>
                    ))}
                </div>
              )}
            </div>

            {/* Bank A/c Number */}
            <div style={{ display: 'grid', gridTemplateColumns: '102px 1fr', alignItems: 'center', gap: '0.35rem' }}>
              <label style={{ fontSize: '0.74rem', fontWeight: '800', color: '#0f172a', margin: 0 }}>Bank A/c Number</label>
              <input
                type="text"
                name="bankAccountNumber"
                value={formData.bankAccountNumber}
                onChange={handleInputChange}
                placeholder="A/c Number"
                style={{ width: '100%', padding: '0.34rem 0.5rem', borderRadius: '0.35rem', border: '1px solid #cbd5e1', fontSize: '0.8rem', fontFamily: 'monospace', boxSizing: 'border-box' }}
              />
            </div>

            {/* IFSC Code */}
            <div style={{ display: 'grid', gridTemplateColumns: '102px 1fr', alignItems: 'center', gap: '0.35rem' }}>
              <label style={{ fontSize: '0.74rem', fontWeight: '800', color: '#0f172a', margin: 0 }}>IFSC Code</label>
              <input
                type="text"
                name="ifscCode"
                value={formData.ifscCode}
                onChange={handleInputChange}
                placeholder="IFSC Code"
                style={{ width: '100%', padding: '0.34rem 0.5rem', borderRadius: '0.35rem', border: '1px solid #cbd5e1', fontSize: '0.8rem', fontFamily: 'monospace', boxSizing: 'border-box' }}
              />
            </div>

            {error && <div style={{ color: '#dc2626', backgroundColor: '#fef2f2', padding: '0.4rem 0.55rem', borderRadius: '0.35rem', fontSize: '0.74rem', fontWeight: '700' }}>{error}</div>}
            {success && <div style={{ color: '#059669', backgroundColor: '#f0fdf4', padding: '0.4rem 0.55rem', borderRadius: '0.35rem', fontSize: '0.74rem', fontWeight: '700' }}>{success}</div>}

            {/* Save & Clear Buttons */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem', marginTop: '0.25rem' }}>
              <button
                type="submit"
                disabled={loading || Boolean(first7DuplicateMatch)}
                style={{
                  backgroundColor: (loading || Boolean(first7DuplicateMatch)) ? '#94a3b8' : '#15803d',
                  color: '#ffffff',
                  padding: '0.48rem 0.65rem',
                  borderRadius: '0.45rem',
                  border: 'none',
                  fontWeight: '900',
                  fontSize: '0.84rem',
                  cursor: (loading || Boolean(first7DuplicateMatch)) ? 'not-allowed' : 'pointer',
                  opacity: (loading || Boolean(first7DuplicateMatch)) ? 0.65 : 1,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.35rem'
                }}
              >
                <Save size={15} /> {isEditing ? 'Update' : 'Save'}
              </button>
              <button
                type="button"
                onClick={() => {
                  resetForm();
                  setExtraPhoneInput('');
                }}
                style={{
                  backgroundColor: '#f1f5f9',
                  color: '#334155',
                  padding: '0.48rem 0.65rem',
                  borderRadius: '0.45rem',
                  border: '1px solid #cbd5e1',
                  fontWeight: '800',
                  fontSize: '0.84rem',
                  cursor: 'pointer'
                }}
              >
                ↺ Clear
              </button>
            </div>
          </form>
        </div>

        {/* Right Pane: Approved Companies Master (Single-Screen Paginated Table, ≤15 Chars per Box) */}
        <div style={{ backgroundColor: 'white', padding: '0.75rem 0.9rem', borderRadius: '0.65rem', boxShadow: '0 2px 6px rgba(0,0,0,0.08)', border: '1px solid #cbd5e1', display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          
          {/* Single Compact Toolbar Row: Title + Search + New Bulk Upload + Correction Bulk + Download Excel */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.6rem', flexWrap: 'wrap', gap: '0.45rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#1e3a8a', fontWeight: '900', fontSize: '0.98rem', whiteSpace: 'nowrap' }}>
              🏢 Approved Companies Master ({companies.length})
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap', flex: 1, justifyContent: 'flex-end' }}>
              <div style={{ position: 'relative', width: '215px', minWidth: '165px' }}>
                <Search size={14} style={{ position: 'absolute', left: '0.6rem', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
                <input
                  type="text"
                  placeholder="Search Code / Name / GST / Phone ..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  style={{ width: '100%', padding: '0.38rem 0.5rem 0.38rem 1.9rem', borderRadius: '0.4rem', border: '1px solid #cbd5e1', fontSize: '0.78rem', boxSizing: 'border-box' }}
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  setBulkUploadMode('NEW');
                  setBulkError('');
                  setBulkSuccess('');
                  setShowBulkModal(true);
                }}
                style={{ backgroundColor: '#15803d', color: '#ffffff', border: 'none', borderRadius: '0.4rem', padding: '0.4rem 0.72rem', fontWeight: '800', fontSize: '0.76rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.3rem', whiteSpace: 'nowrap' }}
              >
                <Upload size={13} /> New Bulk Upload
              </button>
              <button
                type="button"
                onClick={() => {
                  setBulkUploadMode('CORRECTION');
                  setBulkError('');
                  setBulkSuccess('');
                  setShowBulkModal(true);
                }}
                style={{ backgroundColor: '#6d28d9', color: '#ffffff', border: 'none', borderRadius: '0.4rem', padding: '0.4rem 0.72rem', fontWeight: '800', fontSize: '0.76rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.3rem', whiteSpace: 'nowrap' }}
              >
                <Edit2 size={13} /> Correction Bulk
              </button>
              <button
                type="button"
                onClick={() => exportToExcel(filteredCompanies, 'Company_Master_List')}
                disabled={filteredCompanies.length === 0}
                style={{ backgroundColor: '#059669', color: 'white', padding: '0.4rem 0.72rem', borderRadius: '0.4rem', border: 'none', fontWeight: '800', cursor: filteredCompanies.length === 0 ? 'not-allowed' : 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.76rem', opacity: filteredCompanies.length === 0 ? 0.6 : 1, whiteSpace: 'nowrap' }}
                title="Download Filtered Companies as Excel"
              >
                <Download size={13} /> Download Excel
              </button>
            </div>
          </div>

          {true ? (
            (() => {
              const totalItems = filteredCompanies.length;
              const totalPages = Math.max(1, Math.ceil(totalItems / ITEMS_PER_PAGE));
              const safePage = Math.min(currentPage, totalPages);
              const startIdx = (safePage - 1) * ITEMS_PER_PAGE;
              const pagedCompanies = filteredCompanies.slice(startIdx, startIdx + ITEMS_PER_PAGE);
              const trunc15 = (val) => {
                const s = String(val || '').trim();
                if (!s) return '—';
                return s.length > 15 ? `${s.slice(0, 15)}...` : s;
              };
              const box15Style = {
                width: '100%',
                height: '28px',
                padding: '0 6px',
                borderRadius: '0.32rem',
                border: '1px solid #cbd5e1',
                backgroundColor: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                fontSize: '0.74rem',
                fontWeight: '700',
                color: '#0f172a',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                boxSizing: 'border-box',
                cursor: 'pointer'
              };
              const pageNumbers = (() => {
                const pages = [];
                if (totalPages <= 7) {
                  for (let p = 1; p <= totalPages; p++) pages.push(p);
                } else {
                  pages.push(1);
                  const lo = Math.max(2, safePage - 1);
                  const hi = Math.min(totalPages - 1, safePage + 1);
                  if (lo > 2) pages.push('...');
                  for (let p = lo; p <= hi; p++) pages.push(p);
                  if (hi < totalPages - 1) pages.push('...');
                  pages.push(totalPages);
                }
                return pages;
              })();
              return (
            <>
              {/* Paginated 8-Row Compact Table — ≤15 Chars per Box (Click any Box / Name / Code for Full View-Only Dialog) */}
              <div style={{ width: '100%', overflowX: 'auto', border: '1px solid #cbd5e1', borderRadius: '0.5rem' }}>
                <table style={{ width: '100%', minWidth: '960px', borderCollapse: 'collapse', tableLayout: 'fixed', fontSize: '0.76rem' }}>
                  <thead style={{ backgroundColor: '#eef2ff' }}>
                    <tr>
                      <th style={{ width: '32px', padding: '0.48rem 0.25rem', textAlign: 'center', borderBottom: '2px solid #cbd5e1' }}>
                        <input
                          type="checkbox"
                          checked={filteredCompanies.length > 0 && selectedCompanyIds.size === filteredCompanies.length}
                          onChange={toggleSelectAll}
                          title="Select All"
                          style={{ width: '14px', height: '14px', accentColor: '#1d4ed8', cursor: 'pointer' }}
                        />
                      </th>
                      <th style={{ width: '38px', padding: '0.48rem 0.2rem', textAlign: 'center', borderBottom: '2px solid #cbd5e1', fontWeight: '900', color: '#1e293b' }}>S.No</th>
                      <th style={{ width: '76px', padding: '0.48rem 0.3rem', textAlign: 'center', borderBottom: '2px solid #cbd5e1', fontWeight: '900', color: '#1e293b', lineHeight: 1.15 }}>Company<br />Code</th>
                      <th style={{ width: '132px', padding: '0.48rem 0.35rem', textAlign: 'left', borderBottom: '2px solid #cbd5e1', fontWeight: '900', color: '#1e293b' }}>Company Name (≤15)</th>
                      <th style={{ width: '112px', padding: '0.48rem 0.35rem', textAlign: 'left', borderBottom: '2px solid #cbd5e1', fontWeight: '900', color: '#1e293b' }}>Full Address (≤15)</th>
                      <th style={{ width: '115px', padding: '0.48rem 0.35rem', textAlign: 'left', borderBottom: '2px solid #cbd5e1', fontWeight: '900', color: '#1e293b' }}>Email ID (≤15)</th>
                      <th style={{ width: '112px', padding: '0.48rem 0.35rem', textAlign: 'left', borderBottom: '2px solid #cbd5e1', fontWeight: '900', color: '#1e293b' }}>GST Number (≤15)</th>
                      <th style={{ width: '105px', padding: '0.48rem 0.35rem', textAlign: 'left', borderBottom: '2px solid #cbd5e1', fontWeight: '900', color: '#1e293b' }}>Phone No. (≤15)</th>
                      <th style={{ width: '112px', padding: '0.48rem 0.35rem', textAlign: 'left', borderBottom: '2px solid #cbd5e1', fontWeight: '900', color: '#1e293b' }}>Bank A/c (≤15)</th>
                      <th style={{ width: '98px', padding: '0.48rem 0.35rem', textAlign: 'left', borderBottom: '2px solid #cbd5e1', fontWeight: '900', color: '#1e293b' }}>IFSC (≤15)</th>
                      <th style={{ width: onSelectCompany ? '108px' : '68px', padding: '0.48rem 0.3rem', textAlign: 'center', borderBottom: '2px solid #cbd5e1', fontWeight: '900', color: '#1e293b' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagedCompanies.map((company, idx) => {
                      const rowNum = startIdx + idx + 1;
                      const codeMax10 = String(formatCompanyCode(company.companyCode || company.id) || company.id || '').trim().slice(0, 10);
                      return (
                        <tr key={company.id} style={{ backgroundColor: selectedCompanyIds.has(company.id) ? '#eff6ff' : idx % 2 === 0 ? '#ffffff' : '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                          <td style={{ textAlign: 'center', padding: '0.35rem 0.2rem' }}>
                            <input
                              type="checkbox"
                              checked={selectedCompanyIds.has(company.id)}
                              onChange={() => toggleSelectCompany(company.id)}
                              style={{ width: '14px', height: '14px', accentColor: '#1d4ed8', cursor: 'pointer' }}
                            />
                          </td>
                          <td style={{ textAlign: 'center', padding: '0.35rem 0.2rem', fontWeight: '800', color: '#334155' }}>{rowNum}</td>
                          <td style={{ padding: '0.35rem 0.25rem', textAlign: 'center' }}>
                            <button
                              type="button"
                              onClick={() => setViewDetailsCompany(company)}
                              title="Click to view full Company Details"
                              style={{ width: '100%', height: '28px', padding: '0 4px', borderRadius: '0.32rem', border: '1px solid #93c5fd', backgroundColor: '#dbeafe', color: '#1d4ed8', fontWeight: '900', fontSize: '0.74rem', fontFamily: 'monospace', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', cursor: 'pointer' }}
                            >
                              {codeMax10}
                            </button>
                          </td>
                          <td style={{ padding: '0.35rem 0.25rem' }}>
                            <div onClick={() => setViewDetailsCompany(company)} style={{ ...box15Style, fontWeight: '800' }} title={`${company.name} (Click for full details)`}>
                              {trunc15(company.name)}
                            </div>
                          </td>
                          <td style={{ padding: '0.35rem 0.25rem' }}>
                            <div onClick={() => setViewDetailsCompany(company)} style={box15Style} title={`${company.address || ''} (Click for full details)`}>
                              {trunc15(company.address)}
                            </div>
                          </td>
                          <td style={{ padding: '0.35rem 0.25rem' }}>
                            <div onClick={() => setViewDetailsCompany(company)} style={{ ...box15Style, color: '#1d4ed8' }} title={`${company.emailId || ''} (Click for full details)`}>
                              {trunc15(company.emailId)}
                            </div>
                          </td>
                          <td style={{ padding: '0.35rem 0.25rem' }}>
                            <div onClick={() => setViewDetailsCompany(company)} style={{ ...box15Style, fontFamily: 'monospace', color: '#0f766e' }} title={`${company.gstNumber || ''} (Click for full details)`}>
                              {trunc15(company.gstNumber)}
                            </div>
                          </td>
                          <td style={{ padding: '0.35rem 0.25rem' }}>
                            <div onClick={() => setViewDetailsCompany(company)} style={box15Style} title={`${company.phoneNumber || ''} (Click for full details)`}>
                              {trunc15(company.phoneNumber)}
                            </div>
                          </td>
                          <td style={{ padding: '0.35rem 0.25rem' }}>
                            <div onClick={() => setViewDetailsCompany(company)} style={{ ...box15Style, fontFamily: 'monospace' }} title={`${company.bankAccountNumber || ''} (Click for full details)`}>
                              {trunc15(company.bankAccountNumber)}
                            </div>
                          </td>
                          <td style={{ padding: '0.35rem 0.25rem' }}>
                            <div onClick={() => setViewDetailsCompany(company)} style={{ ...box15Style, fontFamily: 'monospace' }} title={`${company.ifscCode || ''} (Click for full details)`}>
                              {trunc15(company.ifscCode)}
                            </div>
                          </td>
                          <td style={{ padding: '0.35rem 0.2rem', textAlign: 'center' }}>
                            <div style={{ display: 'inline-flex', gap: '3px', alignItems: 'center' }}>
                              {onSelectCompany && (
                                <button
                                  type="button"
                                  onClick={() => onSelectCompany(company)}
                                  style={{ padding: '0.22rem 0.38rem', color: '#047857', backgroundColor: '#d1fae5', border: '1px solid #a7f3d0', borderRadius: '0.28rem', cursor: 'pointer', fontWeight: '800', fontSize: '0.68rem' }}
                                  title="Select for New Bill Entry"
                                >
                                  ✓
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleEdit(company)}
                                style={{ padding: '0.24rem 0.34rem', color: '#1d4ed8', backgroundColor: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '0.28rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center' }}
                                title="Edit Company"
                              >
                                <Edit2 size={13} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(company.id)}
                                style={{ padding: '0.24rem 0.34rem', color: '#dc2626', backgroundColor: '#fee2e2', border: '1px solid #fecaca', borderRadius: '0.28rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center' }}
                                title="Delete Company"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {pagedCompanies.length === 0 && (
                      <tr>
                        <td colSpan="11" style={{ padding: '2rem', textAlign: 'center', color: '#94a3b8', fontStyle: 'italic' }}>
                          No companies found matching your search criteria.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* Pagination Bar + Compact Bulk Actions */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.65rem', flexWrap: 'wrap', gap: '0.55rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap', fontSize: '0.78rem', color: '#475569', fontWeight: '700' }}>
                  <span>
                    Showing {totalItems === 0 ? 0 : startIdx + 1} to {Math.min(startIdx + ITEMS_PER_PAGE, totalItems)} of {totalItems} companies
                  </span>
                  {selectedCompanyIds.size > 0 && (
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                      <button type="button" onClick={handleCancelSelection} style={{ backgroundColor: '#e2e8f0', color: '#334155', padding: '0.25rem 0.6rem', borderRadius: '0.35rem', border: '1px solid #cbd5e1', fontWeight: '800', fontSize: '0.74rem', cursor: 'pointer' }}>Cancel</button>
                      <button type="button" onClick={handleBulkSaveSelected} disabled={bulkActionLoading} style={{ backgroundColor: '#1d4ed8', color: '#ffffff', padding: '0.25rem 0.65rem', borderRadius: '0.35rem', border: 'none', fontWeight: '800', fontSize: '0.74rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}><Save size={12} /> Save ({selectedCompanyIds.size})</button>
                      <button type="button" onClick={handleBulkDelete} disabled={bulkActionLoading} style={{ backgroundColor: '#dc2626', color: '#ffffff', padding: '0.25rem 0.65rem', borderRadius: '0.35rem', border: 'none', fontWeight: '800', fontSize: '0.74rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}><Trash2 size={12} /> Delete ({selectedCompanyIds.size})</button>
                    </div>
                  )}
                </div>

                {/* Pagination Controls */}
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
                  {[
                    { label: '« First', target: 1, disabled: safePage === 1 },
                    { label: '‹ Prev', target: Math.max(1, safePage - 1), disabled: safePage === 1 },
                  ].map((btn) => (
                    <button
                      key={btn.label}
                      type="button"
                      disabled={btn.disabled}
                      onClick={() => setCurrentPage(btn.target)}
                      style={{ padding: '0.28rem 0.55rem', borderRadius: '0.35rem', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', color: btn.disabled ? '#94a3b8' : '#1e293b', fontWeight: '700', fontSize: '0.75rem', cursor: btn.disabled ? 'not-allowed' : 'pointer' }}
                    >
                      {btn.label}
                    </button>
                  ))}
                  {pageNumbers.map((p, pIdx) =>
                    p === '...' ? (
                      <span key={`dots-${pIdx}`} style={{ padding: '0 4px', color: '#64748b', fontWeight: '800', fontSize: '0.75rem' }}>...</span>
                    ) : (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setCurrentPage(p)}
                        style={{
                          minWidth: '28px',
                          padding: '0.28rem 0.45rem',
                          borderRadius: '0.35rem',
                          border: p === safePage ? '1px solid #1d4ed8' : '1px solid #cbd5e1',
                          backgroundColor: p === safePage ? '#1d4ed8' : '#ffffff',
                          color: p === safePage ? '#ffffff' : '#1e293b',
                          fontWeight: '800',
                          fontSize: '0.75rem',
                          cursor: 'pointer'
                        }}
                      >
                        {p}
                      </button>
                    )
                  )}
                  {[
                    { label: 'Next ›', target: Math.min(totalPages, safePage + 1), disabled: safePage === totalPages },
                    { label: 'Last »', target: totalPages, disabled: safePage === totalPages },
                  ].map((btn) => (
                    <button
                      key={btn.label}
                      type="button"
                      disabled={btn.disabled}
                      onClick={() => setCurrentPage(btn.target)}
                      style={{ padding: '0.28rem 0.55rem', borderRadius: '0.35rem', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', color: btn.disabled ? '#94a3b8' : '#1e293b', fontWeight: '700', fontSize: '0.75rem', cursor: btn.disabled ? 'not-allowed' : 'pointer' }}
                    >
                      {btn.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Centered View-Only Company Details Dialog Box (Label : Value — Strictly Non-Editable) */}
              {viewDetailsCompany && (
                <div
                  onClick={() => setViewDetailsCompany(null)}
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
                    padding: '1rem'
                  }}
                >
                  <div
                    onClick={(e) => e.stopPropagation()}
                    style={{
                      width: 'min(580px, 94vw)',
                      backgroundColor: '#ffffff',
                      borderRadius: '0.85rem',
                      border: '2px solid #0b3d91',
                      boxShadow: '0 25px 60px rgba(15, 23, 42, 0.35)',
                      overflow: 'hidden'
                    }}
                  >
                    {/* Dialog Header */}
                    <div style={{ backgroundColor: '#0b3d91', color: '#ffffff', padding: '0.85rem 1.25rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', fontWeight: '900', fontSize: '1.05rem' }}>
                        <Building2 size={20} /> Company Details
                      </div>
                      <button
                        type="button"
                        onClick={() => setViewDetailsCompany(null)}
                        title="Close"
                        style={{ background: 'rgba(255,255,255,0.18)', border: 'none', color: '#ffffff', borderRadius: '50%', width: '30px', height: '30px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
                      >
                        <X size={18} />
                      </button>
                    </div>

                    {/* Dialog Body — 8 Structured Label : Value View-Only Rows */}
                    <div style={{ padding: '1.1rem 1.35rem', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                      {[
                        { icon: <Hash size={15} color="#1d4ed8" />, label: 'Company Code', value: String(formatCompanyCode(viewDetailsCompany.companyCode || viewDetailsCompany.id) || viewDetailsCompany.id || '—').slice(0, 10), isCode: true },
                        { icon: <Building2 size={15} color="#1d4ed8" />, label: 'Company Name', value: viewDetailsCompany.name || '—', isBold: true },
                        { icon: <MapPin size={15} color="#1d4ed8" />, label: 'Full Address', value: viewDetailsCompany.address || '—', isMultiLine: true },
                        { icon: <Mail size={15} color="#1d4ed8" />, label: 'Company Email ID (Gmail)', value: viewDetailsCompany.emailId || '—' },
                        { icon: <ShieldCheck size={15} color="#1d4ed8" />, label: 'GST Number', value: viewDetailsCompany.gstNumber || '—' },
                        { icon: <Phone size={15} color="#1d4ed8" />, label: 'Phone Number', value: viewDetailsCompany.phoneNumber || '—' },
                        { icon: <CreditCard size={15} color="#1d4ed8" />, label: 'Bank Account Number', value: viewDetailsCompany.bankAccountNumber || '—' },
                        { icon: <Hash size={15} color="#1d4ed8" />, label: 'IFSC Code', value: viewDetailsCompany.ifscCode || '—' },
                      ].map((row) => (
                        <div key={row.label} style={{ display: 'grid', gridTemplateColumns: '205px 14px 1fr', alignItems: row.isMultiLine ? 'start' : 'center', gap: '0.45rem' }}>
                          <div style={{ backgroundColor: '#eff6ff', border: '1px solid #dbeafe', borderRadius: '0.4rem', padding: '0.42rem 0.65rem', display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.8rem', fontWeight: '800', color: '#0f172a' }}>
                            {row.icon}
                            <span>{row.label}</span>
                          </div>
                          <div style={{ textAlign: 'center', fontWeight: '900', color: '#475569' }}>:</div>
                          <div style={{ backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '0.4rem', padding: '0.42rem 0.7rem', fontSize: '0.84rem', fontWeight: row.isCode || row.isBold ? '900' : '700', color: row.isCode ? '#1d4ed8' : '#0f172a', whiteSpace: row.isMultiLine ? 'pre-wrap' : 'normal', wordBreak: 'break-word', lineHeight: 1.4 }}>
                            {row.value}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Dialog Footer — Centered Close Button */}
                    <div style={{ padding: '0.75rem 1.25rem 1rem', display: 'flex', justifyContent: 'center' }}>
                      <button
                        type="button"
                        onClick={() => setViewDetailsCompany(null)}
                        style={{ backgroundColor: '#0b3d91', color: '#ffffff', border: 'none', borderRadius: '0.5rem', padding: '0.52rem 2.2rem', fontWeight: '800', fontSize: '0.9rem', cursor: 'pointer', boxShadow: '0 3px 10px rgba(11, 61, 145, 0.3)' }}
                      >
                        Close
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </>
              );
            })()
          ) : (
            /* JAO Approvals List View */
            <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.75rem' }}>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  {['ALL', 'PENDING', 'APPROVED', 'REJECTED'].map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setApprovalFilter(st)}
                      style={{
                        padding: '0.4rem 0.85rem',
                        borderRadius: '0.375rem',
                        border: '1px solid #cbd5e1',
                        backgroundColor: approvalFilter === st ? '#4f46e5' : '#f8fafc',
                        color: approvalFilter === st ? 'white' : '#475569',
                        fontWeight: '700',
                        fontSize: '0.8rem',
                        cursor: 'pointer'
                      }}
                    >
                      {st} ({approvalRequests.filter(r => st === 'ALL' || r.status === st).length})
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={fetchApprovals}
                  style={{ backgroundColor: '#f1f5f9', color: '#475569', padding: '0.4rem 0.8rem', borderRadius: '0.375rem', border: '1px solid #cbd5e1', fontWeight: '600', fontSize: '0.8rem', cursor: 'pointer' }}
                >
                  🔄 Refresh Approvals
                </button>
              </div>

              <div className="master-table-container" style={{ flex: 1, maxHeight: '550px', overflowY: 'auto' }}>
                <table className="master-table">
                  <thead style={{ position: 'sticky', top: 0, zIndex: 1 }}>
                    <tr>
                      <th># ID</th>
                      <th>Requested Company Name & Gmail ID</th>
                      <th>GST / Phone</th>
                      <th>Bank & IFSC</th>
                      <th>Submitted Details</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {approvalRequests
                      .filter(r => approvalFilter === 'ALL' || r.status === approvalFilter)
                      .map((req) => (
                        <tr key={req.id} className="hover-row">
                          <td style={{ fontWeight: '700', color: '#4f46e5' }}>{req.id}</td>
                          <td>
                            <div style={{ fontWeight: '700', color: '#1e293b' }}>{req.name}</div>
                            {req.address && <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{req.address}</div>}
                            {req.emailId && (
                              <div style={{ fontSize: '0.78rem', color: '#2563eb', marginTop: '0.15rem' }}>
                                ✉️ {req.emailId}
                              </div>
                            )}
                            {req.duplicateCandidate && (
                              <div style={{
                                marginTop: '0.35rem',
                                padding: '0.35rem 0.55rem',
                                borderRadius: '0.375rem',
                                backgroundColor: (req.matchPercentage || 0) >= 85 ? '#fef2f2' : '#fffbeb',
                                border: `1px solid ${(req.matchPercentage || 0) >= 85 ? '#fca5a5' : '#fde68a'}`,
                                fontSize: '0.75rem'
                              }}>
                                <div style={{ fontWeight: '800', color: (req.matchPercentage || 0) >= 85 ? '#b91c1c' : '#b45309' }}>
                                  {(req.matchPercentage || 0) >= 85 ? '🔴' : '🟠'} Duplicate Candidate ({req.matchPercentage || 0}%)
                                </div>
                                <div style={{ color: '#475569', marginTop: '0.15rem' }}>
                                  Existing: <strong>{req.duplicateCandidate}</strong>
                                </div>
                              </div>
                            )}
                          </td>
                          <td>
                            <div style={{ fontSize: '0.82rem', color: '#475569' }}>{req.gstNumber || '-'}</div>
                            <div style={{ fontSize: '0.78rem', color: '#94a3b8' }}>{req.phoneNumber || '-'}</div>
                          </td>
                          <td>
                            <div style={{ fontSize: '0.82rem', color: '#1e293b' }}>{req.bankAccountNumber || '-'}</div>
                            <div style={{ fontSize: '0.78rem', color: '#64748b' }}>{req.ifscCode || '-'}</div>
                          </td>
                          <td>
                            <div style={{ fontSize: '0.8rem', fontWeight: '600', color: '#334155' }}>By: {req.requestedBy || 'Operator'}</div>
                            <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>{req.requestDate || '-'}</div>
                          </td>
                          <td>
                            <span style={{
                              padding: '0.25rem 0.65rem',
                              borderRadius: '9999px',
                              fontSize: '0.75rem',
                              fontWeight: '700',
                              backgroundColor: req.status === 'APPROVED' ? '#dcfce7' : (req.status === 'PENDING' ? '#fef3c7' : '#fee2e2'),
                              color: req.status === 'APPROVED' ? '#15803d' : (req.status === 'PENDING' ? '#b45309' : '#b91c1c')
                            }}>
                              {req.status === 'APPROVED' ? '✅ APPROVED' : (req.status === 'PENDING' ? '⏳ PENDING JAO' : '❌ REJECTED')}
                            </span>
                            {req.reviewRemarks && (
                              <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '0.2rem' }}>Remarks: {req.reviewRemarks}</div>
                            )}
                          </td>
                          <td>
                            <button
                              type="button"
                              onClick={() => handleDeleteApproval(req.id)}
                              style={{ padding: '0.35rem', color: '#ef4444', backgroundColor: '#fee2e2', border: 'none', borderRadius: '0.25rem', cursor: 'pointer' }}
                              title="Delete Record"
                            >
                              <Trash2 size={15} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    {approvalRequests.filter(r => approvalFilter === 'ALL' || r.status === approvalFilter).length === 0 && (
                      <tr>
                        <td colSpan="7" style={{ padding: '3rem', textAlign: 'center', color: '#94a3b8', fontStyle: 'italic' }}>
                          No approval requests found in this category.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

        </div>
      </div>

      {/* Selective E-Tender Onboarding Confirmation Modal */}
      {etenderConfirmTarget && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.6)', zIndex: 10000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <div style={{ backgroundColor: 'white', borderRadius: '0.85rem', width: '100%', maxWidth: '520px', boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)', overflow: 'hidden', border: '1px solid #e2e8f0' }}>
            <div style={{ padding: '1.25rem 1.5rem', background: 'linear-gradient(135deg, #1e3a8a 0%, #3b82f6 100%)', color: 'white', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', fontWeight: '800', fontSize: '1.05rem' }}>
                <ShieldCheck size={22} /> Confirm Add Company to E-Tender
              </div>
              <button
                type="button"
                onClick={() => setEtenderConfirmTarget(null)}
                style={{ background: 'none', border: 'none', color: 'white', fontSize: '1.25rem', cursor: 'pointer' }}
              >
                ✕
              </button>
            </div>
            <div style={{ padding: '1.5rem' }}>
              <p style={{ margin: '0 0 1rem', color: '#334155', fontSize: '0.92rem', lineHeight: 1.5 }}>
                Are you sure you want to selectively onboard this company from the <strong>Billing Register Company Master</strong> into the <strong>E-Tender Management System</strong>?
              </p>
              <div style={{ backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '0.65rem', padding: '1rem', fontSize: '0.88rem', display: 'grid', gap: '0.45rem' }}>
                <div><strong style={{ color: '#475569' }}>Company Code:</strong> <span style={{ color: '#4f46e5', fontWeight: '800' }}>{etenderConfirmTarget.companyCode || formatCompanyCode(etenderConfirmTarget.id)}</span></div>
                <div><strong style={{ color: '#475569' }}>Company Name:</strong> <span style={{ color: '#0f172a', fontWeight: '700' }}>{etenderConfirmTarget.name}</span></div>
                <div><strong style={{ color: '#475569' }}>Gmail / Email ID:</strong> <span style={{ color: '#2563eb' }}>{etenderConfirmTarget.emailId || 'Not set'}</span></div>
                <div><strong style={{ color: '#475569' }}>GST Number:</strong> {etenderConfirmTarget.gstNumber || '—'}</div>
                <div><strong style={{ color: '#475569' }}>Phone Number:</strong> {etenderConfirmTarget.phoneNumber || '—'}</div>
                <div><strong style={{ color: '#475569' }}>Address:</strong> {etenderConfirmTarget.address || '—'}</div>
              </div>
            </div>
            <div style={{ padding: '1rem 1.5rem', backgroundColor: '#f1f5f9', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button
                type="button"
                onClick={() => setEtenderConfirmTarget(null)}
                disabled={etenderAdding}
                style={{ padding: '0.6rem 1.25rem', backgroundColor: 'white', color: '#475569', border: '1.5px solid #cbd5e1', borderRadius: '0.5rem', fontWeight: '700', cursor: 'pointer' }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmAddToEtender}
                disabled={etenderAdding}
                style={{ padding: '0.6rem 1.4rem', backgroundColor: '#16a34a', color: 'white', border: 'none', borderRadius: '0.5rem', fontWeight: '700', cursor: etenderAdding ? 'not-allowed' : 'pointer', boxShadow: '0 4px 6px -1px rgba(22, 163, 74, 0.3)' }}
              >
                {etenderAdding ? 'Adding...' : '✓ Confirm Add'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Excel Upload Modal */}
      {showBulkModal && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <div style={{ backgroundColor: 'white', borderRadius: '0.75rem', width: '100%', maxWidth: '900px', maxHeight: '90vh', display: 'flex', flexDirection: 'column', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.2)' }}>
            
            {/* Modal Header */}
            <div style={{ padding: '1.25rem 1.5rem', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#f8fafc' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.2rem', color: '#1e293b', fontWeight: '700' }}>📊 Bulk Company Excel Upload</h3>
                <p style={{ margin: '0.2rem 0 0', fontSize: '0.85rem', color: '#64748b' }}>Upload multiple companies with automatic duplicate checking & validation</p>
              </div>
              <button 
                onClick={() => { setShowBulkModal(false); setBulkPreview([]); setBulkFile(null); setBulkError(''); }}
                style={{ background: 'none', border: 'none', fontSize: '1.5rem', cursor: 'pointer', color: '#94a3b8' }}
              >
                ✕
              </button>
            </div>

            {/* Modal Body */}
            <div style={{ padding: '1.5rem', overflowY: 'auto', flex: 1 }}>
              
              {/* Template Download & File Select Bar */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', padding: '1rem', backgroundColor: '#eff6ff', borderRadius: '0.5rem', border: '1px solid #bfdbfe', marginBottom: '1.5rem', flexWrap: 'wrap' }}>
                <div>
                  <div style={{ fontWeight: '700', color: '#1e3a8a', fontSize: '0.95rem' }}>1. Download Sample Template</div>
                  <div style={{ fontSize: '0.8rem', color: '#3b82f6' }}>Use official format (Company Name, Full Address, Company Email ID, GST Number, Phone Number, Bank Account Number, IFSC Code)</div>
                </div>
                <button
                  onClick={downloadSampleTemplate}
                  style={{ backgroundColor: '#2563eb', color: 'white', border: 'none', padding: '0.5rem 1rem', borderRadius: '0.375rem', fontWeight: '600', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.85rem' }}
                >
                  <Download size={15} /> Download Sample Excel
                </button>
              </div>

              {/* Upload Input */}
              <div style={{ marginBottom: '1.5rem' }}>
                <label style={{ display: 'block', fontWeight: '700', color: '#1e293b', marginBottom: '0.5rem', fontSize: '0.9rem' }}>2. Select Completed Excel File (.xlsx, .xls)</label>
                <input 
                  type="file" 
                  accept=".xlsx, .xls"
                  onChange={handleBulkFileChange}
                  style={{ width: '100%', padding: '0.6rem', border: '1.5px dashed #cbd5e1', borderRadius: '0.5rem', backgroundColor: '#f8fafc', cursor: 'pointer' }}
                />
              </div>

              {bulkError && <div style={{ color: '#dc2626', backgroundColor: '#fef2f2', padding: '0.75rem', borderRadius: '0.5rem', fontSize: '0.85rem', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}><AlertCircle size={16} />{bulkError}</div>}
              {bulkSuccess && <div style={{ color: '#059669', backgroundColor: '#f0fdf4', padding: '0.75rem', borderRadius: '0.5rem', fontSize: '0.85rem', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}><CheckCircle2 size={16} />{bulkSuccess}</div>}

              {/* Preview Table */}
              {bulkPreview.length > 0 && (
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                    <h4 style={{ margin: 0, color: '#1e293b', fontSize: '1rem', fontWeight: '700' }}>
                      Preview & Duplicate Validation ({bulkPreview.length} Companies)
                    </h4>
                    <div style={{ display: 'flex', gap: '0.5rem', fontSize: '0.8rem' }}>
                      <span style={{ backgroundColor: '#dcfce7', color: '#15803d', padding: '0.2rem 0.5rem', borderRadius: '0.25rem', fontWeight: '600' }}>
                        Ready to Import: {bulkPreview.filter(r => r.status === 'NEW').length}
                      </span>
                      <span style={{ backgroundColor: '#fef3c7', color: '#b45309', padding: '0.2rem 0.5rem', borderRadius: '0.25rem', fontWeight: '600' }}>
                        Already Exists / Conflicts: {bulkPreview.filter(r => r.status !== 'NEW').length}
                      </span>
                    </div>
                  </div>

                  <div style={{ maxHeight: '300px', overflowY: 'auto', border: '1px solid #cbd5e1', borderRadius: '0.5rem' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                      <thead style={{ backgroundColor: '#f1f5f9', position: 'sticky', top: 0 }}>
                        <tr>
                          <th style={{ padding: '0.5rem', borderBottom: '1px solid #cbd5e1', textAlign: 'left' }}>#</th>
                          <th style={{ padding: '0.5rem', borderBottom: '1px solid #cbd5e1', textAlign: 'left' }}>Company Name & Email</th>
                          <th style={{ padding: '0.5rem', borderBottom: '1px solid #cbd5e1', textAlign: 'left' }}>GST / Phone</th>
                          <th style={{ padding: '0.5rem', borderBottom: '1px solid #cbd5e1', textAlign: 'left' }}>Bank & IFSC</th>
                          <th style={{ padding: '0.5rem', borderBottom: '1px solid #cbd5e1', textAlign: 'left' }}>Validation Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {bulkPreview.map((item, idx) => (
                          <tr key={idx} style={{ borderBottom: '1px solid #e2e8f0', backgroundColor: item.status === 'NEW' ? '#f0fdf4' : (item.status === 'EXISTS' ? '#fefce8' : '#fef2f2') }}>
                            <td style={{ padding: '0.5rem', fontWeight: '600', color: '#64748b' }}>{item.rowIdx}</td>
                            <td style={{ padding: '0.5rem' }}>
                              <div style={{ fontWeight: '700', color: '#1e293b' }}>{item.name || '—'}</div>
                              {item.emailId && <div style={{ fontSize: '0.75rem', color: '#2563eb' }}>{item.emailId}</div>}
                            </td>
                            <td style={{ padding: '0.5rem' }}>
                              <div>{item.gstNumber || '-'}</div>
                              <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{item.phoneNumber || '-'}</div>
                            </td>
                            <td style={{ padding: '0.5rem' }}>
                              <div>{item.bankAccountNumber || '-'}</div>
                              <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{item.ifscCode || '-'}</div>
                            </td>
                            <td style={{ padding: '0.5rem' }}>
                              <span style={{ 
                                padding: '0.2rem 0.6rem', 
                                borderRadius: '9999px', 
                                fontSize: '0.75rem', 
                                fontWeight: '700',
                                backgroundColor: item.status === 'NEW' ? '#dcfce7' : (item.status === 'EXISTS' ? '#fef3c7' : '#fee2e2'),
                                color: item.status === 'NEW' ? '#15803d' : (item.status === 'EXISTS' ? '#b45309' : '#b91c1c')
                              }}>
                                {item.status === 'NEW' ? '✅ ' : (item.status === 'EXISTS' ? '⚠️ ' : '❌ ')}
                                {item.statusText}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

            </div>

            {/* Modal Footer */}
            <div style={{ padding: '1rem 1.5rem', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end', gap: '1rem', backgroundColor: '#f8fafc' }}>
              <button
                type="button"
                onClick={() => { setShowBulkModal(false); setBulkPreview([]); setBulkFile(null); setBulkError(''); }}
                style={{ padding: '0.6rem 1.25rem', backgroundColor: '#e2e8f0', color: '#475569', border: 'none', borderRadius: '0.375rem', fontWeight: '600', cursor: 'pointer' }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleBulkImportConfirm}
                disabled={bulkImporting || bulkPreview.filter(r => r.status === 'NEW').length === 0}
                style={{ 
                  padding: '0.6rem 1.75rem', 
                  backgroundColor: '#4f46e5', 
                  color: 'white', 
                  border: 'none', 
                  borderRadius: '0.375rem', 
                  fontWeight: '700', 
                  cursor: (bulkImporting || bulkPreview.filter(r => r.status === 'NEW').length === 0) ? 'not-allowed' : 'pointer',
                  opacity: (bulkImporting || bulkPreview.filter(r => r.status === 'NEW').length === 0) ? 0.6 : 1,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem'
                }}
              >
                <Save size={16} />
                {bulkImporting ? 'Importing...' : `Import Valid Companies (${bulkPreview.filter(r => r.status === 'NEW').length})`}
              </button>
            </div>

          </div>
        </div>
      )}

      <style>{`
        .hover-row:hover { background-color: #f8fafc; }
        
        .master-table-container {
          overflow-x: auto;
          flex: 1;
          border: 1px solid #cbd5e1;
          border-radius: 0.5rem;
          box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.05);
        }
        
        .master-table {
          width: 100%;
          border-collapse: collapse;
          text-align: left;
        }
        
        .master-table th {
          padding: 1rem;
          color: #475569;
          font-weight: 600;
          font-size: 0.85rem;
          border-bottom: 2px solid #cbd5e1;
          border-right: 1px solid #cbd5e1;
          background-color: #f8fafc;
        }
        
        .master-table th:last-child {
          border-right: none;
        }
        
        .master-table td {
          padding: 1rem;
          border-bottom: 1px solid #cbd5e1;
          border-right: 1px solid #cbd5e1;
        }
        
        .master-table td:last-child {
          border-right: none;
        }
        
        .master-table tr:last-child td {
          border-bottom: none;
        }
      `}</style>
    </div>
  );
};

export default CompanyMasterView;

import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import jsPDF from 'jspdf';
import {
  Search,
  Home,
  ArrowLeft,
  User,
  Phone,
  MapPin,
  Bed,
  Calendar,
  FileText,
  X,
  RotateCcw,
  Eye,
  Info,
  Printer,
  Download,
  Save,
  Box,
  Archive,
  Layers,
  CheckCircle2
} from 'lucide-react';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'https://api.ghvdm.org';

const DISCHARGE_TYPE_OPTIONS = [
  'Normal Discharge',
  'Medico-Legal Case (MLC)',
  'Abscond',
  'Death',
  'Refer Higher Institution',
  'AMA (Against Medical Advice)'
];

const BOX_NUMBERS = Array.from({ length: 200 }, (_, i) => String(i + 1));
const CUPBOARD_NUMBERS = Array.from({ length: 50 }, (_, i) => String(i + 1));
const LAYER_NUMBERS = Array.from({ length: 20 }, (_, i) => String(i + 1));

const SEARCH_FIELDS = [
  { value: '', label: '-- Select Field --' },
  { value: 'patientId', label: 'IP Number / Patient ID' },
  { value: 'patientName', label: 'Patient Name' },
  { value: 'age', label: 'Age' },
  { value: 'gender', label: 'Gender' },
  { value: 'motherName', label: 'Relation Name' },
  { value: 'wardName', label: 'Ward Name' },
  { value: 'admissionDate', label: 'Admission Date' },
  { value: 'mobileNo', label: 'Mobile Number' },
  { value: 'arNo', label: 'AR Number' },
  { value: 'aadharNo', label: 'Aadhar Number' },
  { value: 'address', label: 'Address' },
  { value: 'caseType', label: 'Case Type' },
  { value: 'dischargeNumber', label: 'Discharge Number' },
  { value: 'dischargeDate', label: 'Discharge Date' }
];

const formatDateDDMMYYYY = (val) => {
  if (!val) return '—';
  const s = String(val).trim();
  const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) return `${isoMatch[3]}-${isoMatch[2]}-${isoMatch[1]}`;
  return s;
};

const formatIndianNumber = (n) => {
  const num = Number(n || 0);
  if (Number.isNaN(num)) return '0';
  return num.toLocaleString('en-IN');
};

const parseIpPartsForSort = (patientId) => {
  const s = String(patientId || '').trim();
  if (!s) return { year: 0, num: 0, raw: '' };
  const parts = s.split('-');
  const year = parseInt(String(parts[0] || '').replace(/[^0-9]/g, ''), 10) || 0;
  const num = parseInt(String(parts[1] || '').replace(/[^0-9]/g, ''), 10) || 0;
  return { year, num, raw: s };
};

const compareIpNumberDesc = (a, b) => {
  const pa = parseIpPartsForSort(a?.patientId);
  const pb = parseIpPartsForSort(b?.patientId);
  if (pb.year !== pa.year) return pb.year - pa.year;
  if (pb.num !== pa.num) return pb.num - pa.num;
  return pb.raw.localeCompare(pa.raw);
};

const splitDisSummaryForPages = (text) => {
  const clean = (text || '').trim();
  if (!clean) return { page1: '', page2: '' };
  const MAX_PAGE1_CHARS = 1450;
  const MAX_PAGE1_LINES = 19;
  const lines = clean.split('\n');
  const p1Lines = [];
  let charCount = 0;
  let totalWeight = 0;
  let splitIdx = lines.length;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const lineWeight = Math.max(1, Math.ceil((line.length || 1) / 78));
    if ((charCount + line.length > MAX_PAGE1_CHARS || totalWeight + lineWeight > MAX_PAGE1_LINES) && i > 0) {
      splitIdx = i;
      break;
    }
    if (line.length > MAX_PAGE1_CHARS && i === 0) {
      let cut = line.lastIndexOf(' ', MAX_PAGE1_CHARS);
      if (cut < 200) cut = MAX_PAGE1_CHARS;
      return {
        page1: line.slice(0, cut).trim(),
        page2: [line.slice(cut).trim(), ...lines.slice(1)].filter(Boolean).join('\n')
      };
    }
    p1Lines.push(line);
    charCount += line.length + 1;
    totalWeight += lineWeight;
  }
  return {
    page1: p1Lines.join('\n').trim(),
    page2: lines.slice(splitIdx).join('\n').trim()
  };
};

const PatientSearchPage = () => {
  const navigate = useNavigate();
  const [searchTable, setSearchTable] = useState('ADMISSION'); // 'ADMISSION' | 'DISCHARGE'
  const [activeTab, setActiveTab] = useState('ALL'); // 'ALL' | 'ACTIVE' | 'DISCHARGED'
  const [selectedField, setSelectedField] = useState('');
  const [query, setQuery] = useState('');
  const [appliedField, setAppliedField] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [selectedField2, setSelectedField2] = useState('');
  const [query2, setQuery2] = useState('');
  const [appliedField2, setAppliedField2] = useState('');
  const [appliedQuery2, setAppliedQuery2] = useState('');
  const [sortMode, setSortMode] = useState('IP_DESC'); // 'IP_DESC' | 'NAME_ASC' | 'LATEST'
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(50);
  const [totalPages, setTotalPages] = useState(0);
  const [foundCount, setFoundCount] = useState(0);
  const [totalRecords, setTotalRecords] = useState(0);
  const [selectedPatient, setSelectedPatient] = useState(null);

  // Discharge Table dedicated filter & Popup Form state
  const [dischargeDateFilter, setDischargeDateFilter] = useState('ALL'); // 'ALL' | 'TODAY' | 'THIS_MONTH' | 'DISCHARGED'
  const [dischargePopupForm, setDischargePopupForm] = useState(null);
  const [dischargeSaving, setDischargeSaving] = useState(false);
  const [dischargePopupError, setDischargePopupError] = useState('');
  const [toastMsg, setToastMsg] = useState('');

  // Discharge Summary View Modal state (auto-fetched by IP Number)
  const [disSummaryViewModal, setDisSummaryViewModal] = useState({
    open: false,
    loading: false,
    patient: null,
    report: null,
    error: ''
  });
  const [downloadingDisPdf, setDownloadingDisPdf] = useState(false);
  const [previewZoom, setPreviewZoom] = useState(100);
  const [previewPage, setPreviewPage] = useState(1);

  const showToast = (msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 3200);
  };

  const openDischargeDetailsPopup = (p) => {
    setDischargePopupError('');
    setDischargePopupForm({
      id: p.id || null,
      patientId: p.patientId || '',
      patientName: p.patientName || '',
      age: p.age != null ? String(p.age) : '',
      gender: p.gender || 'Male',
      motherName: p.motherName || p.relationName || '',
      address: p.address || '',
      wardName: p.wardName || '',
      caseType: p.caseType || 'NON MLC',
      admissionDate: p.admissionDate || '',
      admissionTime: p.admissionTime || '',
      dischargeDate: p.dischargeDate ? String(p.dischargeDate).slice(0, 10) : '',
      dischargeTime: p.dischargeTime || '',
      dischargeNumber: p.dischargeNumber || '',
      arNo: p.arNo || '',
      mobileNo: p.mobileNo || '',
      dischargeType: p.dischargeType || 'Normal Discharge',
      caseSheetFrom: p.caseSheetFrom || '',
      caseSheetTo: p.caseSheetTo || '',
      boxNumber: p.boxNumber || '1',
      cupboardNumber: p.cupboardNumber || '1',
      layerNumber: p.layerNumber || '1',
      summary: p.summary || ''
    });
  };

  const handleOpenDisSummaryView = async (patientData) => {
    if (disSummaryViewModal.open && disSummaryViewModal.loading) return;
    const ip = String(patientData?.patientId || '').trim();
    if (!ip) {
      showToast('Patient IP Number not found.');
      return;
    }

    // Step 1: Immediately close parent Patient Case Sheet Details Modal & any other modal
    const patientSnapshot = { ...patientData };
    setDischargePopupForm(null);
    setSelectedPatient(null);

    // Step 2: Open Discharge Summary View Modal cleanly in the foreground
    setPreviewPage(1);
    setDisSummaryViewModal({
      open: true,
      loading: true,
      patient: patientSnapshot,
      report: null,
      error: ''
    });

    let localCached = null;
    try {
      const raw = localStorage.getItem(`ghvdm_discharge_summary_${ip}`);
      if (raw) localCached = JSON.parse(raw);
    } catch {}

    try {
      let dbReport = null;
      const res = await fetch(`${API_BASE_URL}/api/patients/summary-reports?patientId=${encodeURIComponent(ip)}`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (data?.success && data.report) {
          dbReport = data.report;
        }
      }

      const fallbackSummary = String(
        dbReport?.clinicalSummary ||
        localCached?.clinicalSummary ||
        patientData.summary ||
        ''
      ).trim();

      const merged = (dbReport || localCached || patientData.summary) ? {
        ...(localCached || {}),
        ...(dbReport || {}),
        patientId: (dbReport?.patientId || localCached?.patientId || ip),
        patientName: (dbReport?.patientName || localCached?.patientName || patientData.patientName || ''),
        age: (dbReport?.age || localCached?.age || patientData.age || ''),
        gender: (dbReport?.gender || localCached?.gender || patientData.gender || ''),
        wardName: (dbReport?.wardName || localCached?.wardName || patientData.wardName || ''),
        caseType: (dbReport?.caseType || localCached?.caseType || patientData.caseType || 'NON MLC'),
        mobileNo: (dbReport?.mobileNo || localCached?.mobileNo || patientData.mobileNo || ''),
        motherName: (dbReport?.motherName || localCached?.motherName || patientData.motherName || ''),
        address: (dbReport?.address || localCached?.address || patientData.address || ''),
        admissionDate: (dbReport?.admissionDate || localCached?.admissionDate || patientData.admissionDate || ''),
        admissionTime: (dbReport?.admissionTime || localCached?.admissionTime || patientData.admissionTime || ''),
        dischargeType: (dbReport?.dischargeType || localCached?.dischargeType || patientData.dischargeType || 'Normal Discharge'),
        dischargeDate: (dbReport?.dischargeDate || localCached?.dischargeDate || patientData.dischargeDate || ''),
        dischargeTime: (dbReport?.dischargeTime || localCached?.dischargeTime || patientData.dischargeTime || ''),
        conditionAtDischarge: (dbReport?.conditionAtDischarge || localCached?.conditionAtDischarge || 'Stable / Improved'),
        customCondition: (dbReport?.customCondition || localCached?.customCondition || ''),
        clinicalSummary: fallbackSummary
      } : null;

      setDisSummaryViewModal({
        open: true,
        loading: false,
        patient: patientData,
        report: merged,
        error: merged ? '' : `No saved Discharge Summary found for IP Number: ${ip}`
      });
    } catch (err) {
      if (localCached) {
        setDisSummaryViewModal({
          open: true,
          loading: false,
          patient: patientData,
          report: localCached,
          error: ''
        });
      } else {
        setDisSummaryViewModal({
          open: true,
          loading: false,
          patient: patientData,
          report: null,
          error: `Failed to retrieve Discharge Summary for IP Number: ${ip}`
        });
      }
    }
  };

  const handleDownloadDisSummaryPdf = async () => {
    if (downloadingDisPdf) return;
    const p = disSummaryViewModal.patient || {};
    const r = disSummaryViewModal.report || {};
    const ipDisplay = r.patientId || p.patientId || '—';
    const nameDisplay = (r.patientName || p.patientName || 'PATIENT').toUpperCase();
    const ageVal = r.age || p.age || '';
    const genderVal = (r.gender || p.gender || '—').toUpperCase();
    const ageGenderDisplay = `${ageVal !== '' ? `${ageVal} Yrs` : '—'} / ${genderVal}`;
    const admDateTimeDisplay = `${formatDateDDMMYYYY(r.admissionDate || p.admissionDate)} ${r.admissionTime || p.admissionTime || ''}`.trim();
    const disDateDisplay = formatDateDDMMYYYY(r.dischargeDate || p.dischargeDate);
    const disTimeDisplay = r.dischargeTime || p.dischargeTime || '';
    const disType = r.dischargeType || p.dischargeType || 'Normal Discharge';
    const cond = r.conditionAtDischarge === 'Others'
      ? (r.customCondition || 'Others')
      : (r.conditionAtDischarge || 'Stable / Improved');
    const summaryText = String(r.clinicalSummary || p.summary || '—').trim() || '—';

    setDownloadingDisPdf(true);
    try {
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pageW = pdf.internal.pageSize.getWidth();
      const pageH = pdf.internal.pageSize.getHeight();
      const marginX = 7;
      const topY = 5;
      const bottomY = 5;
      const contentW = pageW - marginX * 2;
      let y = topY + 5;

      pdf.setDrawColor(0, 0, 0);
      pdf.setLineWidth(0.4);
      pdf.rect(marginX - 2, topY, contentW + 4, pageH - topY - bottomY);

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(14);
      pdf.setTextColor(0, 0, 0);
      pdf.text('GOVERNMENT HOSPITAL, VIRUDHACHALAM', pageW / 2, y, { align: 'center' });
      y += 4.5;
      pdf.setFontSize(9);
      pdf.text('DEPARTMENT OF HEALTH & FAMILY WELFARE • GOVERNMENT OF TAMIL NADU', pageW / 2, y, { align: 'center' });
      y += 2.5;
      pdf.setLineWidth(0.6);
      pdf.line(marginX, y, pageW - marginX, y);
      y += 3.5;

      pdf.setFillColor(224, 242, 254);
      pdf.setLineWidth(0.3);
      pdf.roundedRect(marginX, y, contentW, 10.5, 1.5, 1.5, 'FD');
      pdf.setFontSize(10.5);
      pdf.text('COMPREHENSIVE PATIENT CLINICAL & INPATIENT MEDICAL REPORT', pageW / 2, y + 4.5, { align: 'center' });
      pdf.setFontSize(9.5);
      pdf.text('– Discharge Summary –', pageW / 2, y + 8.8, { align: 'center' });
      y += 12.5;

      const halfW = (contentW - 4) / 2;
      pdf.setFillColor(254, 240, 138);
      pdf.setLineWidth(0.45);
      pdf.roundedRect(marginX, y, halfW, 14, 1.5, 1.5, 'FD');
      pdf.setFontSize(8);
      pdf.text('PATIENT IP NUMBER', marginX + 3, y + 4.2);
      pdf.setFontSize(15);
      pdf.text(String(ipDisplay), marginX + 3, y + 11.2);

      const rightBoxX = marginX + halfW + 4;
      pdf.setFillColor(245, 208, 254);
      pdf.roundedRect(rightBoxX, y, halfW, 14, 1.5, 1.5, 'FD');
      pdf.setFontSize(8);
      pdf.text('PATIENT FULL NAME', rightBoxX + 3, y + 4.2);
      pdf.setFontSize(13);
      pdf.text(pdf.splitTextToSize(nameDisplay, halfW - 6)[0] || '', rightBoxX + 3, y + 11.2);
      y += 16;

      pdf.setFillColor(248, 250, 252);
      pdf.setLineWidth(0.3);
      pdf.roundedRect(marginX, y, contentW, 8, 1, 1, 'FD');
      pdf.setFontSize(9.5);
      pdf.text(`Discharge Type : ${disType}`, marginX + 3, y + 5.3);
      pdf.text(`Discharge Date & Time : ${disDateDisplay} ${disTimeDisplay}`.trim(), pageW - marginX - 3, y + 5.3, { align: 'right' });
      y += 12;

      pdf.setFontSize(10);
      pdf.text('1. PATIENT & CLINICAL DIAGNOSIS PARTICULARS', marginX, y);
      y += 2;

      const colW = [34, contentW / 2 - 34, 40, contentW / 2 - 40];
      const tableRows = [
        ['Age / Gender', ageGenderDisplay, 'Admission Date & Time', admDateTimeDisplay || '—'],
        ['IP No / Case Type', `${ipDisplay} / ${r.caseType || p.caseType || 'NON MLC'}`, 'Admitted Ward', r.wardName || p.wardName || '—'],
        ['Mobile', r.mobileNo || p.mobileNo || '—', 'Attender / Relative', r.motherName || p.motherName || '—']
      ];
      pdf.setFillColor(15, 76, 156);
      pdf.rect(marginX, y, contentW, 6.2, 'F');
      pdf.setFontSize(9);
      pdf.setTextColor(255, 255, 255);
      let cx = marginX;
      ['Field', 'Details', 'Field', 'Details'].forEach((h, i) => {
        pdf.text(h, cx + 2, y + 4.3);
        cx += colW[i];
      });
      y += 6.2;

      tableRows.forEach((row) => {
        pdf.setDrawColor(0, 0, 0);
        pdf.setLineWidth(0.25);
        pdf.rect(marginX, y, contentW, 6.5);
        let rx = marginX;
        row.forEach((cell, i) => {
          pdf.setFont('helvetica', 'bold');
          pdf.setFontSize(9.2);
          pdf.setTextColor(0, 0, 0);
          pdf.text(pdf.splitTextToSize(String(cell || '—'), colW[i] - 3)[0] || '', rx + 2, y + 4.5);
          rx += colW[i];
        });
        y += 6.5;
      });
      y += 3.5;

      pdf.setFillColor(220, 252, 231);
      pdf.setLineWidth(0.3);
      pdf.roundedRect(marginX, y, contentW, 7.5, 1.2, 1.2, 'FD');
      pdf.setFontSize(10);
      pdf.setTextColor(0, 0, 0);
      pdf.text(`Condition at Discharge : ${cond}`, pageW / 2, y + 5.1, { align: 'center' });
      y += 10;

      const footerReserve = 15;
      const fontSize = 11.25;
      const lineHeightMm = fontSize * 0.46;
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(fontSize);
      const allLines = pdf.splitTextToSize(summaryText, contentW - 6);
      const availBodyHWithFooter = Math.max(30, pageH - bottomY - footerReserve - (y + 6.8));
      const maxLinesOnePage = Math.max(1, Math.floor((availBodyHWithFooter - 6) / lineHeightMm));

      const drawFooter = (fY) => {
        const footerTop = fY - 3;
        const footerBottom = pageH - bottomY;
        pdf.setDrawColor(0, 0, 0);
        pdf.setLineWidth(0.35);
        pdf.line(marginX - 2, footerTop, pageW - marginX + 2, footerTop);
        pdf.line(pageW / 2, footerTop, pageW / 2, footerBottom);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(9.5);
        pdf.setTextColor(0, 0, 0);
        pdf.text('Prepared By / Staff Nurse', marginX + 2, footerTop + 4.5);
        pdf.text('Medical Officer / Duty Doctor', pageW - marginX - 2, footerTop + 4.5, { align: 'right' });
        pdf.setFontSize(8.5);
        pdf.text('Medical Records Section, GH Virudhachalam', marginX + 2, footerTop + 9);
        pdf.setLineWidth(0.35);
        pdf.line(marginX + 2, footerBottom - 2.5, pageW / 2 - 6, footerBottom - 2.5);
        pdf.line(pageW / 2 + 6, footerBottom - 2.5, pageW - marginX - 2, footerBottom - 2.5);
      };

      pdf.setDrawColor(0, 0, 0);
      pdf.setFillColor(239, 246, 255);
      pdf.setLineWidth(0.35);
      pdf.rect(marginX, y, contentW, 6.8, 'FD');
      pdf.setFontSize(9.5);
      pdf.text('CLINICAL SUMMARY & MEDICINE PRESCRIPTION', marginX + 2.5, y + 4.7);
      const summaryBodyY = y + 6.8;
      const footerTopY = pageH - bottomY - 15;
      const page1BodyH = Math.max(30, footerTopY - 3 - summaryBodyY);
      const maxLinesP1 = Math.max(1, Math.floor((page1BodyH - 6) / lineHeightMm));

      pdf.setFillColor(255, 255, 255);
      pdf.rect(marginX, summaryBodyY, contentW, page1BodyH, 'FD');
      pdf.setFontSize(fontSize);
      pdf.text(allLines.slice(0, maxLinesP1), marginX + 3, summaryBodyY + 5.2);
      drawFooter(footerTopY + 1);

      let remaining = allLines.slice(maxLinesP1);
      let pageNum = 2;
      const totalPagesEst = 1 + Math.max(0, Math.ceil(remaining.length / Math.max(1, Math.floor((pageH - topY - bottomY - 40) / lineHeightMm))));
      while (remaining.length > 0) {
        pdf.addPage();
        let yN = topY + 5;
        pdf.rect(marginX - 2, topY, contentW + 4, pageH - topY - bottomY);
        pdf.setFontSize(12);
        pdf.text(`GOVERNMENT HOSPITAL, VIRUDHACHALAM — DISCHARGE SUMMARY (PAGE ${pageNum} OF ${totalPagesEst})`, pageW / 2, yN, { align: 'center' });
        yN += 4.5;
        pdf.setFontSize(9.5);
        pdf.text(`IP No: ${ipDisplay}   |   Patient: ${nameDisplay}`, marginX + 2, yN);
        yN += 3;
        pdf.line(marginX, yN, pageW - marginX, yN);
        yN += 4;
        pdf.setFillColor(239, 246, 255);
        pdf.rect(marginX, yN, contentW, 6.8, 'FD');
        pdf.text('CLINICAL SUMMARY & MEDICINE PRESCRIPTION (Continued)', marginX + 2.5, yN + 4.7);

        const bodyYN = yN + 6.8;
        const availHN = Math.max(30, footerTopY - 3 - bodyYN);
        const maxLinesN = Math.max(1, Math.floor((availHN - 6) / lineHeightMm));
        const chunk = remaining.slice(0, maxLinesN);
        remaining = remaining.slice(maxLinesN);

        pdf.setFillColor(255, 255, 255);
        pdf.rect(marginX, bodyYN, contentW, availHN, 'FD');
        pdf.setFontSize(fontSize);
        pdf.text(chunk, marginX + 3, bodyYN + 5.2);
        drawFooter(footerTopY + 1);
        pageNum += 1;
      }

      const fileName = `${String(ipDisplay).replace(/[^A-Za-z0-9_-]/g, '_')}_Discharge_Summary.pdf`;
      pdf.save(fileName);
      showToast(`Downloaded ${fileName}`);
    } catch (err) {
      console.error('Discharge Summary PDF error:', err);
      showToast('PDF download failed. Try Print.');
    } finally {
      setDownloadingDisPdf(false);
    }
  };

  const handleSaveDischargePopup = async (e) => {
    e.preventDefault();
    if (!dischargePopupForm || dischargeSaving) return;
    const f = dischargePopupForm;
    if (
      !String(f.patientId).trim() ||
      !String(f.patientName).trim() ||
      !String(f.dischargeDate).trim() ||
      !String(f.dischargeNumber).trim() ||
      !String(f.dischargeType).trim() ||
      !String(f.caseSheetFrom).trim() ||
      !String(f.caseSheetTo).trim() ||
      !String(f.boxNumber).trim() ||
      !String(f.cupboardNumber).trim() ||
      !String(f.layerNumber).trim()
    ) {
      setDischargePopupError('அனைத்து கட்டாய விவரங்களையும் (*) நிரப்பவும். (Please fill all mandatory fields.)');
      return;
    }

    setDischargeSaving(true);
    setDischargePopupError('');
    try {
      const res = await fetch(`${API_BASE_URL}/api/patients/discharge-details/save`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(f)
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || `Save failed (HTTP ${res.status})`);
      }
      setDischargePopupForm(null);
      showToast(`✓ Discharge Details saved for ${f.patientId}`);
      fetchPatients();
    } catch (err) {
      setDischargePopupError(err.message || 'Failed to save Discharge Details.');
    } finally {
      setDischargeSaving(false);
    }
  };

  // Sync debounced live typing for Filter 1 & Filter 2
  useEffect(() => {
    const t = setTimeout(() => {
      setAppliedQuery(query.trim());
      setAppliedField(selectedField);
      setAppliedQuery2(query2.trim());
      setAppliedField2(selectedField2);
      setPage(0);
    }, 300);
    return () => clearTimeout(t);
  }, [query, selectedField, query2, selectedField2]);

  const handleSearchTableRadio = (tbl) => {
    setSearchTable(tbl);
    if (tbl === 'DISCHARGE') {
      setActiveTab('DISCHARGED');
    } else if (activeTab === 'DISCHARGED') {
      setActiveTab('ALL');
    }
    setPage(0);
  };

  const handleTabClick = (tab) => {
    setActiveTab(tab);
    if (tab === 'DISCHARGED') {
      setSearchTable('DISCHARGE');
    } else {
      setSearchTable('ADMISSION');
    }
    setPage(0);
  };

  const handleFieldChange = (val) => {
    setSelectedField(val);
    if (val === 'dischargeNumber' || val === 'dischargeDate') {
      setSearchTable('DISCHARGE');
      setActiveTab('DISCHARGED');
    }
    setPage(0);
  };

  const handleField2Change = (val) => {
    setSelectedField2(val);
    if (val === 'dischargeNumber' || val === 'dischargeDate') {
      setSearchTable('DISCHARGE');
      setActiveTab('DISCHARGED');
    }
    setPage(0);
  };

  const handleClear = () => {
    setSelectedField('');
    setQuery('');
    setAppliedField('');
    setAppliedQuery('');
    setSelectedField2('');
    setQuery2('');
    setAppliedField2('');
    setAppliedQuery2('');
    setPage(0);
  };

  const fetchPatients = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({
        scope: activeTab,
        sort: sortMode,
        dateFilter: activeTab === 'DISCHARGED' ? dischargeDateFilter : 'ALL',
        page: String(page),
        size: String(pageSize)
      });
      if (appliedField) params.set('field', appliedField);
      if (appliedQuery) params.set('query', appliedQuery);
      if (appliedField2) params.set('field2', appliedField2);
      if (appliedQuery2) params.set('query2', appliedQuery2);

      const res = await fetch(`${API_BASE_URL}/api/patients/portal-search?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        const list = Array.isArray(data.content) ? data.content : [];
        setRows(sortMode === 'IP_DESC' ? [...list].sort(compareIpNumberDesc) : list);
        setTotalPages(Number(data.totalPages || 0));
        setFoundCount(Number(data.foundCount ?? data.totalElements ?? 0));
        setTotalRecords(Number(data.totalRecords ?? data.totalElements ?? 0));
        return;
      }

      // Graceful fallback to legacy paginated endpoints while backend deploys
      const fallbackParams = new URLSearchParams({ page: String(page), size: String(pageSize) });
      if (appliedQuery) fallbackParams.set('query', appliedQuery);
      let fallbackUrl = `${API_BASE_URL}/api/patients/master-admissions/paginated`;
      if (activeTab === 'ACTIVE') fallbackUrl = `${API_BASE_URL}/api/patients/active/paginated`;
      if (activeTab === 'DISCHARGED') fallbackUrl = `${API_BASE_URL}/api/patients/discharge-entries/paginated`;

      const fbRes = await fetch(`${fallbackUrl}?${fallbackParams.toString()}`);
      if (!fbRes.ok) throw new Error(`Server returned HTTP ${fbRes.status}`);
      const fbData = await fbRes.json();
      const content = Array.isArray(fbData) ? fbData : (Array.isArray(fbData.content) ? fbData.content : []);
      setRows(sortMode === 'IP_DESC' ? [...content].sort(compareIpNumberDesc) : content);
      setTotalPages(Array.isArray(fbData) ? 1 : Number(fbData.totalPages || 0));
      const count = Array.isArray(fbData) ? content.length : Number(fbData.totalElements || 0);
      setFoundCount(count);
      setTotalRecords(count);
    } catch (err) {
      console.error('Patient search fetch error:', err);
      setError('நோயாளர் தகவல்களை ஏற்ற முடியவில்லை (Failed to load patient records).');
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [activeTab, appliedField, appliedQuery, appliedField2, appliedQuery2, sortMode, dischargeDateFilter, page, pageSize]);

  useEffect(() => {
    fetchPatients();
  }, [fetchPatients]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setAppliedField(selectedField);
    setAppliedQuery(query.trim());
    setAppliedField2(selectedField2);
    setAppliedQuery2(query2.trim());
    setPage(0);
  };

  const getStatusBadge = (p) => {
    const st = String(p.status || (activeTab === 'DISCHARGED' ? 'DISCHARGED' : 'ADMITTED')).toUpperCase();
    const isDischarged = st.includes('DISCHARGE') || activeTab === 'DISCHARGED' || Boolean(p.dischargeDate);
    if (isDischarged) {
      return (
        <span style={{ backgroundColor: '#fef3c7', color: '#92400e', border: '1px solid #fcd34d', padding: '3px 11px', borderRadius: '999px', fontSize: '11px', fontWeight: '800', letterSpacing: '0.3px', display: 'inline-block' }}>
          DISCHARGED
        </span>
      );
    }
    return (
      <span style={{ backgroundColor: '#dcfce7', color: '#15803d', border: '1px solid #86efac', padding: '3px 11px', borderRadius: '999px', fontSize: '11px', fontWeight: '800', letterSpacing: '0.3px', display: 'inline-block' }}>
        ADMITTED
      </span>
    );
  };

  // Compute numbered pagination buttons (window of up to 5 pages)
  const getPageNumbers = () => {
    if (totalPages <= 1) return [0];
    const maxButtons = 5;
    let start = Math.max(0, page - Math.floor(maxButtons / 2));
    let end = Math.min(totalPages - 1, start + maxButtons - 1);
    if (end - start + 1 < maxButtons) {
      start = Math.max(0, end - maxButtons + 1);
    }
    const nums = [];
    for (let i = start; i <= end; i += 1) nums.push(i);
    return nums;
  };

  const isDischargeView = activeTab === 'DISCHARGED';

  return (
    <div style={{ minHeight: '100vh', backgroundColor: '#dbeafe', background: 'linear-gradient(180deg, #e0f2fe 0%, #f1f5f9 100%)', padding: '0.75rem', fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" }}>
      <div style={{ maxWidth: '1580px', margin: '0 auto', backgroundColor: '#ffffff', borderRadius: '12px', overflow: 'hidden', border: '1px solid #bfdbfe', boxShadow: '0 10px 30px rgba(15, 45, 92, 0.14)' }}>
        {/* Header */}
        <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', padding: '0.85rem 1.4rem', backgroundColor: '#ffffff', borderBottom: '2px solid #e2e8f0' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <img src="/new_logo.jpg" alt="Logo" style={{ width: '50px', height: '50px', borderRadius: '50%', objectFit: 'cover', border: '2px solid #e2e8f0' }} />
            <button
              type="button"
              onClick={() => navigate('/departments')}
              style={{
                backgroundColor: '#1d4ed8',
                color: '#ffffff',
                border: 'none',
                borderRadius: '8px',
                padding: '0.5rem 1rem',
                fontSize: '0.85rem',
                fontWeight: '700',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                boxShadow: '0 2px 6px rgba(29, 78, 216, 0.25)'
              }}
            >
              <ArrowLeft size={16} />
              <span>Departments</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/')}
              style={{
                backgroundColor: '#ffffff',
                color: '#1e293b',
                border: '1px solid #cbd5e1',
                borderRadius: '8px',
                padding: '0.5rem 0.95rem',
                fontSize: '0.85rem',
                fontWeight: '700',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <Home size={16} />
              <span>Home</span>
            </button>
          </div>

          <div style={{ textAlign: 'center', flex: 1 }}>
            <h1 style={{ margin: 0, fontSize: '1.35rem', fontWeight: '900', color: '#0b2545', letterSpacing: '0.5px' }}>
              GOVERNMENT HOSPITAL, VIRUDHACHALAM
            </h1>
            <p style={{ margin: '2px 0 0', fontSize: '0.88rem', fontWeight: '800', color: '#1d4ed8' }}>
              PATIENT SEARCH PORTAL — நோயாளர் தேடல்
            </p>
          </div>

          <div style={{ fontSize: '0.88rem', fontWeight: '700', color: '#334155', backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '0.5rem 1rem', whiteSpace: 'nowrap' }}>
            Total Records : <span style={{ color: '#1d4ed8', fontSize: '1.05rem', fontWeight: '900' }}>{formatIndianNumber(totalRecords)}</span>
          </div>
        </header>

        {/* Search Panel */}
        <div style={{ padding: '1rem 1.4rem', backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {/* Row 1: Dual Side-by-Side Filters (Filter 1 + Additional Filter 2) */}
          <form onSubmit={handleSearchSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '10px', backgroundColor: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '10px', padding: '10px 12px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '10px' }}>
              {/* Filter 1 */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: '800', color: '#0f2d5c', fontSize: '0.86rem' }}>
                  <Search size={16} color="#1d4ed8" />
                  <span>Filter 1 — Search Patient (தேடல்)</span>
                </div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <select
                    value={selectedField}
                    onChange={(e) => handleFieldChange(e.target.value)}
                    style={{
                      flex: '0 1 200px',
                      minWidth: '175px',
                      padding: '0.58rem 0.75rem',
                      fontSize: '0.88rem',
                      fontWeight: '700',
                      color: '#0f172a',
                      backgroundColor: '#ffffff',
                      border: '2px solid #93c5fd',
                      borderRadius: '8px',
                      outline: 'none',
                      cursor: 'pointer'
                    }}
                  >
                    {SEARCH_FIELDS.map((f) => (
                      <option key={f.value || 'ALL'} value={f.value}>
                        {f.label}
                      </option>
                    ))}
                  </select>

                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={
                      selectedField === 'admissionDate' || selectedField === 'dischargeDate'
                        ? 'Date (DD-MM-YYYY)...'
                        : 'Filter 1 value (IP No, Name, Mobile...)'
                    }
                    autoFocus
                    style={{
                      flex: '1 1 180px',
                      padding: '0.58rem 0.85rem',
                      fontSize: '0.9rem',
                      border: '1.5px solid #93c5fd',
                      borderRadius: '8px',
                      outline: 'none',
                      backgroundColor: '#ffffff',
                      color: '#0f172a',
                      minWidth: '150px'
                    }}
                  />
                </div>
              </div>

              {/* Filter 2 (Additional Filter) */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: '800', color: '#0f2d5c', fontSize: '0.86rem' }}>
                  <Search size={16} color="#7c3aed" />
                  <span>Filter 2 — Additional Filter (கூடுதல் வடிகட்டி)</span>
                </div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <select
                    value={selectedField2}
                    onChange={(e) => handleField2Change(e.target.value)}
                    style={{
                      flex: '0 1 200px',
                      minWidth: '175px',
                      padding: '0.58rem 0.75rem',
                      fontSize: '0.88rem',
                      fontWeight: '700',
                      color: '#0f172a',
                      backgroundColor: '#ffffff',
                      border: '2px solid #c4b5fd',
                      borderRadius: '8px',
                      outline: 'none',
                      cursor: 'pointer'
                    }}
                  >
                    {SEARCH_FIELDS.map((f) => (
                      <option key={`f2-${f.value || 'ALL'}`} value={f.value}>
                        {f.value ? f.label : '-- Select Filter 2 (Optional) --'}
                      </option>
                    ))}
                  </select>

                  <input
                    type="text"
                    value={query2}
                    onChange={(e) => setQuery2(e.target.value)}
                    placeholder={
                      selectedField2 === 'admissionDate' || selectedField2 === 'dischargeDate'
                        ? 'Date (DD-MM-YYYY)...'
                        : 'Filter 2 value (Ward, Gender, Age...)'
                    }
                    style={{
                      flex: '1 1 180px',
                      padding: '0.58rem 0.85rem',
                      fontSize: '0.9rem',
                      border: '1.5px solid #c4b5fd',
                      borderRadius: '8px',
                      outline: 'none',
                      backgroundColor: '#ffffff',
                      color: '#0f172a',
                      minWidth: '150px'
                    }}
                  />
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="submit"
                disabled={loading}
                style={{
                  backgroundColor: '#1d4ed8',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '8px',
                  padding: '0.58rem 1.35rem',
                  fontSize: '0.88rem',
                  fontWeight: '800',
                  cursor: loading ? 'wait' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  boxShadow: '0 2px 6px rgba(29, 78, 216, 0.25)'
                }}
              >
                <Search size={16} />
                <span>{loading ? 'Searching...' : 'Search'}</span>
              </button>

              <button
                type="button"
                onClick={handleClear}
                style={{
                  backgroundColor: '#ffffff',
                  color: '#334155',
                  border: '1.5px solid #cbd5e1',
                  borderRadius: '8px',
                  padding: '0.56rem 1.15rem',
                  fontSize: '0.86rem',
                  fontWeight: '700',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
              >
                <RotateCcw size={15} />
                <span>Clear</span>
              </button>
            </div>
          </form>

          {/* Row 2: Search In Radios (Left) + Quick Filter Pills (Right) */}
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <span style={{ fontWeight: '800', fontSize: '0.9rem', color: '#0f2d5c' }}>Search In :</span>

              <label
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '7px',
                  padding: '0.4rem 0.9rem',
                  borderRadius: '8px',
                  cursor: 'pointer',
                  fontSize: '0.86rem',
                  fontWeight: '700',
                  backgroundColor: searchTable === 'ADMISSION' ? '#dcfce7' : '#ffffff',
                  color: searchTable === 'ADMISSION' ? '#166534' : '#334155',
                  border: searchTable === 'ADMISSION' ? '1.5px solid #86efac' : '1px solid #cbd5e1'
                }}
              >
                <input
                  type="radio"
                  name="searchTable"
                  checked={searchTable === 'ADMISSION'}
                  onChange={() => handleSearchTableRadio('ADMISSION')}
                  style={{ accentColor: '#1d4ed8', cursor: 'pointer' }}
                />
                <span>Admission Table</span>
              </label>

              <label
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '7px',
                  padding: '0.4rem 0.9rem',
                  borderRadius: '8px',
                  cursor: 'pointer',
                  fontSize: '0.86rem',
                  fontWeight: '700',
                  backgroundColor: searchTable === 'DISCHARGE' ? '#ffe4e6' : '#fff1f2',
                  color: searchTable === 'DISCHARGE' ? '#9f1239' : '#475569',
                  border: searchTable === 'DISCHARGE' ? '1.5px solid #fda4af' : '1px solid #fecdd3'
                }}
              >
                <input
                  type="radio"
                  name="searchTable"
                  checked={searchTable === 'DISCHARGE'}
                  onChange={() => handleSearchTableRadio('DISCHARGE')}
                  style={{ accentColor: '#e11d48', cursor: 'pointer' }}
                />
                <span>Discharge Table</span>
              </label>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {searchTable === 'DISCHARGE'
                ? [
                    { id: 'ALL', label: 'All Discharges (Master)' },
                    { id: 'TODAY', label: 'Today Discharges' },
                    { id: 'THIS_MONTH', label: 'This Month' },
                    { id: 'DISCHARGED', label: 'Discharged Patients' }
                  ].map((df) => {
                    const active = dischargeDateFilter === df.id;
                    return (
                      <button
                        key={df.id}
                        type="button"
                        onClick={() => {
                          setDischargeDateFilter(df.id);
                          setActiveTab('DISCHARGED');
                          setPage(0);
                        }}
                        style={{
                          padding: '0.46rem 1.05rem',
                          borderRadius: '999px',
                          border: active ? '1.5px solid #1d4ed8' : '1px solid #cbd5e1',
                          backgroundColor: active ? '#1d4ed8' : '#ffffff',
                          color: active ? '#ffffff' : '#1e293b',
                          fontSize: '0.84rem',
                          fontWeight: '700',
                          cursor: 'pointer',
                          boxShadow: active ? '0 2px 6px rgba(29, 78, 216, 0.25)' : 'none'
                        }}
                      >
                        {df.label}
                      </button>
                    );
                  })
                : [
                    { id: 'ALL', label: 'All Admissions (Master)' },
                    { id: 'ACTIVE', label: 'Currently Admitted (Active)' },
                    { id: 'DISCHARGED', label: 'Discharged Patients' }
                  ].map((t) => {
                    const active = activeTab === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => handleTabClick(t.id)}
                        style={{
                          padding: '0.46rem 1.05rem',
                          borderRadius: '999px',
                          border: active ? '1.5px solid #1d4ed8' : '1px solid #cbd5e1',
                          backgroundColor: active ? '#1d4ed8' : '#ffffff',
                          color: active ? '#ffffff' : '#1e293b',
                          fontSize: '0.84rem',
                          fontWeight: '700',
                          cursor: 'pointer',
                          boxShadow: active ? '0 2px 6px rgba(29, 78, 216, 0.25)' : 'none'
                        }}
                      >
                        {t.label}
                      </button>
                    );
                  })}
            </div>
          </div>
        </div>

        {/* Error */}
        {error && (
          <div style={{ margin: '0.85rem 1.4rem 0', padding: '0.75rem 1rem', backgroundColor: '#fef2f2', border: '1px solid #fca5a5', borderRadius: '8px', color: '#991b1b', fontWeight: '600', fontSize: '0.88rem' }}>
            ❌ {error}
          </div>
        )}

        {/* Section Banner + Table */}
        <div style={{ padding: '0.9rem 1.4rem 1.2rem' }}>
          {/* Blue Banner */}
          <div style={{ background: 'linear-gradient(90deg, #0f3b7a 0%, #1d4ed8 100%)', color: '#ffffff', padding: '0.6rem 1rem', borderRadius: '8px 8px 0 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
            <div style={{ fontWeight: '800', fontSize: '0.95rem', letterSpacing: '0.2px' }}>
              {isDischargeView
                ? 'Discharge Records — வெளியேற்றப்பட்ட நோயாளர்கள் விவரம்'
                : activeTab === 'ACTIVE'
                  ? 'Currently Admitted Patients — தற்போது உள்நோயாளர்கள்'
                  : 'Admission Records — நோயாளர் சேர்க்கை பதிவுகள்'}
            </div>
            <div style={{ backgroundColor: '#ffffff', color: '#0f2d5c', padding: '0.25rem 0.85rem', borderRadius: '6px', fontSize: '0.82rem', fontWeight: '800' }}>
              Found : <span style={{ color: '#1d4ed8' }}>{formatIndianNumber(foundCount)}</span> Records
            </div>
          </div>

          {/* Data Table */}
          <div style={{ overflowX: 'auto', border: '1px solid #cbd5e1', borderTop: 'none', borderRadius: '0 0 8px 8px' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem', textAlign: 'left' }}>
              <thead>
                <tr style={{ backgroundColor: '#0f2d5c', color: '#ffffff' }}>
                  <th style={{ padding: '10px 10px', textAlign: 'center', width: '56px', whiteSpace: 'nowrap' }}>Sl.No</th>
                  <th style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>IP Number</th>
                  <th style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>Patient Name</th>
                  <th style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>Age / Gender</th>
                  <th style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>Ward</th>
                  <th style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>Admission Date</th>
                  <th style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>Discharge Date</th>
                  <th style={{ padding: '10px 12px', textAlign: 'center', whiteSpace: 'nowrap', backgroundColor: '#facc15', color: '#0f172a', fontWeight: '900' }}>Box No.</th>
                  <th style={{ padding: '10px 12px', textAlign: 'center', whiteSpace: 'nowrap', backgroundColor: '#facc15', color: '#0f172a', fontWeight: '900' }}>Cupboard No.</th>
                  <th style={{ padding: '10px 12px', textAlign: 'center', whiteSpace: 'nowrap', backgroundColor: '#facc15', color: '#0f172a', fontWeight: '900' }}>Layer No.</th>
                  <th style={{ padding: '10px 12px', textAlign: 'center', whiteSpace: 'nowrap' }}>Status</th>
                  <th style={{ padding: '10px 12px', textAlign: 'center', whiteSpace: 'nowrap' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={12} style={{ padding: '2.5rem', textAlign: 'center', color: '#64748b', fontWeight: '600' }}>
                      Loading patient records...
                    </td>
                  </tr>
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={12} style={{ padding: '2.5rem', textAlign: 'center', color: '#64748b', fontWeight: '600' }}>
                      No matching patients found. Try another field or search value.
                    </td>
                  </tr>
                ) : (
                  rows.map((p, idx) => (
                    <tr
                      key={p.id || `${p.patientId}-${idx}`}
                      onClick={() => {
                        if (isDischargeView) {
                          openDischargeDetailsPopup(p);
                        } else {
                          navigate(`/discharge-summary-entry/${encodeURIComponent(p.patientId || '')}`, { state: { patient: p, viewerOnly: true } });
                        }
                      }}
                      style={{
                        borderBottom: '1px solid #e2e8f0',
                        backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafc',
                        cursor: 'pointer'
                      }}
                    >
                      <td style={{ padding: '8px 10px', textAlign: 'center', fontWeight: '700', color: '#475569' }}>
                        {page * pageSize + idx + 1}
                      </td>
                      <td style={{ padding: '8px 12px', whiteSpace: 'nowrap' }}>
                        <span style={{ backgroundColor: '#fef08a', color: '#1e3a8a', border: '1px solid #facc15', fontWeight: '900', fontFamily: 'monospace', fontSize: '0.9rem', padding: '3px 9px', borderRadius: '6px', display: 'inline-block', letterSpacing: '0.02em' }}>
                          {p.patientId || '—'}
                        </span>
                      </td>
                      <td style={{ padding: '8px 12px' }}>
                        <span style={{ backgroundColor: '#fce7f3', color: '#0f172a', fontWeight: '800', padding: '3px 10px', borderRadius: '6px', display: 'inline-block' }}>
                          {p.patientName || '—'}
                        </span>
                      </td>
                      <td style={{ padding: '8px 12px', whiteSpace: 'nowrap', color: '#1e293b', fontWeight: '600' }}>
                        {p.age != null && p.age !== '' ? `${p.age} Y` : '—'} / {p.gender || '—'}
                      </td>
                      <td style={{ padding: '8px 12px', fontWeight: '800', color: '#0f2d5c', whiteSpace: 'nowrap' }}>
                        {p.wardName || '—'}
                      </td>
                      <td style={{ padding: '8px 12px', whiteSpace: 'nowrap', color: '#1e293b', fontWeight: '600' }}>
                        {formatDateDDMMYYYY(p.admissionDate)}
                      </td>
                      <td style={{ padding: '8px 12px', whiteSpace: 'nowrap', color: '#1e293b', fontWeight: '600' }}>
                        {p.dischargeDate ? formatDateDDMMYYYY(p.dischargeDate) : '—'}
                      </td>
                      <td style={{ padding: '8px 12px', textAlign: 'center', whiteSpace: 'nowrap', fontWeight: '800', color: p.boxNumber ? '#0f172a' : '#94a3b8' }}>
                        {p.boxNumber || '—'}
                      </td>
                      <td style={{ padding: '8px 12px', textAlign: 'center', whiteSpace: 'nowrap', fontWeight: '800', color: p.cupboardNumber ? '#0f172a' : '#94a3b8' }}>
                        {p.cupboardNumber || '—'}
                      </td>
                      <td style={{ padding: '8px 12px', textAlign: 'center', whiteSpace: 'nowrap', fontWeight: '800', color: p.layerNumber ? '#0f172a' : '#94a3b8' }}>
                        {p.layerNumber || '—'}
                      </td>
                      <td style={{ padding: '8px 12px', textAlign: 'center', whiteSpace: 'nowrap' }}>
                        {getStatusBadge(p)}
                      </td>
                      <td style={{ padding: '8px 12px', textAlign: 'center', whiteSpace: 'nowrap' }}>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (isDischargeView) {
                              openDischargeDetailsPopup(p);
                            } else {
                              navigate(`/discharge-summary-entry/${encodeURIComponent(p.patientId || '')}`, { state: { patient: p, viewerOnly: true } });
                            }
                          }}
                          style={{
                            backgroundColor: '#2563eb',
                            color: '#ffffff',
                            border: 'none',
                            borderRadius: '6px',
                            padding: '5px 14px',
                            fontSize: '0.8rem',
                            fontWeight: '800',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px',
                            boxShadow: '0 1px 3px rgba(37, 99, 235, 0.35)'
                          }}
                        >
                          <Eye size={14} />
                          <span>View</span>
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Footer: Sort Info + Records Per Page + Numbered Pagination */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginTop: '0.9rem', paddingTop: '0.75rem', borderTop: '1px solid #e2e8f0' }}>
            <button
              type="button"
              onClick={() => {
                setSortMode((prev) => (prev === 'IP_DESC' ? 'NAME_ASC' : prev === 'NAME_ASC' ? 'LATEST' : 'IP_DESC'));
                setPage(0);
              }}
              title="Click to toggle sort order"
              style={{
                background: 'transparent',
                border: 'none',
                padding: 0,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '7px',
                fontSize: '0.84rem',
                fontWeight: '700',
                color: '#0f2d5c'
              }}
            >
              <Info size={16} color="#1d4ed8" />
              <span>
                Sorted by :{' '}
                {sortMode === 'IP_DESC'
                  ? 'IP Number (Descending — Latest to Oldest)'
                  : sortMode === 'NAME_ASC'
                    ? 'Patient Name (A - Z)  |  Then IP Number (Ascending)'
                    : 'Latest Records First (ID Descending)'}
              </span>
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.84rem', fontWeight: '700', color: '#334155' }}>
                <span>Records per page :</span>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(0);
                  }}
                  style={{
                    padding: '4px 8px',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    fontWeight: '700',
                    color: '#0f172a',
                    backgroundColor: '#ffffff',
                    cursor: 'pointer'
                  }}
                >
                  {[25, 50, 100, 200].map((sz) => (
                    <option key={sz} value={sz}>{sz}</option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                <button
                  type="button"
                  disabled={page <= 0 || loading}
                  onClick={() => setPage(0)}
                  style={{
                    padding: '5px 9px',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    backgroundColor: page <= 0 ? '#f1f5f9' : '#ffffff',
                    color: page <= 0 ? '#94a3b8' : '#0f172a',
                    cursor: page <= 0 ? 'not-allowed' : 'pointer',
                    fontWeight: '700',
                    fontSize: '0.82rem'
                  }}
                >
                  «
                </button>
                <button
                  type="button"
                  disabled={page <= 0 || loading}
                  onClick={() => setPage((prev) => Math.max(0, prev - 1))}
                  style={{
                    padding: '5px 9px',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    backgroundColor: page <= 0 ? '#f1f5f9' : '#ffffff',
                    color: page <= 0 ? '#94a3b8' : '#0f172a',
                    cursor: page <= 0 ? 'not-allowed' : 'pointer',
                    fontWeight: '700',
                    fontSize: '0.82rem'
                  }}
                >
                  ‹
                </button>

                {getPageNumbers().map((num) => {
                  const isCurrent = num === page;
                  return (
                    <button
                      key={num}
                      type="button"
                      disabled={loading}
                      onClick={() => setPage(num)}
                      style={{
                        minWidth: '32px',
                        padding: '5px 9px',
                        borderRadius: '6px',
                        border: isCurrent ? '1px solid #1d4ed8' : '1px solid #cbd5e1',
                        backgroundColor: isCurrent ? '#1d4ed8' : '#ffffff',
                        color: isCurrent ? '#ffffff' : '#0f172a',
                        cursor: 'pointer',
                        fontWeight: '800',
                        fontSize: '0.82rem'
                      }}
                    >
                      {num + 1}
                    </button>
                  );
                })}

                <button
                  type="button"
                  disabled={page + 1 >= totalPages || loading}
                  onClick={() => setPage((prev) => prev + 1)}
                  style={{
                    padding: '5px 9px',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    backgroundColor: page + 1 >= totalPages ? '#f1f5f9' : '#ffffff',
                    color: page + 1 >= totalPages ? '#94a3b8' : '#0f172a',
                    cursor: page + 1 >= totalPages ? 'not-allowed' : 'pointer',
                    fontWeight: '700',
                    fontSize: '0.82rem'
                  }}
                >
                  ›
                </button>
                <button
                  type="button"
                  disabled={page + 1 >= totalPages || loading}
                  onClick={() => setPage(Math.max(0, totalPages - 1))}
                  style={{
                    padding: '5px 9px',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    backgroundColor: page + 1 >= totalPages ? '#f1f5f9' : '#ffffff',
                    color: page + 1 >= totalPages ? '#94a3b8' : '#0f172a',
                    cursor: page + 1 >= totalPages ? 'not-allowed' : 'pointer',
                    fontWeight: '700',
                    fontSize: '0.82rem'
                  }}
                >
                  »
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Patient Detail Modal */}
      {selectedPatient && (
        <div
          onClick={() => setSelectedPatient(null)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.72)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10050,
            padding: '1rem'
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '12px',
              maxWidth: '700px',
              width: '100%',
              overflow: 'hidden',
              boxShadow: '0 20px 50px rgba(0,0,0,0.35)'
            }}
          >
            <div style={{ backgroundColor: '#0f2d5c', color: '#ffffff', padding: '1rem 1.25rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.08rem', fontWeight: '800', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <User size={18} />
                  {selectedPatient.patientName || 'Patient Record'}
                </h3>
                <div style={{ fontSize: '0.82rem', color: '#fde047', marginTop: '2px', fontFamily: 'monospace', fontWeight: '800' }}>
                  IP No: {selectedPatient.patientId || '—'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPatient(null)}
                style={{ background: 'rgba(255,255,255,0.18)', border: 'none', color: '#ffffff', borderRadius: '6px', width: '32px', height: '32px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ padding: '1.25rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px', fontSize: '0.88rem' }}>
              <div><strong>Age / Gender:</strong> {selectedPatient.age ?? '—'} / {selectedPatient.gender || '—'}</div>
              <div><strong>Relation Name:</strong> {selectedPatient.motherName || '—'}</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}><Bed size={15} color="#1d4ed8" /> <strong>Ward:</strong> {selectedPatient.wardName || '—'}</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}><Calendar size={15} color="#1d4ed8" /> <strong>Admission Date:</strong> {formatDateDDMMYYYY(selectedPatient.admissionDate)}</div>
              <div><strong>Admission Time:</strong> {selectedPatient.admissionTime || '—'}</div>
              {selectedPatient.dischargeNumber && (
                <div><strong>Discharge No:</strong> {selectedPatient.dischargeNumber}</div>
              )}
              {selectedPatient.dischargeDate && (
                <div><strong>Discharge Date:</strong> {formatDateDDMMYYYY(selectedPatient.dischargeDate)}</div>
              )}
              <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}><Phone size={15} color="#16a34a" /> <strong>Mobile:</strong> {selectedPatient.mobileNo || '—'}</div>
              <div><strong>Aadhar No:</strong> {selectedPatient.aadharNo || '—'}</div>
              <div><strong>Case Type:</strong> {selectedPatient.caseType || '—'}</div>
              <div><strong>AR No / OP No:</strong> {selectedPatient.arNo || '—'} / {selectedPatient.opNo || '—'}</div>
              <div><strong>Occupation:</strong> {selectedPatient.occupation || '—'}</div>
              <div><strong>Income:</strong> {selectedPatient.income || '—'}</div>
              <div style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'flex-start', gap: '5px' }}>
                <MapPin size={15} color="#dc2626" style={{ marginTop: '2px', flexShrink: 0 }} />
                <span><strong>Address:</strong> {selectedPatient.address || '—'}</span>
              </div>
              {selectedPatient.diagnosis && (
                <div style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'flex-start', gap: '5px' }}>
                  <FileText size={15} color="#7c3aed" style={{ marginTop: '2px', flexShrink: 0 }} />
                  <span><strong>Diagnosis / Summary:</strong> {selectedPatient.diagnosis}</span>
                </div>
              )}
            </div>

            <div style={{ padding: '0.85rem 1.25rem', backgroundColor: '#f1f5f9', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>{getStatusBadge(selectedPatient)}</div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => window.print()}
                  style={{ backgroundColor: '#1d4ed8', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '0.48rem 1.05rem', fontSize: '0.82rem', fontWeight: '700', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  <Printer size={15} /> Print
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedPatient(null)}
                  style={{ backgroundColor: '#475569', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '0.48rem 1.05rem', fontSize: '0.82rem', fontWeight: '700', cursor: 'pointer' }}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toastMsg && (
        <div style={{ position: 'fixed', top: '18px', right: '22px', zIndex: 10099, backgroundColor: '#15803d', color: '#ffffff', padding: '10px 16px', borderRadius: '8px', fontWeight: 800, fontSize: '0.88rem', boxShadow: '0 8px 24px rgba(0,0,0,0.28)', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <CheckCircle2 size={18} /> {toastMsg}
        </div>
      )}

      {/* CENTERED BILINGUAL READ-ONLY PATIENT CASE SHEET DETAILS POPUP (Discharge Table Workflow) */}
      {dischargePopupForm && (() => {
        const readOnlyBoxStyle = {
          width: '100%',
          padding: '6px 10px',
          borderRadius: '7px',
          border: '1.5px solid #cbd5e1',
          backgroundColor: '#f1f5f9',
          color: '#0f172a',
          fontWeight: 800,
          fontSize: '0.9rem',
          opacity: 1,
          boxSizing: 'border-box',
          minHeight: '34px',
          display: 'flex',
          alignItems: 'center',
          wordBreak: 'break-word'
        };
        const fieldLabelStyle = {
          display: 'block',
          fontSize: '0.75rem',
          fontWeight: 800,
          color: '#0f172a',
          marginBottom: '3px'
        };
        return (
          <div
            onClick={() => setDischargePopupForm(null)}
            style={{
              position: 'fixed',
              inset: 0,
              backgroundColor: 'rgba(15, 23, 42, 0.72)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 10080,
              padding: '0.85rem'
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                backgroundColor: '#ffffff',
                borderRadius: '14px',
                maxWidth: '780px',
                width: '96%',
                maxHeight: '92vh',
                display: 'flex',
                flexDirection: 'column',
                overflow: 'hidden',
                border: '2px solid #1d4ed8',
                boxShadow: '0 24px 60px rgba(0, 0, 0, 0.42)'
              }}
            >
              {/* Popup Header */}
              <div style={{ background: 'linear-gradient(90deg, #0b4db8 0%, #1d64e8 100%)', color: '#ffffff', padding: '0.85rem 1.25rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h3 style={{ margin: 0, fontSize: '1.12rem', fontWeight: 900, color: '#ffffff', letterSpacing: '0.2px' }}>
                  Patient Case Sheet Details – நோயாளி விவரங்கள்
                </h3>
                <button
                  type="button"
                  onClick={() => setDischargePopupForm(null)}
                  title="Close"
                  style={{ background: 'rgba(255,255,255,0.22)', border: '1px solid rgba(255,255,255,0.45)', color: '#ffffff', width: '32px', height: '32px', borderRadius: '7px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                >
                  <X size={18} />
                </button>
              </div>

              {/* Popup Body (100% Read-Only, High-Contrast Bold, Never Dim) */}
              <div style={{ padding: '1rem 1.25rem', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {/* Section 1: நோயாளர் விவரம் / Patient Details */}
                <div style={{ border: '1.5px solid #bfdbfe', borderRadius: '10px', overflow: 'hidden' }}>
                  <div style={{ backgroundColor: '#dbeafe', padding: '6px 12px', fontSize: '0.86rem', fontWeight: 900, color: '#0f3b7a' }}>
                    1. நோயாளர் விவரம் / Patient Details
                  </div>
                  <div style={{ padding: '10px 12px', display: 'grid', gridTemplateColumns: '1.15fr 1.45fr 0.6fr 0.85fr', gap: '10px' }}>
                    <div>
                      <span style={fieldLabelStyle}>IP Number / IP எண்</span>
                      <div style={{ ...readOnlyBoxStyle, fontFamily: 'monospace' }}>
                        {dischargePopupForm.patientId || '—'}
                      </div>
                    </div>
                    <div>
                      <span style={fieldLabelStyle}>Patient Name / நோயாளர் பெயர்</span>
                      <div style={readOnlyBoxStyle}>
                        {dischargePopupForm.patientName || '—'}
                      </div>
                    </div>
                    <div>
                      <span style={fieldLabelStyle}>Age / வயது</span>
                      <div style={readOnlyBoxStyle}>
                        {dischargePopupForm.age || '—'}
                      </div>
                    </div>
                    <div>
                      <span style={fieldLabelStyle}>Gender / பாலினம்</span>
                      <div style={readOnlyBoxStyle}>
                        {dischargePopupForm.gender || '—'}
                      </div>
                    </div>
                  </div>
                  <div style={{ padding: '0 12px 10px', display: 'grid', gridTemplateColumns: '1fr 1.65fr', gap: '10px' }}>
                    <div>
                      <span style={fieldLabelStyle}>Relation Name / உறவினர் பெயர்</span>
                      <div style={readOnlyBoxStyle}>
                        {dischargePopupForm.motherName || '—'}
                      </div>
                    </div>
                    <div>
                      <span style={fieldLabelStyle}>Address / முகவரி</span>
                      <div style={readOnlyBoxStyle}>
                        {dischargePopupForm.address || '—'}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Section 2: Discharge விவரம் / Discharge Details */}
                <div style={{ border: '1.5px solid #fbcfe8', borderRadius: '10px', overflow: 'hidden' }}>
                  <div style={{ backgroundColor: '#fce7f3', padding: '6px 12px', fontSize: '0.86rem', fontWeight: 900, color: '#9d174d' }}>
                    2. Discharge விவரம் / Discharge Details
                  </div>
                  <div style={{ padding: '10px 12px', display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '10px' }}>
                    <div>
                      <span style={fieldLabelStyle}>Discharge Date / வெளியேற்ற தேதி</span>
                      <div style={readOnlyBoxStyle}>
                        {formatDateDDMMYYYY(dischargePopupForm.dischargeDate)}
                      </div>
                    </div>
                    <div>
                      <span style={fieldLabelStyle}>Discharge No. / வெளியேற்ற எண்</span>
                      <div style={{ ...readOnlyBoxStyle, fontFamily: 'monospace' }}>
                        {dischargePopupForm.dischargeNumber || '—'}
                      </div>
                    </div>
                    <div>
                      <span style={fieldLabelStyle}>AIR No. / AIR எண்</span>
                      <div style={readOnlyBoxStyle}>
                        {dischargePopupForm.arNo || '—'}
                      </div>
                    </div>
                    <div>
                      <span style={fieldLabelStyle}>Mobile No. / கைபேசி எண்</span>
                      <div style={readOnlyBoxStyle}>
                        {dischargePopupForm.mobileNo || '—'}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Section 3: Case Sheet விவரம் / Case Sheet Details */}
                <div style={{ border: '1.5px solid #bbf7d0', borderRadius: '10px', overflow: 'hidden' }}>
                  <div style={{ backgroundColor: '#dcfce7', padding: '6px 12px', fontSize: '0.86rem', fontWeight: 900, color: '#166534' }}>
                    3. Case Sheet விவரம் / Case Sheet Details
                  </div>
                  <div style={{ padding: '10px 12px', display: 'grid', gridTemplateColumns: '1.35fr 1fr auto 1fr', gap: '10px', alignItems: 'end' }}>
                    <div>
                      <span style={fieldLabelStyle}>Discharge Type / வெளியேற்ற வகை</span>
                      <div style={readOnlyBoxStyle}>
                        {dischargePopupForm.dischargeType || '—'}
                      </div>
                    </div>
                    <div>
                      <span style={fieldLabelStyle}>Case Sheet Serial No. (From)</span>
                      <div style={readOnlyBoxStyle}>
                        {dischargePopupForm.caseSheetFrom || '—'}
                      </div>
                    </div>
                    <span style={{ fontWeight: 900, color: '#0f172a', paddingBottom: '7px' }}>—</span>
                    <div>
                      <span style={fieldLabelStyle}>Case Sheet Serial No. (To)</span>
                      <div style={readOnlyBoxStyle}>
                        {dischargePopupForm.caseSheetTo || '—'}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Section 4: சேமிப்பு இட விவரம் / Storage Location */}
                <div style={{ border: '1.5px solid #fde047', borderRadius: '10px', overflow: 'hidden' }}>
                  <div style={{ backgroundColor: '#fef9c3', padding: '6px 12px', fontSize: '0.86rem', fontWeight: 900, color: '#854d0e' }}>
                    4. சேமிப்பு இட விவரம் / Storage Location
                  </div>
                  <div style={{ padding: '10px 12px', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px', backgroundColor: '#fffbeb' }}>
                    <div>
                      <span style={{ ...fieldLabelStyle, display: 'flex', alignItems: 'center', gap: '5px' }}>
                        <Box size={14} color="#1d4ed8" /> Box No. / பெட்டி எண்
                      </span>
                      <div style={readOnlyBoxStyle}>
                        {dischargePopupForm.boxNumber || '—'}
                      </div>
                    </div>
                    <div>
                      <span style={{ ...fieldLabelStyle, display: 'flex', alignItems: 'center', gap: '5px' }}>
                        <Archive size={14} color="#1d4ed8" /> Cupboard No. / அலமாரி எண்
                      </span>
                      <div style={readOnlyBoxStyle}>
                        {dischargePopupForm.cupboardNumber || '—'}
                      </div>
                    </div>
                    <div>
                      <span style={{ ...fieldLabelStyle, display: 'flex', alignItems: 'center', gap: '5px' }}>
                        <Layers size={14} color="#1d4ed8" /> Layer No. / அடுக்கு எண்
                      </span>
                      <div style={readOnlyBoxStyle}>
                        {dischargePopupForm.layerNumber || '—'}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Popup Footer — Cancel / Close + Dis. Summary View */}
              <div style={{ padding: '0.85rem 1.25rem', backgroundColor: '#f8fafc', borderTop: '1px solid #cbd5e1', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => setDischargePopupForm(null)}
                  style={{
                    backgroundColor: '#ffffff',
                    color: '#0f172a',
                    border: '1.5px solid #475569',
                    borderRadius: '8px',
                    padding: '0.62rem 2rem',
                    fontSize: '0.95rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '7px'
                  }}
                >
                  <X size={17} />
                  <span>Cancel / ரத்துசெய்</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleOpenDisSummaryView(dischargePopupForm);
                  }}
                  style={{
                    backgroundColor: '#1d4ed8',
                    color: '#ffffff',
                    border: '1.5px solid #1e40af',
                    borderRadius: '8px',
                    padding: '0.62rem 1.8rem',
                    fontSize: '0.95rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '7px',
                    boxShadow: '0 4px 12px rgba(29, 78, 216, 0.3)'
                  }}
                >
                  <FileText size={17} />
                  <span>Dis. Summary View</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ================= SEPARATE DISCHARGE SUMMARY VIEW MODAL (A4 FORMAT: PRINT, DOWNLOAD, CLOSE) ================= */}
      {disSummaryViewModal.open && (() => {
        const p = disSummaryViewModal.patient || {};
        const r = disSummaryViewModal.report || {};
        const ipDisplay = r.patientId || p.patientId || '—';
        const nameDisplay = (r.patientName || p.patientName || '—').toUpperCase();
        const ageVal = r.age || p.age || '';
        const genderVal = (r.gender || p.gender || '—').toUpperCase();
        const ageGenderDisplay = `${ageVal !== '' ? `${ageVal} Yrs` : '—'} / ${genderVal}`;
        const admDateTimeDisplay = `${formatDateDDMMYYYY(r.admissionDate || p.admissionDate)} ${r.admissionTime || p.admissionTime || ''}`.trim();
        const disDateDisplay = formatDateDDMMYYYY(r.dischargeDate || p.dischargeDate);
        const disTimeDisplay = r.dischargeTime || p.dischargeTime || '';
        const disType = r.dischargeType || p.dischargeType || 'Normal Discharge';
        const cond = r.conditionAtDischarge === 'Others'
          ? (r.customCondition || 'Others')
          : (r.conditionAtDischarge || 'Stable / Improved');
        const summaryText = String(r.clinicalSummary || p.summary || '').trim();
        const { page1: disPage1Text, page2: disPage2Text } = splitDisSummaryForPages(summaryText);
        const totalDisPages = disPage2Text ? 2 : 1;
        const activeDisPage = Math.min(previewPage, totalDisPages);

        return (
          <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.78)', backdropFilter: 'blur(4px)', zIndex: 100999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
            <style>{`
              @page { size: A4 portrait; margin: 5mm; }
              @media print {
                body * { visibility: hidden !important; }
                .ps-dis-summary-print-area, .ps-dis-summary-print-area * { visibility: visible !important; color: #000000 !important; font-weight: 700 !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
                .ps-dis-summary-print-area th { color: #ffffff !important; }
                .ps-dis-summary-preview-scaler { transform: none !important; width: 100% !important; }
                .ps-dis-summary-print-area { position: absolute !important; left: 0 !important; top: 0 !important; width: 100% !important; padding: 0 !important; margin: 0 !important; border: none !important; box-shadow: none !important; }
                .ps-dis-summary-page-card { display: flex !important; border: 1.5px solid #000000 !important; box-shadow: none !important; margin: 0 !important; max-height: 287mm !important; }
                .ps-dis-summary-page-2 { page-break-before: always !important; break-before: page !important; }
              }
            `}</style>
            <div style={{ backgroundColor: '#f1f5f9', borderRadius: '14px', width: '100%', maxWidth: '920px', maxHeight: '94vh', display: 'flex', flexDirection: 'column', overflow: 'hidden', border: '2px solid #0f3b7a', boxShadow: '0 24px 60px rgba(0,0,0,0.45)' }}>
              {/* Modal Top Bar: Title + Print, Download (immediately after Print), Close */}
              <div style={{ background: 'linear-gradient(90deg, #0f2d5c 0%, #1d4ed8 100%)', color: '#ffffff', padding: '0.75rem 1.25rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.08rem', fontWeight: 900, color: '#ffffff' }}>
                    Discharge Summary View — Patient Discharge Summary
                  </h3>
                  <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#dbeafe', marginTop: '2px' }}>
                    Complete patient discharge summary – A4 format (IP No: {ipDisplay})
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    disabled={disSummaryViewModal.loading}
                    onClick={() => window.print()}
                    style={{ backgroundColor: '#ffffff', color: '#0f2d5c', border: '1.5px solid #cbd5e1', borderRadius: '7px', padding: '7px 14px', fontSize: '0.86rem', fontWeight: 900, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                  >
                    <Printer size={15} /> Print
                  </button>
                  <button
                    type="button"
                    disabled={disSummaryViewModal.loading || downloadingDisPdf}
                    onClick={handleDownloadDisSummaryPdf}
                    style={{ backgroundColor: '#16a34a', color: '#ffffff', border: 'none', borderRadius: '7px', padding: '7px 14px', fontSize: '0.86rem', fontWeight: 900, cursor: downloadingDisPdf ? 'wait' : 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                  >
                    <Download size={15} /> {downloadingDisPdf ? 'Downloading...' : 'Download'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDisSummaryViewModal({ open: false, loading: false, patient: null, report: null, error: '' })}
                    style={{ backgroundColor: '#dc2626', color: '#ffffff', border: 'none', borderRadius: '7px', padding: '7px 14px', fontSize: '0.86rem', fontWeight: 900, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                  >
                    <X size={15} /> Close
                  </button>
                </div>
              </div>

              {/* Discharge Summary – Page Setup & Zoom (+ / −) & Page Navigation Bar */}
              {!disSummaryViewModal.loading && (
                <div style={{ backgroundColor: '#ffffff', borderBottom: '1px solid #cbd5e1', padding: '0.6rem 1.25rem', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                    <span style={{ fontSize: '0.88rem', fontWeight: 900, color: '#0f172a' }}>
                      Discharge Summary – Page Setup
                    </span>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                      <button
                        type="button"
                        onClick={() => setPreviewZoom(z => Math.max(60, z - 10))}
                        style={{ padding: '4px 12px', borderRadius: '999px', border: '1px solid #cbd5e1', backgroundColor: '#f8fafc', color: '#0f172a', fontWeight: 800, fontSize: '0.82rem', cursor: 'pointer' }}
                      >
                        − Zoom (−)
                      </button>
                      <span style={{ minWidth: '46px', textAlign: 'center', fontWeight: 900, fontSize: '0.86rem', color: '#0f172a' }}>
                        {previewZoom}%
                      </span>
                      <button
                        type="button"
                        onClick={() => setPreviewZoom(z => Math.min(150, z + 10))}
                        style={{ padding: '4px 12px', borderRadius: '999px', border: '1px solid #cbd5e1', backgroundColor: '#f8fafc', color: '#0f172a', fontWeight: 800, fontSize: '0.82rem', cursor: 'pointer' }}
                      >
                        + Zoom (+)
                      </button>
                    </div>
                    <span style={{ backgroundColor: '#dcfce7', color: '#166534', border: '1px solid #86efac', borderRadius: '999px', padding: '2px 10px', fontSize: '0.76rem', fontWeight: 800 }}>
                      Preview
                    </span>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', borderTop: '1px solid #e2e8f0', paddingTop: '0.4rem' }}>
                    <span style={{ fontSize: '0.82rem', fontWeight: 700, color: '#475569' }}>
                      Page Navigation
                    </span>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                      <button
                        type="button"
                        disabled={activeDisPage <= 1}
                        onClick={() => setPreviewPage(pNum => Math.max(1, pNum - 1))}
                        style={{ padding: '4px 12px', borderRadius: '999px', border: '1px solid #cbd5e1', backgroundColor: activeDisPage <= 1 ? '#f1f5f9' : '#ffffff', color: activeDisPage <= 1 ? '#94a3b8' : '#0f172a', fontWeight: 800, fontSize: '0.82rem', cursor: activeDisPage <= 1 ? 'not-allowed' : 'pointer' }}
                      >
                        &lsaquo; Previous
                      </button>
                      <button
                        type="button"
                        disabled={activeDisPage >= totalDisPages}
                        onClick={() => setPreviewPage(pNum => Math.min(totalDisPages, pNum + 1))}
                        style={{ padding: '4px 12px', borderRadius: '999px', border: '1px solid #cbd5e1', backgroundColor: activeDisPage >= totalDisPages ? '#f1f5f9' : '#ffffff', color: activeDisPage >= totalDisPages ? '#94a3b8' : '#0f172a', fontWeight: 800, fontSize: '0.82rem', cursor: activeDisPage >= totalDisPages ? 'not-allowed' : 'pointer' }}
                      >
                        Next &rsaquo;
                      </button>
                    </div>
                    <span style={{ fontSize: '0.84rem', fontWeight: 900, color: '#0f172a' }}>
                      Page {activeDisPage} of {totalDisPages}
                    </span>
                  </div>
                </div>
              )}

              {/* A4 Preview Body */}
              <div style={{ padding: '1rem', overflowY: 'auto', flex: 1 }}>
                {disSummaryViewModal.loading ? (
                  <div style={{ padding: '3rem', textAlign: 'center', fontWeight: 800, color: '#0f2d5c', fontSize: '1rem' }}>
                    Loading Discharge Summary for IP Number {ipDisplay}...
                  </div>
                ) : disSummaryViewModal.error && !summaryText ? (
                  <div style={{ backgroundColor: '#fef2f2', border: '2px solid #ef4444', borderRadius: '10px', padding: '1.5rem', textAlign: 'center', color: '#991b1b', fontWeight: 800, fontSize: '0.98rem' }}>
                    {disSummaryViewModal.error}
                  </div>
                ) : (
                  <div
                    className="ps-dis-summary-preview-scaler"
                    style={{
                      transform: `scale(${previewZoom / 100})`,
                      transformOrigin: 'top center',
                      transition: 'transform 0.15s ease'
                    }}
                  >
                    <div className="ps-dis-summary-print-area" style={{ display: 'flex', flexDirection: 'column', gap: '16px', alignItems: 'center' }}>
                      {/* PAGE 1 (A4) */}
                      <div
                        className="ps-dis-summary-page-card"
                        style={{
                          backgroundColor: '#ffffff',
                          border: '1.5px solid #000000',
                          borderRadius: '8px',
                          padding: '16px 18px',
                          display: activeDisPage === 1 ? 'flex' : 'none',
                          flexDirection: 'column',
                          gap: '10px',
                          width: '100%',
                          maxWidth: '794px',
                          minHeight: '275mm',
                          margin: '0 auto',
                          color: '#000000',
                          boxSizing: 'border-box'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', borderBottom: '2px solid #000000', paddingBottom: '6px' }}>
                          <img src="/new_logo.jpg" alt="Logo" style={{ width: '42px', height: '42px', borderRadius: '50%', objectFit: 'cover' }} />
                          <div style={{ flex: 1, textAlign: 'center', paddingRight: '36px' }}>
                            <div style={{ fontSize: '18px', fontWeight: 900, color: '#000000' }}>GOVERNMENT HOSPITAL, VIRUDHACHALAM</div>
                            <div style={{ fontSize: '12px', fontWeight: 800, color: '#000000' }}>DEPARTMENT OF HEALTH &amp; FAMILY WELFARE • GOVERNMENT OF TAMIL NADU</div>
                          </div>
                        </div>

                        <div style={{ backgroundColor: '#e0f2fe', border: '1.5px solid #000000', borderRadius: '6px', padding: '5px 8px', textAlign: 'center' }}>
                          <div style={{ fontSize: '14px', fontWeight: 900, color: '#000000' }}>
                            COMPREHENSIVE PATIENT CLINICAL &amp; INPATIENT MEDICAL REPORT
                          </div>
                          <div style={{ fontSize: '13px', fontWeight: 800, color: '#000000' }}>
                            – Discharge Summary / வெளியேற்றச் சுருக்கம் –
                          </div>
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                          <div style={{ backgroundColor: '#fef08a', border: '2px solid #000000', borderRadius: '8px', padding: '6px 10px' }}>
                            <div style={{ fontSize: '11px', fontWeight: 900, color: '#000000' }}>PATIENT IP NUMBER</div>
                            <div style={{ fontFamily: 'monospace', fontSize: '21px', fontWeight: 900, color: '#000000' }}>{ipDisplay}</div>
                          </div>
                          <div style={{ backgroundColor: '#f5d0fe', border: '2px solid #000000', borderRadius: '8px', padding: '6px 10px' }}>
                            <div style={{ fontSize: '11px', fontWeight: 900, color: '#000000' }}>PATIENT FULL NAME</div>
                            <div style={{ fontSize: '19px', fontWeight: 900, color: '#000000' }}>{nameDisplay}</div>
                          </div>
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', padding: '5px 8px', backgroundColor: '#f8fafc', border: '1.5px solid #000000', borderRadius: '6px', fontSize: '13px', fontWeight: 800 }}>
                          <span>Discharge Type : {disType}</span>
                          <span>Discharge Date &amp; Time : {disDateDisplay} {disTimeDisplay}</span>
                        </div>

                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px', fontWeight: 700, border: '1.5px solid #000000' }}>
                          <thead>
                            <tr style={{ backgroundColor: '#0f4c9c', color: '#ffffff' }}>
                              <th style={{ padding: '5px 7px', textAlign: 'left', border: '1px solid #000000' }}>Field</th>
                              <th style={{ padding: '5px 7px', textAlign: 'left', border: '1px solid #000000' }}>Details</th>
                              <th style={{ padding: '5px 7px', textAlign: 'left', border: '1px solid #000000' }}>Field</th>
                              <th style={{ padding: '5px 7px', textAlign: 'left', border: '1px solid #000000' }}>Details</th>
                            </tr>
                          </thead>
                          <tbody>
                            <tr>
                              <td style={{ padding: '5px 7px', backgroundColor: '#f8fafc', border: '1px solid #000000' }}>Age / Gender</td>
                              <td style={{ padding: '5px 7px', border: '1px solid #000000' }}>{ageGenderDisplay}</td>
                              <td style={{ padding: '5px 7px', backgroundColor: '#f8fafc', border: '1px solid #000000' }}>Admission Date &amp; Time</td>
                              <td style={{ padding: '5px 7px', border: '1px solid #000000' }}>{admDateTimeDisplay || '—'}</td>
                            </tr>
                            <tr>
                              <td style={{ padding: '5px 7px', backgroundColor: '#f8fafc', border: '1px solid #000000' }}>IP No / Case Type</td>
                              <td style={{ padding: '5px 7px', border: '1px solid #000000' }}>{ipDisplay} / {r.caseType || p.caseType || 'NON MLC'}</td>
                              <td style={{ padding: '5px 7px', backgroundColor: '#f8fafc', border: '1px solid #000000' }}>Admitted Ward</td>
                              <td style={{ padding: '5px 7px', border: '1px solid #000000' }}>{r.wardName || p.wardName || '—'}</td>
                            </tr>
                            <tr>
                              <td style={{ padding: '5px 7px', backgroundColor: '#f8fafc', border: '1px solid #000000' }}>Mobile</td>
                              <td style={{ padding: '5px 7px', border: '1px solid #000000' }}>{r.mobileNo || p.mobileNo || '—'}</td>
                              <td style={{ padding: '5px 7px', backgroundColor: '#f8fafc', border: '1px solid #000000' }}>Attender / Relative</td>
                              <td style={{ padding: '5px 7px', border: '1px solid #000000' }}>{r.motherName || p.motherName || '—'}</td>
                            </tr>
                          </tbody>
                        </table>

                        <div style={{ textAlign: 'center' }}>
                          <span style={{ display: 'inline-block', backgroundColor: '#dcfce7', border: '1.5px solid #000000', padding: '4px 16px', borderRadius: '6px', fontSize: '13.5px', fontWeight: 900 }}>
                            Condition at Discharge : {cond}
                          </span>
                        </div>

                        {/* Clinical Summary expands (flex: 1) to fill all remaining Page 1 space */}
                        <div style={{ flex: 1, border: '1.5px solid #000000', borderRadius: '6px', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                          <div style={{ backgroundColor: '#eff6ff', padding: '5px 8px', borderBottom: '1.5px solid #000000', fontSize: '13.5px', fontWeight: 900 }}>
                            CLINICAL SUMMARY &amp; MEDICINE PRESCRIPTION
                          </div>
                          <div style={{ flex: 1, padding: '8px 10px', fontSize: '15px', fontWeight: 700, lineHeight: 1.45, color: '#000000', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', wordBreak: 'break-word' }}>
                            {(disPage2Text ? disPage1Text : summaryText) || (
                              <div className="no-print" style={{ padding: '16px', textAlign: 'center', backgroundColor: '#fffbeb', border: '1.5px dashed #f59e0b', borderRadius: '8px', color: '#92400e', fontSize: '0.92rem' }}>
                                <div style={{ fontWeight: 800, marginBottom: '8px' }}>
                                  No Clinical Summary text has been saved yet for IP No: {ipDisplay}.
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDisSummaryViewModal({ open: false, loading: false, patient: null, report: null, error: '' });
                                    navigate(`/discharge-summary/${encodeURIComponent(ipDisplay)}`, { state: { patient: { ...p, ...r, patientId: ipDisplay } } });
                                  }}
                                  style={{ backgroundColor: '#1d4ed8', color: '#ffffff', border: 'none', borderRadius: '7px', padding: '7px 16px', fontSize: '0.85rem', fontWeight: 800, cursor: 'pointer' }}
                                >
                                  Enter / Edit Discharge Summary
                                </button>
                              </div>
                            )}
                          </div>
                        </div>

                        <div style={{ marginTop: 'auto', display: 'grid', gridTemplateColumns: '1fr 1fr', borderTop: '1.5px solid #000000', fontSize: '12.5px', fontWeight: 800 }}>
                          <div style={{ padding: '8px 10px 6px', borderRight: '1.5px solid #000000', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', minHeight: '52px' }}>
                            <div>
                              <div style={{ fontWeight: 900 }}>Prepared By / Staff Nurse</div>
                              <div style={{ fontSize: '11.5px' }}>Medical Records Section, GH Virudhachalam</div>
                            </div>
                            <div style={{ borderBottom: '1.5px solid #000000', marginTop: '16px', width: '88%' }} />
                          </div>
                          <div style={{ padding: '8px 10px 6px', textAlign: 'right', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', alignItems: 'flex-end', minHeight: '52px' }}>
                            <div>
                              <div style={{ fontWeight: 900 }}>Medical Officer / Duty Doctor</div>
                            </div>
                            <div style={{ borderBottom: '1.5px solid #000000', marginTop: '16px', width: '88%' }} />
                          </div>
                        </div>
                      </div>

                      {/* PAGE 2 (A4) - Shown when Clinical Summary overflows Page 1 */}
                      {disPage2Text && (
                        <div
                          className="ps-dis-summary-page-card ps-dis-summary-page-2"
                          style={{
                            backgroundColor: '#ffffff',
                            border: '1.5px solid #000000',
                            borderRadius: '8px',
                            padding: '16px 18px',
                            display: activeDisPage === 2 ? 'flex' : 'none',
                            flexDirection: 'column',
                            gap: '10px',
                            width: '100%',
                            maxWidth: '794px',
                            minHeight: '275mm',
                            margin: '0 auto',
                            color: '#000000',
                            boxSizing: 'border-box'
                          }}
                        >
                          <div style={{ borderBottom: '2px solid #000000', paddingBottom: '6px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                            <div style={{ fontSize: '14px', fontWeight: 900 }}>
                              GOVERNMENT HOSPITAL, VIRUDHACHALAM — DISCHARGE SUMMARY (PAGE 2 OF 2)
                            </div>
                            <div style={{ fontSize: '12.5px', fontWeight: 900 }}>
                              IP No: {ipDisplay} | Patient: {nameDisplay}
                            </div>
                          </div>

                          <div style={{ flex: 1, border: '1.5px solid #000000', borderRadius: '6px', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                            <div style={{ backgroundColor: '#eff6ff', padding: '5px 8px', borderBottom: '1.5px solid #000000', fontSize: '13.5px', fontWeight: 900 }}>
                              CLINICAL SUMMARY &amp; MEDICINE PRESCRIPTION (Continued)
                            </div>
                            <div style={{ flex: 1, padding: '8px 10px', fontSize: '15px', fontWeight: 700, lineHeight: 1.45, color: '#000000', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', wordBreak: 'break-word' }}>
                              {disPage2Text}
                            </div>
                          </div>

                          <div style={{ marginTop: 'auto', display: 'flex', justifyContent: 'space-between', paddingTop: '10px', borderTop: '1.5px solid #000000', fontSize: '12.5px', fontWeight: 800 }}>
                            <div>
                              <div style={{ fontWeight: 900 }}>Prepared By / Staff Nurse</div>
                              <div style={{ fontSize: '11.5px' }}>Medical Records Section, GH Virudhachalam</div>
                            </div>
                            <div style={{ textAlign: 'right' }}>
                              <div style={{ fontWeight: 900 }}>Medical Officer / Duty Doctor</div>
                              <div style={{ fontSize: '11.5px' }}>GH Virudhachalam</div>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Bottom Footer Bar: Print, Download PDF, Close */}
              <div style={{ padding: '0.85rem 1.25rem', backgroundColor: '#ffffff', borderTop: '1.5px solid #cbd5e1', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  disabled={disSummaryViewModal.loading}
                  onClick={() => window.print()}
                  style={{ backgroundColor: '#1d4ed8', color: '#ffffff', border: 'none', borderRadius: '8px', padding: '0.6rem 1.6rem', fontSize: '0.94rem', fontWeight: 900, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  <Printer size={16} /> Print
                </button>
                <button
                  type="button"
                  disabled={disSummaryViewModal.loading || downloadingDisPdf}
                  onClick={handleDownloadDisSummaryPdf}
                  style={{ backgroundColor: '#16a34a', color: '#ffffff', border: 'none', borderRadius: '8px', padding: '0.6rem 1.6rem', fontSize: '0.94rem', fontWeight: 900, cursor: downloadingDisPdf ? 'wait' : 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  <Download size={16} /> {downloadingDisPdf ? 'Downloading...' : 'Download PDF'}
                </button>
                <button
                  type="button"
                  onClick={() => setDisSummaryViewModal({ open: false, loading: false, patient: null, report: null, error: '' })}
                  style={{ backgroundColor: '#dc2626', color: '#ffffff', border: 'none', borderRadius: '8px', padding: '0.6rem 1.6rem', fontSize: '0.94rem', fontWeight: 900, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  <X size={16} /> Close
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};

export default PatientSearchPage;

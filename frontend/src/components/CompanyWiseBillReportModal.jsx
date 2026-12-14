import React, { useState, useMemo, useEffect } from 'react';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { FileText, FileSpreadsheet, Eye, Download, X, Building2, Calendar, Filter, CheckCircle2 } from 'lucide-react';
import { fetchMasterCompanies, getInitialMasterCompanies } from '../utils/companyMasterIntegration';
import {
  exportStandardBillsToExcel,
  exportStandardBillsToPDF,
  exportDateWiseCompanyPendingBillsExcel,
  filterPendingBillsByRegisteredDate,
  getTodayLocalYmd,
} from '../utils/billExportUtils';

function extractCleanCompanyName(bill) {
  if (!bill) return 'UNKNOWN COMPANY';
  if (bill.companyName && String(bill.companyName).trim()) {
    return String(bill.companyName).trim().toUpperCase();
  }
  if (bill.companyNameAndAddress && String(bill.companyNameAndAddress).trim()) {
    const parts = String(bill.companyNameAndAddress).split(',');
    return (parts[0] || bill.companyNameAndAddress).trim().toUpperCase();
  }
  return 'UNKNOWN COMPANY';
}

function normalizeCompanyLookupKey(name) {
  return String(name || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

function parseAnyBillDateToIso(dateStr) {
  if (!dateStr) return '';
  const clean = String(dateStr).trim().split(/[T\s]/)[0];
  const ymd = clean.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (ymd) {
    return `${ymd[1]}-${ymd[2].padStart(2, '0')}-${ymd[3].padStart(2, '0')}`;
  }
  const dmy = clean.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  return '';
}

function formatBillDateDmy(dateStr) {
  const iso = parseAnyBillDateToIso(dateStr);
  if (!iso) return dateStr ? String(dateStr).trim() : '—';
  const [y, m, d] = iso.split('-');
  return `${d}-${m}-${y}`;
}

export function getBillCanonicalWorkflowStatus(bill, isForwardedSet = new Set()) {
  if (!bill) return 'Pending';
  const regKey = bill.billRegisterNo ? String(bill.billRegisterNo).trim().toUpperCase() : '';
  const st = String(bill.billStatus || bill.status || '').toUpperCase();
  const stg = String(bill.currentStage || '').toUpperCase();
  const pp = String(bill.pendingPaid || '').toUpperCase();

  if (pp === 'PAID' || st === 'PAID_CLOSED' || st === 'COMPLETED' || stg === 'PAID_CLOSED' || stg === 'JAO') {
    return 'Completed';
  }
  if (bill.batchNo || st.includes('PROCESSING') || ['A2', 'B2', 'A3', 'B3', 'OS', 'SUPERINTENDENT'].includes(stg)) {
    return 'Processing';
  }
  if (
    (regKey && isForwardedSet.has(regKey)) ||
    ['A1', 'B1', 'A4', 'B4', 'CMCHIS'].includes(stg) ||
    st.startsWith('FORWARDED_TO_') ||
    st.startsWith('FORWARDED TO ') ||
    Boolean(bill.b1ReceivedAt || bill.cmchisReceivedAt)
  ) {
    return bill.b1ReceivedAt || bill.cmchisReceivedAt ? 'Received by B1' : 'Forwarded to B1';
  }
  return 'Pending';
}

export function buildCompanyWiseGroupedData(billsList = [], masterCompanies = []) {
  // Build Company Name -> Master Company ID & Canonical Name map (sorted by id DESC so canonical IDs like 956 take priority)
  const masterByNormName = new Map();
  const masterById = new Map();

  const sortedMaster = [...(Array.isArray(masterCompanies) ? masterCompanies : [])]
    .filter(Boolean)
    .sort((a, b) => (Number(b.id) || 0) - (Number(a.id) || 0));

  sortedMaster.forEach((mc) => {
    if (!mc || !mc.name) return;
    const cId = mc.companyCode
      ? String(mc.companyCode).trim().toUpperCase().replace(/^(COMP-|C)0*(\d+)$/, 'C$2')
      : mc.id != null
        ? `C${Number(mc.id)}`
        : `C${normalizeCompanyLookupKey(mc.name).slice(0, 12)}`;
    const rawName = String(mc.name).trim().toUpperCase();
    const baseName = rawName.split(',')[0].trim();
    const normFull = normalizeCompanyLookupKey(rawName);
    const normBase = normalizeCompanyLookupKey(baseName);
    const entry = { companyId: cId, rawId: mc.id, companyName: baseName || rawName };
    if (normFull && !masterByNormName.has(normFull)) {
      masterByNormName.set(normFull, entry);
    }
    if (normBase && !masterByNormName.has(normBase)) {
      masterByNormName.set(normBase, entry);
    }
    if (mc.id != null) {
      masterById.set(String(mc.id), entry);
      masterById.set(cId, entry);
    }
  });

  // Group bills by Company ID
  const groupsMap = new Map();

  (Array.isArray(billsList) ? billsList : []).forEach((bill) => {
    if (!bill) return;
    const rawName = extractCleanCompanyName(bill);
    const norm = normalizeCompanyLookupKey(rawName);
    const explicitId = bill.companyId != null ? String(bill.companyId) : '';
    const matchedMaster =
      (explicitId && masterById.get(explicitId)) ||
      (norm && masterByNormName.get(norm)) ||
      null;

    const companyId = matchedMaster
      ? matchedMaster.companyId
      : `C${norm || 'UNKNOWN'}`;
    const canonicalCompanyName = matchedMaster
      ? matchedMaster.companyName
      : rawName;

    if (!groupsMap.has(companyId)) {
      groupsMap.set(companyId, {
        companyId,
        companyName: canonicalCompanyName,
        bills: [],
        totalAmount: 0
      });
    }
    const grp = groupsMap.get(companyId);
    const amt = Math.round(Number(bill.amount ?? bill.billNetAmount ?? 0) || 0);
    grp.bills.push({
      ...bill,
      companyId,
      canonicalCompanyName,
      numericAmount: amt
    });
    grp.totalAmount += amt;
  });

  // Sort Company groups alphabetically by Company Name
  const sortedGroups = Array.from(groupsMap.values()).sort((a, b) =>
    a.companyName.localeCompare(b.companyName, undefined, { sensitivity: 'base' })
  );

  // Within each company group, sort bills by Bill Register No / Invoice No and assign Company-wise Serial Number 1, 2, 3...
  const flatRowsWithCompanySerial = [];
  const abstractRows = [];
  let grandTotalBills = 0;
  let grandTotalAmount = 0;

  sortedGroups.forEach((grp, gIdx) => {
    grp.bills.sort((a, b) => {
      const rA = String(a.billRegisterNo || '');
      const rB = String(b.billRegisterNo || '');
      return rA.localeCompare(rB, undefined, { numeric: true, sensitivity: 'base' });
    });

    grp.bills.forEach((b, idxInCompany) => {
      const companySerialNo = idxInCompany + 1; // Starts at 1 for EVERY company!
      const enriched = {
        ...b,
        companySerialNo,
        companyGroupIndex: gIdx + 1
      };
      grp.bills[idxInCompany] = enriched;
      flatRowsWithCompanySerial.push(enriched);
    });

    grandTotalBills += grp.bills.length;
    grandTotalAmount += grp.totalAmount;

    abstractRows.push({
      sNo: gIdx + 1,
      companyId: grp.companyId,
      companyName: grp.companyName,
      billCount: grp.bills.length,
      totalAmount: grp.totalAmount
    });
  });

  return {
    companyGroups: sortedGroups,
    flatRowsWithCompanySerial,
    abstractRows,
    grandTotalBills,
    grandTotalAmount
  };
}

export default function CompanyWiseBillReportModal({
  dashboardMode = 'BILLING_ENTRY', // 'BILLING_ENTRY' | 'B1_ASSISTANT'
  dashboardTitle = '',
  pendingBills = [],
  forwardedBills = [],
  allBills = [],
  receivedBills = [],
  processingBills = [],
  completedBills = [],
  compactLabels = false
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [showDateWiseExcelModal, setShowDateWiseExcelModal] = useState(false);
  const [dwDateMode, setDwDateMode] = useState('TODAY'); // 'TODAY' | 'RANGE'
  const [dwFromDate, setDwFromDate] = useState(() => getTodayLocalYmd());
  const [dwToDate, setDwToDate] = useState(() => getTodayLocalYmd());
  const [dwExporting, setDwExporting] = useState(false);
  const [reportType, setReportType] = useState(
    dashboardMode === 'B1_ASSISTANT' ? 'RECEIVED' : 'PENDING'
  );
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [selectedCompanyFilter, setSelectedCompanyFilter] = useState('ALL');
  const [masterCompanies, setMasterCompanies] = useState(() => getInitialMasterCompanies());

  useEffect(() => {
    let mounted = true;
    fetchMasterCompanies().then((list) => {
      if (mounted && Array.isArray(list) && list.length > 0) {
        setMasterCompanies(list);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  const reportTypeOptions = useMemo(() => {
    if (dashboardMode === 'B1_ASSISTANT') {
      return [
        { value: 'RECEIVED', label: 'Received Bills Report (B1 Received)' },
        { value: 'PENDING_PROCESSING', label: 'Pending Processing Bills' },
        { value: 'COMPLETED', label: 'Completed Bills Report' },
        { value: 'COMPANY_WISE', label: 'Company-wise Bills Report' },
        { value: 'ABSTRACT', label: 'Company-wise Abstract Report' },
        { value: 'DATE_WISE', label: 'Date-wise Bills Report' }
      ];
    }
    return [
      { value: 'PENDING', label: 'Pending Bills Report (Unforwarded Only)' },
      { value: 'FORWARDED', label: 'Forwarded Bills Report (Sent to B1)' },
      { value: 'COMPANY_WISE', label: 'Company-wise Bills Report' },
      { value: 'ABSTRACT', label: 'Company-wise Abstract Report' },
      { value: 'DATE_WISE', label: 'Date-wise Bills Report' }
    ];
  }, [dashboardMode]);

  const activeSourceList = useMemo(() => {
    if (dashboardMode === 'B1_ASSISTANT') {
      if (reportType === 'PENDING_PROCESSING') {
        return processingBills.length > 0 ? processingBills : receivedBills;
      }
      if (reportType === 'COMPLETED') {
        return completedBills;
      }
      return receivedBills;
    } else {
      if (reportType === 'FORWARDED') {
        return forwardedBills;
      }
      // For PENDING, COMPANY_WISE, ABSTRACT, DATE_WISE in Billing Entry Dashboard: default to Pending Bills (or all if user chooses Forwarded)
      return pendingBills;
    }
  }, [
    dashboardMode,
    reportType,
    pendingBills,
    forwardedBills,
    receivedBills,
    processingBills,
    completedBills
  ]);

  // Filter by Date Range & Company Filter
  const dateAndCompanyFilteredBills = useMemo(() => {
    return (Array.isArray(activeSourceList) ? activeSourceList : []).filter((b) => {
      if (!b) return false;
      if (fromDate || toDate) {
        const billIso =
          parseAnyBillDateToIso(b.receivedDate) ||
          parseAnyBillDateToIso(b.invoiceDate) ||
          parseAnyBillDateToIso(b.createdAt);
        if (fromDate && billIso && billIso < fromDate) return false;
        if (toDate && billIso && billIso > toDate) return false;
      }
      if (selectedCompanyFilter && selectedCompanyFilter !== 'ALL') {
        const cName = extractCleanCompanyName(b);
        if (cName !== selectedCompanyFilter) return false;
      }
      return true;
    });
  }, [activeSourceList, fromDate, toDate, selectedCompanyFilter]);

  const groupedReport = useMemo(
    () => buildCompanyWiseGroupedData(dateAndCompanyFilteredBills, masterCompanies),
    [dateAndCompanyFilteredBills, masterCompanies]
  );

  const distinctCompanyNames = useMemo(() => {
    const fullGrouped = buildCompanyWiseGroupedData(activeSourceList, masterCompanies);
    return fullGrouped.companyGroups.map((g) => g.companyName);
  }, [activeSourceList, masterCompanies]);

  const activeReportTypeLabel = useMemo(() => {
    const found = reportTypeOptions.find((o) => o.value === reportType);
    return found ? found.label : reportType;
  }, [reportType, reportTypeOptions]);

  const periodDisplayStr = useMemo(() => {
    if (!fromDate && !toDate) return `All Dates (Up to ${formatBillDateDmy(new Date().toISOString().slice(0, 10))})`;
    return `${fromDate ? formatBillDateDmy(fromDate) : 'Start'} to ${toDate ? formatBillDateDmy(toDate) : 'Today'}`;
  }, [fromDate, toDate]);

  const handleDownloadPdf = (abstractOnly = false, overrideReportType = null) => {
    if (!abstractOnly && dashboardMode === 'B1_ASSISTANT') {
      exportStandardBillsToPDF(
        dateAndCompanyFilteredBills,
        'Supplier-wise Invoice Details',
        `GHVDM_Supplier_Bills_${new Date().toISOString().slice(0, 10)}.pdf`
      );
      return;
    }
    const effectiveType = overrideReportType || reportType;
    const doc = new jsPDF('p', 'mm', 'a4');

    // Header
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13.5);
    doc.setTextColor(15, 23, 42);
    doc.text('GOVERNMENT HOSPITAL, VIRUDHACHALAM', 105, 13, { align: 'center' });

    doc.setFontSize(10.5);
    doc.text('CUDDALORE DISTRICT', 105, 18.5, { align: 'center' });

    doc.setFontSize(11.5);
    doc.setTextColor(29, 78, 216);
    doc.text(
      abstractOnly ? 'BILL REGISTER – COMPANY-WISE ABSTRACT REPORT' : 'BILL REGISTER REPORT (COMPANY-WISE)',
      105,
      24.5,
      { align: 'center' }
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    const dashboardLabel =
      dashboardMode === 'B1_ASSISTANT' ? 'B1 (Assistant-1) Dashboard' : 'Billing Entry Dashboard';
    doc.text(`Dashboard: ${dashboardLabel}   |   Report Period: ${periodDisplayStr}`, 14, 30.5);
    doc.text(
      `Report Type: ${activeReportTypeLabel}   |   Total Companies: ${groupedReport.abstractRows.length}   |   Total Bills: ${groupedReport.grandTotalBills}   |   Grand Total: Rs. ${groupedReport.grandTotalAmount.toLocaleString('en-IN')}`,
      14,
      35.5
    );

    let currentY = 40;

    if (!abstractOnly && effectiveType !== 'ABSTRACT') {
      // Section 1: Company-wise Bill Details (Serial Number restarts at 1 for each company)
      const detailBody = [];
      groupedReport.companyGroups.forEach((grp) => {
        // Company Group Header Row
        detailBody.push([
          {
            content: `${grp.companyName} (${grp.companyId}) — ${grp.bills.length} Bill(s)`,
            colSpan: 6,
            styles: {
              fillColor: [224, 242, 254],
              textColor: [12, 74, 110],
              fontStyle: 'bold',
              halign: 'left'
            }
          }
        ]);

        grp.bills.forEach((b) => {
          detailBody.push([
            String(b.companySerialNo), // 1, 2, 3... per company!
            b.canonicalCompanyName,
            b.billRegisterNo || '—',
            b.invoiceNo || '—',
            formatBillDateDmy(b.invoiceDate || b.receivedDate),
            b.numericAmount.toLocaleString('en-IN')
          ]);
        });

        // Company Subtotal Row
        detailBody.push([
          {
            content: `Subtotal – ${grp.companyName} (${grp.bills.length} Bills)`,
            colSpan: 5,
            styles: {
              fillColor: [248, 250, 252],
              textColor: [15, 23, 42],
              fontStyle: 'bold',
              halign: 'right'
            }
          },
          {
            content: grp.totalAmount.toLocaleString('en-IN'),
            styles: {
              fillColor: [248, 250, 252],
              textColor: [21, 128, 61],
              fontStyle: 'bold',
              halign: 'right'
            }
          }
        ]);
      });

      autoTable(doc, {
        startY: currentY,
        head: [['Sl.No.', 'Company Name', 'Bill Register No.', 'Invoice No.', 'Invoice Date', 'Amount (Rs.)']],
        body: detailBody,
        theme: 'grid',
        headStyles: {
          fillColor: [15, 23, 42],
          textColor: [255, 255, 255],
          fontStyle: 'bold',
          fontSize: 8.5,
          halign: 'center'
        },
        bodyStyles: {
          fontSize: 8,
          cellPadding: 2.2
        },
        columnStyles: {
          0: { halign: 'center', cellWidth: 16, fontStyle: 'bold' },
          1: { halign: 'left', cellWidth: 64 },
          2: { halign: 'center', cellWidth: 28, fontStyle: 'bold' },
          3: { halign: 'center', cellWidth: 28 },
          4: { halign: 'center', cellWidth: 24 },
          5: { halign: 'right', cellWidth: 26, fontStyle: 'bold' }
        },
        margin: { left: 12, right: 12 }
      });

      currentY = (doc.lastAutoTable?.finalY || currentY) + 10;
      if (currentY > 240) {
        doc.addPage();
        currentY = 18;
      }
    }

    // Section 2: Company-wise Abstract Report (Compulsory in PDF)
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    doc.text('COMPANY-WISE ABSTRACT REPORT', 14, currentY);

    const abstractBody = groupedReport.abstractRows.map((ar) => [
      String(ar.sNo),
      ar.companyName,
      String(ar.billCount),
      ar.totalAmount.toLocaleString('en-IN')
    ]);

    abstractBody.push([
      {
        content: '',
        styles: { fillColor: [254, 249, 195] }
      },
      {
        content: 'GRAND TOTAL',
        styles: { fillColor: [254, 249, 195], textColor: [15, 23, 42], fontStyle: 'bold' }
      },
      {
        content: String(groupedReport.grandTotalBills),
        styles: { fillColor: [254, 249, 195], textColor: [15, 23, 42], fontStyle: 'bold', halign: 'center' }
      },
      {
        content: groupedReport.grandTotalAmount.toLocaleString('en-IN'),
        styles: { fillColor: [254, 249, 195], textColor: [21, 128, 61], fontStyle: 'bold', halign: 'right' }
      }
    ]);

    autoTable(doc, {
      startY: currentY + 3,
      head: [['S.No.', 'Company Name', 'No. of Bills', 'Total Amount (Rs.)']],
      body: abstractBody,
      theme: 'grid',
      headStyles: {
        fillColor: [22, 101, 52],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 8.5,
        halign: 'center'
      },
      bodyStyles: {
        fontSize: 8.5,
        cellPadding: 2.5
      },
      columnStyles: {
        0: { halign: 'center', cellWidth: 18, fontStyle: 'bold' },
        1: { halign: 'left', cellWidth: 102, fontStyle: 'bold' },
        2: { halign: 'center', cellWidth: 30, fontStyle: 'bold' },
        3: { halign: 'right', cellWidth: 36, fontStyle: 'bold' }
      },
      margin: { left: 12, right: 12 }
    });

    const prefix = dashboardMode === 'B1_ASSISTANT' ? 'B1_Assistant' : 'Billing_Entry';
    const suffix = abstractOnly ? 'Company_Abstract' : `${effectiveType}_Report`;
    doc.save(`GHVDM_${prefix}_${suffix}_${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  const handleDownloadExcel = (abstractOnly = false) => {
    if (!abstractOnly && dashboardMode === 'B1_ASSISTANT') {
      exportStandardBillsToExcel(
        dateAndCompanyFilteredBills,
        `GHVDM_Supplier_Bills_${new Date().toISOString().slice(0, 10)}.xlsx`,
        'Detailed_Bills'
      );
      return;
    }
    const wb = XLSX.utils.book_new();
    const dashboardLabel =
      dashboardMode === 'B1_ASSISTANT' ? 'B1 (Assistant-1) Dashboard' : 'Billing Entry Dashboard';

    if (!abstractOnly) {
      // Sheet 1: Company-wise Bill Details (Sl.No. restarts at 1 for each Company)
      const detailAoa = [
        ['GOVERNMENT HOSPITAL, VIRUDHACHALAM – CUDDALORE DISTRICT'],
        [`BILL REGISTER REPORT (${dashboardLabel})`],
        [`Report Period: ${periodDisplayStr} | Report Type: ${activeReportTypeLabel}`],
        [],
        ['Sl.No.', 'Company Code', 'Company Name', 'Bill Register No.', 'Received Date', 'Invoice No.', 'Invoice Date', 'Amount (Rs.)']
      ];

      groupedReport.companyGroups.forEach((grp) => {
        grp.bills.forEach((b) => {
          detailAoa.push([
            b.companySerialNo, // 1, 2, 3... per company
            grp.companyId,
            grp.companyName,
            b.billRegisterNo || '',
            formatBillDateDmy(b.receivedDate),
            b.invoiceNo || '',
            formatBillDateDmy(b.invoiceDate),
            b.numericAmount
          ]);
        });
        detailAoa.push([
          '',
          '',
          `Subtotal – ${grp.companyName} (${grp.bills.length} Bills)`,
          '',
          '',
          '',
          '',
          grp.totalAmount
        ]);
      });

      detailAoa.push([]);
      detailAoa.push([
        '',
        '',
        'GRAND TOTAL',
        `${groupedReport.grandTotalBills} Bills`,
        '',
        '',
        '',
        groupedReport.grandTotalAmount
      ]);

      const wsDetails = XLSX.utils.aoa_to_sheet(detailAoa);
      wsDetails['!cols'] = [
        { wch: 10 },
        { wch: 14 },
        { wch: 36 },
        { wch: 18 },
        { wch: 15 },
        { wch: 18 },
        { wch: 15 },
        { wch: 18 }
      ];
      XLSX.utils.book_append_sheet(wb, wsDetails, 'Company_Wise_Bills');
    }

    // Sheet 2: Company-wise Abstract Report (Compulsory)
    const abstractAoa = [
      ['GOVERNMENT HOSPITAL, VIRUDHACHALAM – CUDDALORE DISTRICT'],
      [`COMPANY-WISE ABSTRACT REPORT (${dashboardLabel})`],
      [`Report Period: ${periodDisplayStr} | Report Type: ${activeReportTypeLabel}`],
      [],
      ['S.No.', 'Company Code', 'Company Name', 'No. of Bills', 'Total Amount (Rs.)']
    ];

    groupedReport.abstractRows.forEach((ar) => {
      abstractAoa.push([ar.sNo, ar.companyId || '—', ar.companyName, ar.billCount, ar.totalAmount]);
    });

    abstractAoa.push(['', '', 'GRAND TOTAL', groupedReport.grandTotalBills, groupedReport.grandTotalAmount]);

    const wsAbstract = XLSX.utils.aoa_to_sheet(abstractAoa);
    wsAbstract['!cols'] = [{ wch: 10 }, { wch: 16 }, { wch: 40 }, { wch: 16 }, { wch: 22 }];
    XLSX.utils.book_append_sheet(wb, wsAbstract, 'Company_Wise_Abstract');

    const prefix = dashboardMode === 'B1_ASSISTANT' ? 'B1_Assistant' : 'Billing_Entry';
    const suffix = abstractOnly ? 'Company_Abstract' : `${reportType}_Report`;
    XLSX.writeFile(wb, `GHVDM_${prefix}_${suffix}_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  return (
    <>
      {/* 4 Required Report Buttons Toolbar: View Report | Download PDF | Download Excel | Download Abstract */}
      <div
        className="no-print"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: compactLabels ? '0.32rem' : '0.45rem',
          flexWrap: compactLabels ? 'nowrap' : 'wrap'
        }}
      >
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          title="View Company-wise Bills Report & Company-wise Abstract"
          style={{
            backgroundColor: '#1e3a8a',
            color: '#ffffff',
            border: '1px solid #1e40af',
            borderRadius: '6px',
            padding: compactLabels ? '0.32rem 0.62rem' : '0.38rem 0.75rem',
            fontSize: '0.78rem',
            fontWeight: 800,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.3rem',
            whiteSpace: 'nowrap',
            boxShadow: '0 1px 3px rgba(30, 58, 138, 0.2)'
          }}
        >
          <Eye size={14} />
          <span>{compactLabels ? 'View' : 'View Report'}</span>
        </button>

        <button
          type="button"
          onClick={() => handleDownloadPdf(false)}
          title="Download Company-wise Bills & Abstract Report as PDF"
          style={{
            backgroundColor: '#dc2626',
            color: '#ffffff',
            border: '1px solid #b91c1c',
            borderRadius: '6px',
            padding: compactLabels ? '0.32rem 0.62rem' : '0.38rem 0.75rem',
            fontSize: '0.78rem',
            fontWeight: 800,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.3rem',
            whiteSpace: 'nowrap',
            boxShadow: '0 1px 3px rgba(220, 38, 38, 0.2)'
          }}
        >
          <FileText size={14} />
          <span>{compactLabels ? 'PDF' : 'Download PDF'}</span>
        </button>

        <button
          type="button"
          onClick={() => handleDownloadExcel(false)}
          title="Download Company-wise Bills & Abstract Report as Excel"
          style={{
            backgroundColor: '#16a34a',
            color: '#ffffff',
            border: '1px solid #15803d',
            borderRadius: '6px',
            padding: compactLabels ? '0.32rem 0.62rem' : '0.38rem 0.75rem',
            fontSize: '0.78rem',
            fontWeight: 800,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.3rem',
            whiteSpace: 'nowrap',
            boxShadow: '0 1px 3px rgba(22, 163, 74, 0.2)'
          }}
        >
          <FileSpreadsheet size={14} />
          <span>{compactLabels ? 'Excel' : 'Download Excel'}</span>
        </button>

        <button
          type="button"
          onClick={() => setShowDateWiseExcelModal(true)}
          title="New: Date-wise & Company-wise Pending Bills Excel (Today / From–To by Bill Registered Date)"
          style={{
            backgroundColor: '#0f766e',
            color: '#ffffff',
            border: '1px solid #115e59',
            borderRadius: '6px',
            padding: compactLabels ? '0.32rem 0.62rem' : '0.38rem 0.75rem',
            fontSize: '0.78rem',
            fontWeight: 800,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.3rem',
            whiteSpace: 'nowrap',
            boxShadow: '0 1px 3px rgba(15, 118, 110, 0.25)'
          }}
        >
          <Calendar size={14} />
          <span>{compactLabels ? 'Date-wise Excel' : 'Date-wise Pending Excel'}</span>
        </button>

        <button
          type="button"
          onClick={() => handleDownloadPdf(true, 'ABSTRACT')}
          title="Download Company-wise Abstract Report (PDF)"
          style={{
            backgroundColor: '#7c3aed',
            color: '#ffffff',
            border: '1px solid #6d28d9',
            borderRadius: '6px',
            padding: compactLabels ? '0.32rem 0.62rem' : '0.38rem 0.75rem',
            fontSize: '0.78rem',
            fontWeight: 800,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.3rem',
            whiteSpace: 'nowrap',
            boxShadow: '0 1px 3px rgba(124, 58, 237, 0.2)'
          }}
        >
          <Download size={14} />
          <span>{compactLabels ? 'Abstract' : 'Download Abstract'}</span>
        </button>
      </div>

      {/* Interactive Report & Company-wise Abstract Modal */}
      {showDateWiseExcelModal && (() => {
        // Strict Dashboard Isolation: ONLY own module pending bills
        const ownPendingSource = dashboardMode === 'B1_ASSISTANT' ? receivedBills : pendingBills;
        const resolvedDashLabel =
          dashboardTitle || (dashboardMode === 'B1_ASSISTANT' ? 'B1 (Assistant-1) Dashboard' : 'Billing Entry Dashboard');
        const filenamePrefix = resolvedDashLabel.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '');
        const matchedCount = filterPendingBillsByRegisteredDate(ownPendingSource, {
          dateMode: dwDateMode,
          fromDate: dwFromDate,
          toDate: dwToDate,
        }).length;

        return (
          <div
            onClick={() => setShowDateWiseExcelModal(false)}
            style={{
              position: 'fixed',
              inset: 0,
              backgroundColor: 'rgba(15, 23, 42, 0.6)',
              zIndex: 10040,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '1rem'
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                backgroundColor: '#ffffff',
                borderRadius: '12px',
                border: '2px solid #0f766e',
                maxWidth: '480px',
                width: '100%',
                padding: '1.15rem 1.25rem',
                boxShadow: '0 20px 45px rgba(15, 23, 42, 0.28)',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.85rem'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #e2e8f0', paddingBottom: '0.6rem' }}>
                <div>
                  <div style={{ fontSize: '1rem', fontWeight: 900, color: '#0f2d5c' }}>
                    Date-wise &amp; Company-wise Pending Bills Excel
                  </div>
                  <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#0f766e' }}>
                    {resolvedDashLabel} • Bill Registered Date Filter
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowDateWiseExcelModal(false)}
                  style={{ backgroundColor: '#f1f5f9', border: 'none', borderRadius: '6px', padding: '5px', cursor: 'pointer' }}
                >
                  <X size={17} />
                </button>
              </div>

              <div style={{ display: 'flex', gap: '0.6rem' }}>
                <button
                  type="button"
                  onClick={() => setDwDateMode('TODAY')}
                  style={{
                    flex: 1,
                    padding: '0.55rem 0.75rem',
                    borderRadius: '8px',
                    border: dwDateMode === 'TODAY' ? '2px solid #0f766e' : '1px solid #cbd5e1',
                    backgroundColor: dwDateMode === 'TODAY' ? '#ccfbf1' : '#ffffff',
                    color: '#0f172a',
                    fontWeight: 800,
                    fontSize: '0.82rem',
                    cursor: 'pointer'
                  }}
                >
                  Today Date ({getTodayLocalYmd().split('-').reverse().join('/')})
                </button>
                <button
                  type="button"
                  onClick={() => setDwDateMode('RANGE')}
                  style={{
                    flex: 1,
                    padding: '0.55rem 0.75rem',
                    borderRadius: '8px',
                    border: dwDateMode === 'RANGE' ? '2px solid #0f766e' : '1px solid #cbd5e1',
                    backgroundColor: dwDateMode === 'RANGE' ? '#ccfbf1' : '#ffffff',
                    color: '#0f172a',
                    fontWeight: 800,
                    fontSize: '0.82rem',
                    cursor: 'pointer'
                  }}
                >
                  From Date – To Date
                </button>
              </div>

              {dwDateMode === 'RANGE' && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 800, color: '#334155', marginBottom: '3px' }}>
                      From Date (Registered)
                    </label>
                    <input
                      type="date"
                      value={dwFromDate}
                      onChange={(e) => setDwFromDate(e.target.value)}
                      style={{ width: '100%', padding: '0.45rem 0.6rem', borderRadius: '6px', border: '1.5px solid #94a3b8', fontWeight: 700, boxSizing: 'border-box' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 800, color: '#334155', marginBottom: '3px' }}>
                      To Date (Registered)
                    </label>
                    <input
                      type="date"
                      value={dwToDate}
                      onChange={(e) => setDwToDate(e.target.value)}
                      style={{ width: '100%', padding: '0.45rem 0.6rem', borderRadius: '6px', border: '1.5px solid #94a3b8', fontWeight: 700, boxSizing: 'border-box' }}
                    />
                  </div>
                </div>
              )}

              <div style={{ backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '0.65rem 0.85rem', fontSize: '0.78rem', color: '#1e293b' }}>
                <div>
                  <strong>Matching Pending Bills:</strong>{' '}
                  <span style={{ color: matchedCount > 0 ? '#15803d' : '#dc2626', fontWeight: 900, fontSize: '0.9rem' }}>
                    {matchedCount}
                  </span>
                </div>
                <div style={{ fontSize: '0.72rem', color: '#475569', marginTop: '3px' }}>
                  Grouping: Company-wise • Order: Days Pending (High → Low), then Bill Number (Asc) • Same Supplier-wise Excel Format
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
                <button
                  type="button"
                  onClick={() => setShowDateWiseExcelModal(false)}
                  style={{ padding: '0.5rem 1rem', borderRadius: '7px', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', fontWeight: 700, cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={dwExporting || matchedCount === 0}
                  onClick={async () => {
                    setDwExporting(true);
                    try {
                      await exportDateWiseCompanyPendingBillsExcel(ownPendingSource, {
                        dateMode: dwDateMode,
                        fromDate: dwFromDate,
                        toDate: dwToDate,
                        dashboardLabel: resolvedDashLabel,
                        filenamePrefix,
                      });
                      setShowDateWiseExcelModal(false);
                    } finally {
                      setDwExporting(false);
                    }
                  }}
                  style={{
                    padding: '0.5rem 1.15rem',
                    borderRadius: '7px',
                    border: 'none',
                    backgroundColor: matchedCount === 0 ? '#94a3b8' : '#0f766e',
                    color: '#ffffff',
                    fontWeight: 800,
                    cursor: matchedCount === 0 ? 'not-allowed' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}
                >
                  <FileSpreadsheet size={15} />
                  <span>{dwExporting ? 'Exporting...' : 'Download Date-wise Excel'}</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {isOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            backgroundColor: 'rgba(15, 23, 42, 0.7)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem'
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: '1120px',
              maxHeight: '92vh',
              backgroundColor: '#ffffff',
              borderRadius: '14px',
              border: '2px solid #1e3a8a',
              boxShadow: '0 25px 50px rgba(15, 23, 42, 0.35)',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden'
            }}
          >
            {/* Common Report Header */}
            <div
              style={{
                background: 'linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%)',
                color: '#ffffff',
                padding: '0.9rem 1.25rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '0.75rem'
              }}
            >
              <div>
                <div style={{ fontSize: '1.05rem', fontWeight: 900, letterSpacing: '0.4px' }}>
                  GOVERNMENT HOSPITAL, VIRUDHACHALAM — CUDDALORE DISTRICT
                </div>
                <div style={{ fontSize: '0.82rem', color: '#93c5fd', fontWeight: 700, marginTop: '2px' }}>
                  BILL REGISTER REPORT •{' '}
                  {dashboardMode === 'B1_ASSISTANT' ? 'B1 (Assistant-1) Dashboard' : 'Billing Entry Dashboard'}
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => handleDownloadPdf(false)}
                  style={{
                    backgroundColor: '#dc2626',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '6px',
                    padding: '0.4rem 0.8rem',
                    fontSize: '0.78rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem'
                  }}
                >
                  <FileText size={14} />
                  <span>Download PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadExcel(false)}
                  style={{
                    backgroundColor: '#16a34a',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '6px',
                    padding: '0.4rem 0.8rem',
                    fontSize: '0.78rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem'
                  }}
                >
                  <FileSpreadsheet size={14} />
                  <span>Download Excel</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadPdf(true, 'ABSTRACT')}
                  style={{
                    backgroundColor: '#7c3aed',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '6px',
                    padding: '0.4rem 0.8rem',
                    fontSize: '0.78rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem'
                  }}
                >
                  <Download size={14} />
                  <span>Abstract PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadExcel(true)}
                  style={{
                    backgroundColor: '#0284c7',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '6px',
                    padding: '0.4rem 0.8rem',
                    fontSize: '0.78rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem'
                  }}
                >
                  <FileSpreadsheet size={14} />
                  <span>Abstract Excel</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  style={{
                    background: 'rgba(255,255,255,0.15)',
                    border: 'none',
                    color: '#ffffff',
                    borderRadius: '6px',
                    padding: '0.35rem',
                    cursor: 'pointer',
                    display: 'flex'
                  }}
                >
                  <X size={19} />
                </button>
              </div>
            </div>

            {/* Filter Bar: Report Type, From Date, To Date, Company Filter */}
            <div
              style={{
                backgroundColor: '#f8fafc',
                borderBottom: '1.5px solid #cbd5e1',
                padding: '0.75rem 1.25rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '0.75rem'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 800, color: '#475569' }}>
                    Report Type
                  </label>
                  <select
                    value={reportType}
                    onChange={(e) => setReportType(e.target.value)}
                    style={{
                      padding: '0.35rem 0.6rem',
                      borderRadius: '6px',
                      border: '1.5px solid #1d4ed8',
                      fontSize: '0.8rem',
                      fontWeight: 800,
                      color: '#0f172a',
                      backgroundColor: '#ffffff'
                    }}
                  >
                    {reportTypeOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 800, color: '#475569' }}>
                    From Date
                  </label>
                  <input
                    type="date"
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                    style={{
                      padding: '0.32rem 0.5rem',
                      borderRadius: '6px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.8rem',
                      fontWeight: 700
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 800, color: '#475569' }}>
                    To Date
                  </label>
                  <input
                    type="date"
                    value={toDate}
                    onChange={(e) => setToDate(e.target.value)}
                    style={{
                      padding: '0.32rem 0.5rem',
                      borderRadius: '6px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.8rem',
                      fontWeight: 700
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 800, color: '#475569' }}>
                    Company Filter
                  </label>
                  <select
                    value={selectedCompanyFilter}
                    onChange={(e) => setSelectedCompanyFilter(e.target.value)}
                    style={{
                      padding: '0.35rem 0.6rem',
                      borderRadius: '6px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.8rem',
                      fontWeight: 700,
                      maxWidth: '240px'
                    }}
                  >
                    <option value="ALL">All Companies ({distinctCompanyNames.length})</option>
                    {distinctCompanyNames.map((cn) => (
                      <option key={cn} value={cn}>
                        {cn}
                      </option>
                    ))}
                  </select>
                </div>

                {(fromDate || toDate || selectedCompanyFilter !== 'ALL') && (
                  <button
                    type="button"
                    onClick={() => {
                      setFromDate('');
                      setToDate('');
                      setSelectedCompanyFilter('ALL');
                    }}
                    style={{
                      marginTop: '14px',
                      padding: '0.35rem 0.6rem',
                      borderRadius: '6px',
                      border: '1px solid #cbd5e1',
                      backgroundColor: '#ffffff',
                      fontSize: '0.75rem',
                      fontWeight: 800,
                      color: '#dc2626',
                      cursor: 'pointer'
                    }}
                  >
                    Reset Filters
                  </button>
                )}
              </div>

              {/* Summary Badges */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <span
                  style={{
                    backgroundColor: '#eff6ff',
                    color: '#1d4ed8',
                    border: '1px solid #bfdbfe',
                    padding: '0.3rem 0.65rem',
                    borderRadius: '6px',
                    fontSize: '0.78rem',
                    fontWeight: 800
                  }}
                >
                  Companies: {groupedReport.abstractRows.length}
                </span>
                <span
                  style={{
                    backgroundColor: '#f0fdf4',
                    color: '#15803d',
                    border: '1px solid #bbf7d0',
                    padding: '0.3rem 0.65rem',
                    borderRadius: '6px',
                    fontSize: '0.78rem',
                    fontWeight: 800
                  }}
                >
                  Total Bills: {groupedReport.grandTotalBills}
                </span>
                <span
                  style={{
                    backgroundColor: '#fef9c3',
                    color: '#854d0e',
                    border: '1px solid #fde047',
                    padding: '0.3rem 0.7rem',
                    borderRadius: '6px',
                    fontSize: '0.82rem',
                    fontWeight: 900
                  }}
                >
                  Grand Total: ₹{groupedReport.grandTotalAmount.toLocaleString('en-IN')}
                </span>
              </div>
            </div>

            {/* Body: Section 1 (Company-wise Bill Details with restarting Sl.No 1,2,3...) + Section 2 (Company-wise Abstract) */}
            <div style={{ padding: '1rem 1.25rem', overflowY: 'auto', flex: 1 }}>
              {reportType !== 'ABSTRACT' && (
                <div style={{ marginBottom: '1.5rem' }}>
                  <div
                    style={{
                      fontSize: '0.92rem',
                      fontWeight: 900,
                      color: '#0f172a',
                      marginBottom: '0.5rem',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between'
                    }}
                  >
                    <span>
                      1. COMPANY-WISE BILL DETAILS (Automatic Serial Numbering 1, 2, 3... per Company ID)
                    </span>
                    <span style={{ fontSize: '0.76rem', color: '#475569', fontWeight: 700 }}>
                      Report Period: {periodDisplayStr}
                    </span>
                  </div>

                  <div style={{ border: '1.5px solid #cbd5e1', borderRadius: '8px', overflow: 'hidden' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                      <thead>
                        <tr style={{ backgroundColor: '#0f172a', color: '#ffffff', textAlign: 'left' }}>
                          <th style={{ padding: '8px 10px', width: '65px', textAlign: 'center' }}>Sl.No.</th>
                          <th style={{ padding: '8px 10px' }}>Company Name</th>
                          <th style={{ padding: '8px 10px', width: '140px', textAlign: 'center' }}>Bill Register No.</th>
                          <th style={{ padding: '8px 10px', width: '140px', textAlign: 'center' }}>Invoice No.</th>
                          <th style={{ padding: '8px 10px', width: '115px', textAlign: 'center' }}>Invoice Date</th>
                          <th style={{ padding: '8px 12px', width: '135px', textAlign: 'right' }}>Amount (₹)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {groupedReport.companyGroups.length === 0 ? (
                          <tr>
                            <td colSpan={6} style={{ padding: '1.5rem', textAlign: 'center', fontWeight: 700, color: '#64748b' }}>
                              No bills found for the selected report type and filter criteria.
                            </td>
                          </tr>
                        ) : (
                          groupedReport.companyGroups.map((grp) => (
                            <React.Fragment key={grp.companyId}>
                              <tr style={{ backgroundColor: '#e0f2fe', borderTop: '1.5px solid #7dd3fc' }}>
                                <td
                                  colSpan={6}
                                  style={{
                                    padding: '6px 12px',
                                    fontWeight: 900,
                                    color: '#0c4a6e',
                                    fontSize: '0.82rem'
                                  }}
                                >
                                  🏢 {grp.companyName}{' '}
                                  <span style={{ fontSize: '0.72rem', color: '#0369a1', fontWeight: 700 }}>
                                    ({grp.companyId} • {grp.bills.length} Bill{grp.bills.length > 1 ? 's' : ''})
                                  </span>
                                </td>
                              </tr>
                              {grp.bills.map((b) => (
                                <tr
                                  key={`${grp.companyId}_${b.billRegisterNo || b.id}_${b.companySerialNo}`}
                                  style={{ borderBottom: '1px solid #e2e8f0' }}
                                >
                                  <td
                                    style={{
                                      padding: '6px 10px',
                                      textAlign: 'center',
                                      fontWeight: 900,
                                      color: '#1d4ed8',
                                      backgroundColor: '#f8fafc'
                                    }}
                                  >
                                    {b.companySerialNo}
                                  </td>
                                  <td style={{ padding: '6px 10px', fontWeight: 700, color: '#0f172a' }}>
                                    {b.canonicalCompanyName}
                                  </td>
                                  <td style={{ padding: '6px 10px', textAlign: 'center', fontWeight: 800, color: '#1e293b' }}>
                                    {b.billRegisterNo || '—'}
                                  </td>
                                  <td style={{ padding: '6px 10px', textAlign: 'center', fontWeight: 700 }}>
                                    {b.invoiceNo || '—'}
                                  </td>
                                  <td style={{ padding: '6px 10px', textAlign: 'center', color: '#475569', fontWeight: 600 }}>
                                    {formatBillDateDmy(b.invoiceDate || b.receivedDate)}
                                  </td>
                                  <td style={{ padding: '6px 12px', textAlign: 'right', fontWeight: 800, color: '#0f172a' }}>
                                    {b.numericAmount.toLocaleString('en-IN')}
                                  </td>
                                </tr>
                              ))}
                              <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1.5px solid #cbd5e1' }}>
                                <td
                                  colSpan={5}
                                  style={{
                                    padding: '6px 12px',
                                    textAlign: 'right',
                                    fontWeight: 800,
                                    color: '#334155',
                                    fontSize: '0.78rem'
                                  }}
                                >
                                  Subtotal — {grp.companyName} ({grp.bills.length} Bills):
                                </td>
                                <td
                                  style={{
                                    padding: '6px 12px',
                                    textAlign: 'right',
                                    fontWeight: 900,
                                    color: '#15803d',
                                    fontSize: '0.82rem'
                                  }}
                                >
                                  ₹{grp.totalAmount.toLocaleString('en-IN')}
                                </td>
                              </tr>
                            </React.Fragment>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Section 2: Company-wise Abstract Report */}
              <div>
                <div
                  style={{
                    fontSize: '0.92rem',
                    fontWeight: 900,
                    color: '#166534',
                    marginBottom: '0.5rem'
                  }}
                >
                  2. COMPANY-WISE ABSTRACT REPORT
                </div>

                <div style={{ border: '1.5px solid #86efac', borderRadius: '8px', overflow: 'hidden' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                    <thead>
                      <tr style={{ backgroundColor: '#166534', color: '#ffffff', textAlign: 'left' }}>
                        <th style={{ padding: '8px 12px', width: '70px', textAlign: 'center' }}>S.No.</th>
                        <th style={{ padding: '8px 12px' }}>Company Name</th>
                        <th style={{ padding: '8px 12px', width: '140px', textAlign: 'center' }}>No. of Bills</th>
                        <th style={{ padding: '8px 14px', width: '170px', textAlign: 'right' }}>Total Amount (₹)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {groupedReport.abstractRows.length === 0 ? (
                        <tr>
                          <td colSpan={4} style={{ padding: '1.25rem', textAlign: 'center', fontWeight: 700, color: '#64748b' }}>
                            No company abstract data available.
                          </td>
                        </tr>
                      ) : (
                        <>
                          {groupedReport.abstractRows.map((ar, idx) => (
                            <tr
                              key={ar.companyId}
                              style={{
                                backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f0fdf4',
                                borderBottom: '1px solid #dcfce7'
                              }}
                            >
                              <td style={{ padding: '7px 12px', textAlign: 'center', fontWeight: 800 }}>{ar.sNo}</td>
                              <td style={{ padding: '7px 12px', fontWeight: 800, color: '#0f172a' }}>{ar.companyName}</td>
                              <td style={{ padding: '7px 12px', textAlign: 'center', fontWeight: 900, color: '#1d4ed8' }}>
                                {ar.billCount}
                              </td>
                              <td style={{ padding: '7px 14px', textAlign: 'right', fontWeight: 900, color: '#15803d' }}>
                                {ar.totalAmount.toLocaleString('en-IN')}
                              </td>
                            </tr>
                          ))}
                          <tr style={{ backgroundColor: '#fef9c3', borderTop: '2px solid #ca8a04' }}>
                            <td style={{ padding: '9px 12px' }} />
                            <td style={{ padding: '9px 12px', fontWeight: 900, color: '#0f172a', fontSize: '0.88rem' }}>
                              GRAND TOTAL
                            </td>
                            <td style={{ padding: '9px 12px', textAlign: 'center', fontWeight: 900, color: '#0f172a', fontSize: '0.9rem' }}>
                              {groupedReport.grandTotalBills}
                            </td>
                            <td style={{ padding: '9px 14px', textAlign: 'right', fontWeight: 900, color: '#15803d', fontSize: '0.92rem' }}>
                              ₹{groupedReport.grandTotalAmount.toLocaleString('en-IN')}
                            </td>
                          </tr>
                        </>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

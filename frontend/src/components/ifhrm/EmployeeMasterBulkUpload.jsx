import React, { useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Download,
  FileText,
  Upload,
  CheckCircle2,
  XCircle,
  FolderOpen,
  Search,
  Info,
  Eye,
  Trash2,
  BarChart3,
  Users,
  AlertTriangle
} from 'lucide-react';

/**
 * Exact 31-column IFHRM Employee Master Excel template headers.
 */
const TEMPLATE_COLUMNS = [
  'Sl.No',
  'District',
  'Treasury',
  'Hod Code',
  'Hod Name',
  'DDO Code',
  'DDO Name',
  'Office',
  'Emp Number',
  'Emp Name',
  'Gender',
  'DOJ',
  'DOB',
  'DOR',
  'Employee category',
  'PF Type',
  'GBM ID',
  'PF Number',
  'Assignment Status',
  'Phone Number',
  'Email ID',
  'Post Type',
  'Post Name',
  'Pay Group',
  'Pay Scale',
  'Basic Pay',
  'Bank Account Number',
  'IFSC',
  'Bank Name',
  'Bank Branch Name',
  'Bank Category'
];

const normalizeHeader = (val) =>
  String(val || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

const HEADER_ALIASES = {
  slno: 'slNo',
  district: 'district',
  treasury: 'treasury',
  hodcode: 'hodCode',
  hodname: 'hodName',
  ddocode: 'ddoCode',
  ddoname: 'ddoName',
  office: 'office',
  empnumber: 'employeeNo',
  employeenumber: 'employeeNo',
  empno: 'employeeNo',
  employeeno: 'employeeNo',
  empname: 'name',
  employeename: 'name',
  name: 'name',
  gender: 'gender',
  doj: 'doj',
  dateofjoining: 'doj',
  dob: 'dob',
  dateofbirth: 'dob',
  dor: 'dor',
  dateofretirement: 'dor',
  employeecategory: 'employeeCategory',
  pftype: 'pfType',
  gbmid: 'gbmId',
  pfnumber: 'pfNumber',
  gpfcpsno: 'pfNumber',
  gpfno: 'pfNumber',
  assignmentstatus: 'assignmentStatus',
  phonenumber: 'phone',
  phone: 'phone',
  mobilenumber: 'phone',
  emailid: 'emailId',
  email: 'emailId',
  posttype: 'postType',
  postname: 'postName',
  designation: 'postName',
  paygroup: 'payGroup',
  payscale: 'payScale',
  basicpay: 'basicPay',
  bankaccountnumber: 'bankAccountNo',
  bankaccountno: 'bankAccountNo',
  ifsc: 'ifsc',
  ifsccode: 'ifsc',
  bankname: 'bankName',
  bankbranchname: 'branch',
  branch: 'branch',
  bankcategory: 'bankCategory'
};

const cleanCellText = (val) => {
  if (val === null || val === undefined) return '';
  return String(val).trim();
};

const normalizeEmpNumber = (val) => {
  const raw = cleanCellText(val);
  if (!raw) return '';
  // Remove trailing .0 if Excel formatted integer as float
  if (/^\d+\.0+$/.test(raw)) {
    return raw.replace(/\.0+$/, '');
  }
  return raw;
};

export default function EmployeeMasterBulkUpload({ existingEmployees = [], onSaveEmployees }) {
  const fileInputRef = useRef(null);
  const duplicateSectionRef = useRef(null);

  const [selectedFile, setSelectedFile] = useState(null);
  const [fileError, setFileError] = useState('');
  const [validationState, setValidationState] = useState(null);
  const [showDuplicateModal, setShowDuplicateModal] = useState(false);
  const [resultMessageModal, setResultMessageModal] = useState(null); // { type: 'success' | 'error', title, text }

  const handleDownloadTemplate = () => {
    const sampleRow = [
      1,
      'CUDDALORE',
      'STRY-VRIDHACHALAM',
      '2004',
      'MEDICAL AND RURAL HEALTH SERVICES',
      '20040123',
      'CHIEF MEDICAL OFFICER, GH VIRUDHACHALAM',
      'GOVT HOSPITAL VIRUDHACHALAM',
      '19041309236',
      'Sample Employee',
      'Female',
      '01-06-2010',
      '14-05-1982',
      '31-05-2042',
      'TN State Govt',
      'CPS',
      'P0012345',
      '133456',
      'Active',
      '9876543210',
      'sample@tn.gov.in',
      'Temporary',
      'Staff Nurse',
      'GROUP C',
      '35400-112400',
      '45000',
      '30981234567',
      'SBIN0000953',
      'State Bank of India',
      'Virudhachalam',
      'Employee'
    ];

    const ws = XLSX.utils.aoa_to_sheet([TEMPLATE_COLUMNS, sampleRow]);
    ws['!cols'] = TEMPLATE_COLUMNS.map((col) => ({
      wch: col === 'Emp Number' || col === 'Bank Account Number' ? 20 : Math.max(col.length + 4, 14)
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Employee_Master_Template');
    XLSX.writeFile(wb, 'Employee_Master_Bulk_Upload_Template.xlsx');
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    setFileError('');
    setValidationState(null);
    if (!file) {
      setSelectedFile(null);
      return;
    }
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.xlsx') && !lower.endsWith('.xlsm')) {
      setSelectedFile(null);
      setFileError('Invalid file format. Please select an .xlsx or .xlsm Excel file.');
      return;
    }
    setSelectedFile(file);
  };

  const handleUploadAndValidate = async () => {
    if (!selectedFile) {
      setFileError('Please select an Excel file (.xlsx / .xlsm) first.');
      return;
    }

    try {
      const buffer = await selectedFile.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array', cellDates: false });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) {
        setFileError('The selected Excel workbook has no worksheets.');
        return;
      }

      const sheet = workbook.Sheets[firstSheetName];
      const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: false });

      // Locate header row (must contain Emp Number / Employee Number)
      let headerRowIdx = -1;
      let colFieldMap = {};

      for (let i = 0; i < Math.min(rows.length, 15); i++) {
        const row = rows[i] || [];
        const tempMap = {};
        let hasEmpNo = false;
        let hasEmpName = false;

        row.forEach((cell, colIdx) => {
          const norm = normalizeHeader(cell);
          const field = HEADER_ALIASES[norm];
          if (field) {
            tempMap[colIdx] = field;
            if (field === 'employeeNo') hasEmpNo = true;
            if (field === 'name') hasEmpName = true;
          }
        });

        if (hasEmpNo && hasEmpName) {
          headerRowIdx = i;
          colFieldMap = tempMap;
          break;
        }
      }

      if (headerRowIdx === -1) {
        setFileError('Could not find required columns "Emp Number" and "Emp Name" in the Excel file. Please use the standard template.');
        return;
      }

      // Build existing primary-key lookup (never overwrite existing records)
      const existingEmpMap = new Map();
      existingEmployees.forEach((emp) => {
        const pk = normalizeEmpNumber(emp.employeeNo);
        if (pk) existingEmpMap.set(pk, emp);
      });

      const seenInFile = new Map(); // empNo -> { rowNo, name }
      const validRecords = [];
      const duplicateRecords = [];
      let totalRecords = 0;

      // Map each TEMPLATE_COLUMNS header to its column index in the uploaded sheet
      const templateColIdxMap = {};
      const headerRow = rows[headerRowIdx] || [];
      headerRow.forEach((cell, colIdx) => {
        const norm = normalizeHeader(cell);
        TEMPLATE_COLUMNS.forEach((tplCol) => {
          if (normalizeHeader(tplCol) === norm) {
            templateColIdxMap[tplCol] = colIdx;
          }
        });
      });

      const extractAllTemplateValues = (row, fallbackSlNo, empNo, empName) => {
        const values = {};
        TEMPLATE_COLUMNS.forEach((tplCol) => {
          const idx = templateColIdxMap[tplCol];
          let val = idx !== undefined ? cleanCellText(row[idx]) : '';
          if (tplCol === 'Emp Number' && empNo) val = empNo;
          if (tplCol === 'Emp Name' && empName && empName !== '—') val = empName;
          if (tplCol === 'Sl.No' && !val) val = String(fallbackSlNo);
          values[tplCol] = val;
        });
        return values;
      };

      const isFooterOrMetadataRow = (row) => {
        const joined = row.map((c) => cleanCellText(c)).filter(Boolean).join(' ').toLowerCase();
        if (!joined) return true;
        if (
          joined.includes('kalanjiyam') ||
          joined.includes('ifhrms 2.0') ||
          joined.includes('generated on:') ||
          /\bpage\s+\d+\s+of\s+\d+\b/i.test(joined)
        ) {
          return true;
        }
        // Skip repeated header rows if multi-page export repeats column headers
        const empNoIdx = Object.entries(colFieldMap).find(([, f]) => f === 'employeeNo')?.[0];
        const empNameIdx = Object.entries(colFieldMap).find(([, f]) => f === 'name')?.[0];
        if (
          empNoIdx !== undefined &&
          empNameIdx !== undefined &&
          normalizeHeader(row[Number(empNoIdx)]) === 'empnumber' &&
          normalizeHeader(row[Number(empNameIdx)]) === 'empname'
        ) {
          return true;
        }
        return false;
      };

      for (let r = headerRowIdx + 1; r < rows.length; r++) {
        const row = rows[r] || [];
        if (isFooterOrMetadataRow(row)) continue;

        const record = {};
        Object.entries(colFieldMap).forEach(([colIdxStr, field]) => {
          const val = row[Number(colIdxStr)];
          record[field] = field === 'employeeNo' ? normalizeEmpNumber(val) : cleanCellText(val);
        });

        const empNo = record.employeeNo || '';
        const empName = record.name || '';

        // Skip rows without an Employee Number (e.g., footer/summary/non-data rows)
        if (!empNo) continue;

        totalRecords += 1;
        const excelRowNo = r + 1; // 1-based Excel row number

        if (existingEmpMap.has(empNo)) {
          duplicateRecords.push({
            slNo: duplicateRecords.length + 1,
            rowNo: excelRowNo,
            employeeNo: empNo,
            name: empName || '—',
            reason: 'Duplicate Employee Number – Already exists in the Employee Master.',
            excelData: extractAllTemplateValues(row, totalRecords, empNo, empName)
          });
          continue;
        }

        if (seenInFile.has(empNo)) {
          const first = seenInFile.get(empNo);
          duplicateRecords.push({
            slNo: duplicateRecords.length + 1,
            rowNo: excelRowNo,
            employeeNo: empNo,
            name: empName || '—',
            reason: `Duplicate Employee Number – Repeated in Excel file (first seen at Row ${first.rowNo}).`,
            excelData: extractAllTemplateValues(row, totalRecords, empNo, empName)
          });
          continue;
        }

        seenInFile.set(empNo, { rowNo: excelRowNo, name: empName });

        validRecords.push({
          id: `${Date.now()}_${excelRowNo}_${empNo}`,
          employeeNo: empNo,
          name: empName || '—',
          designation: record.postName || 'Staff',
          department: record.office || record.ddoName || 'Government Hospital, Virudhachalam',
          payScale: record.payScale || '',
          basicPay: record.basicPay || '',
          gpfNo: record.pfNumber || '',
          bankAccountNo: record.bankAccountNo || '',
          bankName: record.bankName || '',
          branch: record.branch || '',
          ifsc: record.ifsc || '',
          dob: record.dob || '',
          doj: record.doj || '',
          dor: record.dor || '',
          phone: record.phone || '',
          // Additional IFHRM Excel fields preserved
          district: record.district || '',
          treasury: record.treasury || '',
          hodCode: record.hodCode || '',
          hodName: record.hodName || '',
          ddoCode: record.ddoCode || '',
          ddoName: record.ddoName || '',
          office: record.office || '',
          gender: record.gender || '',
          employeeCategory: record.employeeCategory || '',
          pfType: record.pfType || '',
          gbmId: record.gbmId || '',
          pfNumber: record.pfNumber || '',
          assignmentStatus: record.assignmentStatus || '',
          emailId: record.emailId || '',
          postType: record.postType || '',
          postName: record.postName || '',
          payGroup: record.payGroup || '',
          bankCategory: record.bankCategory || ''
        });
      }

      if (totalRecords === 0) {
        setFileError('No employee data rows found in the uploaded Excel file.');
        return;
      }

      // Partial Upload (Duplicate Skip):
      // Save all new valid records if at least 1 valid record exists; only stop if 0 valid records exist.
      if (validRecords.length > 0) {
        onSaveEmployees(validRecords);
        setValidationState({
          status: 'UPLOADED',
          fileName: selectedFile.name,
          totalRecords,
          validCount: validRecords.length,
          duplicateCount: duplicateRecords.length,
          recordsUploaded: validRecords.length,
          failedCount: 0,
          pendingCount: 0,
          duplicates: duplicateRecords
        });
        setResultMessageModal({
          type: 'success',
          title: 'Upload Completed Successfully',
          summaryLines: [
            `Total Records: ${totalRecords}`,
            `New Records Uploaded: ${validRecords.length}`,
            `Duplicate Records Skipped: ${duplicateRecords.length}`,
            `Failed Records: 0`
          ],
          text: `${validRecords.length} new employee record(s) successfully saved.${duplicateRecords.length > 0 ? ` ${duplicateRecords.length} duplicate record(s) were skipped without overwriting existing data.` : ''}`,
          hasDuplicates: duplicateRecords.length > 0
        });
      } else {
        setValidationState({
          status: 'STOPPED',
          fileName: selectedFile.name,
          totalRecords,
          validCount: 0,
          duplicateCount: duplicateRecords.length,
          recordsUploaded: 0,
          failedCount: 0,
          pendingCount: 0,
          duplicates: duplicateRecords
        });
        setResultMessageModal({
          type: 'error',
          title: 'Upload Stopped – All Records Already Exist (Duplicate)',
          summaryLines: [
            `Total Records: ${totalRecords}`,
            `New Records Uploaded: 0`,
            `Duplicate Records Skipped: ${duplicateRecords.length}`,
            `Failed Records: 0`
          ],
          text: `All ${duplicateRecords.length} record(s) in the file already exist in Employee Master. 0 new records found to upload.`,
          hasDuplicates: duplicateRecords.length > 0
        });
      }
    } catch (err) {
      setFileError(`Failed to read Excel file: ${err?.message || 'Unknown error'}`);
    }
  };

  const handleDownloadErrorReport = () => {
    if (!validationState || validationState.duplicates.length === 0) return;

    const errorRows = validationState.duplicates.map((d) => {
      const rowObj = {
        'Row No (in Excel)': d.rowNo,
        Reason: d.reason
      };
      TEMPLATE_COLUMNS.forEach((col) => {
        rowObj[col] = d.excelData?.[col] ?? '';
      });
      return rowObj;
    });

    const ws = XLSX.utils.json_to_sheet(errorRows);
    ws['!cols'] = [
      { wch: 18 },
      { wch: 52 },
      ...TEMPLATE_COLUMNS.map((col) => ({
        wch: col === 'Emp Number' || col === 'Bank Account Number' ? 20 : Math.max(col.length + 4, 12)
      }))
    ];

    const summaryRows = [
      { Metric: 'Uploaded File', Value: validationState.fileName },
      { Metric: 'Total Records in File', Value: validationState.totalRecords },
      { Metric: 'Valid Records (New)', Value: validationState.validCount },
      { Metric: 'Duplicate / Invalid Records', Value: validationState.duplicateCount },
      { Metric: 'Records Uploaded', Value: validationState.recordsUploaded },
      { Metric: 'Pending Records', Value: validationState.pendingCount },
      { Metric: 'Status', Value: 'Upload Stopped – Zero records saved due to duplicate/validation error(s).' }
    ];
    const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
    wsSummary['!cols'] = [{ wch: 28 }, { wch: 62 }];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Duplicate_Error_Report');
    XLSX.utils.book_append_sheet(wb, wsSummary, 'Summary');

    const dateTag = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(wb, `Employee_Bulk_Upload_Error_Report_${dateTag}.xlsx`);
  };

  const handleClearAndReset = () => {
    setSelectedFile(null);
    setFileError('');
    setValidationState(null);
    setShowDuplicateModal(false);
    setResultMessageModal(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleViewDuplicates = () => {
    if (!validationState?.duplicates?.length) return;
    setShowDuplicateModal(true);
    duplicateSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  const isStopped = validationState?.status === 'STOPPED';
  const isUploaded = validationState?.status === 'UPLOADED';

  return (
    <div style={{ backgroundColor: '#ffffff', borderRadius: '14px', border: '1.5px solid #cbd5e1', overflow: 'hidden', boxShadow: '0 6px 20px rgba(15, 23, 42, 0.08)' }}>
      {/* Top Banner */}
      <div
        style={{
          background: 'linear-gradient(90deg, #0f3d7a 0%, #164e9e 100%)',
          color: '#ffffff',
          padding: '0.85rem 1.25rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.75rem'
        }}
      >
        <div>
          <div style={{ fontWeight: 900, fontSize: '1.08rem', letterSpacing: '0.2px' }}>
            Government Hospital, Virudhachalam, Cuddalore District
          </div>
          <div style={{ fontWeight: 800, fontSize: '0.96rem', color: '#fde047' }}>
            Employee Master – Bulk Upload (Excel)
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 800, fontSize: '0.88rem' }}>
          <Users size={22} />
          <span>Employee Management</span>
        </div>
      </div>

      {/* 4-Step Progress Bar */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: '0.75rem',
          padding: '0.9rem 1.25rem',
          backgroundColor: '#f8fafc',
          borderBottom: '1px solid #e2e8f0'
        }}
      >
        <button
          type="button"
          onClick={handleDownloadTemplate}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.65rem',
            padding: '0.6rem 0.9rem',
            borderRadius: '10px',
            border: '1.5px solid #93c5fd',
            backgroundColor: '#e0f2fe',
            color: '#0f172a',
            cursor: 'pointer',
            textAlign: 'left'
          }}
        >
          <Download size={20} color="#0369a1" />
          <div>
            <div style={{ fontWeight: 900, fontSize: '0.86rem' }}>1. Download Template</div>
            <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#334155' }}>(Excel .xlsx)</div>
          </div>
        </button>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.65rem',
            padding: '0.6rem 0.9rem',
            borderRadius: '10px',
            border: '1.5px solid #c7d2fe',
            backgroundColor: '#eef2ff',
            color: '#0f172a'
          }}
        >
          <FileText size={20} color="#4338ca" />
          <div>
            <div style={{ fontWeight: 900, fontSize: '0.86rem' }}>2. Prepare &amp; Fill Data</div>
            <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#334155' }}>(As per Format)</div>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.65rem',
            padding: '0.6rem 0.9rem',
            borderRadius: '10px',
            border: '1.5px solid #a7f3d0',
            backgroundColor: '#ecfdf5',
            color: '#0f172a'
          }}
        >
          <Upload size={20} color="#047857" />
          <div>
            <div style={{ fontWeight: 900, fontSize: '0.86rem' }}>3. Upload Excel File</div>
            <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#334155' }}>(.xlsx / .xlsm)</div>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.65rem',
            padding: '0.6rem 0.9rem',
            borderRadius: '10px',
            border: '1.5px solid #fde68a',
            backgroundColor: '#fef9c3',
            color: '#0f172a'
          }}
        >
          <CheckCircle2 size={20} color="#15803d" />
          <div>
            <div style={{ fontWeight: 900, fontSize: '0.86rem' }}>4. Validate &amp; Save</div>
            <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#334155' }}>(Duplicate Check)</div>
          </div>
        </div>
      </div>

      {/* Main Content + Right Sidebar */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr) 290px',
          gap: '1rem',
          padding: '1rem 1.25rem',
          alignItems: 'start'
        }}
      >
        {/* Left Main Panel */}
        <div style={{ border: '1.5px solid #bfdbfe', borderRadius: '12px', overflow: 'hidden' }}>
          <div
            style={{
              backgroundColor: '#eff6ff',
              borderBottom: '1px solid #bfdbfe',
              padding: '0.65rem 1rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              fontWeight: 900,
              color: '#0f172a',
              fontSize: '0.96rem'
            }}
          >
            <Upload size={18} color="#1d4ed8" />
            <span>Bulk Upload – Employee Basic Details</span>
          </div>

          <div style={{ padding: '1rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {/* File Selector Row */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
              <label style={{ fontWeight: 800, fontSize: '0.88rem', color: '#0f172a' }}>
                Select Excel File <span style={{ color: '#dc2626' }}>*</span>
              </label>

              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xlsm"
                onChange={handleFileChange}
                style={{ display: 'none' }}
              />

              <div
                onClick={() => fileInputRef.current?.click()}
                style={{
                  flex: 1,
                  minWidth: '220px',
                  padding: '0.45rem 0.75rem',
                  border: '1.5px solid #cbd5e1',
                  borderRadius: '8px',
                  backgroundColor: '#f8fafc',
                  fontSize: '0.85rem',
                  fontWeight: 700,
                  color: selectedFile ? '#0f172a' : '#64748b',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem'
                }}
              >
                <span
                  style={{
                    backgroundColor: '#16a34a',
                    color: '#ffffff',
                    fontSize: '0.7rem',
                    fontWeight: 900,
                    padding: '2px 6px',
                    borderRadius: '4px'
                  }}
                >
                  X
                </span>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {selectedFile ? selectedFile.name : 'Choose .xlsx or .xlsm file...'}
                </span>
              </div>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                style={{
                  padding: '0.48rem 0.9rem',
                  borderRadius: '8px',
                  border: '1.5px solid #cbd5e1',
                  backgroundColor: '#f1f5f9',
                  color: '#0f172a',
                  fontWeight: 800,
                  fontSize: '0.84rem',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem'
                }}
              >
                <FolderOpen size={15} /> Browse...
              </button>

              <button
                type="button"
                onClick={handleUploadAndValidate}
                style={{
                  padding: '0.5rem 1rem',
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor: '#15803d',
                  color: '#ffffff',
                  fontWeight: 900,
                  fontSize: '0.85rem',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem'
                }}
              >
                <Search size={15} /> Upload &amp; Validate
              </button>
            </div>

            {fileError && (
              <div
                style={{
                  padding: '0.6rem 0.85rem',
                  borderRadius: '8px',
                  backgroundColor: '#fef2f2',
                  border: '1px solid #fca5a5',
                  color: '#b91c1c',
                  fontWeight: 800,
                  fontSize: '0.83rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem'
                }}
              >
                <AlertTriangle size={16} />
                <span>{fileError}</span>
              </div>
            )}

            {validationState && (
              <div
                style={{
                  padding: '0.75rem 1rem',
                  borderRadius: '10px',
                  backgroundColor: isStopped ? '#fef2f2' : '#f0fdf4',
                  border: `1.5px solid ${isStopped ? '#f87171' : '#4ade80'}`,
                  color: isStopped ? '#991b1b' : '#166534',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.75rem',
                  flexWrap: 'wrap'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', fontWeight: 800, fontSize: '0.86rem' }}>
                  {isStopped ? <XCircle size={20} color="#dc2626" /> : <CheckCircle2 size={20} color="#16a34a" />}
                  <span>
                    {isStopped
                      ? `Message: All ${validationState.duplicateCount} record(s) are duplicates. 0 new records uploaded.`
                      : `Message: Upload Completed Successfully — ${validationState.recordsUploaded} new record(s) uploaded, ${validationState.duplicateCount} duplicate(s) skipped.`}
                  </span>
                </div>
              </div>
            )}

            {/* Validation Rules + Validation Result */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '0.9rem' }}>
              {/* Validation Rules */}
              <div style={{ border: '1.5px solid #bfdbfe', borderRadius: '10px', overflow: 'hidden', backgroundColor: '#ffffff' }}>
                <div
                  style={{
                    backgroundColor: '#dbeafe',
                    padding: '0.5rem 0.85rem',
                    fontWeight: 900,
                    color: '#1e3a8a',
                    fontSize: '0.88rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.45rem'
                  }}
                >
                  <Info size={16} /> Validation Rules
                </div>
                <div style={{ padding: '0.75rem 0.85rem', display: 'flex', flexDirection: 'column', gap: '0.42rem', fontSize: '0.8rem', fontWeight: 700, color: '#1e293b' }}>
                  {[
                    'File format: .xlsx / .xlsm',
                    'Employee Number is the Primary Key.',
                    'Duplicate Employee Numbers are skipped (not uploaded).',
                    'New valid Employee Numbers are saved even if duplicates exist.',
                    'Existing employee records are never overwritten.'
                  ].map((rule) => (
                    <div key={rule} style={{ display: 'flex', alignItems: 'flex-start', gap: '0.45rem' }}>
                      <CheckCircle2 size={15} color="#16a34a" style={{ flexShrink: 0, marginTop: '2px' }} />
                      <span>{rule}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Validation Result */}
              <div
                style={{
                  border: `1.5px solid ${isStopped ? '#fca5a5' : isUploaded ? '#86efac' : '#cbd5e1'}`,
                  borderRadius: '10px',
                  overflow: 'hidden',
                  backgroundColor: isStopped ? '#fff5f5' : isUploaded ? '#f0fdf4' : '#f8fafc'
                }}
              >
                <div
                  style={{
                    backgroundColor: isStopped ? '#fee2e2' : isUploaded ? '#dcfce7' : '#e2e8f0',
                    padding: '0.5rem 0.85rem',
                    fontWeight: 900,
                    color: isStopped ? '#b91c1c' : isUploaded ? '#15803d' : '#334155',
                    fontSize: '0.88rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.45rem'
                  }}
                >
                  {isStopped ? <XCircle size={16} /> : <CheckCircle2 size={16} />}
                  <span>Validation Result</span>
                </div>

                {validationState ? (
                  <div style={{ padding: '0.8rem 0.95rem', display: 'flex', flexDirection: 'column', gap: '0.45rem', fontSize: '0.84rem', fontWeight: 800 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>Total Records in File</span>
                      <span>: {validationState.totalRecords}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: '#15803d' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                        <CheckCircle2 size={15} /> Valid Records (New)
                      </span>
                      <span>: {validationState.validCount}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: validationState.duplicateCount > 0 ? '#dc2626' : '#15803d' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                        {validationState.duplicateCount > 0 ? <XCircle size={15} /> : <CheckCircle2 size={15} />}
                        Duplicate Records
                      </span>
                      <span>: {validationState.duplicateCount}</span>
                    </div>
                    <div
                      style={{
                        marginTop: '0.35rem',
                        paddingTop: '0.45rem',
                        borderTop: '1px solid #e2e8f0',
                        textAlign: 'center',
                        fontWeight: 900,
                        color: isStopped ? '#b91c1c' : '#15803d'
                      }}
                    >
                      {isStopped
                        ? 'All Records Duplicate – 0 New Records Saved.'
                        : `${validationState.recordsUploaded} New Record(s) Saved (${validationState.duplicateCount} Duplicate(s) Skipped).`}
                    </div>
                  </div>
                ) : (
                  <div style={{ padding: '1.25rem', textAlign: 'center', fontSize: '0.82rem', fontWeight: 700, color: '#64748b' }}>
                    Select an Excel file and click <strong>Upload &amp; Validate</strong> to check records.
                  </div>
                )}
              </div>
            </div>

            {/* Duplicate Records – Skipped / Not Uploaded Table */}
            {(isStopped || isUploaded) && validationState.duplicates.length > 0 && (
              <div ref={duplicateSectionRef} style={{ border: '1.5px solid #fca5a5', borderRadius: '10px', overflow: 'hidden' }}>
                <div
                  style={{
                    backgroundColor: '#fee2e2',
                    padding: '0.55rem 0.9rem',
                    fontWeight: 900,
                    color: '#b91c1c',
                    fontSize: '0.88rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.45rem'
                  }}
                >
                  <XCircle size={16} />
                  <span>Duplicate Records – Skipped / Not Uploaded ({validationState.duplicates.length})</span>
                </div>

                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem', whiteSpace: 'nowrap' }}>
                    <thead>
                      <tr style={{ backgroundColor: '#fef2f2', color: '#0f172a', borderBottom: '1.5px solid #fca5a5' }}>
                        <th style={{ padding: '7px 8px', textAlign: 'center', borderRight: '1px solid #fecaca' }}>Row No</th>
                        <th style={{ padding: '7px 8px', textAlign: 'left', borderRight: '1px solid #fecaca' }}>Reason</th>
                        {TEMPLATE_COLUMNS.map((col) => (
                          <th
                            key={col}
                            style={{
                              padding: '7px 8px',
                              textAlign: 'center',
                              borderRight: '1px solid #fecaca',
                              backgroundColor: col === 'Emp Number' ? '#fef08a' : '#fef2f2',
                              color: '#1e3a8a',
                              fontWeight: 900
                            }}
                          >
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {validationState.duplicates.map((dup) => (
                        <tr key={`${dup.slNo}_${dup.rowNo}_${dup.employeeNo}`} style={{ borderBottom: '1px solid #fecaca', backgroundColor: '#ffffff' }}>
                          <td style={{ padding: '6px 8px', textAlign: 'center', fontWeight: 800, borderRight: '1px solid #f1f5f9' }}>{dup.rowNo}</td>
                          <td style={{ padding: '6px 8px', color: '#991b1b', fontWeight: 700, borderRight: '1px solid #f1f5f9' }}>{dup.reason}</td>
                          {TEMPLATE_COLUMNS.map((col) => (
                            <td
                              key={`${dup.rowNo}_${col}`}
                              style={{
                                padding: '6px 8px',
                                textAlign: col === 'Emp Name' || col === 'Reason' ? 'left' : 'center',
                                borderRight: '1px solid #f1f5f9',
                                backgroundColor: col === 'Emp Number' ? '#fef08a' : '#ffffff',
                                fontWeight: col === 'Emp Number' ? 900 : 700,
                                color: col === 'Emp Number' ? '#b91c1c' : '#0f172a'
                              }}
                            >
                              {dup.excelData?.[col] || '—'}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div
                  style={{
                    padding: '0.75rem 0.9rem',
                    backgroundColor: '#f8fafc',
                    display: 'flex',
                    justifyContent: 'center',
                    flexWrap: 'wrap',
                    gap: '0.75rem'
                  }}
                >
                  <button
                    type="button"
                    onClick={handleViewDuplicates}
                    style={{
                      padding: '0.5rem 1rem',
                      borderRadius: '8px',
                      border: 'none',
                      backgroundColor: '#64748b',
                      color: '#ffffff',
                      fontWeight: 800,
                      fontSize: '0.82rem',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.4rem'
                    }}
                  >
                    <Eye size={15} /> View Duplicate Records
                  </button>

                  <button
                    type="button"
                    onClick={handleDownloadErrorReport}
                    style={{
                      padding: '0.5rem 1rem',
                      borderRadius: '8px',
                      border: 'none',
                      backgroundColor: '#1d4ed8',
                      color: '#ffffff',
                      fontWeight: 800,
                      fontSize: '0.82rem',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.4rem'
                    }}
                  >
                    <Download size={15} /> Download Error Report (Excel)
                  </button>

                  <button
                    type="button"
                    onClick={handleClearAndReset}
                    style={{
                      padding: '0.5rem 1rem',
                      borderRadius: '8px',
                      border: 'none',
                      backgroundColor: '#dc2626',
                      color: '#ffffff',
                      fontWeight: 800,
                      fontSize: '0.82rem',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.4rem'
                    }}
                  >
                    <Trash2 size={15} /> Clear &amp; Upload Again
                  </button>
                </div>
              </div>
            )}

            {isUploaded && (
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  onClick={handleClearAndReset}
                  style={{
                    padding: '0.48rem 0.95rem',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    backgroundColor: '#f1f5f9',
                    color: '#0f172a',
                    fontWeight: 800,
                    fontSize: '0.82rem',
                    cursor: 'pointer'
                  }}
                >
                  Upload Another File
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right Sidebar: Upload Status + Summary */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {/* Upload Status Card */}
          <div style={{ border: '1.5px solid #cbd5e1', borderRadius: '12px', overflow: 'hidden', backgroundColor: '#ffffff' }}>
            <div
              style={{
                backgroundColor: '#dcfce7',
                padding: '0.55rem 0.9rem',
                fontWeight: 900,
                color: '#14532d',
                fontSize: '0.9rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.45rem'
              }}
            >
              <CheckCircle2 size={17} color="#16a34a" />
              <span>Upload Status</span>
            </div>
            <div style={{ padding: '0.9rem' }}>
              {isStopped ? (
                <div
                  style={{
                    border: '1.5px solid #fca5a5',
                    backgroundColor: '#fff5f5',
                    borderRadius: '10px',
                    padding: '0.75rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.65rem',
                    color: '#b91c1c'
                  }}
                >
                  <XCircle size={26} style={{ flexShrink: 0 }} />
                  <div>
                    <div style={{ fontWeight: 900, fontSize: '0.92rem' }}>Not Uploaded</div>
                    <div style={{ fontSize: '0.78rem', fontWeight: 700 }}>(Duplicate record found)</div>
                  </div>
                </div>
              ) : isUploaded ? (
                <div
                  style={{
                    border: '1.5px solid #86efac',
                    backgroundColor: '#f0fdf4',
                    borderRadius: '10px',
                    padding: '0.75rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.65rem',
                    color: '#15803d'
                  }}
                >
                  <CheckCircle2 size={26} style={{ flexShrink: 0 }} />
                  <div>
                    <div style={{ fontWeight: 900, fontSize: '0.92rem' }}>Uploaded Successfully</div>
                    <div style={{ fontSize: '0.78rem', fontWeight: 700 }}>
                      ({validationState.recordsUploaded} saved{validationState.duplicateCount > 0 ? `, ${validationState.duplicateCount} skipped` : ''})
                    </div>
                  </div>
                </div>
              ) : (
                <div
                  style={{
                    border: '1.5px dashed #cbd5e1',
                    backgroundColor: '#f8fafc',
                    borderRadius: '10px',
                    padding: '0.75rem',
                    textAlign: 'center',
                    color: '#475569',
                    fontSize: '0.8rem',
                    fontWeight: 700
                  }}
                >
                  Awaiting Excel Upload &amp; Validation
                </div>
              )}
            </div>
          </div>

          {/* Summary Card */}
          <div style={{ border: '1.5px solid #bfdbfe', borderRadius: '12px', overflow: 'hidden', backgroundColor: '#ffffff' }}>
            <div
              style={{
                backgroundColor: '#dbeafe',
                padding: '0.55rem 0.9rem',
                fontWeight: 900,
                color: '#1e3a8a',
                fontSize: '0.9rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.45rem'
              }}
            >
              <BarChart3 size={17} />
              <span>Summary</span>
            </div>
            <div style={{ padding: '0.85rem 0.95rem', display: 'flex', flexDirection: 'column', gap: '0.55rem', fontSize: '0.85rem', fontWeight: 800 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.35rem' }}>
                <span>Total Records</span>
                <span>: {validationState ? validationState.totalRecords : 0}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.35rem', color: isUploaded ? '#15803d' : '#0f172a' }}>
                <span>Records Uploaded</span>
                <span>: {validationState ? validationState.recordsUploaded : 0}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.35rem', color: validationState?.duplicateCount > 0 ? '#dc2626' : '#0f172a' }}>
                <span>Duplicate Records</span>
                <span>: {validationState ? validationState.duplicateCount : 0}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Pending</span>
                <span>: {validationState ? validationState.pendingCount : 0}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Result Message Modal (shown after clicking Upload & Validate) */}
      {resultMessageModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
            zIndex: 1100
          }}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '14px',
              maxWidth: '480px',
              width: '100%',
              overflow: 'hidden',
              border: `2px solid ${resultMessageModal.type === 'error' ? '#fca5a5' : '#86efac'}`,
              boxShadow: '0 16px 36px rgba(15, 23, 42, 0.25)'
            }}
          >
            <div
              style={{
                backgroundColor: resultMessageModal.type === 'error' ? '#fee2e2' : '#dcfce7',
                color: resultMessageModal.type === 'error' ? '#b91c1c' : '#15803d',
                padding: '0.85rem 1.1rem',
                fontWeight: 900,
                fontSize: '0.96rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.55rem'
              }}
            >
              {resultMessageModal.type === 'error' ? <XCircle size={20} /> : <CheckCircle2 size={20} />}
              <span>{resultMessageModal.title}</span>
            </div>
            <div style={{ padding: '1rem 1.15rem', fontSize: '0.88rem', fontWeight: 700, color: '#1e293b', lineHeight: 1.55 }}>
              {Array.isArray(resultMessageModal.summaryLines) && (
                <div style={{ marginBottom: '0.65rem', padding: '0.6rem 0.8rem', borderRadius: '8px', backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.84rem', fontWeight: 800 }}>
                  {resultMessageModal.summaryLines.map((line) => (
                    <div key={line}>• {line}</div>
                  ))}
                </div>
              )}
              <div>{resultMessageModal.text}</div>
            </div>
            <div style={{ padding: '0.75rem 1.15rem', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', backgroundColor: '#f8fafc' }}>
              {resultMessageModal.hasDuplicates && (
                <button
                  type="button"
                  onClick={() => {
                    handleDownloadErrorReport();
                    setResultMessageModal(null);
                  }}
                  style={{ padding: '0.45rem 0.95rem', borderRadius: '8px', border: 'none', backgroundColor: '#1d4ed8', color: '#ffffff', fontWeight: 800, fontSize: '0.82rem', cursor: 'pointer' }}
                >
                  Download Duplicate / Error Report
                </button>
              )}
              <button
                type="button"
                onClick={() => setResultMessageModal(null)}
                style={{
                  padding: '0.45rem 1.1rem',
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor: resultMessageModal.type === 'error' ? '#dc2626' : '#15803d',
                  color: '#ffffff',
                  fontWeight: 800,
                  fontSize: '0.82rem',
                  cursor: 'pointer'
                }}
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Duplicate Records Modal (for View Duplicate Records button) */}
      {showDuplicateModal && validationState?.duplicates?.length > 0 && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
            zIndex: 1000
          }}
        >
          <div style={{ backgroundColor: '#ffffff', borderRadius: '12px', maxWidth: '820px', width: '100%', maxHeight: '85vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            <div style={{ backgroundColor: '#fee2e2', padding: '0.85rem 1.1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#b91c1c', fontWeight: 900 }}>
              <span>Duplicate Records – Not Uploaded ({validationState.duplicates.length})</span>
              <button type="button" onClick={() => setShowDuplicateModal(false)} style={{ background: 'none', border: 'none', fontWeight: 900, fontSize: '1.1rem', cursor: 'pointer', color: '#b91c1c' }}>
                ✕
              </button>
            </div>
            <div style={{ padding: '1rem', overflow: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem', whiteSpace: 'nowrap' }}>
                <thead>
                  <tr style={{ backgroundColor: '#fef2f2', borderBottom: '1.5px solid #fca5a5' }}>
                    <th style={{ padding: '7px 8px', borderRight: '1px solid #fecaca' }}>Row No</th>
                    <th style={{ padding: '7px 8px', textAlign: 'left', borderRight: '1px solid #fecaca' }}>Reason</th>
                    {TEMPLATE_COLUMNS.map((col) => (
                      <th
                        key={`modal_hdr_${col}`}
                        style={{
                          padding: '7px 8px',
                          borderRight: '1px solid #fecaca',
                          backgroundColor: col === 'Emp Number' ? '#fef08a' : '#fef2f2',
                          color: '#1e3a8a',
                          fontWeight: 900
                        }}
                      >
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {validationState.duplicates.map((dup) => (
                    <tr key={`modal_${dup.slNo}_${dup.rowNo}`} style={{ borderBottom: '1px solid #e2e8f0' }}>
                      <td style={{ padding: '6px 8px', textAlign: 'center', fontWeight: 800, borderRight: '1px solid #f1f5f9' }}>{dup.rowNo}</td>
                      <td style={{ padding: '6px 8px', color: '#991b1b', fontWeight: 700, borderRight: '1px solid #f1f5f9' }}>{dup.reason}</td>
                      {TEMPLATE_COLUMNS.map((col) => (
                        <td
                          key={`modal_${dup.rowNo}_${col}`}
                          style={{
                            padding: '6px 8px',
                            textAlign: col === 'Emp Name' ? 'left' : 'center',
                            borderRight: '1px solid #f1f5f9',
                            backgroundColor: col === 'Emp Number' ? '#fef08a' : '#ffffff',
                            fontWeight: col === 'Emp Number' ? 900 : 700,
                            color: col === 'Emp Number' ? '#b91c1c' : '#0f172a'
                          }}
                        >
                          {dup.excelData?.[col] || '—'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div style={{ padding: '0.75rem 1rem', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
              <button
                type="button"
                onClick={handleDownloadErrorReport}
                style={{ padding: '0.45rem 0.95rem', borderRadius: '8px', border: 'none', backgroundColor: '#1d4ed8', color: '#ffffff', fontWeight: 800, cursor: 'pointer' }}
              >
                Download Error Report (Excel)
              </button>
              <button
                type="button"
                onClick={() => setShowDuplicateModal(false)}
                style={{ padding: '0.45rem 0.95rem', borderRadius: '8px', border: '1px solid #cbd5e1', backgroundColor: '#f1f5f9', fontWeight: 800, cursor: 'pointer' }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

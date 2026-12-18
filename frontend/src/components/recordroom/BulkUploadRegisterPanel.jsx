import React, { useState, useRef } from 'react';
import * as XLSX from 'xlsx';
import { Upload, Download, CheckCircle2, AlertTriangle, XCircle, FileSpreadsheet, Save, X, Eye } from 'lucide-react';

/**
 * Validates strict positive integer Register_No without leading zeros or prefixes.
 * Accepts: "1", "2", "15", 1, 2
 * Rejects: "0001", "0002", "REG-0007", "REG 1", "0", "-5", "1.5", ""
 */
function parseStrictRegisterNo(rawVal) {
  if (rawVal === null || rawVal === undefined) return { valid: false, raw: '' };
  const s = String(rawVal).trim();
  if (!s) return { valid: false, raw: '' };
  if (!/^[1-9]\d*$/.test(s)) {
    return { valid: false, raw: s };
  }
  const num = parseInt(s, 10);
  if (!Number.isFinite(num) || num <= 0) {
    return { valid: false, raw: s };
  }
  return { valid: true, num, raw: s };
}

function matchRegisterMasterRecord(num, records) {
  if (!Array.isArray(records)) return null;
  // 1. Match by autoNo numeric part (e.g., REG-000002 -> 2)
  const byAutoNo = records.find((r) => {
    const auto = String(r.autoNo || '').trim().toUpperCase();
    const m = auto.match(/^REG-0*(\d+)$/);
    return m && parseInt(m[1], 10) === num;
  });
  if (byAutoNo) return byAutoNo;

  // 2. Match by record.id
  return records.find((r) => Number(r.id) === num) || null;
}

export default function BulkUploadRegisterPanel({
  records,
  currentLocationValues,
  onBulkUpdateSaved,
  onClose,
  apiBaseUrl,
  showToast
}) {
  const fileInputRef = useRef(null);
  const [uploadedFile, setUploadedFile] = useState(null); // { name, sizeKb, rawRows }
  const [isDragging, setIsDragging] = useState(false);

  // Validation & Match state (Save Updates disabled until validated!)
  const [isValidated, setIsValidated] = useState(false);
  const [validationResult, setValidationResult] = useState(null);
  // { total, matched: [{ inputNo, record, boxNo, rackNo, shelfNo }], notFound: [num], invalid: [{ rowNum, raw }] }
  const [detailModal, setDetailModal] = useState(null); // 'NOT_FOUND' | 'INVALID' | 'MATCHED' | null
  const [isSaving, setIsSaving] = useState(false);

  // Step 1: Download Excel Template (Sl.No + Register_No only)
  const handleDownloadTemplate = () => {
    const sampleRows = [
      { 'Sl.No': 1, 'Register_No': 1 },
      { 'Sl.No': 2, 'Register_No': 2 },
      { 'Sl.No': 3, 'Register_No': 3 },
      { 'Sl.No': 4, 'Register_No': 4 },
      { 'Sl.No': 5, 'Register_No': 5 }
    ];
    const ws = XLSX.utils.json_to_sheet(sampleRows);
    ws['!cols'] = [{ wch: 10 }, { wch: 18 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Register_Numbers');
    XLSX.writeFile(wb, 'Register_Numbers_Template.xlsx');
  };

  // Step 3: Parse Uploaded Excel File
  const processExcelFile = async (file) => {
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array', raw: false });
      const firstSheet = wb.SheetNames[0];
      if (!firstSheet) {
        showToast?.('error', 'Excel file has no sheets.');
        return;
      }
      const sheet = wb.Sheets[firstSheet];
      const rows = XLSX.utils.sheet_to_json(sheet, { defval: '', raw: false });

      setUploadedFile({
        name: file.name,
        sizeKb: Math.max(1, Math.round(file.size / 1024)),
        rawRows: rows
      });
      setIsValidated(false);
      setValidationResult(null);
    } catch (err) {
      showToast?.('error', 'Failed to read Excel file: ' + (err?.message || 'Invalid file'));
    }
  };

  // Step 4: Validate & Match with Existing Records
  const handleValidateAndMatch = () => {
    if (!uploadedFile || !Array.isArray(uploadedFile.rawRows)) {
      showToast?.('error', 'Please upload an Excel file first.');
      return;
    }

    const matched = [];
    const notFound = [];
    const invalid = [];
    const seenValidNums = new Set();

    uploadedFile.rawRows.forEach((row, idx) => {
      const keys = Object.keys(row);
      // Look for Register_No (case-insensitive, ignore spaces/underscores)
      const regKey = keys.find((k) => k.replace(/[\s_*]/g, '').toLowerCase() === 'registerno')
        || (keys.length >= 2 ? keys[1] : keys[0]);

      const rawVal = regKey ? row[regKey] : '';
      // Skip completely empty trailing rows
      if (String(rawVal || '').trim() === '' && keys.every((k) => String(row[k] || '').trim() === '')) {
        return;
      }

      const parsed = parseStrictRegisterNo(rawVal);
      if (!parsed.valid) {
        invalid.push({ rowNum: idx + 2, raw: parsed.raw || '(Empty)' });
        return;
      }

      // Prevent duplicate processing of the same Register_No in the Excel file
      if (seenValidNums.has(parsed.num)) {
        return;
      }
      seenValidNums.add(parsed.num);

      const existing = matchRegisterMasterRecord(parsed.num, records);
      if (!existing) {
        notFound.push(parsed.num);
        return;
      }

      matched.push({
        inputNo: parsed.num,
        record: existing,
        boxNo: (currentLocationValues?.boxNo || '').trim() || existing.boxNo || '',
        rackNo: (currentLocationValues?.rackNo || '').trim() || existing.rackNo || '',
        shelfNo: (currentLocationValues?.shelfNo || '').trim() || existing.shelfNo || '',
        retentionPeriod: (currentLocationValues?.retentionPeriod || '').trim() || existing.retentionPeriod || '5 Years',
        receivedDate: (currentLocationValues?.receivedDate || '').trim() || existing.receivedDate || ''
      });
    });

    setValidationResult({
      total: matched.length + notFound.length + invalid.length,
      matched,
      notFound,
      invalid
    });
    setIsValidated(true);
  };

  // Step 5: Save Updates (Only Existing Matched Records — No Deletes, No Duplicates)
  const handleSaveUpdates = async () => {
    if (!isValidated || !validationResult || validationResult.matched.length === 0 || isSaving) return;
    setIsSaving(true);
    let updatedCount = 0;

    try {
      for (const item of validationResult.matched) {
        const rec = item.record;
        const payload = {
          boxNo: item.boxNo,
          rackNo: item.rackNo,
          shelfNo: item.shelfNo,
          retentionPeriod: item.retentionPeriod,
          receivedDate: item.receivedDate
        };
        const res = await fetch(`${apiBaseUrl}/api/record-room-inventory/${rec.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        if (res.ok) {
          updatedCount += 1;
        }
      }

      showToast?.('success', `Updated ${updatedCount} existing register record(s) successfully!`);
      if (onBulkUpdateSaved) await onBulkUpdateSaved();
      onClose?.();
    } catch (err) {
      showToast?.('error', 'Failed to save bulk updates: ' + (err?.message || 'Network error'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div style={{
      backgroundColor: '#f8fafc',
      border: '2px solid #2563eb',
      borderRadius: '0.85rem',
      overflow: 'hidden',
      boxShadow: '0 10px 28px rgba(15, 23, 42, 0.16)',
      marginTop: '0.75rem'
    }}>
      {/* Header */}
      <div style={{
        background: 'linear-gradient(90deg, #1e3a8a 0%, #2563eb 100%)',
        color: '#ffffff',
        padding: '0.65rem 1rem',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', fontWeight: 900, fontSize: '1.05rem' }}>
          <Upload size={20} />
          <span>Bulk Upload – Register Number Only</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          style={{ background: 'rgba(255,255,255,0.18)', border: 'none', borderRadius: '6px', color: '#ffffff', padding: '0.25rem 0.55rem', cursor: 'pointer', fontWeight: 800 }}
        >
          ✕ Close
        </button>
      </div>

      <div style={{ padding: '0.9rem 1rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
        {/* 5-Step Flow Bar */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '0.55rem' }}>
          {[
            ['1', 'Download Excel Template', '(Register No. Only)'],
            ['2', 'Enter Register Numbers', '(e.g. 1, 2, 3, 4, 5)'],
            ['3', 'Upload Excel File', '(.xlsx / .xls)'],
            ['4', 'Match & Update', '(Existing Records)'],
            ['5', 'View Result & Save', '(Validate First)']
          ].map(([num, title, sub]) => (
            <div key={num} style={{ backgroundColor: '#ffffff', border: '1.5px solid #bfdbfe', borderRadius: '9px', padding: '0.45rem 0.55rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <span style={{ width: '24px', height: '24px', borderRadius: '50%', backgroundColor: '#1d4ed8', color: '#ffffff', fontWeight: 900, fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{num}</span>
              <div>
                <div style={{ fontSize: '0.76rem', fontWeight: 900, color: '#0f172a', lineHeight: 1.15 }}>{title}</div>
                <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#475569' }}>{sub}</div>
              </div>
            </div>
          ))}
        </div>

        {/* 3 Columns: Excel Template Format | Upload Excel File | Upload Result */}
        <div style={{ display: 'grid', gridTemplateColumns: '1.25fr 1fr 1.1fr', gap: '0.85rem', alignItems: 'stretch' }}>
          {/* Col 1: Excel Template - Format + Instructions */}
          <div style={{ backgroundColor: '#ffffff', border: '1.5px solid #93c5fd', borderRadius: '10px', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
            <div style={{ backgroundColor: '#1d4ed8', color: '#ffffff', padding: '0.42rem 0.75rem', fontWeight: 900, fontSize: '0.88rem' }}>
              Excel Template – Format
            </div>
            <div style={{ padding: '0.65rem', display: 'grid', gridTemplateColumns: '130px 1fr', gap: '0.65rem', flex: 1 }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem', textAlign: 'center', border: '1px solid #cbd5e1' }}>
                <thead>
                  <tr style={{ backgroundColor: '#eff6ff', color: '#0f2d5c' }}>
                    <th style={{ padding: '4px', borderBottom: '1px solid #cbd5e1' }}>Sl.No</th>
                    <th style={{ padding: '4px', borderBottom: '1px solid #cbd5e1' }}>Register_No <span style={{ color: '#dc2626' }}>*</span></th>
                  </tr>
                </thead>
                <tbody>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <tr key={n}>
                      <td style={{ padding: '3px', borderBottom: '1px solid #e2e8f0', fontWeight: 700 }}>{n}</td>
                      <td style={{ padding: '3px', borderBottom: '1px solid #e2e8f0', fontWeight: 900 }}>{n}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div style={{ backgroundColor: '#fdf2f8', border: '1px solid #f9a8d4', borderRadius: '8px', padding: '0.5rem 0.6rem', fontSize: '0.73rem', fontWeight: 700, color: '#0f172a', display: 'flex', flexDirection: 'column', gap: '0.28rem' }}>
                <div style={{ fontWeight: 900, color: '#be185d', fontSize: '0.8rem', marginBottom: '2px' }}>Important Instructions</div>
                <div>✓ Enter only Register Number.</div>
                <div>✓ Use numbers only (e.g. 1, 2, 3, 4).</div>
                <div>✓ Do not enter leading zeros (0001, 0002).</div>
                <div>✓ Do not enter prefix like REG-, REG 1, REG-0007.</div>
                <div>✓ Each Register Number must be in a separate row.</div>
              </div>
            </div>
          </div>

          {/* Col 2: Upload Excel File */}
          <div style={{ backgroundColor: '#ffffff', border: '1.5px solid #93c5fd', borderRadius: '10px', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
            <div style={{ backgroundColor: '#1d4ed8', color: '#ffffff', padding: '0.42rem 0.75rem', fontWeight: 900, fontSize: '0.88rem' }}>
              Upload Excel File
            </div>
            <div style={{ padding: '0.65rem', flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '0.55rem' }}>
              <div
                onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f) processExcelFile(f);
                }}
                style={{
                  flex: 1,
                  border: `2px dashed ${isDragging ? '#2563eb' : '#93c5fd'}`,
                  backgroundColor: isDragging ? '#eff6ff' : '#f8fafc',
                  borderRadius: '10px',
                  padding: '0.8rem',
                  textAlign: 'center',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.4rem'
                }}
              >
                <Upload size={26} color="#2563eb" />
                <div style={{ fontSize: '0.8rem', fontWeight: 800, color: '#334155' }}>
                  Drag &amp; Drop Excel File Here<br />or
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  style={{ backgroundColor: '#2563eb', color: '#ffffff', border: 'none', borderRadius: '7px', padding: '0.4rem 0.9rem', fontWeight: 800, fontSize: '0.82rem', cursor: 'pointer' }}
                >
                  Choose Excel File
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) processExcelFile(f);
                    e.target.value = '';
                  }}
                />
              </div>

              {uploadedFile && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#f0fdf4', border: '1px solid #86efac', borderRadius: '7px', padding: '0.38rem 0.65rem', fontSize: '0.8rem', fontWeight: 800, color: '#166534' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                    <FileSpreadsheet size={16} />
                    <span>{uploadedFile.name} ({uploadedFile.sizeKb} KB)</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => { setUploadedFile(null); setIsValidated(false); setValidationResult(null); }}
                    style={{ background: 'none', border: 'none', color: '#dc2626', fontWeight: 900, cursor: 'pointer' }}
                  >
                    ✕
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Col 3: Upload Result (Matching & Update) */}
          <div style={{ backgroundColor: '#ffffff', border: '1.5px solid #f59e0b', borderRadius: '10px', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
            <div style={{ backgroundColor: '#b45309', color: '#ffffff', padding: '0.42rem 0.75rem', fontWeight: 900, fontSize: '0.88rem' }}>
              Upload Result (Matching &amp; Update)
            </div>
            <div style={{ padding: '0.7rem 0.85rem', flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: '0.55rem', fontSize: '0.86rem', fontWeight: 800 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                  <CheckCircle2 size={17} color="#16a34a" /> Total Numbers in Excel
                </span>
                <span style={{ fontSize: '1.05rem', fontWeight: 900 }}>{validationResult ? validationResult.total : '—'}</span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                  <CheckCircle2 size={17} color="#16a34a" /> Matched &amp; Updated (Existing)
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                  <strong style={{ fontSize: '1.05rem', color: '#15803d' }}>{validationResult ? validationResult.matched.length : '—'}</strong>
                  {validationResult?.matched.length > 0 && (
                    <button type="button" onClick={() => setDetailModal('MATCHED')} style={{ background: 'none', border: 'none', color: '#2563eb', fontWeight: 800, fontSize: '0.76rem', cursor: 'pointer' }}>[View]</button>
                  )}
                </span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                  <AlertTriangle size={17} color="#d97706" /> Not Found (New)
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                  <strong style={{ fontSize: '1.05rem', color: '#b45309' }}>{validationResult ? validationResult.notFound.length : '—'}</strong>
                  {validationResult?.notFound.length > 0 && (
                    <button type="button" onClick={() => setDetailModal('NOT_FOUND')} style={{ background: 'none', border: 'none', color: '#2563eb', fontWeight: 800, fontSize: '0.76rem', cursor: 'pointer' }}>[View]</button>
                  )}
                </span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                  <XCircle size={17} color="#dc2626" /> Invalid Numbers
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                  <strong style={{ fontSize: '1.05rem', color: '#dc2626' }}>{validationResult ? validationResult.invalid.length : '—'}</strong>
                  {validationResult?.invalid.length > 0 && (
                    <button type="button" onClick={() => setDetailModal('INVALID')} style={{ background: 'none', border: 'none', color: '#2563eb', fontWeight: 800, fontSize: '0.76rem', cursor: 'pointer' }}>[View]</button>
                  )}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Action Buttons */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.75rem' }}>
          <button
            type="button"
            onClick={handleDownloadTemplate}
            style={{ backgroundColor: '#ffffff', color: '#0f172a', border: '2px solid #93c5fd', borderRadius: '9px', padding: '0.58rem 0.9rem', fontWeight: 900, fontSize: '0.88rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.45rem' }}
          >
            <Download size={17} color="#1d4ed8" />
            <span>Download Excel Template</span>
          </button>

          <button
            type="button"
            disabled={!uploadedFile}
            onClick={handleValidateAndMatch}
            style={{ background: uploadedFile ? 'linear-gradient(135deg, #22c55e 0%, #15803d 100%)' : '#86efac', color: '#ffffff', border: 'none', borderRadius: '9px', padding: '0.58rem 0.9rem', fontWeight: 900, fontSize: '0.88rem', cursor: uploadedFile ? 'pointer' : 'not-allowed', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.45rem' }}
          >
            <CheckCircle2 size={17} />
            <span>Validate &amp; Match (with Existing Records)</span>
          </button>

          <button
            type="button"
            disabled={!isValidated || !validationResult?.matched?.length || isSaving}
            onClick={handleSaveUpdates}
            style={{ background: (isValidated && validationResult?.matched?.length > 0) ? 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)' : '#93c5fd', color: '#ffffff', border: 'none', borderRadius: '9px', padding: '0.58rem 0.9rem', fontWeight: 900, fontSize: '0.88rem', cursor: (isValidated && validationResult?.matched?.length > 0 && !isSaving) ? 'pointer' : 'not-allowed', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.45rem' }}
          >
            <Save size={17} />
            <span>{isSaving ? 'Saving Updates...' : 'Save Updates (Update Box / Rack / Shelf)'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            style={{ background: 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)', color: '#ffffff', border: 'none', borderRadius: '9px', padding: '0.58rem 0.9rem', fontWeight: 900, fontSize: '0.88rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.45rem' }}
          >
            <X size={17} />
            <span>Cancel</span>
          </button>
        </div>
      </div>

      {/* DETAIL MODAL FOR MATCHED / NOT FOUND / INVALID */}
      {detailModal && validationResult && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.55)', zIndex: 27000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <div style={{ backgroundColor: '#ffffff', borderRadius: '14px', maxWidth: '680px', width: '100%', maxHeight: '80vh', display: 'flex', flexDirection: 'column', overflow: 'hidden', border: '2px solid #2563eb' }}>
            <div style={{ backgroundColor: '#1d4ed8', color: '#ffffff', padding: '0.75rem 1rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontWeight: 900 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                <Eye size={18} />
                {detailModal === 'MATCHED' && `Matched Existing Registers (${validationResult.matched.length})`}
                {detailModal === 'NOT_FOUND' && `Not Found (New) Register Numbers (${validationResult.notFound.length})`}
                {detailModal === 'INVALID' && `Invalid Register Numbers (${validationResult.invalid.length})`}
              </span>
              <button type="button" onClick={() => setDetailModal(null)} style={{ background: 'none', border: 'none', color: '#ffffff', fontWeight: 900, fontSize: '1.1rem', cursor: 'pointer' }}>✕</button>
            </div>
            <div style={{ padding: '1rem', overflowY: 'auto', fontSize: '0.86rem' }}>
              {detailModal === 'MATCHED' && (
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#eff6ff', color: '#0f2d5c' }}>
                      <th style={{ padding: '6px 8px', textAlign: 'left', borderBottom: '1px solid #bfdbfe' }}>Input No</th>
                      <th style={{ padding: '6px 8px', textAlign: 'left', borderBottom: '1px solid #bfdbfe' }}>Register No</th>
                      <th style={{ padding: '6px 8px', textAlign: 'left', borderBottom: '1px solid #bfdbfe' }}>Register Name</th>
                      <th style={{ padding: '6px 8px', textAlign: 'left', borderBottom: '1px solid #bfdbfe' }}>Box</th>
                      <th style={{ padding: '6px 8px', textAlign: 'left', borderBottom: '1px solid #bfdbfe' }}>Rack</th>
                      <th style={{ padding: '6px 8px', textAlign: 'left', borderBottom: '1px solid #bfdbfe' }}>Shelf</th>
                    </tr>
                  </thead>
                  <tbody>
                    {validationResult.matched.map((m) => (
                      <tr key={m.inputNo} style={{ borderBottom: '1px solid #e2e8f0' }}>
                        <td style={{ padding: '6px 8px', fontWeight: 900 }}>{m.inputNo}</td>
                        <td style={{ padding: '6px 8px', fontWeight: 800, color: '#1d4ed8' }}>{m.record.autoNo || m.record.refNo}</td>
                        <td style={{ padding: '6px 8px', fontWeight: 700 }}>{m.record.registerName}</td>
                        <td style={{ padding: '6px 8px', fontWeight: 700 }}>{m.boxNo || '—'}</td>
                        <td style={{ padding: '6px 8px', fontWeight: 700 }}>{m.rackNo || '—'}</td>
                        <td style={{ padding: '6px 8px', fontWeight: 700 }}>{m.shelfNo || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {detailModal === 'NOT_FOUND' && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                  {validationResult.notFound.map((n) => (
                    <span key={n} style={{ backgroundColor: '#fef3c7', color: '#92400e', border: '1px solid #f59e0b', borderRadius: '7px', padding: '4px 12px', fontWeight: 900 }}>
                      {n}
                    </span>
                  ))}
                </div>
              )}
              {detailModal === 'INVALID' && (
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#fef2f2', color: '#991b1b' }}>
                      <th style={{ padding: '6px 8px', textAlign: 'left', borderBottom: '1px solid #fecaca' }}>Excel Row</th>
                      <th style={{ padding: '6px 8px', textAlign: 'left', borderBottom: '1px solid #fecaca' }}>Invalid Value</th>
                      <th style={{ padding: '6px 8px', textAlign: 'left', borderBottom: '1px solid #fecaca' }}>Reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    {validationResult.invalid.map((inv, i) => (
                      <tr key={i} style={{ borderBottom: '1px solid #e2e8f0' }}>
                        <td style={{ padding: '6px 8px', fontWeight: 800 }}>Row {inv.rowNum}</td>
                        <td style={{ padding: '6px 8px', fontWeight: 900, color: '#dc2626', fontFamily: 'monospace' }}>{inv.raw}</td>
                        <td style={{ padding: '6px 8px', color: '#475569' }}>Only positive integers without leading zeros or prefixes (e.g. 1, 2, 3) are allowed.</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

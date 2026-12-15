import React, { useState, useMemo } from 'react';
import {
  Calculator,
  FileText,
  Printer,
  RotateCcw,
  CheckCircle2,
  ArrowRight,
  Plus,
  Trash2,
} from 'lucide-react';

const DEFAULT_SUBSCRIPTION_ROWS = [
  { month: 'Feb-26', subscription: 0, refund: 0, installment: '', withdrawal: '' },
  { month: 'Mar-26', subscription: 29700, refund: 0, installment: '', withdrawal: '' },
  { month: 'Apr-26', subscription: 29700, refund: 0, installment: '', withdrawal: '' },
  { month: 'May-26', subscription: 30100, refund: 0, installment: '', withdrawal: '' },
  { month: 'Jun-26', subscription: 30100, refund: 0, installment: '', withdrawal: '' },
  { month: 'Jul-26', subscription: 30100, refund: 0, installment: '', withdrawal: '' },
  { month: 'Aug-26', subscription: 30100, refund: 0, installment: '', withdrawal: '' },
  { month: 'Sep-26', subscription: 30100, refund: 0, installment: '', withdrawal: '' },
  { month: 'Oct-26', subscription: 30100, refund: 0, installment: '', withdrawal: '' },
  { month: 'Nov-26', subscription: 0, refund: 0, installment: '', withdrawal: '' },
  { month: 'Dec-26', subscription: 0, refund: 0, installment: '', withdrawal: '' },
  { month: 'Jan-27', subscription: 0, refund: 0, installment: '', withdrawal: '' },
];

const INITIAL_ORDER_FORM = {
  officeHeader: 'கடலூர் மாவட்ட நலப்பணிகள் இணை இயக்குநரின் செயல்முறை ஆணை',
  presidingOfficer: 'மரு. S. பிரமிளா, MBBS.,',
  procNo: '872/க1/2026',
  procDate: '20.02.2026',
  officeName: 'அரசு மருத்துவமனை, விருத்தாச்சலம்',
  districtName: 'கடலூர் மாவட்டம்',
  subscriberName: 'திருமதி. S. சாந்தி',
  designation: 'சுகாதார மேற்பார்வையாளர்',
  gazettedStatus: 'அரசிதழ் பதிவு பெறாதவர்',
  gpfAccountNo: '133437 / மருத்துவம்',
  basicPay: 'Rs. 49,000/-',
  totalService: '24 வருடங்கள்',
  dob: '19.05.1971',
  joiningDate: '20.02.2001',
  fifteenYearsDate: '20.02.2016',
  retirementDate: '31.05.2031 பிற்பகல்',
  sanctionPercent: '75',
  sanctionAmountNum: '4,00,000',
  sanctionAmountWords: 'ரூபாய் நான்கு இலட்சம் மட்டும்',
  agSlipPeriod: '24-25',
  agSlipBalance: '3,34,550',
  subsequentDeposit: '2,00,000',
  subsequentWithdrawal: 'இல்லை',
  ref1: 'அரசாணை எண். 1606/நிதி நாள் 07.01.1979 மற்றும் அரசாணை எண். 173/நிதி, நாள். 19.02.1980',
  ref2: 'அரசாணை எண். 424/கல்வி (ஜி2), நாள். 27.04.1993',
  ref3: 'ந.க.எண். 2040/ஏ3/2026, நாள். 27.01.2026 தலைமை குடிமை மருத்துவ அலுவலர், அரசு மருத்துவமனை, விருத்தாச்சலம்',
  reasonCategory: 'மருத்துவ செலவிற்காக',
  medicalPatient: 'சந்தாதாரரின் ஆதாரவில் உள்ளவர்',
  medicalRelation: 'தாயார்',
  ruleSection: '14 (1) (a) (i) & c (iii)',
  treasuryName: 'சார் கருவூலம், விருத்தாச்சலம்',
};

const formatINR = (num) => {
  const n = Number(num) || 0;
  return n.toLocaleString('en-IN');
};

const parseCleanNumber = (val) => {
  const n = Number(String(val ?? '').replace(/[^0-9.-]/g, ''));
  return Number.isFinite(n) ? n : 0;
};

const GpfPartFinalView = () => {
  const [subTab, setSubTab] = useState('PART_FINAL'); // 'PART_FINAL' | 'CALCULATOR'

  // Calculator state
  const [calcInfo, setCalcInfo] = useState({
    subscriberNameDesig: 'Dr. P. Saminathan, Chief Civil Surgeon, Medical Officer, Govt. Hospital, Virudhachalam',
    retirementAge: 60,
    dob: '25-10-1971',
    doa: '20-10-1997',
    dor: '31-10-2031',
    basicPay: 155900,
    accountNo: '124320',
    deptSuffix: 'Medl',
    loanType: '2', // '1' = Part Final, '2' = Temporary Advance
    agPeriod: '2024-2025',
    subsequentPeriod: '03/2026-10/2026',
    agBalance: 302462,
    subsequentWithdrawals: 0,
    requestedAdvance: 400000,
    pendingRecovery: 0,
    aggregatingConsol: 399600,
    recoverInstallments: 36,
    lastOrderNo: 'K.dis.No:1389/A2/2022 M.O.GH, Vridhachalam',
  });
  const [subRows, setSubRows] = useState(DEFAULT_SUBSCRIPTION_ROWS);

  // Official 4-Page Order Form State
  const [form, setForm] = useState(INITIAL_ORDER_FORM);

  const calcTotals = useMemo(() => {
    const totalSub = subRows.reduce((s, r) => s + (Number(r.subscription) || 0), 0);
    const totalRef = subRows.reduce((s, r) => s + (Number(r.refund) || 0), 0);
    const subsequentDeposit = totalSub + totalRef;
    const totalWithSlip = (Number(calcInfo.agBalance) || 0) + subsequentDeposit;
    const balanceAsOnDate = Math.max(0, totalWithSlip - (Number(calcInfo.subsequentWithdrawals) || 0));
    const eligible75 = Math.floor(balanceAsOnDate * 0.75);
    const reqAdv = Number(calcInfo.requestedAdvance) || 0;
    const isEligible = reqAdv > 0 && reqAdv <= eligible75;
    const instCount = Math.max(1, Number(calcInfo.recoverInstallments) || 36);
    const monthlyRecovery = Math.ceil(reqAdv / instCount);
    return {
      totalSub,
      totalRef,
      subsequentDeposit,
      totalWithSlip,
      balanceAsOnDate,
      eligible75,
      isEligible,
      monthlyRecovery,
    };
  }, [subRows, calcInfo]);

  const agBalNum = parseCleanNumber(form.agSlipBalance);
  const subDepNum = parseCleanNumber(form.subsequentDeposit);
  const subWdNum = /இல்லை|nil|none/i.test(form.subsequentWithdrawal) ? 0 : parseCleanNumber(form.subsequentWithdrawal);
  const totalBalanceNum = agBalNum + subDepNum;
  const netBalanceNum = Math.max(0, totalBalanceNum - subWdNum);

  const handleApplyCalculatorToOrder = () => {
    setForm((p) => ({
      ...p,
      subscriberName: calcInfo.subscriberNameDesig.split(',')[0].trim() || p.subscriberName,
      gpfAccountNo: `${calcInfo.accountNo} / ${calcInfo.deptSuffix}`,
      basicPay: `Rs. ${formatINR(calcInfo.basicPay)}/-`,
      dob: calcInfo.dob.replace(/-/g, '.'),
      joiningDate: calcInfo.doa.replace(/-/g, '.'),
      retirementDate: `${calcInfo.dor.replace(/-/g, '.')} பிற்பகல்`,
      agSlipPeriod: calcInfo.agPeriod,
      agSlipBalance: formatINR(calcInfo.agBalance),
      subsequentDeposit: formatINR(calcTotals.subsequentDeposit),
      subsequentWithdrawal: calcInfo.subsequentWithdrawals > 0 ? formatINR(calcInfo.subsequentWithdrawals) : 'இல்லை',
      sanctionAmountNum: formatINR(calcInfo.requestedAdvance),
    }));
    setSubTab('PART_FINAL');
  };

  const inputStyle = {
    width: '100%',
    padding: '0.42rem 0.6rem',
    borderRadius: '6px',
    border: '1.5px solid #cbd5e1',
    fontSize: '0.82rem',
    fontWeight: 600,
    color: '#0f172a',
    boxSizing: 'border-box',
    backgroundColor: '#ffffff',
  };

  const labelStyle = {
    fontSize: '0.75rem',
    fontWeight: 800,
    color: '#1e293b',
    marginBottom: '2px',
    display: 'block',
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', fontFamily: "'Noto Sans Tamil', 'Latha', 'Segoe UI', sans-serif" }}>
      <style>{`
        @page { size: A4 portrait; margin: 10mm; }
        @media print {
          body * { visibility: hidden !important; }
          .gpf-print-root, .gpf-print-root * { visibility: visible !important; }
          .gpf-print-root { position: absolute !important; left: 0 !important; top: 0 !important; width: 100% !important; }
          .gpf-a4-page { box-shadow: none !important; border: none !important; page-break-after: always !important; margin: 0 !important; padding: 8mm 10mm !important; }
          .gpf-a4-page:last-child { page-break-after: auto !important; }
          .no-print { display: none !important; }
        }
      `}</style>

      {/* Top Banner & Mode Switch */}
      <div
        className="no-print"
        style={{
          background: 'linear-gradient(135deg, #0f2d5c 0%, #1d4ed8 100%)',
          color: '#ffffff',
          borderRadius: '12px',
          padding: '0.85rem 1.2rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.75rem',
          boxShadow: '0 6px 18px rgba(15, 45, 92, 0.2)',
        }}
      >
        <div>
          <div style={{ fontSize: '1.08rem', fontWeight: 900 }}>
            GPF – பகுதி இறுதித் தொகை (Part Final) &amp; Eligibility Calculator
          </div>
          <div style={{ fontSize: '0.78rem', color: '#bfdbfe' }}>
            Government Hospital, Virudhachalam • Cuddalore District (No Password Required)
          </div>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => setSubTab('PART_FINAL')}
            style={{
              backgroundColor: subTab === 'PART_FINAL' ? '#facc15' : 'rgba(255,255,255,0.16)',
              color: subTab === 'PART_FINAL' ? '#0f172a' : '#ffffff',
              border: 'none',
              borderRadius: '8px',
              padding: '0.48rem 1rem',
              fontWeight: 900,
              fontSize: '0.84rem',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <FileText size={16} /> 4-Page Part Final Order (Auto Fill)
          </button>
          <button
            type="button"
            onClick={() => setSubTab('CALCULATOR')}
            style={{
              backgroundColor: subTab === 'CALCULATOR' ? '#facc15' : 'rgba(255,255,255,0.16)',
              color: subTab === 'CALCULATOR' ? '#0f172a' : '#ffffff',
              border: 'none',
              borderRadius: '8px',
              padding: '0.48rem 1rem',
              fontWeight: 900,
              fontSize: '0.84rem',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <Calculator size={16} /> GPF Subscription &amp; Eligibility Sheet
          </button>
        </div>
      </div>

      {/* TAB A: GPF SUBSCRIPTION & ELIGIBILITY CALCULATOR */}
      {subTab === 'CALCULATOR' && (
        <div className="no-print" style={{ display: 'grid', gridTemplateColumns: '1.15fr 0.85fr', gap: '1rem', alignItems: 'start' }}>
          {/* Left: Subscriber Info & 16-Month Subscription Table */}
          <div style={{ backgroundColor: '#ffffff', borderRadius: '12px', border: '1.5px solid #93c5fd', padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
            <div style={{ fontWeight: 900, fontSize: '0.95rem', color: '#1e3a8a', borderBottom: '1px solid #e2e8f0', paddingBottom: '0.4rem' }}>
              1. Subscriber Details &amp; Monthly Subscription Sheet
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: '0.6rem' }}>
              <div>
                <label style={labelStyle}>Name &amp; Designation of Subscriber</label>
                <input type="text" value={calcInfo.subscriberNameDesig} onChange={(e) => setCalcInfo((p) => ({ ...p, subscriberNameDesig: e.target.value }))} style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>Account No.</label>
                <input type="text" value={calcInfo.accountNo} onChange={(e) => setCalcInfo((p) => ({ ...p, accountNo: e.target.value }))} style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>Dept Suffix</label>
                <input type="text" value={calcInfo.deptSuffix} onChange={(e) => setCalcInfo((p) => ({ ...p, deptSuffix: e.target.value }))} style={inputStyle} />
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.6rem' }}>
              <div>
                <label style={labelStyle}>Date of Birth</label>
                <input type="text" value={calcInfo.dob} onChange={(e) => setCalcInfo((p) => ({ ...p, dob: e.target.value }))} style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>Date of Appointment</label>
                <input type="text" value={calcInfo.doa} onChange={(e) => setCalcInfo((p) => ({ ...p, doa: e.target.value }))} style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>Date of Retirement</label>
                <input type="text" value={calcInfo.dor} onChange={(e) => setCalcInfo((p) => ({ ...p, dor: e.target.value }))} style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>Basic Pay (Rs.)</label>
                <input type="number" value={calcInfo.basicPay} onChange={(e) => setCalcInfo((p) => ({ ...p, basicPay: Number(e.target.value) || 0 }))} style={inputStyle} />
              </div>
            </div>

            <div style={{ overflowX: 'auto', border: '1px solid #cbd5e1', borderRadius: '8px' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
                <thead>
                  <tr style={{ backgroundColor: '#1e3a8a', color: '#ffffff' }}>
                    <th style={{ padding: '6px' }}>Sl.No</th>
                    <th style={{ padding: '6px' }}>Month</th>
                    <th style={{ padding: '6px' }}>Subscriptions</th>
                    <th style={{ padding: '6px' }}>Refund</th>
                    <th style={{ padding: '6px' }}>Total</th>
                    <th style={{ padding: '6px' }}>Del</th>
                  </tr>
                </thead>
                <tbody>
                  {subRows.map((r, idx) => {
                    const rowTotal = (Number(r.subscription) || 0) + (Number(r.refund) || 0);
                    return (
                      <tr key={idx} style={{ borderBottom: '1px solid #e2e8f0', backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                        <td style={{ padding: '4px 6px', textAlign: 'center', fontWeight: 700 }}>{idx + 1}</td>
                        <td style={{ padding: '4px 6px' }}>
                          <input
                            type="text"
                            value={r.month}
                            onChange={(e) => setSubRows((prev) => prev.map((x, i) => (i === idx ? { ...x, month: e.target.value } : x)))}
                            style={{ ...inputStyle, padding: '2px 5px', fontSize: '0.76rem' }}
                          />
                        </td>
                        <td style={{ padding: '4px 6px' }}>
                          <input
                            type="number"
                            value={r.subscription}
                            onChange={(e) => setSubRows((prev) => prev.map((x, i) => (i === idx ? { ...x, subscription: Number(e.target.value) || 0 } : x)))}
                            style={{ ...inputStyle, padding: '2px 5px', fontSize: '0.76rem', textAlign: 'right' }}
                          />
                        </td>
                        <td style={{ padding: '4px 6px' }}>
                          <input
                            type="number"
                            value={r.refund}
                            onChange={(e) => setSubRows((prev) => prev.map((x, i) => (i === idx ? { ...x, refund: Number(e.target.value) || 0 } : x)))}
                            style={{ ...inputStyle, padding: '2px 5px', fontSize: '0.76rem', textAlign: 'right' }}
                          />
                        </td>
                        <td style={{ padding: '4px 6px', textAlign: 'right', fontWeight: 800, color: '#dc2626' }}>
                          {formatINR(rowTotal)}
                        </td>
                        <td style={{ padding: '4px 6px', textAlign: 'center' }}>
                          <button type="button" onClick={() => setSubRows((prev) => prev.filter((_, i) => i !== idx))} style={{ background: 'none', border: 'none', color: '#dc2626', cursor: 'pointer' }}>
                            <Trash2 size={14} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr style={{ backgroundColor: '#eff6ff', fontWeight: 900 }}>
                    <td colSpan={2} style={{ padding: '6px' }}>
                      <button
                        type="button"
                        onClick={() => setSubRows((p) => [...p, { month: 'Next', subscription: 0, refund: 0, installment: '', withdrawal: '' }])}
                        style={{ backgroundColor: '#1d4ed8', color: '#ffffff', border: 'none', borderRadius: '5px', padding: '2px 8px', fontSize: '0.74rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                      >
                        <Plus size={12} /> Add Month
                      </button>
                    </td>
                    <td style={{ padding: '6px', textAlign: 'right' }}>{formatINR(calcTotals.totalSub)}</td>
                    <td style={{ padding: '6px', textAlign: 'right' }}>{formatINR(calcTotals.totalRef)}</td>
                    <td style={{ padding: '6px', textAlign: 'right', color: '#15803d' }}>{formatINR(calcTotals.subsequentDeposit)}</td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* Right: Eligibility Calculation Sheet */}
          <div style={{ backgroundColor: '#ffffff', borderRadius: '12px', border: '1.5px solid #93c5fd', padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div style={{ textAlign: 'center', padding: '0.45rem', borderRadius: '8px', backgroundColor: calcTotals.isEligible ? '#dcfce7' : '#fee2e2', color: calcTotals.isEligible ? '#15803d' : '#dc2626', fontWeight: 900, fontSize: '1.05rem', border: `2px solid ${calcTotals.isEligible ? '#22c55e' : '#ef4444'}` }}>
              {calcTotals.isEligible ? '✓ ELIGIBLE (AMOUNT POSSIBLE)' : '✕ NOT ELIGIBLE (EXCEEDS 75% LIMIT)'}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
              <div>
                <label style={labelStyle}>A/C Slip Period</label>
                <input type="text" value={calcInfo.agPeriod} onChange={(e) => setCalcInfo((p) => ({ ...p, agPeriod: e.target.value }))} style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>A/C Slip Balance (A.G.)</label>
                <input type="number" value={calcInfo.agBalance} onChange={(e) => setCalcInfo((p) => ({ ...p, agBalance: Number(e.target.value) || 0 }))} style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>Subsequent Deposit (Auto)</label>
                <input disabled value={formatINR(calcTotals.subsequentDeposit)} style={{ ...inputStyle, backgroundColor: '#f1f5f9' }} />
              </div>
              <div>
                <label style={labelStyle}>Subsequent Withdrawals</label>
                <input type="number" value={calcInfo.subsequentWithdrawals} onChange={(e) => setCalcInfo((p) => ({ ...p, subsequentWithdrawals: Number(e.target.value) || 0 }))} style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>Balance as on Date</label>
                <input disabled value={formatINR(calcTotals.balanceAsOnDate)} style={{ ...inputStyle, backgroundColor: '#eff6ff', fontWeight: 900 }} />
              </div>
              <div>
                <label style={labelStyle}>Max 75% Eligible</label>
                <input disabled value={formatINR(calcTotals.eligible75)} style={{ ...inputStyle, backgroundColor: '#fef9c3', fontWeight: 900 }} />
              </div>
              <div>
                <label style={labelStyle}>Sanction / Requested Amount</label>
                <input type="number" value={calcInfo.requestedAdvance} onChange={(e) => setCalcInfo((p) => ({ ...p, requestedAdvance: Number(e.target.value) || 0 }))} style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>Recovery Installments</label>
                <input type="number" value={calcInfo.recoverInstallments} onChange={(e) => setCalcInfo((p) => ({ ...p, recoverInstallments: Number(e.target.value) || 36 }))} style={inputStyle} />
              </div>
            </div>

            <div style={{ backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '0.6rem 0.8rem', fontSize: '0.82rem', fontWeight: 700, display: 'flex', justifyContent: 'space-between' }}>
              <span>Monthly Recovery (if Temp Advance):</span>
              <span style={{ color: '#1d4ed8', fontWeight: 900 }}>Rs. {formatINR(calcTotals.monthlyRecovery)} / month</span>
            </div>

            <button
              type="button"
              onClick={handleApplyCalculatorToOrder}
              style={{
                backgroundColor: '#15803d',
                color: '#ffffff',
                border: 'none',
                borderRadius: '8px',
                padding: '0.65rem 1rem',
                fontWeight: 900,
                fontSize: '0.9rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
              }}
            >
              <span>Apply to 4-Page GPF Part Final Form</span>
              <ArrowRight size={17} />
            </button>
          </div>
        </div>
      )}

      {/* TAB B: 1. DATA ENTRY FORM (LEFT) + 3. AUTO-FILLED 4-PAGE OFFICIAL ORDER (RIGHT) */}
      {subTab === 'PART_FINAL' && (
        <div style={{ display: 'grid', gridTemplateColumns: '420px 1fr', gap: '1rem', alignItems: 'start' }}>
          {/* LEFT: DATA ENTRY FORM */}
          <div className="no-print" style={{ backgroundColor: '#ffffff', borderRadius: '12px', border: '1.5px solid #93c5fd', padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.7rem', boxShadow: '0 4px 14px rgba(15,23,42,0.08)' }}>
            <div style={{ fontWeight: 900, fontSize: '0.96rem', color: '#0f2d5c', borderBottom: '2px solid #bfdbfe', paddingBottom: '0.4rem' }}>
              1. இன்புட் ஃபார்ம் (GPF – Part Final Data Entry)
            </div>

            <div style={{ fontSize: '0.78rem', fontWeight: 900, color: '#1d4ed8', backgroundColor: '#eff6ff', padding: '4px 8px', borderRadius: '5px' }}>
              A. அலுவலக / ஆணை விபரம்
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
              <div>
                <label style={labelStyle}>மூ.மு. எண்</label>
                <input type="text" value={form.procNo} onChange={(e) => setForm((p) => ({ ...p, procNo: e.target.value }))} style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>நாள்</label>
                <input type="text" value={form.procDate} onChange={(e) => setForm((p) => ({ ...p, procDate: e.target.value }))} style={inputStyle} />
              </div>
            </div>
            <div>
              <label style={labelStyle}>முன்னிலை (அலுவலர்)</label>
              <input type="text" value={form.presidingOfficer} onChange={(e) => setForm((p) => ({ ...p, presidingOfficer: e.target.value }))} style={inputStyle} />
            </div>

            <div style={{ fontSize: '0.78rem', fontWeight: 900, color: '#1d4ed8', backgroundColor: '#eff6ff', padding: '4px 8px', borderRadius: '5px' }}>
              B. பணியாளர் விபரம்
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
              <div>
                <label style={labelStyle}>சந்தாதாரரின் பெயர்</label>
                <input type="text" value={form.subscriberName} onChange={(e) => setForm((p) => ({ ...p, subscriberName: e.target.value }))} style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>பதவி</label>
                <input type="text" value={form.designation} onChange={(e) => setForm((p) => ({ ...p, designation: e.target.value }))} style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>அரசிதழ் பதிவு நிலை</label>
                <input type="text" value={form.gazettedStatus} onChange={(e) => setForm((p) => ({ ...p, gazettedStatus: e.target.value }))} style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>அலுவலகம்</label>
                <input type="text" value={form.officeName} onChange={(e) => setForm((p) => ({ ...p, officeName: e.target.value }))} style={inputStyle} />
              </div>
            </div>

            <div style={{ fontSize: '0.78rem', fontWeight: 900, color: '#1d4ed8', backgroundColor: '#eff6ff', padding: '4px 8px', borderRadius: '5px' }}>
              C. GPF &amp; சேவை விபரம்
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
              <div>
                <label style={labelStyle}>GPF கணக்கு எண்</label>
                <input type="text" value={form.gpfAccountNo} onChange={(e) => setForm((p) => ({ ...p, gpfAccountNo: e.target.value }))} style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>அடிப்படைச் சம்பளம்</label>
                <input type="text" value={form.basicPay} onChange={(e) => setForm((p) => ({ ...p, basicPay: e.target.value }))} style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>மொத்த பணிக்காலம்</label>
                <input type="text" value={form.totalService} onChange={(e) => setForm((p) => ({ ...p, totalService: e.target.value }))} style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>பிறந்த தேதி</label>
                <input type="text" value={form.dob} onChange={(e) => setForm((p) => ({ ...p, dob: e.target.value }))} style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>பணியில் இணைந்த தேதி</label>
                <input type="text" value={form.joiningDate} onChange={(e) => setForm((p) => ({ ...p, joiningDate: e.target.value }))} style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>15 ஆண்டுகள் முடித்த நாள்</label>
                <input type="text" value={form.fifteenYearsDate} onChange={(e) => setForm((p) => ({ ...p, fifteenYearsDate: e.target.value }))} style={inputStyle} />
              </div>
            </div>
            <div>
              <label style={labelStyle}>பணியிலிருந்து ஓய்வு பெறும் நாள்</label>
              <input type="text" value={form.retirementDate} onChange={(e) => setForm((p) => ({ ...p, retirementDate: e.target.value }))} style={inputStyle} />
            </div>

            <div style={{ fontSize: '0.78rem', fontWeight: 900, color: '#1d4ed8', backgroundColor: '#eff6ff', padding: '4px 8px', borderRadius: '5px' }}>
              D. தொகை &amp; காரணம் விபரம்
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
              <div>
                <label style={labelStyle}>ஒப்பளிப்பு தொகை (Rs.)</label>
                <input type="text" value={form.sanctionAmountNum} onChange={(e) => setForm((p) => ({ ...p, sanctionAmountNum: e.target.value }))} style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>சதவீதம் (%)</label>
                <input type="text" value={form.sanctionPercent} onChange={(e) => setForm((p) => ({ ...p, sanctionPercent: e.target.value }))} style={inputStyle} />
              </div>
            </div>
            <div>
              <label style={labelStyle}>தொகை எழுத்தால்</label>
              <input type="text" value={form.sanctionAmountWords} onChange={(e) => setForm((p) => ({ ...p, sanctionAmountWords: e.target.value }))} style={inputStyle} />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
              <div>
                <label style={labelStyle}>கணக்குச் சீட்டு இருப்பு ({form.agSlipPeriod})</label>
                <input type="text" value={form.agSlipBalance} onChange={(e) => setForm((p) => ({ ...p, agSlipBalance: e.target.value }))} style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>அதன் பின் செலுத்திய சந்தா</label>
                <input type="text" value={form.subsequentDeposit} onChange={(e) => setForm((p) => ({ ...p, subsequentDeposit: e.target.value }))} style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>காரணம்</label>
                <input type="text" value={form.reasonCategory} onChange={(e) => setForm((p) => ({ ...p, reasonCategory: e.target.value }))} style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>உறவு (மருத்துவம்)</label>
                <input type="text" value={form.medicalRelation} onChange={(e) => setForm((p) => ({ ...p, medicalRelation: e.target.value }))} style={inputStyle} />
              </div>
            </div>

            <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.3rem' }}>
              <button
                type="button"
                onClick={() => setForm(INITIAL_ORDER_FORM)}
                style={{ flex: 1, backgroundColor: '#f1f5f9', color: '#334155', border: '1.5px solid #cbd5e1', borderRadius: '8px', padding: '0.55rem', fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '5px' }}
              >
                <RotateCcw size={15} /> சுத்தம் செய்
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                style={{ flex: 1.5, backgroundColor: '#15803d', color: '#ffffff', border: 'none', borderRadius: '8px', padding: '0.55rem', fontWeight: 900, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
              >
                <Printer size={16} /> Print / Save 4-Page PDF
              </button>
            </div>
          </div>

          {/* RIGHT: 4-PAGE LIVE AUTO-FILLED TAMIL ORDER PREVIEW */}
          <div className="gpf-print-root" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {/* PAGE 1 */}
            <div className="gpf-a4-page" style={{ backgroundColor: '#ffffff', border: '1.5px solid #94a3b8', borderRadius: '8px', padding: '24px 28px', color: '#000000', fontSize: '0.84rem', lineHeight: 1.55, boxShadow: '0 4px 14px rgba(15,23,42,0.08)' }}>
              <div style={{ textAlign: 'center', fontWeight: 900, fontSize: '0.96rem', textDecoration: 'underline' }}>
                {form.officeHeader}
              </div>
              <div style={{ textAlign: 'center', fontWeight: 800, marginTop: '4px', textDecoration: 'underline' }}>
                முன்னிலை : {form.presidingOfficer}
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '10px', fontWeight: 800 }}>
                <span>மூ.மு. எண். {form.procNo}</span>
                <span>நாள். {form.procDate}</span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '85px 1fr', gap: '4px', marginTop: '10px' }}>
                <div style={{ fontWeight: 800 }}>பொருள்:</div>
                <div>
                  பொது சேமநலநிதி – பகுதி இறுதித் தொகை – {form.subscriberName}, {form.designation}, {form.officeName}, {form.districtName} – பகுதி இறுதித் தொகை {form.sanctionPercent}% ரூ. {form.sanctionAmountNum}/- வழங்க ஒப்பளிப்பு ஆணை – வழங்குதல் – தொடர்பாக
                </div>
                <div style={{ fontWeight: 800, marginTop: '4px' }}>பார்வை :</div>
                <div style={{ marginTop: '4px' }}>
                  <div>1. {form.ref1}</div>
                  <div>2. {form.ref2}</div>
                  <div>3. {form.ref3}</div>
                </div>
              </div>

              <div style={{ textAlign: 'center', margin: '8px 0', letterSpacing: '3px' }}>**********</div>
              <div style={{ fontWeight: 900, textDecoration: 'underline', marginBottom: '4px' }}>ஆணை :</div>
              <p style={{ textIndent: '28px', margin: '0 0 10px 0', textAlign: 'justify' }}>
                அரசாணை எண். 1606/நிதி நாள் 07.01.1979 மற்றும் அரசாணை எண். 249, நாள். 27.04.1980-ன் படியும் தமிழ்நாடு சேம நல நிதி விதிகளின் படியும் {form.districtName}, {form.officeName}த்தில் {form.designation}ராக பணிபுரியும் {form.subscriberName} என்பவருக்கு கீழே குறிப்பிட்டுள்ள விவரங்களின்படி அவருடைய பொது சேம நல நிதியிலிருந்து ரூ. {form.sanctionAmountNum}/- ({form.sanctionAmountWords}) பகுதி இறுதித் தொகை பெற ஒப்பளிப்பு வழங்கப்படுகிறது.
              </p>

              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                <tbody>
                  {[
                    ['1.', 'சந்தாதாரரின் பெயர்', form.subscriberName],
                    ['2.', 'பதவி (அரசிதழ் பதிவு பெற்றவரா / பெறாதவரா)', `${form.designation}\n${form.gazettedStatus}`],
                    ['3.', 'பொது சேம நல நிதி கணக்கு எண் (துறை அடைமொழியுடன்)', form.gpfAccountNo],
                    ['4.', 'பகுதி இறுதித் தொகை திரும்பப் பெற ஒப்பளிப்பு வழங்கும் நாளில் சந்தாதாரரின் அடிப்படைச் சம்பளம்', form.basicPay],
                    ['5.', '1) மொத்த பணிக்காலம் (பணி முறிவு உட்பட)\n2) பிறந்த தேதி\n3) பணியில் இணைந்த தேதி\n4) 15 ஆண்டுகள் பணி முடித்த நாள்\n5) பணியிலிருந்து ஓய்வு பெறும் நாள்', `${form.totalService}\n${form.dob}\n${form.joiningDate}\n${form.fifteenYearsDate}\n${form.retirementDate}`],
                    ['6.', `ஒப்பளிக்கப்படும் பகுதி இறுதித் தொகை ${form.sanctionPercent}% எண்ணாலும், எழுத்தாலும்`, `ரூ. ${form.sanctionAmountNum}/-\n(${form.sanctionAmountWords})`],
                  ].map(([no, lbl, val]) => (
                    <tr key={no} style={{ verticalAlign: 'top' }}>
                      <td style={{ width: '28px', padding: '4px 2px', fontWeight: 700 }}>{no}</td>
                      <td style={{ width: '52%', padding: '4px 6px', whiteSpace: 'pre-line' }}>{lbl}</td>
                      <td style={{ width: '16px', padding: '4px 2px' }}>:</td>
                      <td style={{ padding: '4px 6px', fontWeight: 700, whiteSpace: 'pre-line' }}>{val}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div style={{ textAlign: 'right', fontSize: '0.76rem', marginTop: '8px' }}>..2..</div>
            </div>

            {/* PAGE 2 */}
            <div className="gpf-a4-page" style={{ backgroundColor: '#ffffff', border: '1.5px solid #94a3b8', borderRadius: '8px', padding: '24px 28px', color: '#000000', fontSize: '0.82rem', lineHeight: 1.5, boxShadow: '0 4px 14px rgba(15,23,42,0.08)' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <tbody>
                  {[
                    ['7.', 'இந்நாளில் சந்தாதாரரின் கணக்கிலுள்ள இருப்பு தொகை', `Rs. ${formatINR(netBalanceNum)}/-`],
                    ['', `1) மாநில கணக்காயரால் கடைசியாக வழங்கப்பட்ட கணக்குச் சீட்டின்படி இருப்புத் தொகை (${form.agSlipPeriod})`, `Rs. ${form.agSlipBalance}/-`],
                    ['', '2) கூட்டுக : அதன் பின் செலுத்திய சந்தா தொகை', `Rs. ${form.subsequentDeposit}/-`],
                    ['', '3) கூடுதல் தொகை', `Rs. ${formatINR(totalBalanceNum)}/-`],
                    ['', '4) கழிக்கவும் அதன் பின் எடுத்திருப்பின் அத்தொகை', form.subsequentWithdrawal],
                    ['', '5) நாளது தேதியில் இருப்புத் தொகை', `Rs. ${formatINR(netBalanceNum)}/-`],
                    ['', '6) பொது சேம நல நிதியிலிருந்து பகுதி இறுதித் தொகை பெறுவதற்கான காரணம்', form.reasonCategory],
                    ['8.', 'அ. திருமணம் (1–4) / ஆ. மேல்நிலைக் கல்வி (1–6)', '—'],
                    ['9.', 'இ. மருத்துவ செலவு', ''],
                    ['', '1) யாருடைய உடல் நலக்குறைவால் பணம் பெறப்படுகிறது. சந்தாதாரருக்கா அல்லது அவருடைய ஆதாரவில் உள்ளவருக்கா ?', form.medicalPatient],
                    ['', '2) அந்த நபருக்கும் சந்தாதாரருக்கும் உள்ள உறவு அவர் உண்மையில் சந்தாதாரரின் முழு ஆதாரவில் உள்ளவரா ?', form.medicalRelation],
                  ].map(([no, lbl, val], idx) => (
                    <tr key={idx} style={{ verticalAlign: 'top' }}>
                      <td style={{ width: '28px', padding: '4px 2px', fontWeight: 700 }}>{no}</td>
                      <td style={{ width: '58%', padding: '4px 6px' }}>{lbl}</td>
                      <td style={{ width: '16px', padding: '4px 2px' }}>{val ? ':' : ''}</td>
                      <td style={{ padding: '4px 6px', fontWeight: 700 }}>{val}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div style={{ textAlign: 'right', fontSize: '0.76rem', marginTop: '12px' }}>..3..</div>
            </div>

            {/* PAGE 3 */}
            <div className="gpf-a4-page" style={{ backgroundColor: '#ffffff', border: '1.5px solid #94a3b8', borderRadius: '8px', padding: '24px 28px', color: '#000000', fontSize: '0.81rem', lineHeight: 1.48, boxShadow: '0 4px 14px rgba(15,23,42,0.08)' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <tbody>
                  {[
                    ['10.', 'ஈ. வீடு கட்டுதல்', ''],
                    ['', '1) ஏற்கனவே வாங்கப்பட்ட வீட்டு மனையில் தற்போது வீடு கட்டுவதற்காக சேமநல நிதி இருந்து பணம் வேண்டியிருந்தால், முன்பு வீட்டு மனை வாங்குவதற்காக சேம நல நிதியிலிருந்து வழங்கப்பட்ட தொகை', '—'],
                    ['', '2) ஏற்கனவே வாங்கிய கடனைத் திரும்பச் செலுத்துவதற்காக பகுதி இறுதித் தொகை வேண்டியிருந்தால், அத்தொகை வீடு கட்டுவதற்காக வழங்கப்பட்டதா?', '—'],
                    ['', '3) மாநில மற்றும் மத்திய அரசின் மூலம் வீடு கட்டும் திட்டத்தின் கீழ் கடன் வழங்கப்பட்டிருந்தால் விபரம்', '—'],
                    ['', '4) அரசு மூலம் ஏதாவது பண உதவி வழங்கப்பட்டிருந்தால் அதன் விவரம்', '—'],
                    ['', '5–11) வீடு கட்டும் சங்கம் / தவணை / முந்தைய பகுதி இறுதித் தொகை / அனுமதி விபரம்', '—'],
                    ['11.', 'உ. மோட்டார் வாகன முன்பணம் (1) 28 ஆண்டு பணி முடித்த நாள் / 2) கார் / நிலுவை விபரம்)', '—'],
                    ['12.', 'சந்தாதாரருக்கு எந்த நிதி முறைகளின்படி பகுதி இறுதித் தொகை வழங்கப்படுகிறது.', form.ruleSection],
                  ].map(([no, lbl, val], idx) => (
                    <tr key={idx} style={{ verticalAlign: 'top' }}>
                      <td style={{ width: '28px', padding: '4px 2px', fontWeight: 700 }}>{no}</td>
                      <td style={{ width: '62%', padding: '4px 6px' }}>{lbl}</td>
                      <td style={{ width: '16px', padding: '4px 2px' }}>{val ? ':' : ''}</td>
                      <td style={{ padding: '4px 6px', fontWeight: 700 }}>{val}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div style={{ textAlign: 'right', fontSize: '0.76rem', marginTop: '12px' }}>..4..</div>
            </div>

            {/* PAGE 4 */}
            <div className="gpf-a4-page" style={{ backgroundColor: '#ffffff', border: '1.5px solid #94a3b8', borderRadius: '8px', padding: '24px 28px', color: '#000000', fontSize: '0.82rem', lineHeight: 1.5, boxShadow: '0 4px 14px rgba(15,23,42,0.08)' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: '10px' }}>
                <tbody>
                  <tr style={{ verticalAlign: 'top' }}>
                    <td style={{ width: '28px', padding: '4px 2px', fontWeight: 700 }}>13.</td>
                    <td style={{ width: '58%', padding: '4px 6px' }}>உரிய அலுவலரால் ஒப்பளிப்பு வழங்கப்படுகிறதா ?</td>
                    <td style={{ width: '16px', padding: '4px 2px' }}>:</td>
                    <td style={{ padding: '4px 6px', fontWeight: 700 }}>ஆம்</td>
                  </tr>
                  <tr style={{ verticalAlign: 'top' }}>
                    <td style={{ padding: '4px 2px', fontWeight: 700 }}>14.</td>
                    <td style={{ padding: '4px 6px' }}>மாநிலக் கணக்காயரால் பணம் பெற்றுத் தர அதிகாரம் வழங்கப்பட வேண்டிய அலுவலர்</td>
                    <td style={{ padding: '4px 2px' }}>:</td>
                    <td style={{ padding: '4px 6px', fontWeight: 700 }}>முதன்மை குடிமை மருத்துவ அலுவலர், {form.officeName}</td>
                  </tr>
                  <tr style={{ verticalAlign: 'top' }}>
                    <td style={{ padding: '4px 2px', fontWeight: 700 }}>15.</td>
                    <td style={{ padding: '4px 6px' }}>பணம் பெறப்பட வேண்டிய கருவூலம்</td>
                    <td style={{ padding: '4px 2px' }}>:</td>
                    <td style={{ padding: '4px 6px', fontWeight: 700 }}>{form.treasuryName}</td>
                  </tr>
                </tbody>
              </table>

              <p style={{ textIndent: '24px', margin: '8px 0' }}>
                இவ்வாணை 9வது பத்தியில் குறிப்பிட்டிருக்கும் விதிகளில் கூறப்பட்டிருப்பின் நிபந்தனைக்கு அனைத்திற்கும் நிறைவு செய்ய சான்று அளிக்கப்படுகிறது.
              </p>

              <div style={{ fontWeight: 900, textDecoration: 'underline', marginBottom: '4px' }}>சான்றுகள் :</div>
              <ol style={{ margin: '0 0 14px 18px', padding: 0, display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <li>{form.subscriberName}, {form.designation}, {form.officeName}, {form.districtName} என்பவருக்கு கடந்த ஆறு மாதங்களில் தற்காலிக முன்பணம் வழங்கப்படவில்லை.</li>
                <li>கடந்த ஓராண்டில் பகுதி இறுதித் தொகை பெறவோ அல்லது தற்காலிக முன்பணத்தை பகுதி இறுதிப் பணமாக மாற்றவில்லை என சான்றளிக்கப்படுகிறது.</li>
                <li>சந்தாதாரர் பகுதி இறுதித் தொகை வழங்கப்பட்ட ஒருமாத காலத்திற்குள் எந்த காரணத்திற்காக பகுதி இறுதித் தொகை வழங்கப்பட்டதோ அந்த காரணத்திற்காகத்தான் பணம் உபயோகப்படுத்தப்பட்டது என்ற சான்றினை (இரு நகல்கள்) சமர்ப்பிக்க வேண்டும். இச்சான்றினை சமர்ப்பிக்கத் தவறினால் பகுதி இறுதிப் பணமாக வழங்கப்பட்ட தொகை முழுவதும் வட்டியுடன் சேர்த்து அன்னாரிடமிருந்து வசூலிக்கப்படும் என்பதையும் அறிவிக்கலாகிறது.</li>
                <li>{form.agSlipPeriod} ஆம் ஆண்டு கணக்கு சீட்டு இத்துடன் திருப்பி அனுப்பப்படுகிறது.</li>
              </ol>

              <div style={{ textAlign: 'right', fontWeight: 900, marginTop: '14px', marginBottom: '12px' }}>
                நலப்பணிகள் இணை இயக்குநர்,<br />{form.districtName}
              </div>

              <div style={{ fontSize: '0.8rem' }}>
                <div style={{ fontWeight: 800 }}>பெறுநர்,</div>
                <div style={{ marginLeft: '12px', marginBottom: '8px' }}>
                  {form.subscriberName}, {form.designation}, {form.officeName}, {form.districtName} (முதன்மை குடிமை மருத்துவ அலுவலர் மூலமாக)<br />
                  {form.agSlipPeriod} ஆம் ஆண்டு கணக்கு சீட்டு முந்தைய ஒப்பளிப்பு ஆணையுடன்
                </div>
                <div>நகல் – முதன்மை குடிமை மருத்துவ அலுவலர், {form.officeName}</div>
                <div>நகல் – பட்டியலுக்கு</div>
                <div>நகல் – சார் கருவூல அலுவலர், {form.treasuryName}</div>
                <div>நகல் – மாநில கணக்காயர், சென்னை – 18</div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default GpfPartFinalView;

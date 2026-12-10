import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { 
  Search, Bed, CheckCircle2, AlertTriangle, LogOut, ShieldAlert,
  Calendar, Clock, ShieldCheck, ChevronDown, ChevronUp, ArrowRightLeft,
  Save, X, RefreshCw, History, ArrowLeft, MoreVertical, Menu, Monitor, Smartphone
} from 'lucide-react';
import tnLogo from '../../asserts/tn_logo.jpg';
import { STANDARD_WARD_LIST, STANDARD_WARD_DEFINITIONS } from './DischargeLoginPage';
import DischargeDateOtpControl, {
  clearDischargeDateOtpSession,
  getActiveDischargeDateOtpSession,
  isFutureDischargeDate,
  isNotTodayDischargeDate,
  getTodayIsoDate,
  formatIsoToDmyDash,
  formatDmyToIso
} from '../components/discharge/DischargeDateOtpControl';
import {
  mapToCanonicalWard,
  getTemporaryActiveTransfersMap,
  getTemporaryActiveTransfersList,
  isPatientTransferredToTempActive,
  recordTemporaryActiveTransfer,
  removeTemporaryActiveTransfer,
  recordRegularWardTransfer,
  getPromotedActiveIdsSet,
  getWardTransferOverridesMap,
  appendLocalWardTransferHistory,
  getLocalWardTransferHistory,
  isTrueActivePatient,
  isPatientActive,
  isPatientInActiveList,
  deduplicateActiveAndTemporaryPatients,
  getDisplayWardByRecordSource
} from '../utils/activePatientsHelper';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'https://api.ghvdm.org';

const DISCHARGE_TIME_OPTIONS = [
  '12:00 AM', '12:30 AM', '01:00 AM', '01:30 AM', '02:00 AM', '02:30 AM',
  '03:00 AM', '03:30 AM', '04:00 AM', '04:30 AM', '05:00 AM', '05:30 AM',
  '06:00 AM', '06:30 AM', '07:00 AM', '07:30 AM', '08:00 AM', '08:30 AM',
  '09:00 AM', '09:30 AM', '10:00 AM', '10:30 AM', '11:00 AM', '11:30 AM',
  '12:00 PM', '12:30 PM', '01:00 PM', '01:30 PM', '02:00 PM', '02:30 PM',
  '03:00 PM', '03:30 PM', '04:00 PM', '04:30 PM', '05:00 PM', '05:30 PM',
  '06:00 PM', '06:30 PM', '07:00 PM', '07:30 PM', '08:00 PM', '08:30 PM',
  '09:00 PM', '09:30 PM', '10:00 PM', '10:30 PM', '11:00 PM', '11:30 PM'
];

const DISCHARGE_TYPES = [
  'Normal Discharge',
  'Abscond',
  'Death',
  'Refer Higher Institution'
];

// Strict Enter-Key 12-Hour Discharge Time Parser & Validator:
// Does NOT reformat while typing; called ONLY on ENTER key (or Save).
// Valid examples: "1230P" -> "12:30 PM", "1230A" -> "12:30 AM", "12 30 P" -> "12:30 PM", "09 15 A" -> "09:15 AM", "12:03 PM" -> "12:03 PM"
function parseStrictEnterTime(raw) {
  const s = String(raw || '').trim();
  if (!s) {
    return { valid: false, error: 'Discharge Time is required. Enter e.g. 1230P or 1230A and press Enter.' };
  }
  const apMatch = s.match(/([aApP])[mM]?$/);
  if (!apMatch) {
    return { valid: false, error: 'Invalid time! Add A (AM) or P (PM) — e.g. 1230P, 1230A, 09 15 A — then press Enter.' };
  }
  const ampm = apMatch[1].toUpperCase() === 'A' ? 'AM' : 'PM';
  const beforeAp = s.slice(0, apMatch.index).trim();
  if (!beforeAp || /[^0-9:\s]/.test(beforeAp)) {
    return { valid: false, error: 'Invalid time! Enter digits + A/P (e.g. 1230P or 12 30 A) and press Enter.' };
  }

  let hNum = NaN;
  let mNum = NaN;
  const parts = beforeAp.split(/[\s:]+/).filter(Boolean);
  if (parts.length === 2) {
    if (parts[0].length > 2 || parts[1].length > 2) {
      return { valid: false, error: 'Invalid time! Hour must be 01–12 and Minute 00–59 (e.g. 12 30 P).' };
    }
    hNum = parseInt(parts[0], 10);
    mNum = parseInt(parts[1], 10);
  } else if (parts.length === 1) {
    const digits = parts[0];
    if (digits.length === 4) {
      hNum = parseInt(digits.slice(0, 2), 10);
      mNum = parseInt(digits.slice(2, 4), 10);
    } else if (digits.length === 3) {
      hNum = parseInt(digits.slice(0, 1), 10);
      mNum = parseInt(digits.slice(1, 3), 10);
    } else {
      return { valid: false, error: 'Invalid time! Enter 4 digits + A/P (e.g. 1230P, 0915A) and press Enter.' };
    }
  } else {
    return { valid: false, error: 'Invalid time format! Example: 1230P, 1230A, 12 30 P.' };
  }

  if (isNaN(hNum) || isNaN(mNum) || hNum < 1 || hNum > 12 || mNum < 0 || mNum > 59) {
    return { valid: false, error: 'Invalid time! Hour must be 1–12 and Minute 00–59 (12-hour format only).' };
  }

  const hh = String(hNum).padStart(2, '0');
  const mm = String(mNum).padStart(2, '0');
  return { valid: true, formatted: `${hh}:${mm} ${ampm}`, error: '' };
}

// Instant Auto-Open ReadOnly Calendar Picker (Guaranteed 0ms Open on Desktop Click & Mobile Touch — No Manual Typing)
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAY_SHORT = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

function InstantCalendarField({ valueDmy, onChangeDmy }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  const parseDmy = (dmy) => {
    const m = String(dmy || '').match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
    if (m) return { d: parseInt(m[1], 10), m: parseInt(m[2], 10) - 1, y: parseInt(m[3], 10) };
    const now = new Date();
    return { d: now.getDate(), m: now.getMonth(), y: now.getFullYear() };
  };

  const selected = parseDmy(valueDmy);
  const [viewMonth, setViewMonth] = useState(selected.m);
  const [viewYear, setViewYear] = useState(selected.y);

  useEffect(() => {
    if (open) {
      const s = parseDmy(valueDmy);
      setViewMonth(s.m);
      setViewYear(s.y);
    }
  }, [open, valueDmy]);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('touchstart', onOutside, { passive: true });
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('touchstart', onOutside);
    };
  }, [open]);

  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const firstDay = new Date(viewYear, viewMonth, 1).getDay();
  const cells = [];
  for (let i = 0; i < firstDay; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  const pickDate = (dayNum) => {
    const dd = String(dayNum).padStart(2, '0');
    const mm = String(viewMonth + 1).padStart(2, '0');
    onChangeDmy(`${dd}-${mm}-${viewYear}`);
    setOpen(false);
  };

  const prevMonth = () => {
    if (viewMonth === 0) { setViewMonth(11); setViewYear((y) => y - 1); }
    else setViewMonth((m) => m - 1);
  };

  const nextMonth = () => {
    if (viewMonth === 11) { setViewMonth(0); setViewYear((y) => y + 1); }
    else setViewMonth((m) => m + 1);
  };

  return (
    <div ref={wrapRef} style={{ position: 'relative', width: '100%' }}>
      <div
        onClick={() => setOpen(true)}
        style={{
          display: 'flex',
          alignItems: 'center',
          border: '2px solid #2563eb',
          borderRadius: '10px',
          backgroundColor: '#eff6ff',
          overflow: 'hidden',
          cursor: 'pointer',
          boxShadow: '0 3px 10px rgba(37, 99, 235, 0.2)'
        }}
      >
        <span style={{ padding: '0 0.9rem', height: '48px', background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)', color: '#ffffff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <Calendar size={20} />
        </span>
        <input
          type="text"
          readOnly
          inputMode="none"
          aria-label="Discharge Date"
          value={valueDmy || formatIsoToDmyDash(getTodayIsoDate())}
          onClick={() => setOpen(true)}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            e.preventDefault();
            setOpen(true);
          }}
          style={{
            flex: 1,
            minWidth: 0,
            padding: '0.68rem 0.95rem',
            border: 'none',
            outline: 'none',
            backgroundColor: 'transparent',
            color: '#0f172a',
            fontSize: '1.1rem',
            fontWeight: 900,
            letterSpacing: '0.5px',
            cursor: 'pointer',
            caretColor: 'transparent'
          }}
        />
        <span style={{ marginRight: '0.75rem', padding: '0.3rem 0.75rem', borderRadius: '7px', background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)', color: '#ffffff', fontSize: '0.8rem', fontWeight: 900 }}>
          Select Date
        </span>
      </div>

      {open && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            left: 0,
            zIndex: 999,
            width: '310px',
            maxWidth: '92vw',
            backgroundColor: '#ffffff',
            border: '2px solid #2563eb',
            borderRadius: '12px',
            boxShadow: '0 18px 42px rgba(15, 23, 42, 0.28)',
            overflow: 'hidden'
          }}
        >
          <div style={{ background: 'linear-gradient(90deg, #1d4ed8 0%, #2563eb 100%)', color: '#ffffff', padding: '0.6rem 0.75rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <button type="button" onClick={prevMonth} style={{ backgroundColor: 'rgba(255,255,255,0.2)', color: '#ffffff', border: 'none', borderRadius: '6px', width: '32px', height: '32px', fontWeight: 900, fontSize: '1rem', cursor: 'pointer' }}>‹</button>
            <div style={{ fontWeight: 900, fontSize: '0.96rem' }}>{MONTH_NAMES[viewMonth]} {viewYear}</div>
            <button type="button" onClick={nextMonth} style={{ backgroundColor: 'rgba(255,255,255,0.2)', color: '#ffffff', border: 'none', borderRadius: '6px', width: '32px', height: '32px', fontWeight: 900, fontSize: '1rem', cursor: 'pointer' }}>›</button>
          </div>

          <div style={{ padding: '0.6rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '4px', marginBottom: '4px' }}>
              {WEEKDAY_SHORT.map((wd) => (
                <div key={wd} style={{ textAlign: 'center', fontSize: '0.76rem', fontWeight: 900, color: '#475569', padding: '3px 0' }}>{wd}</div>
              ))}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '4px' }}>
              {cells.map((day, idx) => {
                if (!day) return <div key={`empty-${idx}`} />;
                const isSel = day === selected.d && viewMonth === selected.m && viewYear === selected.y;
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => pickDate(day)}
                    style={{
                      padding: '0.45rem 0',
                      borderRadius: '7px',
                      border: isSel ? '2px solid #1d4ed8' : '1px solid #e2e8f0',
                      backgroundColor: isSel ? '#2563eb' : '#f8fafc',
                      color: isSel ? '#ffffff' : '#0f172a',
                      fontWeight: 900,
                      fontSize: '0.88rem',
                      cursor: 'pointer'
                    }}
                  >
                    {day}
                  </button>
                );
              })}
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '0.6rem', paddingTop: '0.5rem', borderTop: '1px solid #e2e8f0' }}>
              <button
                type="button"
                onClick={() => {
                  onChangeDmy(formatIsoToDmyDash(getTodayIsoDate()));
                  setOpen(false);
                }}
                style={{ backgroundColor: '#dbeafe', color: '#1d4ed8', border: '1px solid #93c5fd', borderRadius: '6px', padding: '0.32rem 0.75rem', fontWeight: 900, fontSize: '0.8rem', cursor: 'pointer' }}
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                style={{ backgroundColor: '#fee2e2', color: '#dc2626', border: '1px solid #fca5a5', borderRadius: '6px', padding: '0.32rem 0.75rem', fontWeight: 900, fontSize: '0.8rem', cursor: 'pointer' }}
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

// Canonical ward_id helper to avoid fragile string matching on display names
export function getCanonicalWardId(wardName, gender = '') {
  if (!wardName || !String(wardName).trim()) return 'WARD_UNKNOWN';
  const w = String(wardName).trim().toLowerCase().replace(/\s+/g, ' ');
  if (w === 'all ward' || w === 'all wards' || w === 'all' || w === 'all_ward') return 'ALL_WARD';
  if (
    w === 'temporary active patients' ||
    w === 'temporary active patient' ||
    w === 'temporary active' ||
    w === 'ward_temp_active' ||
    w === 'temp_active' ||
    w === 'temporary_active'
  ) {
    return 'WARD_TEMP_ACTIVE';
  }
  const code = mapToCanonicalWard(wardName, gender);
  const found = STANDARD_WARD_DEFINITIONS.find(d => d.wardName.toUpperCase() === code.toUpperCase());
  if (found) return found.wardId;
  return 'WARD_' + w.toUpperCase().replace(/[^A-Z0-9]+/g, '_');
}

export function getCanonicalWardName(wardNameOrId) {
  const id = getCanonicalWardId(wardNameOrId);
  if (id === 'ALL_WARD') return 'All Ward';
  if (id === 'WARD_TEMP_ACTIVE') return 'Temporary Active Patients';
  const found = STANDARD_WARD_DEFINITIONS.find(d => d.wardId === id);
  return found ? found.wardName : (wardNameOrId ? String(wardNameOrId).trim() : '');
}

// Smoothly updates ONLY the numeric text when the count value changes without causing layout shift or parent re-renders
const SmoothCountValue = React.memo(function SmoothCountValue({ value }) {
  const safeTarget = Number.isFinite(Number(value)) ? Number(value) : 0;
  const [displayValue, setDisplayValue] = useState(safeTarget);
  const currentRef = useRef(safeTarget);
  const isFirstHydrationRef = useRef(safeTarget === 0);

  useEffect(() => {
    const startVal = currentRef.current;
    if (startVal === safeTarget) return;

    // On initial database hydration from 0, snap directly so the screen never flickers or counts from 0 on load
    if (isFirstHydrationRef.current && startVal === 0 && safeTarget > 0) {
      isFirstHydrationRef.current = false;
      currentRef.current = safeTarget;
      setDisplayValue(safeTarget);
      return;
    }
    isFirstHydrationRef.current = false;

    let rafId = null;
    const durationMs = 240;
    const startTime = performance.now();

    const step = (now) => {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / durationMs, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      const nextVal = Math.round(startVal + (safeTarget - startVal) * eased);
      if (currentRef.current !== nextVal) {
        currentRef.current = nextVal;
        setDisplayValue(nextVal);
      }
      if (progress < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        currentRef.current = safeTarget;
        setDisplayValue(safeTarget);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [safeTarget]);

  return (
    <span
      style={{
        display: 'inline-block',
        fontVariantNumeric: 'tabular-nums',
        fontFeatureSettings: '"tnum"'
      }}
    >
      {displayValue}
    </span>
  );
});

// Memoized Live Patient Count Report Panel — Fixed geometry, zero flickering, re-renders ONLY when patient counts change
const LivePatientCountReport = React.memo(
  function LivePatientCountReport({
    tempCount,
    activeCount,
    totalCount,
    onOpenTempModal,
    onManualSync
  }) {
    return (
      <div
        style={{
          backgroundColor: '#ffffff',
          border: '1.5px solid #cbd5e1',
          borderRadius: '10px',
          overflow: 'hidden',
          marginBottom: '1.25rem',
          boxShadow: '0 2px 6px rgba(15, 23, 42, 0.04)',
          boxSizing: 'border-box',
          minHeight: '176px',
          transform: 'translateZ(0)',
          backfaceVisibility: 'hidden'
        }}
      >
        <div
          style={{
            backgroundColor: '#0f172a',
            color: '#ffffff',
            padding: '0 1rem',
            height: '38px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            boxSizing: 'border-box'
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              fontSize: '0.82rem',
              fontWeight: 800,
              letterSpacing: '0.4px',
              textTransform: 'uppercase',
              whiteSpace: 'nowrap'
            }}
          >
            <span
              style={{
                width: '8px',
                height: '8px',
                borderRadius: '50%',
                backgroundColor: '#22c55e',
                display: 'inline-block',
                flexShrink: 0
              }}
            />
            <span>Live Patient Count Report</span>
          </div>
          <button
            type="button"
            onClick={onManualSync}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.3rem',
              backgroundColor: 'rgba(255,255,255,0.12)',
              color: '#f8fafc',
              border: '1px solid rgba(255,255,255,0.25)',
              borderRadius: '5px',
              padding: '0.2rem 0.6rem',
              width: '88px',
              height: '24px',
              fontSize: '0.73rem',
              fontWeight: 700,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              boxSizing: 'border-box'
            }}
            title="Sync latest database counts"
          >
            <RefreshCw size={12} />
            <span>Live Sync</span>
          </button>
        </div>

        <table
          style={{
            width: '100%',
            tableLayout: 'fixed',
            borderCollapse: 'collapse',
            fontSize: '0.88rem'
          }}
        >
          <colgroup>
            <col style={{ width: '74%' }} />
            <col style={{ width: '26%' }} />
          </colgroup>
          <thead>
            <tr style={{ backgroundColor: '#f1f5f9', borderBottom: '1.5px solid #cbd5e1', height: '34px' }}>
              <th style={{ padding: '0 1rem', textAlign: 'left', fontWeight: 800, color: '#334155', whiteSpace: 'nowrap' }}>
                Patient Category
              </th>
              <th style={{ padding: '0 1rem', textAlign: 'right', fontWeight: 800, color: '#334155', whiteSpace: 'nowrap' }}>
                Patient Count
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              onClick={onOpenTempModal}
              style={{ borderBottom: '1px solid #e2e8f0', backgroundColor: '#fffbeb', cursor: 'pointer', height: '34px' }}
              title="Click to view Temporary Active Patient Table records"
            >
              <td style={{ padding: '0 1rem', fontWeight: 800, color: '#92400e', whiteSpace: 'nowrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                  <span>Temporary Active Patients (TAP)</span>
                  <span
                    style={{
                      fontSize: '0.7rem',
                      fontWeight: 700,
                      backgroundColor: '#fef3c7',
                      color: '#b45309',
                      border: '1px solid #f59e0b',
                      padding: '0.05rem 0.4rem',
                      borderRadius: '4px',
                      lineHeight: 1.2
                    }}
                  >
                    View Table
                  </span>
                </div>
              </td>
              <td
                style={{
                  padding: '0 1rem',
                  textAlign: 'right',
                  fontWeight: 900,
                  fontSize: '0.96rem',
                  color: '#b45309',
                  fontFamily: 'monospace',
                  fontVariantNumeric: 'tabular-nums'
                }}
              >
                <SmoothCountValue value={tempCount} />
              </td>
            </tr>
            <tr style={{ borderBottom: '1px solid #e2e8f0', backgroundColor: '#f0fdf4', height: '34px' }}>
              <td style={{ padding: '0 1rem', fontWeight: 800, color: '#166534', whiteSpace: 'nowrap' }}>
                Active Patients (AP)
              </td>
              <td
                style={{
                  padding: '0 1rem',
                  textAlign: 'right',
                  fontWeight: 900,
                  fontSize: '0.96rem',
                  color: '#15803d',
                  fontFamily: 'monospace',
                  fontVariantNumeric: 'tabular-nums'
                }}
              >
                <SmoothCountValue value={activeCount} />
              </td>
            </tr>
            <tr style={{ backgroundColor: '#eff6ff', borderTop: '1.5px solid #bfdbfe', height: '36px' }}>
              <td style={{ padding: '0 1rem', fontWeight: 900, color: '#1e3a8a', whiteSpace: 'nowrap' }}>
                Total Patients
              </td>
              <td
                style={{
                  padding: '0 1rem',
                  textAlign: 'right',
                  fontWeight: 900,
                  fontSize: '1.02rem',
                  color: '#1d4ed8',
                  fontFamily: 'monospace',
                  fontVariantNumeric: 'tabular-nums'
                }}
              >
                <SmoothCountValue value={totalCount} />
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    );
  },
  (prevProps, nextProps) =>
    prevProps.tempCount === nextProps.tempCount &&
    prevProps.activeCount === nextProps.activeCount &&
    prevProps.totalCount === nextProps.totalCount
);

export default function DischargeStandalonePage() {
  const navigate = useNavigate();
  const location = useLocation();

  // Mutually exclusive top-level view state: 'DISCHARGE' | 'WARD_CHANGE'
  const [activeMode, setActiveMode] = useState(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const qMode = (params.get('mode') || '').toUpperCase();
      if (qMode === 'WARD_CHANGE' || window.location.pathname.toLowerCase().includes('ward-change')) {
        return 'WARD_CHANGE';
      }
    } catch (e) {}
    return 'DISCHARGE';
  });

  useEffect(() => {
    try {
      const params = new URLSearchParams(location.search);
      const qMode = (params.get('mode') || '').toUpperCase();
      if (qMode === 'WARD_CHANGE' || location.pathname.toLowerCase().includes('ward-change')) {
        setActiveMode('WARD_CHANGE');
      } else if (qMode === 'DISCHARGE') {
        setActiveMode('DISCHARGE');
      }
    } catch (e) {}
  }, [location.search, location.pathname]);

  // Responsive Mobile vs Computer Mode:
  // - Mobile Mode (<= 860px or toggled): 3 separate Step Slides (1/3 -> 2/3 -> 3/3) for Discharge; Vertical 1/3..3/3 for Ward Change
  // - Computer Mode (> 860px or toggled): Single-screen dashboard (1/1)
  const [isMobileView, setIsMobileView] = useState(() => {
    return typeof window !== 'undefined' ? window.innerWidth <= 860 : false;
  });

  useEffect(() => {
    const handleResize = () => {
      setIsMobileView(window.innerWidth <= 860);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Mobile Step Slide state for Discharge (1/3 -> 2/3 -> 3/3)
  const [disSlideStep, setDisSlideStep] = useState(1);
  const [disConfirmChecked, setDisConfirmChecked] = useState(false);

  // Step state for Ward Change (1/3 -> 2/3 -> 3/3)
  const [wcActiveStep, setWcActiveStep] = useState(1);
  const [showTopOverflowMenu, setShowTopOverflowMenu] = useState(false);

  const [currentUser, setCurrentUser] = useState(null);
  const [selectedWard, setSelectedWard] = useState('');
  const [ipPrefix] = useState(`${new Date().getFullYear()}-`);
  const [ipNumber, setIpNumber] = useState('');
  
  // All active in-patients across hospital + filtered by selectedWard
  const [allActivePatients, setAllActivePatients] = useState([]);
  const [wardPatients, setWardPatients] = useState([]);
  const [totalAdmittedCount, setTotalAdmittedCount] = useState(0);
  const [isLoadingPatients, setIsLoadingPatients] = useState(false);
  const [isSelectedWardListOpen, setIsSelectedWardListOpen] = useState(false);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isDischargeTypeListOpen, setIsDischargeTypeListOpen] = useState(false);

  // Discharge Patient details state
  const [patientData, setPatientData] = useState(null);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  
  // Discharge Form State
  const [dischargeDate, setDischargeDate] = useState(() => {
    const settingsDate = localStorage.getItem('gh_discharge_settings_date') || localStorage.getItem('dischargeSettingsDate');
    return settingsDate ? formatIsoToDmyDash(settingsDate) : formatIsoToDmyDash(getTodayIsoDate());
  });
  const [dischargeTime, setDischargeTime] = useState('12:30 PM');
  const [dischargeTimeError, setDischargeTimeError] = useState('');
  const [dischargeType, setDischargeType] = useState('');
  
  // Discharge Modals & submission state
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successData, setSuccessData] = useState(null);
  const [showTempActiveSectionInDischarge, setShowTempActiveSectionInDischarge] = useState(true);
  const [tempDischargeBlockedWarning, setTempDischargeBlockedWarning] = useState(null);
  const [ipFourDigitSearch, setIpFourDigitSearch] = useState('');
  const ipFullScreenInputRef = useRef(null);

  // =========================================================================
  // WARD CHANGES WINDOW STATE (Step 1/3 -> Step 2/3 -> Step 3/3)
  // =========================================================================
  const [wcDate, setWcDate] = useState('');
  const [wcTime, setWcTime] = useState('');
  const [wcManualEdit, setWcManualEdit] = useState(false);
  const [wcIpNumber, setWcIpNumber] = useState('');
  const [wcIsIpDropdownOpen, setWcIsIpDropdownOpen] = useState(false);
  const [wcPatient, setWcPatient] = useState(null); // { patientId, patientName, currentWardName, currentWardId, caseType, isFromTemporaryTable }
  const [wcCurrentWard, setWcCurrentWard] = useState('');
  const [wcDestinationWard, setWcDestinationWard] = useState('');
  const [wcDestDropdownOpen, setWcDestDropdownOpen] = useState(false);
  const [wcDestHighlightIdx, setWcDestHighlightIdx] = useState(-1);
  const [wcIsSearchingIp, setWcIsSearchingIp] = useState(false);
  const [wcIsSaving, setWcIsSaving] = useState(false);
  const [wcError, setWcError] = useState('');
  const [wcSuccessMsg, setWcSuccessMsg] = useState('');
  const [wcHistoryModalOpen, setWcHistoryModalOpen] = useState(false);
  const [wcHistoryList, setWcHistoryList] = useState([]);
  const [wcLoadingHistory, setWcLoadingHistory] = useState(false);

  // Temporary Active Patients Table Modal & State
  const [wcTempActiveModalOpen, setWcTempActiveModalOpen] = useState(false);
  const [wcTempActiveList, setWcTempActiveList] = useState(() => getTemporaryActiveTransfersList());
  const [wcLoadingTempActive, setWcLoadingTempActive] = useState(false);
  const [wcTempActiveSearch, setWcTempActiveSearch] = useState('');

  const wcIpInputRef = useRef(null);
  const wcDestTriggerRef = useRef(null);
  const wcDestListRef = useRef(null);
  const wcSaveBtnRef = useRef(null);
  const wcCardTopRef = useRef(null);
  const wcStepASectionRef = useRef(null);
  const wcStepBSectionRef = useRef(null);
  const disCardTopRef = useRef(null);
  const disSelectedWardSectionRef = useRef(null);
  const disIpSectionRef = useRef(null);
  const fullScreenIpOverlayRef = useRef(null);
  const disTypeSectionRef = useRef(null);
  const isFetchingPatientsRef = useRef(false);
  const lastDataSignatureRef = useRef('');
  const hasLoadedOnceRef = useRef(false);

  // Close open list boxes when tapping/clicking outside their respective containers
  useEffect(() => {
    const handleOutsideInteraction = (e) => {
      const target = e.target;
      if (disSelectedWardSectionRef.current && !disSelectedWardSectionRef.current.contains(target)) {
        setIsSelectedWardListOpen(false);
      }
      if (
        disIpSectionRef.current &&
        !disIpSectionRef.current.contains(target) &&
        (!fullScreenIpOverlayRef.current || !fullScreenIpOverlayRef.current.contains(target))
      ) {
        setIsDropdownOpen(false);
      }
      if (disTypeSectionRef.current && !disTypeSectionRef.current.contains(target)) {
        setIsDischargeTypeListOpen(false);
      }
      if (wcStepASectionRef.current && !wcStepASectionRef.current.contains(target)) {
        setWcIsIpDropdownOpen(false);
      }
      if (wcStepBSectionRef.current && !wcStepBSectionRef.current.contains(target)) {
        setWcDestDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideInteraction);
    document.addEventListener('touchstart', handleOutsideInteraction, { passive: true });
    return () => {
      document.removeEventListener('mousedown', handleOutsideInteraction);
      document.removeEventListener('touchstart', handleOutsideInteraction);
    };
  }, []);

  // Smoothly scroll Main Screen / Target Section to top position and then auto-open the List Box
  const scrollToTopAndOpen = useCallback((sectionRef, openCallback) => {
    if (typeof window === 'undefined') {
      if (openCallback) openCallback();
      return;
    }
    const isMobile = window.innerWidth <= 768;
    if (sectionRef && sectionRef.current) {
      const rect = sectionRef.current.getBoundingClientRect();
      const targetScrollY = Math.max(0, window.scrollY + rect.top - 12);
      const needsScroll = isMobile || rect.top < 0 || rect.top > 180;
      if (needsScroll && Math.abs(window.scrollY - targetScrollY) > 8) {
        window.scrollTo({ top: targetScrollY, behavior: 'smooth' });
        setTimeout(() => {
          if (openCallback) openCallback();
        }, 150);
        return;
      }
    } else if (isMobile && window.scrollY > 8) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      setTimeout(() => {
        if (openCallback) openCallback();
      }, 150);
      return;
    }
    if (openCallback) openCallback();
  }, []);

  // Format date strictly as DD/MM/YYYY for both Discharge and Ward Changes
  const formatDateSlash = (dateObj = new Date()) => {
    const day = String(dateObj.getDate()).padStart(2, '0');
    const month = String(dateObj.getMonth() + 1).padStart(2, '0');
    const year = dateObj.getFullYear();
    return `${day}/${month}/${year}`;
  };

  const getFormattedCurrentDate = (dateObj = new Date()) => {
    const day = String(dateObj.getDate()).padStart(2, '0');
    const month = String(dateObj.getMonth() + 1).padStart(2, '0');
    const year = dateObj.getFullYear();
    return `${day}-${month}-${year}`;
  };

  const getFormattedCurrentTime = (dateObj = new Date()) => {
    let hours = dateObj.getHours();
    const minutes = String(dateObj.getMinutes()).padStart(2, '0');
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12;
    hours = hours ? hours : 12;
    const strHours = String(hours).padStart(2, '0');
    return `${strHours}:${minutes} ${ampm}`;
  };

  const getFormattedTimeWithSeconds = (dateObj = new Date()) => {
    let hours = dateObj.getHours();
    const minutes = String(dateObj.getMinutes()).padStart(2, '0');
    const seconds = String(dateObj.getSeconds()).padStart(2, '0');
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12;
    hours = hours ? hours : 12;
    const strHours = String(hours).padStart(2, '0');
    return `${strHours}:${minutes}:${seconds} ${ampm}`;
  };

  // Sync date/time with server clock (/api/patients/server-time) — preserve Settings Discharge Date & default 12:30 PM Time
  const syncServerDateTime = useCallback(async () => {
    const settingsDate = localStorage.getItem('gh_discharge_settings_date') || localStorage.getItem('dischargeSettingsDate');
    try {
      const res = await fetch(`${API_BASE_URL}/api/patients/server-time`).catch(() => null);
      if (res && res.ok) {
        const data = await res.json();
        if (data && data.datetime) {
          const srvDate = new Date(data.datetime);
          if (!isNaN(srvDate.getTime())) {
            setDischargeDate(settingsDate ? formatIsoToDmyDash(settingsDate) : getFormattedCurrentDate(srvDate));
            if (!wcManualEdit) {
              setWcDate(formatDateSlash(srvDate));
              setWcTime(getFormattedTimeWithSeconds(srvDate));
            }
            return;
          }
        }
      }
    } catch (e) {
      // fallback to local clock
    }
    const now = new Date();
    setDischargeDate(settingsDate ? formatIsoToDmyDash(settingsDate) : getFormattedCurrentDate(now));
    if (!wcManualEdit) {
      setWcDate(formatDateSlash(now));
      setWcTime(getFormattedTimeWithSeconds(now));
    }
  }, [wcManualEdit]);

  // Load user session and initialize selectedWard
  useEffect(() => {
    const rawUser = localStorage.getItem('dischargeUser');
    if (rawUser) {
      try {
        const parsed = JSON.parse(rawUser);
        setCurrentUser(parsed);
        if (parsed?.wardName && getCanonicalWardId(parsed.wardName) !== 'ALL_WARD' && getCanonicalWardId(parsed.wardName) !== 'WARD_TEMP_ACTIVE') {
          setSelectedWard(getCanonicalWardName(parsed.wardName) || parsed.wardName);
        } else {
          setSelectedWard('');
        }
      } catch (e) {
        setSelectedWard('');
      }
    }
  }, []);

  // Auto-populate date on load and keep Ward Change clock refreshed (do NOT overwrite Discharge Time 12:30 PM)
  useEffect(() => {
    syncServerDateTime();
    const interval = setInterval(() => {
      const now = new Date();
      if (!wcManualEdit) {
        const nextDate = formatDateSlash(now);
        const nextTime = getFormattedTimeWithSeconds(now);
        setWcDate(prev => (prev === nextDate ? prev : nextDate));
        setWcTime(prev => (prev === nextTime ? prev : nextTime));
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [wcManualEdit, syncServerDateTime]);

  // Build complete, strictly deduplicated Active Patient Table & Temporary Active Patient Table from Database
  const fetchActivePatientsAndCounts = useCallback(async (wardOverride, silent = false) => {
    if (isFetchingPatientsRef.current) return;
    isFetchingPatientsRef.current = true;

    const effectiveWard = wardOverride !== undefined ? wardOverride : selectedWard;
    const targetWardId = getCanonicalWardId(effectiveWard);
    if (!silent && !hasLoadedOnceRef.current) {
      setIsLoadingPatients(true);
    }

    try {
      const ts = Date.now();
      const [allRes, dischRes, tempRes] = await Promise.all([
        fetch(`${API_BASE_URL}/api/patients/active/paginated?page=0&size=5000&_t=${ts}`).catch(() => null),
        fetch(`${API_BASE_URL}/api/patients/discharge-entries/paginated?page=0&size=5000&_t=${ts}`).catch(() => null),
        fetch(`${API_BASE_URL}/api/patients/temporary-active?_t=${ts}`).catch(() => null)
      ]);

      // 1. Build Discharged IDs set from database + local discharge audit logs
      const dischargedIdsSet = new Set();
      if (dischRes && dischRes.ok) {
        const dData = await dischRes.json().catch(() => ({}));
        const dList = dData.content || (Array.isArray(dData) ? dData : []);
        for (const d of dList) {
          if (!d) continue;
          const disNo = String(d.dischargeNumber || '');
          if (disNo.endsWith('-Re admitted')) continue;
          const pid = String(d.customPatientId || (d.patient && d.patient.patientId) || d.patientId || '').trim().toUpperCase();
          if (pid) {
            dischargedIdsSet.add(pid);
            if (pid.includes('-')) {
              dischargedIdsSet.add(pid.substring(pid.lastIndexOf('-') + 1).trim());
            }
          }
        }
      }
      try {
        const localDisLogs = JSON.parse(localStorage.getItem('gh_discharge_audit_logs') || '[]');
        if (Array.isArray(localDisLogs)) {
          for (const log of localDisLogs) {
            const pid = String(log?.ipNumber || log?.patientId || '').trim().toUpperCase();
            if (pid) {
              dischargedIdsSet.add(pid);
              if (pid.includes('-')) {
                dischargedIdsSet.add(pid.substring(pid.lastIndexOf('-') + 1).trim());
              }
            }
          }
        }
      } catch (e) {}

      // 2. Collect server + local explicit Temporary Active transfer records
      let serverTempList = [];
      if (tempRes && tempRes.ok) {
        const tData = await tempRes.json().catch(() => []);
        if (Array.isArray(tData)) serverTempList = tData;
      }
      const localTempTransfersMap = getTemporaryActiveTransfersMap();
      const localTempTransfersList = getTemporaryActiveTransfersList();
      const wardOverridesMap = getWardTransferOverridesMap();
      const promotedSet = getPromotedActiveIdsSet();

      const explicitTempMap = new Map();
      for (const item of [...serverTempList, ...localTempTransfersList]) {
        if (!item) continue;
        const pid = String(item.patientId || item.ipNumber || '').trim();
        if (!pid) continue;
        const upper = pid.toUpperCase();
        const numPart = upper.includes('-') ? upper.substring(upper.lastIndexOf('-') + 1).trim() : upper;
        if (dischargedIdsSet.has(upper) || (numPart && dischargedIdsSet.has(numPart))) continue;
        // If user subsequently promoted/transferred this patient to a regular ward, skip from explicit temp map
        if (!localTempTransfersMap[upper] && (promotedSet.has(upper) || (numPart && promotedSet.has(numPart)))) {
          continue;
        }
        if (!explicitTempMap.has(upper)) {
          explicitTempMap.set(upper, item);
        }
      }

      // 3. Fetch all non-discharged patient records from database (/api/patients)
      let rawDbPatients = [];
      let dbFetchSucceeded = false;
      if (allRes && allRes.ok) {
        const allData = await allRes.json().catch(() => ({}));
        rawDbPatients = allData.content || (Array.isArray(allData) ? allData : []);
        dbFetchSucceeded = true;
      } else {
        const fallbackAll = await fetch(`${API_BASE_URL}/api/patients?_t=${ts}`).catch(() => null);
        if (fallbackAll && fallbackAll.ok) {
          const fbData = await fallbackAll.json().catch(() => []);
          rawDbPatients = Array.isArray(fbData) ? fbData : [];
          dbFetchSucceeded = true;
        }
      }

      // If a background poll transiently fails to reach the server, preserve existing stable display
      if (!dbFetchSucceeded && rawDbPatients.length === 0 && hasLoadedOnceRef.current) {
        return;
      }

      // Normalize ward overrides on raw DB records
      const normalizedDbPatients = rawDbPatients.map(p => {
        if (!p || !p.patientId) return p;
        const pid = String(p.patientId).trim();
        const upperPid = pid.toUpperCase();
        const numPart = upperPid.includes('-') ? upperPid.substring(upperPid.lastIndexOf('-') + 1).trim() : upperPid;
        const override = wardOverridesMap[upperPid] || (numPart ? wardOverridesMap[`2026-${numPart}`] : null);
        const effectiveWardRaw = override?.wardName || p.wardName || p.admissionWard || '';
        const canonicalWName = getCanonicalWardName(effectiveWardRaw) || effectiveWardRaw;
        const canonicalWId = getCanonicalWardId(canonicalWName, p.gender);
        return {
          ...p,
          wardName: canonicalWName || p.wardName,
          wardId: canonicalWId,
          canonicalWardName: canonicalWName
        };
      });

      // 4. Strictly partition and deduplicate Active Patient Table vs Temporary Active Patient Table
      //    Guarantees zero duplicate counting within or across tables
      const { uniqueActivePatients, uniqueTemporaryActivePatients } = deduplicateActiveAndTemporaryPatients(
        normalizedDbPatients,
        (p) => {
          if (!isPatientActive(p, dischargedIdsSet)) return false;
          const pid = String(p.patientId || p.customPatientId || '').trim().toUpperCase();
          const numPart = pid.includes('-') ? pid.substring(pid.lastIndexOf('-') + 1).trim() : pid;
          if (dischargedIdsSet.has(pid) || (numPart && dischargedIdsSet.has(numPart))) return false;
          return true;
        },
        (p) => {
          const pid = String(p.patientId || p.customPatientId || '').trim().toUpperCase();
          if (explicitTempMap.has(pid)) return false;
          if (isPatientTransferredToTempActive(p)) return false;
          return isPatientInActiveList(p, promotedSet, dischargedIdsSet);
        }
      );

      // Build seen sets from uniqueActivePatients so no Active Patient can ever appear in Temporary Active Patients
      const activePidSet = new Set();
      const activeSeqSet = new Set();
      const formattedActiveList = uniqueActivePatients.map(p => {
        const pid = String(p.patientId || '').trim();
        const upperPid = pid.toUpperCase();
        const parts = upperPid.split('-');
        const seq = parseInt(parts[1] || parts[0] || '0', 10);
        if (upperPid) activePidSet.add(upperPid);
        if (seq > 0) activeSeqSet.add(seq);
        const cWard = getCanonicalWardName(p.wardName || p.admissionWard);
        const cWardId = getCanonicalWardId(cWard, p.gender);
        return {
          ...p,
          wardId: cWardId,
          canonicalWardName: cWard,
          tableSource: 'ACTIVE'
        };
      });

      // 5. Build complete deduplicated Temporary Active Patient Table (combining explicit transfers + DB Temporary Active records)
      const tempSeenPid = new Set();
      const tempSeenSeq = new Set();
      const formattedTempList = [];

      // First include explicit transfers (most recent transfers at top)
      for (const [, tItem] of explicitTempMap.entries()) {
        const pid = String(tItem.patientId || tItem.ipNumber || '').trim();
        if (!pid) continue;
        const upperPid = pid.toUpperCase();
        const parts = upperPid.split('-');
        const seq = parseInt(parts[1] || parts[0] || '0', 10);
        if (activePidSet.has(upperPid) || (seq > 0 && activeSeqSet.has(seq))) continue;
        if (tempSeenPid.has(upperPid) || (seq > 0 && tempSeenSeq.has(seq))) continue;
        tempSeenPid.add(upperPid);
        if (seq > 0) tempSeenSeq.add(seq);

        const prevW = getCanonicalWardName(tItem.previousWard || tItem.previousWardName || tItem.wardName) || tItem.previousWard || 'Unassigned';
        formattedTempList.push({
          ...tItem,
          patientId: pid,
          ipNumber: pid,
          patientName: tItem.patientName || '',
          wardName: prevW,
          canonicalWardName: prevW,
          wardId: getCanonicalWardId(prevW, tItem.gender),
          previousWard: prevW,
          previousWardName: prevW,
          transferDate: tItem.transferDate || (tItem.transferTimestamp ? String(tItem.transferTimestamp).split(' ')[0] : (tItem.admissionDate || '')),
          transferTime: tItem.transferTime || (tItem.transferTimestamp && String(tItem.transferTimestamp).includes(' ') ? String(tItem.transferTimestamp).substring(String(tItem.transferTimestamp).indexOf(' ') + 1) : (tItem.admissionTime || '')),
          transferTimestamp: tItem.transferTimestamp || `${tItem.transferDate || ''} ${tItem.transferTime || ''}`.trim(),
          caseType: tItem.caseType || 'NON MLC',
          age: tItem.age ?? '',
          gender: tItem.gender || '',
          transferredBy: tItem.transferredBy || 'Ward Staff',
          isExplicitTempTransfer: true,
          tableSource: 'TEMPORARY_ACTIVE'
        });
      }

      // Next include all database Temporary Active Patient Table records (uniqueTemporaryActivePatients)
      for (const p of uniqueTemporaryActivePatients) {
        const pid = String(p.patientId || p.customPatientId || '').trim();
        if (!pid) continue;
        const upperPid = pid.toUpperCase();
        const parts = upperPid.split('-');
        const seq = parseInt(parts[1] || parts[0] || '0', 10);
        if (activePidSet.has(upperPid) || (seq > 0 && activeSeqSet.has(seq))) continue;
        if (tempSeenPid.has(upperPid) || (seq > 0 && tempSeenSeq.has(seq))) continue;
        tempSeenPid.add(upperPid);
        if (seq > 0) tempSeenSeq.add(seq);

        const expInfo = explicitTempMap.get(upperPid);
        const cWard = getCanonicalWardName(expInfo?.previousWard || p.wardName || p.admissionWard) || p.wardName || 'Unassigned';
        const admDateStr = p.admissionDate ? String(p.admissionDate) : '';
        const admTimeStr = p.admissionTime ? String(p.admissionTime) : '';

        formattedTempList.push({
          ...p,
          patientId: pid,
          ipNumber: pid,
          patientName: p.patientName || expInfo?.patientName || '',
          wardName: cWard,
          canonicalWardName: cWard,
          wardId: getCanonicalWardId(cWard, p.gender),
          previousWard: cWard,
          previousWardName: cWard,
          transferDate: expInfo?.transferDate || admDateStr || '-',
          transferTime: expInfo?.transferTime || admTimeStr || '-',
          transferTimestamp: expInfo?.transferTimestamp || `${admDateStr} ${admTimeStr}`.trim(),
          caseType: p.caseType || expInfo?.caseType || 'NON MLC',
          age: p.age ?? expInfo?.age ?? '',
          gender: p.gender || expInfo?.gender || '',
          transferredBy: expInfo?.transferredBy || 'Admission / Ward',
          isExplicitTempTransfer: Boolean(expInfo || isPatientTransferredToTempActive(p)),
          tableSource: 'TEMPORARY_ACTIVE'
        });
      }

      hasLoadedOnceRef.current = true;

      // Filter Active Patients strictly by selectedWard for the Discharge view (Ward selection is mandatory)
      const strictlyFiltered = formattedActiveList.filter(p => {
        if (!targetWardId || targetWardId === 'WARD_UNKNOWN' || targetWardId === 'ALL_WARD' || targetWardId === 'WARD_TEMP_ACTIVE') {
          return false;
        }
        const pWardId = p.wardId || getCanonicalWardId(p.wardName || p.admissionWard, p.gender);
        return pWardId === targetWardId;
      });

      // Only trigger React state updates when patient records or counts actually change
      const activeSig = formattedActiveList.map(p => `${p.patientId}:${p.canonicalWardName}`).join('|');
      const tempSig = formattedTempList.map(p => `${p.patientId}:${p.previousWard}`).join('|');
      const nextSignature = `${targetWardId}::A(${formattedActiveList.length}):${activeSig}::T(${formattedTempList.length}):${tempSig}`;

      if (lastDataSignatureRef.current !== nextSignature) {
        lastDataSignatureRef.current = nextSignature;
        setWcTempActiveList(formattedTempList);
        setAllActivePatients(formattedActiveList);
        setWardPatients(strictlyFiltered);
        setTotalAdmittedCount(strictlyFiltered.length);
      }
    } catch (e) {
      console.warn('Could not fetch active and temporary active patients:', e);
    } finally {
      isFetchingPatientsRef.current = false;
      setIsLoadingPatients(false);
    }
  }, [selectedWard]);

  useEffect(() => {
    fetchActivePatientsAndCounts(selectedWard, false);
  }, [selectedWard, fetchActivePatientsAndCounts]);

  // Real-time event listeners & automatic background sync so Live Patient Count Report stays up to date without manual refresh or flickering
  useEffect(() => {
    const handleLiveRefresh = () => {
      fetchActivePatientsAndCounts(selectedWard, true);
    };
    window.addEventListener('gh_temp_active_updated', handleLiveRefresh);
    window.addEventListener('gh_discharge_updated', handleLiveRefresh);
    window.addEventListener('storage', handleLiveRefresh);

    const pollInterval = setInterval(() => {
      fetchActivePatientsAndCounts(selectedWard, true);
    }, 10000);

    return () => {
      window.removeEventListener('gh_temp_active_updated', handleLiveRefresh);
      window.removeEventListener('gh_discharge_updated', handleLiveRefresh);
      window.removeEventListener('storage', handleLiveRefresh);
      clearInterval(pollInterval);
    };
  }, [selectedWard, fetchActivePatientsAndCounts]);

  // Handle changing the Selected Ward dropdown in Discharge window
  const handleSelectWardChange = (newWard) => {
    setSelectedWard(newWard);
    setIpNumber('');
    setPatientData(null);
    setSearchError('');
    setIsSelectedWardListOpen(false);
    setIsDropdownOpen(false);
    setIsDischargeTypeListOpen(false);
    if (currentUser) {
      const updatedUser = { ...currentUser, wardName: newWard };
      setCurrentUser(updatedUser);
      localStorage.setItem('dischargeUser', JSON.stringify(updatedUser));
    }
  };

  // Active Patients list for the selected ward with live 4-digit IP prefix filtering (e.g. 3679 -> 2026-36793, 2026-36792)
  const filteredDischargeIpPatients = useMemo(() => {
    const q = ipFourDigitSearch.replace(/\D/g, '').slice(0, 4);
    if (!q) return wardPatients;
    const prefixMatch = `${ipPrefix}${q}`.toLowerCase();
    return wardPatients.filter((p) => {
      const fullId = String(p.patientId || p.ipNumber || '').trim().toLowerCase();
      const numPart = fullId.includes('-') ? fullId.substring(fullId.lastIndexOf('-') + 1).trim() : fullId;
      return fullId.startsWith(prefixMatch) || numPart.startsWith(q);
    });
  }, [wardPatients, ipFourDigitSearch, ipPrefix]);

  // Helper to check if a patient belongs to Temporary Active Patients
  const isTempActivePatientById = useCallback((pid) => {
    if (!pid) return false;
    const norm = String(pid).trim().toUpperCase();
    const numOnly = norm.includes('-') ? norm.substring(norm.lastIndexOf('-') + 1).trim() : norm;
    if (isPatientTransferredToTempActive(norm) || isPatientTransferredToTempActive(numOnly)) return true;
    return wcTempActiveList.some((tp) => {
      const tpid = String(tp.patientId || tp.ipNumber || '').trim().toUpperCase();
      const tnum = tpid.includes('-') ? tpid.substring(tpid.lastIndexOf('-') + 1).trim() : tpid;
      return tpid === norm || (numOnly && tnum === numOnly);
    });
  }, [wcTempActiveList]);

  // Combined deduplicated list for Step A lookup dropdown in Ward Changes (Active + Temporary Active)
  const filteredWardChangeIpSuggestions = useMemo(() => {
    const q = wcIpNumber.trim().toLowerCase();
    const combined = [...allActivePatients, ...wcTempActiveList];
    if (!q) return combined.slice(0, 60);
    return combined.filter(p => {
      const pid = String(p.patientId || p.ipNumber || '').toLowerCase();
      const pName = String(p.patientName || '').toLowerCase();
      const dispWard = String(getDisplayWardByRecordSource(p) || '').toLowerCase();
      return pid.includes(q) || pName.includes(q) || dispWard.includes(q);
    }).slice(0, 60);
  }, [allActivePatients, wcTempActiveList, wcIpNumber]);

  // Logout handler (Revokes 3-Hour Discharge Date OTP Session immediately on logout)
  const handleLogout = () => {
    clearDischargeDateOtpSession();
    localStorage.removeItem('dischargeToken');
    localStorage.removeItem('dischargeUser');
    navigate('/discharge-login', { replace: true });
  };

  // Switch between Ward Change and Discharge views (Mutually Exclusive) with smooth Top Auto Scroll
  const handleSwitchMode = (mode) => {
    setActiveMode(mode);
    setIsSelectedWardListOpen(false);
    setIsDropdownOpen(false);
    setIsDischargeTypeListOpen(false);
    setWcIsIpDropdownOpen(false);
    setWcDestDropdownOpen(false);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    syncServerDateTime();
    fetchActivePatientsAndCounts(selectedWard, true);
    if (mode === 'WARD_CHANGE') {
      setTimeout(() => {
        if (wcIpInputRef.current) {
          wcIpInputRef.current.focus({ preventScroll: true });
        }
      }, 120);
    }
  };

  // Auto-fill Current Ward Name immediately as soon as a matching IP Number is entered
  useEffect(() => {
    const cleanDigits = wcIpNumber.trim().replace(/\D/g, '');
    if (!cleanDigits) {
      setWcPatient(null);
      setWcCurrentWard('');
      return;
    }
    const fullIp = `${ipPrefix}${cleanDigits}`;
    const inActiveTable = allActivePatients.find(
      (p) =>
        String(p.patientId || '').toLowerCase() === fullIp.toLowerCase() ||
        String(p.patientId || '').toLowerCase() === cleanDigits.toLowerCase()
    );
    const inTempTable = wcTempActiveList.find(
      (p) =>
        String(p.patientId || p.ipNumber || '').toLowerCase() === fullIp.toLowerCase() ||
        String(p.patientId || p.ipNumber || '').toLowerCase() === cleanDigits.toLowerCase()
    );
    const found = inActiveTable || inTempTable;
    if (found) {
      const upperPid = String(found.patientId || fullIp).trim().toUpperCase();
      const numPart = upperPid.includes('-') ? upperPid.substring(upperPid.lastIndexOf('-') + 1).trim() : upperPid;
      const wardOverrides = getWardTransferOverridesMap();
      const override = wardOverrides[upperPid] || (numPart ? wardOverrides[`2026-${numPart}`] : null);
      const isExplicitlyTemp = isPatientTransferredToTempActive(found);
      const isFromTemporaryTable =
        !inActiveTable && (Boolean(inTempTable) || found.tableSource === 'TEMPORARY_ACTIVE' || isExplicitlyTemp || !isTrueActivePatient(found));
      const recordedWard =
        getCanonicalWardName(override?.wardName || found.wardName || found.previousWard || found.admissionWard) ||
        found.wardName ||
        'Unassigned';
      const displayCurrentWard = isFromTemporaryTable ? 'TAP' : recordedWard;
      const currentWardId = isExplicitlyTemp ? 'WARD_TEMP_ACTIVE' : getCanonicalWardId(recordedWard, found.gender);

      setWcPatient({
        id: found.id,
        patientId: found.patientId || fullIp,
        patientName: found.patientName || '',
        age: found.age,
        gender: found.gender,
        caseType: found.caseType || 'NON MLC',
        currentWardName: displayCurrentWard,
        recordedWardName: recordedWard,
        currentWardId,
        isFromTemporaryTable,
        isExplicitlyTemp,
        raw: found
      });
      setWcCurrentWard(displayCurrentWard);
    }
  }, [wcIpNumber, allActivePatients, wcTempActiveList, ipPrefix]);

  // =========================================================================
  // WARD CHANGES WORKFLOW HANDLERS (Step 1/3 -> Step 2/3 -> Step 3/3)
  // =========================================================================

  // Step A: Lookup patient by IP Number (searches both Active Patient Table and Temporary Active Patient Table)
  const handleWardChangeLookup = async (e, directPatient = null) => {
    if (e) e.preventDefault();
    setWcError('');
    setWcSuccessMsg('');
    setWcIsIpDropdownOpen(false);

    const rawInput = directPatient
      ? String(directPatient.patientId || directPatient.ipNumber || '')
      : wcIpNumber.trim();

    if (!rawInput) {
      setWcError('Please enter an IP Number.');
      return;
    }

    const cleanDigits = rawInput.includes('-')
      ? rawInput.split('-')[1].trim()
      : rawInput.replace(/\D/g, '');
    const fullIp = rawInput.includes('-') ? rawInput.trim() : `${ipPrefix}${cleanDigits}`;

    setWcIsSearchingIp(true);
    try {
      const inActiveTable = allActivePatients.find(
        p => String(p.patientId).toLowerCase() === fullIp.toLowerCase() ||
             String(p.patientId).toLowerCase() === cleanDigits.toLowerCase()
      );
      const inTempTable = wcTempActiveList.find(
        p => String(p.patientId || p.ipNumber).toLowerCase() === fullIp.toLowerCase() ||
             String(p.patientId || p.ipNumber).toLowerCase() === cleanDigits.toLowerCase()
      );

      let found = directPatient || inActiveTable || inTempTable;

      // Always verify with backend /api/patients/id/{fullIp} for real-time concurrency accuracy
      const res = await fetch(`${API_BASE_URL}/api/patients/id/${encodeURIComponent(fullIp)}`).catch(() => null);
      if (res && res.ok) {
        const latestDbPatient = await res.json();
        if (latestDbPatient && latestDbPatient.patientId) {
          found = {
            ...(inTempTable || inActiveTable || {}),
            ...latestDbPatient
          };
        }
      } else if (!found) {
        // Check if patient was already discharged
        const disRes = await fetch(`${API_BASE_URL}/api/patients/discharge-entry/${encodeURIComponent(fullIp)}`).catch(() => null);
        if (disRes && disRes.ok) {
          const disEntry = await disRes.json();
          const isReadmitted = disEntry?.dischargeNumber && String(disEntry.dischargeNumber).endsWith('-Re admitted');
          if (!isReadmitted) {
            setWcPatient(null);
            setWcCurrentWard('');
            setWcError(`Patient IP ${fullIp} (${disEntry?.patientName || 'Patient'}) is already DISCHARGED and cannot be transferred.`);
            setWcIsSearchingIp(false);
            return;
          }
        }
      }

      if (!found) {
        setWcPatient(null);
        setWcCurrentWard('');
        setWcError(`No active or temporary active patient found with IP Number "${fullIp}".`);
        setWcIsSearchingIp(false);
        return;
      }

      if (found.status && String(found.status).toUpperCase() === 'DISCHARGED') {
        setWcPatient(null);
        setWcCurrentWard('');
        setWcError(`Patient IP ${fullIp} (${found.patientName || ''}) is already DISCHARGED and cannot be transferred.`);
        setWcIsSearchingIp(false);
        return;
      }

      const upperPid = String(found.patientId || fullIp).trim().toUpperCase();
      const numPart = upperPid.includes('-') ? upperPid.substring(upperPid.lastIndexOf('-') + 1).trim() : upperPid;
      const wardOverrides = getWardTransferOverridesMap();
      const override = wardOverrides[upperPid] || (numPart ? wardOverrides[`2026-${numPart}`] : null);

      const isExplicitlyTemp = isPatientTransferredToTempActive(found);
      const isFromTemporaryTable =
        !inActiveTable && (Boolean(inTempTable) || found.tableSource === 'TEMPORARY_ACTIVE' || isExplicitlyTemp || !isTrueActivePatient(found));
      const recordedWard = getCanonicalWardName(override?.wardName || found.wardName || found.previousWard || found.admissionWard) || found.wardName || 'Unassigned';

      // Display Logic:
      // - AP (Active Patient Table): Actual current Ward Name (e.g., M1, M2, F1, F2, LWD, HD-M, SNCU)
      // - TAP (Temporary Active Patient Table): 'TAP'
      // - Other Patient Records: Actual Ward Name
      const displayCurrentWard = isFromTemporaryTable ? 'TAP' : recordedWard;
      const currentWardId = isExplicitlyTemp
        ? 'WARD_TEMP_ACTIVE'
        : getCanonicalWardId(recordedWard, found.gender);

      setWcIpNumber(cleanDigits);
      setWcPatient({
        id: found.id,
        patientId: found.patientId || fullIp,
        patientName: found.patientName || '',
        age: found.age,
        gender: found.gender,
        caseType: found.caseType || 'NON MLC',
        currentWardName: displayCurrentWard,
        recordedWardName: recordedWard,
        currentWardId,
        isFromTemporaryTable,
        isExplicitlyTemp,
        raw: found
      });
      setWcCurrentWard(displayCurrentWard);
      setWcDestinationWard('');
      setWcDestHighlightIdx(0);
      setWcIsIpDropdownOpen(false);

      // Step B: Automatically open "Ward to be Transferred To" List Box (opens at Top Position on mobile)
      setTimeout(() => {
        setWcDestDropdownOpen(true);
        if (wcDestTriggerRef.current) {
          wcDestTriggerRef.current.focus({ preventScroll: true });
        }
      }, 40);
    } catch (err) {
      setWcError('Error looking up IP Number from server. Please try again.');
    } finally {
      setWcIsSearchingIp(false);
    }
  };

  // Destination wards list: All standard hospital wards (M1, M2, F1, F2, ...) + Temporary Active Patients
  const destinationWardOptions = useMemo(() => {
    return [
      ...STANDARD_WARD_DEFINITIONS,
      { wardId: 'WARD_TEMP_ACTIVE', wardName: 'Temporary Active Patients' }
    ];
  }, []);

  // Ward-wise counts for Active and Temporary Active patients
  const wardPatientCountsMap = useMemo(() => {
    const counts = {};
    for (const w of STANDARD_WARD_DEFINITIONS) {
      counts[w.wardId] = { active: 0, temp: 0 };
    }
    for (const p of allActivePatients) {
      const wid = p.wardId || getCanonicalWardId(p.wardName || p.admissionWard, p.gender);
      if (!counts[wid]) counts[wid] = { active: 0, temp: 0 };
      counts[wid].active += 1;
    }
    for (const p of wcTempActiveList) {
      const wid = p.wardId || getCanonicalWardId(p.previousWard || p.wardName || p.admissionWard, p.gender);
      if (!counts[wid]) counts[wid] = { active: 0, temp: 0 };
      counts[wid].temp += 1;
    }
    return counts;
  }, [allActivePatients, wcTempActiveList]);

  // Relevant Temporary Active Patient Table records to display dynamically in the Destination Ward List Box
  const relevantTempActiveRecordsForDropdown = useMemo(() => {
    const highlightedOption =
      wcDestHighlightIdx >= 0 && wcDestHighlightIdx < destinationWardOptions.length
        ? destinationWardOptions[wcDestHighlightIdx]
        : null;
    const filterWardId =
      highlightedOption && highlightedOption.wardId !== 'WARD_TEMP_ACTIVE'
        ? highlightedOption.wardId
        : wcDestinationWard && getCanonicalWardId(wcDestinationWard) !== 'WARD_TEMP_ACTIVE'
        ? getCanonicalWardId(wcDestinationWard)
        : null;

    if (filterWardId) {
      const wardMatches = wcTempActiveList.filter(p => {
        const pWid = p.wardId || getCanonicalWardId(p.previousWard || p.wardName, p.gender);
        return pWid === filterWardId;
      });
      if (wardMatches.length > 0) {
        return wardMatches.slice(0, 50);
      }
    }
    return wcTempActiveList.slice(0, 50);
  }, [wcTempActiveList, wcDestHighlightIdx, wcDestinationWard, destinationWardOptions]);

  // Scroll highlighted destination ward into view inside the list box only (without scrolling the page)
  useEffect(() => {
    if (wcDestDropdownOpen && wcDestListRef.current && wcDestHighlightIdx >= 0) {
      const itemEl = wcDestListRef.current.querySelector(`[data-dest-ward-idx="${wcDestHighlightIdx}"]`);
      if (itemEl && itemEl.scrollIntoView) {
        itemEl.scrollIntoView({ block: 'nearest' });
      }
    }
  }, [wcDestHighlightIdx, wcDestDropdownOpen]);

  // Step B Keyboard Navigation & Shortcuts (F, M, T, ArrowUp, ArrowDown, Enter)
  const handleDestWardKeyDown = (e) => {
    const key = e.key;
    const upperKey = key.toUpperCase();

    if (key === 'ArrowDown') {
      e.preventDefault();
      if (!wcDestDropdownOpen) {
        setWcDestDropdownOpen(true);
        setWcDestHighlightIdx(0);
      } else {
        setWcDestHighlightIdx(prev => {
          const next = prev < destinationWardOptions.length - 1 ? prev + 1 : 0;
          setWcDestinationWard(destinationWardOptions[next].wardName);
          return next;
        });
      }
      return;
    }

    if (key === 'ArrowUp') {
      e.preventDefault();
      if (!wcDestDropdownOpen) {
        setWcDestDropdownOpen(true);
        setWcDestHighlightIdx(destinationWardOptions.length - 1);
      } else {
        setWcDestHighlightIdx(prev => {
          const next = prev > 0 ? prev - 1 : destinationWardOptions.length - 1;
          setWcDestinationWard(destinationWardOptions[next].wardName);
          return next;
        });
      }
      return;
    }

    if (key === 'Enter') {
      e.preventDefault();
      if (wcDestDropdownOpen && wcDestHighlightIdx >= 0 && wcDestHighlightIdx < destinationWardOptions.length) {
        const chosen = destinationWardOptions[wcDestHighlightIdx];
        const isSameActiveWard =
          wcPatient &&
          !wcPatient.isFromTemporaryTable &&
          chosen.wardId === wcPatient.currentWardId;
        const isAlreadyExplicitTemp =
          wcPatient &&
          wcPatient.isExplicitlyTemp &&
          chosen.wardId === 'WARD_TEMP_ACTIVE';
        if (isSameActiveWard || isAlreadyExplicitTemp) {
          setWcError(`Patient is already in "${chosen.wardName}". Please choose a different destination ward.`);
          return;
        }
        setWcError('');
        setWcDestinationWard(chosen.wardName);
        setWcDestDropdownOpen(false);
        setTimeout(() => {
          if (wcSaveBtnRef.current) wcSaveBtnRef.current.focus({ preventScroll: true });
        }, 40);
      } else if (wcDestinationWard) {
        setWcDestDropdownOpen(false);
        setTimeout(() => {
          if (wcSaveBtnRef.current) wcSaveBtnRef.current.focus({ preventScroll: true });
        }, 40);
      } else {
        setWcDestDropdownOpen(true);
      }
      return;
    }

    if (key === 'Escape') {
      e.preventDefault();
      setWcDestDropdownOpen(false);
      return;
    }

    // Fast First-Letter Jump Shortcuts ('F' for Female Wards, 'M' for Male Wards, 'T' for Temporary Active Patients, etc.)
    if (/^[a-zA-Z]$/.test(key) && !e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault();
      if (!wcDestDropdownOpen) {
        setWcDestDropdownOpen(true);
      }
      const matchingIndices = destinationWardOptions
        .map((w, idx) => (w.wardName.toUpperCase().startsWith(upperKey) ? idx : -1))
        .filter(idx => idx !== -1);

      if (matchingIndices.length > 0) {
        const currentPos = matchingIndices.indexOf(wcDestHighlightIdx);
        const nextIdx = currentPos >= 0 && currentPos + 1 < matchingIndices.length
          ? matchingIndices[currentPos + 1]
          : matchingIndices[0];
        setWcDestHighlightIdx(nextIdx);
        setWcDestinationWard(destinationWardOptions[nextIdx].wardName);
        setWcError('');
      }
    }
  };

  // Save Ward Transfer Transaction & Continuous Entry (A -> B -> A -> B)
  // Updates both Temporary Active Patient Table and Active Patient Table counts in real time
  const handleSaveWardTransfer = async (e) => {
    if (e) e.preventDefault();
    if (wcIsSaving) return;

    setWcError('');
    setWcSuccessMsg('');

    if (!wcPatient || !wcPatient.patientId) {
      setWcError('Step A: Please enter a valid IP Number and press Enter to load the patient first.');
      scrollToTopAndOpen(wcStepASectionRef, () => {
        if (wcIpInputRef.current) wcIpInputRef.current.focus({ preventScroll: true });
      });
      return;
    }

    if (!wcDestinationWard) {
      setWcError('Step B: Please select the destination ward ("Ward to be Transferred To").');
      scrollToTopAndOpen(wcStepBSectionRef, () => {
        setWcDestDropdownOpen(true);
        if (wcDestTriggerRef.current) wcDestTriggerRef.current.focus({ preventScroll: true });
      });
      return;
    }

    const destWardId = getCanonicalWardId(wcDestinationWard);
    const isTransferToTempActive = destWardId === 'WARD_TEMP_ACTIVE';

    // Block only if patient is already in the exact same Active Ward (or already explicitly in Temporary Active Patients)
    const isSameActiveWard = !wcPatient.isFromTemporaryTable && destWardId === wcPatient.currentWardId;
    const isAlreadyExplicitTemp = wcPatient.isExplicitlyTemp && isTransferToTempActive;
    if (isSameActiveWard || isAlreadyExplicitTemp) {
      setWcError(`Patient ${wcPatient.patientId} is already admitted in "${wcCurrentWard}". Please select a different destination ward.`);
      return;
    }

    setWcIsSaving(true);
    try {
      const timestampStr = `${wcDate} ${wcTime}`.trim();
      const officerName = currentUser?.officerName || 'Ward Staff';
      const effectivePrevWard = wcPatient.recordedWardName || wcCurrentWard || 'Unassigned';

      // 1. Try primary atomic ward-transfer endpoint
      let apiData = {};
      const res = await fetch(`${API_BASE_URL}/api/patients/ward-transfer`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'username': officerName
        },
        body: JSON.stringify({
          patientId: wcPatient.patientId,
          destinationWard: wcDestinationWard,
          expectedPreviousWard: '',
          transferDateTime: timestampStr,
          transferredBy: officerName
        })
      }).catch(() => null);

      if (res && res.ok) {
        apiData = await res.json().catch(() => ({}));
      } else {
        // Fallback to standard PUT /api/patients/id/{patientId} so database wardName is always updated
        const basePatient = wcPatient.raw || {};
        const getRes = await fetch(`${API_BASE_URL}/api/patients/id/${encodeURIComponent(wcPatient.patientId)}`).catch(() => null);
        const latestObj = (getRes && getRes.ok) ? await getRes.json().catch(() => basePatient) : basePatient;
        if (latestObj && latestObj.patientId) {
          await fetch(`${API_BASE_URL}/api/patients/id/${encodeURIComponent(wcPatient.patientId)}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ...latestObj,
              wardName: isTransferToTempActive ? effectivePrevWard : wcDestinationWard,
              status: isTransferToTempActive ? 'TEMPORARY_ACTIVE' : 'ADMITTED'
            })
          }).catch(() => null);
        }
      }

      const finalPid = apiData.patientId || wcPatient.patientId;
      const finalName = apiData.patientName || wcPatient.patientName;
      const finalPrevWard = apiData.previousWardName || effectivePrevWard;
      const finalNewWard = apiData.newWardName || wcDestinationWard;
      const finalDate = apiData.transferDate || wcDate;
      const finalTime = apiData.transferTime || wcTime;
      const finalCaseType = apiData.caseType || wcPatient.caseType || 'NON MLC';

      if (isTransferToTempActive) {
        // Move to Temporary Active Patient Table & remove from Active Patient Table
        recordTemporaryActiveTransfer({
          patientId: finalPid,
          ipNumber: finalPid,
          patientName: finalName,
          previousWard: finalPrevWard,
          previousWardName: finalPrevWard,
          transferDate: finalDate,
          transferTime: finalTime,
          transferTimestamp: apiData.transferTimestamp || timestampStr,
          caseType: finalCaseType,
          age: wcPatient.age,
          gender: wcPatient.gender,
          transferredBy: officerName
        });
      } else {
        // Move to Active Patient Table in the selected Destination Ward & remove from Temporary Active Patient Table
        recordRegularWardTransfer({
          patientId: finalPid,
          ipNumber: finalPid,
          patientName: finalName,
          previousWardName: finalPrevWard,
          newWardName: finalNewWard,
          transferDate: finalDate,
          transferTime: finalTime,
          transferTimestamp: apiData.transferTimestamp || timestampStr,
          caseType: finalCaseType,
          transferredBy: officerName
        });
      }

      // Preserve full Transfer History
      appendLocalWardTransferHistory({
        transferId: apiData.transferId,
        patientId: finalPid,
        patientName: finalName,
        previousWardName: wcPatient.isFromTemporaryTable ? `Temporary Active (${finalPrevWard})` : finalPrevWard,
        newWardName: finalNewWard,
        transferTimestamp: apiData.transferTimestamp || timestampStr,
        caseType: finalCaseType,
        transferredBy: officerName
      });

      // Immediately refresh Live Patient Count Report & tables from DB
      await syncServerDateTime();
      await fetchActivePatientsAndCounts(selectedWard, true);

      const successText = isTransferToTempActive
        ? `✓ Transferred IP ${finalPid} (${finalName}) from "${finalPrevWard}" → "Temporary Active Patients" Table. Live Patient Count Report updated.`
        : wcPatient.isFromTemporaryTable
        ? `✓ Transferred IP ${finalPid} (${finalName}) from "Temporary Active Patient Table (TAP)" → Active Ward "${finalNewWard}". Live Patient Count Report updated.`
        : `✓ Transferred IP ${finalPid} (${finalName}) from "${finalPrevWard}" → "${finalNewWard}" at ${apiData.transferTimestamp || timestampStr}. Live Patient Count Report updated.`;
      setWcSuccessMsg(successText);

      // Clear previous values for Continuous Entry (A -> B -> A -> B)
      setWcIpNumber('');
      setWcPatient(null);
      setWcCurrentWard('');
      setWcDestinationWard('');
      setWcDestDropdownOpen(false);
      setWcDestHighlightIdx(-1);

      setTimeout(() => {
        if (wcIpInputRef.current) {
          wcIpInputRef.current.focus({ preventScroll: true });
        }
      }, 50);
    } catch (err) {
      setWcError('Transaction error while saving ward transfer. Please try again.');
    } finally {
      setWcIsSaving(false);
    }
  };

  // Load Ward Transfer Audit History (merges DB history + local transfer history)
  const handleOpenTransferHistory = async () => {
    setWcHistoryModalOpen(true);
    setWcLoadingHistory(true);
    try {
      const localHistory = getLocalWardTransferHistory();
      const res = await fetch(`${API_BASE_URL}/api/patients/ward-transfer/history?limit=100`).catch(() => null);
      if (res && res.ok) {
        const list = await res.json();
        const serverArr = Array.isArray(list) ? list : [];
        const seenKeys = new Set(serverArr.map(r => `${r.patientId}_${r.transferTimestamp}`));
        const combined = [...serverArr];
        for (const loc of localHistory) {
          const key = `${loc.patientId}_${loc.transferTimestamp}`;
          if (!seenKeys.has(key)) {
            seenKeys.add(key);
            combined.push(loc);
          }
        }
        setWcHistoryList(combined);
      } else {
        setWcHistoryList(localHistory);
      }
    } catch (e) {
      console.warn('Failed to fetch ward transfer history:', e);
      setWcHistoryList(getLocalWardTransferHistory());
    } finally {
      setWcLoadingHistory(false);
    }
  };

  // Open Dedicated Temporary Active Patients Table Modal without flickering existing table data
  const handleOpenTemporaryActiveModal = useCallback(async () => {
    setWcTempActiveModalOpen(true);
    if (!hasLoadedOnceRef.current) {
      setWcLoadingTempActive(true);
    }
    try {
      await fetchActivePatientsAndCounts(selectedWard, true);
    } finally {
      setWcLoadingTempActive(false);
    }
  }, [selectedWard, fetchActivePatientsAndCounts]);

  const handleManualLiveSync = useCallback(() => {
    fetchActivePatientsAndCounts(selectedWard, true);
  }, [selectedWard, fetchActivePatientsAndCounts]);

  // =========================================================================
  // DISCHARGE PATIENT HANDLERS (Existing Discharge Workflow Preserved)
  // =========================================================================
  const handleFindPatient = async (e, directPatient = null) => {
    if (e) e.preventDefault();
    const queryNum = directPatient 
      ? (directPatient.patientId || '').replace(ipPrefix, '').replace(/\D/g, '')
      : ipNumber.trim();

    if (!queryNum) return;

    const fullIp = `${ipPrefix}${queryNum}`;
    setIsSearching(true);
    setSearchError('');
    setPatientData(null);
    setSuccessData(null);
    setIsDropdownOpen(false);

    try {
      let data = directPatient;
      if (!data) {
        data = wardPatients.find(p => (p.patientId === fullIp || p.patientId === queryNum));
      }

      if (!data) {
        const res = await fetch(`${API_BASE_URL}/api/patients/id/${fullIp}`).catch(() => null);
        if (res && res.ok) {
          data = await res.json();
        }
      }

      if (data) {
        const isDischarged = data.status && data.status.toUpperCase() === 'DISCHARGED';
        if (isDischarged) {
          setSearchError(`Patient ${fullIp} is already DISCHARGED. Only active in-patients can be discharged.`);
          setIsSearching(false);
          return;
        }

        const selectedWardId = getCanonicalWardId(selectedWard);
        const patWardRaw = data.wardName || data.admissionWard || '';
        const patWardId = getCanonicalWardId(patWardRaw);

        if (selectedWardId !== 'ALL_WARD' && patWardId !== selectedWardId) {
          setSearchError(
            `Ward Mismatch: Patient ${fullIp} (${data.patientName || ''}) is currently admitted in "${getCanonicalWardName(patWardRaw) || patWardRaw}". ` +
            `Selected Ward is "${selectedWard}". Switch to "${getCanonicalWardName(patWardRaw)}" or "All Ward", or use Ward Changes first.`
          );
          setIsSearching(false);
          return;
        }

        setPatientData({
          ipNumber: fullIp,
          patientId: data.patientId || fullIp,
          patientName: data.patientName || '',
          wardName: getCanonicalWardName(patWardRaw) || patWardRaw || selectedWard,
          caseType: data.caseType || 'NON MLC',
          raw: data
        });
      } else {
        setSearchError(`Active patient with IP Number ${fullIp} was not found.`);
      }
    } catch (err) {
      setSearchError('Error connecting to patient server.');
    } finally {
      setIsSearching(false);
    }
  };

  const handleDischargeTypeChange = (value) => {
    const upperVal = (value || '').toUpperCase();
    let selectedType = value;
    let shouldAdvance = false;

    if (upperVal === 'N') {
      selectedType = 'Normal Discharge';
      shouldAdvance = true;
    } else if (upperVal === 'R') {
      selectedType = 'Refer Higher Institution';
      shouldAdvance = true;
    } else if (upperVal === 'D') {
      selectedType = 'Death';
      shouldAdvance = true;
    } else if (upperVal === 'A') {
      selectedType = 'Abscond';
      shouldAdvance = true;
    } else {
      const matches = DISCHARGE_TYPES.map(t => t.toUpperCase());
      const idx = matches.indexOf(upperVal);
      if (idx !== -1) {
        selectedType = DISCHARGE_TYPES[idx];
        shouldAdvance = true;
      }
    }

    setDischargeType(selectedType);

    if (shouldAdvance) {
      setIsDischargeTypeListOpen(false);
      setTimeout(() => {
        const confirmBtn = document.getElementById('confirmDischargeButton');
        if (confirmBtn) {
          confirmBtn.focus({ preventScroll: true });
        }
      }, 50);
    }
  };

  const handleOpenConfirmModal = (e) => {
    e.preventDefault();
    if (!patientData) {
      alert('Please find an active patient first.');
      return;
    }
    if (!dischargeType) {
      alert('Please select a Discharge Type.');
      return;
    }
    setShowConfirmModal(true);
  };

  const generateDischargeId = () => {
    const year = new Date().getFullYear();
    const storedCount = parseInt(localStorage.getItem('gh_discharge_counter') || '1', 10);
    const nextCount = storedCount + 1;
    localStorage.setItem('gh_discharge_counter', nextCount.toString());
    const seq = String(storedCount).padStart(6, '0');
    return `DIS-${year}-${seq}`;
  };

  const handleConfirmDischarge = async () => {
    if (isSubmitting || !patientData) return;

    // STRICT TEMPORARY ACTIVE PATIENT DISCHARGE BLOCK (Frontend + Backend)
    if (
      patientData.tableSource === 'TEMPORARY_ACTIVE' ||
      patientData.isTemporaryActive ||
      isTempActivePatientById(patientData.patientId || patientData.ipNumber)
    ) {
      setShowConfirmModal(false);
      setTempDischargeBlockedWarning({
        ipNumber: patientData.patientId || patientData.ipNumber || '',
        patientName: patientData.patientName || '',
        destinationWard: patientData.destinationWard || patientData.wardName || 'Temporary Active Patients'
      });
      return;
    }

    if (!dischargeType || !dischargeType.trim()) {
      alert('Please select a Discharge Type before proceeding.');
      return;
    }

    // Always-unlocked Discharge Date (Directly use the user-selected Discharge Date)
    const safeDischargeDateDmy = formatIsoToDmyDash(dischargeDate || getTodayIsoDate());
    const safeDischargeDateIso = formatDmyToIso(safeDischargeDateDmy);

    setIsSubmitting(true);

    const generatedId = generateDischargeId();
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000);

    try {
      let targetTable = 'general_side_discharge';
      if (dischargeType === 'Death') {
        targetTable = 'death_discharge';
      } else if (patientData.caseType === 'MLC') {
        targetTable = 'mlc_discharge';
      } else if (['LWD', 'CH-M', 'CH-F', 'PS2', 'Labour Ward', 'CH-Children Ward', 'SNCU', 'Children Ward'].includes(patientData.wardName)) {
        targetTable = 'maternity_block_discharge';
      } else if (['CMCHIS M', 'CMCHIS F', 'HD-Dialysis ward', 'CMCHIS Male Ward', 'CMCHIS Female Ward', 'Dialysis Ward', 'Dialysis Patient admitted in AE Ward'].includes(patientData.wardName)) {
        targetTable = 'insurance_block_discharge';
      }

      const now = new Date();
      const localToday = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().split('T')[0];
      const localTime = now.toTimeString().split(' ')[0];
      const preparedBy = currentUser?.officerName || localStorage.getItem('username') || localStorage.getItem('dischargeUser') || 'Discharge Officer';

      const res = await fetch(`${API_BASE_URL}/api/discharge/confirm`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('dischargeToken') || ''}`
        },
        body: JSON.stringify({
          ipNumber: patientData.ipNumber,
          patientId: patientData.patientId,
          patientName: patientData.patientName,
          dischargeWard: patientData.wardName,
          dischargeDate: safeDischargeDateDmy,
          dischargeTime,
          dischargeType,
          caseType: patientData.caseType,
          destinationTable: targetTable,
          officerName: currentUser?.officerName || 'Discharge Officer',
          mobileNumber: currentUser?.mobileNumber || '',
          dischargeId: generatedId,
          documentCompletedDate: localToday,
          documentCompletedTime: localTime,
          documentPreparedBy: preparedBy,
          otpVerifiedSession: Boolean(activeOtpSess)
        }),
        signal: controller.signal
      });

      clearTimeout(timeoutId);

      let data = null;
      if (res.ok) {
        data = await res.json();
      } else {
        if (res.status === 403) {
          let errBody = {};
          try { errBody = await res.json(); } catch {}
          if (errBody?.errorCode === 'TEMPORARY_ACTIVE_DISCHARGE_BLOCKED') {
            setShowConfirmModal(false);
            setTempDischargeBlockedWarning({
              ipNumber: patientData.patientId || patientData.ipNumber || '',
              patientName: patientData.patientName || '',
              destinationWard: patientData.destinationWard || patientData.wardName || 'Temporary Active Patients'
            });
            return;
          }
        }
        const fallbackRes = await fetch(`${API_BASE_URL}/api/patients/${patientData.patientId}/discharge`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            dischargeType,
            dischargeWard: patientData.wardName,
            dischargeDate: `${safeDischargeDateIso}T${dischargeTime}`,
            destinationTable: targetTable,
            caseType: patientData.caseType,
            summaryText: '',
            documentCompletedDate: localToday,
            documentCompletedTime: localTime,
            documentPreparedBy: preparedBy,
            otpVerifiedSession: Boolean(activeOtpSess)
          })
        }).catch(() => null);

        if (fallbackRes && fallbackRes.ok) {
          data = await fallbackRes.json();
        } else {
          let errMsg = 'Discharge failed. Please try again.';
          try { const errData = await res.json(); errMsg = errData.error || errMsg; } catch {}
          throw new Error(errMsg);
        }
      }

      let retDischargeNum = data?.dischargeNumber || data?.dischargeId || data?.destinationId;
      let retSlNo = data?.slNo;

      if (!retDischargeNum) {
        if (patientData.caseType === 'MLC') {
          retDischargeNum = `MLC-${parseInt(localStorage.getItem('gh_discharge_mlc_count') || '1890', 10)}`;
        } else if (patientData.wardName && (patientData.wardName.includes('Labour') || patientData.wardName.includes('Children') || patientData.wardName.includes('Female Ward'))) {
          retDischargeNum = `MAT-${parseInt(localStorage.getItem('gh_discharge_mat_count') || '3567', 10)}`;
        } else {
          retDischargeNum = `GEN-${parseInt(localStorage.getItem('gh_discharge_gen_count') || '2140', 10)}`;
        }
      }
      if (!retSlNo) {
        retSlNo = parseInt(localStorage.getItem('gh_discharge_sl_counter') || '14840', 10);
        localStorage.setItem('gh_discharge_sl_counter', (retSlNo + 1).toString());
      }

      // Ensure discharged patient is removed from Temporary Active transfers as well
      removeTemporaryActiveTransfer(patientData.patientId || patientData.ipNumber);

      const existingLogs = JSON.parse(localStorage.getItem('gh_discharge_audit_logs') || '[]');
      existingLogs.unshift({
        slNo: retSlNo,
        dischargeNumber: retDischargeNum,
        dischargeId: retDischargeNum,
        ipNumber: patientData.ipNumber,
        patientName: patientData.patientName,
        wardName: patientData.wardName,
        dischargeDate,
        dischargeTime,
        dischargeType,
        caseType: patientData.caseType,
        officer: currentUser?.officerName || 'Discharge Officer',
        timestamp: new Date().toISOString()
      });
      localStorage.setItem('gh_discharge_audit_logs', JSON.stringify(existingLogs));
      window.dispatchEvent(new CustomEvent('gh_discharge_updated'));

      setShowConfirmModal(false);
      setSuccessData({
        dischargeNumber: retDischargeNum,
        slNo: retSlNo,
        dischargeId: retDischargeNum,
        patientName: patientData.patientName,
        ipNumber: patientData.ipNumber,
        dischargeWard: patientData.wardName,
        dischargeType: dischargeType
      });

      // Refresh active and temporary active patients and counts after discharge
      fetchActivePatientsAndCounts(selectedWard);
    } catch (err) {
      clearTimeout(timeoutId);
      if (err.name === 'AbortError') {
        alert('Request timed out after 30 seconds. The server may be busy. Please try again.');
      } else {
        alert('Error recording discharge transaction: ' + err.message);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetForm = () => {
    setSuccessData(null);
    setPatientData(null);
    setIpNumber('');
    setDischargeType('');
    setDisSlideStep(1);
    setDisConfirmChecked(false);
    syncServerDateTime();
    fetchActivePatientsAndCounts(selectedWard);
  };

  // Auto-populate patientData in DISCHARGE mode as soon as matching IP Number is entered
  useEffect(() => {
    const cleanNum = (ipNumber || '').trim().replace(/\D/g, '');
    if (!cleanNum) {
      setPatientData(null);
      return;
    }
    const fullIp = `${ipPrefix}${cleanNum}`;
    const pool = wardPatients.length > 0 ? wardPatients : allActivePatients;
    const matched = pool.find(p => {
      const pid = String(p.patientId || p.ipNumber || '').trim();
      const suffix = pid.replace(ipPrefix, '').replace(/\D/g, '');
      return pid.toUpperCase() === fullIp.toUpperCase() || suffix === cleanNum;
    });
    if (matched) {
      const patWardRaw = matched.canonicalWardName || matched.wardName || matched.admissionWard || selectedWard;
      setPatientData({
        ipNumber: matched.patientId || fullIp,
        patientId: matched.patientId || fullIp,
        patientName: matched.patientName || '',
        wardName: getCanonicalWardName(patWardRaw) || patWardRaw || selectedWard,
        caseType: matched.caseType || 'NON MLC',
        raw: matched
      });
      setSearchError('');
    }
  }, [ipNumber, ipPrefix, wardPatients, allActivePatients, selectedWard]);

  // Ensure default Discharge Type is "Normal Discharge" for radio card UI
  useEffect(() => {
    if (!dischargeType) {
      setDischargeType('');
    }
  }, [dischargeType]);

  const DISCHARGE_TYPE_CARDS = [
    { value: 'Normal Discharge', en: 'Normal Discharge', ta: 'சாதாரண டிஸ்சார்ஜ்' },
    { value: 'Abscond', en: 'Abscond', ta: 'சிகிச்சை இன்றி வெளியேறல்' },
    { value: 'Death', en: 'Death', ta: 'இறப்பு' },
    { value: 'Refer Higher Institution', en: 'Refer Higher Institution', ta: 'மேல்நிலை மருத்துவமனைக்கு மாற்றம்' }
  ];

  const handleSaveDischargeDirectly = async () => {
    // Validate Discharge Date & Time (Mandatory)
    if (!dischargeDate || !String(dischargeDate).trim()) {
      setSearchError('Discharge Date is required. Please select from Calendar.');
      return;
    }
    const timeCheck = parseStrictEnterTime(dischargeTime);
    if (!timeCheck.valid) {
      setDischargeTimeError(timeCheck.error);
      setSearchError(timeCheck.error);
      return;
    }
    if (timeCheck.formatted !== dischargeTime) {
      setDischargeTime(timeCheck.formatted);
    }
    setDischargeTimeError('');

    // STRICT TEMPORARY ACTIVE PATIENT CHECK FIRST — Save button ALWAYS triggers Centre Warning Popup
    if (
      patientData && (
        patientData.tableSource === 'TEMPORARY_ACTIVE' ||
        patientData.isTemporaryActive ||
        isTempActivePatientById(patientData.patientId || patientData.ipNumber)
      )
    ) {
      setTempDischargeBlockedWarning({
        ipNumber: patientData.patientId || patientData.ipNumber || '',
        patientName: patientData.patientName || '',
        destinationWard: patientData.destinationWard || patientData.wardName || 'Temporary Active Patients'
      });
      return;
    }
    if (!selectedWard || selectedWard === 'All Ward' || selectedWard === 'Temporary Active Patients') {
      alert('Please select a valid Ward first. / முதலில் சரியான வார்டைத் தேர்ந்தெடுக்கவும்.');
      if (isMobileView) setDisSlideStep(1);
      return;
    }
    if (!patientData) {
      alert('Please select an Active Patient from the dropdown list first. / முதலில் Active Patients பட்டியலில் இருந்து நோயாளியைத் தேர்ந்தெடுக்கவும்.');
      if (isMobileView) setDisSlideStep(1);
      return;
    }
    if (!dischargeType) {
      alert('Please select a Discharge Type. / டிஸ்சார்ஜ் வகையைத் தேர்ந்தெடுக்கவும்.');
      if (isMobileView) setDisSlideStep(2);
      return;
    }
    if (!disConfirmChecked) {
      alert('Please confirm the details by checking the confirmation box. / விவரங்களை உறுதிப்படுத்த டிக் செய்யவும்.');
      return;
    }
    await handleConfirmDischarge();
  };

  // Live Patient Count Report metrics (strictly disjoint & deduplicated)
  const tempActivePatientCount = wcTempActiveList.length;
  const activePatientCount = allActivePatients.length;
  const combinedTotalPatientCount = tempActivePatientCount + activePatientCount;

  // Render helper for Discharge Step 1, Step 2, Step 3 cards (reused in Mobile 3-Slide Mode & Computer 1/1 Mode)
  const renderDischargeStep1Card = (showNextBtn = false) => (
    <div
      style={{
        backgroundColor: '#ffffff',
        borderRadius: '14px',
        border: '1.5px solid #cbd5e1',
        boxShadow: '0 4px 14px rgba(15, 23, 42, 0.06)',
        padding: '1rem',
        marginBottom: showNextBtn ? '0' : '1.1rem'
      }}
    >
      {/* Step 1 Header Banner */}
      <div
        style={{
          background: 'linear-gradient(90deg, #dbeafe 0%, #eff6ff 100%)',
          border: '1px solid #bfdbfe',
          borderRadius: '10px',
          padding: '0.65rem 0.9rem',
          display: 'flex',
          alignItems: 'center',
          gap: '0.65rem',
          marginBottom: '1rem'
        }}
      >
        <div
          style={{
            width: '36px',
            height: '36px',
            borderRadius: '8px',
            backgroundColor: '#1d4ed8',
            color: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontWeight: 900,
            fontSize: '1rem',
            flexShrink: 0
          }}
        >
          📋
        </div>
        <div>
          <div style={{ fontSize: '0.98rem', fontWeight: 900, color: '#0f172a', lineHeight: 1.25 }}>
            Step 1/3 – Discharge Details
          </div>
          <div style={{ fontSize: '0.86rem', fontWeight: 800, color: '#1e3a8a' }}>
            டிஸ்சார்ஜ் விவரம்
          </div>
        </div>
      </div>

      {/* Field 1: Ward / வார்டு * */}
      <div ref={disSelectedWardSectionRef} style={{ marginBottom: '0.95rem', position: 'relative' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.65rem' }}>
          <div
            style={{
              width: '40px',
              height: '40px',
              borderRadius: '10px',
              backgroundColor: '#eff6ff',
              border: '1px solid #bfdbfe',
              color: '#1d4ed8',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginTop: '1.35rem',
              flexShrink: 0
            }}
          >
            <Bed size={20} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <label style={{ display: 'block', fontSize: '0.88rem', fontWeight: 800, color: '#0f172a', marginBottom: '0.35rem' }}>
              Ward / வார்டு <span style={{ color: '#dc2626' }}>*</span>
            </label>
            <div style={{ display: 'flex', alignItems: 'stretch', gap: '0.45rem', position: 'relative' }}>
              <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
                <button
                  type="button"
                  role="combobox"
                  aria-expanded={isSelectedWardListOpen}
                  onClick={() => {
                    setIsDropdownOpen(false);
                    setIsDischargeTypeListOpen(false);
                    setIsSelectedWardListOpen(prev => !prev);
                  }}
                  style={{
                    width: '100%',
                    padding: '0.7rem 0.85rem',
                    borderRadius: '10px',
                    border: isSelectedWardListOpen ? '2px solid #1d4ed8' : '1.5px solid #cbd5e1',
                    fontSize: '0.94rem',
                    fontWeight: 800,
                    backgroundColor: '#f8fafc',
                    color: '#0f172a',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    boxSizing: 'border-box'
                  }}
                >
                  <span style={{ color: selectedWard ? '#0f172a' : '#64748b', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {selectedWard || '-- Select Ward --'}
                  </span>
                  {isSelectedWardListOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                </button>

                {isSelectedWardListOpen && (
                  <div
                    className="gh-listbox-dropdown"
                    style={{
                      position: 'absolute',
                      top: 'calc(100% + 4px)',
                      left: 0,
                      right: 0,
                      zIndex: 95,
                      backgroundColor: '#ffffff',
                      border: '2px solid #1d4ed8',
                      borderRadius: '10px',
                      boxShadow: '0 12px 24px rgba(15, 23, 42, 0.2)',
                      maxHeight: '280px',
                      overflowY: 'auto'
                    }}
                  >
                    {STANDARD_WARD_LIST.map((w) => {
                      const isCurrentSelected = selectedWard === w;
                      return (
                        <div
                          key={w}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            handleSelectWardChange(w);
                          }}
                          style={{
                            padding: '0.62rem 0.95rem',
                            cursor: 'pointer',
                            borderBottom: '1px solid #f1f5f9',
                            fontSize: '0.93rem',
                            fontWeight: isCurrentSelected ? 800 : 600,
                            backgroundColor: isCurrentSelected ? '#eff6ff' : '#ffffff',
                            color: isCurrentSelected ? '#1d4ed8' : '#0f172a',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between'
                          }}
                        >
                          <span>{w}</span>
                          {isCurrentSelected && <span style={{ color: '#1d4ed8', fontWeight: 900 }}>✓</span>}
                        </div>
                      );
                    })}

                    {/* Separate Temporary Active Patients Label inside Ward Selection — View Table opens full table modal */}
                    <div
                      style={{
                        padding: '0.45rem 0.95rem',
                        backgroundColor: '#fef3c7',
                        borderTop: '2px solid #f59e0b',
                        borderBottom: '1px solid #fcd34d',
                        fontSize: '0.72rem',
                        fontWeight: 900,
                        color: '#92400e',
                        letterSpacing: '0.4px',
                        textTransform: 'uppercase'
                      }}
                    >
                      Temporary Active Patients (Discharge Not Allowed)
                    </div>
                    <div
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setIsSelectedWardListOpen(false);
                        setIsDropdownOpen(false);
                        handleOpenTemporaryActiveModal();
                      }}
                      style={{
                        padding: '0.65rem 0.95rem',
                        cursor: 'pointer',
                        fontSize: '0.9rem',
                        fontWeight: 800,
                        backgroundColor: '#fffbeb',
                        color: '#b45309',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between'
                      }}
                    >
                      <span>⏱️ Temporary Active Patients ({wcTempActiveList.length})</span>
                      <span style={{ fontSize: '0.72rem', fontWeight: 800, backgroundColor: '#fee2e2', color: '#b91c1c', padding: '2px 7px', borderRadius: '999px' }}>
                        View Table
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  setIsSelectedWardListOpen(false);
                  setIsDropdownOpen(false);
                  handleOpenTemporaryActiveModal();
                }}
                title="View Full Temporary Active Patients Table"
                style={{
                  padding: '0 0.72rem',
                  borderRadius: '10px',
                  border: '1.5px solid #f59e0b',
                  backgroundColor: '#fffbeb',
                  color: '#b45309',
                  fontSize: '0.78rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  flexShrink: 0
                }}
              >
                <span>Temp.Act.Patient</span>
                <span style={{ backgroundColor: '#fee2e2', color: '#b91c1c', padding: '1px 6px', borderRadius: '999px', fontSize: '0.72rem' }}>
                  {wcTempActiveList.length}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Field 2: IP Number / IP எண் * (STRICT SELECTION ONLY — NO MANUAL TYPING) */}
      <div ref={disIpSectionRef} style={{ marginBottom: '0.95rem', position: 'relative' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.65rem' }}>
          <div
            style={{
              width: '40px',
              height: '40px',
              borderRadius: '10px',
              backgroundColor: '#eff6ff',
              border: '1px solid #bfdbfe',
              color: '#1d4ed8',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginTop: '1.35rem',
              flexShrink: 0,
              fontWeight: 900,
              fontSize: '0.85rem'
            }}
          >
            🪪
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <label style={{ display: 'block', fontSize: '0.88rem', fontWeight: 800, color: '#0f172a', marginBottom: '0.35rem' }}>
              IP Number / IP எண் <span style={{ color: '#dc2626' }}>*</span>
            </label>
            <div style={{ display: 'flex', alignItems: 'stretch', gap: '0.45rem', position: 'relative' }}>
              <div
                onClick={() => {
                  if (!selectedWard) {
                    setSearchError('Please select a Ward first. / முதலில் வார்டைத் தேர்ந்தெடுக்கவும்.');
                    setIsSelectedWardListOpen(true);
                    return;
                  }
                  setSearchError('');
                  setIsSelectedWardListOpen(false);
                  setIpFourDigitSearch('');
                  setIsDropdownOpen(true);
                  setTimeout(() => {
                    if (ipFullScreenInputRef.current) ipFullScreenInputRef.current.focus();
                  }, 60);
                }}
                style={{
                  display: 'flex',
                  flex: 1,
                  minWidth: 0,
                  border: '1.5px solid #93c5fd',
                  borderRadius: '10px',
                  overflow: 'hidden',
                  backgroundColor: '#f8fafc',
                  cursor: 'pointer'
                }}
              >
                <span
                  style={{
                    padding: '0 0.7rem',
                    backgroundColor: '#e0f2fe',
                    color: '#0f172a',
                    fontWeight: 800,
                    display: 'flex',
                    alignItems: 'center',
                    borderRight: '1px solid #bae6fd',
                    fontSize: '0.92rem',
                    whiteSpace: 'nowrap'
                  }}
                >
                  {ipPrefix}
                </span>
                <input
                  type="text"
                  readOnly
                  placeholder={selectedWard ? 'Touch to Select Active Patient...' : 'Select Ward first...'}
                  value={patientData ? `${ipNumber} — ${patientData.patientName || ''}` : ipNumber}
                  onKeyDown={(e) => e.preventDefault()}
                  onPaste={(e) => e.preventDefault()}
                  onCut={(e) => e.preventDefault()}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    padding: '0.68rem 0.75rem',
                    border: 'none',
                    outline: 'none',
                    fontSize: '0.93rem',
                    fontWeight: 800,
                    color: '#0f172a',
                    backgroundColor: '#f8fafc',
                    cursor: 'pointer',
                    caretColor: 'transparent'
                  }}
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!selectedWard) {
                    setSearchError('Please select a Ward first. / முதலில் வார்டைத் தேர்ந்தெடுக்கவும்.');
                    setIsSelectedWardListOpen(true);
                    return;
                  }
                  setSearchError('');
                  setIsSelectedWardListOpen(false);
                  setIpFourDigitSearch('');
                  setIsDropdownOpen(true);
                  setTimeout(() => {
                    if (ipFullScreenInputRef.current) ipFullScreenInputRef.current.focus();
                  }, 60);
                }}
                title="Open Full-Screen Active Patients List"
                style={{
                  width: '46px',
                  backgroundColor: '#1d4ed8',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '10px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  flexShrink: 0,
                  boxShadow: '0 2px 6px rgba(29, 78, 216, 0.25)'
                }}
              >
                <Search size={20} />
              </button>
            </div>

            {patientData && (
              <div
                style={{
                  marginTop: '0.45rem',
                  fontSize: '0.82rem',
                  fontWeight: 800,
                  color: patientData.tableSource === 'TEMPORARY_ACTIVE' ? '#991b1b' : '#15803d',
                  backgroundColor: patientData.tableSource === 'TEMPORARY_ACTIVE' ? '#fef2f2' : '#f0fdf4',
                  border: `1px solid ${patientData.tableSource === 'TEMPORARY_ACTIVE' ? '#fca5a5' : '#86efac'}`,
                  borderRadius: '6px',
                  padding: '0.32rem 0.65rem',
                  display: 'inline-block'
                }}
              >
                {patientData.tableSource === 'TEMPORARY_ACTIVE'
                  ? `⚠️ Temporary Active: ${patientData.patientId} — ${patientData.patientName} (${patientData.destinationWard || patientData.wardName})`
                  : `✓ ${patientData.patientId} — ${patientData.patientName} | Ward: ${patientData.wardName} (${patientData.caseType})`}
              </div>
            )}
          </div>
        </div>
      </div>

      {searchError && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.65rem 0.85rem', backgroundColor: '#fef2f2', border: '1.5px solid #fecaca', borderRadius: '8px', color: '#dc2626', fontSize: '0.84rem', fontWeight: 700, marginBottom: '0.85rem' }}>
          <ShieldAlert size={17} style={{ flexShrink: 0 }} />
          <span>{searchError}</span>
        </div>
      )}

      {/* Field 1 & 2 (Stacked): Calendar-Only Auto-Open Discharge Date & Enter-Key Smart Time Input */}
      <div
        style={{
          marginBottom: showNextBtn ? '1.15rem' : '0.4rem',
          backgroundColor: '#ffffff',
          border: '2px solid #93c5fd',
          borderRadius: '12px',
          padding: '0.85rem 0.95rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.85rem',
          boxShadow: '0 3px 10px rgba(37, 99, 235, 0.08)'
        }}
      >
        <div>
          <label style={{ display: 'block', fontSize: '0.9rem', fontWeight: 900, color: '#0f172a', marginBottom: '0.35rem' }}>
            Discharge Date <span style={{ color: '#dc2626' }}>*</span>
          </label>
          <InstantCalendarField
            valueDmy={dischargeDate || formatIsoToDmyDash(getTodayIsoDate())}
            onChangeDmy={(nextDmy) => setDischargeDate(nextDmy)}
          />
        </div>

        <div>
          <label style={{ display: 'block', fontSize: '0.9rem', fontWeight: 900, color: '#0f172a', marginBottom: '0.35rem' }}>
            Discharge Time <span style={{ color: '#dc2626' }}>*</span>
          </label>
          <div style={{ display: 'flex', alignItems: 'center', border: dischargeTimeError ? '2px solid #dc2626' : '2px solid #2563eb', borderRadius: '10px', backgroundColor: '#ffffff', overflow: 'hidden', boxShadow: '0 2px 8px rgba(37, 99, 235, 0.14)' }}>
            <span style={{ padding: '0 0.85rem', height: '48px', background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)', color: '#ffffff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <Clock size={19} />
            </span>
            <input
              type="text"
              value={dischargeTime || ''}
              placeholder="Type e.g. 1230P or 1230A and press Enter"
              onFocus={(e) => e.target.select()}
              onChange={(e) => {
                setDischargeTimeError('');
                setDischargeTime(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  const res = parseStrictEnterTime(e.currentTarget.value);
                  if (res.valid) {
                    setDischargeTimeError('');
                    setDischargeTime(res.formatted);
                  } else {
                    setDischargeTimeError(res.error);
                  }
                }
              }}
              style={{
                flex: 1,
                minWidth: 0,
                padding: '0.65rem 0.9rem',
                border: 'none',
                outline: 'none',
                backgroundColor: '#ffffff',
                color: '#0f172a',
                fontSize: '1.06rem',
                fontWeight: 900,
                letterSpacing: '0.4px'
              }}
            />
            <span style={{ marginRight: '0.65rem', fontSize: '0.74rem', fontWeight: 800, color: '#1d4ed8', backgroundColor: '#eff6ff', border: '1px solid #bfdbfe', padding: '0.24rem 0.55rem', borderRadius: '6px', whiteSpace: 'nowrap' }}>
              Press Enter
            </span>
          </div>
          {dischargeTimeError && (
            <div style={{ marginTop: '0.35rem', color: '#dc2626', fontSize: '0.82rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '5px' }}>
              <AlertTriangle size={14} /> <span>{dischargeTimeError}</span>
            </div>
          )}
        </div>
      </div>

      {/* Mobile Slide 1 Next (2/3) Button */}
      {showNextBtn && (
        <button
          type="button"
          onClick={async () => {
            if (!patientData && ipNumber.trim()) {
              await handleFindPatient();
            }
            setDisSlideStep(2);
          }}
          style={{
            width: '100%',
            padding: '0.85rem 1.2rem',
            borderRadius: '12px',
            border: 'none',
            background: 'linear-gradient(135deg, #1d4ed8 0%, #1e40af 100%)',
            color: '#ffffff',
            fontSize: '1.05rem',
            fontWeight: 900,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.6rem',
            boxShadow: '0 4px 12px rgba(29, 78, 216, 0.3)'
          }}
        >
          <span>Next (2/3)</span>
          <span>→</span>
        </button>
      )}
    </div>
  );

  const renderDischargeStep2Card = (showNavBtns = false) => (
    <div
      style={{
        backgroundColor: '#ffffff',
        borderRadius: '14px',
        border: '1.5px solid #cbd5e1',
        boxShadow: '0 4px 14px rgba(15, 23, 42, 0.06)',
        padding: '1rem',
        marginBottom: showNavBtns ? '0' : '1.1rem'
      }}
    >
      {/* Step 2 Header Banner */}
      <div
        style={{
          background: 'linear-gradient(90deg, #dbeafe 0%, #eff6ff 100%)',
          border: '1px solid #bfdbfe',
          borderRadius: '10px',
          padding: '0.65rem 0.9rem',
          display: 'flex',
          alignItems: 'center',
          gap: '0.65rem',
          marginBottom: '0.9rem'
        }}
      >
        <div
          style={{
            width: '36px',
            height: '36px',
            borderRadius: '8px',
            backgroundColor: '#1d4ed8',
            color: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontWeight: 900,
            fontSize: '1rem',
            flexShrink: 0
          }}
        >
          📋
        </div>
        <div>
          <div style={{ fontSize: '0.98rem', fontWeight: 900, color: '#0f172a', lineHeight: 1.25 }}>
            Step 2/3 – Discharge Type
          </div>
          <div style={{ fontSize: '0.86rem', fontWeight: 800, color: '#1e3a8a' }}>
            டிஸ்சார்ஜ் வகை
          </div>
        </div>
      </div>

      <label style={{ display: 'block', fontSize: '0.88rem', fontWeight: 800, color: '#0f172a', marginBottom: '0.65rem' }}>
        Discharge Type / டிஸ்சார்ஜ் வகை <span style={{ color: '#dc2626' }}>*</span>
      </label>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem', marginBottom: showNavBtns ? '1.15rem' : '0.2rem' }}>
        {DISCHARGE_TYPE_CARDS.map((item) => {
          const isSelected = dischargeType === item.value;
          return (
            <div
              key={item.value}
              onClick={() => setDischargeType(item.value)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.8rem',
                padding: '0.8rem 0.95rem',
                borderRadius: '12px',
                border: isSelected ? '2px solid #2563eb' : '1.5px solid #cbd5e1',
                backgroundColor: isSelected ? '#dbeafe' : '#f8fafc',
                cursor: 'pointer',
                transition: 'all 0.15s ease',
                boxShadow: isSelected ? '0 2px 8px rgba(37, 99, 235, 0.15)' : 'none'
              }}
            >
              <div
                style={{
                  width: '24px',
                  height: '24px',
                  borderRadius: '50%',
                  border: isSelected ? '2.5px solid #1d4ed8' : '2px solid #64748b',
                  backgroundColor: '#ffffff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0
                }}
              >
                {isSelected && (
                  <div
                    style={{
                      width: '12px',
                      height: '12px',
                      borderRadius: '50%',
                      backgroundColor: '#1d4ed8'
                    }}
                  />
                )}
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '0.96rem', fontWeight: 900, color: '#0f172a', lineHeight: 1.25 }}>
                  {item.en}
                </div>
                <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#1e293b', marginTop: '0.12rem' }}>
                  {item.ta}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Mobile Slide 2 Previous / Next Buttons */}
      {showNavBtns && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem' }}>
          <button
            type="button"
            onClick={() => setDisSlideStep(1)}
            style={{
              padding: '0.82rem 0.75rem',
              borderRadius: '10px',
              border: '1.5px solid #94a3b8',
              backgroundColor: '#e2e8f0',
              color: '#1e293b',
              fontSize: '0.92rem',
              fontWeight: 800,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.35rem'
            }}
          >
            <span>←</span>
            <span>Previous (1/3)</span>
          </button>

          <button
            type="button"
            onClick={() => setDisSlideStep(3)}
            style={{
              padding: '0.82rem 0.75rem',
              borderRadius: '10px',
              border: 'none',
              background: 'linear-gradient(135deg, #1d4ed8 0%, #1e40af 100%)',
              color: '#ffffff',
              fontSize: '0.92rem',
              fontWeight: 900,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.35rem',
              boxShadow: '0 4px 10px rgba(29, 78, 216, 0.25)'
            }}
          >
            <span>Next (3/3)</span>
            <span>→</span>
          </button>
        </div>
      )}
    </div>
  );

  const renderDischargeStep3Card = (showPrevBtn = false) => {
    const summaryIp = patientData?.ipNumber || (ipNumber ? `${ipPrefix}${ipNumber}` : '--');
    const summaryWard = patientData?.wardName || (selectedWard && selectedWard !== 'All Ward' ? selectedWard : '--');
    const summaryDate = dischargeDate || '--';
    const summaryTime = dischargeTime || '--';
    const summaryType = dischargeType || 'Normal Discharge';

    return (
      <div
        style={{
          backgroundColor: '#ffffff',
          borderRadius: '14px',
          border: '1.5px solid #cbd5e1',
          boxShadow: '0 4px 14px rgba(15, 23, 42, 0.06)',
          padding: '1rem'
        }}
      >
        {/* Step 3 Header Banner */}
        <div
          style={{
            background: 'linear-gradient(90deg, #dcfce7 0%, #f0fdf4 100%)',
            border: '1px solid #86efac',
            borderRadius: '10px',
            padding: '0.65rem 0.9rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.65rem',
            marginBottom: '0.95rem'
          }}
        >
          <div
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '50%',
              backgroundColor: '#16a34a',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 900,
              fontSize: '1.1rem',
              flexShrink: 0
            }}
          >
            ✓
          </div>
          <div>
            <div style={{ fontSize: '0.98rem', fontWeight: 900, color: '#0f172a', lineHeight: 1.25 }}>
              Step 3/3 – Confirm & Save
            </div>
            <div style={{ fontSize: '0.86rem', fontWeight: 800, color: '#14532d' }}>
              உறுதி & சேமி
            </div>
          </div>
        </div>

        {/* Light Green Summary Card */}
        <div
          style={{
            backgroundColor: '#ecfdf5',
            border: '1.5px solid #86efac',
            borderRadius: '12px',
            padding: '0.95rem 1rem',
            marginBottom: '0.95rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.55rem'
          }}
        >
          <div style={{ display: 'grid', gridTemplateColumns: '26px 115px 12px 1fr', alignItems: 'center', fontSize: '0.92rem' }}>
            <span>🛏️</span>
            <span style={{ fontWeight: 800, color: '#0f172a' }}>IP Number</span>
            <span style={{ fontWeight: 800, color: '#0f172a' }}>:</span>
            <span style={{ fontWeight: 900, color: '#0f172a' }}>{summaryIp}</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '26px 115px 12px 1fr', alignItems: 'center', fontSize: '0.92rem' }}>
            <span>🏥</span>
            <span style={{ fontWeight: 800, color: '#0f172a' }}>Ward</span>
            <span style={{ fontWeight: 800, color: '#0f172a' }}>:</span>
            <span style={{ fontWeight: 900, color: '#0f172a' }}>{summaryWard}</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '26px 115px 12px 1fr', alignItems: 'center', fontSize: '0.92rem' }}>
            <span>📅</span>
            <span style={{ fontWeight: 800, color: '#0f172a' }}>Discharge Date</span>
            <span style={{ fontWeight: 800, color: '#0f172a' }}>:</span>
            <span style={{ fontWeight: 900, color: '#0f172a' }}>{summaryDate}</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '26px 115px 12px 1fr', alignItems: 'center', fontSize: '0.92rem' }}>
            <span>🕒</span>
            <span style={{ fontWeight: 800, color: '#0f172a' }}>Discharge Time</span>
            <span style={{ fontWeight: 800, color: '#0f172a' }}>:</span>
            <span style={{ fontWeight: 900, color: '#0f172a' }}>{summaryTime}</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '26px 115px 12px 1fr', alignItems: 'center', fontSize: '0.92rem' }}>
            <span>📋</span>
            <span style={{ fontWeight: 800, color: '#0f172a' }}>Discharge Type</span>
            <span style={{ fontWeight: 800, color: '#0f172a' }}>:</span>
            <span style={{ fontWeight: 900, color: '#15803d' }}>{summaryType}</span>
          </div>
        </div>

        {/* Confirmation Checkbox */}
        <label
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: '0.65rem',
            cursor: 'pointer',
            marginBottom: '1rem',
            padding: '0.35rem 0.2rem'
          }}
        >
          <input
            type="checkbox"
            checked={disConfirmChecked}
            onChange={(e) => setDisConfirmChecked(e.target.checked)}
            style={{
              width: '20px',
              height: '20px',
              marginTop: '0.15rem',
              accentColor: '#1d4ed8',
              cursor: 'pointer',
              flexShrink: 0
            }}
          />
          <div style={{ fontSize: '0.84rem', lineHeight: 1.4, color: '#0f172a', fontWeight: 700 }}>
            <div>I confirm the above details are correct.</div>
            <div style={{ color: '#334155', fontWeight: 700 }}>
              மேலுள்ள விவரங்கள் சரியானவை என்பதை உறுதி செய்கிறேன்.
            </div>
          </div>
        </label>

        {/* Save / சேமி Button */}
        <button
          id="confirmDischargeButton"
          type="button"
          onClick={handleSaveDischargeDirectly}
          disabled={isSubmitting}
          style={{
            width: '100%',
            padding: '0.88rem 1rem',
            borderRadius: '10px',
            border: '2px solid #15803d',
            background: 'linear-gradient(135deg, #16a34a 0%, #15803d 100%)',
            color: '#ffffff',
            fontSize: '1.05rem',
            fontWeight: 900,
            cursor: isSubmitting ? 'not-allowed' : 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.55rem',
            marginBottom: '0.65rem',
            boxShadow: '0 4px 12px rgba(22, 163, 74, 0.3)'
          }}
        >
          <Save size={20} />
          <span>{isSubmitting ? 'Saving...' : 'Save / சேமி'}</span>
        </button>

        {/* Cancel / ரத்து Button */}
        <button
          type="button"
          onClick={handleResetForm}
          style={{
            width: '100%',
            padding: '0.78rem 1rem',
            borderRadius: '10px',
            border: '2px solid #dc2626',
            backgroundColor: '#ffffff',
            color: '#dc2626',
            fontSize: '1rem',
            fontWeight: 900,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.45rem',
            marginBottom: showPrevBtn ? '0.75rem' : '0'
          }}
        >
          <X size={20} />
          <span>Cancel / ரத்து</span>
        </button>

        {/* Previous (2/3) Button for Mobile Slide 3 */}
        {showPrevBtn && (
          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <button
              type="button"
              onClick={() => setDisSlideStep(2)}
              style={{
                padding: '0.68rem 1.35rem',
                borderRadius: '10px',
                border: '1.5px solid #94a3b8',
                backgroundColor: '#e2e8f0',
                color: '#1e293b',
                fontSize: '0.9rem',
                fontWeight: 800,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem'
              }}
            >
              <span>←</span>
              <span>Previous (2/3)</span>
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="gh-discharge-standalone-root" style={{ minHeight: '100vh', width: '100%', maxWidth: '100vw', overflowX: 'hidden', backgroundColor: '#eef2f6', display: 'flex', flexDirection: 'column', fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif', boxSizing: 'border-box' }}>
      <style>{`
        .gh-wc-dest-mobile-backdrop {
          display: none;
        }
        .gh-wc-dest-mobile-subtitle {
          display: none;
        }
        @media (max-width: 768px) {
          .gh-discharge-main {
            padding: 0.65rem 0.5rem 1.75rem 0.5rem !important;
          }
          .gh-listbox-dropdown {
            left: 0 !important;
            right: 0 !important;
            max-height: min(52vh, 270px) !important;
          }
          .gh-wc-dest-mobile-backdrop {
            display: block !important;
            position: fixed !important;
            inset: 0 !important;
            background-color: rgba(15, 23, 42, 0.42) !important;
            z-index: 9990 !important;
          }
          .gh-wc-dest-mobile-subtitle {
            display: flex !important;
            align-items: center !important;
            justify-content: space-between !important;
            padding: 0.55rem 0.9rem !important;
            background-color: #f0fdf4 !important;
            border-bottom: 1.5px solid #bbf7d0 !important;
            font-size: 0.86rem !important;
            font-weight: 800 !important;
            color: #14532d !important;
          }
          .gh-wc-dest-dropdown {
            position: fixed !important;
            top: 12px !important;
            left: 10px !important;
            right: 10px !important;
            width: auto !important;
            max-height: calc(100vh - 28px) !important;
            max-height: calc(100dvh - 28px) !important;
            z-index: 9995 !important;
            border-radius: 12px !important;
            border: 2.5px solid #16a34a !important;
            box-shadow: 0 20px 38px rgba(15, 23, 42, 0.35) !important;
          }
        }
      `}</style>
      
      {/* ─────────────────────────────────────────────────────────────
          1. MODERN BLUE ANDROID APP TOP HEADER
             (Discharge / Ward Change (Discharge Only Access) buttons REMOVED per Screenshot 1)
          ───────────────────────────────────────────────────────────── */}
      <header
        style={{
          background: 'linear-gradient(90deg, #003b8e 0%, #0055b8 100%)',
          color: '#ffffff',
          padding: '0.65rem 1rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          boxShadow: '0 3px 10px rgba(0, 34, 85, 0.25)',
          gap: '0.6rem',
          position: 'sticky',
          top: 0,
          zIndex: 100
        }}
      >
        {/* Left: Back Arrow + TN Emblem + Hospital Title */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', minWidth: 0 }}>
          <button
            type="button"
            onClick={() => navigate('/departments')}
            title="Back to Main Departments"
            style={{
              background: 'rgba(255, 255, 255, 0.14)',
              border: '1px solid rgba(255, 255, 255, 0.28)',
              color: '#ffffff',
              width: '36px',
              height: '36px',
              borderRadius: '10px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              fontSize: '1.15rem',
              fontWeight: 900,
              flexShrink: 0
            }}
          >
            ←
          </button>

          <img
            src={tnLogo}
            alt="TN Emblem"
            style={{ width: '40px', height: '40px', borderRadius: '50%', backgroundColor: '#ffffff', padding: '2px', objectFit: 'contain', flexShrink: 0 }}
            onError={(e) => { e.target.src = '/new_logo.jpg'; }}
          />

          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '0.96rem', fontWeight: 900, color: '#ffffff', lineHeight: 1.2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              Government Hospital,
            </div>
            <div style={{ fontSize: '0.92rem', fontWeight: 800, color: '#ffffff', lineHeight: 1.2 }}>
              Virudhachalam
            </div>
            <div style={{ fontSize: '0.74rem', fontWeight: 600, color: '#dbeafe', lineHeight: 1.15 }}>
              Cuddalore District
            </div>
          </div>
        </div>

        {/* Right: Current Module Badge + Overflow Menu (⋮) */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexShrink: 0, position: 'relative' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              paddingLeft: '0.65rem',
              borderLeft: '1.5px solid rgba(255, 255, 255, 0.3)'
            }}
          >
            <div
              style={{
                width: '34px',
                height: '34px',
                borderRadius: '50%',
                backgroundColor: '#ffffff',
                color: '#004aad',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}
            >
              <Bed size={18} />
            </div>
            <div style={{ textAlign: 'left', lineHeight: 1.2 }}>
              <div style={{ fontSize: '0.84rem', fontWeight: 900, color: '#ffffff' }}>
                {activeMode === 'WARD_CHANGE' ? 'Ward Change' : 'Patient Discharge'}
              </div>
              <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#fde047' }}>
                {activeMode === 'WARD_CHANGE' ? '(Transfer Patient)' : '(நோயாளர் டிஸ்சார்ஜ்)'}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowTopOverflowMenu(prev => !prev)}
            title="More options"
            style={{
              background: 'none',
              border: 'none',
              color: '#ffffff',
              fontSize: '1.35rem',
              fontWeight: 900,
              cursor: 'pointer',
              padding: '0.2rem 0.35rem',
              lineHeight: 1
            }}
          >
            ⋮
          </button>

          {showTopOverflowMenu && (
            <div
              style={{
                position: 'absolute',
                top: 'calc(100% + 8px)',
                right: 0,
                backgroundColor: '#ffffff',
                color: '#0f172a',
                borderRadius: '12px',
                border: '1.5px solid #cbd5e1',
                boxShadow: '0 12px 28px rgba(15, 23, 42, 0.25)',
                minWidth: '220px',
                zIndex: 200,
                overflow: 'hidden'
              }}
            >
              <button
                type="button"
                onClick={() => {
                  setShowTopOverflowMenu(false);
                  navigate('/departments');
                }}
                style={{
                  width: '100%',
                  padding: '0.7rem 1rem',
                  border: 'none',
                  borderBottom: '1px solid #f1f5f9',
                  backgroundColor: '#ffffff',
                  color: '#0f172a',
                  fontSize: '0.86rem',
                  fontWeight: 800,
                  textAlign: 'left',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem'
                }}
              >
                <span>🏠</span>
                <span>Main Departments Menu</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowTopOverflowMenu(false);
                  setIsMobileView(prev => !prev);
                }}
                style={{
                  width: '100%',
                  padding: '0.7rem 1rem',
                  border: 'none',
                  borderBottom: '1px solid #f1f5f9',
                  backgroundColor: '#ffffff',
                  color: '#1d4ed8',
                  fontSize: '0.86rem',
                  fontWeight: 800,
                  textAlign: 'left',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem'
                }}
              >
                <span>{isMobileView ? '🖥️' : '📱'}</span>
                <span>{isMobileView ? 'Switch to Computer Mode (1/1)' : 'Switch to Mobile Slide Mode (1/3)'}</span>
              </button>

              {activeMode === 'WARD_CHANGE' && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setShowTopOverflowMenu(false);
                      handleOpenTemporaryActiveModal();
                    }}
                    style={{
                      width: '100%',
                      padding: '0.7rem 1rem',
                      border: 'none',
                      borderBottom: '1px solid #f1f5f9',
                      backgroundColor: '#fffbeb',
                      color: '#92400e',
                      fontSize: '0.84rem',
                      fontWeight: 800,
                      textAlign: 'left',
                      cursor: 'pointer'
                    }}
                  >
                    ⏱️ Temporary Active Patients ({tempActivePatientCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowTopOverflowMenu(false);
                      handleOpenTransferHistory();
                    }}
                    style={{
                      width: '100%',
                      padding: '0.7rem 1rem',
                      border: 'none',
                      borderBottom: '1px solid #f1f5f9',
                      backgroundColor: '#ffffff',
                      color: '#0f172a',
                      fontSize: '0.84rem',
                      fontWeight: 800,
                      textAlign: 'left',
                      cursor: 'pointer'
                    }}
                  >
                    📜 Transfer History
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => {
                  setShowTopOverflowMenu(false);
                  handleLogout();
                }}
                style={{
                  width: '100%',
                  padding: '0.7rem 1rem',
                  border: 'none',
                  backgroundColor: '#fef2f2',
                  color: '#dc2626',
                  fontSize: '0.86rem',
                  fontWeight: 800,
                  textAlign: 'left',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem'
                }}
              >
                <LogOut size={16} />
                <span>Logout</span>
              </button>
            </div>
          )}
        </div>
      </header>

      {/* ─────────────────────────────────────────────────────────────
          2. MUTUALLY EXCLUSIVE MAIN CONTENT BODY
          ───────────────────────────────────────────────────────────── */}
      <main className="gh-discharge-main" style={{ flex: 1, padding: '0.85rem 0.75rem 2rem 0.75rem', display: 'flex', justifyContent: 'center', alignItems: 'flex-start', boxSizing: 'border-box', width: '100%' }}>
        
        {/* =============================================================
            VIEW A: WARD CHANGES WINDOW (Rendered ONLY when activeMode === 'WARD_CHANGE')
            ============================================================= */}
        {activeMode === 'WARD_CHANGE' && (
          <div
            ref={wcCardTopRef}
            style={{
              width: '100%',
              maxWidth: isMobileView ? '540px' : '920px',
              backgroundColor: '#f8fafc',
              borderRadius: '18px',
              border: '1.5px solid #cbd5e1',
              boxShadow: '0 10px 28px rgba(15, 23, 42, 0.1)',
              padding: isMobileView ? '0.85rem' : '1.2rem',
              boxSizing: 'border-box'
            }}
          >
            {/* Top Banner: Ward Change / வார்டு மாற்றம் (In-Patient Inter-Ward Transfer) + Dual Mode Tick Box Selector */}
            <div
              style={{
                background: 'linear-gradient(180deg, #dbeafe 0%, #bfdbfe 100%)',
                border: '1.5px solid #93c5fd',
                borderRadius: '14px',
                padding: '0.7rem 1rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '0.75rem',
                marginBottom: '0.9rem',
                boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.7)'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.2rem', color: '#003b8e', fontWeight: 900, fontSize: '1.35rem', flexShrink: 0 }}>
                  <span>🛏️</span>
                  <span style={{ color: '#ec4899', fontSize: '1.1rem' }}>➔</span>
                  <span>🛏️</span>
                </div>
                <div style={{ textAlign: 'left' }}>
                  <h2 style={{ margin: 0, fontSize: '1.12rem', fontWeight: 900, color: '#0f172a', lineHeight: 1.25 }}>
                    Ward Change / வார்டு மாற்றம்
                  </h2>
                  <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#1e3a8a', marginTop: '0.1rem' }}>
                    In-Patient Inter-Ward Transfer
                  </div>
                </div>
              </div>

              {/* Dual Mode Tick Box Selector: [☑ 📱 Mobile Mode (1/3)] | [☑ 🖥️ Computer Mode – (1/1)] */}
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'stretch',
                  border: '1.5px solid #60a5fa',
                  borderRadius: '12px',
                  backgroundColor: 'rgba(255, 255, 255, 0.65)',
                  overflow: 'hidden',
                  flexWrap: 'wrap'
                }}
              >
                <label
                  onClick={() => setIsMobileView(true)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.55rem',
                    padding: '0.42rem 0.75rem',
                    borderRight: '1.5px solid #93c5fd',
                    backgroundColor: isMobileView ? 'rgba(219, 234, 254, 0.85)' : 'transparent',
                    cursor: 'pointer',
                    userSelect: 'none'
                  }}
                >
                  <input
                    type="checkbox"
                    checked={isMobileView}
                    onChange={() => setIsMobileView(true)}
                    style={{
                      width: '20px',
                      height: '20px',
                      accentColor: '#1d4ed8',
                      cursor: 'pointer',
                      margin: 0,
                      flexShrink: 0
                    }}
                  />
                  <span
                    style={{
                      backgroundColor: '#ffffff',
                      color: '#1d4ed8',
                      border: isMobileView ? '1.5px solid #2563eb' : '1px solid #93c5fd',
                      borderRadius: '8px',
                      padding: '0.3rem 0.7rem',
                      fontSize: '0.78rem',
                      fontWeight: 900,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      whiteSpace: 'nowrap',
                      boxShadow: isMobileView ? '0 2px 6px rgba(37, 99, 235, 0.18)' : 'none'
                    }}
                  >
                    <span>📱</span>
                    <span>Mobile Mode ({wcActiveStep}/3)</span>
                  </span>
                </label>

                <label
                  onClick={() => setIsMobileView(false)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.55rem',
                    padding: '0.42rem 0.75rem',
                    backgroundColor: !isMobileView ? 'rgba(243, 232, 255, 0.85)' : 'transparent',
                    cursor: 'pointer',
                    userSelect: 'none'
                  }}
                >
                  <input
                    type="checkbox"
                    checked={!isMobileView}
                    onChange={() => setIsMobileView(false)}
                    style={{
                      width: '20px',
                      height: '20px',
                      accentColor: '#7e22ce',
                      cursor: 'pointer',
                      margin: 0,
                      flexShrink: 0
                    }}
                  />
                  <span
                    style={{
                      backgroundColor: '#f3e8ff',
                      color: '#6b21a8',
                      border: !isMobileView ? '1.5px solid #7e22ce' : '1px solid #d8b4fe',
                      borderRadius: '8px',
                      padding: '0.3rem 0.7rem',
                      fontSize: '0.78rem',
                      fontWeight: 900,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      whiteSpace: 'nowrap',
                      boxShadow: !isMobileView ? '0 2px 6px rgba(126, 34, 206, 0.18)' : 'none'
                    }}
                  >
                    <span>🖥️</span>
                    <span>Computer Mode – (1/1)</span>
                  </span>
                </label>
              </div>
            </div>

            {/* 3-Step Horizontal Progress Stepper: 1/3 — 2/3 — 3/3 */}
            <div style={{ padding: '0.2rem 0.35rem 0.85rem 0.35rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', position: 'relative' }}>
                <div
                  style={{
                    position: 'absolute',
                    top: '20px',
                    left: '16%',
                    right: '16%',
                    height: '4px',
                    backgroundColor: '#cbd5e1',
                    zIndex: 0
                  }}
                />
                <div
                  style={{
                    position: 'absolute',
                    top: '20px',
                    left: '16%',
                    width: wcActiveStep === 1 ? '18%' : wcActiveStep === 2 ? '42%' : '68%',
                    height: '4px',
                    backgroundColor: '#1d4ed8',
                    zIndex: 0,
                    transition: 'width 0.25s ease'
                  }}
                />

                {[
                  { step: 1, badge: '1/3', en: 'Patient Details', ta: '(நோயாளர் விவரம்)' },
                  { step: 2, badge: '2/3', en: 'Transfer Ward', ta: '(மாற்ற வேண்டிய வார்டு)' },
                  { step: 3, badge: '3/3', en: 'Confirm & Save', ta: '(உறுதி & சேமி)' }
                ].map((st) => {
                  const isActive = wcActiveStep >= st.step;
                  return (
                    <div
                      key={st.step}
                      onClick={() => setWcActiveStep(st.step)}
                      style={{
                        zIndex: 1,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        cursor: 'pointer',
                        width: '33%'
                      }}
                    >
                      <div
                        style={{
                          width: '42px',
                          height: '42px',
                          borderRadius: '50%',
                          backgroundColor: isActive ? '#0055b8' : '#f1f5f9',
                          color: isActive ? '#ffffff' : '#0f172a',
                          border: isActive ? '2.5px solid #003b8e' : '2px solid #94a3b8',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontWeight: 900,
                          fontSize: '0.9rem',
                          boxShadow: isActive ? '0 3px 8px rgba(0, 85, 184, 0.3)' : 'none'
                        }}
                      >
                        {st.badge}
                      </div>
                      <div style={{ marginTop: '0.35rem', fontSize: '0.78rem', fontWeight: 800, color: '#0f172a', textAlign: 'center', lineHeight: 1.2 }}>
                        {st.en}
                      </div>
                      <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#334155', textAlign: 'center', lineHeight: 1.2 }}>
                        {st.ta}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Error Banner */}
            {wcError && (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.6rem', padding: '0.7rem 0.9rem', backgroundColor: '#fef2f2', border: '1.5px solid #fecaca', borderRadius: '10px', color: '#dc2626', fontSize: '0.84rem', fontWeight: 700, marginBottom: '0.85rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                  <ShieldAlert size={18} style={{ flexShrink: 0 }} />
                  <span>{wcError}</span>
                </div>
              </div>
            )}

            {/* Success Banner */}
            {wcSuccessMsg && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', padding: '0.7rem 0.9rem', backgroundColor: '#f0fdf4', border: '1.5px solid #86efac', borderRadius: '10px', color: '#15803d', fontSize: '0.84rem', fontWeight: 800, marginBottom: '0.85rem' }}>
                <CheckCircle2 size={18} style={{ flexShrink: 0 }} />
                <span>{wcSuccessMsg}</span>
              </div>
            )}

            {/* ─────────────────────────────────────────────────────────
                STEP 1/3 CARD: Patient Details / நோயாளர் விவரம்
                ───────────────────────────────────────────────────────── */}
            <div
              ref={wcStepASectionRef}
              onClick={() => setWcActiveStep(1)}
              style={{
                backgroundColor: '#ffffff',
                borderRadius: '14px',
                border: wcActiveStep === 1 ? '2px solid #93c5fd' : '1.5px solid #cbd5e1',
                boxShadow: '0 3px 10px rgba(15, 23, 42, 0.05)',
                padding: '0.75rem',
                marginBottom: '0.85rem'
              }}
            >
              {/* Card Header Ribbon */}
              <div
                style={{
                  background: 'linear-gradient(90deg, #dbeafe 0%, #eff6ff 100%)',
                  borderRadius: '10px',
                  padding: '0.42rem 0.65rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.55rem',
                  marginBottom: '0.8rem'
                }}
              >
                <span
                  style={{
                    backgroundColor: '#004aad',
                    color: '#ffffff',
                    fontWeight: 900,
                    fontSize: '0.84rem',
                    padding: '0.25rem 0.65rem',
                    borderRadius: '8px',
                    whiteSpace: 'nowrap'
                  }}
                >
                  Step 1/3
                </span>
                <span style={{ fontSize: '1.05rem' }}>👥</span>
                <span style={{ fontSize: '0.92rem', fontWeight: 900, color: '#0f172a' }}>
                  Patient Details / நோயாளர் விவரம்
                </span>
              </div>

              {/* Row 1: IP Number / IP எண் * */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', marginBottom: '0.75rem', flexWrap: 'wrap', position: 'relative' }}>
                <div
                  style={{
                    width: '38px',
                    height: '38px',
                    borderRadius: '8px',
                    backgroundColor: '#eff6ff',
                    border: '1px solid #bfdbfe',
                    color: '#004aad',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    fontSize: '1.05rem'
                  }}
                >
                  🪪
                </div>
                <label htmlFor="wardChangeIpInput" style={{ width: '98px', fontSize: '0.82rem', fontWeight: 900, color: '#0f172a', lineHeight: 1.25, flexShrink: 0 }}>
                  IP Number /<br />
                  IP எண் <span style={{ color: '#dc2626' }}>*</span>
                </label>

                <div style={{ display: 'flex', flex: 1, minWidth: '210px', gap: '0.4rem', alignItems: 'stretch', position: 'relative' }}>
                  <div
                    style={{
                      display: 'flex',
                      flex: 1,
                      minWidth: 0,
                      border: '1.5px solid #94a3b8',
                      borderRadius: '8px',
                      overflow: 'hidden',
                      backgroundColor: '#ffffff'
                    }}
                  >
                    <span
                      style={{
                        padding: '0 0.55rem',
                        backgroundColor: '#dbeafe',
                        color: '#0f172a',
                        fontWeight: 800,
                        display: 'flex',
                        alignItems: 'center',
                        borderRight: '1px solid #93c5fd',
                        fontSize: '0.86rem',
                        whiteSpace: 'nowrap'
                      }}
                    >
                      {ipPrefix}
                    </span>
                    <input
                      id="wardChangeIpInput"
                      ref={wcIpInputRef}
                      type="text"
                      placeholder="IP No... (Press Enter)"
                      value={wcIpNumber}
                      onChange={(e) => {
                        const nextVal = e.target.value.replace(/\D/g, '');
                        setWcIpNumber(nextVal);
                        setWcError('');
                        setWcDestDropdownOpen(false);
                        setWcIsIpDropdownOpen(true);
                      }}
                      onClick={() => {
                        setWcDestDropdownOpen(false);
                        if (!wcPatient) setWcIsIpDropdownOpen(true);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleWardChangeLookup(e);
                          setWcActiveStep(2);
                        }
                      }}
                      autoComplete="off"
                      style={{
                        flex: 1,
                        minWidth: 0,
                        padding: '0.55rem 0.6rem',
                        border: 'none',
                        outline: 'none',
                        fontSize: '0.88rem',
                        fontWeight: 800,
                        color: '#0f172a'
                      }}
                    />
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      handleWardChangeLookup(e);
                      setWcActiveStep(2);
                    }}
                    disabled={wcIsSearchingIp}
                    style={{
                      background: 'linear-gradient(135deg, #0055b8 0%, #003b8e 100%)',
                      color: '#ffffff',
                      border: 'none',
                      borderRadius: '8px',
                      padding: '0.4rem 0.65rem',
                      fontSize: '0.76rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.3rem',
                      lineHeight: 1.15,
                      flexShrink: 0
                    }}
                  >
                    <Search size={15} />
                    <span style={{ textAlign: 'left' }}>
                      Enter /<br />Lookup
                    </span>
                  </button>

                  {/* Autocomplete Dropdown for Matching Patients */}
                  {wcIsIpDropdownOpen && wcIpNumber.trim().length > 0 && filteredWardChangeIpSuggestions.length > 0 && (
                    <div
                      className="gh-listbox-dropdown"
                      style={{
                        position: 'absolute',
                        top: 'calc(100% + 4px)',
                        left: 0,
                        right: 0,
                        zIndex: 95,
                        backgroundColor: '#ffffff',
                        border: '2px solid #0055b8',
                        borderRadius: '8px',
                        boxShadow: '0 12px 24px rgba(15, 23, 42, 0.2)',
                        maxHeight: '210px',
                        overflowY: 'auto'
                      }}
                    >
                      {filteredWardChangeIpSuggestions.map((p, idx) => {
                        const pid = p.patientId || p.ipNumber || '';
                        const isTemp = p.tableSource === 'TEMPORARY_ACTIVE';
                        const displayWard = getDisplayWardByRecordSource(p);
                        return (
                          <div
                            key={`${pid}_${idx}`}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => {
                              setWcIsIpDropdownOpen(false);
                              handleWardChangeLookup(null, p);
                              setWcActiveStep(2);
                            }}
                            style={{
                              padding: '0.55rem 0.75rem',
                              cursor: 'pointer',
                              borderBottom: '1px solid #f1f5f9',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: '0.4rem',
                              fontSize: '0.84rem',
                              backgroundColor: isTemp ? '#fffbeb' : '#ffffff'
                            }}
                          >
                            <div style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              <strong style={{ color: '#004aad', fontFamily: 'monospace' }}>{pid}</strong>
                              {' — '}
                              <strong style={{ color: '#0f172a' }}>{p.patientName}</strong>
                            </div>
                            <span style={{ fontSize: '0.75rem', fontWeight: 800, color: '#15803d', flexShrink: 0 }}>
                              {displayWard}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Row 2: Current Ward / தற்போதைய வார்டு (Auto-filled when IP Number is entered) */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
                <div
                  style={{
                    width: '38px',
                    height: '38px',
                    borderRadius: '8px',
                    backgroundColor: '#eff6ff',
                    border: '1px solid #bfdbfe',
                    color: '#004aad',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0
                  }}
                >
                  <Bed size={19} />
                </div>
                <label style={{ width: '98px', fontSize: '0.8rem', fontWeight: 900, color: '#0f172a', lineHeight: 1.25, flexShrink: 0 }}>
                  Current Ward /<br />
                  தற்போதைய வார்டு
                </label>

                <input
                  type="text"
                  value={wcCurrentWard}
                  placeholder="Auto-filled when IP Number is entered"
                  readOnly
                  style={{
                    flex: 1,
                    minWidth: '190px',
                    padding: '0.58rem 0.75rem',
                    borderRadius: '8px',
                    border: '2px solid #dc2626',
                    fontSize: '0.86rem',
                    fontWeight: 800,
                    backgroundColor: '#f1f5f9',
                    color: wcCurrentWard ? '#0f172a' : '#64748b',
                    boxSizing: 'border-box'
                  }}
                />
              </div>
            </div>

            {/* ─────────────────────────────────────────────────────────
                STEP 2/3 CARD: Ward to be Transferred / மாற்ற வேண்டிய வார்டு
                ───────────────────────────────────────────────────────── */}
            <div
              ref={wcStepBSectionRef}
              onClick={() => setWcActiveStep(2)}
              style={{
                backgroundColor: '#ffffff',
                borderRadius: '14px',
                border: wcActiveStep === 2 ? '2px solid #93c5fd' : '1.5px solid #cbd5e1',
                boxShadow: '0 3px 10px rgba(15, 23, 42, 0.05)',
                padding: '0.75rem',
                marginBottom: '0.85rem',
                position: 'relative'
              }}
            >
              {/* Card Header Ribbon */}
              <div
                style={{
                  background: 'linear-gradient(90deg, #dbeafe 0%, #eff6ff 100%)',
                  borderRadius: '10px',
                  padding: '0.42rem 0.65rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.55rem',
                  marginBottom: '0.8rem'
                }}
              >
                <span
                  style={{
                    backgroundColor: '#004aad',
                    color: '#ffffff',
                    fontWeight: 900,
                    fontSize: '0.84rem',
                    padding: '0.25rem 0.65rem',
                    borderRadius: '8px',
                    whiteSpace: 'nowrap'
                  }}
                >
                  Step 2/3
                </span>
                <span style={{ fontSize: '1.05rem' }}>🏥</span>
                <span style={{ fontSize: '0.88rem', fontWeight: 900, color: '#0f172a' }}>
                  Ward to be Transferred / மாற்ற வேண்டிய வார்டு
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
                <div
                  style={{
                    width: '38px',
                    height: '38px',
                    borderRadius: '8px',
                    backgroundColor: '#eff6ff',
                    border: '1px solid #bfdbfe',
                    color: '#004aad',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0
                  }}
                >
                  <ArrowRightLeft size={18} />
                </div>
                <label style={{ width: '105px', fontSize: '0.78rem', fontWeight: 900, color: '#0f172a', lineHeight: 1.25, flexShrink: 0 }}>
                  Ward to be<br />
                  Transferred To /<br />
                  மாற்ற வேண்டிய<br />
                  வார்டு <span style={{ color: '#dc2626' }}>*</span>
                </label>

                <div style={{ flex: 1, minWidth: '190px', position: 'relative' }}>
                  <div
                    ref={wcDestTriggerRef}
                    tabIndex={0}
                    role="combobox"
                    aria-expanded={wcDestDropdownOpen}
                    onClick={() => {
                      setWcIsIpDropdownOpen(false);
                      setWcDestDropdownOpen(prev => !prev);
                    }}
                    onKeyDown={handleDestWardKeyDown}
                    style={{
                      width: '100%',
                      padding: '0.62rem 0.8rem',
                      borderRadius: '8px',
                      border: '2px solid #dc2626',
                      fontSize: '0.88rem',
                      fontWeight: 800,
                      backgroundColor: '#ffffff',
                      color: wcDestinationWard ? '#0f172a' : '#475569',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      boxSizing: 'border-box'
                    }}
                  >
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {wcDestinationWard || '-- Select Destination Ward --'}
                    </span>
                    {wcDestDropdownOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                  </div>

                  {wcDestDropdownOpen && (
                    <>
                      <div
                        className="gh-wc-dest-mobile-backdrop"
                        onClick={(e) => {
                          e.stopPropagation();
                          setWcDestDropdownOpen(false);
                        }}
                      />
                      <div
                        ref={wcDestListRef}
                        className="gh-wc-dest-dropdown"
                        style={{
                          position: 'absolute',
                          top: '44px',
                          left: 0,
                          right: 0,
                          zIndex: 90,
                          backgroundColor: '#ffffff',
                          border: '2px solid #16a34a',
                          borderRadius: '8px',
                          boxShadow: '0 14px 28px -4px rgba(0, 0, 0, 0.22)',
                          maxHeight: '300px',
                          overflowY: 'auto'
                        }}
                      >
                        <div style={{ position: 'sticky', top: 0, zIndex: 4, backgroundColor: '#15803d', color: '#ffffff', padding: '0.48rem 0.85rem', fontSize: '0.78rem', fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                          <span>SELECT DESTINATION WARD</span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setWcDestDropdownOpen(false);
                            }}
                            style={{ background: 'none', border: 'none', color: '#ffffff', fontWeight: 800, fontSize: '0.78rem', cursor: 'pointer' }}
                          >
                            Close ✕
                          </button>
                        </div>

                        {destinationWardOptions.map((wObj, idx) => {
                          const isTempOption = wObj.wardId === 'WARD_TEMP_ACTIVE';
                          const isCurrentWard = wcPatient && (
                            isTempOption
                              ? wcPatient.isExplicitlyTemp
                              : (!wcPatient.isFromTemporaryTable && wObj.wardId === wcPatient.currentWardId)
                          );
                          const isHighlighted = idx === wcDestHighlightIdx;
                          const isSelected = wcDestinationWard === wObj.wardName;

                          return (
                            <div
                              key={wObj.wardId}
                              data-dest-ward-idx={idx}
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => {
                                if (isCurrentWard) {
                                  setWcError(`Patient is already admitted in "${wObj.wardName}". Please choose a different ward.`);
                                  return;
                                }
                                setWcError('');
                                setWcDestinationWard(wObj.wardName);
                                setWcDestHighlightIdx(idx);
                                setWcDestDropdownOpen(false);
                                setWcActiveStep(3);
                                setTimeout(() => {
                                  if (wcSaveBtnRef.current) wcSaveBtnRef.current.focus({ preventScroll: true });
                                }, 40);
                              }}
                              onMouseEnter={() => setWcDestHighlightIdx(idx)}
                              style={{
                                padding: '0.65rem 0.9rem',
                                cursor: isCurrentWard ? 'not-allowed' : 'pointer',
                                borderBottom: '1px solid #f1f5f9',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                fontSize: '0.92rem',
                                fontWeight: isHighlighted || isSelected ? 800 : 700,
                                backgroundColor: isHighlighted ? '#dcfce7' : isSelected ? '#f0fdf4' : '#ffffff',
                                color: isCurrentWard ? '#94a3b8' : '#0f172a'
                              }}
                            >
                              <span>{wObj.wardName}</span>
                              {isCurrentWard && (
                                <span style={{ fontSize: '0.7rem', fontWeight: 800, color: '#dc2626', backgroundColor: '#fef2f2', padding: '0.1rem 0.45rem', borderRadius: '4px' }}>
                                  Current Ward
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* ─────────────────────────────────────────────────────────
                STEP 3/3 CARD: Confirm & Save / உறுதி & சேமி
                ───────────────────────────────────────────────────────── */}
            <div
              onClick={() => setWcActiveStep(3)}
              style={{
                backgroundColor: '#ffffff',
                borderRadius: '14px',
                border: wcActiveStep === 3 ? '2px solid #86efac' : '1.5px solid #cbd5e1',
                boxShadow: '0 3px 10px rgba(15, 23, 42, 0.05)',
                padding: '0.75rem',
                marginBottom: '0.85rem'
              }}
            >
              {/* Card Header Ribbon */}
              <div
                style={{
                  background: 'linear-gradient(90deg, #dbeafe 0%, #eff6ff 100%)',
                  borderRadius: '10px',
                  padding: '0.42rem 0.65rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.55rem',
                  marginBottom: '0.8rem'
                }}
              >
                <span
                  style={{
                    backgroundColor: '#004aad',
                    color: '#ffffff',
                    fontWeight: 900,
                    fontSize: '0.84rem',
                    padding: '0.25rem 0.65rem',
                    borderRadius: '8px',
                    whiteSpace: 'nowrap'
                  }}
                >
                  Step 3/3
                </span>
                <span
                  style={{
                    width: '24px',
                    height: '24px',
                    borderRadius: '50%',
                    backgroundColor: '#004aad',
                    color: '#ffffff',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '0.82rem',
                    fontWeight: 900
                  }}
                >
                  ✓
                </span>
                <span style={{ fontSize: '0.92rem', fontWeight: 900, color: '#0f172a' }}>
                  Confirm & Save / உறுதி & சேமி
                </span>
              </div>

              {/* Light-Green Summary Box */}
              <div
                style={{
                  backgroundColor: '#ecfdf5',
                  border: '1.5px solid #bbf7d0',
                  borderRadius: '12px',
                  padding: '0.75rem 0.9rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.85rem',
                  marginBottom: '0.9rem'
                }}
              >
                <div
                  style={{
                    width: '48px',
                    height: '48px',
                    borderRadius: '50%',
                    backgroundColor: '#bbf7d0',
                    color: '#15803d',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 900,
                    fontSize: '1.1rem',
                    flexShrink: 0
                  }}
                >
                  🛏️➔
                </div>
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '0.28rem', fontSize: '0.88rem' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '95px 14px 1fr', alignItems: 'center' }}>
                    <span style={{ fontWeight: 900, color: '#0f172a' }}>IP Number</span>
                    <span style={{ fontWeight: 900, color: '#0f172a' }}>:</span>
                    <span style={{ fontWeight: 800, color: '#0f172a' }}>
                      {wcPatient?.patientId || (wcIpNumber ? `${ipPrefix}${wcIpNumber}` : '--')}
                    </span>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '95px 14px 1fr', alignItems: 'center' }}>
                    <span style={{ fontWeight: 900, color: '#0f172a' }}>From Ward</span>
                    <span style={{ fontWeight: 900, color: '#0f172a' }}>:</span>
                    <span style={{ fontWeight: 800, color: '#0f172a' }}>
                      {wcCurrentWard || '--'}
                    </span>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '95px 14px 1fr', alignItems: 'center' }}>
                    <span style={{ fontWeight: 900, color: '#0f172a' }}>To Ward</span>
                    <span style={{ fontWeight: 900, color: '#0f172a' }}>:</span>
                    <span style={{ fontWeight: 900, color: '#15803d' }}>
                      {wcDestinationWard || '--'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Save & Close Buttons */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <button
                  ref={wcSaveBtnRef}
                  type="button"
                  onClick={handleSaveWardTransfer}
                  disabled={wcIsSaving}
                  style={{
                    padding: '0.75rem 1rem',
                    borderRadius: '10px',
                    border: '2px solid #15803d',
                    background: 'linear-gradient(135deg, #16a34a 0%, #15803d 100%)',
                    color: '#ffffff',
                    fontSize: '1.02rem',
                    fontWeight: 900,
                    cursor: wcIsSaving ? 'not-allowed' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.5rem',
                    boxShadow: '0 4px 10px rgba(22, 163, 74, 0.28)'
                  }}
                >
                  <Save size={19} />
                  <span>{wcIsSaving ? 'Saving...' : 'Save'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => navigate('/departments')}
                  style={{
                    padding: '0.75rem 1rem',
                    borderRadius: '10px',
                    border: '1.8px solid #334155',
                    backgroundColor: '#ffffff',
                    color: '#0f172a',
                    fontSize: '1.02rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.45rem'
                  }}
                >
                  <X size={19} />
                  <span>Close</span>
                </button>
              </div>
            </div>

            {/* Bottom Step Navigation Bar: ← Previous | ● ● ● | Next (2/3) → */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingTop: '0.35rem',
                gap: '0.5rem'
              }}
            >
              <button
                type="button"
                disabled={wcActiveStep <= 1}
                onClick={() => setWcActiveStep(prev => Math.max(1, prev - 1))}
                style={{
                  padding: '0.68rem 1.05rem',
                  borderRadius: '10px',
                  border: '1.5px solid #cbd5e1',
                  backgroundColor: wcActiveStep <= 1 ? '#e2e8f0' : '#ffffff',
                  color: wcActiveStep <= 1 ? '#94a3b8' : '#1e293b',
                  fontSize: '0.9rem',
                  fontWeight: 800,
                  cursor: wcActiveStep <= 1 ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.35rem'
                }}
              >
                <span>←</span>
                <span>Previous</span>
              </button>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                {[1, 2, 3].map((dot) => (
                  <span
                    key={dot}
                    onClick={() => setWcActiveStep(dot)}
                    style={{
                      width: '10px',
                      height: '10px',
                      borderRadius: '50%',
                      backgroundColor: wcActiveStep === dot ? '#0055b8' : '#cbd5e1',
                      cursor: 'pointer',
                      display: 'inline-block'
                    }}
                  />
                ))}
              </div>

              <button
                type="button"
                onClick={() => {
                  if (wcActiveStep < 3) {
                    setWcActiveStep(prev => prev + 1);
                  } else {
                    handleSaveWardTransfer();
                  }
                }}
                style={{
                  padding: '0.68rem 1.05rem',
                  borderRadius: '10px',
                  border: 'none',
                  background: 'linear-gradient(135deg, #0055b8 0%, #003b8e 100%)',
                  color: '#ffffff',
                  fontSize: '0.9rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  boxShadow: '0 3px 10px rgba(0, 85, 184, 0.28)'
                }}
              >
                <span>
                  {wcActiveStep === 1 ? 'Next (2/3)' : wcActiveStep === 2 ? 'Next (3/3)' : 'Save (3/3)'}
                </span>
                <span>→</span>
              </button>
            </div>
          </div>
        )}

        {/* =============================================================
            VIEW B: DISCHARGE PATIENT WINDOW (Rendered ONLY when activeMode === 'DISCHARGE')
            ============================================================= */}
        {activeMode === 'DISCHARGE' && (
          <div
            ref={disCardTopRef}
            style={{
              width: '100%',
              maxWidth: isMobileView ? '460px' : '1220px',
              backgroundColor: '#f8fafc',
              borderRadius: '18px',
              border: '1.5px solid #cbd5e1',
              boxShadow: '0 10px 28px rgba(15, 23, 42, 0.1)',
              padding: isMobileView ? '0.85rem' : '1.25rem',
              boxSizing: 'border-box'
            }}
          >
            {/* Top Banner: Patient Discharge / நோயாளர் டிஸ்சார்ஜ் */}
            <div
              style={{
                background: 'linear-gradient(180deg, #dbeafe 0%, #bfdbfe 100%)',
                border: '1.5px solid #93c5fd',
                borderRadius: '14px',
                padding: '0.75rem 1rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '0.75rem',
                marginBottom: '0.95rem'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <div
                  style={{
                    width: '44px',
                    height: '44px',
                    borderRadius: '12px',
                    backgroundColor: '#004aad',
                    color: '#ffffff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0
                  }}
                >
                  <Bed size={24} />
                </div>
                <div>
                  <h2 style={{ margin: 0, fontSize: '1.18rem', fontWeight: 900, color: '#0f172a', lineHeight: 1.2 }}>
                    Patient Discharge
                  </h2>
                </div>
              </div>
            </div>

            {/* ONE SCREEN FULL SCREEN PATIENT DISCHARGE CARD */}
            <div
              style={{
                backgroundColor: '#ffffff',
                borderRadius: '14px',
                border: '1.5px solid #bfdbfe',
                boxShadow: '0 6px 22px rgba(15, 45, 92, 0.1)',
                overflow: 'visible',
                padding: '1.15rem 1.4rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '1.05rem'
              }}
            >
              {/* Blue Section Header */}
              <div
                style={{
                  background: 'linear-gradient(90deg, #dbeafe 0%, #eff6ff 100%)',
                  border: '1px solid #93c5fd',
                  borderRadius: '10px',
                  padding: '0.6rem 1rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.6rem',
                  fontSize: '1.02rem',
                  fontWeight: 900,
                  color: '#0f2d5c'
                }}
              >
                <span style={{ width: '32px', height: '32px', borderRadius: '50%', backgroundColor: '#1d4ed8', color: '#ffffff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.95rem' }}>
                  📋
                </span>
                <span>Discharge Details</span>
              </div>

              {/* TOP SECTION — 1. Discharge Date * (Calendar Auto-Open Only) & 2. Discharge Time * (Smart Typing + Enter Key) */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', backgroundColor: '#f8fafc', border: '1.5px solid #bfdbfe', borderRadius: '12px', padding: '0.95rem 1rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.94rem', fontWeight: 900, color: '#0f172a', marginBottom: '0.35rem' }}>
                    1. Discharge Date <span style={{ color: '#dc2626' }}>*</span>
                  </label>
                  <InstantCalendarField
                    valueDmy={dischargeDate || formatIsoToDmyDash(getTodayIsoDate())}
                    onChangeDmy={(nextDmy) => setDischargeDate(nextDmy)}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.94rem', fontWeight: 900, color: '#0f172a', marginBottom: '0.35rem' }}>
                    2. Discharge Time <span style={{ color: '#dc2626' }}>*</span>
                  </label>
                  <div style={{ display: 'flex', alignItems: 'center', border: dischargeTimeError ? '2px solid #dc2626' : '2px solid #2563eb', borderRadius: '10px', backgroundColor: '#ffffff', overflow: 'hidden', boxShadow: '0 3px 10px rgba(37, 99, 235, 0.16)' }}>
                    <span style={{ padding: '0 0.9rem', height: '48px', background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)', color: '#ffffff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <Clock size={20} />
                    </span>
                    <input
                      type="text"
                      aria-label="Discharge Time"
                      value={dischargeTime || ''}
                      placeholder="Type e.g. 1230P or 1230A and press Enter"
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => {
                        setDischargeTimeError('');
                        setDischargeTime(e.target.value);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          const res = parseStrictEnterTime(e.currentTarget.value);
                          if (res.valid) {
                            setDischargeTimeError('');
                            setDischargeTime(res.formatted);
                          } else {
                            setDischargeTimeError(res.error);
                          }
                        }
                      }}
                      style={{
                        flex: 1,
                        minWidth: 0,
                        padding: '0.68rem 0.95rem',
                        border: 'none',
                        outline: 'none',
                        backgroundColor: '#ffffff',
                        color: '#0f172a',
                        fontSize: '1.1rem',
                        fontWeight: 900,
                        letterSpacing: '0.4px'
                      }}
                    />
                    <span style={{ marginRight: '0.75rem', fontSize: '0.78rem', fontWeight: 800, color: '#1d4ed8', backgroundColor: '#eff6ff', border: '1px solid #bfdbfe', padding: '0.26rem 0.65rem', borderRadius: '6px', whiteSpace: 'nowrap' }}>
                      Press Enter
                    </span>
                  </div>
                  {dischargeTimeError && (
                    <div style={{ marginTop: '0.35rem', color: '#dc2626', fontSize: '0.84rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '5px' }}>
                      <AlertTriangle size={15} /> <span>{dischargeTimeError}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Row 3: Ward *  +  Temp.Act.Patient */}
              <div ref={disSelectedWardSectionRef} style={{ display: 'flex', alignItems: 'flex-start', gap: '0.85rem' }}>
                <div style={{ width: '46px', height: '46px', borderRadius: '10px', backgroundColor: '#eff6ff', border: '1px solid #bfdbfe', color: '#1d4ed8', display: 'flex', alignItems: 'center', justifyContent: 'center', marginTop: '1.45rem', flexShrink: 0 }}>
                  <Bed size={22} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <label style={{ display: 'block', fontSize: '0.92rem', fontWeight: 800, color: '#0f172a', marginBottom: '0.35rem' }}>
                    Ward <span style={{ color: '#dc2626' }}>*</span>
                  </label>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem', alignItems: 'stretch' }}>
                    <div style={{ position: 'relative' }}>
                      <button
                        type="button"
                        role="combobox"
                        aria-expanded={isSelectedWardListOpen}
                        onClick={() => {
                          setIsDropdownOpen(false);
                          setIsSelectedWardListOpen(prev => !prev);
                        }}
                        style={{
                          width: '100%',
                          padding: '0.72rem 1rem',
                          borderRadius: '10px',
                          border: isSelectedWardListOpen ? '2px solid #1d4ed8' : '1.5px solid #cbd5e1',
                          fontSize: '1rem',
                          fontWeight: 800,
                          backgroundColor: '#f8fafc',
                          color: selectedWard ? '#0f172a' : '#64748b',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          boxSizing: 'border-box'
                        }}
                      >
                        <span>{selectedWard || '-- Select Ward --'}</span>
                        {isSelectedWardListOpen ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
                      </button>

                      {isSelectedWardListOpen && (
                        <div
                          className="gh-listbox-dropdown"
                          style={{
                            position: 'absolute',
                            top: 'calc(100% + 4px)',
                            left: 0,
                            right: 0,
                            zIndex: 120,
                            backgroundColor: '#ffffff',
                            border: '2px solid #1d4ed8',
                            borderRadius: '10px',
                            boxShadow: '0 14px 28px rgba(15, 23, 42, 0.22)',
                            maxHeight: '280px',
                            overflowY: 'auto'
                          }}
                        >
                          {STANDARD_WARD_LIST.map((w) => {
                            const isCurrentSelected = selectedWard === w;
                            return (
                              <div
                                key={w}
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => handleSelectWardChange(w)}
                                style={{
                                  padding: '0.65rem 1rem',
                                  cursor: 'pointer',
                                  borderBottom: '1px solid #f1f5f9',
                                  fontSize: '0.95rem',
                                  fontWeight: isCurrentSelected ? 800 : 600,
                                  backgroundColor: isCurrentSelected ? '#eff6ff' : '#ffffff',
                                  color: isCurrentSelected ? '#1d4ed8' : '#0f172a',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between'
                                }}
                              >
                                <span>{w}</span>
                                {isCurrentSelected && <span style={{ color: '#1d4ed8', fontWeight: 900 }}>✓</span>}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setIsSelectedWardListOpen(false);
                        setIsDropdownOpen(false);
                        handleOpenTemporaryActiveModal();
                      }}
                      title="View Full Temporary Active Patients Table"
                      style={{
                        padding: '0.68rem 1.1rem',
                        borderRadius: '10px',
                        border: '1.5px solid #f59e0b',
                        backgroundColor: '#fef9c3',
                        color: '#92400e',
                        fontSize: '0.98rem',
                        fontWeight: 900,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'flex-start',
                        gap: '0.55rem'
                      }}
                    >
                      <span>Temp.Act.Patient :</span>
                      <span style={{ color: '#dc2626', fontSize: '1.15rem', fontWeight: 900 }}>
                        {wcTempActiveList.length}
                      </span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Row 2: IP Number / IP எண் * (Touch -> Auto Full-Screen 4-Digit Selector) */}
              <div ref={disIpSectionRef} style={{ display: 'flex', alignItems: 'flex-start', gap: '0.85rem' }}>
                <div style={{ width: '46px', height: '46px', borderRadius: '10px', backgroundColor: '#eff6ff', border: '1px solid #bfdbfe', color: '#1d4ed8', display: 'flex', alignItems: 'center', justifyContent: 'center', marginTop: '1.45rem', flexShrink: 0, fontSize: '1.1rem' }}>
                  🪪
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <label style={{ display: 'block', fontSize: '0.92rem', fontWeight: 800, color: '#0f172a', marginBottom: '0.35rem' }}>
                    IP Number <span style={{ color: '#dc2626' }}>*</span>
                  </label>
                  <div style={{ display: 'flex', alignItems: 'stretch', gap: '0.6rem' }}>
                    <div
                      onClick={() => {
                        if (!selectedWard) {
                          setSearchError('Please select a Ward first. / முதலில் வார்டைத் தேர்ந்தெடுக்கவும்.');
                          setIsSelectedWardListOpen(true);
                          return;
                        }
                        setSearchError('');
                        setIsSelectedWardListOpen(false);
                        setIpFourDigitSearch('');
                        setIsDropdownOpen(true);
                        setTimeout(() => {
                          if (ipFullScreenInputRef.current) ipFullScreenInputRef.current.focus();
                        }, 60);
                      }}
                      style={{
                        display: 'flex',
                        flex: 1,
                        minWidth: 0,
                        border: '1.5px solid #93c5fd',
                        borderRadius: '10px',
                        overflow: 'hidden',
                        backgroundColor: '#f8fafc',
                        cursor: 'pointer'
                      }}
                    >
                      <span
                        style={{
                          padding: '0 1rem',
                          backgroundColor: '#dbeafe',
                          color: '#0f2d5c',
                          fontFamily: 'monospace',
                          fontWeight: 900,
                          fontSize: '1.05rem',
                          display: 'flex',
                          alignItems: 'center',
                          borderRight: '1.5px solid #93c5fd',
                          whiteSpace: 'nowrap'
                        }}
                      >
                        {ipPrefix}
                      </span>
                      <input
                        type="text"
                        readOnly
                        placeholder={selectedWard ? 'Touch to Select Active Patient' : 'Select Ward first...'}
                        value={patientData ? `${ipNumber} — ${patientData.patientName || ''}` : ipNumber}
                        onKeyDown={(e) => e.preventDefault()}
                        onPaste={(e) => e.preventDefault()}
                        onCut={(e) => e.preventDefault()}
                        style={{
                          flex: 1,
                          minWidth: 0,
                          padding: '0.75rem 1rem',
                          border: 'none',
                          outline: 'none',
                          fontSize: '1rem',
                          fontWeight: 800,
                          color: '#0f172a',
                          backgroundColor: '#f8fafc',
                          cursor: 'pointer',
                          textAlign: patientData ? 'left' : 'center',
                          caretColor: 'transparent'
                        }}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (!selectedWard) {
                          setSearchError('Please select a Ward first. / முதலில் வார்டைத் தேர்ந்தெடுக்கவும்.');
                          setIsSelectedWardListOpen(true);
                          return;
                        }
                        setSearchError('');
                        setIsSelectedWardListOpen(false);
                        setIpFourDigitSearch('');
                        setIsDropdownOpen(true);
                        setTimeout(() => {
                          if (ipFullScreenInputRef.current) ipFullScreenInputRef.current.focus();
                        }, 60);
                      }}
                      title="Open Full-Screen Active Patients List"
                      style={{
                        width: '56px',
                        backgroundColor: '#1d4ed8',
                        color: '#ffffff',
                        border: 'none',
                        borderRadius: '10px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                        flexShrink: 0,
                        boxShadow: '0 2px 8px rgba(29, 78, 216, 0.28)'
                      }}
                    >
                      <Search size={22} />
                    </button>
                  </div>

                  {patientData && (
                    <div
                      style={{
                        marginTop: '0.45rem',
                        fontSize: '0.86rem',
                        fontWeight: 800,
                        color: patientData.tableSource === 'TEMPORARY_ACTIVE' ? '#991b1b' : '#15803d',
                        backgroundColor: patientData.tableSource === 'TEMPORARY_ACTIVE' ? '#fef2f2' : '#f0fdf4',
                        border: `1px solid ${patientData.tableSource === 'TEMPORARY_ACTIVE' ? '#fca5a5' : '#86efac'}`,
                        borderRadius: '7px',
                        padding: '0.35rem 0.75rem',
                        display: 'inline-block'
                      }}
                    >
                      {patientData.tableSource === 'TEMPORARY_ACTIVE'
                        ? `⚠️ Temporary Active: ${patientData.patientId} — ${patientData.patientName} (${patientData.destinationWard || patientData.wardName})`
                        : `✓ ${patientData.patientId} — ${patientData.patientName} | Ward: ${patientData.wardName} (${patientData.caseType})`}
                    </div>
                  )}
                </div>
              </div>

              {searchError && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.65rem 0.85rem', backgroundColor: '#fef2f2', border: '1.5px solid #fecaca', borderRadius: '8px', color: '#dc2626', fontSize: '0.86rem', fontWeight: 700 }}>
                  <ShieldAlert size={18} style={{ flexShrink: 0 }} />
                  <span>{searchError}</span>
                </div>
              )}

              {/* Discharge Date & Time moved to Top Section above Ward */}

              {/* Row 4: Discharge Type * (Full-Width Dropdown — English Only) */}
              <div>
                <label style={{ display: 'block', fontSize: '0.94rem', fontWeight: 800, color: '#0f172a', marginBottom: '0.35rem' }}>
                  Discharge Type <span style={{ color: '#dc2626' }}>*</span>
                </label>
                <select
                  value={dischargeType}
                  onChange={(e) => setDischargeType(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '0.78rem 1rem',
                    borderRadius: '10px',
                    border: '2px solid #93c5fd',
                    backgroundColor: '#eff6ff',
                    color: dischargeType ? '#0f172a' : '#64748b',
                    fontSize: '1.05rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                    outline: 'none'
                  }}
                >
                  <option value="">Select</option>
                  {DISCHARGE_TYPE_CARDS.map((dt) => (
                    <option key={dt.value} value={dt.value}>
                      {dt.en}
                    </option>
                  ))}
                </select>
              </div>

              {/* Row 5: Confirmation Checkbox + Selected Type Pill (English Only) */}
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '1rem', padding: '0.65rem 0.85rem', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px' }}>
                <input
                  type="checkbox"
                  checked={disConfirmChecked}
                  onChange={(e) => setDisConfirmChecked(e.target.checked)}
                  style={{ width: '24px', height: '24px', accentColor: '#1d4ed8', cursor: 'pointer', flexShrink: 0 }}
                />
                <div style={{ backgroundColor: '#dbeafe', color: '#0f2d5c', border: '1px solid #93c5fd', borderRadius: '8px', padding: '0.45rem 0.95rem', fontWeight: 900, fontSize: '0.92rem' }}>
                  {dischargeType || 'Select'}
                </div>
                <div style={{ width: '1px', height: '28px', backgroundColor: '#cbd5e1' }} />
                <div style={{ fontSize: '0.94rem', fontWeight: 800, color: '#0f172a' }}>
                  I confirm the above details are correct.
                </div>
              </div>

              {/* Row 6: Bright Active Save & Cancel Buttons */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', paddingTop: '0.25rem' }}>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleSaveDischargeDirectly}
                  style={{
                    padding: '0.92rem 1.5rem',
                    borderRadius: '10px',
                    border: '2px solid #15803d',
                    background: 'linear-gradient(135deg, #22c55e 0%, #15803d 100%)',
                    color: '#ffffff',
                    fontSize: '1.14rem',
                    fontWeight: 900,
                    cursor: isSubmitting ? 'wait' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.6rem',
                    opacity: 1,
                    boxShadow: '0 5px 15px rgba(22, 163, 74, 0.42)'
                  }}
                >
                  <Save size={20} />
                  <span>{isSubmitting ? 'Saving...' : 'Save'}</span>
                </button>

                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleResetForm}
                  style={{
                    padding: '0.92rem 1.5rem',
                    borderRadius: '10px',
                    border: '2px solid #b91c1c',
                    background: 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)',
                    color: '#ffffff',
                    fontSize: '1.14rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.6rem',
                    opacity: 1,
                    boxShadow: '0 5px 15px rgba(220, 38, 38, 0.36)'
                  }}
                >
                  <X size={20} />
                  <span>Cancel</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* ─────────────────────────────────────────────────────────────
          TEMPORARY ACTIVE PATIENTS TABLE MODAL
          Columns: Sl. No. | IP Number | Patient Name | Previous Ward | Transfer Date | Transfer Time | Case Type
          ───────────────────────────────────────────────────────────── */}
      {wcTempActiveModalOpen && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.65)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: '1rem' }}>
          <div style={{ backgroundColor: '#ffffff', borderRadius: '14px', maxWidth: '960px', width: '100%', maxHeight: '88vh', display: 'flex', flexDirection: 'column', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.25)', overflow: 'hidden', border: '2px solid #f59e0b' }}>
            <div style={{ padding: '1rem 1.5rem', backgroundColor: '#92400e', color: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', fontWeight: 800, fontSize: '1.08rem' }}>
                <Clock size={20} /> Temporary Active Patients Table ({tempActivePatientCount})
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <input
                  type="text"
                  placeholder="Search IP No, Name, Previous Ward..."
                  value={wcTempActiveSearch}
                  onChange={(e) => setWcTempActiveSearch(e.target.value)}
                  style={{
                    padding: '0.38rem 0.75rem',
                    borderRadius: '6px',
                    border: '1px solid #fde68a',
                    fontSize: '0.84rem',
                    fontWeight: 600,
                    color: '#0f172a',
                    backgroundColor: '#ffffff',
                    minWidth: '230px',
                    outline: 'none'
                  }}
                />
                <button
                  type="button"
                  onClick={() => setWcTempActiveModalOpen(false)}
                  style={{ background: 'none', border: 'none', color: '#ffffff', cursor: 'pointer', display: 'flex', alignItems: 'center' }}
                  title="Close Temporary Active Patients Table"
                >
                  <X size={22} />
                </button>
              </div>
            </div>

            <div style={{ padding: '0.75rem 1.5rem', backgroundColor: '#fffbeb', borderBottom: '1px solid #fde68a', fontSize: '0.82rem', fontWeight: 700, color: '#92400e', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
              <span>
                ✓ Click any patient row to load into Ward Changes for immediate ward transfer.
              </span>
              <button
                type="button"
                onClick={handleOpenTemporaryActiveModal}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  backgroundColor: '#ffffff',
                  color: '#92400e',
                  border: '1px solid #f59e0b',
                  borderRadius: '6px',
                  padding: '0.28rem 0.65rem',
                  fontSize: '0.78rem',
                  fontWeight: 800,
                  cursor: 'pointer'
                }}
              >
                <RefreshCw size={13} /> Refresh Table
              </button>
            </div>

            <div style={{ padding: '1.25rem', overflowY: 'auto', flex: 1 }}>
              {wcLoadingTempActive ? (
                <div style={{ textAlign: 'center', padding: '2rem', color: '#64748b', fontWeight: 700 }}>
                  Loading Temporary Active Patients...
                </div>
              ) : (() => {
                const q = wcTempActiveSearch.trim().toLowerCase();
                const filteredTemp = !q
                  ? wcTempActiveList
                  : wcTempActiveList.filter(r => {
                      const dispWard = String(getDisplayWardByRecordSource(r) || '').toLowerCase();
                      return (
                        String(r.ipNumber || r.patientId || '').toLowerCase().includes(q) ||
                        String(r.patientName || '').toLowerCase().includes(q) ||
                        dispWard.includes(q) ||
                        String(r.caseType || '').toLowerCase().includes(q)
                      );
                    });

                if (filteredTemp.length === 0) {
                  return (
                    <div style={{ textAlign: 'center', padding: '2.25rem', color: '#64748b', fontWeight: 600 }}>
                      No patients currently in Temporary Active Patients Table.
                    </div>
                  );
                }

                return (
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
                    <thead>
                      <tr style={{ backgroundColor: '#fef3c7', textAlign: 'left', color: '#92400e' }}>
                        <th style={{ padding: '0.7rem 0.75rem', borderBottom: '2px solid #f59e0b', width: '70px', textAlign: 'center', fontWeight: 800 }}>Sl. No.</th>
                        <th style={{ padding: '0.7rem 0.75rem', borderBottom: '2px solid #f59e0b', fontWeight: 800 }}>IP Number</th>
                        <th style={{ padding: '0.7rem 0.75rem', borderBottom: '2px solid #f59e0b', fontWeight: 800 }}>Patient Name</th>
                        <th style={{ padding: '0.7rem 0.75rem', borderBottom: '2px solid #f59e0b', fontWeight: 800 }}>Ward / Previous Ward</th>
                        <th style={{ padding: '0.7rem 0.75rem', borderBottom: '2px solid #f59e0b', fontWeight: 800 }}>Date</th>
                        <th style={{ padding: '0.7rem 0.75rem', borderBottom: '2px solid #f59e0b', fontWeight: 800 }}>Time</th>
                        <th style={{ padding: '0.7rem 0.75rem', borderBottom: '2px solid #f59e0b', fontWeight: 800 }}>Case Type</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredTemp.map((row, idx) => {
                        const ipVal = row.ipNumber || row.patientId || '-';
                        // Display Logic:
                        // - TAP (Temporary Active Patient Table): Display 'TAP' instead of the Ward Name
                        // - AP (Active Patient Table): Display actual current Ward Name
                        // - Other Patient Records: Display actual Ward Name
                        const displayWardVal = getDisplayWardByRecordSource(row);
                        const tDateVal = row.transferDate || row.admissionDate || (row.transferTimestamp ? String(row.transferTimestamp).split(' ')[0] : '-');
                        const tTimeVal = row.transferTime || row.admissionTime || (row.transferTimestamp && String(row.transferTimestamp).includes(' ') ? String(row.transferTimestamp).substring(String(row.transferTimestamp).indexOf(' ') + 1) : '-');
                        const caseTypeVal = row.caseType || 'NON MLC';

                        return (
                          <tr
                            key={`${ipVal}_${idx}`}
                            onClick={() => {
                              setWcTempActiveModalOpen(false);
                              handleWardChangeLookup(null, row);
                            }}
                            style={{ borderBottom: '1px solid #e2e8f0', backgroundColor: idx % 2 === 0 ? '#ffffff' : '#fffbeb', cursor: 'pointer' }}
                            title="Click to load this patient in Ward Changes"
                          >
                            <td style={{ padding: '0.65rem 0.75rem', fontWeight: 800, color: '#92400e', textAlign: 'center' }}>{idx + 1}</td>
                            <td style={{ padding: '0.65rem 0.75rem', fontWeight: 800, color: '#1d4ed8', fontFamily: 'monospace' }}>{ipVal}</td>
                            <td style={{ padding: '0.65rem 0.75rem', fontWeight: 700, color: '#0f172a' }}>{row.patientName || '-'}</td>
                            <td style={{ padding: '0.65rem 0.75rem', fontWeight: 800, color: '#b91c1c' }}>{displayWardVal}</td>
                            <td style={{ padding: '0.65rem 0.75rem', fontWeight: 700, color: '#334155' }}>{tDateVal}</td>
                            <td style={{ padding: '0.65rem 0.75rem', fontWeight: 700, color: '#334155' }}>{tTimeVal}</td>
                            <td style={{ padding: '0.65rem 0.75rem', fontWeight: 800, color: caseTypeVal === 'MLC' ? '#dc2626' : '#15803d' }}>
                              {caseTypeVal}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          WARD TRANSFER HISTORY AUDIT MODAL
          ───────────────────────────────────────────────────────────── */}
      {wcHistoryModalOpen && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: '1rem' }}>
          <div style={{ backgroundColor: '#ffffff', borderRadius: '14px', maxWidth: '860px', width: '100%', maxHeight: '85vh', display: 'flex', flexDirection: 'column', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.25)', overflow: 'hidden' }}>
            <div style={{ padding: '1rem 1.5rem', backgroundColor: '#0f172a', color: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', fontWeight: 800, fontSize: '1.05rem' }}>
                <History size={20} /> Ward Transfer Audit History
              </div>
              <button
                type="button"
                onClick={() => setWcHistoryModalOpen(false)}
                style={{ background: 'none', border: 'none', color: '#ffffff', cursor: 'pointer', display: 'flex', alignItems: 'center' }}
              >
                <X size={20} />
              </button>
            </div>

            <div style={{ padding: '1.25rem', overflowY: 'auto', flex: 1 }}>
              {wcLoadingHistory ? (
                <div style={{ textAlign: 'center', padding: '2rem', color: '#64748b', fontWeight: 700 }}>
                  Loading transfer history...
                </div>
              ) : wcHistoryList.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '2rem', color: '#64748b', fontWeight: 600 }}>
                  No ward transfer records recorded yet.
                </div>
              ) : (
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.86rem' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#f1f5f9', textAlign: 'left', color: '#334155' }}>
                      <th style={{ padding: '0.65rem 0.75rem', borderBottom: '2px solid #cbd5e1' }}>ID</th>
                      <th style={{ padding: '0.65rem 0.75rem', borderBottom: '2px solid #cbd5e1' }}>IP Number</th>
                      <th style={{ padding: '0.65rem 0.75rem', borderBottom: '2px solid #cbd5e1' }}>Patient Name</th>
                      <th style={{ padding: '0.65rem 0.75rem', borderBottom: '2px solid #cbd5e1' }}>Previous Ward</th>
                      <th style={{ padding: '0.65rem 0.75rem', borderBottom: '2px solid #cbd5e1' }}>New Ward</th>
                      <th style={{ padding: '0.65rem 0.75rem', borderBottom: '2px solid #cbd5e1' }}>Timestamp</th>
                      <th style={{ padding: '0.65rem 0.75rem', borderBottom: '2px solid #cbd5e1' }}>User</th>
                    </tr>
                  </thead>
                  <tbody>
                    {wcHistoryList.map((row, i) => (
                      <tr key={row.transferId || i} style={{ borderBottom: '1px solid #e2e8f0' }}>
                        <td style={{ padding: '0.6rem 0.75rem', fontWeight: 700, color: '#64748b' }}>#{row.transferId}</td>
                        <td style={{ padding: '0.6rem 0.75rem', fontWeight: 800, color: '#1d4ed8' }}>{row.patientId}</td>
                        <td style={{ padding: '0.6rem 0.75rem', fontWeight: 700, color: '#0f172a' }}>{row.patientName || '-'}</td>
                        <td style={{ padding: '0.6rem 0.75rem', color: '#b91c1c', fontWeight: 700 }}>{row.previousWardName}</td>
                        <td style={{ padding: '0.6rem 0.75rem', color: '#15803d', fontWeight: 800 }}>{row.newWardName}</td>
                        <td style={{ padding: '0.6rem 0.75rem', color: '#334155', fontWeight: 600 }}>{row.transferTimestamp}</td>
                        <td style={{ padding: '0.6rem 0.75rem', color: '#475569' }}>{row.transferredBy || 'Ward Staff'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          CONFIRMATION DIALOG FOR DISCHARGE
          ───────────────────────────────────────────────────────────── */}
      {showConfirmModal && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: '1rem' }}>
          <div style={{ backgroundColor: '#ffffff', borderRadius: '16px', maxWidth: '420px', width: '100%', padding: '2rem', textAlign: 'center', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2)' }}>
            <div style={{ width: '60px', height: '60px', margin: '0 auto 1.25rem auto', borderRadius: '50%', backgroundColor: '#fef3c7', color: '#d97706', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <AlertTriangle size={36} />
            </div>
            
            <h3 style={{ margin: '0 0 0.5rem 0', fontSize: '1.25rem', fontWeight: 800, color: '#0f172a' }}>
              Are you sure you want to discharge this patient?
            </h3>
            
            {patientData && (
              <p style={{ margin: '0 0 1.5rem 0', fontSize: '0.9rem', color: '#64748b' }}>
                Patient: <strong style={{ color: '#0f172a' }}>{patientData.patientName}</strong> ({patientData.ipNumber})
                <br />
                Ward: <strong>{patientData.wardName}</strong> | Type: <strong>{dischargeType}</strong>
              </p>
            )}

            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center' }}>
              <button
                type="button"
                onClick={() => setShowConfirmModal(false)}
                disabled={isSubmitting}
                style={{
                  flex: 1,
                  padding: '0.7rem 1.25rem',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                  backgroundColor: '#f1f5f9',
                  color: '#475569',
                  fontSize: '0.95rem',
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                Cancel
              </button>
              
              <button
                type="button"
                onClick={handleConfirmDischarge}
                disabled={isSubmitting}
                style={{
                  flex: 1.3,
                  padding: '0.7rem 1.25rem',
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor: '#2563eb',
                  color: '#ffffff',
                  fontSize: '0.95rem',
                  fontWeight: 700,
                  cursor: isSubmitting ? 'not-allowed' : 'pointer'
                }}
              >
                {isSubmitting ? 'Processing...' : 'Confirm Discharge'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          SUCCESS MESSAGE MODAL FOR DISCHARGE
          ───────────────────────────────────────────────────────────── */}
      {successData && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: '1rem' }}>
          <div style={{ backgroundColor: '#ffffff', borderRadius: '16px', maxWidth: '420px', width: '100%', padding: '2rem', textAlign: 'center', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2)' }}>
            
            <div style={{ width: '64px', height: '64px', margin: '0 auto 1rem auto', borderRadius: '50%', backgroundColor: '#dcfce7', color: '#16a34a', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <CheckCircle2 size={40} />
            </div>

            <h3 style={{ margin: '0 0 0.5rem 0', fontSize: '1.3rem', fontWeight: 800, color: '#15803d' }}>
              Patient discharged successfully!
            </h3>
            <p style={{ margin: '0 0 1.25rem 0', fontSize: '0.88rem', color: '#64748b' }}>
              Discharge records have been generated in the database.
            </p>

            <div style={{ backgroundColor: '#f8fafc', border: '1.5px solid #e2e8f0', borderRadius: '12px', padding: '1rem', margin: '0 0 1.5rem 0' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', marginBottom: '0.85rem' }}>
                <div style={{ backgroundColor: '#ffffff', border: '1.5px solid #fecaca', borderRadius: '8px', padding: '0.75rem 0.5rem', boxShadow: '0 1px 2px rgba(0,0,0,0.05)' }}>
                  <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#991b1b', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                    Discharge Number
                  </span>
                  <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#b91c1c', marginTop: '0.25rem' }}>
                    {successData.dischargeNumber}
                  </div>
                </div>

                <div style={{ backgroundColor: '#ffffff', border: '1.5px solid #bbf7d0', borderRadius: '8px', padding: '0.75rem 0.5rem', boxShadow: '0 1px 2px rgba(0,0,0,0.05)' }}>
                  <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#166534', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                    Sl.No
                  </span>
                  <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#15803d', marginTop: '0.25rem' }}>
                    {successData.slNo}
                  </div>
                </div>
              </div>

              <div style={{ textAlign: 'left', fontSize: '0.88rem', color: '#334155', borderTop: '1px solid #e2e8f0', paddingTop: '0.75rem', display: 'grid', gridTemplateColumns: '90px 1fr', rowGap: '0.4rem' }}>
                <span style={{ color: '#64748b', fontWeight: 600 }}>Patient:</span>
                <span style={{ fontWeight: 700, color: '#0f172a' }}>{successData.patientName} ({successData.ipNumber})</span>
                <span style={{ color: '#64748b', fontWeight: 600 }}>Ward:</span>
                <span style={{ fontWeight: 600 }}>{successData.dischargeWard}</span>
                <span style={{ color: '#64748b', fontWeight: 600 }}>Type:</span>
                <span style={{ fontWeight: 600, color: '#0284c7' }}>{successData.dischargeType}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleResetForm}
              style={{
                width: '100%',
                padding: '0.75rem 1.5rem',
                borderRadius: '8px',
                border: 'none',
                backgroundColor: '#2563eb',
                color: '#ffffff',
                fontSize: '1rem',
                fontWeight: 700,
                cursor: 'pointer',
                boxShadow: '0 4px 6px -1px rgba(37, 99, 235, 0.25)'
              }}
            >
              OK
            </button>
          </div>
        </div>
      )}

      {/* FULL-SCREEN TOUCH PATIENT SELECTION OVERLAY (2026- Auto Prefix + 4-Digit Only Filter) */}
      {isDropdownOpen && (
        <div
          ref={fullScreenIpOverlayRef}
          onMouseDown={(e) => e.stopPropagation()}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: '#f8fafc',
            zIndex: 20000,
            display: 'flex',
            flexDirection: 'column'
          }}
        >
          {/* Full-Screen Header */}
          <div
            style={{
              background: 'linear-gradient(90deg, #0f2d5c 0%, #1d4ed8 100%)',
              color: '#ffffff',
              padding: '0.9rem 1.25rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              boxShadow: '0 4px 12px rgba(15, 23, 42, 0.25)'
            }}
          >
            <div>
              <div style={{ fontSize: '1.1rem', fontWeight: 900, letterSpacing: '0.3px' }}>
                ACTIVE PATIENTS — WARD {selectedWard} ({filteredDischargeIpPatients.length})
              </div>
              <div style={{ fontSize: '0.8rem', color: '#dbeafe', fontWeight: 600 }}>
                Touch any patient to select • Enter 4 digits (e.g. 3679) to filter IP Numbers
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsDropdownOpen(false)}
              title="Close Full-Screen Patient List"
              style={{
                backgroundColor: '#dc2626',
                color: '#ffffff',
                border: '2px solid rgba(255,255,255,0.6)',
                borderRadius: '10px',
                width: '44px',
                height: '44px',
                fontSize: '1.2rem',
                fontWeight: 900,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}
            >
              ✕
            </button>
          </div>

          {/* 2026- Locked Prefix + 4-Digit Only Search Bar */}
          <div
            style={{
              padding: '0.95rem 1.25rem',
              backgroundColor: '#eff6ff',
              borderBottom: '2px solid #bfdbfe',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: '10px'
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'stretch',
                flex: '1 1 320px',
                maxWidth: '520px',
                border: '2.5px solid #1d4ed8',
                borderRadius: '12px',
                overflow: 'hidden',
                backgroundColor: '#ffffff',
                boxShadow: '0 2px 8px rgba(29, 78, 216, 0.14)'
              }}
            >
              <span
                style={{
                  padding: '0.75rem 1rem',
                  backgroundColor: '#dbeafe',
                  color: '#0f2d5c',
                  fontFamily: 'monospace',
                  fontWeight: 900,
                  fontSize: '1.25rem',
                  borderRight: '2px solid #93c5fd',
                  display: 'flex',
                  alignItems: 'center',
                  userSelect: 'none'
                }}
              >
                {ipPrefix}
              </span>
              <input
                ref={ipFullScreenInputRef}
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={4}
                value={ipFourDigitSearch}
                onChange={(e) => {
                  const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 4);
                  setIpFourDigitSearch(digitsOnly);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (filteredDischargeIpPatients.length === 1) {
                      const p = filteredDischargeIpPatients[0];
                      const cleanId = (p.patientId || p.ipNumber || '').replace(`${ipPrefix}`, '').replace(/\D/g, '');
                      setIpNumber(cleanId);
                      setIsDropdownOpen(false);
                      handleFindPatient(null, p);
                    }
                  } else if (e.key === 'Escape') {
                    setIsDropdownOpen(false);
                  }
                }}
                placeholder="0000 (4 digits only)"
                style={{
                  flex: 1,
                  padding: '0.75rem 1rem',
                  border: 'none',
                  outline: 'none',
                  fontFamily: 'monospace',
                  fontSize: '1.25rem',
                  fontWeight: 900,
                  letterSpacing: '2px',
                  color: '#0f172a',
                  minWidth: '140px'
                }}
              />
              {ipFourDigitSearch && (
                <button
                  type="button"
                  onClick={() => {
                    setIpFourDigitSearch('');
                    if (ipFullScreenInputRef.current) ipFullScreenInputRef.current.focus();
                  }}
                  style={{
                    padding: '0 0.9rem',
                    backgroundColor: '#f1f5f9',
                    border: 'none',
                    borderLeft: '1px solid #cbd5e1',
                    color: '#475569',
                    fontWeight: 800,
                    cursor: 'pointer'
                  }}
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (filteredDischargeIpPatients.length === 1) {
                    const p = filteredDischargeIpPatients[0];
                    const cleanId = (p.patientId || p.ipNumber || '').replace(`${ipPrefix}`, '').replace(/\D/g, '');
                    setIpNumber(cleanId);
                    setIsDropdownOpen(false);
                    setIpFourDigitSearch('');
                    handleFindPatient(null, p);
                  } else if (ipFullScreenInputRef.current) {
                    ipFullScreenInputRef.current.focus();
                  }
                }}
                style={{
                  padding: '0 1.1rem',
                  backgroundColor: '#1d4ed8',
                  color: '#ffffff',
                  border: 'none',
                  fontWeight: 800,
                  fontSize: '0.92rem',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
              >
                <Search size={17} />
                <span>Search</span>
              </button>
            </div>

            <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#1e3a8a' }}>
              Prefix <strong>{ipPrefix}</strong> is automatic • Enter up to <strong>4 digits</strong> only
            </div>
          </div>

          {/* Full-Screen Touch-Friendly Active Patients Table */}
          <div style={{ flex: 1, overflowY: 'auto', padding: '0.85rem 1.25rem' }}>
            {filteredDischargeIpPatients.length === 0 ? (
              <div style={{ padding: '3rem 1rem', textAlign: 'center', color: '#64748b', fontSize: '1rem', fontWeight: 700 }}>
                No matching Active Patients in Ward {selectedWard}
                {ipFourDigitSearch ? ` starting with ${ipPrefix}${ipFourDigitSearch}` : ''}.
              </div>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse', backgroundColor: '#ffffff', borderRadius: '10px', overflow: 'hidden', boxShadow: '0 2px 10px rgba(15, 23, 42, 0.08)' }}>
                <thead>
                  <tr style={{ backgroundColor: '#0f2d5c', color: '#ffffff', fontSize: '0.92rem' }}>
                    <th style={{ padding: '0.85rem 0.9rem', textAlign: 'left', whiteSpace: 'nowrap' }}>IP Number</th>
                    <th style={{ padding: '0.85rem 0.9rem', textAlign: 'left' }}>Patient Name</th>
                    <th style={{ padding: '0.85rem 0.9rem', textAlign: 'left', color: '#fde047', whiteSpace: 'nowrap' }}>Admission Date</th>
                    <th style={{ padding: '0.85rem 0.9rem', textAlign: 'left', color: '#fde047' }}>Relative Name</th>
                    <th style={{ padding: '0.85rem 0.9rem', textAlign: 'center', color: '#fde047', whiteSpace: 'nowrap' }}>Case Type</th>
                    <th style={{ padding: '0.85rem 0.9rem', textAlign: 'center', width: '105px', whiteSpace: 'nowrap' }}>Ward</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredDischargeIpPatients.map((p, idx) => {
                    const cleanId = (p.patientId || p.ipNumber || '').replace(`${ipPrefix}`, '').replace(/\D/g, '');
                    const fullIp = p.patientId || `${ipPrefix}${cleanId}`;
                    const rawAdmDate = p.admissionDate ? String(p.admissionDate).trim() : '';
                    const admDateFormatted = /^\d{4}-\d{2}-\d{2}/.test(rawAdmDate)
                      ? `${rawAdmDate.slice(8, 10)}/${rawAdmDate.slice(5, 7)}/${rawAdmDate.slice(0, 4)}`
                      : (rawAdmDate ? rawAdmDate.replace(/-/g, '/') : '—');
                    const relativeVal = p.motherName || p.relationName || p.attenderName || '—';
                    const rawCaseType = String(p.caseType || 'NON MLC').trim().toUpperCase();
                    const isMlc = rawCaseType === 'MLC' || (rawCaseType.includes('MLC') && !rawCaseType.includes('NON'));
                    const caseTypeLabel = isMlc ? 'MLC' : 'NON MLC';

                    return (
                      <tr
                        key={fullIp || idx}
                        onClick={() => {
                          setIpNumber(cleanId);
                          setIsDropdownOpen(false);
                          setIpFourDigitSearch('');
                          handleFindPatient(null, p);
                        }}
                        style={{
                          borderBottom: '1px solid #e2e8f0',
                          backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafc',
                          cursor: 'pointer'
                        }}
                      >
                        <td style={{ padding: '0.9rem 0.9rem', fontFamily: 'monospace', fontWeight: 900, fontSize: '1.02rem', color: '#1d4ed8', whiteSpace: 'nowrap' }}>
                          {fullIp}
                        </td>
                        <td style={{ padding: '0.9rem 0.9rem', fontWeight: 800, fontSize: '0.98rem', color: '#0f172a' }}>
                          {p.patientName || '—'}
                        </td>
                        <td style={{ padding: '0.9rem 0.9rem', fontWeight: 700, fontSize: '0.94rem', color: '#1e293b', whiteSpace: 'nowrap' }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                            <Calendar size={15} color="#1d4ed8" />
                            <span>{admDateFormatted}</span>
                          </span>
                        </td>
                        <td style={{ padding: '0.9rem 0.9rem', fontWeight: 700, fontSize: '0.94rem', color: '#1e293b' }}>
                          {relativeVal}
                        </td>
                        <td style={{ padding: '0.9rem 0.9rem', textAlign: 'center', whiteSpace: 'nowrap' }}>
                          <span
                            style={{
                              display: 'inline-block',
                              backgroundColor: isMlc ? '#fee2e2' : '#dcfce7',
                              color: isMlc ? '#b91c1c' : '#15803d',
                              border: `1px solid ${isMlc ? '#fca5a5' : '#86efac'}`,
                              fontWeight: 900,
                              fontSize: '0.82rem',
                              padding: '3px 12px',
                              borderRadius: '8px',
                              minWidth: '78px'
                            }}
                          >
                            {caseTypeLabel}
                          </span>
                        </td>
                        <td style={{ padding: '0.9rem 0.9rem', textAlign: 'center', whiteSpace: 'nowrap' }}>
                          <span style={{ display: 'inline-block', backgroundColor: '#dcfce7', color: '#15803d', border: '1px solid #86efac', fontWeight: 900, fontSize: '0.84rem', padding: '4px 12px', borderRadius: '8px' }}>
                            {p.canonicalWardName || p.wardName || selectedWard}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* CENTRE SCREEN WARNING POPUP — DISCHARGE NOT ALLOWED (TEMPORARY ACTIVE PATIENT) */}
      {tempDischargeBlockedWarning && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.72)',
            zIndex: 10095,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem'
          }}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '16px',
              maxWidth: '500px',
              width: '100%',
              overflow: 'hidden',
              border: '3px solid #dc2626',
              boxShadow: '0 24px 60px rgba(0, 0, 0, 0.45)',
              textAlign: 'center',
              padding: '1.35rem 1.5rem'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '10px' }}>
              <AlertTriangle size={56} color="#dc2626" fill="#fecaca" />
            </div>

            <div style={{ backgroundColor: '#dc2626', color: '#ffffff', padding: '0.6rem 1.2rem', borderRadius: '10px', fontSize: '1.25rem', fontWeight: 900, letterSpacing: '0.7px', marginBottom: '10px' }}>
              DISCHARGE NOT ALLOWED
            </div>

            <div style={{ marginBottom: '12px' }}>
              <span style={{ display: 'inline-block', backgroundColor: '#fee2e2', color: '#991b1b', padding: '4px 18px', borderRadius: '999px', fontSize: '0.96rem', fontWeight: 900 }}>
                Temporary Active Patient
              </span>
            </div>

            {tempDischargeBlockedWarning.ipNumber && (
              <div style={{ backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '7px 12px', fontSize: '0.86rem', fontWeight: 700, color: '#0f172a', marginBottom: '10px' }}>
                <span style={{ fontFamily: 'monospace', color: '#1d4ed8', fontWeight: 900 }}>{tempDischargeBlockedWarning.ipNumber}</span>
                {tempDischargeBlockedWarning.patientName ? ` — ${tempDischargeBlockedWarning.patientName}` : ''}
                {tempDischargeBlockedWarning.destinationWard ? ` (${tempDischargeBlockedWarning.destinationWard})` : ''}
              </div>
            )}

            <p style={{ margin: '0 0 10px 0', fontSize: '0.96rem', fontWeight: 800, color: '#0f172a', lineHeight: 1.45 }}>
              This patient belongs to Temporary Active Patients.<br />Discharge is not allowed.
            </p>

            <p style={{ margin: '0 0 16px 0', fontSize: '0.92rem', fontWeight: 800, color: '#0f172a', borderTop: '1px solid #e2e8f0', paddingTop: '10px', lineHeight: 1.55 }}>
              இந்த நோயாளர் Temporary Active Patients பட்டியலில் உள்ளார். இவரை Discharge செய்ய அனுமதி இல்லை.
            </p>

            <button
              type="button"
              onClick={() => setTempDischargeBlockedWarning(null)}
              style={{
                minWidth: '180px',
                padding: '0.72rem 2rem',
                borderRadius: '10px',
                border: 'none',
                backgroundColor: '#16a34a',
                color: '#ffffff',
                fontSize: '1.05rem',
                fontWeight: 900,
                cursor: 'pointer',
                letterSpacing: '0.5px',
                boxShadow: '0 4px 12px rgba(22, 163, 74, 0.35)'
              }}
            >
              ✓ OK
            </button>
          </div>
        </div>
      )}

    </div>
  );
}

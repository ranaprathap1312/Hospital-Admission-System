import React, { useState, useEffect, useRef } from 'react';
import { Calendar, Clock, AlertTriangle } from 'lucide-react';

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAY_SHORT = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

export function getTodayIsoDate(offsetMs = 0) {
  const now = new Date(Date.now() + offsetMs);
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function formatIsoToDmyDash(dateStr) {
  if (!dateStr) return formatIsoToDmyDash(getTodayIsoDate());
  const clean = String(dateStr).trim().split(/[T\s]/)[0];
  const ymd = clean.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (ymd) {
    return `${ymd[3].padStart(2, '0')}-${ymd[2].padStart(2, '0')}-${ymd[1]}`;
  }
  const dmy = clean.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (dmy) {
    return `${dmy[1].padStart(2, '0')}-${dmy[2].padStart(2, '0')}-${dmy[3]}`;
  }
  return clean;
}

export function formatDmyToIso(dateStr) {
  if (!dateStr) return getTodayIsoDate();
  const clean = String(dateStr).trim().split(/[T\s]/)[0];
  const ymd = clean.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (ymd) {
    return `${ymd[1]}-${ymd[2].padStart(2, '0')}-${ymd[3].padStart(2, '0')}`;
  }
  const dmy = clean.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  return getTodayIsoDate();
}

export function isFutureDischargeDate(dateStr, offsetMs = 0) {
  const candidateIso = formatDmyToIso(dateStr);
  const todayIso = getTodayIsoDate(offsetMs);
  return candidateIso > todayIso;
}

export function isNotTodayDischargeDate(dateStr, offsetMs = 0) {
  const candidateIso = formatDmyToIso(dateStr);
  const todayIso = getTodayIsoDate(offsetMs);
  return candidateIso !== todayIso;
}

// Always-unlocked session so Discharge Date can be picked directly from Calendar without OTP lock
export function getActiveDischargeDateOtpSession() {
  return {
    unlocked: true,
    verifiedAt: new Date().toISOString(),
    expiresAt: Date.now() + 24 * 60 * 60 * 1000
  };
}

export function clearDischargeDateOtpSession() {
  // No-op: Discharge Date is always unlocked via Calendar Picker
}

export async function recordDischargeDateEditAuditLog(params = {}) {
  return { success: true, log: params };
}

// Strict Enter-Key 12-Hour Time Parser:
// Does NOT reformat while typing; formats ONLY when user presses ENTER.
export function parseStrictSmartTime(raw) {
  const s = String(raw || '').trim();
  if (!s) {
    return { valid: false, error: 'Discharge Time is required. Type e.g. 1230P or 1230A and press Enter.' };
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
      return { valid: false, error: 'Invalid time! Hour must be 01–12 and Minute 00–59.' };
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

export default function DischargeDateOtpControl({
  dischargeDate,
  onChangeDischargeDate,
  dischargeTime,
  onChangeDischargeTime,
  useDashFormat = true,
  serverTimeOffsetMs = 0
}) {
  const displayDmy = formatIsoToDmyDash(dischargeDate || getTodayIsoDate(serverTimeOffsetMs));
  const [calOpen, setCalOpen] = useState(false);
  const [timeError, setTimeError] = useState('');
  const wrapRef = useRef(null);

  const parseDmyParts = (dmy) => {
    const m = String(dmy || '').match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
    if (m) return { d: parseInt(m[1], 10), m: parseInt(m[2], 10) - 1, y: parseInt(m[3], 10) };
    const now = new Date(Date.now() + serverTimeOffsetMs);
    return { d: now.getDate(), m: now.getMonth(), y: now.getFullYear() };
  };

  const selected = parseDmyParts(displayDmy);
  const [viewMonth, setViewMonth] = useState(selected.m);
  const [viewYear, setViewYear] = useState(selected.y);

  useEffect(() => {
    if (calOpen) {
      const s = parseDmyParts(displayDmy);
      setViewMonth(s.m);
      setViewYear(s.y);
    }
  }, [calOpen, displayDmy]);

  useEffect(() => {
    if (!calOpen) return;
    const onOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setCalOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('touchstart', onOutside, { passive: true });
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('touchstart', onOutside);
    };
  }, [calOpen]);

  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const firstDay = new Date(viewYear, viewMonth, 1).getDay();
  const cells = [];
  for (let i = 0; i < firstDay; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  const handlePickDay = (dayNum) => {
    const dd = String(dayNum).padStart(2, '0');
    const mm = String(viewMonth + 1).padStart(2, '0');
    const dmyVal = `${dd}-${mm}-${viewYear}`;
    if (onChangeDischargeDate) {
      onChangeDischargeDate(useDashFormat ? dmyVal : formatDmyToIso(dmyVal));
    }
    setCalOpen(false);
  };

  const handleTimeKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const res = parseStrictSmartTime(e.currentTarget.value);
      if (res.valid) {
        setTimeError('');
        if (onChangeDischargeTime) onChangeDischargeTime(res.formatted);
      } else {
        setTimeError(res.error);
      }
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', width: '100%' }}>
      {/* 1. Discharge Date * (Calendar Auto-Open Only, ReadOnly — No Manual Typing) */}
      <div ref={wrapRef} style={{ position: 'relative' }}>
        <label style={{ display: 'block', fontSize: '0.9rem', fontWeight: 900, color: '#0f172a', marginBottom: '0.3rem' }}>
          Discharge Date <span style={{ color: '#dc2626' }}>*</span>
        </label>
        <div
          onClick={() => setCalOpen(true)}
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
          <span style={{ padding: '0 0.85rem', height: '46px', background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)', color: '#ffffff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <Calendar size={19} />
          </span>
          <input
            type="text"
            readOnly
            inputMode="none"
            value={displayDmy}
            onClick={() => setCalOpen(true)}
            onFocus={() => setCalOpen(true)}
            onKeyDown={(e) => { e.preventDefault(); setCalOpen(true); }}
            style={{
              flex: 1,
              minWidth: 0,
              padding: '0.62rem 0.9rem',
              border: 'none',
              outline: 'none',
              backgroundColor: 'transparent',
              color: '#0f172a',
              fontSize: '1.05rem',
              fontWeight: 900,
              letterSpacing: '0.5px',
              cursor: 'pointer',
              caretColor: 'transparent'
            }}
          />
          <span style={{ marginRight: '0.65rem', padding: '0.28rem 0.7rem', borderRadius: '7px', background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)', color: '#ffffff', fontSize: '0.78rem', fontWeight: 900 }}>
            Select Date
          </span>
        </div>

        {calOpen && (
          <div
            style={{
              position: 'absolute',
              top: 'calc(100% + 6px)',
              left: 0,
              zIndex: 999,
              width: '305px',
              maxWidth: '92vw',
              backgroundColor: '#ffffff',
              border: '2px solid #2563eb',
              borderRadius: '12px',
              boxShadow: '0 18px 42px rgba(15, 23, 42, 0.28)',
              overflow: 'hidden'
            }}
          >
            <div style={{ background: 'linear-gradient(90deg, #1d4ed8 0%, #2563eb 100%)', color: '#ffffff', padding: '0.55rem 0.75rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <button
                type="button"
                onClick={() => { if (viewMonth === 0) { setViewMonth(11); setViewYear((y) => y - 1); } else setViewMonth((m) => m - 1); }}
                style={{ backgroundColor: 'rgba(255,255,255,0.22)', color: '#ffffff', border: 'none', borderRadius: '6px', width: '30px', height: '30px', fontWeight: 900, fontSize: '1rem', cursor: 'pointer' }}
              >
                ‹
              </button>
              <div style={{ fontWeight: 900, fontSize: '0.94rem' }}>{MONTH_NAMES[viewMonth]} {viewYear}</div>
              <button
                type="button"
                onClick={() => { if (viewMonth === 11) { setViewMonth(0); setViewYear((y) => y + 1); } else setViewMonth((m) => m + 1); }}
                style={{ backgroundColor: 'rgba(255,255,255,0.22)', color: '#ffffff', border: 'none', borderRadius: '6px', width: '30px', height: '30px', fontWeight: 900, fontSize: '1rem', cursor: 'pointer' }}
              >
                ›
              </button>
            </div>

            <div style={{ padding: '0.55rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '4px', marginBottom: '4px' }}>
                {WEEKDAY_SHORT.map((wd) => (
                  <div key={wd} style={{ textAlign: 'center', fontSize: '0.75rem', fontWeight: 900, color: '#475569', padding: '2px 0' }}>{wd}</div>
                ))}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '4px' }}>
                {cells.map((day, idx) => {
                  if (!day) return <div key={`e-${idx}`} />;
                  const isSel = day === selected.d && viewMonth === selected.m && viewYear === selected.y;
                  return (
                    <button
                      key={day}
                      type="button"
                      onClick={() => handlePickDay(day)}
                      style={{
                        padding: '0.42rem 0',
                        borderRadius: '7px',
                        border: isSel ? '2px solid #1d4ed8' : '1px solid #e2e8f0',
                        backgroundColor: isSel ? '#2563eb' : '#f8fafc',
                        color: isSel ? '#ffffff' : '#0f172a',
                        fontWeight: 900,
                        fontSize: '0.86rem',
                        cursor: 'pointer'
                      }}
                    >
                      {day}
                    </button>
                  );
                })}
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '0.55rem', paddingTop: '0.45rem', borderTop: '1px solid #e2e8f0' }}>
                <button
                  type="button"
                  onClick={() => {
                    const todayDmy = formatIsoToDmyDash(getTodayIsoDate(serverTimeOffsetMs));
                    if (onChangeDischargeDate) onChangeDischargeDate(useDashFormat ? todayDmy : formatDmyToIso(todayDmy));
                    setCalOpen(false);
                  }}
                  style={{ backgroundColor: '#dbeafe', color: '#1d4ed8', border: '1px solid #93c5fd', borderRadius: '6px', padding: '0.3rem 0.7rem', fontWeight: 900, fontSize: '0.78rem', cursor: 'pointer' }}
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => setCalOpen(false)}
                  style={{ backgroundColor: '#fee2e2', color: '#dc2626', border: '1px solid #fca5a5', borderRadius: '6px', padding: '0.3rem 0.7rem', fontWeight: 900, fontSize: '0.78rem', cursor: 'pointer' }}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 2. Discharge Time * (Smart Typing — Formats ONLY on ENTER Key) */}
      <div>
        <label style={{ display: 'block', fontSize: '0.9rem', fontWeight: 900, color: '#0f172a', marginBottom: '0.3rem' }}>
          Discharge Time <span style={{ color: '#dc2626' }}>*</span>
        </label>
        <div style={{ display: 'flex', alignItems: 'center', border: timeError ? '2px solid #dc2626' : '2px solid #2563eb', borderRadius: '10px', backgroundColor: '#ffffff', overflow: 'hidden', boxShadow: '0 3px 10px rgba(37, 99, 235, 0.16)' }}>
          <span style={{ padding: '0 0.85rem', height: '46px', background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)', color: '#ffffff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <Clock size={19} />
          </span>
          <input
            type="text"
            value={dischargeTime || ''}
            placeholder="Type e.g. 1230P or 1230A and press Enter"
            onFocus={(e) => e.target.select()}
            onChange={(e) => {
              setTimeError('');
              if (onChangeDischargeTime) onChangeDischargeTime(e.target.value);
            }}
            onKeyDown={handleTimeKeyDown}
            style={{
              flex: 1,
              minWidth: 0,
              padding: '0.62rem 0.9rem',
              border: 'none',
              outline: 'none',
              backgroundColor: '#ffffff',
              color: '#0f172a',
              fontSize: '1.05rem',
              fontWeight: 900,
              letterSpacing: '0.4px'
            }}
          />
          <span style={{ marginRight: '0.65rem', fontSize: '0.74rem', fontWeight: 800, color: '#1d4ed8', backgroundColor: '#eff6ff', border: '1px solid #bfdbfe', padding: '0.22rem 0.55rem', borderRadius: '6px', whiteSpace: 'nowrap' }}>
            Press Enter
          </span>
        </div>
        {timeError && (
          <div style={{ marginTop: '0.35rem', color: '#dc2626', fontSize: '0.82rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '5px' }}>
            <AlertTriangle size={14} /> <span>{timeError}</span>
          </div>
        )}
      </div>
    </div>
  );
}

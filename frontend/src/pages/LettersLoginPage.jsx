import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Mail,
  Lock,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Send,
  FileText,
  RefreshCw,
} from 'lucide-react';
import './LoginPage.css';

const FIXED_USERNAME = 'Rajaji.gvChat@gmail.com';
const LETTERS_OTP_API = '/api/letters-otp';

const LettersLoginPage = () => {
  const navigate = useNavigate();
  const [otp, setOtp] = useState('');
  const [challenge, setChallenge] = useState(null);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [expirySeconds, setExpirySeconds] = useState(0);

  useEffect(() => {
    if (resendCooldown <= 0) return undefined;
    const t = setTimeout(() => setResendCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(t);
  }, [resendCooldown]);

  useEffect(() => {
    if (expirySeconds <= 0) return undefined;
    const t = setTimeout(() => setExpirySeconds((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(t);
  }, [expirySeconds]);

  const handleSendOtp = async () => {
    setError('');
    setSuccess('');
    setSendingOtp(true);
    try {
      const res = await fetch(`${LETTERS_OTP_API}/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: FIXED_USERNAME }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setError(data.error || 'Failed to send OTP email. Please try again.');
        return;
      }
      setChallenge(data.challenge);
      setResendCooldown(30);
      setExpirySeconds(300); // 5 minutes
      setSuccess(`4-digit OTP sent to ${FIXED_USERNAME} (valid for 5 minutes).`);
    } catch (err) {
      setError(err.message || 'Network error while sending OTP.');
    } finally {
      setSendingOtp(false);
    }
  };

  const handleVerifyAndLogin = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    const cleanOtp = String(otp || '').trim();
    if (!/^\d{4}$/.test(cleanOtp)) {
      setError('Please enter the 4-digit OTP received in your email.');
      return;
    }
    if (!challenge) {
      setError('Please click "Send OTP" first.');
      return;
    }

    setVerifying(true);
    try {
      const res = await fetch(`${LETTERS_OTP_API}/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ otp: cleanOtp, challenge }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success || !data.token) {
        setError(data.error || 'Invalid or expired OTP.');
        return;
      }

      localStorage.setItem('lettersToken', data.token);
      sessionStorage.setItem('letterUsername', FIXED_USERNAME);
      sessionStorage.setItem('letterRole', 'LETTERS_ADMIN');
      setSuccess('OTP verified! Opening Letters Management System...');
      navigate('/letters-dashboard', { replace: true });
    } catch (err) {
      setError(err.message || 'Network error during OTP verification.');
    } finally {
      setVerifying(false);
    }
  };

  const fmtTimer = (sec) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'linear-gradient(135deg, #e0f2fe 0%, #f8fafc 55%, #dbeafe 100%)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1.25rem',
        fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
      }}
    >
      <button
        type="button"
        onClick={() => navigate('/departments')}
        style={{
          position: 'fixed',
          top: '14px',
          left: '16px',
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          backgroundColor: '#ffffff',
          color: '#0f2d5c',
          border: '1.5px solid #93c5fd',
          borderRadius: '8px',
          padding: '6px 12px',
          fontWeight: '800',
          fontSize: '0.82rem',
          cursor: 'pointer',
          boxShadow: '0 2px 8px rgba(15, 45, 92, 0.1)',
        }}
      >
        <ArrowLeft size={15} /> Back to Portal
      </button>

      <div
        style={{
          maxWidth: '920px',
          width: '100%',
          backgroundColor: '#ffffff',
          borderRadius: '16px',
          border: '2px solid #1d4ed8',
          boxShadow: '0 20px 45px rgba(15, 45, 92, 0.18)',
          overflow: 'hidden',
        }}
      >
        {/* Top Hospital Banner */}
        <div
          style={{
            background: 'linear-gradient(90deg, #0b2d5c 0%, #1d4ed8 100%)',
            color: '#ffffff',
            padding: '14px 20px',
            display: 'flex',
            alignItems: 'center',
            gap: '14px',
          }}
        >
          <img
            src="/new_logo.jpg"
            alt="GH Logo"
            style={{ width: '54px', height: '54px', borderRadius: '50%', objectFit: 'cover', border: '2px solid #facc15' }}
          />
          <div style={{ flex: 1, textAlign: 'center', paddingRight: '40px' }}>
            <div style={{ fontSize: '1.2rem', fontWeight: '900', letterSpacing: '0.4px' }}>
              GOVERNMENT HOSPITAL, VIRUDHACHALAM
            </div>
            <div style={{ fontSize: '0.78rem', color: '#dbeafe', fontWeight: '700' }}>
              Cuddalore District
            </div>
            <div
              style={{
                display: 'inline-block',
                marginTop: '5px',
                backgroundColor: '#ffffff',
                color: '#0b2d5c',
                padding: '3px 16px',
                borderRadius: '999px',
                fontSize: '0.84rem',
                fontWeight: '900',
              }}
            >
              Hospital Letters Management System (மருத்துவமனை கடிதங்கள் மேலாண்மை அமைப்பு)
            </div>
          </div>
        </div>

        {/* Main OTP Login Card */}
        <div
          style={{
            padding: '1.5rem 1.75rem',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
            gap: '1.5rem',
            alignItems: 'center',
          }}
        >
          {/* Left Visual Info */}
          <div
            style={{
              backgroundColor: '#eff6ff',
              border: '1.5px solid #bfdbfe',
              borderRadius: '12px',
              padding: '1.25rem',
              textAlign: 'center',
            }}
          >
            <img
              src="/new_logo.jpg"
              alt="Official Letters"
              style={{ width: '84px', height: '84px', borderRadius: '50%', objectFit: 'cover', border: '3px solid #1d4ed8', marginBottom: '0.75rem' }}
            />
            <div style={{ fontSize: '1rem', fontWeight: '900', color: '#0f2d5c', marginBottom: '4px' }}>
              Official Letters Portal
            </div>
            <div style={{ fontSize: '0.8rem', color: '#334155', fontWeight: '600', lineHeight: 1.5 }}>
              4-Digit OTP Secure Login
              <br />
              Model Letter – 1, Model Letter – 2 &amp; Model Letter – 3
            </div>
          </div>

          {/* Right Fixed-Username 4-Digit OTP Form */}
          <form onSubmit={handleVerifyAndLogin} style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            <div style={{ textAlign: 'center' }}>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '1.1rem', fontWeight: '900', color: '#0f2d5c' }}>
                <Lock size={19} color="#1d4ed8" />
                <span>Letters Login (கடிதங்கள் உள்நுழைவு)</span>
              </div>
            </div>

            {error && (
              <div
                style={{
                  backgroundColor: '#fef2f2',
                  border: '1px solid #fca5a5',
                  color: '#991b1b',
                  borderRadius: '8px',
                  padding: '8px 12px',
                  fontSize: '0.82rem',
                  fontWeight: '700',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '7px',
                }}
              >
                <AlertCircle size={16} />
                <span>{error}</span>
              </div>
            )}

            {success && (
              <div
                style={{
                  backgroundColor: '#dcfce7',
                  border: '1px solid #86efac',
                  color: '#166534',
                  borderRadius: '8px',
                  padding: '8px 12px',
                  fontSize: '0.82rem',
                  fontWeight: '700',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '7px',
                }}
              >
                <CheckCircle2 size={16} />
                <span>{success}</span>
              </div>
            )}

            <div>
              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: '800', color: '#1e3a8a', marginBottom: '4px' }}>
                Username / பயனர் பெயர் (Fixed)
              </label>
              <div style={{ position: 'relative' }}>
                <Mail size={16} color="#1d4ed8" style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)' }} />
                <input
                  type="text"
                  readOnly
                  value={FIXED_USERNAME}
                  style={{
                    width: '100%',
                    padding: '9px 10px 9px 34px',
                    borderRadius: '8px',
                    border: '1.5px solid #93c5fd',
                    backgroundColor: '#f1f5f9',
                    color: '#0f172a',
                    fontWeight: '800',
                    fontSize: '0.9rem',
                    boxSizing: 'border-box',
                    cursor: 'not-allowed',
                  }}
                />
              </div>
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                <label style={{ fontSize: '0.78rem', fontWeight: '800', color: '#1e3a8a' }}>
                  Enter 4-Digit OTP / OTP-ஐ உள்ளிடவும்
                </label>
                {expirySeconds > 0 && (
                  <span style={{ fontSize: '0.72rem', fontWeight: '800', color: '#dc2626' }}>
                    Expires in {fmtTimer(expirySeconds)}
                  </span>
                )}
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="4-digit OTP"
                  style={{
                    flex: 1,
                    padding: '9px 12px',
                    borderRadius: '8px',
                    border: '1.5px solid #2563eb',
                    fontSize: '1.05rem',
                    fontWeight: '900',
                    letterSpacing: '6px',
                    textAlign: 'center',
                    boxSizing: 'border-box',
                  }}
                />
                <button
                  type="button"
                  disabled={sendingOtp || resendCooldown > 0}
                  onClick={handleSendOtp}
                  style={{
                    backgroundColor: resendCooldown > 0 ? '#94a3b8' : '#0369a1',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '8px',
                    padding: '9px 14px',
                    fontSize: '0.8rem',
                    fontWeight: '800',
                    cursor: sendingOtp || resendCooldown > 0 ? 'not-allowed' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {sendingOtp ? <Loader2 size={15} className="spin" /> : challenge ? <RefreshCw size={15} /> : <Send size={15} />}
                  <span>
                    {sendingOtp
                      ? 'Sending...'
                      : resendCooldown > 0
                      ? `Resend (${resendCooldown}s)`
                      : challenge
                      ? 'Resend OTP'
                      : 'Send OTP'}
                  </span>
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={verifying || otp.length !== 4}
              style={{
                backgroundColor: verifying || otp.length !== 4 ? '#94a3b8' : '#15803d',
                color: '#ffffff',
                border: 'none',
                borderRadius: '8px',
                padding: '10px 16px',
                fontSize: '0.92rem',
                fontWeight: '900',
                cursor: verifying || otp.length !== 4 ? 'not-allowed' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
              }}
            >
              {verifying ? <Loader2 size={17} className="spin" /> : <CheckCircle2 size={17} />}
              <span>{verifying ? 'Verifying OTP...' : 'Verify OTP & Login / உள்நுழைய'}</span>
            </button>
          </form>
        </div>

        {/* Bottom Three Letter Models Strip */}
        <div
          style={{
            backgroundColor: '#f8fafc',
            borderTop: '1px solid #e2e8f0',
            padding: '0.9rem 1.5rem',
          }}
        >
          <div style={{ textAlign: 'center', fontSize: '0.8rem', fontWeight: '800', color: '#475569', marginBottom: '0.6rem' }}>
            Letter Models / கடித மாதிரிகள்
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem' }}>
            {[
              { title: 'Model Letter – 1', sub: 'அதிகாரப்பூர்வ கடிதம்', bg: '#eff6ff', border: '#93c5fd', color: '#1e3a8a' },
              { title: 'Model Letter – 2', sub: 'கடித மாதிரி – 2', bg: '#f5f3ff', border: '#c4b5fd', color: '#5b21b6' },
              { title: 'Model Letter – 3', sub: 'கடித மாதிரி – 3', bg: '#fff7ed', border: '#fdba74', color: '#9a3412' },
            ].map((m) => (
              <div
                key={m.title}
                style={{
                  backgroundColor: m.bg,
                  border: `1.5px solid ${m.border}`,
                  borderRadius: '8px',
                  padding: '0.55rem 0.85rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                }}
              >
                <FileText size={20} color={m.color} />
                <div>
                  <div style={{ fontSize: '0.84rem', fontWeight: '900', color: m.color }}>{m.title}</div>
                  <div style={{ fontSize: '0.74rem', fontWeight: '700', color: '#334155' }}>{m.sub}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default LettersLoginPage;

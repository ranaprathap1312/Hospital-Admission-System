import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Mail, ShieldCheck, KeyRound, ArrowLeft, RefreshCw, CheckCircle2, AlertCircle } from 'lucide-react';
import tnLogo from '../../asserts/tn_logo.jpg';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'https://api.ghvdm.org';

const CmchisSalaryLoginPage = () => {
  const navigate = useNavigate();
  const [email, setEmail] = useState('rajaji.gh@gmail.com');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [resendTimer, setResendTimer] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [showAdminLogin, setShowAdminLogin] = useState(false);
  const [adminUser, setAdminUser] = useState('');
  const [adminPass, setAdminPass] = useState('');
  const [adminLoading, setAdminLoading] = useState(false);

  useEffect(() => {
    const existing = localStorage.getItem('cmchisSalaryToken');
    if (existing) {
      navigate('/cmchis-salary-dashboard', { replace: true });
    }
  }, [navigate]);

  useEffect(() => {
    if (resendTimer <= 0) return;
    const t = setTimeout(() => setResendTimer((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendTimer]);

  const handleSendOtp = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    const cleanEmail = email.trim().toLowerCase();
    if (cleanEmail !== 'rajaji.gh@gmail.com') {
      setErrorMsg('Authorized Username is rajaji.gh@gmail.com only.');
      return;
    }
    setSending(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/cmchis-salary/send-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error || 'Failed to send Gmail OTP.');
        return;
      }
      setOtpSent(true);
      setResendTimer(30);
      setInfoMsg(data.message || `6-Digit OTP sent to ${cleanEmail}. Check your Gmail inbox.`);
    } catch {
      setErrorMsg('Server connection error. Please try again.');
    } finally {
      setSending(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    if (!otp.trim() || otp.trim().length !== 6) {
      setErrorMsg('Please enter the 6-digit Gmail OTP.');
      return;
    }
    setVerifying(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/cmchis-salary/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim().toLowerCase(), otp: otp.trim() })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.token) {
        setErrorMsg(data.error || 'Invalid or expired OTP. Please try again.');
        return;
      }
      localStorage.setItem('cmchisSalaryToken', data.token);
      localStorage.setItem('cmchisSalaryEmail', data.email || 'rajaji.gh@gmail.com');
      localStorage.setItem('cmchisSalaryName', data.name || 'CMCHIS Salary Officer');
      navigate('/cmchis-salary-dashboard', { replace: true });
    } catch {
      setErrorMsg('Verification failed. Please check your connection.');
    } finally {
      setVerifying(false);
    }
  };

  const handleAdditionalAdminLogin = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    const u = adminUser.trim().toUpperCase();
    const p = adminPass.trim();
    if (u !== 'ADMIN' || p !== 'ADMIN') {
      setErrorMsg('Invalid Additional Admin credentials.');
      return;
    }
    setAdminLoading(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/auth/unified-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'ADMIN', password: 'ADMIN' }),
      });
      const data = await res.json();
      if (res.ok && data.token) {
        localStorage.setItem('cmchisSalaryToken', data.token);
        localStorage.setItem('token', data.token);
        localStorage.setItem('jwtToken', data.token);
        localStorage.setItem('cmchisSalaryUser', 'ADMIN');
        navigate('/cmchis-salary-dashboard', { replace: true });
      } else {
        setErrorMsg(data.message || 'Additional Admin login failed.');
      }
    } catch {
      setErrorMsg('Network error. Please try again.');
    } finally {
      setAdminLoading(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', background: 'linear-gradient(135deg, #071b44 0%, #0f3b7a 55%, #1e40af 100%)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '1.25rem', fontFamily: "'Segoe UI', Roboto, Arial, sans-serif" }}>
      <div style={{ width: '100%', maxWidth: '470px', backgroundColor: '#ffffff', borderRadius: '1rem', border: '2px solid #93c5fd', boxShadow: '0 24px 60px rgba(0,0,0,0.4)', overflow: 'hidden' }}>
        {/* Header */}
        <div style={{ background: 'linear-gradient(90deg, #071b44 0%, #1d4ed8 100%)', color: '#ffffff', padding: '1.25rem 1.35rem', textAlign: 'center' }}>
          <img src={tnLogo} alt="TN Emblem" style={{ width: '56px', height: '56px', borderRadius: '50%', border: '2px solid #facc15', backgroundColor: '#ffffff', padding: '2px', marginBottom: '0.55rem' }} />
          <div style={{ fontSize: '1.08rem', fontWeight: 900, letterSpacing: '0.3px' }}>GOVERNMENT HOSPITAL, VIRUDHACHALAM</div>
          <div style={{ fontSize: '0.78rem', color: '#bfdbfe', fontWeight: 700, marginTop: '2px' }}>CUDDALORE DISTRICT</div>
          <div style={{ marginTop: '0.6rem', display: 'inline-block', backgroundColor: '#facc15', color: '#071b44', padding: '0.28rem 0.9rem', borderRadius: '999px', fontSize: '0.84rem', fontWeight: 900 }}>
            CMCHIS SALARY — GMAIL OTP LOGIN
          </div>
        </div>

        <div style={{ padding: '1.4rem 1.5rem' }}>
          {errorMsg && (
            <div style={{ backgroundColor: '#fef2f2', border: '1.5px solid #fca5a5', color: '#b91c1c', borderRadius: '0.5rem', padding: '0.65rem 0.85rem', marginBottom: '0.95rem', fontSize: '0.84rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
              <AlertCircle size={17} style={{ flexShrink: 0 }} /> <span>{errorMsg}</span>
            </div>
          )}

          {infoMsg && (
            <div style={{ backgroundColor: '#f0fdf4', border: '1.5px solid #86efac', color: '#166534', borderRadius: '0.5rem', padding: '0.65rem 0.85rem', marginBottom: '0.95rem', fontSize: '0.84rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
              <CheckCircle2 size={17} style={{ flexShrink: 0 }} /> <span>{infoMsg}</span>
            </div>
          )}

          <form onSubmit={otpSent ? handleVerifyOtp : handleSendOtp} style={{ display: 'flex', flexDirection: 'column', gap: '0.95rem' }}>
            <div>
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.84rem', fontWeight: 800, color: '#0f294a', marginBottom: '5px' }}>
                <Mail size={15} color="#1d4ed8" /> Username (Gmail ID) *
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                placeholder="rajaji.gh@gmail.com"
                style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: '0.5rem', border: '1.5px solid #93c5fd', fontSize: '0.95rem', fontWeight: 800, color: '#0f172a', backgroundColor: '#eff6ff', boxSizing: 'border-box' }}
              />
            </div>

            {!otpSent ? (
              <button
                type="submit"
                disabled={sending}
                style={{ width: '100%', padding: '0.75rem', borderRadius: '0.55rem', border: 'none', background: 'linear-gradient(90deg, #1d4ed8 0%, #0f3b7a 100%)', color: '#ffffff', fontWeight: 900, fontSize: '0.95rem', cursor: sending ? 'wait' : 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '8px', boxShadow: '0 4px 12px rgba(29, 78, 216, 0.35)' }}
              >
                <Mail size={18} />
                <span>{sending ? 'Sending Gmail OTP...' : 'Send Gmail OTP'}</span>
              </button>
            ) : (
              <>
                <div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.84rem', fontWeight: 800, color: '#0f294a', marginBottom: '5px' }}>
                    <KeyRound size={15} color="#15803d" /> Password (6-Digit Gmail OTP) *
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    autoFocus
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="Enter 6-Digit Gmail OTP"
                    required
                    style={{ width: '100%', padding: '0.72rem 0.85rem', borderRadius: '0.5rem', border: '2px solid #16a34a', fontSize: '1.25rem', fontWeight: 900, letterSpacing: '6px', textAlign: 'center', color: '#0f172a', backgroundColor: '#ffffff', boxSizing: 'border-box' }}
                  />
                </div>

                <button
                  type="submit"
                  disabled={verifying}
                  style={{ width: '100%', padding: '0.75rem', borderRadius: '0.55rem', border: 'none', background: 'linear-gradient(90deg, #16a34a 0%, #15803d 100%)', color: '#ffffff', fontWeight: 900, fontSize: '0.96rem', cursor: verifying ? 'wait' : 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '8px', boxShadow: '0 4px 12px rgba(22, 163, 74, 0.35)' }}
                >
                  <ShieldCheck size={19} />
                  <span>{verifying ? 'Verifying OTP...' : 'Verify OTP & Login'}</span>
                </button>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.8rem' }}>
                  <span style={{ color: '#475569', fontWeight: 600 }}>OTP sent to <strong>{email}</strong></span>
                  <button
                    type="button"
                    disabled={resendTimer > 0 || sending}
                    onClick={handleSendOtp}
                    style={{ background: 'none', border: 'none', color: resendTimer > 0 ? '#94a3b8' : '#1d4ed8', fontWeight: 800, cursor: resendTimer > 0 ? 'not-allowed' : 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                  >
                    <RefreshCw size={13} /> {resendTimer > 0 ? `Resend in ${resendTimer}s` : 'Resend OTP'}
                  </button>
                </div>
              </>
            )}
          </form>

          <div style={{ marginTop: '1.15rem', paddingTop: '0.9rem', borderTop: '1px solid #e2e8f0', textAlign: 'center' }}>
            <button
              type="button"
              onClick={() => setShowAdminLogin((v) => !v)}
              style={{ background: 'none', border: '1px solid #cbd5e1', borderRadius: '0.45rem', padding: '0.4rem 0.75rem', color: '#0f294a', fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer', marginBottom: showAdminLogin ? '0.8rem' : '0.6rem', width: '100%' }}
            >
              {showAdminLogin ? 'Hide Additional Admin Login' : 'Additional Admin Login'}
            </button>
            {showAdminLogin && (
              <form onSubmit={handleAdditionalAdminLogin} style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', marginBottom: '0.85rem', textAlign: 'left', backgroundColor: '#f8fafc', padding: '0.75rem', borderRadius: '0.5rem', border: '1px solid #e2e8f0' }}>
                <input
                  type="text"
                  value={adminUser}
                  onChange={(e) => setAdminUser(e.target.value)}
                  placeholder="Username (ADMIN)"
                  required
                  style={{ width: '100%', padding: '0.5rem 0.7rem', borderRadius: '0.4rem', border: '1px solid #cbd5e1', fontSize: '0.88rem', boxSizing: 'border-box' }}
                />
                <input
                  type="password"
                  value={adminPass}
                  onChange={(e) => setAdminPass(e.target.value)}
                  placeholder="Password (ADMIN)"
                  required
                  style={{ width: '100%', padding: '0.5rem 0.7rem', borderRadius: '0.4rem', border: '1px solid #cbd5e1', fontSize: '0.88rem', boxSizing: 'border-box' }}
                />
                <button
                  type="submit"
                  disabled={adminLoading}
                  style={{ width: '100%', padding: '0.55rem', borderRadius: '0.45rem', border: 'none', backgroundColor: '#0f3b7a', color: '#ffffff', fontWeight: 800, fontSize: '0.86rem', cursor: adminLoading ? 'wait' : 'pointer' }}
                >
                  {adminLoading ? 'Signing in...' : 'Login as ADMIN'}
                </button>
              </form>
            )}
            <button
              type="button"
              onClick={() => navigate('/departments')}
              style={{ background: 'none', border: 'none', color: '#475569', fontWeight: 800, fontSize: '0.84rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <ArrowLeft size={15} /> Back to Departments Portal
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default CmchisSalaryLoginPage;

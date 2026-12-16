import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { ShieldAlert, Lock, Mail, ArrowLeft, Eye, EyeOff } from 'lucide-react';
import './OfficialLoginPage.css';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'https://api.ghvdm.org';

const OfficialLoginPage = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  
  const [error, setError] = useState('');
  const [formErrors, setFormErrors] = useState({});
  const [successMsg, setSuccessMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [step, setStep] = useState(1); // 1: Email/Pass, 2: OTP

  const navigate = useNavigate();

  const handleLoginStep1 = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setIsSubmitting(true);
    
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 15000);
      const response = await fetch(`${API_BASE_URL}/api/admin/official/login-step1`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      
      const data = await response.json();
      
      if (data.success && data.directAdmin && data.token) {
        localStorage.setItem('jwtToken', data.token);
        localStorage.setItem('token', data.token);
        localStorage.setItem('role', 'SUPER_ADMIN');
        sessionStorage.setItem('role', 'SUPER_ADMIN');
        navigate('/official-dashboard', { replace: true });
      } else if (data.success) {
        setStep(2);
        setSuccessMsg("Credentials accepted. An OTP has been sent to your email.");
      } else {
        setError(data.message || 'Invalid credentials or unauthorized');
      }
    } catch (err) {
      setError('Could not connect to the server.');
      console.error(err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResendOtp = async () => {
    setError('');
    setSuccessMsg('');
    setIsSubmitting(true);
    
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 15000);
      const response = await fetch(`${API_BASE_URL}/api/admin/official/login-step1`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      
      const data = await response.json();
      
      if (data.success) {
        setSuccessMsg("A new OTP has been sent to your email.");
      } else {
        setError(data.message || 'Failed to resend OTP.');
      }
    } catch (err) {
      setError('Could not connect to the server.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLoginStep2 = async (e) => {
    e.preventDefault();
    setError('');
    setIsSubmitting(true);
    
    try {
      const response = await fetch(`${API_BASE_URL}/api/admin/official/login-step2`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, otp })
      });
      
      const data = await response.json();
      
      if (data.success) {
        localStorage.setItem('jwtToken', data.token);
        localStorage.setItem('token', data.token);
        localStorage.setItem('role', 'SUPER_ADMIN');
        sessionStorage.setItem('role', 'SUPER_ADMIN');
        console.log('Official Login successful');
        navigate('/official-dashboard', { replace: true });
      } else {
        setError(data.message || 'Invalid OTP');
      }
    } catch (err) {
      setError('Could not connect to the server.');
      console.error(err);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="login-wrapper theme-official">
      <button type="button" onClick={() => navigate('/')} className="back-link">
        <ArrowLeft size={20} /> Back to Home
      </button>
      
      <div className="login-container">
        <div className="login-card">
        <div className="login-header">
          <div className="icon-container" style={{ padding: '0.25rem' }}>
            <img src="/new_logo.jpg" alt="TN Logo" style={{ width: '100%', height: '100%', objectFit: 'contain', borderRadius: '50%' }} />
          </div>
          <h2>{'Higher Official Login'}</h2>
          <p>{'Super Admin access requires 2-Factor Authentication'}</p>
        </div>

        {step === 1 ? (
          <form onSubmit={handleLoginStep1} className="login-form" noValidate>
            {error && <div className="error-message">{error}</div>}
            
            <div className="form-group">
              <label>{'Official Email Address'}</label>
              <div className="input-wrapper">
                <Mail className="input-icon" size={18} />
                <input 
                  type="email" 
                  placeholder={'Enter official email'} 
                  value={email}
                  onChange={(e) => {
                setEmail(e.target.value);
                if (formErrors.email) setFormErrors(prev => ({...prev, email: null}));
              }}
                  required
                />
              </div>
            </div>
            
            <div className="form-group">
              <label>{'Master Password'}</label>
              <div className="input-wrapper" style={{ position: 'relative' }}>
                <Lock className="input-icon" size={18} />
                <input 
                  type={showPassword ? 'text' : 'password'} 
                  placeholder={'Enter master password'} 
                  value={password}
                  onChange={(e) => {
                setPassword(e.target.value);
                if (formErrors.password) setFormErrors(prev => ({...prev, password: null}));
              }}
                  style={{ paddingRight: '2.5rem' }}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  style={{
                    position: 'absolute',
                    right: '0.75rem',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    color: '#64748b',
                    display: 'flex',
                    alignItems: 'center',
                    padding: 0,
                  }}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            <button type="submit" className="btn btn-primary btn-block" >
              {isSubmitting ? 'Verifying...' : 'Verify Credentials & Send OTP'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleLoginStep2} className="login-form">
            {error && <div className="error-message">{error}</div>}
            {successMsg && <div className="success-message-banner">{successMsg}</div>}
            
            <div className="form-group otp-section">
              <label>{'Enter 4-Digit OTP from Email'}</label>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <input 
                  type="text" 
                  placeholder="0000" 
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  maxLength="4"
                  required
                  autoFocus
                  style={{ flex: 1, padding: '0.75rem', borderRadius: '0.5rem', border: '1px solid #ccc', textAlign: 'center', fontSize: '1.25rem', letterSpacing: '0.3em', fontWeight: 'bold' }}
                />
              </div>
            </div>

            <button type="submit" className="btn btn-primary btn-block" >
              {isSubmitting ? 'Authenticating...' : 'Secure Login'}
            </button>
            
            <div style={{ textAlign: 'center', marginTop: '1rem' }}>
              <button 
                type="button" 
                onClick={handleResendOtp} 
                
                style={{ background: 'none', border: 'none', color: '#9ca3af', textDecoration: 'underline', cursor: 'pointer', fontSize: '0.875rem' }}
              >
                {"Didn't receive code? Resend OTP"}
              </button>
            </div>
          </form>
        )}
        </div>
      </div>
    </div>
  );
};

export default OfficialLoginPage;

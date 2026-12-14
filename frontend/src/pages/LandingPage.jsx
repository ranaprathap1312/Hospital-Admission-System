import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { ShieldPlus, Activity, Stethoscope, ChevronRight, ChevronDown, Lock, User, Eye, EyeOff, X, AlertCircle } from 'lucide-react';

import './LandingPage.css';

const PORTAL_UNLOCK_SESSION_KEY = 'ghvdm_home_portal_unlocked';

const LandingPage = () => {
  const [isPortalUnlocked, setIsPortalUnlocked] = useState(() => {
    try {
      const unlocked =
        localStorage.getItem(PORTAL_UNLOCK_SESSION_KEY) === 'true' ||
        sessionStorage.getItem(PORTAL_UNLOCK_SESSION_KEY) === 'true';
      if (unlocked) {
        localStorage.setItem(PORTAL_UNLOCK_SESSION_KEY, 'true');
        sessionStorage.setItem(PORTAL_UNLOCK_SESSION_KEY, 'true');
      }
      return unlocked;
    } catch {
      return false;
    }
  });
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [inputsReady, setInputsReady] = useState(false);

  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const dropdownRef = useRef(null);
  const usernameInputRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsDropdownOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  // Block browser password-manager autofill (e.g. rajaji.gh@gmail.com) when Login Window opens
  useEffect(() => {
    if (!isLoginModalOpen) {
      setInputsReady(false);
      return;
    }
    setLoginUsername('');
    setLoginPassword('');
    setLoginError('');
    const timer = setTimeout(() => {
      setInputsReady(true);
      setLoginUsername('');
      setLoginPassword('');
      if (usernameInputRef.current) {
        usernameInputRef.current.focus();
      }
    }, 120);
    return () => clearTimeout(timer);
  }, [isLoginModalOpen]);

  const handleTopLoginButtonClick = () => {
    if (!isPortalUnlocked) {
      setLoginUsername('');
      setLoginPassword('');
      setLoginError('');
      setShowPassword(false);
      setInputsReady(false);
      setIsLoginModalOpen(true);
    } else {
      setIsDropdownOpen((prev) => !prev);
    }
  };

  const handlePortalLoginSubmit = (e) => {
    e.preventDefault();
    const cleanUser = (loginUsername || '').trim().toLowerCase();
    const cleanPass = (loginPassword || '').trim().toLowerCase();
    if (cleanUser === 'ghvdm2023' && cleanPass === 'ghvdm230325') {
      try {
        localStorage.setItem(PORTAL_UNLOCK_SESSION_KEY, 'true');
        sessionStorage.setItem(PORTAL_UNLOCK_SESSION_KEY, 'true');
      } catch {}
      setIsPortalUnlocked(true);
      setIsLoginModalOpen(false);
      setLoginUsername('');
      setLoginPassword('');
      setLoginError('');
    } else {
      setLoginError('Invalid User Name or Password!');
    }
  };

  const handleManualPortalLogout = () => {
    try {
      localStorage.removeItem(PORTAL_UNLOCK_SESSION_KEY);
      sessionStorage.removeItem(PORTAL_UNLOCK_SESSION_KEY);
    } catch {}
    setIsPortalUnlocked(false);
    setIsDropdownOpen(false);
  };

  return (
    <div className="landing-wrapper">
      {/* Navbar */}
      <nav className="navbar glass-panel">
        <div className="container flex-between">
          <div className="logo">
            <Activity className="logo-icon" />
            <span className="logo-text">{'GOVT HOSPITAL VIRUDHACHALAM'}</span>
          </div>
          <div className="nav-actions" style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
            <div className="dropdown-container" ref={dropdownRef}>
              <button 
                className="btn btn-primary" 
                onClick={handleTopLoginButtonClick}
                style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}
              >
                {'Login'} <ChevronDown size={18} />
              </button>
              
              {isPortalUnlocked && isDropdownOpen && (
                <div className="dropdown-menu">
                  <Link to="/departments" className="dropdown-item" style={{ fontWeight: 'bold', color: '#0284c7', backgroundColor: '#e0f2fe' }}>
                    🏛️ All Departments Portal
                  </Link>
                  <div className="dropdown-divider" />
                  
                  <div className="dropdown-section-label">Administration</div>
                  <Link to="/official-login" className="dropdown-item">🛡️ Higher Official</Link>
                  <Link to="/login" className="dropdown-item">🏥 Admission</Link>
                  <Link to="/paid-bill-login" className="dropdown-item" style={{ color: '#dc2626', fontWeight: '600' }}>🧾 Paid Bills Entry</Link>
                  <div className="dropdown-divider" />
                  
                  <div className="dropdown-section-label">Billing Entry</div>
                  <Link to="/bill-login" className="dropdown-item">📋 Billing Entry</Link>
                  <div className="dropdown-divider" />
                  
                  <div className="dropdown-section-label">Assistant Sections</div>
                  <Link to="/assistant-login?role=A1" className="dropdown-item">👤 B1 (Assistant-1)</Link>
                  <Link to="/assistant-login?role=CMCHIS" className="dropdown-item">👤 CMCHIS (Assistant-4)</Link>
                  <div className="dropdown-divider" />
                  
                  <div className="dropdown-section-label">Other Services</div>
                  <Link to="/letters-login" className="dropdown-item">📨 Letters</Link>
                  <Link to="/record-room-login" className="dropdown-item">📁 Record Room</Link>
                  <Link to="/accounts-login" className="dropdown-item">💼 Accounts</Link>
                  <Link to="/petty-cash-dashboard" className="dropdown-item" style={{ color: '#dc2626', fontWeight: 'bold' }}>💵 Petty Cash (Due sheet)</Link>
                  <Link to="/discharge-login" className="dropdown-item" style={{ color: '#db2777', fontWeight: 'bold' }}>🛏️ Discharge Department</Link>
                  <Link to="/patient-summary-dashboard" className="dropdown-item" style={{ color: '#0284c7', fontWeight: 'bold' }}>📊 Patient Summary</Link>
                  <Link to="/diet-login" className="dropdown-item" style={{ color: '#7c3aed', fontWeight: 'bold' }}>🍲 Hospital Diet</Link>
                  <Link to="/e-tender" className="dropdown-item" style={{ color: '#dc2626', fontWeight: 'bold', backgroundColor: '#fef9c3' }}>📋 E-Tender</Link>
                  <div className="dropdown-divider" />
                  <button
                    type="button"
                    onClick={handleManualPortalLogout}
                    className="dropdown-item"
                    style={{
                      width: '100%',
                      textAlign: 'left',
                      border: 'none',
                      background: '#fee2e2',
                      color: '#b91c1c',
                      fontWeight: 'bold',
                      cursor: 'pointer',
                    }}
                  >
                    🚪 Logout
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <header className="hero">
        <div className="hero-background"></div>
        <div className="container hero-content">
          <div className="hero-text-area">
            <div className="badge">{'Modern Healthcare'}</div>
            <h1 className="hero-title">{'Welcome to Govt Hospital Virudhachalam'}</h1>
            <p className="hero-subtitle">
              {'Streamlining patient admissions, optimizing hospital workflows, and delivering the best care possible with our state-of-the-art management system.'}
            </p>
            {isPortalUnlocked && (
              <div className="hero-buttons">
                <Link to="/departments" className="btn btn-primary btn-large">
                  {'Access Department Portal'} <ChevronRight size={20} />
                </Link>
              </div>
            )}
          </div>
          <div className="hero-image-area">
            <div className="glass-card floating-card">
              <div className="card-header">
                <ShieldPlus className="card-icon" />
                <h3>{'Secure System'}</h3>
              </div>
              <p>{'End-to-end encrypted patient records and fast admission workflows.'}</p>
            </div>
            <div className="glass-card floating-card delay-1">
              <div className="card-header">
                <Stethoscope className="card-icon" />
                <h3>{'Expert Care'}</h3>
              </div>
              <p>{'Connecting patients with specialized doctors instantly.'}</p>
            </div>
          </div>
        </div>
      </header>

      {/* Common Static Login Window Modal */}
      {isLoginModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.55)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 2000,
            padding: '1rem',
          }}
          onClick={() => setIsLoginModalOpen(false)}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '14px',
              width: '100%',
              maxWidth: '400px',
              boxShadow: '0 20px 45px rgba(0, 0, 0, 0.25)',
              border: '1px solid #e2e8f0',
              overflow: 'hidden',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div
              style={{
                background: 'linear-gradient(135deg, #0052cc 0%, #0747a6 100%)',
                color: '#ffffff',
                padding: '1.1rem 1.35rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <Lock size={20} />
                <span style={{ fontWeight: '800', fontSize: '1.05rem', letterSpacing: '0.02em' }}>
                  Portal Login
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsLoginModalOpen(false)}
                style={{
                  background: 'rgba(255, 255, 255, 0.18)',
                  border: 'none',
                  color: '#ffffff',
                  width: '30px',
                  height: '30px',
                  borderRadius: '50%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                <X size={16} />
              </button>
            </div>

            {/* Modal Form (autoComplete disabled + dummy hidden fields so saved email/password is never autofilled) */}
            <form
              onSubmit={handlePortalLoginSubmit}
              autoComplete="off"
              style={{ padding: '1.5rem 1.4rem' }}
            >
              {/* Hidden trap inputs to absorb browser password manager autofill */}
              <input
                type="text"
                name="fake_autofill_user"
                autoComplete="username"
                tabIndex={-1}
                style={{ position: 'absolute', opacity: 0, height: 0, width: 0, pointerEvents: 'none' }}
              />
              <input
                type="password"
                name="fake_autofill_pass"
                autoComplete="current-password"
                tabIndex={-1}
                style={{ position: 'absolute', opacity: 0, height: 0, width: 0, pointerEvents: 'none' }}
              />

              {loginError && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    backgroundColor: '#fee2e2',
                    color: '#991b1b',
                    border: '1px solid #fca5a5',
                    borderRadius: '8px',
                    padding: '0.65rem 0.85rem',
                    fontSize: '0.85rem',
                    fontWeight: '600',
                    marginBottom: '1rem',
                  }}
                >
                  <AlertCircle size={16} />
                  <span>{loginError}</span>
                </div>
              )}

              <div style={{ marginBottom: '1.1rem' }}>
                <label
                  htmlFor="ghvdm-static-portal-user"
                  style={{
                    display: 'block',
                    fontSize: '0.85rem',
                    fontWeight: '700',
                    color: '#1e293b',
                    marginBottom: '0.4rem',
                  }}
                >
                  User Name
                </label>
                <div style={{ position: 'relative' }}>
                  <User
                    size={17}
                    style={{
                      position: 'absolute',
                      left: '12px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: '#64748b',
                    }}
                  />
                  <input
                    ref={usernameInputRef}
                    id="ghvdm-static-portal-user"
                    name="ghvdm_static_portal_user_code"
                    type="text"
                    data-case="none"
                    autoCapitalize="none"
                    autoComplete="off"
                    spellCheck={false}
                    readOnly={!inputsReady}
                    onFocus={() => setInputsReady(true)}
                    value={loginUsername}
                    onChange={(e) => {
                      const val = e.target.value;
                      // Block browser autofill of saved email addresses such as rajaji.gh@gmail.com
                      if (val.includes('@') || val.toLowerCase().includes('rajaji')) {
                        setLoginUsername('');
                        return;
                      }
                      setLoginUsername(val);
                      if (loginError) setLoginError('');
                    }}
                    placeholder="Enter User Name"
                    required
                    style={{
                      width: '100%',
                      padding: '0.68rem 0.85rem 0.68rem 2.35rem',
                      border: '1.5px solid #cbd5e1',
                      borderRadius: '8px',
                      fontSize: '0.95rem',
                      fontWeight: '600',
                      color: '#0f172a',
                      backgroundColor: '#ffffff',
                      outline: 'none',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>
              </div>

              <div style={{ marginBottom: '1.35rem' }}>
                <label
                  htmlFor="ghvdm-static-portal-pass"
                  style={{
                    display: 'block',
                    fontSize: '0.85rem',
                    fontWeight: '700',
                    color: '#1e293b',
                    marginBottom: '0.4rem',
                  }}
                >
                  Password
                </label>
                <div style={{ position: 'relative' }}>
                  <Lock
                    size={17}
                    style={{
                      position: 'absolute',
                      left: '12px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: '#64748b',
                    }}
                  />
                  <input
                    id="ghvdm-static-portal-pass"
                    name="ghvdm_static_portal_pass_code"
                    type="text"
                    data-case="none"
                    autoCapitalize="none"
                    autoComplete="new-password"
                    spellCheck={false}
                    readOnly={!inputsReady}
                    onFocus={() => setInputsReady(true)}
                    value={loginPassword}
                    onChange={(e) => {
                      setLoginPassword(e.target.value);
                      if (loginError) setLoginError('');
                    }}
                    placeholder="Enter Password"
                    required
                    style={{
                      width: '100%',
                      padding: '0.68rem 2.5rem 0.68rem 2.35rem',
                      border: '1.5px solid #cbd5e1',
                      borderRadius: '8px',
                      fontSize: '0.95rem',
                      fontWeight: '600',
                      color: '#0f172a',
                      backgroundColor: '#ffffff',
                      WebkitTextSecurity: showPassword ? 'none' : 'disc',
                      outline: 'none',
                      boxSizing: 'border-box',
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    style={{
                      position: 'absolute',
                      right: '10px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      color: '#64748b',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                className="btn btn-primary"
                style={{
                  width: '100%',
                  padding: '0.75rem',
                  fontSize: '0.98rem',
                  fontWeight: '700',
                  borderRadius: '8px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.4rem',
                }}
              >
                Login <ChevronRight size={18} />
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Footer */}
      <footer className="footer">
        <div className="container">
          <p>&copy; {new Date().getFullYear()} {'GOVT HOSPITAL VIRUDHACHALAM - Hospital Admission System. All rights reserved.'}</p>
        </div>
      </footer>
    </div>
  );
};

export default LandingPage;

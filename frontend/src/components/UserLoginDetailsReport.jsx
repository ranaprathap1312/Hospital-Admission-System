import React, { useState, useEffect, useCallback } from 'react';
import { Download, Printer, KeyRound, ShieldAlert, RefreshCw, History, CheckCircle2 } from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'https://api.ghvdm.org';

const formatDateDDMMYYYY = (date = new Date()) => {
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
};

const formatDateTime = (date = new Date()) => {
  return `${formatDateDDMMYYYY(date)} ${date.toLocaleTimeString('en-IN', { hour12: true })}`;
};

const UserLoginDetailsReport = () => {
  const [records, setRecords] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [generatedAt, setGeneratedAt] = useState(new Date());

  // Secure Password Reset Modal State
  const [resetTarget, setResetTarget] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetting, setResetting] = useState(false);

  const getAuthHeaders = () => {
    const token = localStorage.getItem('jwtToken') || localStorage.getItem('token') || '';
    return {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  };

  const fetchReport = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/user-login-details`, {
        headers: getAuthHeaders(),
      });
      if (res.status === 401 || res.status === 403) {
        setError('Access Denied: Only authorised Higher Official / Admin can view the User Login Details Report.');
        setRecords([]);
        return;
      }
      const data = await res.json();
      if (res.ok && data.success) {
        setRecords(data.records || []);
        setAuditLogs(data.auditLogs || []);
        setGeneratedAt(new Date());
      } else {
        setError(data.message || 'Failed to load User Login Details Report.');
      }
    } catch {
      setError('Network error while loading User Login Details Report.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const recordAudit = async (action, details) => {
    try {
      await fetch(`${API_BASE_URL}/api/admin/user-login-details/audit`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ action, details }),
      });
      fetchReport();
    } catch {
      // Non-blocking audit log call
    }
  };

  const handleDownloadPdf = async () => {
    const now = new Date();
    const doc = new jsPDF({
      orientation: 'landscape',
      unit: 'mm',
      format: 'a4',
    });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text('GOVERNMENT HOSPITAL, VIRUDHACHALAM', 148.5, 14, { align: 'center' });
    doc.setFontSize(11);
    doc.text('CUDDALORE DISTRICT', 148.5, 20, { align: 'center' });
    doc.setFontSize(13);
    doc.text('USER LOGIN DETAILS REPORT', 148.5, 28, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.text(`Report Generated Date: ${formatDateTime(now)}`, 14, 35);
    doc.text(`Total Dashboards: ${records.length}`, 283, 35, { align: 'right' });

    autoTable(doc, {
      startY: 39,
      head: [['Sl.No.', 'Dashboard Name', 'User ID', 'Password Status', 'Access Level']],
      body: records.map((r) => [
        r.slNo,
        r.dashboardName,
        r.userId,
        r.passwordStatus,
        r.accessLevel,
      ]),
      theme: 'grid',
      styles: {
        fontSize: 9.5,
        cellPadding: 3,
        lineColor: [100, 116, 139],
        lineWidth: 0.25,
        textColor: [15, 23, 42],
      },
      headStyles: {
        fillColor: [15, 59, 122],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        halign: 'center',
      },
      columnStyles: {
        0: { halign: 'center', cellWidth: 18 },
        1: { cellWidth: 58, fontStyle: 'bold' },
        2: { cellWidth: 115 },
        3: { halign: 'center', cellWidth: 42 },
        4: { halign: 'center', cellWidth: 36 },
      },
      margin: { left: 14, right: 14 },
    });

    const filename = `User_Login_Details_Report_${formatDateDDMMYYYY(now).replace(/\//g, '-')}.pdf`;
    doc.save(filename);
    await recordAudit('DOWNLOAD_LOGIN_DETAILS_PDF', `Downloaded ${filename} (${records.length} dashboards)`);
  };

  const handlePrintReport = async () => {
    const now = new Date();
    const printWin = window.open('', '_blank', 'width=1100,height=750');
    if (!printWin) {
      window.print();
      return;
    }

    const rowsHtml = records
      .map(
        (r) => `
        <tr>
          <td style="text-align:center;">${r.slNo}</td>
          <td style="font-weight:700;">${r.dashboardName}</td>
          <td>${r.userId}</td>
          <td style="text-align:center;font-weight:700;color:${r.passwordStatus === 'Configured' ? '#15803d' : '#b91c1c'};">${r.passwordStatus}</td>
          <td style="text-align:center;">${r.accessLevel}</td>
        </tr>`
      )
      .join('');

    printWin.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>User Login Details Report - GH Virudhachalam</title>
          <style>
            @page { size: A4 landscape; margin: 10mm; }
            body { font-family: Arial, sans-serif; color: #0f172a; margin: 0; padding: 0; }
            .header { text-align: center; margin-bottom: 10px; }
            .header h1 { font-size: 16px; margin: 0 0 3px; }
            .header h2 { font-size: 12px; margin: 0 0 6px; font-weight: 600; }
            .header h3 { font-size: 14px; margin: 0 0 8px; text-decoration: underline; }
            .meta { display: flex; justify-content: space-between; font-size: 11px; margin-bottom: 8px; font-weight: 600; }
            table { width: 100%; border-collapse: collapse; font-size: 11px; }
            thead { display: table-header-group; }
            tr { page-break-inside: avoid; }
            th, td { border: 1px solid #334155; padding: 5px 7px; text-align: left; }
            th { background-color: #0f3b7a; color: #ffffff; text-align: center; font-weight: 700; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          </style>
        </head>
        <body>
          <div class="header">
            <h1>GOVERNMENT HOSPITAL, VIRUDHACHALAM</h1>
            <h2>CUDDALORE DISTRICT</h2>
            <h3>USER LOGIN DETAILS REPORT</h3>
          </div>
          <div class="meta">
            <span>Report Generated Date: ${formatDateDDMMYYYY(now)} (${now.toLocaleTimeString('en-IN', { hour12: true })})</span>
            <span>Total Dashboards: ${records.length}</span>
          </div>
          <table>
            <thead>
              <tr>
                <th style="width:7%;">Sl.No.</th>
                <th style="width:23%;">Dashboard Name</th>
                <th style="width:42%;">User ID</th>
                <th style="width:15%;">Password Status</th>
                <th style="width:13%;">Access Level</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </body>
      </html>
    `);
    printWin.document.close();
    printWin.focus();
    setTimeout(() => {
      printWin.print();
    }, 250);

    await recordAudit('PRINT_LOGIN_DETAILS_REPORT', `Printed User Login Details Report (${records.length} dashboards)`);
  };

  const handleResetSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    if (newPassword.trim().length < 4) {
      setError('New password must be at least 4 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New Password and Confirm Password do not match.');
      return;
    }
    setResetting(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/user-login-details/reset-password`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          sourceType: resetTarget.sourceType,
          userId: resetTarget.userId,
          newPassword: newPassword.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setSuccessMsg(data.message || 'Password updated securely.');
        setResetTarget(null);
        setNewPassword('');
        setConfirmPassword('');
        fetchReport();
      } else {
        setError(data.message || 'Failed to reset password.');
      }
    } catch {
      setError('Network error while resetting password.');
    } finally {
      setResetting(false);
    }
  };

  return (
    <div style={{ padding: '1rem', backgroundColor: '#ffffff', borderRadius: '0.75rem', color: '#0f172a' }}>
      {/* Report Header */}
      <div style={{ textAlign: 'center', borderBottom: '2px solid #0f3b7a', paddingBottom: '0.85rem', marginBottom: '1rem' }}>
        <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 900, color: '#0f3b7a' }}>
          GOVERNMENT HOSPITAL, VIRUDHACHALAM
        </h2>
        <div style={{ fontSize: '0.92rem', fontWeight: 700, color: '#334155', marginTop: '2px' }}>
          CUDDALORE DISTRICT
        </div>
        <div style={{ fontSize: '1.08rem', fontWeight: 800, color: '#0f172a', marginTop: '6px', letterSpacing: '0.5px' }}>
          USER LOGIN DETAILS REPORT
        </div>
        <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#475569', marginTop: '4px' }}>
          Report Generated Date: {formatDateDDMMYYYY(generatedAt)} &nbsp;|&nbsp; Total Dashboards: {records.length}
        </div>
      </div>

      {/* Action Buttons */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
        <div style={{ fontSize: '0.82rem', color: '#475569', fontWeight: 600 }}>
          Passwords are never displayed in plain text. Only configuration status is shown.
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem' }}>
          <button
            type="button"
            onClick={fetchReport}
            style={{ padding: '0.55rem 0.9rem', borderRadius: '0.45rem', border: '1px solid #cbd5e1', backgroundColor: '#f8fafc', color: '#0f172a', fontWeight: 700, fontSize: '0.84rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            <RefreshCw size={15} /> Refresh
          </button>
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={loading || records.length === 0}
            style={{ padding: '0.55rem 1rem', borderRadius: '0.45rem', border: 'none', backgroundColor: '#dc2626', color: '#ffffff', fontWeight: 800, fontSize: '0.85rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            <Download size={16} /> ⬇ DOWNLOAD LOGIN DETAILS – PDF
          </button>
          <button
            type="button"
            onClick={handlePrintReport}
            disabled={loading || records.length === 0}
            style={{ padding: '0.55rem 1rem', borderRadius: '0.45rem', border: 'none', backgroundColor: '#0f3b7a', color: '#ffffff', fontWeight: 800, fontSize: '0.85rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            <Printer size={16} /> 🖨 PRINT REPORT
          </button>
        </div>
      </div>

      {error && (
        <div style={{ backgroundColor: '#fef2f2', border: '1px solid #fca5a5', color: '#b91c1c', padding: '0.75rem 1rem', borderRadius: '0.5rem', marginBottom: '0.9rem', display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700, fontSize: '0.88rem' }}>
          <ShieldAlert size={18} /> <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div style={{ backgroundColor: '#f0fdf4', border: '1px solid #86efac', color: '#166534', padding: '0.75rem 1rem', borderRadius: '0.5rem', marginBottom: '0.9rem', display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700, fontSize: '0.88rem' }}>
          <CheckCircle2 size={18} /> <span>{successMsg}</span>
        </div>
      )}

      {/* Main 21-Dashboard Table */}
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
          <thead>
            <tr style={{ backgroundColor: '#0f3b7a', color: '#ffffff' }}>
              <th style={{ padding: '0.65rem', border: '1px solid #cbd5e1', textAlign: 'center', width: '65px' }}>Sl.No.</th>
              <th style={{ padding: '0.65rem', border: '1px solid #cbd5e1', textAlign: 'left' }}>Dashboard Name</th>
              <th style={{ padding: '0.65rem', border: '1px solid #cbd5e1', textAlign: 'left' }}>User ID</th>
              <th style={{ padding: '0.65rem', border: '1px solid #cbd5e1', textAlign: 'center' }}>Password Status</th>
              <th style={{ padding: '0.65rem', border: '1px solid #cbd5e1', textAlign: 'center' }}>Access Level</th>
              <th style={{ padding: '0.65rem', border: '1px solid #cbd5e1', textAlign: 'center', width: '150px' }}>Admin Action</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={6} style={{ padding: '1.5rem', textAlign: 'center', color: '#64748b', fontWeight: 600 }}>
                  Loading User Login Details Report...
                </td>
              </tr>
            ) : (
              records.map((r) => (
                <tr key={r.slNo} style={{ backgroundColor: r.slNo % 2 === 0 ? '#f8fafc' : '#ffffff' }}>
                  <td style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'center', fontWeight: 700 }}>{r.slNo}</td>
                  <td style={{ padding: '0.55rem', border: '1px solid #cbd5e1', fontWeight: 700 }}>{r.dashboardName}</td>
                  <td style={{ padding: '0.55rem', border: '1px solid #cbd5e1', fontFamily: 'monospace', fontSize: '0.84rem' }}>{r.userId}</td>
                  <td style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'center' }}>
                    <span style={{
                      padding: '0.2rem 0.6rem',
                      borderRadius: '999px',
                      fontSize: '0.78rem',
                      fontWeight: 800,
                      backgroundColor: r.passwordStatus === 'Configured' ? '#dcfce7' : '#fee2e2',
                      color: r.passwordStatus === 'Configured' ? '#166534' : '#b91c1c',
                    }}>
                      {r.passwordStatus}
                    </span>
                  </td>
                  <td style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'center', fontWeight: 600 }}>{r.accessLevel}</td>
                  <td style={{ padding: '0.55rem', border: '1px solid #cbd5e1', textAlign: 'center' }}>
                    {r.resettable ? (
                      <button
                        type="button"
                        onClick={() => {
                          setResetTarget(r);
                          setNewPassword('');
                          setConfirmPassword('');
                        }}
                        style={{ padding: '0.3rem 0.65rem', borderRadius: '0.35rem', border: '1px solid #2563eb', backgroundColor: '#eff6ff', color: '#1d4ed8', fontWeight: 700, fontSize: '0.78rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                      >
                        <KeyRound size={13} /> Reset Password
                      </button>
                    ) : (
                      <span style={{ fontSize: '0.76rem', color: '#64748b', fontWeight: 600 }}>Protected / OTP</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Admin Audit Log Section */}
      <div style={{ marginTop: '1.5rem', borderTop: '1px solid #e2e8f0', paddingTop: '1rem' }}>
        <h3 style={{ margin: '0 0 0.65rem', fontSize: '0.98rem', fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '6px' }}>
          <History size={17} color="#0f3b7a" /> Admin Audit Log (PDF Downloads, Prints & Resets)
        </h3>
        {auditLogs.length === 0 ? (
          <div style={{ fontSize: '0.84rem', color: '#64748b' }}>No audit log entries recorded yet.</div>
        ) : (
          <div style={{ maxHeight: '220px', overflowY: 'auto', border: '1px solid #e2e8f0', borderRadius: '0.5rem' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
              <thead>
                <tr style={{ backgroundColor: '#f1f5f9', color: '#0f172a' }}>
                  <th style={{ padding: '0.45rem 0.6rem', borderBottom: '1px solid #cbd5e1', textAlign: 'left' }}>Action</th>
                  <th style={{ padding: '0.45rem 0.6rem', borderBottom: '1px solid #cbd5e1', textAlign: 'left' }}>Performed By</th>
                  <th style={{ padding: '0.45rem 0.6rem', borderBottom: '1px solid #cbd5e1', textAlign: 'left' }}>Details</th>
                  <th style={{ padding: '0.45rem 0.6rem', borderBottom: '1px solid #cbd5e1', textAlign: 'left' }}>Timestamp</th>
                </tr>
              </thead>
              <tbody>
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td style={{ padding: '0.4rem 0.6rem', borderBottom: '1px solid #e2e8f0', fontWeight: 700 }}>{log.action}</td>
                    <td style={{ padding: '0.4rem 0.6rem', borderBottom: '1px solid #e2e8f0' }}>{log.performedBy}</td>
                    <td style={{ padding: '0.4rem 0.6rem', borderBottom: '1px solid #e2e8f0' }}>{log.details}</td>
                    <td style={{ padding: '0.4rem 0.6rem', borderBottom: '1px solid #e2e8f0' }}>
                      {log.timestamp ? new Date(log.timestamp).toLocaleString('en-IN') : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Secure Password Reset Modal */}
      {resetTarget && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999 }}>
          <form
            onSubmit={handleResetSubmit}
            style={{ backgroundColor: '#ffffff', padding: '1.35rem', borderRadius: '0.75rem', width: '92%', maxWidth: '420px', boxShadow: '0 20px 40px rgba(0,0,0,0.25)' }}
          >
            <h3 style={{ margin: '0 0 0.5rem', fontSize: '1.05rem', fontWeight: 800, color: '#0f3b7a' }}>
              Secure Password Reset
            </h3>
            <p style={{ margin: '0 0 0.9rem', fontSize: '0.84rem', color: '#475569' }}>
              Dashboard: <strong>{resetTarget.dashboardName}</strong><br />
              User ID: <strong>{resetTarget.userId.split(',')[0].trim()}</strong>
            </p>
            <div style={{ marginBottom: '0.75rem' }}>
              <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, marginBottom: '4px' }}>New Password *</label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
                minLength={4}
                style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '0.4rem', border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
              />
            </div>
            <div style={{ marginBottom: '1rem' }}>
              <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, marginBottom: '4px' }}>Confirm Password *</label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                minLength={4}
                style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '0.4rem', border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                style={{ padding: '0.5rem 0.9rem', borderRadius: '0.4rem', border: '1px solid #cbd5e1', backgroundColor: '#f8fafc', fontWeight: 700, cursor: 'pointer' }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={resetting}
                style={{ padding: '0.5rem 1rem', borderRadius: '0.4rem', border: 'none', backgroundColor: '#0f3b7a', color: '#ffffff', fontWeight: 800, cursor: resetting ? 'wait' : 'pointer' }}
              >
                {resetting ? 'Updating...' : 'Update Password'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default UserLoginDetailsReport;

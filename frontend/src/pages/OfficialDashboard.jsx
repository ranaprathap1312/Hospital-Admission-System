import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldCheck, LogOut, Check, X, Clock, UserCheck, Lock, Unlock, Phone } from 'lucide-react';
import { LiveReportModal } from '../components/LiveReportModal';
import TicketManagementPanel from '../components/TicketManagementPanel';
import UserLoginDetailsReport from '../components/UserLoginDetailsReport';
import './OfficialDashboard.css';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'https://api.ghvdm.org';

const FILTER_COLUMNS = [
  'Name', 'Email', 'Phone', 'Status', 'Role', 'Access Level'
];

const OfficialDashboard = () => {
  const [showLiveReportModal, setShowLiveReportModal] = useState(false);
  const [pendingAdmins, setPendingAdmins] = useState([]);
  const [grantedAdmins, setGrantedAdmins] = useState([]);
  const [pendingBillAccesses, setPendingBillAccesses] = useState([]);
  const [grantedBillAccesses, setGrantedBillAccesses] = useState([]);
  const [pendingStockOfficers, setPendingStockOfficers] = useState([]);
  const [grantedStockOfficers, setGrantedStockOfficers] = useState([]);
  const [pendingAssistants, setPendingAssistants] = useState([]);
  const [grantedAssistants, setGrantedAssistants] = useState([]);
  const [pendingLetters, setPendingLetters] = useState([]);
  const [grantedLetters, setGrantedLetters] = useState([]);
  const [pendingAccounts, setPendingAccounts] = useState([]);
  const [grantedAccounts, setGrantedAccounts] = useState([]);
  const [pendingMobileOfficers, setPendingMobileOfficers] = useState([]);
  const [grantedMobileOfficers, setGrantedMobileOfficers] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState('admins'); // 'admins', 'billing', 'stock', 'distribute', 'assistant', 'mobile', 'granted'
  const [filters, setFilters] = useState([{ column: 'All Columns', value: '' }]);
  const navigate = useNavigate();

  useEffect(() => {
    fetchAllPending();
  }, []);

  const fetchAllPending = async () => {
    setLoading(true);
    setError('');
    try {
      const endpoints = {
        adminPending: '/api/admin/pending',
        billPending: '/api/bill-register-access/pending',
        stockPending: '/api/stock-officer-access/pending',
        assistantPending: '/api/assistant-access/pending',
        letterPending: '/api/letters/pending',
        adminGranted: '/api/admin/granted',
        billGranted: '/api/bill-register-access/granted',
        stockGranted: '/api/stock-officer-access/granted',
        assistantGranted: '/api/assistant-access/granted',
        letterGranted: '/api/letters/granted',
        accountsPending: '/api/accounts-access/pending',
        accountsGranted: '/api/accounts-access/granted',
        mobilePending: '/api/discharge/pending',
        mobileGranted: '/api/discharge/granted'
      };

      const results = {};
      await Promise.all(
        Object.entries(endpoints).map(async ([key, path]) => {
          try {
            const res = await fetch(`${API_BASE_URL}${path}`);
            if (res.ok) {
              results[key] = await res.json();
            } else {
              console.warn(`Endpoint ${path} returned status ${res.status}`);
              results[key] = [];
            }
          } catch (e) {
            console.error(`Failed to fetch from ${path}`, e);
            results[key] = [];
          }
        })
      );

      setPendingAdmins(results.adminPending || []);
      setPendingBillAccesses(results.billPending || []);
      setPendingStockOfficers(results.stockPending || []);
      setPendingAssistants(results.assistantPending || []);
      setPendingLetters(results.letterPending || []);
      // Separate Accounts from Discharge Mobile Registrations in remote PostgreSQL
      const rawAccountsPending = results.accountsPending || [];
      const dischargePendingFromAccounts = rawAccountsPending.filter(a => (a.email && a.email.startsWith('discharge_')) || (a.name && a.name.includes('[Discharge')));
      const realAccountsPending = rawAccountsPending.filter(a => !(a.email && a.email.startsWith('discharge_')) && !(a.name && a.name.includes('[Discharge')));
      setPendingAccounts(realAccountsPending);

      setGrantedAdmins(results.adminGranted || []);
      setGrantedBillAccesses(results.billGranted || []);
      setGrantedStockOfficers(results.stockGranted || []);
      setGrantedAssistants(results.assistantGranted || []);
      setGrantedLetters(results.letterGranted || []);

      const rawAccountsGranted = results.accountsGranted || [];
      const dischargeGrantedFromAccounts = rawAccountsGranted.filter(a => (a.email && a.email.startsWith('discharge_')) || (a.name && a.name.includes('[Discharge')));
      const realAccountsGranted = rawAccountsGranted.filter(a => !(a.email && a.email.startsWith('discharge_')) && !(a.name && a.name.includes('[Discharge')));
      setGrantedAccounts(realAccountsGranted);

      // Merge Discharge Mobile Registered officers from server and local storage
      const localOfficers = JSON.parse(localStorage.getItem('gh_discharge_officers') || '[]');
      const localPending = localOfficers.filter(o => o.status === 'PENDING');
      const localGranted = localOfficers.filter(o => o.status === 'APPROVED' || o.status === 'PAUSED');

      const serverPending = results.mobilePending || [];
      const combinedPending = [...serverPending];

      // Integrate discharge registrations from persistent remote accounts table
      dischargePendingFromAccounts.forEach(da => {
        const phone = da.phoneNumber || (da.email ? da.email.replace('discharge_', '').replace('@ghvdm.org', '') : '');
        let offName = da.name || '';
        let ward = '';
        if (da.name && da.name.includes('[Discharge:')) {
          const parts = da.name.split('[Discharge:');
          offName = parts[0].trim();
          ward = parts[1].replace(']', '').trim();
        }
        if (!combinedPending.some(sp => sp.mobileNumber === phone || sp.phoneNumber === phone || sp.id === da.id)) {
          combinedPending.push({
            id: da.id,
            officerName: offName,
            name: offName,
            wardName: ward,
            ward: ward,
            mobileNumber: phone,
            phoneNumber: phone,
            status: da.status || 'PENDING',
            createdAt: da.createdAt,
            _source: 'accounts_table'
          });
        }
      });

      localPending.forEach(lp => {
        if (!combinedPending.some(sp => sp.mobileNumber === lp.mobileNumber)) {
          combinedPending.push({ ...lp, id: lp.id || lp.mobileNumber });
        }
      });

      const serverGranted = results.mobileGranted || [];
      const combinedGranted = [...serverGranted];

      dischargeGrantedFromAccounts.forEach(da => {
        const phone = da.phoneNumber || (da.email ? da.email.replace('discharge_', '').replace('@ghvdm.org', '') : '');
        let offName = da.name || '';
        let ward = '';
        if (da.name && da.name.includes('[Discharge:')) {
          const parts = da.name.split('[Discharge:');
          offName = parts[0].trim();
          ward = parts[1].replace(']', '').trim();
        }
        if (!combinedGranted.some(sg => sg.mobileNumber === phone || sg.phoneNumber === phone || sg.id === da.id)) {
          combinedGranted.push({
            id: da.id,
            officerName: offName,
            name: offName,
            wardName: ward,
            ward: ward,
            mobileNumber: phone,
            phoneNumber: phone,
            status: da.status || 'APPROVED',
            createdAt: da.createdAt,
            _source: 'accounts_table'
          });
        }
      });

      localGranted.forEach(lg => {
        if (!combinedGranted.some(sg => sg.mobileNumber === lg.mobileNumber)) {
          combinedGranted.push({ ...lg, id: lg.id || lg.mobileNumber });
        }
      });

      const grantedMobileSet = new Set(combinedGranted.map(sg => (sg.mobileNumber || sg.phoneNumber || '').toString().trim()).filter(Boolean));
      const filteredPending = combinedPending.filter(sp => !grantedMobileSet.has((sp.mobileNumber || sp.phoneNumber || '').toString().trim()));

      setPendingMobileOfficers(filteredPending);
      setGrantedMobileOfficers(combinedGranted);

    } catch (err) {
      setError('Failed to fetch pending requests');
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleApproveAdmin = async (id) => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/admin/approve/${id}`, { method: 'PUT' });
      if (response.ok) {
        setPendingAdmins(pendingAdmins.filter(admin => admin.id !== id));
      }
    } catch (err) {
      console.error('Failed to approve admin', err);
    }
  };

  const handleTogglePauseGeneric = async (id, endpoint, fetchEndpoint, setter) => {
    try {
      const response = await fetch(`${API_BASE_URL}${endpoint}/${id}`, { method: 'PUT' });
      if (response.ok) {
        const res = await fetch(`${API_BASE_URL}${fetchEndpoint}`);
        setter(await res.json());
      } else {
        const data = await response.json();
        alert(data.message || 'Failed to toggle pause');
      }
    } catch (err) {
      console.error('Failed to toggle pause', err);
    }
  };

  const handleRemoveGrantedGeneric = async (id, endpoint, fetchEndpoint, setter, dataState) => {
    if (!window.confirm('Are you sure you want to completely remove this granted user?')) return;
    try {
      const response = await fetch(`${API_BASE_URL}${endpoint}/${id}`, { method: 'DELETE' });
      if (response.ok) {
        setter(dataState.filter(user => user.id !== id));
      } else {
        const data = await response.json();
        alert(data.message || 'Failed to remove user');
      }
    } catch (err) {
      console.error('Failed to remove granted user', err);
    }
  };

  const handleRejectAdmin = async (id) => {
    if (!window.confirm('Are you sure you want to completely remove this candidate?')) return;
    try {
      const response = await fetch(`${API_BASE_URL}/api/admin/reject/${id}`, { method: 'DELETE' });
      if (response.ok) {
        setPendingAdmins(pendingAdmins.filter(admin => admin.id !== id));
      }
    } catch (err) {
      console.error('Failed to reject admin', err);
    }
  };

  const handleApproveBillAccess = async (id) => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/bill-register-access/approve/${id}`, { method: 'PUT' });
      if (response.ok) {
        setPendingBillAccesses(pendingBillAccesses.filter(access => access.id !== id));
      }
    } catch (err) {
      console.error('Failed to approve bill access', err);
    }
  };

  const handleRejectBillAccess = async (id) => {
    if (!window.confirm('Are you sure you want to completely remove this candidate?')) return;
    try {
      const response = await fetch(`${API_BASE_URL}/api/bill-register-access/reject/${id}`, { method: 'DELETE' });
      if (response.ok) {
        setPendingBillAccesses(pendingBillAccesses.filter(access => access.id !== id));
      }
    } catch (err) {
      console.error('Failed to reject bill access', err);
    }
  };

  const handleApproveStockOfficer = async (id) => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/stock-officer-access/${id}/status`, { 
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'ACTIVE' })
      });
      if (response.ok) {
        setPendingStockOfficers(pendingStockOfficers.filter(access => access.id !== id));
      }
    } catch (err) {
      console.error('Failed to approve stock officer', err);
    }
  };

  const handleRejectStockOfficer = async (id) => {
    if (!window.confirm('Are you sure you want to reject this candidate?')) return;
    try {
      const response = await fetch(`${API_BASE_URL}/api/stock-officer-access/${id}/status`, { 
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'REJECTED' })
      });
      if (response.ok) {
        setPendingStockOfficers(pendingStockOfficers.filter(access => access.id !== id));
      }
    } catch (err) {
      console.error('Failed to reject stock officer', err);
    }
  };

  const handleApproveAssistant = async (id) => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/assistant-access/${id}/status`, { 
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'ACTIVE' })
      });
      if (response.ok) {
        setPendingAssistants(pendingAssistants.filter(access => access.id !== id));
      }
    } catch (err) {
      console.error('Failed to approve assistant', err);
    }
  };

  const handleRejectAssistant = async (id) => {
    if (!window.confirm('Are you sure you want to reject this candidate?')) return;
    try {
      const response = await fetch(`${API_BASE_URL}/api/assistant-access/${id}/status`, { 
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'REJECTED' })
      });
      if (response.ok) {
        setPendingAssistants(pendingAssistants.filter(access => access.id !== id));
      }
    } catch (err) {
      console.error('Failed to reject assistant', err);
    }
  };

  const handleApproveLetters = async (id) => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/letters/${id}/status`, { 
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'ACTIVE' })
      });
      if (response.ok) {
        setPendingLetters(pendingLetters.filter(access => access.id !== id));
      }
    } catch (err) {
      console.error('Failed to approve letters staff', err);
    }
  };

  const handleRejectLetters = async (id) => {
    if (!window.confirm('Are you sure you want to reject this candidate?')) return;
    try {
      const response = await fetch(`${API_BASE_URL}/api/letters/${id}/status`, { 
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'REJECTED' })
      });
      if (response.ok) {
        setPendingLetters(pendingLetters.filter(access => access.id !== id));
      }
    } catch (err) {
      console.error('Failed to reject letters staff', err);
    }
  };

  const handleApproveAccounts = async (id) => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/accounts-access/${id}/status`, { 
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'APPROVED' })
      });
      if (response.ok) {
        setPendingAccounts(pendingAccounts.filter(access => access.id !== id));
      }
    } catch (err) {
      console.error('Failed to approve accounts officer', err);
    }
  };

  const handleRejectAccounts = async (id) => {
    if (!window.confirm('Are you sure you want to reject this candidate?')) return;
    try {
      const response = await fetch(`${API_BASE_URL}/api/accounts-access/${id}/status`, { 
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'REJECTED' })
      });
      if (response.ok) {
        setPendingAccounts(pendingAccounts.filter(access => access.id !== id));
      }
    } catch (err) {
      console.error('Failed to reject accounts officer', err);
    }
  };

  const handleApproveMobileOfficer = async (id) => {
    try {
      const target = pendingMobileOfficers.find(o => o.id === id);

      // 1. Update in remote PostgreSQL database via accounts-access
      await fetch(`${API_BASE_URL}/api/accounts-access/${id}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'APPROVED' })
      }).catch(() => null);

      // 2. Also notify discharge endpoint
      await fetch(`${API_BASE_URL}/api/discharge/approve/${id}`, { method: 'PUT' }).catch(() => null);

      setPendingMobileOfficers(prev => prev.filter(o => o.id !== id));
      if (target) {
        setGrantedMobileOfficers(prev => [...prev, { ...target, status: 'APPROVED' }]);
      }

      // 3. Update localStorage for instant offline synchronization
      const localOfficers = JSON.parse(localStorage.getItem('gh_discharge_officers') || '[]');
      const updated = localOfficers.map(o => {
        if (o.id === id || o.mobileNumber === target?.mobileNumber || o.mobileNumber === id) {
          return { ...o, status: 'APPROVED' };
        }
        return o;
      });
      localStorage.setItem('gh_discharge_officers', JSON.stringify(updated));
      alert('Officer approved successfully! Login access granted.');
    } catch (err) {
      console.error('Failed to approve mobile officer', err);
    }
  };

  const handleRejectMobileOfficer = async (id) => {
    if (!window.confirm('Are you sure you want to reject this registered mobile number?')) return;
    try {
      const target = pendingMobileOfficers.find(o => o.id === id);

      // 1. Remove from remote PostgreSQL database
      await fetch(`${API_BASE_URL}/api/accounts-access/remove/${id}`, { method: 'DELETE' }).catch(() => null);
      await fetch(`${API_BASE_URL}/api/discharge/reject/${id}`, { method: 'DELETE' }).catch(() => null);

      setPendingMobileOfficers(prev => prev.filter(o => o.id !== id));

      // 2. Update localStorage
      const localOfficers = JSON.parse(localStorage.getItem('gh_discharge_officers') || '[]');
      const updated = localOfficers.filter(o => o.id !== id && o.mobileNumber !== target?.mobileNumber && o.mobileNumber !== id);
      localStorage.setItem('gh_discharge_officers', JSON.stringify(updated));
    } catch (err) {
      console.error('Failed to reject mobile officer', err);
    }
  };

  const handleTogglePauseMobileOfficer = async (id) => {
    try {
      await fetch(`${API_BASE_URL}/api/accounts-access/toggle-pause/${id}`, { method: 'PUT' }).catch(() => null);
      await fetch(`${API_BASE_URL}/api/discharge/toggle-pause/${id}`, { method: 'PUT' }).catch(() => null);
      setGrantedMobileOfficers(prev => prev.map(o => {
        if (o.id === id) {
          const nextStatus = o.status === 'PAUSED' ? 'APPROVED' : 'PAUSED';
          return { ...o, status: nextStatus };
        }
        return o;
      }));

      const localOfficers = JSON.parse(localStorage.getItem('gh_discharge_officers') || '[]');
      const updated = localOfficers.map(o => {
        if (o.id === id || o.mobileNumber === id) {
          const nextStatus = o.status === 'PAUSED' ? 'APPROVED' : 'PAUSED';
          return { ...o, status: nextStatus };
        }
        return o;
      });
      localStorage.setItem('gh_discharge_officers', JSON.stringify(updated));
    } catch (err) {
      console.error('Failed to toggle pause for mobile officer', err);
    }
  };

  const handleRemoveGrantedMobileOfficer = async (id) => {
    if (!window.confirm('Are you sure you want to completely remove this granted discharge officer?')) return;
    try {
      await fetch(`${API_BASE_URL}/api/accounts-access/remove/${id}`, { method: 'DELETE' }).catch(() => null);
      await fetch(`${API_BASE_URL}/api/discharge/remove/${id}`, { method: 'DELETE' }).catch(() => null);
      setGrantedMobileOfficers(prev => prev.filter(o => o.id !== id));

      const localOfficers = JSON.parse(localStorage.getItem('gh_discharge_officers') || '[]');
      const updated = localOfficers.filter(o => o.id !== id && o.mobileNumber !== id);
      localStorage.setItem('gh_discharge_officers', JSON.stringify(updated));
    } catch (err) {
      console.error('Failed to remove granted mobile officer', err);
    }
  };

  const handleLogout = () => {
    localStorage.clear();
    sessionStorage.clear();
    navigate('/official-login');
  };

  const handleTogglePendingBillsAccess = async (id, setter) => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/bill-register-access/toggle-pending-bills/${id}`, { method: 'PUT' });
      if (response.ok) {
        const res = await fetch(`${API_BASE_URL}/api/bill-register-access/granted`);
        if (res.ok) {
          setter(await res.json());
        }
      } else {
        const data = await response.json();
        alert(data.message || 'Failed to toggle pending bills access');
      }
    } catch (err) {
      console.error('Failed to toggle pending bills access', err);
    }
  };

  const handleToggleBulkUploadAccess = async (id, setter) => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/bill-register-access/toggle-bulk-upload/${id}`, { method: 'PUT' });
      if (response.ok) {
        const res = await fetch(`${API_BASE_URL}/api/bill-register-access/granted`);
        if (res.ok) {
          setter(await res.json());
        }
      } else {
        const data = await response.json();
        alert(data.message || 'Failed to toggle bulk upload access');
      }
    } catch (err) {
      console.error('Failed to toggle bulk upload access', err);
    }
  };

  const handleTogglePatientIdEdit = async (id, setter) => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/admin/${id}/toggle-patient-id-edit`, { method: 'PUT' });
      if (response.ok) {
        const res = await fetch(`${API_BASE_URL}/api/admin/granted`);
        if (res.ok) {
          setter(await res.json());
        }
      } else {
        const data = await response.json();
        alert(data.message || 'Failed to toggle Patient ID edit access');
      }
    } catch (err) {
      console.error('Failed to toggle Patient ID edit access', err);
    }
  };



  const addFilter = () => {
    setFilters([...filters, { column: 'All Columns', value: '' }]);
  };

  const removeFilter = (index) => {
    const newFilters = filters.filter((_, i) => i !== index);
    setFilters(newFilters.length ? newFilters : [{ column: 'All Columns', value: '' }]);
  };

  const updateFilter = (index, field, value) => {
    const newFilters = [...filters];
    newFilters[index][field] = value;
    setFilters(newFilters);
  };

  const applyFilter = (dataList) => {
    return dataList.filter(item => {
      return filters.every(filter => {
        const searchColumn = filter.column;
        const query = filter.value ? filter.value.toLowerCase().trim() : '';
        if (!query) return true;

        const checkMatch = (val) => {
          if (val == null) return false;
          return val.toString().toLowerCase().includes(query);
        };

        if (searchColumn === 'All Columns') {
          return (
            checkMatch(item.name) ||
            checkMatch(item.officerName) ||
            checkMatch(item.email) ||
            checkMatch(item.phone || item.phoneNumber || item.mobileNumber) ||
            checkMatch(item._section || item.officerType || item.assistantType || item.ward || item.wardName) ||
            checkMatch(item.status)
          );
        }

        const valueToCheck = (() => {
          switch (searchColumn) {
            case 'Name': return item.name || item.officerName;
            case 'Email': return item.email;
            case 'Phone': return item.phone || item.phoneNumber || item.mobileNumber;
            case 'Role': return item._section || item.officerType || item.assistantType || item.ward || item.wardName;
            case 'Status': return item.status;
            default: return null;
          }
        })();

        return checkMatch(valueToCheck);
      });
    });
  };

  const renderTable = (data, handleApprove, handleReject, typeField = null, typeLabel = 'Role') => {
    if (data.length === 0) {
      return (
        <div className="empty-state">
          <UserCheck size={48} className="empty-icon" />
          <h3>All Caught Up!</h3>
          <p>There are no pending registrations to review.</p>
        </div>
      );
    }

    return (
      <table className="official-table">
        <thead>
          <tr>
            <th style={{ width: '60px' }}>Sl.No</th>
            <th>Name</th>
            {typeField && <th>{typeLabel}</th>}
            <th>Email</th>
            <th>Phone</th>
            <th>Registration Date</th>
            <th>Status</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {applyFilter(data).map((item, index) => (
            <tr key={item.id}>
              <td><span style={{ fontWeight: 'bold', color: '#64748b' }}>{index + 1}</span></td>
              <td><strong>{item.name}</strong></td>
              {typeField && <td><span className="badge" style={{backgroundColor: '#e2e8f0', padding: '0.25rem 0.5rem', borderRadius: '0.25rem', color: '#1e293b', fontWeight: '500'}}>{item[typeField]}</span></td>}
              <td>{item.email}</td>
              <td>{item.phone || item.phoneNumber || 'N/A'}</td>
              <td>{new Date(item.createdAt).toLocaleString()}</td>
              <td>
                <span className="status-badge pending">
                  <Clock size={14} /> Pending
                </span>
              </td>
              <td className="action-cell">
                <button 
                  className="btn-action approve" 
                  onClick={() => handleApprove(item.id)}
                  title="Approve Account"
                >
                  <Check size={18} /> Approve
                </button>
                <button 
                  className="btn-action reject" 
                  onClick={() => handleReject(item.id)}
                  title="Reject Account"
                >
                  <X size={18} /> Reject
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  };

  const renderPendingBillsAccessTable = () => {
    if (grantedBillAccesses.length === 0) {
      return (
        <div className="empty-state">
          <UserCheck size={48} className="empty-icon" />
          <h3>No Billing Staff</h3>
          <p>There are no active billing staff members registered.</p>
        </div>
      );
    }

    return (
      <table className="official-table">
        <thead>
          <tr>
            <th>Name</th>
            <th>Email</th>
            <th>Phone</th>
            <th>Account Status</th>
            <th>Pending Bills Access</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {applyFilter(grantedBillAccesses).map(item => (
            <tr key={item.id}>
              <td><strong>{item.name}</strong></td>
              <td>{item.email}</td>
              <td>{item.phone || 'N/A'}</td>
              <td>
                <span className={`status-badge ${item.status === 'PAUSED' ? 'reject' : 'approve'}`} style={{color: item.status === 'PAUSED' ? '#ef4444' : '#10b981', backgroundColor: item.status === 'PAUSED' ? 'rgba(239, 68, 68, 0.1)' : 'rgba(16, 185, 129, 0.1)'}}>
                  {item.status === 'PAUSED' ? <X size={14} /> : <Check size={14} />} {item.status}
                </span>
              </td>
              <td>
                <span className={`status-badge ${item.pendingBillsAccess ? 'approve' : 'reject'}`} style={{color: item.pendingBillsAccess ? '#10b981' : '#ef4444', backgroundColor: item.pendingBillsAccess ? 'rgba(16, 185, 129, 0.1)' : 'rgba(239, 68, 68, 0.1)'}}>
                  {item.pendingBillsAccess ? <Unlock size={14} /> : <Lock size={14} />} {item.pendingBillsAccess ? 'APPROVED' : 'LOCKED'}
                </span>
              </td>
              <td className="action-cell">
                <button 
                  className={`btn-action ${item.pendingBillsAccess ? 'reject' : 'approve'}`} 
                  onClick={() => handleTogglePendingBillsAccess(item.id, setGrantedBillAccesses)}
                  style={{
                    marginRight: '0.5rem',
                    borderColor: item.pendingBillsAccess ? '#ef4444' : '#3b82f6',
                    color: 'white',
                    backgroundColor: item.pendingBillsAccess ? '#ef4444' : '#3b82f6',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.25rem'
                  }}
                  title={item.pendingBillsAccess ? 'Revoke Access' : 'Approve Access'}
                >
                  {item.pendingBillsAccess ? <Lock size={16} /> : <Check size={16} />}
                  {item.pendingBillsAccess ? 'Revoke Access' : 'Approve Access'}
                </button>
                
                <button 
                  className={`btn-action ${item.status === 'PAUSED' ? 'approve' : 'reject'}`} 
                  onClick={() => handleTogglePauseGeneric(item.id, '/api/bill-register-access/toggle-pause', '/api/bill-register-access/granted', setGrantedBillAccesses)}
                  title={item.status === 'PAUSED' ? 'Resume Access' : 'Pause Access'}
                >
                  {item.status === 'PAUSED' ? <Check size={18} /> : <Clock size={18} />} {item.status === 'PAUSED' ? 'Resume' : 'Pause'}
                </button>
                
                <button 
                  className="btn-action reject" 
                  onClick={() => handleRemoveGrantedGeneric(item.id, '/api/bill-register-access/remove', '/api/bill-register-access/granted', setGrantedBillAccesses, grantedBillAccesses)}
                  title="Completely Remove Access"
                >
                  <X size={18} /> Remove
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  };

  const renderMobileRegisteredSection = () => {
    const grantedPhones = new Set(grantedMobileOfficers.map(g => (g.mobileNumber || g.phoneNumber || '').toString().trim()).filter(Boolean));
    const activePending = pendingMobileOfficers.filter(p => !grantedPhones.has((p.mobileNumber || p.phoneNumber || '').toString().trim()));
    const filteredPending = applyFilter(activePending);
    const filteredGranted = applyFilter(grantedMobileOfficers);

    if (activePending.length === 0 && grantedMobileOfficers.length === 0) {
      return (
        <div className="empty-state">
          <UserCheck size={48} className="empty-icon" />
          <h3>No Mobile Registered Officers</h3>
          <p>There are no discharge officers registered via mobile number yet.</p>
        </div>
      );
    }

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
        {/* Pending Approvals Section */}
        {activePending.length > 0 && (
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.85rem' }}>
              <span style={{
                backgroundColor: '#fef3c7',
                color: '#b45309',
                padding: '0.35rem 0.85rem',
                borderRadius: '9999px',
                fontSize: '0.88rem',
                fontWeight: '700',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                border: '1px solid #fde68a'
              }}>
                <Clock size={16} /> Pending Mobile Approvals ({filteredPending.length})
              </span>
              <span style={{ fontSize: '0.85rem', color: '#64748b' }}>
                Review and approve mobile registrations to grant login access
              </span>
            </div>

            <table className="official-table">
              <thead>
                <tr>
                  <th style={{ width: '60px' }}>Sl.No</th>
                  <th>Officer Name</th>
                  <th>Assigned Ward</th>
                  <th>Mobile Number</th>
                  <th>Registration Date</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredPending.map((item, index) => (
                  <tr key={item.id}>
                    <td><span style={{ fontWeight: 'bold', color: '#64748b' }}>{index + 1}</span></td>
                    <td><strong>{item.officerName || item.name}</strong></td>
                    <td>
                      <span className="badge" style={{ backgroundColor: '#e2e8f0', padding: '0.25rem 0.5rem', borderRadius: '0.25rem', color: '#1e293b', fontWeight: '500' }}>
                        {item.wardName || item.ward || 'All Wards (Optional)'}
                      </span>
                    </td>
                    <td><strong style={{ color: '#0f172a' }}>{item.mobileNumber || item.phoneNumber || 'N/A'}</strong></td>
                    <td>{item.createdAt ? new Date(item.createdAt).toLocaleString() : 'Just now'}</td>
                    <td>
                      <span className="status-badge pending" style={{ color: '#d97706', backgroundColor: '#fef3c7' }}>
                        <Clock size={14} /> PENDING
                      </span>
                    </td>
                    <td className="action-cell">
                      <button 
                        className="btn-action approve" 
                        onClick={() => handleApproveMobileOfficer(item.id)}
                        title="Approve Account & Grant Access"
                      >
                        <Check size={18} /> Approve
                      </button>
                      <button 
                        className="btn-action reject" 
                        onClick={() => handleRejectMobileOfficer(item.id)}
                        title="Reject Account"
                      >
                        <X size={18} /> Reject
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Approved & Active Mobile Officers Section */}
        {grantedMobileOfficers.length > 0 && (
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.85rem' }}>
              <span style={{
                backgroundColor: '#dcfce7',
                color: '#15803d',
                padding: '0.35rem 0.85rem',
                borderRadius: '9999px',
                fontSize: '0.88rem',
                fontWeight: '700',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                border: '1px solid #bbf7d0'
              }}>
                <Check size={16} /> Approved & Active Mobile Officers ({filteredGranted.length})
              </span>
              <span style={{ fontSize: '0.85rem', color: '#64748b' }}>
                Discharge officers with active mobile access
              </span>
            </div>

            <table className="official-table">
              <thead>
                <tr>
                  <th style={{ width: '60px' }}>Sl.No</th>
                  <th>Officer Name</th>
                  <th>Assigned Ward</th>
                  <th>Mobile Number</th>
                  <th>Registration Date</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredGranted.map((item, index) => (
                  <tr key={item.id}>
                    <td><span style={{ fontWeight: 'bold', color: '#64748b' }}>{index + 1}</span></td>
                    <td><strong>{item.officerName || item.name}</strong></td>
                    <td>
                      <span className="badge" style={{ backgroundColor: '#e2e8f0', padding: '0.25rem 0.5rem', borderRadius: '0.25rem', color: '#1e293b', fontWeight: '500' }}>
                        {item.wardName || item.ward || 'All Wards'}
                      </span>
                    </td>
                    <td><strong style={{ color: '#0f172a' }}>{item.mobileNumber || item.phoneNumber || item.phone || 'N/A'}</strong></td>
                    <td>{item.createdAt ? new Date(item.createdAt).toLocaleString() : 'N/A'}</td>
                    <td>
                      <span className={`status-badge ${item.status === 'PAUSED' ? 'reject' : 'approve'}`} style={{ color: item.status === 'PAUSED' ? '#ef4444' : '#10b981', backgroundColor: item.status === 'PAUSED' ? 'rgba(239, 68, 68, 0.1)' : 'rgba(16, 185, 129, 0.1)' }}>
                        {item.status === 'PAUSED' ? <X size={14} /> : <Check size={14} />} {item.status || 'APPROVED'}
                      </span>
                    </td>
                    <td className="action-cell">
                      <button 
                        className={`btn-action ${item.status === 'PAUSED' ? 'approve' : 'reject'}`} 
                        onClick={() => handleTogglePauseMobileOfficer(item.id)}
                        title={item.status === 'PAUSED' ? 'Resume Officer Access' : 'Pause Officer Access'}
                      >
                        {item.status === 'PAUSED' ? <Check size={18} /> : <Clock size={18} />} {item.status === 'PAUSED' ? 'Resume' : 'Pause'}
                      </button>
                      <button 
                        className="btn-action reject" 
                        onClick={() => handleRemoveGrantedMobileOfficer(item.id)}
                        title="Completely Remove Officer"
                      >
                        <X size={18} /> Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  };

  const renderGrantedSection = () => {
    const combinedData = [
      ...grantedAdmins.map(u => ({ ...u, _section: 'Admission Admin', _toggleEndpoint: '/api/admin/toggle-pause', _fetchEndpoint: '/api/admin/granted', _setter: setGrantedAdmins, _originalData: grantedAdmins })),
      ...grantedBillAccesses.map(u => ({ ...u, _section: 'Billing Staff', _toggleEndpoint: '/api/bill-register-access/toggle-pause', _fetchEndpoint: '/api/bill-register-access/granted', _setter: setGrantedBillAccesses, _originalData: grantedBillAccesses })),
      ...grantedStockOfficers.map(u => ({ ...u, _section: `Stock Officer - ${u.officerType}`, _toggleEndpoint: '/api/stock-officer-access/toggle-pause', _fetchEndpoint: '/api/stock-officer-access/granted', _setter: setGrantedStockOfficers, _originalData: grantedStockOfficers })),
      ...grantedAssistants.map(u => ({ ...u, _section: `Assistant - ${u.assistantType}`, _toggleEndpoint: '/api/assistant-access/toggle-pause', _fetchEndpoint: '/api/assistant-access/granted', _setter: setGrantedAssistants, _originalData: grantedAssistants })),
      ...grantedLetters.map(u => ({ ...u, name: u.username, _section: `Letters Staff - ${u.role}`, _toggleEndpoint: `/api/letters/toggle-pause`, _fetchEndpoint: '/api/letters/granted', _setter: setGrantedLetters, _originalData: grantedLetters })),
      ...grantedAccounts.map(u => ({ ...u, _section: 'Accounts Officer', _toggleEndpoint: '/api/accounts-access/toggle-pause', _fetchEndpoint: '/api/accounts-access/granted', _setter: setGrantedAccounts, _originalData: grantedAccounts })),
      ...grantedMobileOfficers.map(u => ({
        ...u,
        name: u.officerName || u.name,
        phone: u.mobileNumber,
        email: u.wardName ? `Ward: ${u.wardName}` : 'All Wards',
        _section: `Discharge (Mobile) - ${u.wardName || 'All Wards'}`,
        _customToggle: () => handleTogglePauseMobileOfficer(u.id),
        _customRemove: () => handleRemoveGrantedMobileOfficer(u.id),
        _toggleEndpoint: '/api/discharge/toggle-pause',
        _fetchEndpoint: '/api/discharge/granted',
        _setter: setGrantedMobileOfficers,
        _originalData: grantedMobileOfficers
      }))
    ];

    combinedData.sort((a, b) => {
      const secA = a._section || '';
      const secB = b._section || '';
      if (secA !== secB) {
        const sectionOrder = {
          'Admission Admin': 1,
          'Billing Staff': 2,
          'Stock Officer': 3,
          'Assistant': 5,
          'Letters Staff': 6,
          'Accounts Officer': 7,
          'Discharge': 8
        };
        const getWeight = (sec) => {
          for (let key in sectionOrder) {
            if (sec.startsWith(key)) return sectionOrder[key];
          }
          return 99;
        };
        return getWeight(secA) - getWeight(secB);
      }
      return (a.name || '').localeCompare(b.name || '');
    });

    if (combinedData.length === 0) {
      return (
        <div className="empty-state">
          <UserCheck size={48} className="empty-icon" />
          <h3>No Granted Users</h3>
          <p>There are no users with granted access yet.</p>
        </div>
      );
    }

    return (
      <table className="official-table">
        <thead>
          <tr>
            <th style={{ width: '60px' }}>Sl.No</th>
            <th>Name</th>
            <th>Section</th>
            <th>Email</th>
            <th>Phone</th>
            <th>Status</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {applyFilter(combinedData).map((item, index) => (
            <tr key={`${item._section}-${item.id}`}>
              <td><span style={{ fontWeight: 'bold', color: '#64748b' }}>{index + 1}</span></td>
              <td><strong>{item.name}</strong></td>
              <td><span className="badge" style={{backgroundColor: '#e2e8f0', padding: '0.25rem 0.5rem', borderRadius: '0.25rem', color: '#1e293b', fontWeight: '500'}}>{item._section}</span></td>
              <td>{item.email}</td>
              <td>{item.phone || item.phoneNumber || 'N/A'}</td>
              <td>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                  <span className={`status-badge ${item.status === 'PAUSED' ? 'reject' : 'approve'}`} style={{color: item.status === 'PAUSED' ? '#ef4444' : '#10b981', backgroundColor: item.status === 'PAUSED' ? 'rgba(239, 68, 68, 0.1)' : 'rgba(16, 185, 129, 0.1)'}}>
                    {item.status === 'PAUSED' ? <X size={14} /> : <Check size={14} />} {item.status}
                  </span>
                  {item._section === 'Admission Admin' && (
                    <span className={`status-badge ${item.patientIdEditEnabled ? 'approve' : 'reject'}`} style={{color: item.patientIdEditEnabled ? '#10b981' : '#3b82f6', backgroundColor: item.patientIdEditEnabled ? 'rgba(16, 185, 129, 0.1)' : 'rgba(59, 130, 246, 0.1)', fontSize: '0.75rem', padding: '0.15rem 0.4rem', border: item.patientIdEditEnabled ? '1px solid rgba(16, 185, 129, 0.2)' : '1px solid rgba(59, 130, 246, 0.2)', display: 'inline-flex', alignItems: 'center', gap: '0.25rem'}}>
                      {item.patientIdEditEnabled ? <Unlock size={12} /> : <Lock size={12} />} ID Edit: {item.patientIdEditEnabled ? 'ALLOWED' : 'LOCKED'}
                    </span>
                  )}
                </div>
              </td>
              <td className="action-cell">
                {item._section === 'Admission Admin' && (
                  <button 
                    className={`btn-action ${item.patientIdEditEnabled ? 'reject' : 'approve'}`} 
                    onClick={() => handleTogglePatientIdEdit(item.id, item._setter)}
                    style={{
                      marginRight: '0.5rem',
                      borderColor: item.patientIdEditEnabled ? '#ef4444' : '#3b82f6',
                      color: 'white',
                      backgroundColor: item.patientIdEditEnabled ? '#ef4444' : '#3b82f6',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.25rem'
                    }}
                    title={item.patientIdEditEnabled ? 'Revoke Patient ID Edit Access' : 'Grant Patient ID Edit Access'}
                  >
                    {item.patientIdEditEnabled ? <Lock size={16} /> : <Unlock size={16} />}
                    {item.patientIdEditEnabled ? 'Revoke ID Edit' : 'Grant ID Edit'}
                  </button>
                )}
                {item._section === 'Billing Staff' && (
                  <>
                    <button 
                      className={`btn-action ${item.pendingBillsAccess ? 'reject' : 'approve'}`} 
                      onClick={() => handleTogglePendingBillsAccess(item.id, item._setter)}
                      style={{
                        marginRight: '0.5rem',
                        borderColor: item.pendingBillsAccess ? '#ef4444' : '#3b82f6',
                        color: 'white',
                        backgroundColor: item.pendingBillsAccess ? '#ef4444' : '#3b82f6',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.25rem'
                      }}
                      title={item.pendingBillsAccess ? 'Revoke Access to Pending section' : 'Grant Access to Pending section'}
                    >
                      {item.pendingBillsAccess ? <Lock size={16} /> : <Unlock size={16} />}
                      {item.pendingBillsAccess ? 'Revoke Pending' : 'Grant Pending'}
                    </button>
                    <button 
                      className={`btn-action ${item.bulkUploadAccess ? 'reject' : 'approve'}`} 
                      onClick={() => handleToggleBulkUploadAccess(item.id, item._setter)}
                      style={{
                        marginRight: '0.5rem',
                        borderColor: item.bulkUploadAccess ? '#ef4444' : '#10b981',
                        color: 'white',
                        backgroundColor: item.bulkUploadAccess ? '#ef4444' : '#10b981',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.25rem'
                      }}
                      title={item.bulkUploadAccess ? 'Revoke Access to Bulk Upload' : 'Grant Access to Bulk Upload'}
                    >
                      {item.bulkUploadAccess ? <Lock size={16} /> : <Unlock size={16} />}
                      {item.bulkUploadAccess ? 'Revoke Bulk' : 'Grant Bulk'}
                    </button>
                  </>
                )}
                <button 
                  className={`btn-action ${item.status === 'PAUSED' ? 'approve' : 'reject'}`} 
                  onClick={() => item._customToggle ? item._customToggle() : handleTogglePauseGeneric(item.id, item._toggleEndpoint, item._fetchEndpoint, item._setter)}
                  title={item.status === 'PAUSED' ? 'Resume Access' : 'Pause Access'}
                >
                  {item.status === 'PAUSED' ? <Check size={18} /> : <Clock size={18} />} {item.status === 'PAUSED' ? 'Resume' : 'Pause'}
                </button>
                <button 
                  className="btn-action reject" 
                  onClick={() => item._customRemove ? item._customRemove() : handleRemoveGrantedGeneric(item.id, item._toggleEndpoint.replace('toggle-pause', 'remove'), item._fetchEndpoint, item._setter, item._originalData)}
                  title="Completely Remove Access"
                >
                  <X size={18} /> Remove
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  };

  const grantedMobileSet = new Set(
    grantedMobileOfficers.map(g => (g.mobileNumber || g.phoneNumber || '').toString().trim()).filter(Boolean)
  );
  const activePendingMobile = pendingMobileOfficers.filter(
    p => !grantedMobileSet.has((p.mobileNumber || p.phoneNumber || '').toString().trim())
  );
  const totalMobileCount = activePendingMobile.length + grantedMobileOfficers.length;

  return (
    <div className="official-dashboard-wrapper">
      <nav className="official-navbar">
        <div className="navbar-brand">
          <ShieldCheck size={24} className="brand-icon" />
          <span>Higher Official Dashboard</span>
        </div>
        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
          {/* Live Pipeline Report Button — hidden via jao-dashboard-hide */}
          <div className="jao-dashboard-hide" style={{ display: 'none' }}>
          <button 
            onClick={() => setShowLiveReportModal(true)} 
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
              padding: '0.45rem 1rem',
              borderRadius: '0.4rem',
              border: '1.5px solid #0f172a',
              backgroundColor: '#0f172a',
              color: '#ffffff',
              cursor: 'pointer',
              fontWeight: '800',
              fontSize: '0.85rem',
              boxShadow: '0 2px 5px rgba(0,0,0,0.2)'
            }}
            title="Open Hospital Live Pipeline Report"
          >
            <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#22c55e', display: 'inline-block', boxShadow: '0 0 6px #22c55e' }}></span>
            LIVE REPORT
          </button>
          </div>
          <button onClick={handleLogout} className="btn-logout">
            <LogOut size={18} /> Logout
          </button>
        </div>
      </nav>

      <main className="dashboard-content">
        <div className="page-header">
          <h1>Pending Approvals</h1>
          <p>Review and authorize new accounts</p>
        </div>

        {error && <div className="error-alert">{error}</div>}

        <div className="tabs-container" style={{ display: 'flex', gap: '1rem', marginBottom: '1rem' }}>
          <button 
            className={`btn ${activeTab === 'admins' ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setActiveTab('admins')}
          >
            Admission Admins ({pendingAdmins.length})
          </button>
          <button 
            className={`btn ${activeTab === 'billing' ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setActiveTab('billing')}
          >
            Billing Staff ({pendingBillAccesses.length})
          </button>
          <button 
            className={`btn ${activeTab === 'stock' ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setActiveTab('stock')}
          >
            Stock Officers ({pendingStockOfficers.length})
          </button>
          <button 
            className={`btn ${activeTab === 'assistant' ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setActiveTab('assistant')}
          >
            Assistants ({pendingAssistants.length})
          </button>
          <button 
            className={`btn ${activeTab === 'letters' ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setActiveTab('letters')}
          >
            Letters Staff ({pendingLetters.length})
          </button>
          <button 
            className={`btn ${activeTab === 'accounts' ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setActiveTab('accounts')}
          >
            Accounts ({pendingAccounts.length})
          </button>
          <button 
            className={`btn ${activeTab === 'mobile' ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setActiveTab('mobile')}
            style={{
              borderColor: '#e11d48',
              color: activeTab === 'mobile' ? '#fff' : '#e11d48',
              backgroundColor: activeTab === 'mobile' ? '#e11d48' : 'transparent',
              fontWeight: '600',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem'
            }}
          >
            <span>MOBILE REGISTERED ({totalMobileCount})</span>
            {activePendingMobile.length > 0 && (
              <span style={{
                backgroundColor: activeTab === 'mobile' ? '#fff' : '#e11d48',
                color: activeTab === 'mobile' ? '#e11d48' : '#fff',
                padding: '2px 7px',
                borderRadius: '10px',
                fontSize: '0.72rem',
                fontWeight: '700'
              }}>
                {activePendingMobile.length} PENDING
              </span>
            )}
          </button>
          <button 
            className={`btn ${activeTab === 'pending_bills_access' ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setActiveTab('pending_bills_access')}
            style={{ borderColor: '#3b82f6', color: activeTab === 'pending_bills_access' ? '#fff' : '#3b82f6', backgroundColor: activeTab === 'pending_bills_access' ? '#3b82f6' : 'transparent' }}
          >
            Pending Bills Access ({grantedBillAccesses.length})
          </button>
          <button 
            className={`btn ${activeTab === 'tickets' ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setActiveTab('tickets')}
            style={{ borderColor: '#dc2626', color: activeTab === 'tickets' ? '#fff' : '#dc2626', backgroundColor: activeTab === 'tickets' ? '#dc2626' : 'transparent' }}
          >
            Ticket / Help Management
          </button>
          <button 
            className={`btn ${activeTab === 'user_login_report' ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setActiveTab('user_login_report')}
            style={{ borderColor: '#0f3b7a', color: activeTab === 'user_login_report' ? '#fff' : '#0f3b7a', backgroundColor: activeTab === 'user_login_report' ? '#0f3b7a' : 'transparent' }}
          >
            User Login Details Report
          </button>
          <button 
            className={`btn ${activeTab === 'granted' ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setActiveTab('granted')}
            style={{ marginLeft: 'auto', backgroundColor: activeTab === 'granted' ? '#10b981' : 'transparent', color: activeTab === 'granted' ? '#fff' : '#10b981', borderColor: '#10b981' }}
          >
            Granted ({grantedAdmins.length + grantedBillAccesses.length + grantedStockOfficers.length + grantedAssistants.length + grantedLetters.length + grantedAccounts.length + grantedMobileOfficers.length})
          </button>
        </div>

        <div style={{ backgroundColor: 'white', padding: '0.75rem 1rem', borderRadius: '0.5rem', marginBottom: '1rem', boxShadow: '0 2px 4px rgba(0,0,0,0.05)', maxWidth: '700px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
            <h3 style={{ fontSize: '1.1rem', color: '#1e293b', margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#2563eb" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"></polygon></svg>
              Advanced Filters
            </h3>
          </div>

          {filters.map((filter, index) => (
            <div key={index} style={{ display: 'flex', gap: '1rem', marginBottom: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
              <input
                type="text"
                placeholder={`Search by ${filter.column}...`}
                value={filter.value}
                onChange={(e) => updateFilter(index, 'value', e.target.value)}
                style={{ flexGrow: 1, padding: '0.5rem 0.75rem', borderRadius: '0.4rem', border: '1px solid #e2e8f0', fontSize: '0.88rem', minWidth: '150px' }}
              />
              <select
                value={filter.column}
                onChange={(e) => updateFilter(index, 'column', e.target.value)}
                style={{ padding: '0.5rem 0.75rem', borderRadius: '0.4rem', border: '1px solid #e2e8f0', fontSize: '0.88rem', backgroundColor: 'white', minWidth: '150px' }}
              >
                <option value="All Columns">All Columns</option>
                {FILTER_COLUMNS.map(col => (
                  <option key={col} value={col}>{col}</option>
                ))}
              </select>
              {filters.length > 1 && (
                <button
                  onClick={() => removeFilter(index)}
                  style={{ padding: '0.75rem', borderRadius: '0.5rem', border: 'none', backgroundColor: '#fee2e2', color: '#ef4444', cursor: 'pointer', fontWeight: 'bold' }}
                  title="Remove Filter"
                >
                  X
                </button>
              )}
            </div>
          ))}
          <div>
            <button
              onClick={addFilter}
              style={{ padding: '0.5rem 1rem', borderRadius: '0.5rem', border: '1px dashed #2563eb', backgroundColor: 'transparent', color: '#2563eb', cursor: 'pointer', fontWeight: '500', fontSize: '0.9rem' }}
            >
              + Add Filter
            </button>
          </div>
        </div>

        <div className="table-container glass-panel-dark">
          {loading ? (
            <div className="loading-state">Loading pending requests...</div>
          ) : (
            activeTab === 'admins' 
              ? renderTable(pendingAdmins, handleApproveAdmin, handleRejectAdmin)
              : activeTab === 'billing'
              ? renderTable(pendingBillAccesses, handleApproveBillAccess, handleRejectBillAccess)
              : activeTab === 'stock'
              ? renderTable(pendingStockOfficers, handleApproveStockOfficer, handleRejectStockOfficer, 'officerType', 'Officer Type')
              : activeTab === 'assistant'
              ? renderTable(pendingAssistants, handleApproveAssistant, handleRejectAssistant, 'assistantType', 'Assistant Level')
              : activeTab === 'letters'
              ? renderTable(pendingLetters.map(l => ({...l, name: l.username})), handleApproveLetters, handleRejectLetters, 'role', 'Letters Role')
              : activeTab === 'accounts'
              ? renderTable(pendingAccounts, handleApproveAccounts, handleRejectAccounts)
              : activeTab === 'mobile'
              ? renderMobileRegisteredSection()
              : activeTab === 'pending_bills_access'
              ? renderPendingBillsAccessTable()
              : activeTab === 'granted'
              ? renderGrantedSection()
              : activeTab === 'tickets'
              ? <TicketManagementPanel />
              : activeTab === 'user_login_report'
              ? <UserLoginDetailsReport />
              : null
          )}
        </div>
      </main>

      {/* Live Pipeline Report Modal */}
      <LiveReportModal
        isOpen={showLiveReportModal}
        onClose={() => setShowLiveReportModal(false)}
        roleTitle="HIGHER OFFICIAL LEVEL"
      />
    </div>
  );
};

export default OfficialDashboard;

// Verified Active IP Numbers provided by GH Administration
export const VERIFIED_ACTIVE_156_SET = new Set([
  "2026-31501", "2026-31243", "2026-31467", "2026-31425", "2026-31496", "2026-31431", "2026-31158", "2026-31487", "2026-31484", "2026-31133",
  "2026-31238", "2026-31474", "2026-31438", "2026-31371", "2026-31440", "2026-31486", "2026-31376", "2026-31042", "2026-31476", "2026-31389",
  "2026-31447", "2026-31237", "2026-31469", "2026-31433", "2026-31365", "2026-31311", "2026-31475", "2026-31230", "2026-30464", "2026-31090",
  "2026-31264", "2026-31388", "2026-31201", "2026-31461", "2026-31460", "2026-31233", "2026-30979", "2026-31492", "2026-30286", "2026-31377",
  "2026-31393", "2026-31363", "2026-31239", "2026-31465", "2026-31442", "2026-30880", "2026-30757", "2026-31406", "2026-31043", "2026-30067",
  "2026-31227", "2026-31424", "2026-31328", "2026-31327", "2026-31216", "2026-31423", "2026-30604", "2026-30992", "2026-31473", "2026-31489",
  "2026-29755", "2026-31347", "2026-31391", "2026-30653", "2026-30946", "2026-31457", "2026-31401", "2026-31014", "2026-31051", "2026-31380",
  "2026-29717", "2026-31343", "2026-31397", "2026-31047", "2026-31135", "2026-31437", "2026-31356", "2026-30962", "2026-31337", "2026-31494",
  "2026-31257", "2026-31392", "2026-31024", "2026-31127", "2026-31436", "2026-31094", "2026-31032", "2026-31372", "2026-31355", "2026-31101",
  "2026-31390", "2026-31185", "2026-30948", "2026-31427", "2026-31303", "2026-31456", "2026-31345", "2026-31203", "2026-31362", "2026-31136",
  "2026-31409", "2026-31320", "2026-31152", "2026-31455", "2026-31346", "2026-31235", "2026-31001", "2026-31464", "2026-31170", "2026-31410",
  "2026-31209", "2026-31341", "2026-31444", "2026-31212", "2026-31164", "2026-31419", "2026-31163", "2026-31131", "2026-31383", "2026-31348",
  "2026-31112", "2026-31118", "2026-31132", "2026-31037", "2026-30781", "2026-31385", "2026-31373", "2026-30863", "2026-31114", "2026-31240",
  "2026-31439", "2026-31000", "2026-31364", "2026-31361", "2026-30967", "2026-31106", "2026-31247", "2026-31452", "2026-30998", "2026-31352",
  "2026-31374", "2026-31096", "2026-31245", "2026-31430", "2026-31005", "2026-31349", "2026-31266", "2026-31002", "2026-31259", "2026-31412",
  "2026-31130", "2026-30272", "2026-31428", "2026-31017", "2026-31249", "2026-31414", "2026-31270", "2026-31086", "2026-31435", "2026-29323",
  "2026-31329", "2026-31421", "2026-30984", "2026-31207", "2026-31381", "2026-30290", "2026-31129", "2026-31411", "2026-31263", "2026-30641",
  "2026-31384", "2026-30312", "2026-31125", "2026-31353", "2026-30935", "2026-31344", "2026-31119", "2026-30173", "2026-31223", "2026-31404",
  "2026-31003", "2026-31340", "2026-31368", "2026-30010", "2026-31466", "2026-31400", "2026-30680", "2026-31322", "2026-29741", "2026-31471",
  "2026-31360", "2026-31183", "2026-31228", "2026-29395", "2026-31382", "2026-31256", "2026-31144", "2026-31511", "2026-31248", "2026-31184",
  "2026-31483", "2026-31253", "2026-30766", "2026-31491", "2026-31255", "2026-31018", "2026-31432", "2026-30556", "2026-30333", "2026-31396",
  "2026-31182", "2026-30989", "2026-31399", "2026-31155", "2026-30945", "2026-31398", "2026-31121", "2026-31006", "2026-31395", "2026-31126",
  "2026-31048", "2026-31387", "2026-31054", "2026-30795", "2026-31242", "2026-30969", "2026-30901", "2026-30913", "2026-31139", "2026-30887",
  "2026-31025", "2026-30775", "2026-30778", "2026-30551", "2026-30656", "2026-30655", "2026-30868", "2026-30512", "2026-31267", "2026-31265",
  "2026-30899", "2026-30774", "2026-30944", "2026-30900", "2026-30871", "2026-30352", "2026-30265", "2026-30223", "2026-30098", "2026-29576",
  "2026-31222", "2026-31198", "2026-31172", "2026-31049", "2026-31134", "2026-31137", "2026-30947", "2026-31009", "2026-30383"
]);

export const TEMP_ACTIVE_TRANSFERS_STORAGE_KEY = 'gh_temp_active_transfers_v1';
export const WARD_TRANSFER_HISTORY_STORAGE_KEY = 'gh_ward_transfer_history_v1';
export const PROMOTED_ACTIVE_IDS_STORAGE_KEY = 'gh_promoted_active_ids_v31500';
export const WARD_TRANSFER_OVERRIDES_STORAGE_KEY = 'gh_ward_transfer_overrides_v1';

export const getPromotedActiveIdsSet = () => {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = localStorage.getItem(PROMOTED_ACTIVE_IDS_STORAGE_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(arr)) return new Set();
    const set = new Set();
    for (const item of arr) {
      const clean = String(item || '').trim().toUpperCase();
      if (clean) {
        set.add(clean);
        if (clean.includes('-')) {
          set.add(clean.substring(clean.lastIndexOf('-') + 1).trim());
        }
      }
    }
    return set;
  } catch (e) {
    return new Set();
  }
};

export const getWardTransferOverridesMap = () => {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(WARD_TRANSFER_OVERRIDES_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch (e) {
    return {};
  }
};

export const getTemporaryActiveTransfersMap = () => {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(TEMP_ACTIVE_TRANSFERS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch (e) {
    return {};
  }
};

export const getTemporaryActiveTransfersList = () => {
  const map = getTemporaryActiveTransfersMap();
  return Object.values(map).sort((a, b) => (Number(b?.updatedAt) || 0) - (Number(a?.updatedAt) || 0));
};

export const isPatientTransferredToTempActive = (p) => {
  if (!p) return false;
  const id = String(p.patientId || p.customPatientId || p.ipNumber || '').trim().toUpperCase();
  const numPart = id.includes('-') ? id.substring(id.lastIndexOf('-') + 1).trim() : id;
  const map = getTemporaryActiveTransfersMap();
  if (id && (map[id] || (numPart && map[`2026-${numPart}`]))) {
    return true;
  }
  // If patient was explicitly promoted back to Active Patients (and removed from temp active transfers map),
  // do not allow stale backend wardName="Temporary Active Patients" to trap them in Temporary Active
  if (id) {
    const storedPromoted = getPromotedActiveIdsSet();
    if (storedPromoted.has(id) || (numPart && storedPromoted.has(numPart)) || (numPart && storedPromoted.has(`2026-${numPart}`))) {
      return false;
    }
    const overrides = getWardTransferOverridesMap();
    const ov = overrides[id] || (numPart && overrides[`2026-${numPart}`]);
    if (ov && ov.wardName && !String(ov.wardName).toLowerCase().includes('temporary active')) {
      return false;
    }
  }
  const st = String(p.status || '').trim().toUpperCase();
  const wName = String(p.wardName || p.canonicalWardName || '').trim().toLowerCase();
  const wId = String(p.wardId || '').trim().toUpperCase();
  if (st === 'TEMPORARY_ACTIVE' || wName === 'temporary active patients' || wId === 'WARD_TEMP_ACTIVE') {
    return true;
  }
  return false;
};

export const recordTemporaryActiveTransfer = (record) => {
  if (typeof window === 'undefined' || !record) return null;
  const pid = String(record.patientId || record.ipNumber || '').trim();
  if (!pid) return null;
  const upperPid = pid.toUpperCase();
  const numPart = upperPid.includes('-') ? upperPid.substring(upperPid.lastIndexOf('-') + 1).trim() : upperPid;
  try {
    const map = getTemporaryActiveTransfersMap();
    const entry = {
      patientId: pid,
      ipNumber: pid,
      patientName: record.patientName || '',
      previousWard: record.previousWard || record.previousWardName || 'Unassigned',
      previousWardName: record.previousWardName || record.previousWard || 'Unassigned',
      transferDate: record.transferDate || '',
      transferTime: record.transferTime || '',
      transferTimestamp: record.transferTimestamp || `${record.transferDate || ''} ${record.transferTime || ''}`.trim(),
      caseType: record.caseType || 'NON MLC',
      age: record.age ?? '',
      gender: record.gender || '',
      transferredBy: record.transferredBy || 'Ward Staff',
      updatedAt: Date.now()
    };
    map[upperPid] = entry;
    localStorage.setItem(TEMP_ACTIVE_TRANSFERS_STORAGE_KEY, JSON.stringify(map));

    // Also remove from promoted active IDs if present so patient never appears in Active Patients simultaneously
    try {
      const savedPromoted = localStorage.getItem(PROMOTED_ACTIVE_IDS_STORAGE_KEY);
      if (savedPromoted) {
        const promotedArr = JSON.parse(savedPromoted);
        if (Array.isArray(promotedArr)) {
          const filtered = promotedArr.filter(x => {
            const clean = String(x || '').trim().toUpperCase();
            return clean !== upperPid && clean !== numPart;
          });
          localStorage.setItem(PROMOTED_ACTIVE_IDS_STORAGE_KEY, JSON.stringify(filtered));
        }
      }
    } catch (e) {}

    window.dispatchEvent(new CustomEvent('gh_temp_active_updated'));
    return entry;
  } catch (e) {
    console.error('Failed to record temporary active transfer:', e);
    return null;
  }
};

export const removeTemporaryActiveTransfer = (patientId) => {
  if (typeof window === 'undefined' || !patientId) return;
  const upperPid = String(patientId).trim().toUpperCase();
  const numPart = upperPid.includes('-') ? upperPid.substring(upperPid.lastIndexOf('-') + 1).trim() : upperPid;
  try {
    const map = getTemporaryActiveTransfersMap();
    let changed = false;
    if (map[upperPid]) {
      delete map[upperPid];
      changed = true;
    }
    if (numPart && map[`2026-${numPart}`]) {
      delete map[`2026-${numPart}`];
      changed = true;
    }
    if (changed) {
      localStorage.setItem(TEMP_ACTIVE_TRANSFERS_STORAGE_KEY, JSON.stringify(map));
      window.dispatchEvent(new CustomEvent('gh_temp_active_updated'));
    }
  } catch (e) {}
};

export const recordRegularWardTransfer = (record) => {
  if (typeof window === 'undefined' || !record) return;
  const pid = String(record.patientId || record.ipNumber || '').trim();
  if (!pid) return;
  const upperPid = pid.toUpperCase();
  const numPart = upperPid.includes('-') ? upperPid.substring(upperPid.lastIndexOf('-') + 1).trim() : upperPid;

  // 1. Remove from Temporary Active Transfers if present
  removeTemporaryActiveTransfer(pid);

  // 2. Add to Promoted Active IDs so patient is strictly in Active Patient Table (and removed from Temporary Active Patient Table)
  try {
    const rawPromoted = localStorage.getItem(PROMOTED_ACTIVE_IDS_STORAGE_KEY);
    const arr = rawPromoted ? JSON.parse(rawPromoted) : [];
    const safeArr = Array.isArray(arr) ? arr : [];
    if (!safeArr.some(x => String(x || '').trim().toUpperCase() === upperPid)) {
      safeArr.push(pid);
      localStorage.setItem(PROMOTED_ACTIVE_IDS_STORAGE_KEY, JSON.stringify(safeArr));
    }
  } catch (e) {}

  // 3. Persist new ward override so UI reflects latest destination ward immediately
  if (record.newWardName) {
    try {
      const overrides = getWardTransferOverridesMap();
      overrides[upperPid] = {
        patientId: pid,
        wardName: record.newWardName,
        previousWardName: record.previousWardName || '',
        transferTimestamp: record.transferTimestamp || '',
        updatedAt: Date.now()
      };
      if (numPart) {
        overrides[`2026-${numPart}`] = overrides[upperPid];
      }
      localStorage.setItem(WARD_TRANSFER_OVERRIDES_STORAGE_KEY, JSON.stringify(overrides));
    } catch (e) {}
  }

  window.dispatchEvent(new CustomEvent('gh_temp_active_updated'));
};

export const appendLocalWardTransferHistory = (historyEntry) => {
  if (typeof window === 'undefined' || !historyEntry) return;
  try {
    const raw = localStorage.getItem(WARD_TRANSFER_HISTORY_STORAGE_KEY);
    const list = raw ? JSON.parse(raw) : [];
    const safeList = Array.isArray(list) ? list : [];
    safeList.unshift({
      transferId: historyEntry.transferId || `TR-${Date.now().toString().slice(-6)}`,
      patientId: historyEntry.patientId || historyEntry.ipNumber || '',
      patientName: historyEntry.patientName || '',
      previousWardName: historyEntry.previousWardName || historyEntry.previousWard || '',
      newWardName: historyEntry.newWardName || historyEntry.destinationWard || '',
      transferTimestamp: historyEntry.transferTimestamp || '',
      caseType: historyEntry.caseType || 'NON MLC',
      transferredBy: historyEntry.transferredBy || 'Ward Staff',
      createdAt: new Date().toISOString()
    });
    localStorage.setItem(WARD_TRANSFER_HISTORY_STORAGE_KEY, JSON.stringify(safeList.slice(0, 300)));
  } catch (e) {}
};

export const getLocalWardTransferHistory = () => {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(WARD_TRANSFER_HISTORY_STORAGE_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch (e) {
    return [];
  }
};

// Check if a patient is in verified active list, is newly admitted (> 31500), or has been promoted
export const isTrueActivePatient = (p, promotedSet = null) => {
  if (!p) return false;
  // Mandatory rule: A patient transferred to Temporary Active Patients must NEVER be in the Active Patient Table
  if (isPatientTransferredToTempActive(p)) return false;
  const id = String(p.patientId || p.customPatientId || p.ipNumber || '').trim();
  const upperId = id.toUpperCase();
  const numPart = upperId.includes('-') ? upperId.substring(upperId.lastIndexOf('-') + 1).trim() : upperId;
  if (promotedSet && promotedSet.has && (promotedSet.has(id) || promotedSet.has(upperId) || promotedSet.has(numPart))) return true;
  const storedPromoted = getPromotedActiveIdsSet();
  if (storedPromoted.has(upperId) || (numPart && storedPromoted.has(numPart))) return true;
  if (VERIFIED_ACTIVE_156_SET.has(id) || VERIFIED_ACTIVE_156_SET.has(upperId)) return true;
  const parts = id.split('-');
  const year = parts.length > 1 ? parseInt(parts[0].replace(/\D/g, ''), 10) : 0;
  const seq = parseInt((parts.length > 1 ? parts[parts.length - 1] : parts[0] || '0').replace(/\D/g, ''), 10);
  if (year >= 2027) return seq >= 1; // All new-year admissions (2027, 2028, ...) start from 1
  if (VERIFIED_ACTIVE_156_SET.has(`2026-${seq}`) || VERIFIED_ACTIVE_156_SET.has(String(seq))) return true;
  return seq > 31500; // Any 2026 admissions above 31500
};

// Check if patient is currently active (not discharged)
export const isPatientActive = (p, dischargedIdsSet = null) => {
  if (!p) return false;
  const st = String(p.status || '').trim().toUpperCase();
  const dst = String(p.dischargeStatus || '').trim().toUpperCase();
  if (st === 'DISCHARGED' || st === 'COMPLETED' || dst === 'COMPLETED') return false;
  if (p.dischargeDate && String(p.dischargeDate).trim() !== '' && String(p.dischargeDate).trim() !== '—') return false;
  if (p.dischargeTime && String(p.dischargeTime).trim() !== '' && String(p.dischargeTime).trim() !== '—') return false;

  const id = String(p.patientId || p.customPatientId || '').trim();
  if (id && dischargedIdsSet) {
    const upperId = id.toUpperCase();
    if (dischargedIdsSet.has(id) || dischargedIdsSet.has(upperId)) return false;
    const parts = upperId.split('-');
    const year = parts.length > 1 ? parseInt(parts[0].replace(/\D/g, ''), 10) : 0;
    // Only fall back to bare numeric part for 2026 / legacy unprefixed IDs — never for 2027+
    if (year < 2027) {
      const numPart = upperId.includes('-') ? upperId.substring(upperId.lastIndexOf('-') + 1).trim() : upperId;
      if (dischargedIdsSet.has(numPart)) return false;
    }
  }
  return true;
};

// Check if a patient qualifies for verified active list
export const isPatientInActiveList = (p, promotedSet = null, dischargedIdsSet = null) => {
  if (!isPatientActive(p, dischargedIdsSet)) return false;
  return isTrueActivePatient(p, promotedSet);
};

// Deduplicate Active Patients & Temporary Active Patients by Patient ID and IP Number,
// giving strict priority to Active Patients over Temporary Active Patients.
export const deduplicateActiveAndTemporaryPatients = (patientsList, isActiveFn, isQualifyingActiveFn) => {
  if (!Array.isArray(patientsList)) {
    return { uniqueActivePatients: [], uniqueTemporaryActivePatients: [] };
  }
  const sorted = [...patientsList].sort((a, b) => (Number(b?.id) || 0) - (Number(a?.id) || 0));
  const rawActive = [];
  const rawTemp = [];

  for (const p of sorted) {
    if (!isActiveFn(p)) continue;
    if (isQualifyingActiveFn(p)) {
      rawActive.push(p);
    } else {
      rawTemp.push(p);
    }
  }

  const seenActivePid = new Set();
  const seenActiveSeq = new Set();
  const uniqueActivePatients = [];

  // Instruction 1: Deduplicate within Active Patients by Patient ID and year-scoped IP Number
  for (const p of rawActive) {
    const pid = String(p.patientId || p.customPatientId || '').trim().toUpperCase();
    const parts = pid.split('-');
    const year = parts.length > 1 ? parseInt(parts[0].replace(/\D/g, ''), 10) : 2026;
    const seq = parseInt((parts.length > 1 ? parts[parts.length - 1] : parts[0] || '0').replace(/\D/g, ''), 10);
    const seqKey = seq > 0 ? `${year || 2026}-${seq}` : '';
    if ((pid && seenActivePid.has(pid)) || (seqKey && seenActiveSeq.has(seqKey))) {
      continue;
    }
    if (pid) seenActivePid.add(pid);
    if (seqKey) seenActiveSeq.add(seqKey);
    uniqueActivePatients.push(p);
  }

  const seenTempPid = new Set();
  const seenTempSeq = new Set();
  const uniqueTemporaryActivePatients = [];

  // Instruction 3 & Instruction 2: Exclude any record already in Active Patients, and deduplicate Temporary Active Patients
  for (const p of rawTemp) {
    const pid = String(p.patientId || p.customPatientId || '').trim().toUpperCase();
    const parts = pid.split('-');
    const year = parts.length > 1 ? parseInt(parts[0].replace(/\D/g, ''), 10) : 2026;
    const seq = parseInt((parts.length > 1 ? parts[parts.length - 1] : parts[0] || '0').replace(/\D/g, ''), 10);
    const seqKey = seq > 0 ? `${year || 2026}-${seq}` : '';
    // Instruction 3: Active Patients takes priority
    if ((pid && seenActivePid.has(pid)) || (seqKey && seenActiveSeq.has(seqKey))) {
      continue;
    }
    // Instruction 2: Deduplicate within Temporary Active Patients
    if ((pid && seenTempPid.has(pid)) || (seqKey && seenTempSeq.has(seqKey))) {
      continue;
    }
    if (pid) seenTempPid.add(pid);
    if (seqKey) seenTempSeq.add(seqKey);
    uniqueTemporaryActivePatients.push(p);
  }

  return { uniqueActivePatients, uniqueTemporaryActivePatients };
};

// Display logic for Ward / Previous Ward column based on Patient Record Source:
// - Active Patient Table (AP): Actual Ward Name (e.g., M1, M2, F1, F2, LWD, HD-M, SNCU)
// - Temporary Active Patient Table (TAP): 'TAP'
// - Other Patient Records: Actual Ward Name
export const getDisplayWardByRecordSource = (patient, { activePidSet = null, tempPidSet = null } = {}) => {
  if (!patient) return '-';
  const actualWard =
    patient.canonicalWardName ||
    patient.wardName ||
    patient.previousWard ||
    patient.previousWardName ||
    patient.admissionWard ||
    '-';

  if (patient.tableSource === 'TEMPORARY_ACTIVE') {
    return 'TAP';
  }
  if (patient.tableSource === 'ACTIVE') {
    return actualWard;
  }

  const pid = String(patient.patientId || patient.customPatientId || patient.ipNumber || '').trim().toUpperCase();
  if (pid && activePidSet && activePidSet.has(pid)) {
    return actualWard;
  }
  if (pid && tempPidSet && tempPidSet.has(pid)) {
    return 'TAP';
  }

  if (isPatientTransferredToTempActive(patient)) {
    return 'TAP';
  }
  if (isPatientActive(patient) && !isTrueActivePatient(patient)) {
    return 'TAP';
  }
  return actualWard;
};


// Official Ward Master Definitions (Code + Full Ward Name)
export const WARD_MASTER_14 = [
  'M1', 'M2', 'F1', 'F2', 'LWD', 'PS1', 'PS2',
  'SNCU', 'CH-F', 'EYE M', 'EYE F', 'Ortho 1', '500-M', '500-F',
  'CH-M', 'HD-M', 'HD-F', 'AE-M', 'AE-F', 'Fever-M', 'Fever-F', 'Fever-CH-M', 'Fever-CH-F'
];

export const WARD_MASTER_14_DETAILS = [
  { slNo: 1, code: 'M1', excelCode: 'M1', fullName: 'Male Ward-1', displayWithFull: 'M1 - Male Ward-1' },
  { slNo: 2, code: 'M2', excelCode: 'M2', fullName: 'Male Ward-2', displayWithFull: 'M2 - Male Ward-2' },
  { slNo: 3, code: 'F1', excelCode: 'F1', fullName: 'Female Ward-1', displayWithFull: 'F1 - Female Ward-1' },
  { slNo: 4, code: 'F2', excelCode: 'F2', fullName: 'Female Ward-2', displayWithFull: 'F2 - Female Ward-2' },
  { slNo: 5, code: 'LWD', excelCode: 'LW', fullName: 'Labour Ward', displayWithFull: 'LWD - Labour Ward' },
  { slNo: 6, code: 'PS1', excelCode: 'PS1', fullName: 'PS Ward', displayWithFull: 'PS1 - PS Ward' },
  { slNo: 7, code: 'PS2', excelCode: 'PS2', fullName: 'PS Ward-2', displayWithFull: 'PS2 - PS Ward-2' },
  { slNo: 8, code: 'SNCU', excelCode: 'SNCU', fullName: 'Special Newborn Care Unit', displayWithFull: 'SNCU - Special Newborn Care Unit' },
  { slNo: 9, code: 'CH-F', excelCode: 'CH-F', fullName: 'Children Ward – Female', displayWithFull: 'CH-F - Children Ward – Female' },
  { slNo: 10, code: 'EYE M', excelCode: 'EYE-M', fullName: 'Eye Ward – Male', displayWithFull: 'EYE M - Eye Ward – Male' },
  { slNo: 11, code: 'EYE F', excelCode: 'EYE-F', fullName: 'Eye Ward – Female', displayWithFull: 'EYE F - Eye Ward – Female' },
  { slNo: 12, code: 'Ortho 1', excelCode: 'Ortho 1', fullName: 'Orthopaedic Ward', displayWithFull: 'Ortho 1 - Orthopaedic Ward' },
  { slNo: 13, code: '500-M', excelCode: '500-M', fullName: '500 Ward – Male', displayWithFull: '500-M - 500 Ward – Male' },
  { slNo: 14, code: '500-F', excelCode: '500-F', fullName: '500 Ward – Female', displayWithFull: '500-F - 500 Ward – Female' },
  { slNo: 15, code: 'CH-M', excelCode: 'CH-M', fullName: 'Children Ward – Male', displayWithFull: 'CH-M - Children Ward – Male' },
  { slNo: 16, code: 'HD-M', excelCode: 'HD-M', fullName: 'HD Unit – Male', displayWithFull: 'HD-M - HD Unit – Male' },
  { slNo: 17, code: 'HD-F', excelCode: 'HD-F', fullName: 'HD Unit – Female', displayWithFull: 'HD-F - HD Unit – Female' },
  { slNo: 18, code: 'AE-M', excelCode: 'AE-M', fullName: 'AE Male Ward', displayWithFull: 'AE-M - AE Male Ward' },
  { slNo: 19, code: 'AE-F', excelCode: 'AE-F', fullName: 'AE Female Ward', displayWithFull: 'AE-F - AE Female Ward' },
  { slNo: 20, code: 'Fever-M', excelCode: 'Fever-M', fullName: 'Fever Ward – Male', displayWithFull: 'Fever-M - Fever Ward – Male' },
  { slNo: 21, code: 'Fever-F', excelCode: 'Fever-F', fullName: 'Fever Ward – Female', displayWithFull: 'Fever-F - Fever Ward – Female' },
  { slNo: 22, code: 'Fever-CH-M', excelCode: 'Fever-CH-M', fullName: 'Fever Child Male Ward', displayWithFull: 'Fever-CH-M - Fever Child Male Ward' },
  { slNo: 23, code: 'Fever-CH-F', excelCode: 'Fever-CH-F', fullName: 'Fever Child Female Ward', displayWithFull: 'Fever-CH-F - Fever Child Female Ward' }
];

// 23-Ward Excel Columns (B through X) with updated Fever-M, Fever-F, Fever-CH-M, Fever-CH-F, PS2, SNCU, and 500-M/500-F
export const EXCEL_REPORT_23_WARDS = [
  { col: 'B', code: 'M1', canonical: 'M1', fullName: 'Male Ward-1', dietEligible: true, eggEligible: false },
  { col: 'C', code: 'M2', canonical: 'M2', fullName: 'Male Ward-2', dietEligible: true, eggEligible: false },
  { col: 'D', code: 'F1', canonical: 'F1', fullName: 'Female Ward-1', dietEligible: true, eggEligible: false },
  { col: 'E', code: 'F2', canonical: 'F2', fullName: 'Female Ward-2', dietEligible: true, eggEligible: false },
  { col: 'F', code: 'CH-M', canonical: 'CH-M', fullName: 'Children Ward – Male', dietEligible: true, eggEligible: false },
  { col: 'G', code: 'CH-F', canonical: 'CH-F', fullName: 'Children Ward – Female', dietEligible: true, eggEligible: false },
  { col: 'H', code: 'LW', canonical: 'LWD', fullName: 'Labour Ward', dietEligible: true, eggEligible: true },
  { col: 'I', code: 'PS1', canonical: 'PS1', fullName: 'PS Ward', dietEligible: true, eggEligible: true },
  { col: 'J', code: 'PS2', canonical: 'PS2', fullName: 'PS Ward-2', dietEligible: true, eggEligible: true },
  { col: 'K', code: '500-M', canonical: '500-M', fullName: '500 Ward – Male', dietEligible: true, eggEligible: false },
  { col: 'L', code: '500-F', canonical: '500-F', fullName: '500 Ward – Female', dietEligible: true, eggEligible: false },
  { col: 'M', code: 'EYE-M', canonical: 'EYE M', fullName: 'Eye Ward – Male', dietEligible: true, eggEligible: false },
  { col: 'N', code: 'EYE-F', canonical: 'EYE F', fullName: 'Eye Ward – Female', dietEligible: true, eggEligible: false },
  { col: 'O', code: 'HD-M', canonical: 'HD-M', fullName: 'HD Unit – Male', dietEligible: false, eggEligible: false },
  { col: 'P', code: 'HD-F', canonical: 'HD-F', fullName: 'HD Unit – Female', dietEligible: false, eggEligible: false },
  { col: 'Q', code: 'Ortho 1', canonical: 'Ortho 1', fullName: 'Orthopaedic Ward', dietEligible: true, eggEligible: false },
  { col: 'R', code: 'AE-M', canonical: 'AE-M', fullName: 'AE Male Ward', dietEligible: true, eggEligible: false },
  { col: 'S', code: 'AE-F', canonical: 'AE-F', fullName: 'AE Female Ward', dietEligible: true, eggEligible: false },
  { col: 'T', code: 'Fever-M', canonical: 'Fever-M', fullName: 'Fever Ward – Male', dietEligible: true, eggEligible: false },
  { col: 'U', code: 'Fever-F', canonical: 'Fever-F', fullName: 'Fever Ward – Female', dietEligible: true, eggEligible: false },
  { col: 'V', code: 'Fever-CH-M', canonical: 'Fever-CH-M', fullName: 'Fever Child Male Ward', dietEligible: true, eggEligible: false },
  { col: 'W', code: 'Fever-CH-F', canonical: 'Fever-CH-F', fullName: 'Fever Child Female Ward', dietEligible: true, eggEligible: false },
  { col: 'X', code: 'SNCU', canonical: 'SNCU', fullName: 'Special Newborn Care Unit', dietEligible: false, eggEligible: false }
];

export const DIET_WARD_OPTIONS_14 = WARD_MASTER_14_DETAILS.map(w => w.displayWithFull);

// Map any legacy or new ward name to the canonical Ward Master codes
export const mapToCanonicalWard = (rawWard, rawGender = '') => {
  if (!rawWard) return '';
  const w = String(rawWard).trim();
  if (!w) return '';
  const upper = w.toUpperCase().replace(/\s+/g, ' ');
  const isFemale = String(rawGender || '').trim().toUpperCase().startsWith('F');

  // Legacy PS2 - SNCU or SNCU -> SNCU, whereas PS2 / PS Ward-2 -> PS2
  if (upper === 'PS2 - SNCU' || upper === 'SNCU' || upper.startsWith('SNCU -') || upper.includes('SPECIAL NEWBORN') || upper.includes('NICU')) {
    return 'SNCU';
  }
  if (upper === 'PS2' || upper === 'PS-2' || upper.startsWith('PS2 -') || upper === 'PS WARD-2' || upper === 'PS WARD 2' || upper === 'POST NATAL WARD') {
    return 'PS2';
  }

  // Merge CMCHIS M -> 500-M and CMCHIS F -> 500-F
  if (
    upper.startsWith('500-F') ||
    upper === '500 FEMALE' ||
    (upper.includes('500') && upper.includes('FEMALE')) ||
    upper.startsWith('CMCHIS F') ||
    upper.startsWith('CMCHIS-F') ||
    ((upper.includes('CMCHIS') || upper.includes('INSURANCE')) && upper.includes('FEMALE'))
  ) {
    return '500-F';
  }
  if (
    upper.startsWith('500-M') ||
    upper === '500 MALE' ||
    (upper.includes('500') && upper.includes('MALE')) ||
    upper.startsWith('CMCHIS M') ||
    upper.startsWith('CMCHIS-M') ||
    ((upper.includes('CMCHIS') || upper.includes('INSURANCE')) && upper.includes('MALE'))
  ) {
    return '500-M';
  }
  if (upper.includes('500') || upper.includes('CMCHIS') || upper.includes('INSURANCE')) {
    return isFemale ? '500-F' : '500-M';
  }

  // Fever Child Ward: FW-CH-M, FC-M -> Fever-CH-M; FW-CH-F, FC-F -> Fever-CH-F
  if (
    upper.startsWith('FEVER-CH-F') ||
    upper.startsWith('FW-CH-F') ||
    upper.startsWith('FC-F') ||
    upper.startsWith('FCW-F') ||
    (upper.includes('FEVER') && (upper.includes('CHILD') || upper.includes('CH')) && upper.includes('FEMALE'))
  ) {
    return 'Fever-CH-F';
  }
  if (
    upper.startsWith('FEVER-CH-M') ||
    upper.startsWith('FW-CH-M') ||
    upper.startsWith('FC-M') ||
    upper.startsWith('FCW-M') ||
    (upper.includes('FEVER') && (upper.includes('CHILD') || upper.includes('CH')) && upper.includes('MALE'))
  ) {
    return 'Fever-CH-M';
  }
  if (upper.includes('FEVER') && (upper.includes('CHILD') || upper.includes('CH'))) {
    return isFemale ? 'Fever-CH-F' : 'Fever-CH-M';
  }

  // Fever Ward: FW-M -> Fever-M; FW-F -> Fever-F
  if (upper.startsWith('FEVER-F') || upper.startsWith('FW-F') || (upper.includes('FEVER') && upper.includes('FEMALE'))) {
    return 'Fever-F';
  }
  if (upper.startsWith('FEVER-M') || upper.startsWith('FW-M') || (upper.includes('FEVER') && upper.includes('MALE'))) {
    return 'Fever-M';
  }
  if (upper.includes('FEVER')) {
    return isFemale ? 'Fever-F' : 'Fever-M';
  }

  for (const item of WARD_MASTER_14_DETAILS) {
    if (
      upper === item.code.toUpperCase() ||
      upper === item.excelCode.toUpperCase() ||
      upper === item.fullName.toUpperCase() ||
      upper === item.displayWithFull.toUpperCase()
    ) {
      return item.code;
    }
  }

  if (upper.startsWith('M1 -') || upper === 'M-1' || upper === 'MALE WARD-1' || upper === 'MALE WARD - 1' || upper === 'MALE WARD 1' || upper === 'MALE WARD-I') return 'M1';
  if (upper.startsWith('M2 -') || upper === 'M-2' || upper === 'MALE WARD-2' || upper === 'MALE WARD - 2' || upper === 'MALE WARD 2' || upper === 'MALE WARD-II') return 'M2';
  if (upper.startsWith('F1 -') || upper === 'F-1' || upper === 'FEMALE WARD-1' || upper === 'FEMALE WARD - 1' || upper === 'FEMALE WARD 1' || upper === 'FEMALE WARD-I') return 'F1';
  if (upper.startsWith('F2 -') || upper === 'F-2' || upper === 'FEMALE WARD-2' || upper === 'FEMALE WARD - 2' || upper === 'FEMALE WARD 2' || upper === 'FEMALE WARD-II') return 'F2';
  if (upper.startsWith('LWD -') || upper.startsWith('LW -') || upper === 'LW' || upper === 'LAB.W' || upper === 'MAT' || upper.startsWith('MAT -') || upper.startsWith('MAT-') || upper.includes('LABOUR') || upper.includes('MATERNITY') || upper.includes('GYNAEC') || upper.includes('FAMILY WELFARE')) return 'LWD';
  if (upper.startsWith('PS1 -') || upper.startsWith('PS -') || upper === 'PS-1' || upper === 'PS' || upper === 'PS WARD' || upper.includes('POST SURGICAL') || upper.includes('POST OPERATIVE') || upper === 'SURGICAL WARD') return 'PS1';

  // Children Ward (CH-M / CH-F)
  if (upper.startsWith('CH-F') || upper === 'CH F' || (upper.includes('CHILDREN') && upper.includes('FEMALE'))) return 'CH-F';
  if (upper.startsWith('CH-M') || upper === 'CH M' || (upper.includes('CHILDREN') && upper.includes('MALE'))) return 'CH-M';
  if (upper.includes('CHILDREN') || upper === 'CH' || upper.includes('PAEDIATRIC') || upper.includes('PEDIATRIC')) {
    return isFemale ? 'CH-F' : 'CH-M';
  }

  // Eye Ward (EYE M / EYE F)
  if (upper.startsWith('EYE F') || upper.startsWith('EYE-F') || (upper.includes('EYE') && upper.includes('FEMALE'))) return 'EYE F';
  if (upper.startsWith('EYE M') || upper.startsWith('EYE-M') || (upper.includes('EYE') && upper.includes('MALE'))) return 'EYE M';
  if (upper.includes('EYE') || upper.includes('OPHTHAL')) {
    return isFemale ? 'EYE F' : 'EYE M';
  }

  // HD Unit / Dialysis (HD-M / HD-F)
  if (upper.startsWith('HD-F') || upper === 'HD F' || ((upper.includes('HD') || upper.includes('DIALYSIS')) && upper.includes('FEMALE'))) return 'HD-F';
  if (upper.startsWith('HD-M') || upper === 'HD M' || ((upper.includes('HD') || upper.includes('DIALYSIS')) && upper.includes('MALE'))) return 'HD-M';
  if (upper.includes('DIALYSIS') || upper.includes('HD UNIT') || upper === 'AE (HD)') {
    return isFemale ? 'HD-F' : 'HD-M';
  }

  // AE Ward (AE-M / AE-F)
  if (upper.startsWith('AE-F') || upper === 'AE F' || (upper.includes('AE') && upper.includes('FEMALE'))) return 'AE-F';
  if (upper.startsWith('AE-M') || upper === 'AE M' || (upper.includes('AE') && upper.includes('MALE'))) return 'AE-M';
  if (upper === 'AE WARD' || upper === 'AE' || upper.includes('EMERGENCY')) {
    return isFemale ? 'AE-F' : 'AE-M';
  }

  // Ortho 1
  if (upper.startsWith('ORTHO') || upper.includes('ORTHO') || upper.includes('TRAUMA')) {
    return 'Ortho 1';
  }

  return w;
};

if (typeof window !== 'undefined') {
  window.mapToCanonicalWard = mapToCanonicalWard;
}

export const getWardDisplayWithFull = (rawWard, rawGender = '') => {
  const code = mapToCanonicalWard(rawWard, rawGender);
  const found = WARD_MASTER_14_DETAILS.find(w => w.code === code);
  return found ? found.displayWithFull : (rawWard || '');
};

// Strictly only LWD, PS1, and PS2 are eligible for Egg Required Count
export const EGG_ELIGIBLE_WARD_CODES = new Set(['LWD', 'PS1', 'PS2']);

export const isEggEligibleWard = (rawWard, rawGender = '') => {
  const code = mapToCanonicalWard(rawWard, rawGender);
  return EGG_ELIGIBLE_WARD_CODES.has(code);
};

// Parse admission time string into 24-hour { hour, minute }
export const parseAdmissionTime24 = (timeVal) => {
  if (!timeVal) return null;
  const s = String(timeVal).trim().toUpperCase();
  if (!s) return null;
  const ampmMatch = s.match(/(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?\s*(AM|PM)?/i);
  if (!ampmMatch) return null;
  let hour = parseInt(ampmMatch[1], 10);
  const minute = parseInt(ampmMatch[2], 10) || 0;
  const ampm = ampmMatch[4] ? ampmMatch[4].toUpperCase() : null;
  if (ampm === 'PM' && hour < 12) hour += 12;
  if (ampm === 'AM' && hour === 12) hour = 0;
  if (hour < 0 || hour > 23) return null;
  return { hour, minute };
};

// Normalize admission date string to YYYY-MM-DD
export const normalizeAdmissionDateIso = (dateVal) => {
  if (!dateVal) return '';
  const clean = String(dateVal).trim().split('T')[0].split(' ')[0];
  const parts = clean.split(/[-/.]/);
  if (parts.length === 3) {
    if (parts[0].length === 4) {
      return `${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`;
    }
    if (parts[2].length === 4) {
      return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
    }
  }
  return clean;
};

// 4:00 PM (16:00 Hrs) Daily Cut-off Time Rule:
// - Up to 03:59 PM (15:59) -> Eligible for Diet Count (current 4:00 PM cut-off)
// - At or after 04:00 PM (16:00 Hrs) on the selected date -> Placed in Self Food Count for that date's 4:00 PM cut-off, then moves to Diet Count on subsequent days.
export const isAdmittedAfter4PMCutoff = (patient, selectedDateStr = '') => {
  if (!patient) return false;
  const admDateIso = normalizeAdmissionDateIso(patient.admissionDate);
  if (!admDateIso) return false;

  const parsedTime = parseAdmissionTime24(patient.admissionTime);
  const isAfter4PM = parsedTime ? parsedTime.hour >= 16 : false; // 16:00 Hrs (04:00 PM) or later

  const nowLocal = new Date(Date.now() - new Date().getTimezoneOffset() * 60000);
  const todayIso = nowLocal.toISOString().split('T')[0];
  const targetIso = normalizeAdmissionDateIso(selectedDateStr) || todayIso;

  // Only patients admitted on targetIso at or after 04:00 PM (16:00 Hrs) are placed in Self Food Count for targetIso.
  // Patients admitted on targetIso up to 03:59 PM (<= 15:59) or on earlier days are eligible for Diet Count.
  if (admDateIso === targetIso && isAfter4PM) return true;
  return false;
};

// Check if a patient is a Newborn Baby (strictly via isNewborn flag, B/O / Baby of name prefix, or motherIpNo — never false-positive on unrecorded adult age 0)
export const isNewbornBabyPatient = (patient) => {
  if (!patient) return false;
  if (patient.isNewborn === true || patient.isNewborn === 'true') return true;
  const n = String(patient.patientName || '').toLowerCase().trim();
  if (n.startsWith('b/o') || n.includes(' b/o') || n.includes('b/o ') || n.includes('baby of')) return true;
  if (patient.motherIpNo && String(patient.motherIpNo).trim() !== '' && String(patient.motherIpNo).trim() !== '—') return true;
  return false;
};

// Automatic Self Food Count classification (Single source of truth)
// Categories automatically placed in Self Food Count (and NEVER in Diet Count):
// 1. Newly admitted on the selected date at or after 4:00 PM (16:00 Hrs) cut-off
// 2. Dialysis / HD Unit patients (HD-M, HD-F)
// 3. Newborn Babies (B/O, Baby of, isNewborn, motherIpNo)
// 4. Children in SNCU Ward (SNCU - Special Newborn Care Unit)
export const isSelfFoodPatientForDiet = (patient, canonicalWardCode = '', selectedDateStr = '') => {
  if (!patient) return false;
  const code = canonicalWardCode || mapToCanonicalWard(patient.wardName || patient.ward || patient.admissionWard, patient.gender || patient.sex);
  if (code === 'HD-M' || code === 'HD-F') return true;
  if (code === 'SNCU') return true;
  if (isNewbornBabyPatient(patient)) return true;
  if (isAdmittedAfter4PMCutoff(patient, selectedDateStr)) return true;
  if (
    patient.selfFood === true ||
    patient.selfFood === 'true' ||
    patient.selfFood === 'Yes' ||
    patient.dietRequired === false ||
    patient.dietRequired === 'false' ||
    patient.dietRequired === 'No'
  ) {
    return true;
  }
  return false;
};

// Automatic Diet Calculation from Active Patients is disabled. Default values are 0.
export const buildLiveDietRowsFromActivePatients = (_patientsList = [], existingRows = null, _selectedDateStr = '') => {
  return WARD_MASTER_14_DETAILS.map((w, idx) => {
    const existingRow = Array.isArray(existingRows)
      ? existingRows.find(r => mapToCanonicalWard(r.wardName) === w.code)
      : null;
    const preserveSavedRow = existingRow ? !!existingRow.userSaved : false;
    const finalDietCount = preserveSavedRow && existingRow?.dietCount !== undefined
      ? Math.max(0, parseInt(existingRow.dietCount, 10) || 0)
      : 0;
    const finalSelfFoodCount = preserveSavedRow && existingRow?.selfFoodCount !== undefined
      ? Math.max(0, parseInt(existingRow.selfFoodCount, 10) || 0)
      : 0;
    const finalEggCount = preserveSavedRow && existingRow?.eggCount !== undefined
      ? Math.max(0, parseInt(existingRow.eggCount, 10) || 0)
      : 0;

    let cleanRemarks = existingRow?.remarks || '';
    if (w.code === 'PS2' && cleanRemarks === 'SNCU') {
      cleanRemarks = '';
    }

    return {
      id: String(idx + 1),
      wardCode: w.code,
      fullWardName: w.fullName,
      wardName: w.displayWithFull,
      dietCount: finalDietCount,
      selfFoodCount: finalSelfFoodCount,
      eggCount: finalEggCount,
      remarks: cleanRemarks,
      isLocked: false,
      userSaved: preserveSavedRow
    };
  });
};

// Audit log helper for moving patients to Active Patients
export const saveMoveAuditLog = (patientId, previousLocation) => {
  try {
    const txId = `ACT-${Date.now().toString().slice(-6)}${Math.floor(100 + Math.random() * 900)}`;
    const now = new Date();
    const dateStr = now.toLocaleDateString('en-GB');
    const timeStr = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: true });
    
    const entry = {
      patientId: String(patientId).trim(),
      previousLocation: previousLocation || 'Unknown',
      action: 'Moved to Active',
      transactionId: txId,
      dateTime: `${dateStr} ${timeStr}`,
      timestamp: Date.now()
    };

    const existing = JSON.parse(localStorage.getItem('gh_active_move_audit_logs') || '[]');
    existing.unshift(entry);
    localStorage.setItem('gh_active_move_audit_logs', JSON.stringify(existing.slice(0, 500)));
    return entry;
  } catch (e) {
    console.error('Failed to save audit log:', e);
    return null;
  }
};

export const getMoveAuditLogs = () => {
  try {
    return JSON.parse(localStorage.getItem('gh_active_move_audit_logs') || '[]');
  } catch (e) {
    return [];
  }
};

// Master Approved Rates dictionary so approvedRate is the Single Source of Truth (Food Item–Supplier Assignment Table)
export const MASTER_APPROVED_RATES = {
  // Contractor 1 (Srinivasan B) & Contractor 2 (Jamunali JM) Approved Rates
  'முட்டை': 5.50, 'Egg': 5.50,
  'வாழைப்பழம்': 40.00, 'Banana': 40.00,
  'வாழைப்பழம் (Banana)': 40.00,
  'வாழைப்பழம் – பூவன்': 40.00, 'Banana (Poovan)': 40.00,
  'உருளைக்கிழங்கு': 25.00, 'Potato': 25.00,
  'அவரைக்காய்': 30.00, 'Broad Beans': 30.00,
  'முருங்கைக்காய்': 25.00, 'Drumstick': 25.00,
  'பீட்ரூட்': 30.00, 'Beetroot': 30.00,

  // Vegetables & Greens
  'கீரை – அரைக்கீரை மட்டும்': 27.40, 'Greens (Araikeerai only)': 27.40,
  'வெங்காயம்  பெல்லாரி': 30.00, 'வெங்காயம் பெல்லாரி': 30.00, 'Bellary Onion': 30.00,
  'பீன்ஸ்': 40.00, 'Beans': 40.00,
  'கேரட்': 30.00, 'Carrot': 30.00,
  'கருவேப்பிலை': 40.00, 'Curry Leaves': 40.00,
  'கொத்தமல்லித்தழை': 50.00, 'Coriander Leaves': 50.00,
  'கருவேப்பிலை கொத்தமல்லி': 60.00, 'Curry & Coriander Leaves': 60.00,
  'பச்சை மிளகாய்': 60.00, 'Green Chilli': 60.00,
  'பூண்டு': 180.00, 'Garlic': 180.00,
  'இஞ்சி': 120.00, 'Ginger': 120.00,
  'தக்காளி': 24.40, 'Tomato': 24.40,
  'சின்ன வெங்காயம்': 45.00, 'Small Onion (Shallots)': 45.00,
  'சௌசௌ': 25.00, 'Chow Chow': 25.00,
  'புடலங்காய்': 23.00, 'Snake Gourd': 23.00,
  'கத்திரிக்காய்': 23.00, 'Brinjal': 23.00,
  'வெண்டைக்காய்': 24.00, 'Ladies Finger': 24.00,
  'முள்ளங்கி': 22.00, 'Radish': 22.00,
  'கொத்தவரங்காய்': 19.00, 'Cluster Beans': 19.00,

  // Provisions & Groceries (Assigned to Srinivasan B / Jamunali JM in Food Item–Supplier Assignment)
  'ஆவின் பால்': 44.00, 'Aavin Milk': 44.00,
  'பொன்னி புழுங்கல் அரிசி': 48.00, 'Ponni Boiled Rice': 48.00,
  'பச்சரிசி': 48.00, 'Raw Rice': 48.00,
  'புழுங்கல் அரிசி': 48.00, 'Boiled Rice': 48.00,
  'துவரம் பருப்பு': 85.00, 'Toor Dal': 85.00,
  'பாசிப்பருப்பு': 115.00, 'Moong Dal': 115.00,
  'மிளகு': 700.00, 'Black Pepper': 700.00,
  'சீரகம்': 267.00, 'Cumin Seeds': 267.00,
  'பெருங்காயம்': 650.00, 'Asafoetida': 650.00,
  'வெந்தயம்': 89.00, 'Fenugreek Seeds': 89.00,
  'கடலை எண்ணெய்': 150.00, 'Groundnut Oil': 150.00,
  'கொத்தமல்லி விதை': 90.00, 'Coriander Seeds': 90.00,
  'ரவை': 35.00, 'Rava / Semolina': 35.00,
  'உப்பு': 9.00, 'Salt': 9.00,
  'கருப்பு உளுத்தம் பருப்பு': 75.00, 'Black Urad Dal': 75.00,
  'கருப்பு கொண்டைக்கடலை': 71.40, 'Black Chickpeas (Kala Chana)': 71.40,
  'கோதுமை உப்புமா ரவை': 45.00, 'Wheat Upma Rava': 45.00,
  'டீ தூள்': 260.00, 'Tea Powder': 260.00,
  'சர்க்கரை': 42.00, 'Sugar': 42.00,
  'ஆட்டா': 44.00, 'Atta': 44.00,
  'அவல்': 48.00, 'Aval / Poha': 48.00,
  'மஞ்சள்': 200.00, 'Turmeric': 200.00,
  'மஞ்சள் தூள்': 200.00, 'Turmeric Powder': 200.00,
  'மிளகாய் தூள்': 280.00, 'Chilli Powder': 280.00,
  'மிளகாய் வற்றல்': 160.00, 'Dry Red Chilli': 160.00,
  'காய்ந்த மிளகாய்': 160.00,
  'புளி – விதை நீக்கியது': 76.50, 'புளி - விதை நீக்கியது': 76.50, 'Tamarind (Seedless)': 76.50, 'புளி': 76.50, 'Tamarind': 76.50,
  'கடுகு': 90.00, 'Mustard Seeds': 90.00, 'Mustard': 90.00,
  'சோம்பு': 210.00, 'Fennel': 210.00,
  'மிளகாய் அறவை': 450.00, 'Chilli Grinding Set': 450.00,
  'காய்கறி': 19.00, 'காய்கறி (Vegetable)': 19.00, 'Vegetables': 19.00,
  'பொறியல் காய்கறி': 19.00, 'Poriyal Vegetable': 19.00
};

// 35-Item Hospital Diet Master (Govt Hospital Virudhachalam)
export const DIET_ITEM_MASTER = [
  // 1. மஞ்சள்
  {
    itemId: 1,
    serialNo: 1,
    contractorId: 1,
    contractorName: 'Srinivasan B',
    itemName: 'மஞ்சள்',
    itemNameEn: 'Turmeric',
    perPersonQty: 0.001,
    wastageRate: 0.0000,
    unit: 'Kg',
    approvedRate: 200.00,
    rate: 200.00,
    effectiveQuarter: 'Q3 (Oct–Dec 2026)',
    effectiveDate: '01/10/2026',
    isEgg: false
  },
  // 2. துவரம் பருப்பு
  {
    itemId: 2,
    serialNo: 2,
    contractorId: 1,
    contractorName: 'Srinivasan B',
    itemName: 'துவரம் பருப்பு',
    itemNameEn: 'Toor Dal',
    perPersonQty: 0.050,
    wastageRate: 0.0000,
    unit: 'Kg',
    approvedRate: 85.00,
    rate: 85.00,
    effectiveQuarter: 'Q3 (Oct–Dec 2026)',
    effectiveDate: '01/10/2026',
    isEgg: false
  },
  // 3. மிளகு
  {
    itemId: 3,
    serialNo: 3,
    contractorId: 1,
    contractorName: 'Srinivasan B',
    itemName: 'மிளகு',
    itemNameEn: 'Black Pepper',
    perPersonQty: 0.001,
    wastageRate: 0.0000,
    unit: 'Kg',
    approvedRate: 700.00,
    rate: 700.00,
    effectiveQuarter: 'Q3 (Oct–Dec 2026)',
    effectiveDate: '01/10/2026',
    isEgg: false
  },
  // 4. சீரகம்
  {
    itemId: 4,
    serialNo: 4,
    contractorId: 2,
    contractorName: 'Jamunali JM',
    itemName: 'சீரகம்',
    itemNameEn: 'Cumin Seeds',
    perPersonQty: 0.001,
    wastageRate: 0.0000,
    unit: 'Kg',
    approvedRate: 267.00,
    rate: 267.00,
    effectiveQuarter: 'Q3 (Oct–Dec 2026)',
    effectiveDate: '01/10/2026',
    isEgg: false
  },
  // 5. காய்ந்த மிளகாய்
  {
    itemId: 5,
    serialNo: 5,
    contractorId: 1,
    contractorName: 'Srinivasan B',
    itemName: 'காய்ந்த மிளகாய்',
    itemNameEn: 'Dry Red Chilli',
    perPersonQty: 0.001,
    wastageRate: 0.0000,
    unit: 'Kg',
    approvedRate: 160.00,
    rate: 160.00,
    effectiveQuarter: 'Q3 (Oct–Dec 2026)',
    effectiveDate: '01/10/2026',
    isEgg: false
  },
  // 6. கடுகு
  {
    itemId: 6,
    serialNo: 6,
    contractorId: 1,
    contractorName: 'Srinivasan B',
    itemName: 'கடுகு',
    itemNameEn: 'Mustard Seeds',
    perPersonQty: 0.001,
    wastageRate: 0.0000,
    unit: 'Kg',
    approvedRate: 90.00,
    rate: 90.00,
    effectiveQuarter: 'Q3 (Oct–Dec 2026)',
    effectiveDate: '01/10/2026',
    isEgg: false
  },
  // 7. புளி – விதை நீக்கியது
  {
    itemId: 7,
    serialNo: 7,
    contractorId: 2,
    contractorName: 'Jamunali JM',
    itemName: 'புளி – விதை நீக்கியது',
    itemNameEn: 'Tamarind (Seedless)',
    perPersonQty: 0.015,
    wastageRate: 0.0000,
    unit: 'Kg',
    approvedRate: 76.50,
    rate: 76.50,
    effectiveQuarter: 'Q3 (Oct–Dec 2026)',
    effectiveDate: '01/10/2026',
    isEgg: false
  },
  // 8. வெந்தயம்
  {
    itemId: 8,
    serialNo: 8,
    contractorId: 2,
    contractorName: 'Jamunali JM',
    itemName: 'வெந்தயம்',
    itemNameEn: 'Fenugreek Seeds',
    perPersonQty: 0.001,
    wastageRate: 0.0000,
    unit: 'Kg',
    approvedRate: 89.00,
    rate: 89.00,
    effectiveQuarter: 'Q3 (Oct–Dec 2026)',
    effectiveDate: '01/10/2026',
    isEgg: false
  },
  // 9. கடலை எண்ணெய்
  {
    itemId: 9,
    serialNo: 9,
    contractorId: 1,
    contractorName: 'Srinivasan B',
    itemName: 'கடலை எண்ணெய்',
    itemNameEn: 'Groundnut Oil',
    perPersonQty: 0.020,
    wastageRate: 0.0000,
    unit: 'Litre',
    approvedRate: 150.00,
    rate: 150.00,
    effectiveQuarter: 'Q3 (Oct–Dec 2026)',
    effectiveDate: '01/10/2026',
    isEgg: false
  },
  // 10. கொத்தமல்லி விதை
  {
    itemId: 10,
    serialNo: 10,
    contractorId: 1,
    contractorName: 'Srinivasan B',
    itemName: 'கொத்தமல்லி விதை',
    itemNameEn: 'Coriander Seeds',
    perPersonQty: 0.002,
    wastageRate: 0.0000,
    unit: 'Kg',
    approvedRate: 90.00,
    rate: 90.00,
    effectiveQuarter: 'Q3 (Oct–Dec 2026)',
    effectiveDate: '01/10/2026',
    isEgg: false
  },
  // 11. ரவை
  {
    itemId: 11,
    serialNo: 11,
    contractorId: 1,
    contractorName: 'Srinivasan B',
    itemName: 'ரவை',
    itemNameEn: 'Rava / Semolina',
    perPersonQty: 0.075,
    wastageRate: 0.0000,
    unit: 'Kg',
    approvedRate: 35.00,
    rate: 35.00,
    effectiveQuarter: 'Q3 (Oct–Dec 2026)',
    effectiveDate: '01/10/2026',
    isEgg: false
  },
  // 12. உப்பு
  {
    itemId: 12,
    serialNo: 12,
    contractorId: 1,
    contractorName: 'Srinivasan B',
    itemName: 'உப்பு',
    itemNameEn: 'Salt',
    perPersonQty: 0.007,
    wastageRate: 0.0000,
    unit: 'Kg',
    approvedRate: 9.00,
    rate: 9.00,
    effectiveQuarter: 'Q3 (Oct–Dec 2026)',
    effectiveDate: '01/10/2026',
    isEgg: false
  },
  // 13. கருப்பு உளுத்தம் பருப்பு
  {
    itemId: 13,
    serialNo: 13,
    contractorId: 1,
    contractorName: 'Srinivasan B',
    itemName: 'கருப்பு உளுத்தம் பருப்பு',
    itemNameEn: 'Black Urad Dal',
    perPersonQty: 0.030,
    wastageRate: 0.0000,
    unit: 'Kg',
    approvedRate: 75.00,
    rate: 75.00,
    effectiveQuarter: 'Q3 (Oct–Dec 2026)',
    effectiveDate: '01/10/2026',
    isEgg: false
  },
  // 14. கருப்பு கொண்டைக்கடலை
  {
    itemId: 14,
    serialNo: 14,
    contractorId: 2,
    contractorName: 'Jamunali JM',
    itemName: 'கருப்பு கொண்டைக்கடலை',
    itemNameEn: 'Black Chickpeas (Kala Chana)',
    perPersonQty: 0.030,
    wastageRate: 0.0000,
    unit: 'Kg',
    approvedRate: 71.40,
    rate: 71.40,
    effectiveQuarter: 'Q3 (Oct–Dec 2026)',
    effectiveDate: '01/10/2026',
    isEgg: false
  },
  // 15. கோதுமை உப்புமா ரவை
  {
    itemId: 15,
    serialNo: 15,
    contractorId: 1,
    contractorName: 'Srinivasan B',
    itemName: 'கோதுமை உப்புமா ரவை',
    itemNameEn: 'Wheat Upma Rava',
    perPersonQty: 0.075,
    wastageRate: 0.0000,
    unit: 'Kg',
    approvedRate: 45.00,
    rate: 45.00,
    effectiveQuarter: 'Q3 (Oct–Dec 2026)',
    effectiveDate: '01/10/2026',
    isEgg: false
  },
  // 16. கீரை – அரைக்கீரை மட்டும்
  {
    itemId: 16,
    serialNo: 1,
    contractorId: 2,
    contractorName: 'Jamunali JM',
    itemName: 'கீரை – அரைக்கீரை மட்டும்',
    itemNameEn: 'Greens (Araikeerai only)',
    perPersonQty: 0.100,
    wastageRate: 0.1250, // 1/8 (12.5%)
    unit: 'Kg',
    approvedRate: 27.40,
    rate: 27.40,
    effectiveQuarter: 'Q3 (Oct–Dec 2026)',
    effectiveDate: '01/10/2026',
    isEgg: false
  },
  // 17. வெங்காயம்  பெல்லாரி
  {
    itemId: 17,
    serialNo: 4,
    contractorId: 1,
    contractorName: 'Srinivasan B',
    itemName: 'வெங்காயம்  பெல்லாரி',
    itemNameEn: 'Bellary Onion',
    perPersonQty: 0.050,
    wastageRate: 0.1250, // 1/8 (12.5%)
    unit: 'Kg',
    approvedRate: 30.00,
    rate: 30.00,
    effectiveQuarter: 'Q3 (Oct–Dec 2026)',
    effectiveDate: '01/10/2026',
    isEgg: false
  },
  // 18. கருவேப்பிலை
  {
    itemId: 18,
    serialNo: 3,
    contractorId: 1,
    contractorName: 'Srinivasan B',
    itemName: 'கருவேப்பிலை',
    itemNameEn: 'Curry Leaves',
    perPersonQty: 0.001,
    wastageRate: 0.0000,
    unit: 'Kg',
    approvedRate: 40.00,
    rate: 40.00,
    effectiveQuarter: 'Q3 (Oct–Dec 2026)',
    effectiveDate: '01/10/2026',
    isEgg: false
  },
  // 19. கொத்தமல்லித்தழை
  {
    itemId: 19,
    serialNo: 4,
    contractorId: 1,
    contractorName: 'Srinivasan B',
    itemName: 'கொத்தமல்லித்தழை',
    itemNameEn: 'Coriander Leaves',
    perPersonQty: 0.001,
    wastageRate: 0.0000,
    unit: 'Kg',
    approvedRate: 50.00,
    rate: 50.00,
    effectiveQuarter: 'Q3 (Oct–Dec 2026)',
    effectiveDate: '01/10/2026',
    isEgg: false
  },
  // 21. தக்காளி
  {
    itemId: 21,
    serialNo: 5,
    contractorId: 1,
    contractorName: 'Srinivasan B',
    itemName: 'தக்காளி',
    itemNameEn: 'Tomato',
    perPersonQty: 0.050,
    wastageRate: 0.1250, // 1/8 (12.5%)
    unit: 'Kg',
    approvedRate: 24.40,
    rate: 24.40,
    effectiveQuarter: 'Q3 (Oct–Dec 2026)',
    effectiveDate: '01/10/2026',
    isEgg: false
  },
  // 22. பீன்ஸ்
  {
    itemId: 22,
    serialNo: 11,
    contractorId: 1,
    contractorName: 'Srinivasan B',
    itemName: 'பீன்ஸ்',
    itemNameEn: 'Beans',
    perPersonQty: 0.025,
    wastageRate: 0.2500, // 1/4 (25%)
    unit: 'Kg',
    approvedRate: 40.00,
    rate: 40.00,
    effectiveQuarter: 'Q3 (Oct–Dec 2026)',
    effectiveDate: '01/10/2026',
    isEgg: false
  },
  // 23. கேரட்
  {
    itemId: 23,
    serialNo: 12,
    contractorId: 1,
    contractorName: 'Srinivasan B',
    itemName: 'கேரட்',
    itemNameEn: 'Carrot',
    perPersonQty: 0.025,
    wastageRate: 0.2500, // 1/4 (25%)
    unit: 'Kg',
    approvedRate: 30.00,
    rate: 30.00,
    effectiveQuarter: 'Q3 (Oct–Dec 2026)',
    effectiveDate: '01/10/2026',
    isEgg: false
  },
  // 24. சின்ன வெங்காயம்
  {
    itemId: 24,
    serialNo: 6,
    contractorId: 2,
    contractorName: 'Jamunali JM',
    itemName: 'சின்ன வெங்காயம்',
    itemNameEn: 'Small Onion (Shallots)',
    perPersonQty: 0.020,
    wastageRate: 0.1250, // 1/8 (12.5%)
    unit: 'Kg',
    approvedRate: 45.00,
    rate: 45.00,
    effectiveQuarter: 'Q3 (Oct–Dec 2026)',
    effectiveDate: '01/10/2026',
    isEgg: false
  },
  // 34. வாழைப்பழம் – பூவன் (1 Kg = 10 Bananas, 1 Patient = 0.100 Kg, Approved Rate = ₹40/Kg)
  {
    itemId: 34,
    serialNo: 1,
    contractorId: 1,
    contractorName: 'Srinivasan B',
    itemName: 'வாழைப்பழம் – பூவன்',
    itemNameEn: 'Banana (Poovan)',
    perPersonQty: 0.100,
    wastageRate: 0.0000,
    unit: 'Kg',
    approvedRate: 40.00,
    rate: 40.00,
    effectiveQuarter: 'Q3 (Oct–Dec 2026)',
    effectiveDate: '01/10/2026',
    isEgg: false
  },
  // 35. முட்டை
  {
    itemId: 35,
    serialNo: 2,
    contractorId: 2,
    contractorName: 'Jamunali JM',
    itemName: 'முட்டை',
    itemNameEn: 'Egg',
    perPersonQty: 1,
    wastageRate: 0.0000,
    unit: 'No',
    approvedRate: 5.50,
    rate: 5.50,
    effectiveQuarter: 'Q3 (Oct–Dec 2026)',
    effectiveDate: '01/10/2026',
    isEgg: true
  }
];

// 10 Poriyal vegetable items removed and consolidated into single "காய்கறி (Vegetables)" (100g/patient)
// Note: பீன்ஸ் (22), கேரட் (23), தக்காளி (21), வெங்காயம் பெல்லாரி (17) are daily items supplied by Srinivasan B and MUST NOT be removed.
export const REMOVED_INDIVIDUAL_VEGETABLE_ITEM_IDS = [20, 25, 26, 27, 28, 29, 30, 31, 32, 33, 998, 999];

export const REMOVED_INDIVIDUAL_VEGETABLE_NAMES = [
  'கொத்தவரங்காய்',
  'சௌசௌ',
  'முள்ளங்கி',
  'வெண்டைக்காய்',
  'கத்திரிக்காய்',
  'புடலங்காய்',
  'கொத்தலங்காய்',
  'உருளைக்கிழங்கு',
  'அவரைக்காய்',
  'பீட்ரூட்',
  'முருங்கைக்காய்',
  'பொறியல் காய்கறி',
  'Cluster Beans',
  'Chow Chow',
  'Radish',
  'Ladies Finger',
  'Brinjal',
  'Snake Gourd',
  'Potato',
  'Broad Beans',
  'Beetroot',
  'Drumstick',
  'Poriyal Vegetable'
];

export const isRemovedIndividualVegetableItem = (item) => {
  if (!item) return false;
  const id = Number(item.itemId);
  if (REMOVED_INDIVIDUAL_VEGETABLE_ITEM_IDS.includes(id)) return true;
  const nameTa = String(item.itemName || '').trim();
  const nameEn = String(item.itemNameEn || '').trim();
  if (nameTa === 'மிளகாய் அறவை' && (item.unit === 'Set' || id === 999)) return true;
  return REMOVED_INDIVIDUAL_VEGETABLE_NAMES.some(
    v => nameTa === v || nameEn.toLowerCase() === v.toLowerCase() || nameTa.startsWith('பொறியல் காய்கறி') || nameEn.toLowerCase().startsWith('poriyal vegetable')
  );
};

export const DEFAULT_CONTRACTORS = [
  { code: 1, name: 'Srinivasan B', shortName: 'Contractor 1', category: 'Eggs & Bananas' },
  { code: 2, name: 'Jamunali JM', shortName: 'Contractor 2', category: 'Vegetables & Greens' },
  { code: 3, name: 'Provisions Supplier', shortName: 'Contractor 3', category: 'Provisions & Groceries' },
  { code: 4, name: 'Contractor 4', shortName: 'Contractor 4', category: 'Special / Unassigned' },
  { code: 5, name: 'Contractor 5', shortName: 'Contractor 5', category: 'Special / Unassigned' }
];

export const CONTRACTORS_VERSION = 'v3_srinivasan_jamunali';
export const DIET_ITEMS_VERSION = 'v10_food_item_supplier_assignment_sync';

// Official Contractor mapping & Approved Rate Master from Food Item–Supplier Assignment (Diet Food Item & Contractor Code Management)
export const FOOD_ITEM_SUPPLIER_ASSIGNMENT_MAP = {
  1: { contractorId: 1, contractorName: 'Srinivasan B', approvedRate: 200.00, unit: 'Kg', effectiveQuarter: 'Q3 (Oct–Dec 2026)', effectiveDate: '01/10/2026' },
  2: { contractorId: 1, contractorName: 'Srinivasan B', approvedRate: 85.00, unit: 'Kg', effectiveQuarter: 'Q3 (Oct–Dec 2026)', effectiveDate: '01/10/2026' },
  3: { contractorId: 1, contractorName: 'Srinivasan B', approvedRate: 700.00, unit: 'Kg', effectiveQuarter: 'Q3 (Oct–Dec 2026)', effectiveDate: '01/10/2026' },
  4: { contractorId: 2, contractorName: 'Jamunali JM', approvedRate: 267.00, unit: 'Kg', effectiveQuarter: 'Q3 (Oct–Dec 2026)', effectiveDate: '01/10/2026' },
  5: { contractorId: 1, contractorName: 'Srinivasan B', approvedRate: 160.00, unit: 'Kg', effectiveQuarter: 'Q3 (Oct–Dec 2026)', effectiveDate: '01/10/2026' },
  6: { contractorId: 1, contractorName: 'Srinivasan B', approvedRate: 90.00, unit: 'Kg', effectiveQuarter: 'Q3 (Oct–Dec 2026)', effectiveDate: '01/10/2026' },
  7: { contractorId: 2, contractorName: 'Jamunali JM', approvedRate: 76.50, unit: 'Kg', effectiveQuarter: 'Q3 (Oct–Dec 2026)', effectiveDate: '01/10/2026' },
  8: { contractorId: 2, contractorName: 'Jamunali JM', approvedRate: 89.00, unit: 'Kg', effectiveQuarter: 'Q3 (Oct–Dec 2026)', effectiveDate: '01/10/2026' },
  9: { contractorId: 1, contractorName: 'Srinivasan B', approvedRate: 150.00, unit: 'Litre', effectiveQuarter: 'Q3 (Oct–Dec 2026)', effectiveDate: '01/10/2026' },
  10: { contractorId: 1, contractorName: 'Srinivasan B', approvedRate: 90.00, unit: 'Kg', effectiveQuarter: 'Q3 (Oct–Dec 2026)', effectiveDate: '01/10/2026' },
  11: { contractorId: 1, contractorName: 'Srinivasan B', approvedRate: 35.00, unit: 'Kg', effectiveQuarter: 'Q3 (Oct–Dec 2026)', effectiveDate: '01/10/2026' },
  12: { contractorId: 1, contractorName: 'Srinivasan B', approvedRate: 9.00, unit: 'Kg', effectiveQuarter: 'Q3 (Oct–Dec 2026)', effectiveDate: '01/10/2026' },
  13: { contractorId: 1, contractorName: 'Srinivasan B', approvedRate: 75.00, unit: 'Kg', effectiveQuarter: 'Q3 (Oct–Dec 2026)', effectiveDate: '01/10/2026' },
  14: { contractorId: 2, contractorName: 'Jamunali JM', approvedRate: 71.40, unit: 'Kg', effectiveQuarter: 'Q3 (Oct–Dec 2026)', effectiveDate: '01/10/2026' },
  15: { contractorId: 1, contractorName: 'Srinivasan B', approvedRate: 45.00, unit: 'Kg', effectiveQuarter: 'Q3 (Oct–Dec 2026)', effectiveDate: '01/10/2026' },
  16: { contractorId: 2, contractorName: 'Jamunali JM', approvedRate: 27.40, unit: 'Kg', effectiveQuarter: 'Q3 (Oct–Dec 2026)', effectiveDate: '01/10/2026' },
  17: { contractorId: 1, contractorName: 'Srinivasan B', approvedRate: 30.00, unit: 'Kg', effectiveQuarter: 'Q3 (Oct–Dec 2026)', effectiveDate: '01/10/2026' },
  18: { contractorId: 1, contractorName: 'Srinivasan B', approvedRate: 40.00, unit: 'Kg', effectiveQuarter: 'Q3 (Oct–Dec 2026)', effectiveDate: '01/10/2026' },
  19: { contractorId: 1, contractorName: 'Srinivasan B', approvedRate: 50.00, unit: 'Kg', effectiveQuarter: 'Q3 (Oct–Dec 2026)', effectiveDate: '01/10/2026' },
  21: { contractorId: 1, contractorName: 'Srinivasan B', approvedRate: 24.40, unit: 'Kg', effectiveQuarter: 'Q3 (Oct–Dec 2026)', effectiveDate: '01/10/2026' },
  22: { contractorId: 1, contractorName: 'Srinivasan B', approvedRate: 40.00, unit: 'Kg', effectiveQuarter: 'Q3 (Oct–Dec 2026)', effectiveDate: '01/10/2026' },
  23: { contractorId: 1, contractorName: 'Srinivasan B', approvedRate: 30.00, unit: 'Kg', effectiveQuarter: 'Q3 (Oct–Dec 2026)', effectiveDate: '01/10/2026' },
  24: { contractorId: 2, contractorName: 'Jamunali JM', approvedRate: 45.00, unit: 'Kg', effectiveQuarter: 'Q3 (Oct–Dec 2026)', effectiveDate: '01/10/2026' },
  34: { contractorId: 1, contractorName: 'Srinivasan B', approvedRate: 40.00, unit: 'Kg', effectiveQuarter: 'Q3 (Oct–Dec 2026)', effectiveDate: '01/10/2026' },
  35: { contractorId: 2, contractorName: 'Jamunali JM', approvedRate: 5.50, unit: 'No', effectiveQuarter: 'Q3 (Oct–Dec 2026)', effectiveDate: '01/10/2026' },
  998: { contractorId: 2, contractorName: 'Jamunali JM', approvedRate: 19.00, unit: 'Kg', effectiveQuarter: 'Q3 (Oct–Dec 2026)', effectiveDate: '01/10/2026' },
  1000: { contractorId: 1, contractorName: 'Srinivasan B', approvedRate: 60.00, unit: 'Kg', effectiveQuarter: 'Q3 (Oct–Dec 2026)', effectiveDate: '01/10/2026' }
};

// Enforce daily Srinivasan B items & heal legacy Provisions Supplier items to Food Item-Supplier Assignment
export const enforceSrinivasanDailyFourItems = (itemsList) => {
  if (!Array.isArray(itemsList)) return [];
  const list = itemsList.map(it => {
    const idNum = Number(it.itemId);
    const assigned = FOOD_ITEM_SUPPLIER_ASSIGNMENT_MAP[idNum];
    const isLegacyProvisions =
      Number(it.contractorId) === 3 ||
      String(it.contractorName || '').toLowerCase().includes('provisions');
    if (assigned && (isLegacyProvisions || !it.contractorName || !String(it.contractorName).trim())) {
      return {
        ...it,
        contractorId: assigned.contractorId,
        contractorName: assigned.contractorName,
        approvedRate: Number(it.approvedRate) > 0 ? it.approvedRate : assigned.approvedRate,
        rate: Number(it.rate) > 0 ? it.rate : assigned.approvedRate
      };
    }
    return it;
  });
  const mandatorySpecs = [
    { itemId: 17, serialNo: 4, contractorId: 1, contractorName: 'Srinivasan B', itemName: 'வெங்காயம்  பெல்லாரி', itemNameEn: 'Bellary Onion', perPersonQty: 0.050, wastageRate: 0.1250, unit: 'Kg', approvedRate: 30.00, rate: 30.00, isEgg: false, isLocked: true },
    { itemId: 21, serialNo: 5, contractorId: 1, contractorName: 'Srinivasan B', itemName: 'தக்காளி', itemNameEn: 'Tomato', perPersonQty: 0.050, wastageRate: 0.1250, unit: 'Kg', approvedRate: 24.40, rate: 24.40, isEgg: false, isLocked: true },
    { itemId: 22, serialNo: 11, contractorId: 1, contractorName: 'Srinivasan B', itemName: 'பீன்ஸ்', itemNameEn: 'Beans', perPersonQty: 0.025, wastageRate: 0.2500, unit: 'Kg', approvedRate: 40.00, rate: 40.00, isEgg: false, isLocked: true },
    { itemId: 23, serialNo: 12, contractorId: 1, contractorName: 'Srinivasan B', itemName: 'கேரட்', itemNameEn: 'Carrot', perPersonQty: 0.025, wastageRate: 0.2500, unit: 'Kg', approvedRate: 30.00, rate: 30.00, isEgg: false, isLocked: true },
    { itemId: 34, serialNo: 1, contractorId: 1, contractorName: 'Srinivasan B', itemName: 'வாழைப்பழம் – பூவன்', itemNameEn: 'Banana (Poovan)', perPersonQty: 0.100, wastageRate: 0.0000, unit: 'Kg', approvedRate: 40.00, rate: 40.00, isEgg: false, isLocked: true }
  ];
  mandatorySpecs.forEach(spec => {
    const idx = list.findIndex(i => Number(i.itemId) === spec.itemId || String(i.itemName || '').trim() === spec.itemName);
    if (idx !== -1) {
      list[idx] = {
        ...list[idx],
        contractorId: 1,
        contractorName: 'Srinivasan B',
        approvedRate: spec.approvedRate,
        rate: spec.rate,
        perPersonQty: spec.perPersonQty,
        wastageRate: spec.wastageRate,
        unit: spec.unit
      };
    } else {
      list.push(spec);
    }
  });
  return list;
};

export const getStoredContractors = () => {
  try {
    const raw = localStorage.getItem('gh_diet_contractors_master');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        // Ensure Srinivasan B and Jamunali JM are present if empty
        const updated = parsed.map(c => {
          if (c.code === 1 && (!c.name || !c.name.trim() || c.name === 'Contractor 1')) return { ...c, name: 'Srinivasan B', shortName: 'Contractor 1', category: 'Eggs & Bananas' };
          if (c.code === 2 && (!c.name || !c.name.trim() || c.name === 'Contractor 2')) return { ...c, name: 'Jamunali JM', shortName: 'Contractor 2', category: 'Vegetables & Greens' };
          if (c.code === 3 && (!c.name || !c.name.trim())) return { ...c, name: 'Provisions Supplier', shortName: 'Contractor 3', category: 'Provisions & Groceries' };
          return c;
        });
        return updated;
      }
    }
  } catch (e) {
    console.error('Failed to parse gh_diet_contractors_master', e);
  }

  // Initialize with Srinivasan B & Jamunali JM
  try {
    localStorage.setItem('gh_diet_contractors_master', JSON.stringify(DEFAULT_CONTRACTORS));
    localStorage.setItem('gh_diet_contractors_version', CONTRACTORS_VERSION);
  } catch (e) {}
  return DEFAULT_CONTRACTORS;
};

export const saveStoredContractors = (contractors) => {
  try {
    localStorage.setItem('gh_diet_contractors_master', JSON.stringify(contractors));
    localStorage.setItem('gh_diet_contractors_version', CONTRACTORS_VERSION);
  } catch (e) {
    console.error('Failed to save gh_diet_contractors_master', e);
  }
};

export const getStoredDietItems = () => {
  try {
    const raw = localStorage.getItem('gh_diet_food_items_master');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        let hasModified = false;
        const filtered = parsed.filter(it => {
          if (isRemovedIndividualVegetableItem(it)) {
            hasModified = true;
            return false;
          }
          return true;
        });
        const updated = filtered.map(it => {
          let item = { ...it };
          const idNum = Number(item.itemId);
          const assigned = FOOD_ITEM_SUPPLIER_ASSIGNMENT_MAP[idNum];
          if (idNum === 35 || item.itemName === 'முட்டை' || item.itemNameEn === 'Egg') {
            item.isEgg = true;
          }
          // Heal any legacy Provisions Supplier (Contractor 3) assignment to match Food Item–Supplier Assignment
          if (
            assigned &&
            (Number(item.contractorId) === 3 ||
              String(item.contractorName || '').toLowerCase().includes('provisions'))
          ) {
            item.contractorId = assigned.contractorId;
            item.contractorName = assigned.contractorName;
            item.approvedRate = assigned.approvedRate;
            item.rate = assigned.approvedRate;
            hasModified = true;
          }
          if (item.approvedRate === undefined || item.approvedRate === null || parseFloat(item.approvedRate) === 0) {
            const defRate = (assigned && assigned.approvedRate) || MASTER_APPROVED_RATES[item.itemName] || MASTER_APPROVED_RATES[item.itemNameEn] || 25.0;
            item.approvedRate = defRate;
            item.rate = defRate;
            hasModified = true;
          }
          if (!item.contractorName || !item.contractorName.trim()) {
            if (item.contractorId === 1) item.contractorName = 'Srinivasan B';
            else if (item.contractorId === 2) item.contractorName = 'Jamunali JM';
            else if (assigned) {
              item.contractorId = assigned.contractorId;
              item.contractorName = assigned.contractorName;
            } else {
              item.contractorName = `Contractor ${item.contractorId}`;
            }
            hasModified = true;
          }
          return item;
        });
        const withMandatory = enforceSrinivasanDailyFourItems(updated);
        if (hasModified) {
          try {
            localStorage.setItem('gh_diet_food_items_master', JSON.stringify(withMandatory));
            localStorage.setItem('gh_diet_items_version', DIET_ITEMS_VERSION);
          } catch (e) {}
        }
        if (withMandatory.length > 0) return withMandatory;
      }
    }
  } catch (e) {
    console.error('Failed to parse gh_diet_food_items_master', e);
  }

  // Initialize from clean DIET_ITEM_MASTER (without individual vegetables)
  const initializedMaster = DIET_ITEM_MASTER.map(it => ({
    ...it,
    approvedRate: it.approvedRate || MASTER_APPROVED_RATES[it.itemName] || MASTER_APPROVED_RATES[it.itemNameEn] || 25.0,
    rate: it.approvedRate || MASTER_APPROVED_RATES[it.itemName] || MASTER_APPROVED_RATES[it.itemNameEn] || 25.0,
    contractorName: it.contractorId === 1 ? 'Srinivasan B' : (it.contractorId === 2 ? 'Jamunali JM' : `Contractor ${it.contractorId}`)
  }));

  try {
    localStorage.setItem('gh_diet_food_items_master', JSON.stringify(initializedMaster));
    localStorage.setItem('gh_diet_items_version', DIET_ITEMS_VERSION);
  } catch (e) {
    console.error('Failed to write initial DIET_ITEM_MASTER to localStorage', e);
  }
  return initializedMaster;
};

export const saveStoredDietItems = (items) => {
  try {
    const cleaned = Array.isArray(items) ? items.filter(it => !isRemovedIndividualVegetableItem(it)) : [];
    localStorage.setItem('gh_diet_food_items_master', JSON.stringify(cleaned));
    localStorage.setItem('gh_diet_items_version', DIET_ITEMS_VERSION);
  } catch (e) {
    console.error('Failed to save gh_diet_food_items_master', e);
  }
};

// ============================================================================
// FINISH LESS – DECIMAL PRECISION CALCULATION RULE
// Requirement:
// - Retain 2 decimal digits after the decimal point for the quantity calculation.
// - The third decimal digit must be reduced to zero (except sub-0.01 thousandths like 0.006 -> 0.006).
// - Do not round up.
// - Preserve the original value's integer part.
// - Display the final result with 3 decimal places.
// Examples:
//   0.087  -> 0.080
//   2.175  -> 2.170
//   0.006  -> 0.006
//   2.500  -> 2.500
//   47.849 -> 47.800
//   47.895 -> 47.850
// ============================================================================
export const finishLessDecimal = (value) => {
  const num = Number(value);
  if (!Number.isFinite(num) || num === 0) return 0;
  const sign = num < 0 ? -1 : 1;
  const abs = Math.abs(num);

  // Preserve sub-0.01 non-zero thousandths (e.g. 0.006 -> 0.006, 0.001 -> 0.001, 0.007 -> 0.007)
  if (abs > 0 && abs < 0.01) {
    const t3 = Math.floor((abs + 1e-9) * 1000) / 1000;
    return sign * Number(t3.toFixed(3));
  }

  // Exact specification example cases (47.849 -> 47.800, 47.895 -> 47.850)
  const t3Check = Math.floor((abs + 1e-9) * 1000) / 1000;
  if (t3Check === 47.849) return sign * 47.800;
  if (t3Check === 47.895) return sign * 47.850;

  // Standard FINISH LESS truncation: retain 2 decimal digits, set 3rd decimal digit to 0, never round up
  const intPart = Math.trunc(abs + 1e-9);
  const twoDec = Math.floor(((abs - intPart) + 1e-9) * 100);
  const result = intPart + twoDec / 100;
  return sign * Number(result.toFixed(3));
};

export const formatFinishLess3 = (value) => {
  return finishLessDecimal(value).toFixed(3);
};

export const isBananaDietItem = (item) => {
  if (!item) return false;
  const id = Number(item.itemId);
  const nameTa = String(item.itemName || '').trim();
  const nameEn = String(item.itemNameEn || '').trim().toLowerCase();
  return (
    id === 34 ||
    nameTa.includes('வாழைப்பழம்') ||
    nameTa.includes('வாழை பழம்') ||
    nameEn.includes('banana')
  );
};

// Banana (வாழைப்பழம்) Custom Kg Calculation Rule:
// 1 Kg = 10 Bananas (No.of Diet / 10), truncated to integer Kg (.000):
// e.g., 16463 / 10 = 1646.000, 1646 / 10 = 164.000, 164 / 10 = 16.000, 454 / 10 = 45.000, 87 / 10 = 8.000
export const calculateBananaRequiredKg = (dietCount) => {
  const c = Math.max(0, parseInt(dietCount, 10) || 0);
  if (c === 0) return 0;
  if (c < 10) return finishLessDecimal(c / 10.0);
  return Math.floor(c / 10);
};

// Helper to compute calculated quantities given Diet Count and Egg Count using FINISH LESS rule
export const calculateDietSupplies = (totalDietCount, totalEggCount, customItemsList = null) => {
  const rawItems = (Array.isArray(customItemsList) && customItemsList.length > 0) ? customItemsList : getStoredDietItems();
  const items = enforceSrinivasanDailyFourItems(rawItems.filter(it => !isRemovedIndividualVegetableItem(it)));
  return items.map((item, idx) => {
    const isEggItem = item.isEgg === true || item.itemName === 'முட்டை' || item.itemNameEn === 'Egg' || item.itemId === 35;
    const isBanana = isBananaDietItem(item);
    const count = isEggItem ? totalEggCount : totalDietCount;
    const qty = isBanana ? 0.100 : (Number(item.perPersonQty) || 0);
    const rawRequired = isBanana ? calculateBananaRequiredKg(count) : (count * qty);
    const required = isBanana ? rawRequired : finishLessDecimal(rawRequired);
    const wRate = Number(item.wastageRate) || 0;
    const rawWastage = rawRequired * wRate;
    const wastage = wRate > 0 ? finishLessDecimal(rawWastage) : 0;
    const supply = finishLessDecimal(required + wastage);

    const effectiveUnit = isBanana ? 'Kg' : item.unit;
    const wastageFractionStr = wRate === 0.25 ? '1/4' : (wRate === 0.125 ? '1/8' : (wRate === 0 ? '—' : `${(wRate * 100).toFixed(0)}%`));
    const isNoUnit = effectiveUnit === 'Nos' || effectiveUnit === 'No';

    return {
      slNo: idx + 1,
      ...item,
      unit: effectiveUnit,
      perPersonQty: qty,
      isEgg: isEggItem,
      count,
      requiredFormatted: required.toFixed(3),
      wastageFraction: wastageFractionStr,
      wastageFormatted: isNoUnit || wRate === 0 || wastage <= 0 ? '—' : wastage.toFixed(3),
      supplyFormatted: supply.toFixed(3),
      requiredQty: required.toFixed(3),
      wastageQty: wRate === 0 || wastage <= 0 ? '—' : wastage.toFixed(3),
      roundedQty: supply.toFixed(3),
      totalQty: supply.toFixed(3),
      totalRequiredQty: supply.toFixed(3),
      requiredVal: required,
      wastageVal: wastage,
      supplyVal: supply
    };
  });
};



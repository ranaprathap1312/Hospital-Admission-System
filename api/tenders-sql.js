import pg from 'pg';

const { Pool } = pg;

const RAW_DATABASE_URL =
  process.env.DATABASE_URL ||
  process.env.SPRING_DATASOURCE_URL?.replace(/^jdbc:/, '') ||
  'postgresql://hospital_db_ktyo_user:QfNsJRoVnxJ0HnHyZiMWXN7PWyX6m3je@dpg-d7hstjt8nd3s73892vm0-a.oregon-postgres.render.com:5432/hospital_db_ktyo';

// Strip sslmode query parameter so pg Pool's ssl: { rejectUnauthorized: false } is never overridden
const DATABASE_URL = RAW_DATABASE_URL.replace(/([?&])sslmode=[^&]*(&|$)/gi, (match, p1, p2) =>
  p1 === '?' && p2 === '&' ? '?' : p2 ? p1 : ''
).replace(/[?&]$/, '');

let pool;
function getPool() {
  if (!pool) {
    pool = new Pool({
      connectionString: DATABASE_URL,
      ssl: process.env.DB_SSL === 'false' ? false : { rejectUnauthorized: false },
      max: 5,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 15000,
    });
  }
  return pool;
}

let schemaInitialized = false;

async function safeExec(db, sql, params = []) {
  try {
    return await db.query(sql, params);
  } catch (err) {
    console.warn('Schema DDL warning:', err.message);
    return null;
  }
}

async function ensureSchema(db) {
  if (schemaInitialized) return;

  await safeExec(
    db,
    `CREATE TABLE IF NOT EXISTS tender_audit_history (
      audit_id BIGSERIAL PRIMARY KEY,
      reference_no VARCHAR(255) NOT NULL,
      user_name VARCHAR(255) NOT NULL,
      user_role VARCHAR(255) NOT NULL,
      action VARCHAR(255) NOT NULL,
      previous_data TEXT,
      updated_data TEXT,
      remarks TEXT,
      status VARCHAR(255) DEFAULT 'Recorded',
      date_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      ip_address VARCHAR(100)
    );`
  );
  await safeExec(db, `ALTER TABLE tender_audit_history ADD COLUMN IF NOT EXISTS status VARCHAR(255) DEFAULT 'Recorded';`);

  await safeExec(
    db,
    `CREATE TABLE IF NOT EXISTS ward_medical_officer_requisitions (
      id BIGSERIAL PRIMARY KEY,
      reference_no VARCHAR(255) UNIQUE NOT NULL,
      requirement_type VARCHAR(255) NOT NULL,
      ward_name VARCHAR(255) NOT NULL,
      doctor_name VARCHAR(255),
      category VARCHAR(255),
      items_json TEXT,
      uploaded_file_name VARCHAR(500),
      uploaded_file_data TEXT,
      requirement_date VARCHAR(64),
      is_locked BOOLEAN DEFAULT FALSE,
      full_payload_json TEXT,
      workflow_status VARCHAR(255) NOT NULL DEFAULT 'DRAFT',
      forwarded_to_pharmacist BOOLEAN DEFAULT FALSE,
      forwarded_at VARCHAR(64),
      remarks TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );`
  );
  await safeExec(db, `ALTER TABLE ward_medical_officer_requisitions ADD COLUMN IF NOT EXISTS category VARCHAR(255);`);
  await safeExec(db, `ALTER TABLE ward_medical_officer_requisitions ADD COLUMN IF NOT EXISTS uploaded_file_name VARCHAR(500);`);
  await safeExec(db, `ALTER TABLE ward_medical_officer_requisitions ADD COLUMN IF NOT EXISTS uploaded_file_data TEXT;`);
  await safeExec(db, `ALTER TABLE ward_medical_officer_requisitions ADD COLUMN IF NOT EXISTS requirement_date VARCHAR(64);`);
  await safeExec(db, `ALTER TABLE ward_medical_officer_requisitions ADD COLUMN IF NOT EXISTS is_locked BOOLEAN DEFAULT FALSE;`);
  await safeExec(db, `ALTER TABLE ward_medical_officer_requisitions ADD COLUMN IF NOT EXISTS full_payload_json TEXT;`);
  await safeExec(db, `ALTER TABLE ward_medical_officer_requisitions ADD COLUMN IF NOT EXISTS workflow_status VARCHAR(255) DEFAULT 'DRAFT';`);
  await safeExec(db, `ALTER TABLE ward_medical_officer_requisitions ADD COLUMN IF NOT EXISTS forwarded_to_pharmacist BOOLEAN DEFAULT FALSE;`);
  await safeExec(db, `ALTER TABLE ward_medical_officer_requisitions ADD COLUMN IF NOT EXISTS forwarded_at VARCHAR(64);`);
  await safeExec(db, `ALTER TABLE ward_medical_officer_requisitions ADD COLUMN IF NOT EXISTS remarks TEXT;`);

  await safeExec(
    db,
    `CREATE TABLE IF NOT EXISTS etender_requirements (
      id BIGSERIAL PRIMARY KEY,
      requirement_id VARCHAR(255) UNIQUE NOT NULL,
      original_requirement_ref_no VARCHAR(255) NOT NULL,
      ward_name VARCHAR(255),
      doctor_name VARCHAR(255),
      category VARCHAR(255),
      item_details_json TEXT,
      selected_companies_json TEXT,
      attached_documents_json TEXT,
      quarter_period VARCHAR(255),
      quarter_display_name VARCHAR(255),
      chief_pharmacist_forwarded BOOLEAN DEFAULT FALSE,
      forwarded_date TIMESTAMP,
      forwarded_by_user VARCHAR(255),
      pharmacist_recommendation TEXT,
      ta_forwarded_to_superintendent BOOLEAN DEFAULT FALSE,
      ta_forwarded_date TIMESTAMP,
      sup_forwarded_to_jao BOOLEAN DEFAULT FALSE,
      sup_forwarded_date TIMESTAMP,
      jao_approved BOOLEAN DEFAULT FALSE,
      jao_approved_date VARCHAR(64),
      jao_approved_by VARCHAR(255),
      approved_rates_json TEXT,
      approval_history_json TEXT,
      tender_period_from VARCHAR(64),
      tender_period_to VARCHAR(64),
      tender_opening_date VARCHAR(64),
      tender_opening_status VARCHAR(64) DEFAULT 'Not Opened',
      workflow_status VARCHAR(64) DEFAULT 'WARD_PENDING',
      is_locked BOOLEAN DEFAULT FALSE,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );`
  );

  await safeExec(
    db,
    `CREATE TABLE IF NOT EXISTS tender_assistant_comparative_files (
      id BIGSERIAL PRIMARY KEY,
      reference_no VARCHAR(255) UNIQUE NOT NULL,
      ward_name VARCHAR(255),
      financial_year VARCHAR(64),
      quotation_period VARCHAR(255),
      period_from_date VARCHAR(64),
      period_to_date VARCHAR(64),
      quotation_call_date VARCHAR(64),
      last_date_for_receipt VARCHAR(64),
      comparative_statement_date VARCHAR(64),
      tender_open_date VARCHAR(64),
      companies_json TEXT,
      items_json TEXT,
      lock_status BOOLEAN DEFAULT FALSE,
      hidden_status BOOLEAN DEFAULT FALSE,
      workflow_status VARCHAR(255),
      saved_by VARCHAR(255),
      saved_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      remarks TEXT
    );`
  );

  await safeExec(
    db,
    `CREATE TABLE IF NOT EXISTS approved_rate_master (
      id BIGSERIAL PRIMARY KEY,
      drug_code VARCHAR(32) NOT NULL,
      item_name VARCHAR(500) NOT NULL,
      unit VARCHAR(100) DEFAULT 'Nos',
      approved_rate DOUBLE PRECISION NOT NULL,
      company_name VARCHAR(500) NOT NULL,
      quote_period VARCHAR(255) DEFAULT 'Q1 – April to June',
      reference_no VARCHAR(255) NOT NULL,
      category VARCHAR(255) DEFAULT 'MEDICINES',
      tender_mode VARCHAR(100) DEFAULT 'Manual Tender',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (reference_no, item_name)
    );`
  );

  await safeExec(
    db,
    `CREATE TABLE IF NOT EXISTS quotation_date_settings (
      id BIGSERIAL PRIMARY KEY,
      reference_no VARCHAR(255) NOT NULL,
      ward_id VARCHAR(64),
      ward_name VARCHAR(255),
      financial_year VARCHAR(64) DEFAULT '2026-2027',
      quotation_period VARCHAR(255) DEFAULT 'Q1 – April to June',
      period_from_date VARCHAR(64),
      period_to_date VARCHAR(64),
      quotation_call_date VARCHAR(64),
      last_date_for_receipt VARCHAR(64),
      comparative_statement_date VARCHAR(64),
      tender_open_date VARCHAR(64),
      quotation_period_from VARCHAR(64),
      quotation_period_to VARCHAR(64),
      quotation_last_date VARCHAR(64),
      quotation_period_display VARCHAR(255),
      save_status VARCHAR(64) DEFAULT 'Saved',
      lock_status BOOLEAN DEFAULT FALSE,
      hidden_status BOOLEAN DEFAULT FALSE,
      saved_by VARCHAR(255),
      saved_date_time TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      remarks TEXT
    );`
  );
  await safeExec(db, `ALTER TABLE quotation_date_settings ALTER COLUMN period_from_date TYPE VARCHAR(64) USING period_from_date::text;`);
  await safeExec(db, `ALTER TABLE quotation_date_settings ALTER COLUMN period_to_date TYPE VARCHAR(64) USING period_to_date::text;`);
  await safeExec(db, `ALTER TABLE quotation_date_settings ALTER COLUMN quotation_call_date TYPE VARCHAR(64) USING quotation_call_date::text;`);
  await safeExec(db, `ALTER TABLE quotation_date_settings ALTER COLUMN last_date_for_receipt TYPE VARCHAR(64) USING last_date_for_receipt::text;`);
  await safeExec(db, `ALTER TABLE quotation_date_settings ALTER COLUMN comparative_statement_date TYPE VARCHAR(64) USING comparative_statement_date::text;`);
  await safeExec(db, `ALTER TABLE quotation_date_settings ALTER COLUMN tender_open_date TYPE VARCHAR(64) USING tender_open_date::text;`);
  await safeExec(db, `ALTER TABLE quotation_date_settings ADD COLUMN IF NOT EXISTS quotation_period_from VARCHAR(64);`);
  await safeExec(db, `ALTER TABLE quotation_date_settings ADD COLUMN IF NOT EXISTS quotation_period_to VARCHAR(64);`);
  await safeExec(db, `ALTER TABLE quotation_date_settings ADD COLUMN IF NOT EXISTS quotation_last_date VARCHAR(64);`);
  await safeExec(db, `ALTER TABLE quotation_date_settings ADD COLUMN IF NOT EXISTS quotation_period_display VARCHAR(255);`);
  await safeExec(db, `ALTER TABLE quotation_date_settings ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP;`);

  await safeExec(
    db,
    `CREATE TABLE IF NOT EXISTS quotation_company_list (
      id BIGSERIAL PRIMARY KEY,
      reference_no VARCHAR(255) NOT NULL,
      unique_no VARCHAR(255),
      permanent_no VARCHAR(255),
      primary_no VARCHAR(255),
      company_id VARCHAR(255) NOT NULL,
      company_slot_label VARCHAR(255),
      company_name VARCHAR(500) NOT NULL,
      company_address TEXT NOT NULL DEFAULT '',
      company_email VARCHAR(255),
      company_gstin VARCHAR(64) DEFAULT '',
      company_pan VARCHAR(64) DEFAULT '',
      company_phone VARCHAR(64) DEFAULT '',
      ward_name VARCHAR(255),
      financial_year VARCHAR(64),
      quotation_period VARCHAR(255),
      letter_number VARCHAR(255) DEFAULT '',
      pdf_file_path TEXT DEFAULT '',
      generated_at VARCHAR(128) DEFAULT '',
      downloaded_at VARCHAR(128) DEFAULT '',
      sent_at VARCHAR(128) DEFAULT '',
      email_status VARCHAR(64) DEFAULT 'Pending',
      dispatch_status VARCHAR(64) DEFAULT 'Registered',
      error_message TEXT DEFAULT '',
      retry_count INTEGER DEFAULT 0,
      enclosure_snapshot_json TEXT DEFAULT '',
      saved_by VARCHAR(255),
      saved_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );`
  );
  await safeExec(db, `ALTER TABLE quotation_company_list ADD COLUMN IF NOT EXISTS unique_no VARCHAR(255);`);
  await safeExec(db, `ALTER TABLE quotation_company_list ADD COLUMN IF NOT EXISTS permanent_no VARCHAR(255);`);
  await safeExec(db, `ALTER TABLE quotation_company_list ADD COLUMN IF NOT EXISTS primary_no VARCHAR(255);`);
  await safeExec(db, `ALTER TABLE quotation_company_list ADD COLUMN IF NOT EXISTS company_gstin VARCHAR(64) DEFAULT '';`);
  await safeExec(db, `ALTER TABLE quotation_company_list ADD COLUMN IF NOT EXISTS company_pan VARCHAR(64) DEFAULT '';`);
  await safeExec(db, `ALTER TABLE quotation_company_list ADD COLUMN IF NOT EXISTS company_phone VARCHAR(64) DEFAULT '';`);
  await safeExec(db, `ALTER TABLE quotation_company_list ADD COLUMN IF NOT EXISTS letter_number VARCHAR(255) DEFAULT '';`);
  await safeExec(db, `ALTER TABLE quotation_company_list ADD COLUMN IF NOT EXISTS pdf_file_path TEXT DEFAULT '';`);
  await safeExec(db, `ALTER TABLE quotation_company_list ADD COLUMN IF NOT EXISTS generated_at VARCHAR(128) DEFAULT '';`);
  await safeExec(db, `ALTER TABLE quotation_company_list ADD COLUMN IF NOT EXISTS downloaded_at VARCHAR(128) DEFAULT '';`);
  await safeExec(db, `ALTER TABLE quotation_company_list ADD COLUMN IF NOT EXISTS sent_at VARCHAR(128) DEFAULT '';`);
  await safeExec(db, `ALTER TABLE quotation_company_list ADD COLUMN IF NOT EXISTS email_status VARCHAR(64) DEFAULT 'Pending';`);
  await safeExec(db, `ALTER TABLE quotation_company_list ADD COLUMN IF NOT EXISTS dispatch_status VARCHAR(64) DEFAULT 'Registered';`);
  await safeExec(db, `ALTER TABLE quotation_company_list ADD COLUMN IF NOT EXISTS error_message TEXT DEFAULT '';`);
  await safeExec(db, `ALTER TABLE quotation_company_list ADD COLUMN IF NOT EXISTS retry_count INTEGER DEFAULT 0;`);
  await safeExec(db, `ALTER TABLE quotation_company_list ADD COLUMN IF NOT EXISTS enclosure_snapshot_json TEXT DEFAULT '';`);

  // E-Tender Quotation Permanent Tables (Requirement 5: quotation_references, quotation_companies, quotation_letter_dispatch, quotation_email_logs, quotation_database_backups)
  await safeExec(
    db,
    `CREATE TABLE IF NOT EXISTS quotation_references (
      reference_id BIGSERIAL PRIMARY KEY,
      reference_no VARCHAR(255) UNIQUE NOT NULL,
      subject TEXT DEFAULT '',
      ward_name VARCHAR(255) DEFAULT '',
      financial_year VARCHAR(64) DEFAULT '2026-2027',
      quotation_period_from VARCHAR(64) DEFAULT '',
      quotation_period_to VARCHAR(64) DEFAULT '',
      quotation_last_date VARCHAR(64) DEFAULT '',
      quotation_period_display VARCHAR(255) DEFAULT '',
      created_date VARCHAR(64) DEFAULT '',
      status VARCHAR(64) DEFAULT 'Active',
      created_by VARCHAR(255) DEFAULT 'Tender Assistant',
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );`
  );

  await safeExec(
    db,
    `CREATE TABLE IF NOT EXISTS quotation_companies (
      company_db_id BIGSERIAL PRIMARY KEY,
      company_id VARCHAR(255) NOT NULL,
      reference_id BIGINT,
      reference_no VARCHAR(255) NOT NULL,
      company_slot_label VARCHAR(255) DEFAULT '',
      company_name VARCHAR(500) NOT NULL,
      company_address TEXT NOT NULL DEFAULT '',
      email_address VARCHAR(255) DEFAULT '',
      phone_number VARCHAR(64) DEFAULT '',
      gst_number VARCHAR(64) DEFAULT '',
      pan_number VARCHAR(64) DEFAULT '',
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (reference_no, company_id)
    );`
  );

  await safeExec(
    db,
    `CREATE TABLE IF NOT EXISTS quotation_letter_dispatch (
      dispatch_id BIGSERIAL PRIMARY KEY,
      reference_id BIGINT,
      reference_no VARCHAR(255) NOT NULL,
      company_id VARCHAR(255) NOT NULL,
      company_name VARCHAR(500) DEFAULT '',
      company_address TEXT DEFAULT '',
      email_address VARCHAR(255) DEFAULT '',
      letter_number VARCHAR(255) DEFAULT '',
      pdf_file_path TEXT DEFAULT '',
      generated_at VARCHAR(128) DEFAULT '',
      downloaded_at VARCHAR(128) DEFAULT '',
      email_status VARCHAR(64) DEFAULT 'Pending',
      dispatch_status VARCHAR(64) DEFAULT 'Generated',
      sent_at VARCHAR(128) DEFAULT '',
      error_message TEXT DEFAULT '',
      retry_count INTEGER DEFAULT 0,
      quotation_period_display VARCHAR(255) DEFAULT '',
      quotation_last_date VARCHAR(64) DEFAULT '',
      enclosure_snapshot_json TEXT DEFAULT '',
      letter_html_snapshot TEXT DEFAULT '',
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (reference_no, company_id)
    );`
  );

  await safeExec(
    db,
    `CREATE TABLE IF NOT EXISTS quotation_email_logs (
      log_id BIGSERIAL PRIMARY KEY,
      reference_id BIGINT,
      reference_no VARCHAR(255) NOT NULL,
      company_id VARCHAR(255) NOT NULL,
      company_name VARCHAR(500) DEFAULT '',
      recipient_email VARCHAR(500) NOT NULL,
      email_status VARCHAR(64) NOT NULL,
      error_message TEXT DEFAULT '',
      sent_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      sent_at_display VARCHAR(128) DEFAULT '',
      retry_count INTEGER DEFAULT 0
    );`
  );

  await safeExec(
    db,
    `CREATE TABLE IF NOT EXISTS quotation_database_backups (
      backup_id BIGSERIAL PRIMARY KEY,
      reference_no VARCHAR(255) NOT NULL,
      backup_label VARCHAR(255) DEFAULT 'AUTO_BACKUP',
      backup_status VARCHAR(64) DEFAULT 'Completed',
      companies_count INTEGER DEFAULT 0,
      letters_count INTEGER DEFAULT 0,
      email_logs_count INTEGER DEFAULT 0,
      backup_payload_json TEXT NOT NULL,
      created_by VARCHAR(255) DEFAULT 'System Auto Backup',
      backup_date_display VARCHAR(128) DEFAULT '',
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );`
  );

  await safeExec(
    db,
    `CREATE TABLE IF NOT EXISTS wmo_custom_metadata (
      id BIGSERIAL PRIMARY KEY,
      meta_key VARCHAR(128) UNIQUE NOT NULL,
      meta_value_json TEXT NOT NULL,
      updated_by VARCHAR(255),
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );`
  );

  await safeExec(
    db,
    `CREATE TABLE IF NOT EXISTS wmo_pdf_letters (
      id BIGSERIAL PRIMARY KEY,
      reference_no VARCHAR(255) UNIQUE NOT NULL,
      requirement_type VARCHAR(100) NOT NULL,
      ward_name VARCHAR(255),
      doctor_name VARCHAR(255),
      category VARCHAR(255),
      letter_date VARCHAR(64),
      subject TEXT,
      items_json TEXT,
      pdf_html TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );`
  );

  // Global Serial Number Sequence & Permanent Registry Table (Shared across ALL Hospital Wards; never reuses deleted/rejected/cancelled numbers)
  await safeExec(db, `CREATE SEQUENCE IF NOT EXISTS etender_global_serial_seq START WITH 1 INCREMENT BY 1;`);
  await safeExec(
    db,
    `CREATE TABLE IF NOT EXISTS etender_global_serial_registry (
      id BIGSERIAL PRIMARY KEY,
      global_serial INTEGER UNIQUE NOT NULL,
      reference_no VARCHAR(255) UNIQUE NOT NULL,
      module_type VARCHAR(64) NOT NULL DEFAULT 'INDENT',
      ward_code VARCHAR(64) NOT NULL DEFAULT 'M1',
      year INTEGER NOT NULL DEFAULT 2026,
      record_id VARCHAR(255),
      status VARCHAR(64) NOT NULL DEFAULT 'ALLOCATED',
      allocated_by VARCHAR(255),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );`
  );
  await safeExec(db, `ALTER TABLE ward_medical_officer_requisitions ADD COLUMN IF NOT EXISTS global_serial INTEGER;`);
  await safeExec(
    db,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_wmo_req_global_serial_unique ON ward_medical_officer_requisitions (global_serial) WHERE global_serial IS NOT NULL;`
  );
  await safeExec(db, `ALTER TABLE etender_requirements ADD COLUMN IF NOT EXISTS global_serial INTEGER;`);
  await safeExec(
    db,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_etender_req_global_serial_unique ON etender_requirements (global_serial) WHERE global_serial IS NOT NULL;`
  );
  await safeExec(
    db,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_etender_req_orig_ref_unique ON etender_requirements (original_requirement_ref_no);`
  );

  await safeExec(
    db,
    `CREATE TABLE IF NOT EXISTS op_patient_registrations (
      id BIGSERIAL PRIMARY KEY,
      op_serial INTEGER NOT NULL,
      op_no VARCHAR(64) UNIQUE NOT NULL,
      patient_name VARCHAR(255) NOT NULL,
      age VARCHAR(32) NOT NULL,
      gender VARCHAR(32) NOT NULL,
      address TEXT DEFAULT '',
      reg_date VARCHAR(32) NOT NULL,
      reg_time VARCHAR(32) NOT NULL,
      printed BOOLEAN DEFAULT FALSE,
      archived BOOLEAN DEFAULT FALSE,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );`
  );
  await safeExec(db, `ALTER TABLE op_patient_registrations ADD COLUMN IF NOT EXISTS archived BOOLEAN DEFAULT FALSE;`);

  // Independent Isolated Database for Ward Diet Book (By Ward Staff Nurse) — Permanent Record Storage
  await safeExec(
    db,
    `CREATE TABLE IF NOT EXISTS ward_diet_book_records_db (
      id BIGSERIAL PRIMARY KEY,
      diet_date VARCHAR(32) NOT NULL,
      ward_name VARCHAR(255) NOT NULL,
      staff_nurse_name VARCHAR(255) DEFAULT '',
      diet_count INTEGER NOT NULL DEFAULT 0,
      egg_count INTEGER NOT NULL DEFAULT 0,
      total_patient INTEGER NOT NULL DEFAULT 0,
      self_diet INTEGER NOT NULL DEFAULT 0,
      diet_remarks TEXT DEFAULT '',
      ward_diet_book_photo TEXT DEFAULT '',
      photo_uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (diet_date, ward_name)
    );`
  );
  await safeExec(
    db,
    `ALTER TABLE ward_diet_book_records_db ADD COLUMN IF NOT EXISTS photo_uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP;`
  );

  // Compulsory Immutable Audit Log Table for Authorised Discharge Date Edits (OTP Verified)
  await safeExec(
    db,
    `CREATE TABLE IF NOT EXISTS discharge_date_edit_audit_logs (
      id BIGSERIAL PRIMARY KEY,
      patient_ip_number VARCHAR(128) NOT NULL,
      patient_name VARCHAR(255) NOT NULL,
      original_discharge_date VARCHAR(64) NOT NULL,
      modified_discharge_date VARCHAR(64) NOT NULL,
      edit_reason TEXT NOT NULL,
      edited_by_user_name VARCHAR(255) NOT NULL,
      otp_verification_status VARCHAR(128) NOT NULL DEFAULT 'VERIFIED_OTP',
      edit_date_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      computer_session_details TEXT DEFAULT ''
    );`
  );

  schemaInitialized = true;
}

function formatNowIstDdMmYyyyTime() {
  const now = new Date();
  const istDate = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  const d = String(istDate.getDate()).padStart(2, '0');
  const m = String(istDate.getMonth() + 1).padStart(2, '0');
  const y = istDate.getFullYear();
  const hh = String(istDate.getHours()).padStart(2, '0');
  const mm = String(istDate.getMinutes()).padStart(2, '0');
  const ss = String(istDate.getSeconds()).padStart(2, '0');
  return `${d}/${m}/${y} ${hh}:${mm}:${ss}`;
}

function formatDateTimeCol(dt) {
  if (!dt) return formatNowIstDdMmYyyyTime();
  try {
    const dObj = new Date(dt);
    if (isNaN(dObj.getTime())) return String(dt);
    const istDate = new Date(dObj.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
    const d = String(istDate.getDate()).padStart(2, '0');
    const m = String(istDate.getMonth() + 1).padStart(2, '0');
    const y = istDate.getFullYear();
    const hh = String(istDate.getHours()).padStart(2, '0');
    const mm = String(istDate.getMinutes()).padStart(2, '0');
    const ss = String(istDate.getSeconds()).padStart(2, '0');
    return `${d}/${m}/${y} ${hh}:${mm}:${ss}`;
  } catch {
    return String(dt);
  }
}

function sanitizeEmailAddressString(rawEmail) {
  const s = String(rawEmail || '')
    .trim()
    .replace(/\s*@\s*/g, '@')
    .replace(/\s*\.\s*/g, '.')
    .replace(/\s+/g, '');
  return s;
}

const MONTH_NAMES_FULL = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function parseDatePartsFlexible(dateStr) {
  const raw = String(dateStr || '').trim();
  if (!raw) return null;
  const dmy = raw.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (dmy) {
    const day = parseInt(dmy[1], 10);
    const month = parseInt(dmy[2], 10);
    const year = parseInt(dmy[3], 10);
    if (month >= 1 && month <= 12 && year >= 1990 && year <= 2100) {
      return { day, month, year };
    }
  }
  const ymd = raw.match(/^(\d{4})[./-](\d{1,2})[./-](\d{1,2})/);
  if (ymd) {
    const year = parseInt(ymd[1], 10);
    const month = parseInt(ymd[2], 10);
    const day = parseInt(ymd[3], 10);
    if (month >= 1 && month <= 12 && year >= 1990 && year <= 2100) {
      return { day, month, year };
    }
  }
  return null;
}

function buildQuotationPeriodDisplayServer({
  quotationPeriod,
  financialYear,
  periodFromDate,
  periodToDate,
  explicitDisplay,
}) {
  // 1. Explicit valid periodFromDate and periodToDate from PostgreSQL database take highest priority
  const fromParts = parseDatePartsFlexible(periodFromDate);
  const toParts = parseDatePartsFlexible(periodToDate);
  if (fromParts && toParts) {
    return `${MONTH_NAMES_FULL[fromParts.month - 1]} ${fromParts.year} to ${MONTH_NAMES_FULL[toParts.month - 1]} ${toParts.year}`;
  }

  // 2. Fallback to explicitDisplay if provided
  const explicit = String(explicitDisplay || '').trim();
  if (explicit && /\d{4}\s+to\s+.*\d{4}/i.test(explicit)) {
    return explicit;
  }
  const fyMatch = String(financialYear || '2026-2027').match(/(\d{4})\D+(\d{4})/);
  const startYr = fyMatch ? parseInt(fyMatch[1], 10) : 2026;
  const endYr = fyMatch ? parseInt(fyMatch[2], 10) : startYr + 1;
  const qp = String(quotationPeriod || '');
  if (/October\s*to\s*March/i.test(qp) || /\bH2\b/i.test(qp)) {
    return `October ${startYr} to March ${endYr}`;
  }
  if (/April\s*to\s*September/i.test(qp) || /\bH1\b/i.test(qp)) {
    return `April ${startYr} to September ${startYr}`;
  }
  if (/April\s*to\s*June/i.test(qp) || /\bQ1\b/i.test(qp)) {
    return `April ${startYr} to June ${startYr}`;
  }
  if (/July\s*to\s*September/i.test(qp) || /\bQ2\b/i.test(qp)) {
    return `July ${startYr} to September ${startYr}`;
  }
  if (/October\s*to\s*December/i.test(qp) || /\bQ3\b/i.test(qp)) {
    return `October ${startYr} to December ${startYr}`;
  }
  if (/January\s*to\s*March/i.test(qp) || /\bQ4\b/i.test(qp)) {
    return `January ${endYr} to March ${endYr}`;
  }
  if (/Full\s*Year|April\s*to\s*March/i.test(qp)) {
    return `April ${startYr} to March ${endYr}`;
  }
  if (explicit) return explicit;
  return `October ${startYr} to March ${endYr}`;
}

async function createReferenceSnapshotBackupInDb(db, referenceNo, backupLabel = 'AUTO_BACKUP', createdBy = 'System Auto Backup') {
  const cleanRef = String(referenceNo || '').split(/\s+Dated:/i)[0].trim();
  if (!cleanRef) return null;
  try {
    const [refRows, dateRows, compListRows, compTableRows, dispatchRows, emailLogRows, taFileRows] = await Promise.all([
      db.query(`SELECT * FROM quotation_references WHERE LOWER(reference_no) = LOWER($1)`, [cleanRef]),
      db.query(`SELECT * FROM quotation_date_settings WHERE LOWER(reference_no) = LOWER($1)`, [cleanRef]),
      db.query(`SELECT * FROM quotation_company_list WHERE LOWER(reference_no) = LOWER($1) ORDER BY id ASC`, [cleanRef]),
      db.query(`SELECT * FROM quotation_companies WHERE LOWER(reference_no) = LOWER($1) ORDER BY company_db_id ASC`, [cleanRef]),
      db.query(`SELECT * FROM quotation_letter_dispatch WHERE LOWER(reference_no) = LOWER($1) ORDER BY dispatch_id ASC`, [cleanRef]),
      db.query(`SELECT * FROM quotation_email_logs WHERE LOWER(reference_no) = LOWER($1) ORDER BY log_id DESC LIMIT 200`, [cleanRef]),
      db.query(`SELECT * FROM tender_assistant_comparative_files WHERE LOWER(reference_no) = LOWER($1)`, [cleanRef]),
    ]);
    const nowDisplay = formatNowIstDdMmYyyyTime();
    const payload = {
      referenceNo: cleanRef,
      backupLabel,
      backupDateDisplay: nowDisplay,
      quotationReferences: refRows.rows,
      quotationDateSettings: dateRows.rows,
      quotationCompanyList: compListRows.rows,
      quotationCompanies: compTableRows.rows,
      quotationLetterDispatch: dispatchRows.rows,
      quotationEmailLogs: emailLogRows.rows,
      tenderAssistantComparativeFiles: taFileRows.rows,
    };
    const companiesCount = Math.max(compListRows.rows.length, compTableRows.rows.length);
    const lettersCount = dispatchRows.rows.length || companiesCount;
    const emailLogsCount = emailLogRows.rows.length;
    const ins = await db.query(
      `INSERT INTO quotation_database_backups
        (reference_no, backup_label, backup_status, companies_count, letters_count, email_logs_count, backup_payload_json, created_by, backup_date_display, created_at)
       VALUES ($1, $2, 'Completed', $3, $4, $5, $6, $7, $8, NOW())
       RETURNING backup_id, reference_no, backup_label, backup_status, companies_count, letters_count, email_logs_count, created_by, backup_date_display, created_at`,
      [cleanRef, backupLabel, companiesCount, lettersCount, emailLogsCount, JSON.stringify(payload), createdBy, nowDisplay]
    );
    return ins.rows[0] || null;
  } catch (err) {
    console.error('Auto backup warning:', err.message);
    return null;
  }
}

function safeJsonParse(raw, fallback) {
  if (!raw || typeof raw !== 'string') return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function extractGlobalSerialFromRef(refStr) {
  if (!refStr) return 0;
  const s = String(refStr).trim();
  if (s.includes('R.No:126/Cemonce Center/2026')) return 0;
  const m = s.match(/R\s*\.?\s*(?:No)?\s*[:.]?\s*0*(\d+)/i);
  if (!m || !m[1]) return 0;
  const num = parseInt(m[1], 10);
  if (isNaN(num) || num <= 0 || num > 999999) return 0;
  return num;
}

function extractWardAndTypeFromRef(refStr, fallbackWard = 'M1', fallbackType = 'INDENT') {
  const clean = String(refStr || '').split(/\s+Dated:/i)[0].trim();
  const m = clean.match(/R\s*\.?\s*(?:No)?\s*[:.]?\s*\d+\s*\/\s*(Indent|Quotation)\s*\/\s*([^/]+)\s*\/\s*(\d{4})/i);
  if (m) {
    return {
      moduleType: m[1].toUpperCase() === 'QUOTATION' ? 'QUOTATION' : 'INDENT',
      wardCode: m[2].trim() || fallbackWard,
      year: parseInt(m[3], 10) || new Date().getFullYear(),
    };
  }
  return {
    moduleType: /quotation/i.test(clean) ? 'QUOTATION' : fallbackType,
    wardCode: fallbackWard,
    year: new Date().getFullYear(),
  };
}

async function computeDatabaseMaxGlobalSerial(db) {
  let maxSerial = 0;
  const usedSerials = new Set();
  const usedRefs = new Set();

  const recordRef = (ref, explicitSerial = 0) => {
    if (explicitSerial > 0 && explicitSerial <= 999999) {
      usedSerials.add(explicitSerial);
      if (explicitSerial > maxSerial) maxSerial = explicitSerial;
    }
    if (!ref) return;
    const clean = String(ref).split(/\s+Dated:/i)[0].trim();
    if (clean) usedRefs.add(clean);
    const parsed = extractGlobalSerialFromRef(clean);
    if (parsed > 0) {
      usedSerials.add(parsed);
      if (parsed > maxSerial) maxSerial = parsed;
    }
  };

  try {
    const regQ = await db.query(`SELECT global_serial, reference_no FROM etender_global_serial_registry`);
    for (const r of regQ.rows) recordRef(r.reference_no, Number(r.global_serial || 0));
  } catch {}

  try {
    const wmoQ = await db.query(
      `SELECT reference_no, global_serial, workflow_status, is_locked, forwarded_to_pharmacist FROM ward_medical_officer_requisitions`
    );
    for (const r of wmoQ.rows) {
      const st = String(r.workflow_status || '').toUpperCase();
      const refStr = String(r.reference_no || '').trim();
      // Strictly ignore uncommitted temporary numbers (Temp-XXXX) and unlocked DRAFT / CANCELLED entries
      if (st === 'DRAFT' || st === 'CANCELLED' || /^TEMP-/i.test(refStr)) {
        continue;
      }
      recordRef(refStr, Number(r.global_serial || 0));
    }
  } catch {}

  try {
    const reqQ = await db.query(`SELECT original_requirement_ref_no, global_serial FROM etender_requirements`);
    for (const r of reqQ.rows) recordRef(r.original_requirement_ref_no, Number(r.global_serial || 0));
  } catch {}

  try {
    const taQ = await db.query(`SELECT reference_no FROM tender_assistant_comparative_files`);
    for (const r of taQ.rows) recordRef(r.reference_no);
  } catch {}

  try {
    const armQ = await db.query(`SELECT DISTINCT reference_no FROM approved_rate_master`);
    for (const r of armQ.rows) recordRef(r.reference_no);
  } catch {}

  try {
    const pdfQ = await db.query(`SELECT reference_no FROM wmo_pdf_letters`);
    for (const r of pdfQ.rows) recordRef(r.reference_no);
  } catch {}

  try {
    const audQ = await db.query(`SELECT DISTINCT reference_no FROM tender_audit_history WHERE reference_no LIKE 'R.No%'`);
    for (const r of audQ.rows) recordRef(r.reference_no);
  } catch {}

  if (maxSerial > 0) {
    try {
      await db.query(
        `SELECT setval('etender_global_serial_seq', GREATEST($1, COALESCE((SELECT last_value FROM etender_global_serial_seq), 1)), true)`,
        [maxSerial]
      );
    } catch {}
  }

  return {
    maxSerial,
    usedSerials: Array.from(usedSerials).sort((a, b) => a - b),
    usedRefs: Array.from(usedRefs),
  };
}

async function registerReferenceInGlobalRegistry(
  db,
  { referenceNo, recordId = null, wardCode = 'M1', moduleType = 'INDENT', status = 'ALLOCATED', allocatedBy = 'System' }
) {
  const cleanRef = String(referenceNo || '').split(/\s+Dated:/i)[0].trim();
  const serial = extractGlobalSerialFromRef(cleanRef);
  if (!cleanRef || serial <= 0) return null;
  const meta = extractWardAndTypeFromRef(cleanRef, wardCode, moduleType);
  try {
    await db.query(
      `INSERT INTO etender_global_serial_registry
        (global_serial, reference_no, module_type, ward_code, year, record_id, status, allocated_by, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW(), NOW())
       ON CONFLICT (global_serial) DO UPDATE SET
         status = CASE WHEN EXCLUDED.status = 'REJECTED_DELETED' THEN 'REJECTED_DELETED' ELSE etender_global_serial_registry.status END,
         record_id = COALESCE(EXCLUDED.record_id, etender_global_serial_registry.record_id),
         updated_at = NOW()`,
      [serial, cleanRef, meta.moduleType, meta.wardCode, meta.year, recordId, status, allocatedBy]
    );
    await db.query(
      `SELECT setval('etender_global_serial_seq', GREATEST($1, COALESCE((SELECT last_value FROM etender_global_serial_seq), 1)), true)`,
      [serial]
    );
  } catch {}
  return serial;
}

async function appendAuditRecord(
  db,
  { referenceNo, userName, userRole, actionType, previousData, updatedData, remarks, status, ipAddress }
) {
  const ref = String(referenceNo || 'N/A').split(/\s+Dated:/i)[0].trim() || 'N/A';
  const uName = String(userName || 'System User').trim();
  const uRole = String(userRole || 'Ward Medical Officer').trim();
  const act = String(actionType || 'Save / Update').trim();
  const prev = previousData != null ? String(previousData) : 'None';
  const upd = updatedData != null ? String(updatedData) : 'Updated';
  const rem = remarks != null ? String(remarks) : '';
  const st = String(status || 'Recorded').trim();
  const ip = String(ipAddress || '103.168.44.12').trim();

  const res = await db.query(
    `INSERT INTO tender_audit_history
      (reference_no, user_name, user_role, action, previous_data, updated_data, remarks, status, date_time, ip_address)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW(), $9)
     RETURNING *`,
    [ref, uName, uRole, act, prev, upd, rem, st, ip]
  );
  return res.rows[0];
}

function formatRequirementRow(r) {
  const items = safeJsonParse(r.item_details_json, []);
  const documents = safeJsonParse(r.attached_documents_json, {});
  return {
    id: r.id,
    requirementId: r.requirement_id,
    originalRequirementRefNo: r.original_requirement_ref_no,
    wardName: r.ward_name,
    doctorName: r.doctor_name,
    category: r.category,
    itemDetailsJson: r.item_details_json || '[]',
    items: Array.isArray(items) ? items : [],
    selectedCompaniesJson: r.selected_companies_json,
    attachedDocumentsJson: r.attached_documents_json,
    documents: documents && typeof documents === 'object' ? documents : {},
    quarterPeriod: r.quarter_period,
    quarterDisplayName: r.quarter_display_name,
    chiefPharmacistForwarded: Boolean(r.chief_pharmacist_forwarded),
    forwardedDate: r.forwarded_date,
    forwardedByUser: r.forwarded_by_user,
    pharmacistRecommendation: r.pharmacist_recommendation,
    taForwardedToSuperintendent: Boolean(r.ta_forwarded_to_superintendent),
    taForwardedDate: r.ta_forwarded_date,
    supForwardedToJao: Boolean(r.sup_forwarded_to_jao),
    supForwardedDate: r.sup_forwarded_date,
    jaoApproved: Boolean(r.jao_approved),
    jaoApprovedDate: r.jao_approved_date,
    jaoApprovedBy: r.jao_approved_by,
    approvedRatesJson: r.approved_rates_json,
    approvalHistoryJson: r.approval_history_json,
    tenderPeriodFrom: r.tender_period_from,
    tenderPeriodTo: r.tender_period_to,
    tenderOpeningDate: r.tender_opening_date,
    tenderOpeningStatus: r.tender_opening_status || 'Not Opened',
    workflowStatus: r.workflow_status || 'WARD_PENDING',
    isLocked: Boolean(r.is_locked),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const db = getPool();
  try {
    await ensureSchema(db);
    const route = String(req.query?.route || '').trim();
    const body = typeof req.body === 'string' ? safeJsonParse(req.body, {}) : req.body || {};

    // 1. Audit History (Append-Only Immutable SQL Table `tender_audit_history`)
    if (route === 'audit-history') {
      if (req.method === 'GET') {
        const referenceNo = String(req.query?.referenceNo || '').trim();
        let rows;
        if (referenceNo) {
          const q = await db.query(
            `SELECT * FROM tender_audit_history WHERE LOWER(reference_no) LIKE LOWER($1) ORDER BY date_time DESC, audit_id DESC LIMIT 1000`,
            [`%${referenceNo}%`]
          );
          rows = q.rows;
        } else {
          const q = await db.query(
            `SELECT * FROM tender_audit_history ORDER BY date_time DESC, audit_id DESC LIMIT 1000`
          );
          rows = q.rows;
        }
        return res.status(200).json(
          rows.map((r) => ({
            id: r.audit_id,
            auditId: r.audit_id,
            referenceNo: r.reference_no,
            userName: r.user_name,
            userRole: r.user_role,
            action: r.action,
            actionType: r.action,
            previousData: r.previous_data,
            updatedData: r.updated_data,
            remarks: r.remarks,
            status: r.status || 'Recorded',
            dateTime: formatDateTimeCol(r.date_time),
            dateTimeIso: r.date_time,
            ipAddress: r.ip_address || '103.168.44.12',
          }))
        );
      }

      if (req.method === 'POST') {
        const saved = await appendAuditRecord(db, {
          referenceNo: body.referenceNo || 'N/A',
          userName: body.userName || 'System User',
          userRole: body.userRole || 'Ward Medical Officer',
          actionType: body.actionType || body.action || 'Save / Update',
          previousData: body.previousData ?? 'None',
          updatedData: body.updatedData ?? 'Updated',
          remarks: body.remarks ?? '',
          status: body.status || 'Recorded',
          ipAddress: body.ipAddress || '103.168.44.12',
        });
        return res.status(200).json({
          id: saved.audit_id,
          auditId: saved.audit_id,
          referenceNo: saved.reference_no,
          userName: saved.user_name,
          userRole: saved.user_role,
          action: saved.action,
          actionType: saved.action,
          previousData: saved.previous_data,
          updatedData: saved.updated_data,
          remarks: saved.remarks,
          status: saved.status || 'Recorded',
          dateTime: formatDateTimeCol(saved.date_time),
          dateTimeIso: saved.date_time,
          appendOnly: true,
        });
      }
    }

    // 2. Ward Medical Officer Requisition (`ward_medical_officer_requisitions`)
    if (route === 'wmo-requisition') {
      if (req.method === 'GET') {
        const q = await db.query(
          `SELECT * FROM ward_medical_officer_requisitions
           WHERE UPPER(COALESCE(workflow_status, '')) NOT IN ('CANCELLED', 'REJECTED_DELETED')
           ORDER BY updated_at DESC, id DESC LIMIT 500`
        );
        return res.status(200).json(
          q.rows.map((r) => ({
            id: r.id,
            referenceNo: r.reference_no,
            requirementType: r.requirement_type,
            wardName: r.ward_name,
            doctorName: r.doctor_name,
            category: r.category,
            itemsJson: r.items_json,
            items: safeJsonParse(r.items_json, []),
            uploadedFileName: r.uploaded_file_name,
            uploadedFileData: r.uploaded_file_data,
            requirementDate: r.requirement_date,
            isLocked: Boolean(r.is_locked),
            fullPayloadJson: r.full_payload_json,
            status: r.workflow_status || r.status || 'SAVED',
            workflowStatus: r.workflow_status || r.status || 'SAVED',
            forwardedToPharmacist: Boolean(r.forwarded_to_pharmacist),
            forwardedAt: r.forwarded_at,
            createdAt: r.created_at,
            updatedAt: r.updated_at,
          }))
        );
      }

      if (req.method === 'POST') {
        const rawRefNo = String(body.referenceNo || `Temp-0001`).trim();
        const previousTempRefNo = body.previousTempRefNo ? String(body.previousTempRefNo).trim() : '';
        const requestedStatus = String(body.status || body.workflowStatus || 'SAVED').trim().toUpperCase();

        // Handle Cancel / Discard of uncommitted Temporary Number or Draft
        if (requestedStatus === 'CANCELLED' || body.action === 'CANCEL_DRAFT') {
          const client = await db.connect();
          try {
            await client.query('BEGIN');
            const targetRefs = [rawRefNo, previousTempRefNo].filter(Boolean);
            for (const tRef of targetRefs) {
              const cleanTRef = String(tRef).split(/\s+Dated:/i)[0].trim();
              await client.query(
                `DELETE FROM ward_medical_officer_requisitions
                 WHERE (reference_no = $1 OR reference_no LIKE $2) AND is_locked = FALSE`,
                [tRef, `${cleanTRef}%`]
              );
              if (/^TEMP-/i.test(cleanTRef)) {
                await client.query(
                  `DELETE FROM etender_requirements
                   WHERE (original_requirement_ref_no = $1 OR original_requirement_ref_no LIKE $2 OR requirement_id = $1)
                     AND is_locked = FALSE AND chief_pharmacist_forwarded = FALSE`,
                  [tRef, `${cleanTRef}%`]
                );
              }
            }
            if (!body.skipAudit) {
              await appendAuditRecord(client, {
                referenceNo: rawRefNo,
                userName: String(body.doctorName || 'Ward Medical Officer').trim(),
                userRole: 'Ward Medical Officer',
                actionType: 'Cancel Quotation Entry',
                previousData: `Uncommitted / Draft Ref: ${rawRefNo}`,
                updatedData: 'Cancelled & Temporary Number Removed',
                remarks: String(body.remarks || 'Uncommitted Temporary Quotation Cancelled and Removed'),
                status: 'Cancelled',
              });
            }
            await client.query('COMMIT');
            return res.status(200).json({
              success: true,
              cancelled: true,
              referenceNo: rawRefNo,
              status: 'CANCELLED',
              savedAt: formatNowIstDdMmYyyyTime(),
            });
          } catch (cancelErr) {
            try {
              await client.query('ROLLBACK');
            } catch {}
            throw cancelErr;
          } finally {
            client.release();
          }
        }

        const client = await db.connect();
        try {
          await client.query('BEGIN');

          let refNo = rawRefNo;
          const cleanLookupPrefix = String(refNo).split(/\s+Dated:/i)[0].trim();
          const lookupRef = previousTempRefNo || refNo;
          const existingQ = await client.query(
            `SELECT * FROM ward_medical_officer_requisitions
             WHERE reference_no = $1 OR reference_no = $2 OR LOWER(SPLIT_PART(reference_no, ' Dated:', 1)) = LOWER($3)
             ORDER BY is_locked DESC, updated_at DESC LIMIT 1`,
            [refNo, lookupRef, cleanLookupPrefix]
          );
          const existing = existingQ.rows[0] || null;
          const prevStatus = existing ? existing.workflow_status || existing.status : 'None';

          // Mandatory Rule: ONE REFERENCE NUMBER = ONE QUOTATION = ONE-TIME FORWARD ONLY.
          // Block any subsequent forward or modification attempt on an already-forwarded quotation.
          if (existing && existing.forwarded_to_pharmacist) {
            await client.query('COMMIT');
            return res.status(409).json({
              alreadyForwarded: true,
              error: 'ALREADY FORWARDED',
              message: 'ALREADY FORWARDED',
              referenceNo: existing.reference_no,
            });
          }

          const reqType = String(body.requirementType || existing?.requirement_type || 'Quotation').trim();
          const wardName = String(body.wardName || existing?.ward_name || 'General Ward').trim();
          const wardCode = String(body.wardCode || extractWardAndTypeFromRef(refNo, 'M1', 'QUOTATION').wardCode || 'M1').trim();
          const doctorName = String(body.doctorName || existing?.doctor_name || 'Ward Medical Officer').trim();
          const category = String(body.category || existing?.category || 'Medicine Procurement').trim();
          const incomingItemsJson =
            typeof body.items === 'string' ? body.items : JSON.stringify(body.items || []);
          const itemsJson =
            existing?.is_locked && existing?.items_json && existing.items_json !== '[]'
              ? existing.items_json
              : incomingItemsJson && incomingItemsJson !== '[]' && incomingItemsJson !== 'null'
              ? incomingItemsJson
              : existing?.items_json || '[]';
          const uploadedFileName =
            body.uploadedFileName !== undefined ? String(body.uploadedFileName) : existing?.uploaded_file_name || '';
          const uploadedFileData =
            body.uploadedFileData !== undefined ? String(body.uploadedFileData) : existing?.uploaded_file_data || '';
          const requirementDate =
            body.requirementDate !== undefined
              ? String(body.requirementDate)
              : existing?.requirement_date || formatNowIstDdMmYyyyTime().slice(0, 10);
          const status = String(body.status || body.workflowStatus || existing?.workflow_status || 'SAVED').trim();
          const statusUpper = status.toUpperCase();
          const isDraftStatus = statusUpper === 'DRAFT' && !existing?.is_locked;
          // Once Save & Lock is completed, permanently lock the reference number and details (never allow unlocking)
          const isLocked = Boolean(existing?.is_locked || (body.isLocked !== undefined ? Boolean(body.isLocked) : !isDraftStatus));
          const forwarded = Boolean(body.forwardedToPharmacist || existing?.forwarded_to_pharmacist);
          const forwardedAt = forwarded
            ? existing?.forwarded_at || formatNowIstDdMmYyyyTime()
            : existing?.forwarded_at || null;

          let allocatedSerial = existing?.global_serial ? Number(existing.global_serial) : 0;

          // SQL Transaction & Unique Constraint Protection:
          // For Quotation: Preserve the user's manually entered Quotation Reference Number (do NOT overwrite with auto-generated number).
          // For Indent: Allocate Permanent Reference Number on Save & Lock / Forward.
          if (!isDraftStatus && (isLocked || forwarded || statusUpper === 'LOCKED' || statusUpper === 'FORWARDED_TO_PHARMACIST' || statusUpper === 'SAVED')) {
            await client.query('LOCK TABLE etender_global_serial_registry IN EXCLUSIVE MODE');

            const cleanExistingRef = existing?.reference_no ? String(existing.reference_no).split(/\s+Dated:/i)[0].trim() : '';
            const cleanIncomingRef = String(refNo).split(/\s+Dated:/i)[0].trim();
            const moduleType = /indent/i.test(reqType) || /\/indent\//i.test(refNo) ? 'INDENT' : 'QUOTATION';

            if (moduleType === 'QUOTATION') {
              // Manual Reference Number System for Quotation: keep exact manual reference number
              const effectiveCleanRef = existing?.is_locked && cleanExistingRef ? cleanExistingRef : cleanIncomingRef;
              const datePart = String(requirementDate || '').replace(/\//g, '-');
              refNo = existing?.is_locked && existing?.reference_no
                ? existing.reference_no
                : datePart && !/\bDated:/i.test(refNo)
                ? `${effectiveCleanRef} Dated:${datePart}`
                : refNo;
              allocatedSerial = Number(existing?.global_serial) || extractGlobalSerialFromRef(effectiveCleanRef) || 0;
            } else {
              const isExistingPermanent = cleanExistingRef.startsWith('R.No:') && !/^TEMP-/i.test(cleanExistingRef);
              const isIncomingPermanent = cleanIncomingRef.startsWith('R.No:') && !/^TEMP-/i.test(cleanIncomingRef);

              if (isExistingPermanent && existing?.is_locked) {
                refNo = existing.reference_no;
                allocatedSerial = Number(existing.global_serial) || extractGlobalSerialFromRef(cleanExistingRef);
              } else {
                const year = new Date().getFullYear();
                const state = await computeDatabaseMaxGlobalSerial(client);
                const reqSerial = isIncomingPermanent ? extractGlobalSerialFromRef(cleanIncomingRef) : 0;

                let existingRegRow = null;
                if (isIncomingPermanent) {
                  const regCheck = await client.query(
                    `SELECT * FROM etender_global_serial_registry WHERE LOWER(reference_no) = LOWER($1) LIMIT 1`,
                    [cleanIncomingRef]
                  );
                  existingRegRow = regCheck.rows[0] || null;
                }

                if (existingRegRow && existing && String(existing.reference_no).startsWith(cleanIncomingRef)) {
                  allocatedSerial = Number(existingRegRow.global_serial);
                } else if (reqSerial > 0 && !state.usedSerials.includes(reqSerial) && reqSerial >= state.maxSerial) {
                  allocatedSerial = reqSerial;
                  await client.query(`SELECT setval('etender_global_serial_seq', $1, true)`, [allocatedSerial]);
                } else {
                  const seqRes = await client.query(`SELECT nextval('etender_global_serial_seq') AS next_val`);
                  const candidate = Number(seqRes.rows[0]?.next_val || 1);
                  allocatedSerial = Math.max(candidate, state.maxSerial + 1);
                  if (allocatedSerial > candidate) {
                    await client.query(`SELECT setval('etender_global_serial_seq', $1, true)`, [allocatedSerial]);
                  }
                }

                const paddedSerial = String(allocatedSerial).padStart(3, '0');
                const cleanPermanentRef = `R.No:${paddedSerial}/Indent/${wardCode}/${year}`;
                const datePart = String(requirementDate || '').replace(/\//g, '-');
                refNo = datePart ? `${cleanPermanentRef} Dated:${datePart}` : cleanPermanentRef;

                await client.query(
                  `INSERT INTO etender_global_serial_registry
                    (global_serial, reference_no, module_type, ward_code, year, record_id, status, allocated_by, created_at, updated_at)
                   VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW(), NOW())
                   ON CONFLICT (global_serial) DO UPDATE SET
                     status = EXCLUDED.status,
                     updated_at = NOW()`,
                  [
                    allocatedSerial,
                    cleanPermanentRef,
                    moduleType,
                    wardCode,
                    year,
                    body.recordId ? String(body.recordId) : existing ? String(existing.id) : null,
                    forwarded ? 'FORWARDED_TO_PHARMACIST' : 'LOCKED',
                    doctorName,
                  ]
                );
              }
            }

            // If upgrading from a Temporary Draft Reference Number (e.g. Temp-0001), remove any separate Temp row
            if (previousTempRefNo && previousTempRefNo !== refNo && /^TEMP-/i.test(previousTempRefNo)) {
              await client.query(
                `DELETE FROM ward_medical_officer_requisitions WHERE reference_no = $1 AND reference_no <> $2 AND is_locked = FALSE`,
                [previousTempRefNo, refNo]
              );
            }
          }

          const fullPayloadJson =
            body.fullPayload !== undefined
              ? typeof body.fullPayload === 'string'
                ? body.fullPayload
                : JSON.stringify(body.fullPayload)
              : existing?.full_payload_json || null;

          const upsertQ = await client.query(
            `INSERT INTO ward_medical_officer_requisitions
              (reference_no, requirement_type, ward_name, doctor_name, category, items_json,
               uploaded_file_name, uploaded_file_data, requirement_date, is_locked, full_payload_json,
               workflow_status, forwarded_to_pharmacist, forwarded_at, global_serial, created_at, updated_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,NOW(),NOW())
             ON CONFLICT (reference_no) DO UPDATE SET
               requirement_type = EXCLUDED.requirement_type,
               ward_name = EXCLUDED.ward_name,
               doctor_name = EXCLUDED.doctor_name,
               category = EXCLUDED.category,
               items_json = EXCLUDED.items_json,
               uploaded_file_name = EXCLUDED.uploaded_file_name,
               uploaded_file_data = EXCLUDED.uploaded_file_data,
               requirement_date = EXCLUDED.requirement_date,
               is_locked = EXCLUDED.is_locked,
               full_payload_json = EXCLUDED.full_payload_json,
               workflow_status = EXCLUDED.workflow_status,
               forwarded_to_pharmacist = EXCLUDED.forwarded_to_pharmacist,
               forwarded_at = EXCLUDED.forwarded_at,
               global_serial = COALESCE(EXCLUDED.global_serial, ward_medical_officer_requisitions.global_serial),
               updated_at = NOW()
             RETURNING *`,
            [
              refNo,
              reqType,
              wardName,
              doctorName,
              category,
              itemsJson,
              uploadedFileName,
              uploadedFileData,
              requirementDate,
              isLocked,
              fullPayloadJson,
              status,
              forwarded,
              forwardedAt,
              allocatedSerial > 0 ? allocatedSerial : null,
            ]
          );
          const saved = upsertQ.rows[0];

          if (!body.skipAudit) {
            const actType = String(
              body.actionType ||
                body.action ||
                (forwarded ? 'Save & Forward to Chief Pharmacist' : isLocked ? 'Save & Lock' : 'Save Draft')
            );
            await appendAuditRecord(client, {
              referenceNo: refNo,
              userName: doctorName,
              userRole: 'Ward Medical Officer',
              actionType: actType,
              previousData: `Previous Ref: ${previousTempRefNo || rawRefNo} | Status: ${prevStatus}`,
              updatedData: `Ref: ${refNo} | Ward: ${wardName} | Category: ${category} | Status: ${status}`,
              remarks: String(body.remarks || 'WMO Requisition saved in SQL'),
              status,
            });
          }

          await client.query('COMMIT');

          return res.status(200).json({
            id: saved.id,
            referenceNo: saved.reference_no,
            cleanReferenceNo: String(saved.reference_no || '').split(/\s+Dated:/i)[0].trim(),
            globalSerial: saved.global_serial ? Number(saved.global_serial) : allocatedSerial || null,
            paddedSerial:
              saved.global_serial || allocatedSerial
                ? String(saved.global_serial || allocatedSerial).padStart(3, '0')
                : null,
            isLocked: Boolean(saved.is_locked),
            status: saved.workflow_status,
            forwardedToPharmacist: Boolean(saved.forwarded_to_pharmacist),
            savedAt: formatNowIstDdMmYyyyTime(),
          });
        } catch (txErr) {
          try {
            await client.query('ROLLBACK');
          } catch {}
          throw txErr;
        } finally {
          client.release();
        }
      }
    }

    // 3. Ward Medical Officer Name Update (`wmo-doctor-name`)
    if (route === 'wmo-doctor-name' && req.method === 'POST') {
      const refNo = String(body.referenceNo || 'WMO-PROFILE').trim();
      const wardName = String(body.wardName || 'General Ward').trim();
      const previousDoctorName = String(body.previousDoctorName || 'None').trim();
      const newDoctorName = String(body.doctorName || 'Ward Medical Officer').trim();

      await db.query(
        `UPDATE ward_medical_officer_requisitions SET doctor_name = $2, updated_at = NOW() WHERE reference_no = $1`,
        [refNo, newDoctorName]
      );
      await db.query(
        `UPDATE etender_requirements SET doctor_name = $2, updated_at = NOW() WHERE original_requirement_ref_no = $1 OR requirement_id = $1`,
        [refNo, newDoctorName]
      );

      await appendAuditRecord(db, {
        referenceNo: refNo,
        userName: newDoctorName,
        userRole: 'Ward Medical Officer',
        actionType: 'Ward Medical Officer Name Update',
        previousData: `Doctor Name: ${previousDoctorName} (Ward: ${wardName})`,
        updatedData: `Doctor Name: ${newDoctorName} (Ward: ${wardName})`,
        remarks: `Ward Medical Officer Name updated and saved in SQL database for ${wardName}`,
        status: 'Updated & Saved',
      });

      return res.status(200).json({
        success: true,
        referenceNo: refNo,
        wardName,
        doctorName: newDoctorName,
        updatedAt: formatNowIstDdMmYyyyTime(),
      });
    }

    // 3b. WMO Custom Metadata (`wmo-metadata`: Custom Wards ("Other"), Category/Requirement Titles, Custom Units)
    if (route === 'wmo-metadata') {
      if (req.method === 'GET') {
        const q = await db.query(`SELECT meta_key, meta_value_json, updated_by, updated_at FROM wmo_custom_metadata`);
        const result = {
          customWards: [],
          customCategories: null,
          customUnits: [],
        };
        for (const r of q.rows) {
          const parsed = safeJsonParse(r.meta_value_json, null);
          if (r.meta_key === 'customWards' && Array.isArray(parsed)) {
            result.customWards = parsed;
          } else if (r.meta_key === 'customCategories' && Array.isArray(parsed)) {
            result.customCategories = parsed;
          } else if (r.meta_key === 'customUnits' && Array.isArray(parsed)) {
            result.customUnits = parsed;
          } else if (r.meta_key) {
            result[r.meta_key] = parsed;
          }
        }
        return res.status(200).json(result);
      }

      if (req.method === 'POST') {
        const metaKey = String(body.metaKey || 'customMetadata').trim();
        const metaValueJson =
          typeof body.metaValue === 'string' ? body.metaValue : JSON.stringify(body.metaValue ?? []);
        const userName = String(body.userName || 'Ward Medical Officer').trim();
        const userRole = String(body.userRole || 'Ward Medical Officer').trim();
        const referenceNo = String(body.referenceNo || 'WMO-MASTER').trim();

        await db.query(
          `INSERT INTO wmo_custom_metadata (meta_key, meta_value_json, updated_by, updated_at)
           VALUES ($1, $2, $3, NOW())
           ON CONFLICT (meta_key) DO UPDATE
           SET meta_value_json = EXCLUDED.meta_value_json,
               updated_by = EXCLUDED.updated_by,
               updated_at = NOW()`,
          [metaKey, metaValueJson, userName]
        );

        if (!body.skipAudit) {
          await appendAuditRecord(db, {
            referenceNo,
            userName,
            userRole,
            actionType: body.actionType || body.action || `Metadata Update (${metaKey})`,
            previousData: body.previousData || 'Previous List',
            updatedData: body.updatedData || metaValueJson,
            remarks: body.remarks || `Saved ${metaKey} permanently in SQL database`,
            status: body.status || 'Saved in SQL',
          });
        }

        return res.status(200).json({
          success: true,
          metaKey,
          metaValue: safeJsonParse(metaValueJson, []),
          savedAt: formatNowIstDdMmYyyyTime(),
        });
      }
    }

    // 4. E-Tender Requirements (`etender_requirements`)
    if (route === 'etender-requirements') {
      if (req.method === 'GET') {
        const q = await db.query(
          `SELECT * FROM etender_requirements
           WHERE UPPER(COALESCE(workflow_status, '')) NOT IN ('CANCELLED', 'REJECTED_DELETED')
           ORDER BY updated_at DESC, id DESC LIMIT 500`
        );
        return res.status(200).json(q.rows.map(formatRequirementRow));
      }

      if (req.method === 'POST') {
        const client = await db.connect();
        try {
          await client.query('BEGIN');

          const reqId = String(body.requirementId || `tnd-${Date.now()}`).trim();
          const origRef = String(body.originalRequirementRefNo || reqId).trim();
          const existingQ = await client.query(
            `SELECT * FROM etender_requirements
             WHERE requirement_id = $1
                OR original_requirement_ref_no = $2
                OR LOWER(SPLIT_PART(original_requirement_ref_no, ' Dated:', 1)) = LOWER(SPLIT_PART($2, ' Dated:', 1))
             FOR UPDATE
             LIMIT 1`,
            [reqId, origRef]
          );
          const existing = existingQ.rows[0] || null;

          const wardName = String(body.wardName || existing?.ward_name || 'General Ward').trim();
          const doctorName = String(body.doctorName || existing?.doctor_name || 'Duty Medical Officer').trim();
          const category = String(body.category || existing?.category || 'Medicine Procurement').trim();
          const incomingItemsStr =
            typeof body.items === 'string' ? body.items : JSON.stringify(body.items || []);
          const itemDetailsJson =
            incomingItemsStr && incomingItemsStr !== '[]' && incomingItemsStr !== 'null'
              ? incomingItemsStr
              : existing?.item_details_json || '[]';

          const incomingDocsStr =
            typeof body.documents === 'string' ? body.documents : JSON.stringify(body.documents || {});
          const attachedDocumentsJson =
            incomingDocsStr && incomingDocsStr !== '{}' && incomingDocsStr !== 'null'
              ? incomingDocsStr
              : existing?.attached_documents_json || '{}';

          const docsObj = safeJsonParse(attachedDocumentsJson, {});
          const cpForwarded =
            body.chiefPharmacistForwarded !== undefined
              ? Boolean(body.chiefPharmacistForwarded)
              : Boolean(existing?.chief_pharmacist_forwarded);
          const workflowStatus =
            docsObj?.workflowStatus ||
            (cpForwarded ? 'ASSISTANT_PENDING' : existing?.workflow_status || 'WARD_PENDING');
          const isLocked = Boolean(docsObj?.isLocked || docsObj?.isWmoLocked || existing?.is_locked);
          const pharmacistNote =
            body.pharmacistNote ??
            body.remarks ??
            docsObj?.pharmacistNote ??
            docsObj?.remarks ??
            existing?.pharmacist_recommendation ??
            null;

          let saved;
          if (existing) {
            const updQ = await client.query(
              `UPDATE etender_requirements
               SET original_requirement_ref_no = $2,
                   ward_name = $3,
                   doctor_name = $4,
                   category = $5,
                   item_details_json = $6,
                   attached_documents_json = $7,
                   chief_pharmacist_forwarded = $8,
                   workflow_status = $9,
                   is_locked = $10,
                   pharmacist_recommendation = COALESCE($11, pharmacist_recommendation),
                   updated_at = NOW()
               WHERE id = $1
               RETURNING *`,
              [
                existing.id,
                origRef,
                wardName,
                doctorName,
                category,
                itemDetailsJson,
                attachedDocumentsJson,
                cpForwarded,
                workflowStatus,
                isLocked,
                pharmacistNote,
              ]
            );
            saved = updQ.rows[0];
          } else {
            const insQ = await client.query(
              `INSERT INTO etender_requirements
                (requirement_id, original_requirement_ref_no, ward_name, doctor_name, category,
                 item_details_json, attached_documents_json, chief_pharmacist_forwarded, workflow_status, is_locked, pharmacist_recommendation, created_at, updated_at)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,NOW(),NOW())
               RETURNING *`,
              [
                reqId,
                origRef,
                wardName,
                doctorName,
                category,
                itemDetailsJson,
                attachedDocumentsJson,
                cpForwarded,
                workflowStatus,
                isLocked,
                pharmacistNote,
              ]
            );
            saved = insQ.rows[0];
          }

          const parsedReqSer = await registerReferenceInGlobalRegistry(client, {
            referenceNo: origRef,
            recordId: reqId,
            wardCode: body.wardCode || wardName,
            moduleType: /\/indent\//i.test(origRef) ? 'INDENT' : 'QUOTATION',
            status: workflowStatus,
            allocatedBy: doctorName,
          });
          if (parsedReqSer > 0) {
            await safeExec(
              client,
              `UPDATE etender_requirements SET global_serial = $2 WHERE id = $1 AND global_serial IS NULL`,
              [saved.id, parsedReqSer]
            );
          }

          // Always synchronize items_json, full_payload_json, and workflow_status in ward_medical_officer_requisitions so both tables stay 100% consistent across all computers
          await safeExec(
            client,
            `UPDATE ward_medical_officer_requisitions
             SET workflow_status = CASE WHEN $2 = TRUE THEN $3 ELSE workflow_status END,
                 forwarded_to_pharmacist = TRUE,
                 items_json = COALESCE($4, items_json),
                 full_payload_json = COALESCE($5, full_payload_json),
                 remarks = COALESCE($6, remarks),
                 updated_at = NOW()
             WHERE LOWER(SPLIT_PART(reference_no, ' Dated:', 1)) = LOWER(SPLIT_PART($1, ' Dated:', 1))`,
            [origRef, cpForwarded, workflowStatus, itemDetailsJson, attachedDocumentsJson, pharmacistNote]
          );

          await client.query('COMMIT');
          return res.status(200).json(formatRequirementRow(saved));
        } catch (txErr) {
          try {
            await client.query('ROLLBACK');
          } catch {}
          throw txErr;
        } finally {
          client.release();
        }
      }
    }

    // 5. Workflow Transition & Forward to Assistant
    if ((route === 'workflow-transition' || route === 'forward-to-assistant') && req.method === 'POST') {
      const reqId = String(req.query?.id || body.requirementId || '').trim();
      const origRef = String(body.originalRequirementRefNo || reqId).trim();
      const targetStage =
        route === 'forward-to-assistant'
          ? 'ASSISTANT_PENDING'
          : String(body.targetStage || 'PHARMACIST_PENDING').trim();

      const existingQ = await db.query(
        `SELECT * FROM etender_requirements WHERE requirement_id = $1 OR original_requirement_ref_no = $2 OR LOWER(SPLIT_PART(original_requirement_ref_no, ' Dated:', 1)) = LOWER(SPLIT_PART($2, ' Dated:', 1)) LIMIT 1`,
        [reqId, origRef]
      );
      const existing = existingQ.rows[0] || null;
      const cpForwarded =
        targetStage === 'ASSISTANT_PENDING' ||
        targetStage === 'QUOTATION_CALL' ||
        targetStage === 'SUPERINTENDENT_PENDING' ||
        targetStage === 'JAO_PENDING' ||
        targetStage === 'APPROVED' ||
        Boolean(existing?.chief_pharmacist_forwarded);

      if (existing) {
        await db.query(
          `UPDATE etender_requirements
           SET workflow_status = $2,
               chief_pharmacist_forwarded = $3,
               pharmacist_recommendation = COALESCE($4, pharmacist_recommendation),
               updated_at = NOW()
           WHERE id = $1`,
          [existing.id, targetStage, cpForwarded, body.remarks || body.pharmacistRecommendation || null]
        );
      }

      if (cpForwarded && origRef) {
        await safeExec(
          db,
          `UPDATE ward_medical_officer_requisitions
           SET workflow_status = $2,
               forwarded_to_pharmacist = TRUE,
               updated_at = NOW()
           WHERE LOWER(SPLIT_PART(reference_no, ' Dated:', 1)) = LOWER(SPLIT_PART($1, ' Dated:', 1))`,
          [origRef, targetStage === 'QUOTATION_CALL' ? 'ASSISTANT_PENDING' : targetStage]
        );
      }
      return res.status(200).json({ success: true, requirementId: reqId, workflowStatus: targetStage });
    }

    // 6. Chief Pharmacist Verification
    if (route === 'cp-verification' && req.method === 'POST') {
      const refNo = String(body.referenceNo || 'N/A').trim();
      const incomingItemsJson =
        Array.isArray(body.items) && body.items.length > 0 ? JSON.stringify(body.items) : null;
      const isForwarding = Boolean(body.forwardedToAssistant || body.verificationStatus === 'VERIFIED_AND_FORWARDED');
      const nextWfStatus = isForwarding ? 'ASSISTANT_PENDING' : 'PHARMACIST_PENDING';

      await safeExec(
        db,
        `UPDATE ward_medical_officer_requisitions
         SET workflow_status = CASE WHEN $2 = TRUE THEN 'ASSISTANT_PENDING' ELSE workflow_status END,
             forwarded_to_pharmacist = TRUE,
             items_json = COALESCE($3, items_json),
             remarks = COALESCE($4, remarks),
             updated_at = NOW()
         WHERE LOWER(SPLIT_PART(reference_no, ' Dated:', 1)) = LOWER(SPLIT_PART($1, ' Dated:', 1))`,
        [refNo, isForwarding, incomingItemsJson, body.recommendation || null]
      );
      await safeExec(
        db,
        `UPDATE etender_requirements
         SET workflow_status = CASE WHEN $2 = TRUE THEN 'ASSISTANT_PENDING' ELSE workflow_status END,
             chief_pharmacist_forwarded = CASE WHEN $2 = TRUE THEN TRUE ELSE chief_pharmacist_forwarded END,
             item_details_json = COALESCE($3, item_details_json),
             pharmacist_recommendation = COALESCE($4, pharmacist_recommendation),
             updated_at = NOW()
         WHERE LOWER(SPLIT_PART(original_requirement_ref_no, ' Dated:', 1)) = LOWER(SPLIT_PART($1, ' Dated:', 1))`,
        [refNo, isForwarding, incomingItemsJson, body.recommendation || null]
      );
      await appendAuditRecord(db, {
        referenceNo: refNo,
        userName: body.verifiedBy || 'Chief Pharmacist',
        userRole: 'Chief Pharmacist',
        actionType: body.action || 'Approval / Rejection / Return',
        previousData: 'Status: PENDING_PHARMACIST',
        updatedData: `Status: ${body.verificationStatus || nextWfStatus}`,
        remarks: body.recommendation || 'Verified by Chief Pharmacist',
        status: body.verificationStatus || nextWfStatus,
      });
      return res.status(200).json({ success: true, referenceNo: refNo, workflowStatus: nextWfStatus });
    }

    // Helper: Upsert items into approved_rate_master while preserving 4-digit permanent drug_code per item_name
    const upsertApprovedRateItemsIntoMaster = async (
      incomingItems,
      defaultRef = '',
      defaultQuotePeriod = 'Q1 – April to June'
    ) => {
      if (!Array.isArray(incomingItems) || incomingItems.length === 0) return;
      const existingQ = await db.query(`SELECT drug_code, item_name FROM approved_rate_master ORDER BY id ASC`);
      const drugCodeMap = new Map();
      let maxNum = 0;
      for (const r of existingQ.rows) {
        const n = parseInt(String(r.drug_code || '0').replace(/\D/g, ''), 10) || 0;
        if (n > maxNum) maxNum = n;
        const normItem = String(r.item_name || '').trim().toLowerCase();
        if (normItem && n > 0 && !drugCodeMap.has(normItem)) {
          drugCodeMap.set(normItem, String(n).padStart(4, '0'));
        }
      }

      for (const item of incomingItems) {
        if (!item || !item.itemName) continue;
        const itemName = String(item.itemName).trim();
        const normItem = itemName.toLowerCase();
        const rate = Number(item.approvedRate ?? item.lowestRate ?? 0);
        const companyName = String(
          item.companyName || item.selectedCompanyName || item.approvedCompany || ''
        ).trim();
        if (rate <= 0 || !companyName || companyName === '—') continue;

        const refNo = String(item.referenceNo || defaultRef || 'R.No.001/Quotation/2026')
          .split(/\s+Dated:/i)[0]
          .trim();
        let drugCode = drugCodeMap.get(normItem);
        if (!drugCode) {
          const incomingNum = parseInt(String(item.drugCode || '0').replace(/\D/g, ''), 10) || 0;
          if (incomingNum > 0) {
            drugCode = String(incomingNum).padStart(4, '0');
            if (incomingNum > maxNum) maxNum = incomingNum;
          } else {
            maxNum += 1;
            drugCode = String(maxNum).padStart(4, '0');
          }
          drugCodeMap.set(normItem, drugCode);
        }

        await db.query(
          `INSERT INTO approved_rate_master
            (drug_code, item_name, unit, approved_rate, company_name, quote_period, reference_no, category, tender_mode, created_at, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,NOW(),NOW())
           ON CONFLICT (reference_no, item_name) DO UPDATE SET
             drug_code = EXCLUDED.drug_code,
             unit = EXCLUDED.unit,
             approved_rate = EXCLUDED.approved_rate,
             company_name = EXCLUDED.company_name,
             quote_period = EXCLUDED.quote_period,
             category = EXCLUDED.category,
             tender_mode = EXCLUDED.tender_mode,
             updated_at = NOW()`,
          [
            drugCode,
            itemName,
            String(item.unit || 'Nos').trim(),
            rate,
            companyName,
            String(item.quotePeriod || defaultQuotePeriod || 'Q1 – April to June').trim(),
            refNo,
            String(item.category || 'MEDICINES').trim(),
            String(item.tenderMode || 'Manual Tender').trim(),
          ]
        );
      }
    };

    // 7. Tender Assistant Comparative Files (`tender_assistant_comparative_files`)
    if (route === 'ta-file') {
      if (req.method === 'GET') {
        const refFilter = String(req.query?.referenceNo || '').trim();
        const q = refFilter
          ? await db.query(
              `SELECT * FROM tender_assistant_comparative_files
               WHERE LOWER(reference_no) = LOWER($1)
                 AND UPPER(COALESCE(workflow_status, '')) NOT IN ('CANCELLED', 'REJECTED_DELETED')
               ORDER BY saved_at DESC, id DESC`,
              [refFilter]
            )
          : await db.query(
              `SELECT * FROM tender_assistant_comparative_files
               WHERE UPPER(COALESCE(workflow_status, '')) NOT IN ('CANCELLED', 'REJECTED_DELETED')
               ORDER BY saved_at DESC, id DESC LIMIT 500`
            );
        return res.status(200).json(
          q.rows.map((r) => ({
            id: r.id,
            referenceNo: r.reference_no,
            reference_no: r.reference_no,
            wardName: r.ward_name,
            ward_name: r.ward_name,
            financialYear: r.financial_year,
            quotationPeriod: r.quotation_period,
            periodFromDate: r.period_from_date,
            periodToDate: r.period_to_date,
            quotationCallDate: r.quotation_call_date,
            lastDateForReceipt: r.last_date_for_receipt,
            comparativeStatementDate: r.comparative_statement_date,
            tenderOpenDate: r.tender_open_date,
            companies: safeJsonParse(r.companies_json, []),
            items: safeJsonParse(r.items_json, []),
            lockStatus: Boolean(r.lock_status),
            hiddenStatus: Boolean(r.hidden_status),
            workflowStatus: r.workflow_status,
            workflow_status: r.workflow_status,
            savedBy: r.saved_by,
            savedAt: r.saved_at,
            remarks: r.remarks,
          }))
        );
      }

      if (req.method === 'POST') {
        const refNo = String(body.referenceNo || 'N/A').split(/\s+Dated:/i)[0].trim();
        const companiesJson =
          typeof body.companies === 'string' ? body.companies : JSON.stringify(body.companies || []);
        const itemsJson = typeof body.items === 'string' ? body.items : JSON.stringify(body.items || []);
        const wfStatus = String(body.workflowStatus || body.workflowStage || 'SAVED').trim();

        await db.query(
          `INSERT INTO tender_assistant_comparative_files
            (reference_no, ward_name, financial_year, quotation_period, period_from_date, period_to_date,
             quotation_call_date, last_date_for_receipt, comparative_statement_date, tender_open_date,
             companies_json, items_json, lock_status, hidden_status, workflow_status, saved_by, saved_at, remarks)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,NOW(),$17)
           ON CONFLICT (reference_no) DO UPDATE SET
             ward_name = EXCLUDED.ward_name,
             financial_year = EXCLUDED.financial_year,
             quotation_period = EXCLUDED.quotation_period,
             period_from_date = EXCLUDED.period_from_date,
             period_to_date = EXCLUDED.period_to_date,
             quotation_call_date = EXCLUDED.quotation_call_date,
             last_date_for_receipt = EXCLUDED.last_date_for_receipt,
             comparative_statement_date = EXCLUDED.comparative_statement_date,
             tender_open_date = EXCLUDED.tender_open_date,
             companies_json = EXCLUDED.companies_json,
             items_json = EXCLUDED.items_json,
             lock_status = EXCLUDED.lock_status,
             hidden_status = EXCLUDED.hidden_status,
             workflow_status = EXCLUDED.workflow_status,
             saved_by = EXCLUDED.saved_by,
             saved_at = NOW(),
             remarks = EXCLUDED.remarks`,
          [
            refNo,
            body.wardName || 'General Ward',
            body.financialYear || '2026-2027',
            body.quotationPeriod || 'Q1 – April to June',
            body.periodFromDate || '',
            body.periodToDate || '',
            body.quotationCallDate || '',
            body.lastDateForReceipt || '',
            body.comparativeStatementDate || '',
            body.tenderOpenDate || '',
            companiesJson,
            itemsJson,
            Boolean(body.lockStatus),
            Boolean(body.hiddenStatus),
            wfStatus,
            body.savedBy || body.userName || 'Tender Assistant',
            body.remarks || '',
          ]
        );

        // If approved, automatically sync items into approved_rate_master
        if (wfStatus.toUpperCase() === 'APPROVED') {
          const parsedItems = safeJsonParse(itemsJson, []);
          await upsertApprovedRateItemsIntoMaster(
            parsedItems,
            refNo,
            body.quotationPeriod || 'Q1 – April to June'
          );
        }

        await appendAuditRecord(db, {
          referenceNo: refNo,
          userName: body.savedBy || body.userName || 'Tender Assistant',
          userRole: body.userRole || 'Tender Assistant',
          actionType: body.action || 'Status Changes',
          previousData: 'Previous Stage',
          updatedData: `Workflow Stage: ${wfStatus}`,
          remarks: body.remarks || 'Updated by Tender Assistant',
          status: wfStatus || 'Updated',
        });
        return res.status(200).json({ success: true, referenceNo: refNo });
      }
    }

    // 8. Approved Rate Master Database (`approved_rate_master`)
    if (route === 'approved-rates') {
      if (req.method === 'GET') {
        // Auto-backfill any approved comparative files from tender_assistant_comparative_files
        try {
          const taQ = await db.query(
            `SELECT reference_no, quotation_period, items_json FROM tender_assistant_comparative_files WHERE UPPER(workflow_status) = 'APPROVED'`
          );
          for (const tr of taQ.rows) {
            const tItems = safeJsonParse(tr.items_json, []);
            if (Array.isArray(tItems) && tItems.length > 0) {
              await upsertApprovedRateItemsIntoMaster(
                tItems,
                tr.reference_no,
                tr.quotation_period || 'Q1 – April to June'
              );
            }
          }
        } catch (backfillErr) {
          console.warn('Backfill from comparative files warning:', backfillErr.message);
        }

        const refFilter = String(req.query?.referenceNo || '').trim();
        const q = refFilter
          ? await db.query(
              `SELECT * FROM approved_rate_master WHERE LOWER(reference_no) = LOWER($1) ORDER BY id ASC`,
              [refFilter]
            )
          : await db.query(`SELECT * FROM approved_rate_master ORDER BY id ASC`);
        return res.status(200).json(
          q.rows.map((r, idx) => ({
            id: r.id,
            slNo: idx + 1,
            drugCode: r.drug_code,
            itemName: r.item_name,
            unit: r.unit || 'Nos',
            approvedRate: Number(r.approved_rate),
            companyName: r.company_name,
            quotePeriod: r.quote_period,
            referenceNo: r.reference_no,
            category: r.category || 'MEDICINES',
            tenderMode: r.tender_mode || 'Manual Tender',
            createdAt: r.created_at,
            updatedAt: r.updated_at,
          }))
        );
      }

      if (req.method === 'POST') {
        const incomingItems = Array.isArray(body.items) ? body.items : [];
        const defaultRef = String(body.referenceNo || '').split(/\s+Dated:/i)[0].trim();
        await upsertApprovedRateItemsIntoMaster(incomingItems, defaultRef, body.quotePeriod || 'Q1 – April to June');

        const allQ = await db.query(`SELECT * FROM approved_rate_master ORDER BY id ASC`);
        return res.status(200).json({
          success: true,
          items: allQ.rows.map((r, idx) => ({
            id: r.id,
            slNo: idx + 1,
            drugCode: r.drug_code,
            itemName: r.item_name,
            unit: r.unit || 'Nos',
            approvedRate: Number(r.approved_rate),
            companyName: r.company_name,
            quotePeriod: r.quote_period,
            referenceNo: r.reference_no,
            category: r.category || 'MEDICINES',
            tenderMode: r.tender_mode || 'Manual Tender',
          })),
        });
      }
    }

    // 9. Quotation Date Settings (`quotation_date_settings` & `quotation_references`)
    if (route === 'quotation-date-settings') {
      if (req.method === 'GET') {
        const q = await db.query(
          `SELECT * FROM quotation_date_settings
           WHERE UPPER(COALESCE(save_status, '')) NOT IN ('CANCELLED', 'REJECTED_DELETED')
           ORDER BY id DESC LIMIT 500`
        );
        return res.status(200).json(
          q.rows.map((r) => {
            const pFrom = r.quotation_period_from || r.period_from_date || '';
            const pTo = r.quotation_period_to || r.period_to_date || '';
            const lastDate = r.quotation_last_date || r.last_date_for_receipt || '';
            const periodDisp = buildQuotationPeriodDisplayServer({
              quotationPeriod: r.quotation_period,
              financialYear: r.financial_year,
              periodFromDate: pFrom,
              periodToDate: pTo,
              explicitDisplay: r.quotation_period_display,
            });
            return {
              id: r.id,
              referenceNo: r.reference_no,
              wardId: r.ward_id,
              wardName: r.ward_name,
              financialYear: r.financial_year,
              quotationPeriod: r.quotation_period,
              periodFromDate: pFrom,
              periodToDate: pTo,
              quotationPeriodFrom: pFrom,
              quotationPeriodTo: pTo,
              quotationCallDate: r.quotation_call_date || '',
              lastDateForReceipt: lastDate,
              quotationLastDate: lastDate,
              quotationPeriodDisplay: periodDisp,
              comparativeStatementDate: r.comparative_statement_date || '',
              tenderOpenDate: r.tender_open_date || '',
              saveStatus: r.save_status,
              lockStatus: Boolean(r.lock_status),
              hiddenStatus: Boolean(r.hidden_status),
              savedBy: r.saved_by,
              savedDateTime: formatDateTimeCol(r.saved_date_time),
              updatedAt: formatDateTimeCol(r.updated_at || r.saved_date_time),
              remarks: r.remarks,
            };
          })
        );
      }

      if (req.method === 'POST') {
        const refNo = String(body.referenceNo || '').split(/\s+Dated:/i)[0].trim();
        if (!refNo) return res.status(400).json({ error: 'referenceNo required' });
        const pFrom = String(body.periodFromDate || body.quotationPeriodFrom || '').trim() || null;
        const pTo = String(body.periodToDate || body.quotationPeriodTo || '').trim() || null;
        const callDate = String(body.quotationCallDate || '').trim() || null;
        const lastDate = String(body.lastDateForReceipt || body.quotationLastDate || '').trim() || null;
        const compDate = String(body.comparativeStatementDate || '').trim() || null;
        const openDate = String(body.tenderOpenDate || '').trim() || null;
        const periodDisplay = buildQuotationPeriodDisplayServer({
          quotationPeriod: body.quotationPeriod,
          financialYear: body.financialYear,
          periodFromDate: pFrom,
          periodToDate: pTo,
          explicitDisplay: body.quotationPeriodDisplay,
        });

        const existingQ = await db.query(
          `SELECT * FROM quotation_date_settings WHERE LOWER(reference_no) = LOWER($1) LIMIT 1`,
          [refNo]
        );
        const existing = existingQ.rows[0] || null;
        if (existing) {
          await db.query(
            `UPDATE quotation_date_settings
             SET ward_id = COALESCE($2, ward_id),
                 ward_name = COALESCE($3, ward_name),
                 financial_year = COALESCE($4, financial_year),
                 quotation_period = COALESCE($5, quotation_period),
                 period_from_date = COALESCE($6, period_from_date),
                 period_to_date = COALESCE($7, period_to_date),
                 quotation_call_date = COALESCE($8, quotation_call_date),
                 last_date_for_receipt = COALESCE($9, last_date_for_receipt),
                 comparative_statement_date = COALESCE($10, comparative_statement_date),
                 tender_open_date = COALESCE($11, tender_open_date),
                 quotation_period_from = COALESCE($6, quotation_period_from),
                 quotation_period_to = COALESCE($7, quotation_period_to),
                 quotation_last_date = COALESCE($9, quotation_last_date),
                 quotation_period_display = COALESCE($12, quotation_period_display),
                 save_status = COALESCE($13, save_status),
                 lock_status = COALESCE($14, lock_status),
                 hidden_status = COALESCE($15, hidden_status),
                 saved_by = COALESCE($16, saved_by),
                 saved_date_time = NOW(),
                 updated_at = NOW(),
                 remarks = COALESCE($17, remarks)
             WHERE id = $1`,
            [
              existing.id,
              body.wardId || null,
              body.wardName || null,
              body.financialYear || null,
              body.quotationPeriod || null,
              pFrom,
              pTo,
              callDate,
              lastDate,
              compDate,
              openDate,
              periodDisplay,
              body.saveStatus || 'Saved',
              body.lockStatus !== undefined ? Boolean(body.lockStatus) : existing.lock_status,
              body.hiddenStatus !== undefined ? Boolean(body.hiddenStatus) : existing.hidden_status,
              body.savedBy || 'Tender Assistant',
              body.remarks || null,
            ]
          );
        } else {
          await db.query(
            `INSERT INTO quotation_date_settings
              (reference_no, ward_id, ward_name, financial_year, quotation_period,
               period_from_date, period_to_date, quotation_call_date, last_date_for_receipt,
               comparative_statement_date, tender_open_date,
               quotation_period_from, quotation_period_to, quotation_last_date, quotation_period_display,
               save_status, lock_status, hidden_status, saved_by, saved_date_time, updated_at, remarks)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$6,$7,$9,$12,$13,$14,$15,$16,NOW(),NOW(),$17)`,
            [
              refNo,
              body.wardId || 'M1',
              body.wardName || 'Female Ward - 1',
              body.financialYear || '2026-2027',
              body.quotationPeriod || 'Q1 – April to June',
              pFrom,
              pTo,
              callDate,
              lastDate,
              compDate,
              openDate,
              periodDisplay,
              body.saveStatus || 'Saved',
              Boolean(body.lockStatus),
              Boolean(body.hiddenStatus),
              body.savedBy || 'Tender Assistant',
              body.remarks || '',
            ]
          );
        }

        // Mirror to quotation_references table
        await safeExec(
          db,
          `INSERT INTO quotation_references
            (reference_no, subject, ward_name, financial_year, quotation_period_from, quotation_period_to, quotation_last_date, quotation_period_display, created_date, status, created_by, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW())
           ON CONFLICT (reference_no) DO UPDATE SET
             ward_name = COALESCE(EXCLUDED.ward_name, quotation_references.ward_name),
             financial_year = COALESCE(EXCLUDED.financial_year, quotation_references.financial_year),
             quotation_period_from = COALESCE(NULLIF(EXCLUDED.quotation_period_from, ''), quotation_references.quotation_period_from),
             quotation_period_to = COALESCE(NULLIF(EXCLUDED.quotation_period_to, ''), quotation_references.quotation_period_to),
             quotation_last_date = COALESCE(NULLIF(EXCLUDED.quotation_last_date, ''), quotation_references.quotation_last_date),
             quotation_period_display = COALESCE(NULLIF(EXCLUDED.quotation_period_display, ''), quotation_references.quotation_period_display),
             status = COALESCE(EXCLUDED.status, quotation_references.status),
             updated_at = NOW()`,
          [
            refNo,
            body.subject || `Quotation Call - ${refNo}`,
            body.wardName || '',
            body.financialYear || '2026-2027',
            pFrom || '',
            pTo || '',
            lastDate || '',
            periodDisplay || '',
            callDate || formatNowIstDdMmYyyyTime().split(' ')[0],
            body.saveStatus || 'Active',
            body.savedBy || 'Tender Assistant',
          ]
        );

        await createReferenceSnapshotBackupInDb(db, refNo, 'DATE_SETTINGS_SAVED', body.savedBy || 'Tender Assistant');

        return res.status(200).json({
          ...body,
          referenceNo: refNo,
          periodFromDate: pFrom || '',
          periodToDate: pTo || '',
          quotationPeriodFrom: pFrom || '',
          quotationPeriodTo: pTo || '',
          quotationLastDate: lastDate || '',
          lastDateForReceipt: lastDate || '',
          quotationPeriodDisplay: periodDisplay,
          savedDateTime: formatNowIstDdMmYyyyTime(),
        });
      }
    }

    // 10. Quotation Companies (`quotation_company_list`, `quotation_companies`, `quotation_letter_dispatch`)
    if (route === 'quotation-companies') {
      if (req.method === 'GET') {
        const refFilter = String(req.query?.referenceNo || '').split(/\s+Dated:/i)[0].trim();
        const q = refFilter
          ? await db.query(
              `SELECT * FROM quotation_company_list WHERE LOWER(reference_no) = LOWER($1) ORDER BY id ASC`,
              [refFilter]
            )
          : await db.query(`SELECT * FROM quotation_company_list ORDER BY id ASC LIMIT 2000`);

        const dispatchQ = refFilter
          ? await db.query(
              `SELECT * FROM quotation_letter_dispatch WHERE LOWER(reference_no) = LOWER($1) ORDER BY dispatch_id ASC`,
              [refFilter]
            )
          : await db.query(`SELECT * FROM quotation_letter_dispatch ORDER BY dispatch_id ASC LIMIT 2000`);
        const dispatchMap = new Map();
        for (const d of dispatchQ.rows) {
          dispatchMap.set(`${String(d.reference_no || '').toLowerCase()}::${String(d.company_id || '').toLowerCase()}`, d);
          if (d.company_name) {
            dispatchMap.set(`${String(d.reference_no || '').toLowerCase()}::name::${String(d.company_name || '').trim().toLowerCase()}`, d);
          }
        }

        // Guarantee unique company_id per company within each reference_no
        const usedIdsByRef = new Map();
        return res.status(200).json(
          q.rows.map((r, rowIdx) => {
            const refKey = String(r.reference_no || '').toLowerCase();
            if (!usedIdsByRef.has(refKey)) usedIdsByRef.set(refKey, new Set());
            const refSet = usedIdsByRef.get(refKey);
            let compId = String(r.company_id || '').trim();
            if (!compId || refSet.has(compId.toLowerCase())) {
              let seq = refSet.size + 1;
              while (refSet.has(`comp-${String(seq).padStart(3, '0')}`)) seq += 1;
              compId = `COMP-${String(seq).padStart(3, '0')}`;
            }
            refSet.add(compId.toLowerCase());

            const dMatch =
              dispatchMap.get(`${refKey}::${compId.toLowerCase()}`) ||
              dispatchMap.get(`${refKey}::name::${String(r.company_name || '').trim().toLowerCase()}`) ||
              null;

            const cleanEmail = sanitizeEmailAddressString(r.company_email || dMatch?.email_address || '');
            const letterNum = r.letter_number || dMatch?.letter_number || `${r.reference_no}/${compId}`;
            const genAt = r.generated_at || dMatch?.generated_at || formatDateTimeCol(r.saved_at);
            const dlAt = r.downloaded_at || dMatch?.downloaded_at || '';
            const sentAt = r.sent_at || dMatch?.sent_at || '';
            const emailStatus = r.email_status || dMatch?.email_status || (sentAt ? 'Sent' : 'Pending');
            const dispatchStatus =
              r.dispatch_status ||
              dMatch?.dispatch_status ||
              (sentAt ? 'Dispatched' : dlAt ? 'Downloaded' : genAt ? 'Letter Generated' : 'Registered');
            const pdfPath =
              r.pdf_file_path ||
              dMatch?.pdf_file_path ||
              `/quotations/${String(r.reference_no || '').replace(/[^a-zA-Z0-9_-]/g, '_')}/${compId}_${String(r.company_name || '').replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;

            return {
              dbRowId: r.id,
              id: compId,
              companyId: compId,
              referenceNo: r.reference_no,
              companySlotLabel: r.company_slot_label || `Company ${refSet.size}`,
              label: r.company_slot_label || `Company ${refSet.size}`,
              companyName: r.company_name,
              name: r.company_name,
              companyAddress: r.company_address,
              address: r.company_address,
              companyEmail: cleanEmail,
              email: cleanEmail,
              gstin: r.company_gstin || '',
              pan: r.company_pan || '',
              phone: r.company_phone || '',
              wardName: r.ward_name,
              financialYear: r.financial_year,
              quotationPeriod: r.quotation_period,
              letterNumber: letterNum,
              generatedAt: genAt,
              downloadedAt: dlAt,
              sentAt,
              emailStatus,
              dispatchStatus,
              pdfFilePath: pdfPath,
              errorMessage: r.error_message || dMatch?.error_message || '',
              retryCount: Number(r.retry_count || dMatch?.retry_count || 0),
              enclosureSnapshot: safeJsonParse(r.enclosure_snapshot_json || dMatch?.enclosure_snapshot_json, null),
            };
          })
        );
      }

      if (req.method === 'POST') {
        const refNo = String(body.referenceNo || '').split(/\s+Dated:/i)[0].trim();
        const companies = Array.isArray(body.companies) ? body.companies : [];
        const savedCompanies = [];
        if (refNo && companies.length > 0) {
          // Preserve existing dispatch metadata before replacing rows
          const prevQ = await db.query(
            `SELECT * FROM quotation_company_list WHERE LOWER(reference_no) = LOWER($1) ORDER BY id ASC`,
            [refNo]
          );
          const prevByName = new Map();
          const prevById = new Map();
          for (const pr of prevQ.rows) {
            if (pr.company_name) prevByName.set(String(pr.company_name).trim().toLowerCase(), pr);
            if (pr.company_id) prevById.set(String(pr.company_id).trim().toLowerCase(), pr);
          }

          await db.query(`DELETE FROM quotation_company_list WHERE LOWER(reference_no) = LOWER($1)`, [refNo]);
          const usedIds = new Set();

          for (let i = 0; i < companies.length; i += 1) {
            const c = companies[i] || {};
            const compName = String(c.name || c.companyName || '').trim();
            if (!compName) continue;

            // Strictly assign sequential or unique COMP-001..COMP-00N without duplicates
            let compId = String(c.companyId || c.id || '').trim();
            if (!compId || usedIds.has(compId.toLowerCase())) {
              let seq = i + 1;
              while (usedIds.has(`comp-${String(seq).padStart(3, '0')}`)) seq += 1;
              compId = `COMP-${String(seq).padStart(3, '0')}`;
            }
            usedIds.add(compId.toLowerCase());

            const prevRow =
              prevByName.get(compName.toLowerCase()) ||
              prevById.get(compId.toLowerCase()) ||
              null;

            const slotLabel = `Company ${savedCompanies.length + 1}`;
            const compAddr = String(c.address || c.companyAddress || prevRow?.company_address || '').trim();
            const compEmail = sanitizeEmailAddressString(c.email || c.companyEmail || prevRow?.company_email || '');
            const compGstin = String(c.gstin || c.companyGstin || prevRow?.company_gstin || '').trim();
            const compPan = String(c.pan || c.companyPan || prevRow?.company_pan || '').trim();
            const compPhone = String(c.phone || c.companyPhone || prevRow?.company_phone || '').trim();
            const letterNum = String(c.letterNumber || prevRow?.letter_number || `${refNo}/${compId}`).trim();
            const genAt = String(c.generatedAt || prevRow?.generated_at || formatNowIstDdMmYyyyTime()).trim();
            const dlAt = String(c.downloadedAt || prevRow?.downloaded_at || '').trim();
            const sentAt = String(c.sentAt || prevRow?.sent_at || '').trim();
            const emailStatus = String(c.emailStatus || prevRow?.email_status || (sentAt ? 'Sent' : 'Pending')).trim();
            const dispatchStatus = String(
              c.dispatchStatus ||
                prevRow?.dispatch_status ||
                (sentAt ? 'Dispatched' : dlAt ? 'Downloaded' : 'Letter Generated')
            ).trim();
            const pdfPath = String(
              c.pdfFilePath ||
                prevRow?.pdf_file_path ||
                `/quotations/${refNo.replace(/[^a-zA-Z0-9_-]/g, '_')}/${compId}_${compName.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`
            ).trim();
            const errMsg = String(c.errorMessage ?? prevRow?.error_message ?? '').trim();
            const retryCnt = Number(c.retryCount ?? prevRow?.retry_count ?? 0);
            const snapshotStr = c.enclosureSnapshot
              ? JSON.stringify(c.enclosureSnapshot)
              : prevRow?.enclosure_snapshot_json || '';

            await db.query(
              `INSERT INTO quotation_company_list
                (reference_no, unique_no, permanent_no, primary_no, company_id, company_slot_label,
                 company_name, company_address, company_email, company_gstin, company_pan, company_phone,
                 ward_name, financial_year, quotation_period,
                 letter_number, pdf_file_path, generated_at, downloaded_at, sent_at,
                 email_status, dispatch_status, error_message, retry_count, enclosure_snapshot_json,
                 saved_by, saved_at)
               VALUES ($1,$1,$1,$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,NOW())`,
              [
                refNo,
                compId,
                slotLabel,
                compName,
                compAddr,
                compEmail,
                compGstin,
                compPan,
                compPhone,
                body.wardName || c.wardName || prevRow?.ward_name || '',
                body.financialYear || c.financialYear || prevRow?.financial_year || '2026-2027',
                body.quotationPeriod || c.quotationPeriod || prevRow?.quotation_period || 'H2 – October to March',
                letterNum,
                pdfPath,
                genAt,
                dlAt,
                sentAt,
                emailStatus,
                dispatchStatus,
                errMsg,
                retryCnt,
                snapshotStr,
                body.savedBy || 'Tender Assistant',
              ]
            );

            // Mirror into quotation_companies
            await safeExec(
              db,
              `INSERT INTO quotation_companies
                (company_id, reference_no, company_slot_label, company_name, company_address, email_address, phone_number, gst_number, pan_number, updated_at)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,NOW())
               ON CONFLICT (reference_no, company_id) DO UPDATE SET
                 company_slot_label = EXCLUDED.company_slot_label,
                 company_name = EXCLUDED.company_name,
                 company_address = EXCLUDED.company_address,
                 email_address = EXCLUDED.email_address,
                 phone_number = COALESCE(NULLIF(EXCLUDED.phone_number, ''), quotation_companies.phone_number),
                 gst_number = COALESCE(NULLIF(EXCLUDED.gst_number, ''), quotation_companies.gst_number),
                 pan_number = COALESCE(NULLIF(EXCLUDED.pan_number, ''), quotation_companies.pan_number),
                 updated_at = NOW()`,
              [compId, refNo, slotLabel, compName, compAddr, compEmail, compPhone, compGstin, compPan]
            );

            // Mirror into quotation_letter_dispatch
            await safeExec(
              db,
              `INSERT INTO quotation_letter_dispatch
                (reference_no, company_id, company_name, company_address, email_address,
                 letter_number, pdf_file_path, generated_at, downloaded_at, email_status,
                 dispatch_status, sent_at, error_message, retry_count, enclosure_snapshot_json, updated_at)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,NOW())
               ON CONFLICT (reference_no, company_id) DO UPDATE SET
                 company_name = EXCLUDED.company_name,
                 company_address = EXCLUDED.company_address,
                 email_address = EXCLUDED.email_address,
                 letter_number = COALESCE(NULLIF(EXCLUDED.letter_number, ''), quotation_letter_dispatch.letter_number),
                 pdf_file_path = COALESCE(NULLIF(EXCLUDED.pdf_file_path, ''), quotation_letter_dispatch.pdf_file_path),
                 generated_at = COALESCE(NULLIF(EXCLUDED.generated_at, ''), quotation_letter_dispatch.generated_at),
                 downloaded_at = COALESCE(NULLIF(EXCLUDED.downloaded_at, ''), quotation_letter_dispatch.downloaded_at),
                 email_status = COALESCE(NULLIF(EXCLUDED.email_status, ''), quotation_letter_dispatch.email_status),
                 dispatch_status = COALESCE(NULLIF(EXCLUDED.dispatch_status, ''), quotation_letter_dispatch.dispatch_status),
                 sent_at = COALESCE(NULLIF(EXCLUDED.sent_at, ''), quotation_letter_dispatch.sent_at),
                 error_message = EXCLUDED.error_message,
                 retry_count = GREATEST(EXCLUDED.retry_count, quotation_letter_dispatch.retry_count),
                 enclosure_snapshot_json = COALESCE(NULLIF(EXCLUDED.enclosure_snapshot_json, ''), quotation_letter_dispatch.enclosure_snapshot_json),
                 updated_at = NOW()`,
              [
                refNo,
                compId,
                compName,
                compAddr,
                compEmail,
                letterNum,
                pdfPath,
                genAt,
                dlAt,
                emailStatus,
                dispatchStatus,
                sentAt,
                errMsg,
                retryCnt,
                snapshotStr,
              ]
            );

            savedCompanies.push({
              id: compId,
              companyId: compId,
              referenceNo: refNo,
              companySlotLabel: slotLabel,
              label: slotLabel,
              companyName: compName,
              name: compName,
              companyAddress: compAddr,
              address: compAddr,
              companyEmail: compEmail,
              email: compEmail,
              gstin: compGstin,
              pan: compPan,
              phone: compPhone,
              letterNumber: letterNum,
              generatedAt: genAt,
              downloadedAt: dlAt,
              sentAt,
              emailStatus,
              dispatchStatus,
              pdfFilePath: pdfPath,
              errorMessage: errMsg,
              retryCount: retryCnt,
            });
          }

          await createReferenceSnapshotBackupInDb(db, refNo, 'COMPANIES_UPDATED', body.savedBy || 'Tender Assistant');
        }
        return res.status(200).json({ success: true, referenceNo: refNo, companies: savedCompanies });
      }
    }

    // 10B. Quotation Letter Dispatch & Immutable Company Snapshot (`quotation_letter_dispatch`)
    if (route === 'quotation-letter-dispatch') {
      if (req.method === 'GET') {
        const refFilter = String(req.query?.referenceNo || '').split(/\s+Dated:/i)[0].trim();
        const q = refFilter
          ? await db.query(
              `SELECT * FROM quotation_letter_dispatch WHERE LOWER(reference_no) = LOWER($1) ORDER BY dispatch_id ASC`,
              [refFilter]
            )
          : await db.query(`SELECT * FROM quotation_letter_dispatch ORDER BY dispatch_id DESC LIMIT 1000`);
        return res.status(200).json(
          q.rows.map((r) => ({
            dispatchId: r.dispatch_id,
            referenceNo: r.reference_no,
            companyId: r.company_id,
            companyName: r.company_name,
            companyAddress: r.company_address,
            emailAddress: r.email_address,
            letterNumber: r.letter_number,
            pdfFilePath: r.pdf_file_path,
            generatedAt: r.generated_at,
            downloadedAt: r.downloaded_at,
            emailStatus: r.email_status,
            dispatchStatus: r.dispatch_status,
            sentAt: r.sent_at,
            errorMessage: r.error_message,
            retryCount: Number(r.retry_count || 0),
            quotationPeriodDisplay: r.quotation_period_display,
            quotationLastDate: r.quotation_last_date,
            enclosureSnapshot: safeJsonParse(r.enclosure_snapshot_json, null),
            updatedAt: formatDateTimeCol(r.updated_at),
          }))
        );
      }

      if (req.method === 'POST') {
        const refNo = String(body.referenceNo || '').split(/\s+Dated:/i)[0].trim();
        const compId = String(body.companyId || '').trim();
        if (!refNo || !compId) {
          return res.status(400).json({ error: 'referenceNo and companyId are required' });
        }
        const nowStr = formatNowIstDdMmYyyyTime();
        const actionType = String(body.actionType || 'GENERATED').toUpperCase();
        const compName = String(body.companyName || '').trim();
        const compAddr = String(body.companyAddress || '').trim();
        const compEmail = sanitizeEmailAddressString(body.emailAddress || body.companyEmail || '');
        const letterNumber = String(body.letterNumber || `${refNo}/${compId}`).trim();
        const pdfFilePath = String(
          body.pdfFilePath ||
            `/quotations/${refNo.replace(/[^a-zA-Z0-9_-]/g, '_')}/${compId}_${compName.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`
        ).trim();
        const generatedAt = String(body.generatedAt || nowStr).trim();
        const downloadedAt = actionType === 'DOWNLOADED' ? String(body.downloadedAt || nowStr).trim() : String(body.downloadedAt || '').trim();
        const sentAt = actionType === 'EMAIL_SENT' ? String(body.sentAt || nowStr).trim() : String(body.sentAt || '').trim();
        const emailStatus =
          actionType === 'EMAIL_SENT'
            ? 'Sent'
            : actionType === 'EMAIL_FAILED'
            ? 'Failed'
            : String(body.emailStatus || '').trim();
        const dispatchStatus =
          actionType === 'EMAIL_SENT'
            ? 'Dispatched'
            : actionType === 'DOWNLOADED'
            ? 'Downloaded'
            : String(body.dispatchStatus || 'Letter Generated').trim();
        const errorMessage = actionType === 'EMAIL_SENT' ? '' : String(body.errorMessage || '').trim();
        const snapshotStr = body.enclosureSnapshot ? JSON.stringify(body.enclosureSnapshot) : '';
        const htmlSnapshot = String(body.letterHtmlSnapshot || '').trim();

        await db.query(
          `INSERT INTO quotation_letter_dispatch
            (reference_no, company_id, company_name, company_address, email_address,
             letter_number, pdf_file_path, generated_at, downloaded_at, email_status,
             dispatch_status, sent_at, error_message, retry_count,
             quotation_period_display, quotation_last_date, enclosure_snapshot_json, letter_html_snapshot, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,COALESCE(NULLIF($10,''),'Pending'),$11,$12,$13,$14,$15,$16,$17,$18,NOW())
           ON CONFLICT (reference_no, company_id) DO UPDATE SET
             company_name = COALESCE(NULLIF(EXCLUDED.company_name, ''), quotation_letter_dispatch.company_name),
             company_address = COALESCE(NULLIF(EXCLUDED.company_address, ''), quotation_letter_dispatch.company_address),
             email_address = COALESCE(NULLIF(EXCLUDED.email_address, ''), quotation_letter_dispatch.email_address),
             letter_number = COALESCE(NULLIF(EXCLUDED.letter_number, ''), quotation_letter_dispatch.letter_number),
             pdf_file_path = COALESCE(NULLIF(EXCLUDED.pdf_file_path, ''), quotation_letter_dispatch.pdf_file_path),
             generated_at = COALESCE(NULLIF(quotation_letter_dispatch.generated_at, ''), EXCLUDED.generated_at),
             downloaded_at = COALESCE(NULLIF(EXCLUDED.downloaded_at, ''), quotation_letter_dispatch.downloaded_at),
             email_status = COALESCE(NULLIF($10, ''), quotation_letter_dispatch.email_status),
             dispatch_status = CASE
               WHEN quotation_letter_dispatch.dispatch_status = 'Dispatched' AND EXCLUDED.dispatch_status = 'Downloaded' THEN 'Dispatched'
               ELSE COALESCE(NULLIF(EXCLUDED.dispatch_status, ''), quotation_letter_dispatch.dispatch_status)
             END,
             sent_at = COALESCE(NULLIF(EXCLUDED.sent_at, ''), quotation_letter_dispatch.sent_at),
             error_message = CASE WHEN $10 = 'Sent' THEN '' WHEN $13 <> '' THEN $13 ELSE quotation_letter_dispatch.error_message END,
             retry_count = CASE WHEN $14 > 0 THEN quotation_letter_dispatch.retry_count + $14 ELSE quotation_letter_dispatch.retry_count END,
             quotation_period_display = COALESCE(NULLIF(EXCLUDED.quotation_period_display, ''), quotation_letter_dispatch.quotation_period_display),
             quotation_last_date = COALESCE(NULLIF(EXCLUDED.quotation_last_date, ''), quotation_letter_dispatch.quotation_last_date),
             -- Immutable Snapshot Rule: Keep first generated snapshot unless forced
             enclosure_snapshot_json = COALESCE(NULLIF(quotation_letter_dispatch.enclosure_snapshot_json, ''), EXCLUDED.enclosure_snapshot_json),
             letter_html_snapshot = COALESCE(NULLIF(EXCLUDED.letter_html_snapshot, ''), quotation_letter_dispatch.letter_html_snapshot),
             updated_at = NOW()`,
          [
            refNo,
            compId,
            compName,
            compAddr,
            compEmail,
            letterNumber,
            pdfFilePath,
            generatedAt,
            downloadedAt,
            emailStatus,
            dispatchStatus,
            sentAt,
            errorMessage,
            Number(body.incrementRetry ? 1 : 0),
            String(body.quotationPeriodDisplay || ''),
            String(body.quotationLastDate || ''),
            snapshotStr,
            htmlSnapshot,
          ]
        );

        // Also update quotation_company_list row so GET quotation-companies reflects the exact timestamps immediately
        await db.query(
          `UPDATE quotation_company_list
           SET letter_number = COALESCE(NULLIF($3, ''), letter_number),
               pdf_file_path = COALESCE(NULLIF($4, ''), pdf_file_path),
               generated_at = COALESCE(NULLIF(generated_at, ''), $5),
               downloaded_at = COALESCE(NULLIF($6, ''), downloaded_at),
               sent_at = COALESCE(NULLIF($7, ''), sent_at),
               email_status = COALESCE(NULLIF($8, ''), email_status),
               dispatch_status = CASE
                 WHEN dispatch_status = 'Dispatched' AND $9 = 'Downloaded' THEN 'Dispatched'
                 ELSE COALESCE(NULLIF($9, ''), dispatch_status)
               END,
               error_message = CASE WHEN $8 = 'Sent' THEN '' WHEN $10 <> '' THEN $10 ELSE error_message END,
               retry_count = CASE WHEN $11 > 0 THEN COALESCE(retry_count, 0) + $11 ELSE COALESCE(retry_count, 0) END,
               enclosure_snapshot_json = COALESCE(NULLIF(enclosure_snapshot_json, ''), $12)
           WHERE LOWER(reference_no) = LOWER($1) AND LOWER(company_id) = LOWER($2)`,
          [
            refNo,
            compId,
            letterNumber,
            pdfFilePath,
            generatedAt,
            downloadedAt,
            sentAt,
            emailStatus,
            dispatchStatus,
            errorMessage,
            Number(body.incrementRetry ? 1 : 0),
            snapshotStr,
          ]
        );

        return res.status(200).json({
          success: true,
          referenceNo: refNo,
          companyId: compId,
          letterNumber,
          pdfFilePath,
          generatedAt,
          downloadedAt,
          sentAt,
          emailStatus: emailStatus || 'Pending',
          dispatchStatus,
        });
      }
    }

    // 10C. Quotation Email Logs (`quotation_email_logs`)
    if (route === 'quotation-email-logs') {
      if (req.method === 'GET') {
        const refFilter = String(req.query?.referenceNo || '').split(/\s+Dated:/i)[0].trim();
        const q = refFilter
          ? await db.query(
              `SELECT * FROM quotation_email_logs WHERE LOWER(reference_no) = LOWER($1) ORDER BY log_id DESC LIMIT 500`,
              [refFilter]
            )
          : await db.query(`SELECT * FROM quotation_email_logs ORDER BY log_id DESC LIMIT 500`);
        return res.status(200).json(
          q.rows.map((r) => ({
            logId: r.log_id,
            referenceNo: r.reference_no,
            companyId: r.company_id,
            companyName: r.company_name,
            recipientEmail: r.recipient_email,
            emailStatus: r.email_status,
            errorMessage: r.error_message,
            sentAt: r.sent_at_display || formatDateTimeCol(r.sent_at),
            retryCount: Number(r.retry_count || 0),
          }))
        );
      }

      if (req.method === 'POST') {
        const refNo = String(body.referenceNo || '').split(/\s+Dated:/i)[0].trim();
        const compId = String(body.companyId || 'ALL').trim();
        const compName = String(body.companyName || '').trim();
        const recipientEmail = sanitizeEmailAddressString(body.recipientEmail || body.to || '');
        const emailStatus = String(body.emailStatus || (body.sent ? 'Sent' : 'Failed')).trim();
        const errorMessage = String(body.errorMessage || '').trim();
        const isRetry = Boolean(body.isRetry);
        const nowStr = formatNowIstDdMmYyyyTime();

        const prevLogs = await db.query(
          `SELECT COALESCE(MAX(retry_count), 0) AS max_retry FROM quotation_email_logs
           WHERE LOWER(reference_no) = LOWER($1) AND LOWER(company_id) = LOWER($2)`,
          [refNo, compId]
        );
        const retryCount = isRetry ? Number(prevLogs.rows[0]?.max_retry || 0) + 1 : Number(prevLogs.rows[0]?.max_retry || 0);

        const ins = await db.query(
          `INSERT INTO quotation_email_logs
            (reference_no, company_id, company_name, recipient_email, email_status, error_message, sent_at, sent_at_display, retry_count)
           VALUES ($1, $2, $3, $4, $5, $6, NOW(), $7, $8)
           RETURNING *`,
          [refNo, compId, compName, recipientEmail, emailStatus, errorMessage, nowStr, retryCount]
        );

        if (refNo && compId && compId !== 'ALL') {
          await safeExec(
            db,
            `UPDATE quotation_company_list
             SET email_status = $3,
                 dispatch_status = CASE WHEN $3 = 'Sent' THEN 'Dispatched' ELSE dispatch_status END,
                 sent_at = CASE WHEN $3 = 'Sent' THEN $4 ELSE sent_at END,
                 error_message = $5,
                 retry_count = $6
             WHERE LOWER(reference_no) = LOWER($1) AND LOWER(company_id) = LOWER($2)`,
            [refNo, compId, emailStatus, nowStr, errorMessage, retryCount]
          );
          await safeExec(
            db,
            `UPDATE quotation_letter_dispatch
             SET email_status = $3,
                 dispatch_status = CASE WHEN $3 = 'Sent' THEN 'Dispatched' ELSE dispatch_status END,
                 sent_at = CASE WHEN $3 = 'Sent' THEN $4 ELSE sent_at END,
                 error_message = $5,
                 retry_count = $6,
                 updated_at = NOW()
             WHERE LOWER(reference_no) = LOWER($1) AND LOWER(company_id) = LOWER($2)`,
            [refNo, compId, emailStatus, nowStr, errorMessage, retryCount]
          );
        }

        return res.status(200).json({
          success: true,
          log: {
            logId: ins.rows[0]?.log_id,
            referenceNo: refNo,
            companyId: compId,
            companyName: compName,
            recipientEmail,
            emailStatus,
            errorMessage,
            sentAt: nowStr,
            retryCount,
          },
        });
      }
    }

    // 10D. Automatic Database Backup & Recovery by Quotation Reference Number (`quotation_database_backups`)
    if (route === 'quotation-db-backup') {
      if (req.method === 'GET') {
        const refFilter = String(req.query?.referenceNo || '').split(/\s+Dated:/i)[0].trim();
        const includePayload = String(req.query?.includePayload || '') === 'true';
        const backupId = req.query?.backupId ? Number(req.query.backupId) : null;

        if (backupId) {
          const bQ = await db.query(`SELECT * FROM quotation_database_backups WHERE backup_id = $1 LIMIT 1`, [backupId]);
          const row = bQ.rows[0];
          if (!row) return res.status(404).json({ error: 'Backup not found' });
          return res.status(200).json({
            backupId: row.backup_id,
            referenceNo: row.reference_no,
            backupLabel: row.backup_label,
            backupStatus: row.backup_status,
            companiesCount: row.companies_count,
            lettersCount: row.letters_count,
            emailLogsCount: row.email_logs_count,
            createdBy: row.created_by,
            backupDateDisplay: row.backup_date_display || formatDateTimeCol(row.created_at),
            payload: safeJsonParse(row.backup_payload_json, {}),
          });
        }

        const q = refFilter
          ? await db.query(
              `SELECT backup_id, reference_no, backup_label, backup_status, companies_count, letters_count, email_logs_count, created_by, backup_date_display, created_at ${
                includePayload ? ', backup_payload_json' : ''
              }
               FROM quotation_database_backups
               WHERE LOWER(reference_no) = LOWER($1)
               ORDER BY backup_id DESC LIMIT 50`,
              [refFilter]
            )
          : await db.query(
              `SELECT backup_id, reference_no, backup_label, backup_status, companies_count, letters_count, email_logs_count, created_by, backup_date_display, created_at
               FROM quotation_database_backups
               ORDER BY backup_id DESC LIMIT 100`
            );
        return res.status(200).json(
          q.rows.map((r) => ({
            backupId: r.backup_id,
            referenceNo: r.reference_no,
            backupLabel: r.backup_label,
            backupStatus: r.backup_status,
            companiesCount: r.companies_count,
            lettersCount: r.letters_count,
            emailLogsCount: r.email_logs_count,
            createdBy: r.created_by,
            backupDateDisplay: r.backup_date_display || formatDateTimeCol(r.created_at),
            ...(includePayload ? { payload: safeJsonParse(r.backup_payload_json, {}) } : {}),
          }))
        );
      }

      if (req.method === 'POST') {
        const action = String(body.action || 'CREATE_BACKUP').toUpperCase();
        const refNo = String(body.referenceNo || '').split(/\s+Dated:/i)[0].trim();
        if (!refNo && !body.backupId) {
          return res.status(400).json({ error: 'referenceNo is required' });
        }

        if (action === 'RESTORE_BACKUP') {
          const bQ = body.backupId
            ? await db.query(`SELECT * FROM quotation_database_backups WHERE backup_id = $1 LIMIT 1`, [Number(body.backupId)])
            : await db.query(
                `SELECT * FROM quotation_database_backups WHERE LOWER(reference_no) = LOWER($1) ORDER BY backup_id DESC LIMIT 1`,
                [refNo]
              );
          const bRow = bQ.rows[0];
          if (!bRow) {
            return res.status(404).json({ error: 'No backup snapshot found for this Reference Number' });
          }
          const payload = safeJsonParse(bRow.backup_payload_json, {});
          const targetRef = bRow.reference_no || refNo;

          if (Array.isArray(payload.quotationCompanyList) && payload.quotationCompanyList.length > 0) {
            await db.query(`DELETE FROM quotation_company_list WHERE LOWER(reference_no) = LOWER($1)`, [targetRef]);
            for (let i = 0; i < payload.quotationCompanyList.length; i += 1) {
              const r = payload.quotationCompanyList[i];
              const compId = `COMP-${String(i + 1).padStart(3, '0')}`;
              await db.query(
                `INSERT INTO quotation_company_list
                  (reference_no, unique_no, permanent_no, primary_no, company_id, company_slot_label,
                   company_name, company_address, company_email, company_gstin, company_pan, company_phone,
                   ward_name, financial_year, quotation_period,
                   letter_number, pdf_file_path, generated_at, downloaded_at, sent_at,
                   email_status, dispatch_status, error_message, retry_count, enclosure_snapshot_json,
                   saved_by, saved_at)
                 VALUES ($1,$1,$1,$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,NOW())`,
                [
                  targetRef,
                  compId,
                  `Company ${i + 1}`,
                  r.company_name,
                  r.company_address || '',
                  sanitizeEmailAddressString(r.company_email || ''),
                  r.company_gstin || '',
                  r.company_pan || '',
                  r.company_phone || '',
                  r.ward_name || '',
                  r.financial_year || '2026-2027',
                  r.quotation_period || 'H2 – October to March',
                  r.letter_number || `${targetRef}/${compId}`,
                  r.pdf_file_path || '',
                  r.generated_at || formatNowIstDdMmYyyyTime(),
                  r.downloaded_at || '',
                  r.sent_at || '',
                  r.email_status || 'Pending',
                  r.dispatch_status || 'Letter Generated',
                  r.error_message || '',
                  Number(r.retry_count || 0),
                  r.enclosure_snapshot_json || '',
                  body.restoredBy || 'Backup Restore',
                ]
              );
            }
          }

          return res.status(200).json({
            success: true,
            restored: true,
            backupId: bRow.backup_id,
            referenceNo: targetRef,
            companiesCount: bRow.companies_count,
            backupDateDisplay: bRow.backup_date_display || formatDateTimeCol(bRow.created_at),
          });
        }

        const created = await createReferenceSnapshotBackupInDb(
          db,
          refNo,
          body.backupLabel || 'MANUAL_VERIFIED_BACKUP',
          body.createdBy || 'Tender Assistant'
        );
        return res.status(200).json({
          success: true,
          backup: created
            ? {
                backupId: created.backup_id,
                referenceNo: created.reference_no,
                backupLabel: created.backup_label,
                backupStatus: created.backup_status,
                companiesCount: created.companies_count,
                lettersCount: created.letters_count,
                emailLogsCount: created.email_logs_count,
                createdBy: created.created_by,
                backupDateDisplay: created.backup_date_display,
              }
            : null,
        });
      }
    }

    // 11. Reject / Delete / Cancel All Reference
    if (route === 'reject-delete-reference' && req.method === 'POST') {
      const refNo = String(body.referenceNo || '').trim();
      const cleanRef = refNo.split(/\s+Dated:/i)[0].trim();
      const refId = String(body.refId || cleanRef).trim();
      const actionLabel = String(body.actionType || 'CANCELLED').trim();
      const isCancelAll = /CANCEL/i.test(actionLabel);
      const nextStatus = isCancelAll ? 'CANCELLED' : 'REJECTED_DELETED';

      await db.query(
        `UPDATE ward_medical_officer_requisitions
         SET workflow_status = $3,
             updated_at = NOW()
         WHERE reference_no = $1
            OR LOWER(SPLIT_PART(reference_no, ' Dated:', 1)) = LOWER($2)`,
        [refNo, cleanRef, nextStatus]
      );

      await safeExec(
        db,
        `UPDATE etender_requirements
         SET workflow_status = $4,
             updated_at = NOW()
         WHERE original_requirement_ref_no = $1
            OR LOWER(SPLIT_PART(original_requirement_ref_no, ' Dated:', 1)) = LOWER($2)
            OR requirement_id = $3`,
        [refNo, cleanRef, refId, nextStatus]
      );

      await safeExec(
        db,
        `DELETE FROM tender_assistant_comparative_files
         WHERE LOWER(SPLIT_PART(reference_no, ' Dated:', 1)) = LOWER($1)`,
        [cleanRef]
      );

      await safeExec(
        db,
        `DELETE FROM quotation_date_settings
         WHERE LOWER(SPLIT_PART(reference_no, ' Dated:', 1)) = LOWER($1)`,
        [cleanRef]
      );

      await safeExec(
        db,
        `DELETE FROM quotation_company_list
         WHERE LOWER(SPLIT_PART(reference_no, ' Dated:', 1)) = LOWER($1)`,
        [cleanRef]
      );

      // Permanently keep the cancelled/rejected/deleted serial number in the global registry so it is NEVER reused
      await registerReferenceInGlobalRegistry(db, {
        referenceNo: cleanRef || refNo,
        status: nextStatus,
        allocatedBy: body.userName || 'Tender Assistant',
      });
      // Never delete from approved_rate_master — all Approved Price List records are preserved permanently
      await appendAuditRecord(db, {
        referenceNo: cleanRef || refNo,
        userName: body.userName || 'Tender Assistant',
        userRole: body.userRole || 'Tender Assistant',
        actionType: actionLabel,
        previousData: body.previousData || 'Active Record',
        updatedData: `Status: ${nextStatus} (${actionLabel})`,
        remarks: body.remarks || body.reason || `${actionLabel} from Tender Assistant Dashboard`,
        status: isCancelAll ? 'Cancelled' : 'Rejected / Deleted',
      });
      return res.status(200).json({ success: true, referenceNo: cleanRef || refNo, status: nextStatus });
    }

    // 12. Permanent WMO PDF Letters (`wmo_pdf_letters`)
    if (route === 'wmo-pdf-letters') {
      if (req.method === 'GET') {
        const refFilter = String(req.query?.referenceNo || '').trim();
        const q = refFilter
          ? await db.query(
              `SELECT * FROM wmo_pdf_letters WHERE LOWER(reference_no) = LOWER($1) ORDER BY updated_at DESC LIMIT 10`,
              [refFilter]
            )
          : await db.query(`SELECT * FROM wmo_pdf_letters ORDER BY updated_at DESC, id DESC LIMIT 1000`);
        return res.status(200).json(
          q.rows.map((r) => ({
            id: r.id,
            referenceNo: r.reference_no,
            requirementType: r.requirement_type,
            wardName: r.ward_name,
            doctorName: r.doctor_name,
            category: r.category,
            letterDate: r.letter_date,
            subject: r.subject,
            itemsJson: r.items_json,
            items: safeJsonParse(r.items_json, []),
            pdfHtml: r.pdf_html,
            createdAt: r.created_at,
            updatedAt: r.updated_at,
          }))
        );
      }

      if (req.method === 'POST') {
        const lettersInput = Array.isArray(body.letters) ? body.letters : [body];
        const savedRows = [];
        for (const entry of lettersInput) {
          if (!entry) continue;
          const refNo = String(entry.referenceNo || '').split(/\s+Dated:/i)[0].trim();
          const pdfHtml = String(entry.pdfHtml || entry.htmlContent || '').trim();
          if (!refNo || !pdfHtml) continue;
          const reqType = String(entry.requirementType || (refNo.toLowerCase().includes('/indent/') ? 'Indent Preparation' : 'Quotation Preparation')).trim();
          const wardName = String(entry.wardName || 'General Ward').trim();
          const doctorName = String(entry.doctorName || 'Ward Medical Officer').trim();
          const category = String(entry.category || 'Medicine Procurement').trim();
          const letterDate = String(entry.letterDate || entry.date || formatNowIstDdMmYyyyTime().slice(0, 10)).trim();
          const subject = String(entry.subject || '').trim();
          const itemsJson = typeof entry.items === 'string' ? entry.items : JSON.stringify(entry.items || []);

          const upserted = await db.query(
            `INSERT INTO wmo_pdf_letters
              (reference_no, requirement_type, ward_name, doctor_name, category, letter_date, subject, items_json, pdf_html, created_at, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW(), NOW())
             ON CONFLICT (reference_no) DO UPDATE SET
               requirement_type = EXCLUDED.requirement_type,
               ward_name = EXCLUDED.ward_name,
               doctor_name = EXCLUDED.doctor_name,
               category = EXCLUDED.category,
               letter_date = EXCLUDED.letter_date,
               subject = EXCLUDED.subject,
               items_json = EXCLUDED.items_json,
               pdf_html = EXCLUDED.pdf_html,
               updated_at = NOW()
             RETURNING *`,
            [refNo, reqType, wardName, doctorName, category, letterDate, subject, itemsJson, pdfHtml]
          );
          await registerReferenceInGlobalRegistry(db, {
            referenceNo: refNo,
            wardCode: wardName,
            moduleType: reqType.toLowerCase().includes('indent') ? 'INDENT' : 'QUOTATION',
            status: 'SAVED',
            allocatedBy: doctorName,
          });
          if (upserted.rows[0]) {
            savedRows.push({
              id: upserted.rows[0].id,
              referenceNo: upserted.rows[0].reference_no,
              requirementType: upserted.rows[0].requirement_type,
              wardName: upserted.rows[0].ward_name,
              doctorName: upserted.rows[0].doctor_name,
              category: upserted.rows[0].category,
              letterDate: upserted.rows[0].letter_date,
              subject: upserted.rows[0].subject,
              items: safeJsonParse(upserted.rows[0].items_json, []),
              pdfHtml: upserted.rows[0].pdf_html,
              updatedAt: upserted.rows[0].updated_at,
            });
          }
        }
        return res.status(200).json({ success: true, count: savedRows.length, letters: savedRows });
      }
    }

    // 13. Global Serial Number Generator & Atomic Allocation (`global-serial`)
    if (route === 'global-serial') {
      if (req.method === 'GET') {
        const state = await computeDatabaseMaxGlobalSerial(db);
        const nextNum = state.maxSerial + 1;
        return res.status(200).json({
          maxSerial: state.maxSerial,
          nextSerial: nextNum,
          nextSerialFormatted: String(nextNum).padStart(3, '0'),
          usedSerials: state.usedSerials,
          usedRefs: state.usedRefs,
        });
      }

      if (req.method === 'POST') {
        const client = await db.connect();
        try {
          await client.query('BEGIN');
          await client.query('LOCK TABLE etender_global_serial_registry IN EXCLUSIVE MODE');

          const wardCode = String(body.wardCode || 'M1').trim() || 'M1';
          const moduleType = String(body.moduleType || 'INDENT').toUpperCase() === 'QUOTATION' ? 'QUOTATION' : 'INDENT';
          const year = parseInt(body.year, 10) || new Date().getFullYear();
          const recordId = body.recordId ? String(body.recordId).trim() : null;
          const requestedRef = body.referenceNo ? String(body.referenceNo).split(/\s+Dated:/i)[0].trim() : null;
          const allocatedBy = String(body.allocatedBy || body.userName || 'Ward Medical Officer').trim();

          // Requirement #9 & #10: If an existing recordId already has an allocated serial, return it without regenerating!
          if (recordId) {
            const existingByRec = await client.query(
              `SELECT * FROM etender_global_serial_registry WHERE record_id = $1 LIMIT 1`,
              [recordId]
            );
            if (existingByRec.rows[0]) {
              await client.query('COMMIT');
              const row = existingByRec.rows[0];
              return res.status(200).json({
                globalSerial: Number(row.global_serial),
                paddedSerial: String(row.global_serial).padStart(3, '0'),
                referenceNo: row.reference_no,
                alreadyAllocated: true,
              });
            }
          }

          // Synchronize sequence floor across all tables (including deleted/rejected entries) inside transaction
          const state = await computeDatabaseMaxGlobalSerial(client);
          const reqSerial = extractGlobalSerialFromRef(requestedRef);

          let chosenSerial;
          if (reqSerial > 0 && !state.usedSerials.includes(reqSerial) && reqSerial > state.maxSerial) {
            chosenSerial = reqSerial;
            await client.query(
              `SELECT setval('etender_global_serial_seq', $1, true)`,
              [chosenSerial]
            );
          } else {
            const seqRes = await client.query(`SELECT nextval('etender_global_serial_seq') AS next_val`);
            const candidate = Number(seqRes.rows[0]?.next_val || 1);
            chosenSerial = Math.max(candidate, state.maxSerial + 1);
            if (chosenSerial > candidate) {
              await client.query(`SELECT setval('etender_global_serial_seq', $1, true)`, [chosenSerial]);
            }
          }

          const paddedSerial = String(chosenSerial).padStart(3, '0');
          const typeSegment = moduleType === 'QUOTATION' ? 'Quotation' : 'Indent';
          const finalRefNo = `R.No:${paddedSerial}/${typeSegment}/${wardCode}/${year}`;

          await client.query(
            `INSERT INTO etender_global_serial_registry
              (global_serial, reference_no, module_type, ward_code, year, record_id, status, allocated_by, created_at, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, 'ALLOCATED', $7, NOW(), NOW())
             ON CONFLICT (global_serial) DO NOTHING`,
            [chosenSerial, finalRefNo, moduleType, wardCode, year, recordId, allocatedBy]
          );

          await client.query('COMMIT');
          return res.status(200).json({
            globalSerial: chosenSerial,
            paddedSerial,
            referenceNo: finalRefNo,
            maxSerial: chosenSerial,
            nextSerialFormatted: String(chosenSerial + 1).padStart(3, '0'),
          });
        } catch (txErr) {
          await client.query('ROLLBACK');
          throw txErr;
        } finally {
          client.release();
        }
      }
    }

    if (route === 'op-registrations') {
      if (req.method === 'GET') {
        const allRes = await db.query(
          `SELECT id, op_serial AS "opSerial", op_no AS "opNo", patient_name AS "name",
                  age, gender, address, reg_date AS "date", reg_time AS "time", printed,
                  COALESCE(archived, FALSE) AS archived, created_at AS "createdAt"
           FROM op_patient_registrations
           ORDER BY id ASC`
        );
        const allRows = allRes.rows || [];
        const activeRows = allRows.filter((r) => !r.archived);
        return res.status(200).json({
          patients: activeRows,
          allDbPatients: allRows
        });
      }

      if (req.method === 'POST') {
        const name = String(body.name || '').trim();
        const age = String(body.age || '').trim();
        const gender = String(body.gender || 'Male').trim();
        const address = String(body.address || '').trim();
        const date = String(body.date || '').trim();
        const time = String(body.time || '').trim();

        if (!name || !age) {
          return res.status(400).json({ error: 'Name and Age are required' });
        }

        const maxRes = await db.query(
          `SELECT COALESCE(MAX(op_serial), 560) AS max_serial FROM op_patient_registrations`
        );
        const nextSerial = Number(maxRes.rows[0]?.max_serial || 560) + 1;
        const year = new Date().getFullYear();
        const opNo = `OP-${year}-${nextSerial}`;

        const insRes = await db.query(
          `INSERT INTO op_patient_registrations
            (op_serial, op_no, patient_name, age, gender, address, reg_date, reg_time, printed, archived)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, FALSE, FALSE)
           RETURNING id, op_serial AS "opSerial", op_no AS "opNo", patient_name AS "name",
                     age, gender, address, reg_date AS "date", reg_time AS "time", printed, archived, created_at AS "createdAt"`,
          [nextSerial, opNo, name, age, gender, address, date, time]
        );

        const allRes = await db.query(
          `SELECT id, op_serial AS "opSerial", op_no AS "opNo", patient_name AS "name",
                  age, gender, address, reg_date AS "date", reg_time AS "time", printed,
                  COALESCE(archived, FALSE) AS archived, created_at AS "createdAt"
           FROM op_patient_registrations
           ORDER BY id ASC`
        );
        const allRows = allRes.rows || [];
        const activeRows = allRows.filter((r) => !r.archived);
        const totalActiveNow = activeRows.length;

        // If 4th patient of the active batch is reached (totalActiveNow % 4 === 0), mark those 4 rows as printed = TRUE
        if (totalActiveNow > 0 && totalActiveNow % 4 === 0) {
          const last4Ids = activeRows.slice(totalActiveNow - 4).map((r) => r.id);
          await db.query(
            `UPDATE op_patient_registrations SET printed = TRUE WHERE id = ANY($1::bigint[])`,
            [last4Ids]
          );
          for (let i = totalActiveNow - 4; i < totalActiveNow; i++) {
            activeRows[i].printed = true;
          }
          for (const row of allRows) {
            if (last4Ids.includes(row.id)) row.printed = true;
          }
        }

        return res.status(200).json({
          patient: insRes.rows[0],
          patients: activeRows,
          allDbPatients: allRows,
          autoPrintTriggered: totalActiveNow > 0 && totalActiveNow % 4 === 0
        });
      }

      if (req.method === 'PATCH' || req.method === 'PUT') {
        const ids = Array.isArray(body.ids) ? body.ids : body.id ? [body.id] : [];
        const opNos = Array.isArray(body.opNos) ? body.opNos : body.opNo ? [body.opNo] : [];
        if (ids.length > 0) {
          await db.query(
            `UPDATE op_patient_registrations SET printed = TRUE WHERE id = ANY($1::bigint[])`,
            [ids]
          );
        } else if (opNos.length > 0) {
          await db.query(
            `UPDATE op_patient_registrations SET printed = TRUE WHERE op_no = ANY($1::text[])`,
            [opNos]
          );
        }
        const allRes = await db.query(
          `SELECT id, op_serial AS "opSerial", op_no AS "opNo", patient_name AS "name",
                  age, gender, address, reg_date AS "date", reg_time AS "time", printed,
                  COALESCE(archived, FALSE) AS archived, created_at AS "createdAt"
           FROM op_patient_registrations
           ORDER BY id ASC`
        );
        const allRows = allRes.rows || [];
        const activeRows = allRows.filter((r) => !r.archived);
        return res.status(200).json({
          patients: activeRows,
          allDbPatients: allRows
        });
      }

      if (req.method === 'DELETE') {
        // Archive active screen rows so screen resets to 0/4 while preserving 100% of DB records for Excel & DB Backup
        await db.query(`UPDATE op_patient_registrations SET archived = TRUE WHERE COALESCE(archived, FALSE) = FALSE`);
        const allRes = await db.query(
          `SELECT id, op_serial AS "opSerial", op_no AS "opNo", patient_name AS "name",
                  age, gender, address, reg_date AS "date", reg_time AS "time", printed,
                  COALESCE(archived, FALSE) AS archived, created_at AS "createdAt"
           FROM op_patient_registrations
           ORDER BY id ASC`
        );
        return res.status(200).json({
          patients: [],
          allDbPatients: allRes.rows || []
        });
      }
    }

    // =========================================================================
    // INDEPENDENT ISOLATED MODULE: WARD DIET BOOK (ward_diet_book_records_db)
    // Rule 1: Ward Diet Book Records -> PERMANENT STORAGE (NEVER auto-deleted!)
    // Rule 2: Uploaded Photo ONLY -> Auto-cleared after 39 Hours 59 Minutes from upload time,
    //         while preserving the Ward Diet Book Record permanently.
    // =========================================================================
    if (route === 'ward-diet-book-records') {
      // Clear ONLY expired photo data (> 39 hours 59 minutes after upload); NEVER delete any database record
      await safeExec(
        db,
        `UPDATE ward_diet_book_records_db
         SET ward_diet_book_photo = ''
         WHERE ward_diet_book_photo IS NOT NULL
           AND ward_diet_book_photo <> ''
           AND COALESCE(photo_uploaded_at, created_at) < NOW() - INTERVAL '39 hours 59 minutes'`
      );

      const fetchAllValidRecordsAndNurses = async () => {
        const rowsRes = await db.query(
          `SELECT id,
                  diet_date,
                  ward_name,
                  COALESCE(staff_nurse_name, '') AS staff_nurse_name,
                  COALESCE(diet_count, 0) AS diet_count,
                  COALESCE(egg_count, 0) AS egg_count,
                  COALESCE(total_patient, 0) AS total_patient,
                  COALESCE(self_diet, 0) AS self_diet,
                  COALESCE(diet_remarks, '') AS diet_remarks,
                  COALESCE(ward_diet_book_photo, '') AS ward_diet_book_photo,
                  COALESCE(photo_uploaded_at, created_at) AS photo_uploaded_at,
                  created_at
           FROM ward_diet_book_records_db
           ORDER BY diet_date DESC, id DESC`
        );
        const rows = rowsRes.rows || [];
        const nurseMap = new Map();
        for (const r of rows) {
          const trimmed = String(r.staff_nurse_name || '').trim();
          if (trimmed && !nurseMap.has(trimmed.toLowerCase())) {
            nurseMap.set(trimmed.toLowerCase(), trimmed);
          }
        }
        return {
          records: rows,
          nurseSuggestions: Array.from(nurseMap.values())
        };
      };

      if (req.method === 'GET') {
        const payload = await fetchAllValidRecordsAndNurses();
        return res.status(200).json({
          database: 'ward_diet_book_records_db',
          storagePolicy: 'PERMANENT_RECORD_STORAGE',
          photoRetentionMinutes: 2399,
          ...payload
        });
      }

      if (req.method === 'POST') {
        const dietDate = String(body.diet_date || '').trim();
        const wardName = String(body.ward_name || '').trim();
        const staffNurseName = String(body.staff_nurse_name || '').trim();
        const dietCount = Math.max(0, parseInt(body.diet_count, 10) || 0);
        const eggCount = Math.max(0, parseInt(body.egg_count, 10) || 0);
        const totalPatient = Math.max(0, parseInt(body.total_patient, 10) || 0);
        const selfDiet = Math.max(0, parseInt(body.self_diet, 10) || 0);
        const dietRemarks = String(body.diet_remarks || '').trim();
        const wardDietBookPhoto = String(body.ward_diet_book_photo || '');
        const confirmUpdate = Boolean(body.confirmUpdate);

        if (!dietDate || !wardName) {
          return res.status(400).json({ error: 'Diet Date and Ward Name are required.' });
        }

        // Duplicate Record Check for same Ward + Diet Date
        const existingRes = await db.query(
          `SELECT id, diet_date, ward_name, staff_nurse_name, diet_count, egg_count, total_patient, self_diet, diet_remarks, photo_uploaded_at, created_at
           FROM ward_diet_book_records_db
           WHERE diet_date = $1 AND ward_name = $2
           LIMIT 1`,
          [dietDate, wardName]
        );

        if (existingRes.rows && existingRes.rows.length > 0 && !confirmUpdate) {
          return res.status(409).json({
            duplicate: true,
            existingRecord: existingRes.rows[0],
            error: `Duplicate Record: A record for ${wardName} on ${dietDate} already exists in ward_diet_book_records_db.`
          });
        }

        const savedRes = await db.query(
          `INSERT INTO ward_diet_book_records_db
            (diet_date, ward_name, staff_nurse_name, diet_count, egg_count, total_patient, self_diet, diet_remarks, ward_diet_book_photo, photo_uploaded_at, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
           ON CONFLICT (diet_date, ward_name) DO UPDATE SET
             staff_nurse_name = EXCLUDED.staff_nurse_name,
             diet_count = EXCLUDED.diet_count,
             egg_count = EXCLUDED.egg_count,
             total_patient = EXCLUDED.total_patient,
             self_diet = EXCLUDED.self_diet,
             diet_remarks = EXCLUDED.diet_remarks,
             ward_diet_book_photo = CASE
               WHEN EXCLUDED.ward_diet_book_photo <> '' THEN EXCLUDED.ward_diet_book_photo
               ELSE ward_diet_book_records_db.ward_diet_book_photo
             END,
             photo_uploaded_at = CASE
               WHEN EXCLUDED.ward_diet_book_photo <> '' THEN CURRENT_TIMESTAMP
               ELSE COALESCE(ward_diet_book_records_db.photo_uploaded_at, ward_diet_book_records_db.created_at)
             END
           RETURNING id, diet_date, ward_name, staff_nurse_name, diet_count, egg_count, total_patient, self_diet, diet_remarks, ward_diet_book_photo, photo_uploaded_at, created_at`,
          [
            dietDate,
            wardName,
            staffNurseName,
            dietCount,
            eggCount,
            totalPatient,
            selfDiet,
            dietRemarks,
            wardDietBookPhoto
          ]
        );

        const payload = await fetchAllValidRecordsAndNurses();
        return res.status(200).json({
          success: true,
          database: 'ward_diet_book_records_db',
          storagePolicy: 'PERMANENT_RECORD_STORAGE',
          record: savedRes.rows[0],
          ...payload
        });
      }
    }

    // ---------------------------------------------------------
    // 14. BILLS WORKFLOW DIRECT SQL SYNC (/api/bills-workflow-sync)
    //     Permanent storage, B1/CMCHIS forwarding, status management & audit trail
    // ---------------------------------------------------------
    if (route === 'bills-workflow-sync') {
      const ensureBillingValidationSchema = async () => {
        try {
          await db.query(`ALTER TABLE new_bill_details ADD COLUMN IF NOT EXISTS company_code VARCHAR(100)`);
          await db.query(`ALTER TABLE new_bill_details ADD COLUMN IF NOT EXISTS transaction_id VARCHAR(100)`);
          await db.query(`ALTER TABLE new_bill_details ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(150)`);
          await db.query(`ALTER TABLE new_bill_details ADD COLUMN IF NOT EXISTS is_live_db_master BOOLEAN DEFAULT TRUE`);
          await db.query(`ALTER TABLE new_bill_details ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN DEFAULT FALSE`);
          await db.query(`ALTER TABLE new_bill_details ADD COLUMN IF NOT EXISTS is_archived BOOLEAN DEFAULT FALSE`);
          await db.query(`ALTER TABLE new_bill_details ADD COLUMN IF NOT EXISTS is_historical BOOLEAN DEFAULT FALSE`);
          await db.query(`ALTER TABLE new_bill_details ADD COLUMN IF NOT EXISTS is_hidden BOOLEAN DEFAULT FALSE`);
          for (const tbl of ['a1', 'a4']) {
            await db.query(`ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS company_code VARCHAR(100)`).catch(() => {});
            await db.query(`ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS transaction_id VARCHAR(100)`).catch(() => {});
            await db.query(`ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS request_id VARCHAR(150)`).catch(() => {});
            await db.query(`ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS is_live BOOLEAN DEFAULT TRUE`).catch(() => {});
            await db.query(`ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN DEFAULT FALSE`).catch(() => {});
            await db.query(`ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS is_archived BOOLEAN DEFAULT FALSE`).catch(() => {});
            await db.query(`ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS is_historical BOOLEAN DEFAULT FALSE`).catch(() => {});
            await db.query(`ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS is_hidden BOOLEAN DEFAULT FALSE`).catch(() => {});
          }
          await db.query(`
            CREATE TABLE IF NOT EXISTS bill_forwarding_audit (
              id BIGSERIAL PRIMARY KEY,
              bill_id BIGINT,
              bill_register_no VARCHAR(100) NOT NULL,
              company_code VARCHAR(100),
              invoice_no VARCHAR(100),
              forward_status VARCHAR(50) NOT NULL,
              forwarded_to VARCHAR(50) NOT NULL,
              forwarded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
              transaction_id VARCHAR(100) NOT NULL,
              request_id VARCHAR(150) NOT NULL,
              error_message TEXT,
              created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
              updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
          `);
          await db.query(`CREATE UNIQUE INDEX IF NOT EXISTS uq_bill_forwarding_audit_request_reg ON bill_forwarding_audit (request_id, bill_register_no)`).catch(() => {});
          await db.query(`CREATE UNIQUE INDEX IF NOT EXISTS uq_new_bill_details_idempotency_key ON new_bill_details (idempotency_key) WHERE idempotency_key IS NOT NULL AND idempotency_key <> ''`).catch(() => {});
          await db.query(`CREATE UNIQUE INDEX IF NOT EXISTS uq_new_bill_details_live_company_invoice ON new_bill_details (UPPER(TRIM(company_code)), UPPER(TRIM(invoice_no))) WHERE COALESCE(is_live_db_master, TRUE) = TRUE AND COALESCE(is_deleted, FALSE) = FALSE AND COALESCE(is_archived, FALSE) = FALSE AND COALESCE(is_historical, FALSE) = FALSE AND COALESCE(is_hidden, FALSE) = FALSE AND company_code IS NOT NULL AND TRIM(company_code) <> '' AND invoice_no IS NOT NULL AND TRIM(invoice_no) <> ''`).catch(() => {});
        } catch (e) {}
      };
      await ensureBillingValidationSchema();

      const normCompanyKey = (s) =>
        String(s || '')
          .split(',')[0]
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9]/g, '');

      const mapRowToBill = (r, stageTableOverride = null, companyMap = new Map()) => {
        if (!r) return null;
        const fmtDate = (d) => {
          if (!d) return '';
          if (d instanceof Date) return d.toISOString().substring(0, 10);
          return String(d).substring(0, 10);
        };
        const fmtTs = (t) => {
          if (!t) return null;
          if (t instanceof Date) return t.toISOString();
          return String(t);
        };
        const compAddr = r.company_name_address || '';
        const parts = compAddr.split(', ');
        const rawSupplierName = (parts[0] || compAddr).trim();
        const matchedCompany = companyMap.get(normCompanyKey(rawSupplierName)) || null;
        return {
          id: r.id != null ? Number(r.id) : null,
          billRegisterNo: r.bill_register_no || '',
          receivedDate: fmtDate(r.received_date),
          companyId: matchedCompany ? matchedCompany.id : null,
          companyCode: matchedCompany ? matchedCompany.companyCode : null,
          companyNameAndAddress: compAddr,
          companyName: matchedCompany?.name || rawSupplierName,
          address: parts.length > 1 ? parts.slice(1).join(', ') : (matchedCompany?.address || ''),
          invoiceNo: r.invoice_no || '',
          invoiceSubNo: r.invoice_sub_no || '',
          invoiceDate: fmtDate(r.invoice_date),
          amount: r.amount != null ? Number(r.amount) : 0,
          supplyOrderNo: r.supply_order_no || '',
          supplyOrderDate: fmtDate(r.supply_order_date),
          supplyTo: r.supply_to || 'General | General',
          billForwardTo: r.bill_forward_to || 'Stock Officer-1',
          stockBookName: r.stock_book_name || '',
          stockBookPageNo: r.stock_book_page_no || '',
          pendingPaid: r.pending_paid || 'Pending',
          paymentMode: r.payment_mode || '',
          paidInvoiceAmount: r.paid_invoice_amount != null ? Number(r.paid_invoice_amount) : null,
          billNetAmount: r.bill_net_amount != null ? Number(r.bill_net_amount) : null,
          paidDate: fmtDate(r.paid_date),
          paymentChequeTokenNo: r.payment_cheque_token_no || '',
          batchNo: r.batch_no || null,
          billStatus: r.bill_status || r.status || 'PENDING',
          status: r.status || r.bill_status || 'PENDING',
          route1Status: r.route1_status || 'PENDING',
          currentStage: stageTableOverride || r.current_stage || 'REGISTERING',
          currentStageTable: stageTableOverride || r.current_stage || 'REGISTERING',
          assistantTypeSource: stageTableOverride || r.current_stage || 'REGISTERING',
          targetAssistant: stageTableOverride || r.current_stage || 'REGISTERING',
          forwardedBy: r.forwarded_by || 'Billing Entry Staff',
          b1ReceivedAt: fmtTs(r.b1_received_at),
          b2ReceivedAt: fmtTs(r.b2_received_at),
          b3ReceivedAt: fmtTs(r.b3_received_at),
          cmchisReceivedAt: fmtTs(r.cmchis_received_at),
          createdAt: fmtTs(r.created_at),
          updatedAt: fmtTs(r.updated_at)
        };
      };

      const fetchSynchronizedBillState = async () => {
        // Reconcile any forwarded bills from new_bill_details into a1 / a4 so B1 and CMCHIS never miss a forwarded record
        try {
          await db.query(`
            INSERT INTO a1 (
              bill_register_no, received_date, company_name_address, invoice_no, invoice_date,
              amount, supply_order_no, supply_order_date, supply_to, stock_book_name, stock_book_page_no,
              pending_paid, status, b1_received_at, forwarded_by
            )
            SELECT
              nb.bill_register_no, nb.received_date, nb.company_name_address, nb.invoice_no, nb.invoice_date,
              nb.amount, nb.supply_order_no, nb.supply_order_date, nb.supply_to, nb.stock_book_name, nb.stock_book_page_no,
              COALESCE(nb.pending_paid, 'Pending'), 'FORWARDED_TO_A1', COALESCE(nb.b1_received_at, CURRENT_TIMESTAMP), 'Billing Entry Staff'
            FROM new_bill_details nb
            WHERE (
              UPPER(COALESCE(nb.current_stage, '')) IN ('A1', 'B1')
              OR (
                UPPER(COALESCE(nb.current_stage, '')) NOT IN ('REGISTERING', 'BILLING_ENTRY', 'RC', 'RECORD_CLERK', 'A2', 'A3', 'A4', 'CMCHIS', 'OS', 'JAO', 'PAID_CLOSED')
                AND (
                  UPPER(COALESCE(nb.bill_status, '')) LIKE '%A1%'
                  OR UPPER(COALESCE(nb.bill_status, '')) LIKE '%B1%'
                )
              )
            )
            AND UPPER(COALESCE(nb.bill_status, '')) NOT LIKE 'RETURNED%'
            AND NOT EXISTS (
              SELECT 1 FROM a1 WHERE UPPER(TRIM(a1.bill_register_no)) = UPPER(TRIM(nb.bill_register_no))
            )
          `);
        } catch (e) {}

        try {
          await db.query(`
            INSERT INTO a4 (
              bill_register_no, received_date, company_name_address, invoice_no, invoice_date,
              amount, supply_order_no, supply_order_date, supply_to, stock_book_name, stock_book_page_no,
              pending_paid, status, cmchis_received_at, forwarded_by
            )
            SELECT
              nb.bill_register_no, nb.received_date, nb.company_name_address, nb.invoice_no, nb.invoice_date,
              nb.amount, nb.supply_order_no, nb.supply_order_date, nb.supply_to, nb.stock_book_name, nb.stock_book_page_no,
              COALESCE(nb.pending_paid, 'Pending'), 'FORWARDED_TO_A4', COALESCE(nb.cmchis_received_at, CURRENT_TIMESTAMP), 'Billing Entry Staff'
            FROM new_bill_details nb
            WHERE (
              UPPER(COALESCE(nb.current_stage, '')) IN ('A4', 'B4', 'CMCHIS')
              OR (
                UPPER(COALESCE(nb.current_stage, '')) NOT IN ('REGISTERING', 'BILLING_ENTRY', 'RC', 'RECORD_CLERK', 'A1', 'A2', 'A3', 'OS', 'JAO', 'PAID_CLOSED')
                AND (
                  UPPER(COALESCE(nb.bill_status, '')) LIKE '%A4%'
                  OR UPPER(COALESCE(nb.bill_status, '')) LIKE '%CMCHIS%'
                )
              )
            )
            AND UPPER(COALESCE(nb.bill_status, '')) NOT LIKE 'RETURNED%'
            AND NOT EXISTS (
              SELECT 1 FROM a4 WHERE UPPER(TRIM(a4.bill_register_no)) = UPPER(TRIM(nb.bill_register_no))
            )
          `);
        } catch (e) {}

        const [masterRes, a1Res, a4Res, auditRes, compRes] = await Promise.all([
          db.query(`
            SELECT id, bill_register_no, received_date, company_name_address, invoice_no, invoice_sub_no,
                   invoice_date, amount, supply_order_no, supply_order_date, supply_to, bill_forward_to,
                   stock_book_name, stock_book_page_no, pending_paid, payment_mode, paid_invoice_amount,
                   bill_net_amount, paid_date, payment_cheque_token_no, bill_status, current_stage, route1_status,
                   b1_received_at, b2_received_at, b3_received_at, cmchis_received_at, created_at, updated_at
            FROM new_bill_details
            ORDER BY id ASC
          `),
          db.query(`
            SELECT DISTINCT ON (UPPER(TRIM(bill_register_no)))
                   id, bill_register_no, received_date, company_name_address, invoice_no,
                   invoice_date, amount, supply_order_no, supply_order_date, supply_to,
                   stock_book_name, stock_book_page_no, pending_paid, payment_mode, paid_invoice_amount,
                   bill_net_amount, paid_date, payment_cheque_token_no, batch_no, status,
                   forwarded_by, b1_received_at
            FROM a1
            WHERE bill_register_no IS NOT NULL AND TRIM(bill_register_no) <> ''
            ORDER BY UPPER(TRIM(bill_register_no)), id DESC
          `),
          db.query(`
            SELECT DISTINCT ON (UPPER(TRIM(bill_register_no)))
                   id, bill_register_no, received_date, company_name_address, invoice_no,
                   invoice_date, amount, supply_order_no, supply_order_date, supply_to,
                   stock_book_name, stock_book_page_no, pending_paid, payment_mode, paid_invoice_amount,
                   bill_net_amount, paid_date, payment_cheque_token_no, batch_no, status,
                   forwarded_by, cmchis_received_at
            FROM a4
            WHERE bill_register_no IS NOT NULL AND TRIM(bill_register_no) <> ''
            ORDER BY UPPER(TRIM(bill_register_no)), id DESC
          `),
          db.query(`
            SELECT id, bill_register_no, created_at, from_role, from_user_name, to_role, action, reasons, remarks
            FROM bill_correction_audit_trails
            ORDER BY created_at DESC
            LIMIT 200
          `).catch(() => ({ rows: [] })),
          db.query(`
            SELECT id, company_code, name, address
            FROM company_details
            ORDER BY id DESC
          `).catch(() => ({ rows: [] }))
        ]);

        const companyMap = new Map();
        (compRes.rows || []).forEach(c => {
          const k = normCompanyKey(c.name);
          if (k && !companyMap.has(k)) {
            companyMap.set(k, {
              id: Number(c.id),
              companyCode: c.company_code || `COMP-${String(c.id).padStart(4, '0')}`,
              name: String(c.name || '').split(',')[0].trim().toUpperCase(),
              address: String(c.address || '').trim().toUpperCase()
            });
          }
        });

        const isActiveAssistantRow = (r) => {
          if (!r) return false;
          const st = String(r.status || '').toUpperCase();
          return !st.startsWith('RETURNED') && !st.includes('PUSHBACK');
        };

        const a1RegSet = new Set(
          (a1Res.rows || []).filter(isActiveAssistantRow).map(r => String(r.bill_register_no || '').trim().toUpperCase()).filter(Boolean)
        );
        const a4RegSet = new Set(
          (a4Res.rows || []).filter(isActiveAssistantRow).map(r => String(r.bill_register_no || '').trim().toUpperCase()).filter(Boolean)
        );

        const allMasterBills = (masterRes.rows || []).map(r => mapRowToBill(r, null, companyMap));
        const pendingBills = allMasterBills.filter(b => {
          const regU = String(b.billRegisterNo || '').trim().toUpperCase();
          const stg = String(b.currentStage || '').toUpperCase();
          const st = String(b.billStatus || b.status || '').toUpperCase();
          const pp = String(b.pendingPaid || '').toUpperCase();
          if (pp === 'PAID' || st === 'PAID_CLOSED' || stg === 'PAID_CLOSED') return false;
          if (st.startsWith('RETURNED_TO_BILLING_ENTRY') || stg === 'REGISTERING' || stg === 'BILLING_ENTRY') {
            if (!a1RegSet.has(regU) && !a4RegSet.has(regU)) return true;
          }
          const isForwarded =
            a1RegSet.has(regU) ||
            a4RegSet.has(regU) ||
            ['A1', 'B1', 'A2', 'B2', 'A3', 'B3', 'A4', 'B4', 'CMCHIS', 'OS', 'JAO'].includes(stg) ||
            st.startsWith('FORWARDED_TO_') ||
            st.startsWith('FORWARDED TO ') ||
            Boolean(b.b1ReceivedAt || b.b2ReceivedAt || b.b3ReceivedAt || b.cmchisReceivedAt);
          return !isForwarded;
        });

        const isPendingInAssistant = (b) => {
          const st = String(b.status || '').toUpperCase();
          const pp = String(b.pendingPaid || '').toUpperCase();
          if (st === 'PAID_CLOSED' || pp === 'PAID') return false;
          if (
            st.includes('JAO') ||
            st.includes('FORWARDED_TO_OS') ||
            st.includes('FORWARDED_TO_DISTRIBUTE') ||
            st.includes('FORWARDED_TO_SUPERINTENDENT') ||
            st.startsWith('RETURNED') ||
            st.includes('PUSHBACK')
          ) {
            return false;
          }
          return true;
        };

        const isPaidInAssistant = (b) => {
          const st = String(b.status || '').toUpperCase();
          const pp = String(b.pendingPaid || '').toUpperCase();
          return st === 'PAID_CLOSED' || pp === 'PAID';
        };

        const a1Mapped = (a1Res.rows || []).map(r => mapRowToBill(r, 'A1', companyMap));
        const a4Mapped = (a4Res.rows || []).map(r => mapRowToBill(r, 'A4', companyMap));

        const a1Bills = a1Mapped.filter(isPendingInAssistant);
        const a4Bills = a4Mapped.filter(isPendingInAssistant);
        const a1PaidBills = a1Mapped.filter(isPaidInAssistant);
        const a4PaidBills = a4Mapped.filter(isPaidInAssistant);

        return {
          success: true,
          counts: {
            totalUploaded: allMasterBills.length,
            forwardedToB1: a1Bills.length,
            billingEntryPending: pendingBills.length,
            b1Received: a1Bills.length,
            cmchisReceived: a4Bills.length,
            b1Paid: a1PaidBills.length,
            cmchisPaid: a4PaidBills.length,
            permanentDataLoss: 0
          },
          allMasterBills,
          pendingBills,
          a1Bills,
          a4Bills,
          a1PaidBills,
          a4PaidBills,
          auditTrail: auditRes.rows || []
        };
      };

      if (req.method === 'GET') {
        const state = await fetchSynchronizedBillState();
        return res.status(200).json(state);
      }

      if (req.method === 'POST') {
        const action = String(body.action || 'FORWARD').toUpperCase();

        if (action === 'CLEAR_RESTORED_PLACEHOLDERS') {
          // STRICT DATABASE SAFETY: Never delete existing registered bills
          return res.status(200).json({ success: true, message: 'Database safety rule active: existing bills preserved.' });
        }

        if (action === 'AUTO_SAVE' || action === 'BULK_SYNC') {
          const uploadedBills = Array.isArray(body.bills) ? body.bills : (body.bill ? [body.bill] : []);
          const isSingleAutoSave = action === 'AUTO_SAVE' || Boolean(body.enforceLiveDuplicate);

          try {
            await db.query('BEGIN');

            const existingRegsRes = await db.query(`SELECT bill_register_no FROM new_bill_details`);
            let maxSeq2026 = 0;
            for (const r of existingRegsRes.rows || []) {
              const m = String(r.bill_register_no || '').trim().match(/^(\d{4})-(\d+)$/);
              if (m) {
                const s = parseInt(m[2], 10);
                if (!isNaN(s) && s > maxSeq2026 && s < 9000) maxSeq2026 = s;
              }
            }

            const savedBills = [];
            for (const pb of uploadedBills) {
              if (!pb) continue;
              const idempKey = String(pb.idempotencyKey || body.idempotencyKey || '').trim() || null;
              const txId = String(pb.transactionId || body.transactionId || '').trim() || `TXN-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
              const compCode = String(pb.companyCode || '').trim().toUpperCase();
              const normInv = String(pb.invoiceNo || '').trim().replace(/\s*[|/]\s*/g, '-').replace(/\s+/g, '').toUpperCase();

              if (idempKey) {
                const idempRes = await db.query(
                  `SELECT * FROM new_bill_details WHERE idempotency_key = $1 LIMIT 1`,
                  [idempKey]
                );
                if (idempRes.rows && idempRes.rows.length > 0) {
                  savedBills.push(idempRes.rows[0]);
                  continue;
                }
              }

              if (isSingleAutoSave && compCode && normInv) {
                await db.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`DB_MASTER|${compCode}|${normInv}`]);
                const dupRes = await db.query(
                  `SELECT id, bill_register_no, company_code, invoice_no
                   FROM new_bill_details
                   WHERE COALESCE(is_live_db_master, TRUE) = TRUE
                     AND COALESCE(is_deleted, FALSE) = FALSE
                     AND COALESCE(is_archived, FALSE) = FALSE
                     AND COALESCE(is_historical, FALSE) = FALSE
                     AND COALESCE(is_hidden, FALSE) = FALSE
                     AND UPPER(TRIM(COALESCE(company_code, ''))) = $1
                     AND UPPER(TRIM(COALESCE(invoice_no, ''))) = $2
                   LIMIT 1`,
                  [compCode, normInv]
                );
                if (dupRes.rows && dupRes.rows.length > 0) {
                  await db.query('ROLLBACK');
                  return res.status(409).json({
                    success: false,
                    status: 'DUPLICATE',
                    duplicate: true,
                    companyCode: compCode,
                    invoiceNo: normInv,
                    existingBillRegisterNo: dupRes.rows[0].bill_register_no,
                    message: `Duplicate Invoice detected in LIVE DB Master: Company Code ${compCode} + Invoice No ${normInv} already exists (Bill Reg No: ${dupRes.rows[0].bill_register_no}).`
                  });
                }
              }

              let regNo = String(pb.billRegisterNo || '').trim();
              if (!regNo || regNo.includes('--')) {
                maxSeq2026 += 1;
                regNo = `2026-${maxSeq2026}`;
              }
              const compAddr = pb.companyNameAndAddress || [pb.companyName, pb.address].filter(Boolean).join(', ') || 'Hospital Vendor';
              const insRes = await db.query(
                `INSERT INTO new_bill_details (
                  bill_register_no, received_date, company_code, company_name_address, invoice_no, invoice_date,
                  amount, supply_order_no, supply_order_date, supply_to, bill_forward_to,
                  pending_paid, bill_status, current_stage, workflow_type, target_stock_officer,
                  route1_status, transaction_id, idempotency_key, is_live_db_master, is_deleted, is_archived, is_historical, is_hidden,
                  created_at, updated_at
                ) VALUES (
                  $1, COALESCE($2::date, CURRENT_DATE), $3, $4, $5, COALESCE($6::date, CURRENT_DATE),
                  $7, $8, $9::date, $10, $11,
                  'Pending', 'PENDING', 'REGISTERING', 'WAY_1', 'Stock Officer-1',
                  'PENDING', $12, $13, TRUE, FALSE, FALSE, FALSE, FALSE,
                  CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
                ) ON CONFLICT (bill_register_no) DO UPDATE SET
                  company_code = COALESCE(NULLIF(EXCLUDED.company_code, ''), new_bill_details.company_code),
                  company_name_address = EXCLUDED.company_name_address,
                  invoice_no = EXCLUDED.invoice_no,
                  invoice_date = EXCLUDED.invoice_date,
                  amount = EXCLUDED.amount,
                  updated_at = CURRENT_TIMESTAMP
                RETURNING *`,
                [
                  regNo,
                  pb.receivedDate || null,
                  compCode || null,
                  compAddr,
                  normInv || String(pb.invoiceNo || '').trim().replace(/\s*[|/]\s*/g, '-'),
                  pb.invoiceDate || null,
                  Number(pb.amount) || 0,
                  pb.supplyOrderNo || '',
                  pb.supplyOrderDate || null,
                  pb.supplyTo || 'General | General',
                  pb.billForwardTo || 'Stock Officer-1',
                  txId,
                  idempKey
                ]
              );
              if (insRes.rows && insRes.rows[0]) savedBills.push(insRes.rows[0]);
            }

            await db.query('COMMIT');
            const state = await fetchSynchronizedBillState();
            return res.status(200).json({
              ...state,
              status: 'SUCCESS',
              duplicate: false,
              savedBills
            });
          } catch (saveErr) {
            await db.query('ROLLBACK').catch(() => {});
            if (saveErr && saveErr.code === '23505') {
              return res.status(409).json({
                success: false,
                status: 'DUPLICATE',
                duplicate: true,
                message: 'Duplicate Invoice detected by database unique constraint in LIVE DB Master.'
              });
            }
            throw saveErr;
          }
        }

        if (action === 'FORWARD') {
          const rawIds = Array.isArray(body.ids) ? body.ids.map(x => Number(x)).filter(n => !isNaN(n) && n > 0) : [];
          const rawRegNos = Array.isArray(body.regNos) ? body.regNos.map(x => String(x || '').trim()).filter(Boolean) : [];
          const targetRaw = String(body.targetStage || 'A1').toUpperCase();
          const targetStage = (targetRaw === 'CMCHIS' || targetRaw === 'A4' || targetRaw === 'B4') ? 'A4' : 'A1';
          const targetDisplay = targetStage === 'A4' ? 'CMCHIS (Assistant-4)' : 'B1 (Assistant-1)';
          const forwardedBy = String(body.forwardedBy || 'Billing Entry Staff').trim();
          const receivedBy = String(body.receivedBy || targetDisplay).trim();
          const passedBills = Array.isArray(body.bills) ? body.bills : [];

          const requestId = String(body.requestId || `REQ-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`).trim();
          const assistantKey = targetStage === 'A4' ? 'CMCHIS' : 'B1';
          const asstPrefix = assistantKey === 'B1' ? 'b1_' : 'cmchis_';
          const targetTbl = targetStage === 'A4' ? 'a4' : 'a1';
          const otherTbl = targetStage === 'A4' ? 'a1' : 'a4';

          if (rawIds.length === 0 && rawRegNos.length === 0) {
            return res.status(400).json({ success: false, message: 'No bills selected to forward.' });
          }

          let forwardedRows = [];
          try {
            await db.query('BEGIN');

            // 1. Ensure all passed bills exist permanently in new_bill_details
            for (const pb of passedBills) {
              if (!pb || !pb.billRegisterNo) continue;
              const regNo = String(pb.billRegisterNo).trim();
              if (!rawRegNos.includes(regNo)) rawRegNos.push(regNo);
              const compCode = String(pb.companyCode || '').trim().toUpperCase() || null;
              const normInv = String(pb.invoiceNo || '').trim().replace(/\s*[|/]\s*/g, '-').replace(/\s+/g, '').toUpperCase();
              const ex = await db.query(
                `SELECT id FROM new_bill_details WHERE UPPER(TRIM(bill_register_no)) = UPPER(TRIM($1)) LIMIT 1`,
                [regNo]
              );
              if (!ex.rows || ex.rows.length === 0) {
                const compAddr = pb.companyNameAndAddress || [pb.companyName, pb.address].filter(Boolean).join(', ') || 'Hospital Vendor';
                await db.query(
                  `INSERT INTO new_bill_details (
                    bill_register_no, received_date, company_code, company_name_address, invoice_no, invoice_date,
                    amount, supply_order_no, supply_order_date, supply_to, bill_forward_to,
                    pending_paid, bill_status, current_stage, workflow_type, target_stock_officer,
                    route1_status, is_live_db_master, is_deleted, is_archived, is_historical, is_hidden, created_at, updated_at
                  ) VALUES (
                    $1, COALESCE($2::date, CURRENT_DATE), $3, $4, $5, COALESCE($6::date, CURRENT_DATE),
                    $7, $8, $9::date, $10, $11,
                    'Pending', 'PENDING', 'REGISTERING', 'WAY_1', 'Stock Officer-1',
                    'PENDING', TRUE, FALSE, FALSE, FALSE, FALSE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
                  ) ON CONFLICT (bill_register_no) DO NOTHING`,
                  [
                    regNo,
                    pb.receivedDate || null,
                    compCode,
                    compAddr,
                    normInv || pb.invoiceNo || '',
                    pb.invoiceDate || null,
                    Number(pb.amount) || 0,
                    pb.supplyOrderNo || '',
                    pb.supplyOrderDate || null,
                    pb.supplyTo || 'General | General',
                    pb.billForwardTo || 'Stock Officer-1'
                  ]
                );
              } else if (compCode) {
                await db.query(`UPDATE new_bill_details SET company_code = COALESCE(NULLIF(company_code, ''), $1) WHERE id = $2`, [compCode, ex.rows[0].id]);
              }
            }

            // 2. Fetch target bills from DB Master (without deleting or mutating yet)
            const masterSelect = await db.query(
              `SELECT * FROM new_bill_details
               WHERE (cardinality($1::bigint[]) > 0 AND id = ANY($1::bigint[]))
                  OR (cardinality($2::text[]) > 0 AND UPPER(TRIM(bill_register_no)) = ANY($2::text[]))`,
              [rawIds, rawRegNos.map(r => r.toUpperCase())]
            );
            const candidateRows = masterSelect.rows || [];

            // 3. Validate destination LIVE Pending + Paid records ONLY (strictly isolated B1 vs CMCHIS)
            for (const row of candidateRows) {
              const regNo = String(row.bill_register_no || '').trim();
              const matchedPassed = passedBills.find(pb => String(pb?.billRegisterNo || '').trim().toUpperCase() === regNo.toUpperCase());
              const compCode = String(row.company_code || matchedPassed?.companyCode || '').trim().toUpperCase();
              const normInv = String(row.invoice_no || matchedPassed?.invoiceNo || '').trim().replace(/\s*[|/]\s*/g, '-').replace(/\s+/g, '').toUpperCase();

              if (compCode && normInv) {
                await db.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`${assistantKey}|${compCode}|${normInv}`]);

                // Check destination Pending + Paid in assistant independent tables (if they exist)
                for (const [locLabel, tblName] of [['PENDING', `${asstPrefix}pending_bills`], ['PAID', `${asstPrefix}paid_bills`]]) {
                  try {
                    const asstDup = await db.query(
                      `SELECT bill_register_no FROM ${tblName}
                       WHERE COALESCE(is_live, TRUE) = TRUE
                         AND COALESCE(is_deleted, FALSE) = FALSE
                         AND COALESCE(is_archived, FALSE) = FALSE
                         AND COALESCE(is_historical, FALSE) = FALSE
                         AND COALESCE(is_hidden, FALSE) = FALSE
                         AND UPPER(COALESCE(status, '')) NOT LIKE 'RETURNED%'
                         AND UPPER(COALESCE(status, '')) NOT LIKE '%PUSHBACK%'
                         AND UPPER(TRIM(COALESCE(company_code, ''))) = $1
                         AND UPPER(TRIM(COALESCE(invoice_no, ''))) = $2
                       LIMIT 1`,
                      [compCode, normInv]
                    );
                    if (asstDup.rows && asstDup.rows.length > 0) {
                      await db.query('ROLLBACK');
                      await db.query(
                        `INSERT INTO bill_forwarding_audit (bill_id, bill_register_no, company_code, invoice_no, forward_status, forwarded_to, transaction_id, request_id, error_message)
                         VALUES ($1, $2, $3, $4, 'DUPLICATE_REJECTED', $5, $6, $7, $8)
                         ON CONFLICT (request_id, bill_register_no) DO UPDATE SET forward_status = 'DUPLICATE_REJECTED', error_message = EXCLUDED.error_message, updated_at = CURRENT_TIMESTAMP`,
                        [row.id, regNo, compCode, normInv, assistantKey, `FWD-${Date.now()}`, requestId, `Duplicate in ${assistantKey} LIVE ${locLabel}`]
                      ).catch(() => {});
                      return res.status(409).json({
                        success: false,
                        status: 'DUPLICATE',
                        duplicate: true,
                        assistantType: assistantKey,
                        location: locLabel,
                        companyCode: compCode,
                        invoiceNo: normInv,
                        existingBillRegisterNo: asstDup.rows[0].bill_register_no,
                        message: `Duplicate Invoice detected in ${assistantKey} Assistant LIVE ${locLabel} Bills (${compCode} / ${normInv}). Forwarding rejected; bill retained in New Bill Details.`
                      });
                    }
                  } catch (tblMissingErr) {}
                }

                // Check destination active stage table (a1 for B1, a4 for CMCHIS ONLY)
                const stageDup = await db.query(
                  `SELECT bill_register_no, status, pending_paid FROM ${targetTbl}
                   WHERE COALESCE(is_live, TRUE) = TRUE
                     AND COALESCE(is_deleted, FALSE) = FALSE
                     AND COALESCE(is_archived, FALSE) = FALSE
                     AND COALESCE(is_historical, FALSE) = FALSE
                     AND COALESCE(is_hidden, FALSE) = FALSE
                     AND UPPER(COALESCE(status, '')) NOT LIKE 'RETURNED%'
                     AND UPPER(COALESCE(status, '')) NOT LIKE '%PUSHBACK%'
                     AND UPPER(TRIM(COALESCE(company_code, ''))) = $1
                     AND UPPER(TRIM(COALESCE(invoice_no, ''))) = $2
                     AND UPPER(TRIM(bill_register_no)) <> UPPER(TRIM($3))
                   LIMIT 1`,
                  [compCode, normInv, regNo]
                );
                if (stageDup.rows && stageDup.rows.length > 0) {
                  const st = String(stageDup.rows[0].status || '').toUpperCase();
                  const pp = String(stageDup.rows[0].pending_paid || '').toUpperCase();
                  const locLabel = (st === 'PAID_CLOSED' || pp === 'PAID') ? 'PAID' : 'PENDING';
                  await db.query('ROLLBACK');
                  return res.status(409).json({
                    success: false,
                    status: 'DUPLICATE',
                    duplicate: true,
                    assistantType: assistantKey,
                    location: locLabel,
                    companyCode: compCode,
                    invoiceNo: normInv,
                    existingBillRegisterNo: stageDup.rows[0].bill_register_no,
                    message: `Duplicate Invoice detected in ${assistantKey} Assistant LIVE ${locLabel} Bills (${compCode} / ${normInv}). Forwarding rejected; bill retained in New Bill Details.`
                  });
                }
              }
            }

            // 4. Update status in new_bill_details without EVER deleting DB Master records
            const statusVal = `FORWARDED_TO_${targetStage}`;
            const receivedCol = targetStage === 'A4' ? 'cmchis_received_at' : 'b1_received_at';
            const updatedMaster = await db.query(
              `UPDATE new_bill_details
               SET current_stage = $1,
                   bill_status = $2,
                   pending_paid = 'Pending',
                   ${receivedCol} = COALESCE(${receivedCol}, CURRENT_TIMESTAMP),
                   updated_at = CURRENT_TIMESTAMP
               WHERE (cardinality($3::bigint[]) > 0 AND id = ANY($3::bigint[]))
                  OR (cardinality($4::text[]) > 0 AND UPPER(TRIM(bill_register_no)) = ANY($4::text[]))
               RETURNING *`,
              [
                targetStage,
                statusVal,
                rawIds,
                rawRegNos.map(r => r.toUpperCase())
              ]
            );

            forwardedRows = updatedMaster.rows || [];

            // 5. Upsert into target Assistant table (a1 or a4) + independent pending_bills + record Audit Trail
            for (const row of forwardedRows) {
              const regNo = String(row.bill_register_no || '').trim();
              if (!regNo) continue;
              const matchedPassed = passedBills.find(pb => String(pb?.billRegisterNo || '').trim().toUpperCase() === regNo.toUpperCase());
              const compCode = String(row.company_code || matchedPassed?.companyCode || '').trim().toUpperCase();
              const normInv = String(row.invoice_no || '').trim().replace(/\s*[|/]\s*/g, '-').replace(/\s+/g, '').toUpperCase();
              const txId = `FWD-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

              // Remove from other assistant table if present to prevent cross-section bleed
              await db.query(`DELETE FROM ${otherTbl} WHERE UPPER(TRIM(bill_register_no)) = UPPER(TRIM($1))`, [regNo]);

              const exAsst = await db.query(
                `SELECT id FROM ${targetTbl} WHERE UPPER(TRIM(bill_register_no)) = UPPER(TRIM($1)) LIMIT 1`,
                [regNo]
              );
              if (exAsst.rows && exAsst.rows.length > 0) {
                await db.query(
                  `UPDATE ${targetTbl}
                   SET status = $1,
                       pending_paid = 'Pending',
                       company_code = COALESCE(NULLIF($2, ''), company_code),
                       transaction_id = $3,
                       request_id = $4,
                       is_live = TRUE, is_deleted = FALSE, is_archived = FALSE, is_historical = FALSE, is_hidden = FALSE,
                       ${receivedCol} = COALESCE(${receivedCol}, CURRENT_TIMESTAMP),
                       forwarded_by = $5
                   WHERE id = $6`,
                  [statusVal, compCode, txId, requestId, forwardedBy, exAsst.rows[0].id]
                );
              } else {
                await db.query(
                  `INSERT INTO ${targetTbl} (
                    bill_register_no, received_date, company_code, company_name_address, invoice_no, invoice_date,
                    amount, supply_order_no, supply_order_date, supply_to, stock_book_name, stock_book_page_no,
                    pending_paid, status, ${receivedCol}, forwarded_by, transaction_id, request_id,
                    is_live, is_deleted, is_archived, is_historical, is_hidden
                  ) VALUES (
                    $1, $2, $3, $4, $5, $6,
                    $7, $8, $9, $10, $11, $12,
                    'Pending', $13, CURRENT_TIMESTAMP, $14, $15, $16,
                    TRUE, FALSE, FALSE, FALSE, FALSE
                  )`,
                  [
                    regNo,
                    row.received_date,
                    compCode || null,
                    row.company_name_address,
                    normInv || row.invoice_no,
                    row.invoice_date,
                    row.amount,
                    row.supply_order_no,
                    row.supply_order_date,
                    row.supply_to,
                    row.stock_book_name,
                    row.stock_book_page_no,
                    statusVal,
                    forwardedBy,
                    txId,
                    requestId
                  ]
                );
              }

              // Also mirror into assistant's independent pending_bills table if present
              try {
                await db.query(
                  `INSERT INTO ${asstPrefix}pending_bills (
                    bill_register_no, received_date, invoice_no, invoice_date, company_code, company_name,
                    amount, status, transaction_id, request_id, is_live, is_deleted, is_archived, is_historical, is_hidden, updated_at
                  ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, TRUE, FALSE, FALSE, FALSE, FALSE, CURRENT_TIMESTAMP)
                  ON CONFLICT (bill_register_no) DO UPDATE SET
                    company_code = EXCLUDED.company_code, invoice_no = EXCLUDED.invoice_no,
                    status = EXCLUDED.status, transaction_id = EXCLUDED.transaction_id, request_id = EXCLUDED.request_id,
                    is_live = TRUE, is_deleted = FALSE, is_archived = FALSE, is_historical = FALSE, is_hidden = FALSE,
                    updated_at = CURRENT_TIMESTAMP`,
                  [
                    regNo,
                    row.received_date ? String(row.received_date).substring(0, 10) : '',
                    normInv || row.invoice_no || '',
                    row.invoice_date ? String(row.invoice_date).substring(0, 10) : '',
                    compCode,
                    String(row.company_name_address || '').split(',')[0].trim(),
                    Number(row.amount) || 0,
                    statusVal,
                    txId,
                    requestId
                  ]
                );
              } catch (ignorePendingMirror) {}

              // 6. Store forwarding audit separately in bill_forwarding_audit
              await db.query(
                `INSERT INTO bill_forwarding_audit (
                  bill_id, bill_register_no, company_code, invoice_no, forward_status, forwarded_to, forwarded_at, transaction_id, request_id
                ) VALUES ($1, $2, $3, $4, 'SUCCESS', $5, CURRENT_TIMESTAMP, $6, $7)
                ON CONFLICT (request_id, bill_register_no) DO UPDATE SET
                  forward_status = 'SUCCESS', forwarded_at = CURRENT_TIMESTAMP, transaction_id = EXCLUDED.transaction_id, updated_at = CURRENT_TIMESTAMP`,
                [row.id, regNo, compCode, normInv, assistantKey, txId, requestId]
              ).catch(() => {});

              // 7. Insert Audit Trail entry
              try {
                await db.query(
                  `INSERT INTO bill_correction_audit_trails (
                    bill_register_no, created_at, from_role, from_user_name, to_role, action, reasons, remarks
                  ) VALUES (
                    $1, CURRENT_TIMESTAMP, 'BILLING_ENTRY', $2, $3, 'FORWARDED',
                    $4, $5
                  )`,
                  [
                    regNo,
                    forwardedBy,
                    receivedBy,
                    `Forwarded from Billing Entry Dashboard to ${receivedBy}`,
                    `Bill ${regNo} (${row.invoice_no || ''}) forwarded by ${forwardedBy} to ${receivedBy} [TX: ${txId}, REQ: ${requestId}]`
                  ]
                );
              } catch (auditErr) {}
            }

            await db.query('COMMIT');
          } catch (txErr) {
            await db.query('ROLLBACK').catch(() => {});
            throw txErr;
          }

          const state = await fetchSynchronizedBillState();
          const fCount = forwardedRows.length || rawRegNos.length || rawIds.length;
          return res.status(200).json({
            ...state,
            forwardedCount: fCount,
            confirmationMessage: `${fCount} BILLS FORWARDED SUCCESSFULLY – REMOVED FROM CURRENT DASHBOARD.`
          });
        }

        if (['CREATE_BATCH', 'FORWARD_NEXT_LEVEL', 'PAID_ALL', 'PUSHBACK'].includes(action)) {
          const rawIds = Array.isArray(body.ids) ? body.ids.map(x => Number(x)).filter(n => !isNaN(n) && n > 0) : [];
          const rawRegNos = Array.isArray(body.regNos) ? body.regNos.map(x => String(x || '').trim().toUpperCase()).filter(Boolean) : [];
          const srcRaw = String(body.sourceAssistant || body.assistantType || 'A4').toUpperCase();
          const srcTbl = (srcRaw === 'CMCHIS' || srcRaw === 'A4' || srcRaw === 'B4') ? 'a4' : 'a1';
          const srcStageCode = srcTbl === 'a4' ? 'A4' : 'A1';
          const srcDisplay = srcTbl === 'a4' ? 'CMCHIS (Assistant-4)' : 'B1 (Assistant-1)';
          const batchNo = body.batchNo ? String(body.batchNo).trim() : null;
          const paymentMode = body.paymentMode ? String(body.paymentMode).trim() : null;
          const paidDate = body.paidDate || body.operatingDate || null;
          const paymentRef = body.paymentRef || body.paymentChequeTokenNo || null;
          const reason = String(body.reason || `${action} from ${srcDisplay}`).trim();

          if (rawIds.length === 0 && rawRegNos.length === 0 && !batchNo) {
            return res.status(400).json({ success: false, message: 'No bills selected.' });
          }

          try {
            await db.query('BEGIN');

            // Resolve all matching bill_register_no values from the assistant table or master table
            const matchedRes = await db.query(
              `SELECT DISTINCT bill_register_no
               FROM ${srcTbl}
               WHERE (cardinality($1::bigint[]) > 0 AND id = ANY($1::bigint[]))
                  OR (cardinality($2::text[]) > 0 AND UPPER(TRIM(bill_register_no)) = ANY($2::text[]))
                  OR ($3::text IS NOT NULL AND $3::text <> '' AND UPPER(TRIM(COALESCE(batch_no, ''))) = UPPER(TRIM($3::text)))`,
              [rawIds, rawRegNos, batchNo]
            );
            const targetRegSet = new Set(rawRegNos);
            (matchedRes.rows || []).forEach(r => {
              if (r.bill_register_no) targetRegSet.add(String(r.bill_register_no).trim().toUpperCase());
            });
            const targetRegs = Array.from(targetRegSet);

            if (action === 'CREATE_BATCH') {
              await db.query(
                `UPDATE ${srcTbl}
                 SET batch_no = COALESCE($1, batch_no),
                     payment_mode = COALESCE($2, payment_mode),
                     status = 'BATCH_COMPLETED',
                     payment_cheque_token_no = COALESCE($3, payment_cheque_token_no)
                 WHERE (cardinality($4::bigint[]) > 0 AND id = ANY($4::bigint[]))
                    OR (cardinality($5::text[]) > 0 AND UPPER(TRIM(bill_register_no)) = ANY($5::text[]))`,
                [batchNo, paymentMode, paymentRef, rawIds, targetRegs]
              );
              if (targetRegs.length > 0) {
                await db.query(
                  `UPDATE new_bill_details
                   SET payment_mode = COALESCE($1, payment_mode),
                       payment_cheque_token_no = COALESCE($2, payment_cheque_token_no),
                       updated_at = CURRENT_TIMESTAMP
                   WHERE UPPER(TRIM(bill_register_no)) = ANY($3::text[])`,
                  [paymentMode, paymentRef, targetRegs]
                );
              }
            } else if (action === 'FORWARD_NEXT_LEVEL') {
              await db.query(
                `UPDATE ${srcTbl}
                 SET status = 'FORWARDED_TO_OS',
                     batch_no = COALESCE($1, batch_no),
                     payment_mode = COALESCE($2, payment_mode)
                 WHERE (cardinality($3::bigint[]) > 0 AND id = ANY($3::bigint[]))
                    OR (cardinality($4::text[]) > 0 AND UPPER(TRIM(bill_register_no)) = ANY($4::text[]))`,
                [batchNo, paymentMode, rawIds, targetRegs]
              );
              if (targetRegs.length > 0) {
                await db.query(
                  `UPDATE new_bill_details
                   SET current_stage = 'OS',
                       bill_status = 'FORWARDED_TO_OS',
                       updated_at = CURRENT_TIMESTAMP
                   WHERE UPPER(TRIM(bill_register_no)) = ANY($1::text[])`,
                  [targetRegs]
                );
              }
            } else if (action === 'PAID_ALL') {
              await db.query(
                `UPDATE ${srcTbl}
                 SET pending_paid = 'Paid',
                     status = 'PAID_CLOSED',
                     batch_no = COALESCE($1, batch_no),
                     payment_mode = COALESCE($2, payment_mode),
                     paid_date = COALESCE($3::date, CURRENT_DATE),
                     payment_cheque_token_no = COALESCE($4, payment_cheque_token_no),
                     paid_invoice_amount = COALESCE(paid_invoice_amount, amount),
                     bill_net_amount = COALESCE(bill_net_amount, amount)
                 WHERE (cardinality($5::bigint[]) > 0 AND id = ANY($5::bigint[]))
                    OR (cardinality($6::text[]) > 0 AND UPPER(TRIM(bill_register_no)) = ANY($6::text[]))`,
                [batchNo, paymentMode, paidDate, paymentRef, rawIds, targetRegs]
              );
              if (targetRegs.length > 0) {
                await db.query(
                  `UPDATE new_bill_details
                   SET pending_paid = 'Paid',
                       bill_status = 'PAID_CLOSED',
                       current_stage = 'PAID_CLOSED',
                       payment_mode = COALESCE($1, payment_mode),
                       paid_date = COALESCE($2::date, CURRENT_DATE),
                       payment_cheque_token_no = COALESCE($3, payment_cheque_token_no),
                       paid_invoice_amount = COALESCE(paid_invoice_amount, amount),
                       bill_net_amount = COALESCE(bill_net_amount, amount),
                       updated_at = CURRENT_TIMESTAMP
                   WHERE UPPER(TRIM(bill_register_no)) = ANY($4::text[])`,
                  [paymentMode, paidDate, paymentRef, targetRegs]
                );
              }
            } else if (action === 'PUSHBACK') {
              const receivedCol = srcTbl === 'a4' ? 'cmchis_received_at' : 'b1_received_at';
              await db.query(
                `UPDATE ${srcTbl}
                 SET status = 'RETURNED_TO_BILLING_ENTRY'
                 WHERE (cardinality($1::bigint[]) > 0 AND id = ANY($1::bigint[]))
                    OR (cardinality($2::text[]) > 0 AND UPPER(TRIM(bill_register_no)) = ANY($2::text[]))`,
                [rawIds, targetRegs]
              );
              if (targetRegs.length > 0) {
                await db.query(
                  `UPDATE new_bill_details
                   SET current_stage = 'REGISTERING',
                       bill_status = 'RETURNED_TO_BILLING_ENTRY',
                       ${receivedCol} = NULL,
                       updated_at = CURRENT_TIMESTAMP
                   WHERE UPPER(TRIM(bill_register_no)) = ANY($1::text[])`,
                  [targetRegs]
                );
              }
            }

            // Record workflow history in bill_correction_audit_trails without deleting any database records
            for (const regNo of targetRegs) {
              try {
                await db.query(
                  `INSERT INTO bill_correction_audit_trails (
                    bill_register_no, created_at, from_role, from_user_name, to_role, action, reasons, remarks
                  ) VALUES (
                    $1, CURRENT_TIMESTAMP, $2, $3, $4, $5, $6, $7
                  )`,
                  [
                    regNo,
                    srcStageCode,
                    srcDisplay,
                    action === 'PUSHBACK' ? 'BILLING_ENTRY' : (action === 'PAID_ALL' ? 'PAID_CLOSED' : 'OS'),
                    action,
                    reason,
                    `${action} executed by ${srcDisplay}${batchNo ? ` (Batch: ${batchNo})` : ''}`
                  ]
                );
              } catch (auditErr) {}
            }

            await db.query('COMMIT');
          } catch (txErr) {
            await db.query('ROLLBACK').catch(() => {});
            throw txErr;
          }

          const state = await fetchSynchronizedBillState();
          return res.status(200).json({
            ...state,
            confirmationMessage: 'The selected bill(s) have been updated.'
          });
        }
      }
    }

    // ---------------------------------------------------------
    // 15. DISCHARGE DATE EDIT OTP AUDIT LOG & BACKEND VALIDATION
    //     (/api/discharge-date-audit)
    // ---------------------------------------------------------
    if (route === 'discharge-date-audit') {
      if (req.method === 'GET') {
        const rowsRes = await db.query(`
          SELECT id, patient_ip_number, patient_name, original_discharge_date,
                 modified_discharge_date, edit_reason, edited_by_user_name,
                 otp_verification_status, edit_date_time, computer_session_details
          FROM discharge_date_edit_audit_logs
          ORDER BY edit_date_time DESC, id DESC
          LIMIT 500
        `);
        return res.status(200).json({
          success: true,
          logs: (rowsRes.rows || []).map(r => ({
            id: Number(r.id),
            patientIpNumber: r.patient_ip_number,
            patientName: r.patient_name,
            originalDischargeDate: r.original_discharge_date,
            modifiedDischargeDate: r.modified_discharge_date,
            editReason: r.edit_reason,
            editedByUserName: r.edited_by_user_name,
            otpVerificationStatus: r.otp_verification_status,
            editDateTime: formatDateTimeCol(r.edit_date_time),
            computerSessionDetails: r.computer_session_details
          }))
        });
      }

      if (req.method === 'POST') {
        const patientIpNumber = String(body.patientIpNumber || body.ipNumber || 'N/A').trim();
        const patientName = String(body.patientName || 'Patient').trim();
        const originalDischargeDate = String(body.originalDischargeDate || '').trim();
        const modifiedDischargeDate = String(body.modifiedDischargeDate || '').trim();
        const editReason = String(body.editReason || 'Authorised OTP Discharge Date Edit').trim();
        const editedByUserName = String(body.editedByUserName || 'Nursing / Discharge Staff').trim();
        const otpVerificationStatus = String(body.otpVerificationStatus || '').trim();
        const computerSessionDetails = String(body.computerSessionDetails || '').trim();

        // Backend Validation 1: OTP verification status must be present and verified
        if (!otpVerificationStatus || !otpVerificationStatus.toUpperCase().includes('VERIFIED')) {
          return res.status(403).json({
            success: false,
            error: 'OTP Verification Required: Cannot modify Discharge Date without valid OTP verification.'
          });
        }

        // Backend Validation 2: Future dates are strictly prohibited
        const parseDmyOrYmdToTime = (dStr) => {
          if (!dStr) return NaN;
          const clean = String(dStr).trim().split(/[T\s]/)[0];
          const mDmy = clean.match(/^(\d{2})[-/.](\d{2})[-/.](\d{4})$/);
          if (mDmy) {
            return new Date(`${mDmy[3]}-${mDmy[2]}-${mDmy[1]}T00:00:00+05:30`).getTime();
          }
          const mYmd = clean.match(/^(\d{4})[-/.](\d{2})[-/.](\d{2})$/);
          if (mYmd) {
            return new Date(`${mYmd[1]}-${mYmd[2]}-${mYmd[3]}T00:00:00+05:30`).getTime();
          }
          return NaN;
        };

        const nowIst = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
        const todayEndMs = new Date(
          nowIst.getFullYear(),
          nowIst.getMonth(),
          nowIst.getDate(),
          23, 59, 59, 999
        ).getTime();
        const modMs = parseDmyOrYmdToTime(modifiedDischargeDate);
        if (!isNaN(modMs) && modMs > todayEndMs) {
          return res.status(400).json({
            success: false,
            error: 'Future Date Restricted: Discharge Entry cannot be recorded for a future date.'
          });
        }

        const ins = await db.query(
          `INSERT INTO discharge_date_edit_audit_logs (
            patient_ip_number, patient_name, original_discharge_date,
            modified_discharge_date, edit_reason, edited_by_user_name,
            otp_verification_status, edit_date_time, computer_session_details
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, CURRENT_TIMESTAMP, $8)
          RETURNING *`,
          [
            patientIpNumber,
            patientName,
            originalDischargeDate,
            modifiedDischargeDate,
            editReason,
            editedByUserName,
            otpVerificationStatus,
            computerSessionDetails
          ]
        );

        const r = ins.rows[0];
        return res.status(200).json({
          success: true,
          log: {
            id: Number(r.id),
            patientIpNumber: r.patient_ip_number,
            patientName: r.patient_name,
            originalDischargeDate: r.original_discharge_date,
            modifiedDischargeDate: r.modified_discharge_date,
            editReason: r.edit_reason,
            editedByUserName: r.edited_by_user_name,
            otpVerificationStatus: r.otp_verification_status,
            editDateTime: formatDateTimeCol(r.edit_date_time),
            computerSessionDetails: r.computer_session_details
          }
        });
      }
    }

    return res.status(404).json({ error: `Unknown route: ${route}` });
  } catch (err) {
    console.error('tenders-sql error:', err);
    return res.status(500).json({ error: err.message || 'Database error' });
  }
}
